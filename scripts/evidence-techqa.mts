#!/usr/bin/env node
/**
 * evidence-techqa.mts — THE SHARED TECHNICAL QC CHECKER (P6 Phase 1).
 *
 * The shared technical checks the P6 prompt names, measured with ffprobe +
 * ffmpeg signalstats on the ACTUAL file — never asserted from intent:
 *   valid media, expected dimensions, frame rate, duration, video+audio
 *   codecs, audio-stream behavior (present/absent DECLARED, never silent),
 *   unexplained black frames, corrupt/undecodable frames, and successful
 *   full-file decode.
 *
 * This checker is lane-AGNOSTIC (the shared half of evidence). Lane-specific
 * QC stays in each lane's own batteries (qc-engine, qc-gates, wb fixtures).
 *
 * CLI:
 *   node --import tsx scripts/evidence-techqa.mts --video <mp4> --expect <json> [--out <report.json>]
 * Expectation JSON:
 *   { width, height, fps, aspect?, minDurationSec?, maxDurationSec?,
 *     hasAudio: boolean, audioCodec?: "aac", videoCodec?: "h264",
 *     maxBlackFrames?: number }
 * Exit: 0 pass, 1 fail, 2 usage error.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";

const run = promisify(execFile);

export interface TechQcExpectation {
  width: number;
  height: number;
  fps: number;
  aspect?: string;
  minDurationSec?: number;
  maxDurationSec?: number;
  hasAudio: boolean;
  audioCodec?: string;
  videoCodec?: string;
  /** Unexplained-black tolerance; 0 means NO black frame may appear. */
  maxBlackFrames?: number;
}

export interface TechQcCheck {
  id: string;
  passed: boolean;
  detail: string;
}

export interface TechQcReport {
  video: string;
  expectation: TechQcExpectation;
  checks: TechQcCheck[];
  verdict: "pass" | "fail";
  measured: {
    containerValid: boolean;
    durationSec: number | null;
    width: number | null;
    height: number | null;
    fps: number | null;
    videoCodec: string | null;
    audioCodec: string | null;
    hasAudioStream: boolean;
    nbFrames: number | null;
    blackFrames: number | null;
    decodeErrors: number | null;
  };
}

async function ffprobeJson(file: string): Promise<Record<string, unknown>> {
  const out = await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file]);
  return JSON.parse(out.stdout) as Record<string, unknown>;
}

/** The full-file decode + frame-integrity scan (corrupt frames, count). */
async function decodeScan(file: string): Promise<{ errors: number; frames: number; stderrTail: string }> {
  try {
    const out = await run("ffmpeg", ["-v", "error", "-xerror", "-i", file, "-map", "0:v:0", "-f", "null", "-"], {
      maxBuffer: 32 * 1024 * 1024,
    });
    const framesMatch = /frame=\s*(\d+)/.exec(out.stderr) ?? /frame=\s*(\d+)/.exec(out.stdout ?? "");
    return { errors: 0, frames: framesMatch ? Number(framesMatch[1]) : 0, stderrTail: out.stderr.slice(-400) };
  } catch (e) {
    const err = e as { stderr?: string; code?: number };
    const framesMatch = /frame=\s*(\d+)/.exec(err.stderr ?? "");
    return { errors: 1, frames: framesMatch ? Number(framesMatch[1]) : 0, stderrTail: (err.stderr ?? String(e)).slice(-400) };
  }
}

/** The black-frame scan (blackdetect) — count + windows. */
async function blackScan(file: string): Promise<{ count: number; windows: string[]; usable: boolean }> {
  try {
    const out = await run(
      "ffmpeg",
      ["-v", "info", "-i", file, "-map", "0:v:0", "-vf", "blackdetect=d=0.1:pix_th=0.10", "-an", "-f", "null", "-"],
      { maxBuffer: 32 * 1024 * 1024 }
    );
    const windows = [...(out.stderr.matchAll(/black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)/g))].map(
      (m) => `${m[1]}–${m[2]}`
    );
    return { count: windows.length, windows, usable: true };
  } catch (e) {
    // A decode failure surfaces here too — the decode scan owns that verdict;
    // report the scan unusable rather than a fake zero.
    return { count: 0, windows: [], usable: false };
  }
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function aspectOf(w: number, h: number): string {
  const g = gcd(w, h);
  return `${Math.round(w / g)}:${Math.round(h / g)}`;
}

/** THE shared technical QC — the function the evidence packages call. */
export async function runTechnicalQc(videoPath: string, expect: TechQcExpectation): Promise<TechQcReport> {
  const checks: TechQcCheck[] = [];
  const check = (id: string, passed: boolean, detail: string): void => {
    checks.push({ id, passed, detail });
  };

  const probe = await ffprobeJson(videoPath);
  const streams = (probe.streams ?? []) as Array<Record<string, unknown>>;
  const format = (probe.format ?? {}) as Record<string, unknown>;
  const v = streams.find((s) => s.codec_type === "video");
  const a = streams.find((s) => s.codec_type === "audio");
  const width = typeof v?.width === "number" ? v.width : null;
  const height = typeof v?.height === "number" ? v.height : null;
  const fpsStr = typeof v?.r_frame_rate === "string" ? v.r_frame_rate : null;
  const fps = fpsStr ? Number(fpsStr.split("/")[0]) / Number(fpsStr.split("/")[1] || 1) : null;
  const durationSec = typeof format.duration === "string" ? Number(format.duration) : null;
  const videoCodec = typeof v?.codec_name === "string" ? v.codec_name : null;
  const audioCodec = typeof a?.codec_name === "string" ? a.codec_name : null;
  const nbFrames = typeof v?.nb_frames === "string" ? Number(v.nb_frames) : null;

  check("container-valid", streams.length > 0 && !!format.format_name, `format_name=${String(format.format_name)}`);
  check(
    "dimensions",
    width === expect.width && height === expect.height,
    `measured ${width}×${height} vs expected ${expect.width}×${expect.height}`
  );
  check(
    "frame-rate",
    fps !== null && Math.abs(fps - expect.fps) < 0.01,
    `measured ${fps?.toFixed(3)} vs expected ${expect.fps} (the lane's DECLARED rate)`
  );
  const aspect = width && height ? aspectOf(width, height) : null;
  const aspectOk =
    !expect.aspect || (aspect !== null && (aspect === expect.aspect || `${width}:${height}` === expect.aspect));
  check("aspect-ratio", aspectOk, `measured ${aspect ?? "unknown"} vs expected ${expect.aspect ?? "(none)"}`);
  const durOk =
    durationSec !== null &&
    durationSec > 0 &&
    (expect.minDurationSec === undefined || durationSec >= expect.minDurationSec) &&
    (expect.maxDurationSec === undefined || durationSec <= expect.maxDurationSec);
  check("duration", durOk, `measured ${durationSec?.toFixed(3)}s vs window [${expect.minDurationSec ?? 0}, ${expect.maxDurationSec ?? "∞"}]`);
  check(
    "video-codec",
    expect.videoCodec ? videoCodec === expect.videoCodec : videoCodec !== null,
    `measured ${videoCodec}`
  );
  check(
    "audio-stream-behavior",
    expect.hasAudio ? a !== undefined && (expect.audioCodec ? audioCodec === expect.audioCodec : audioCodec !== null) : true,
    expect.hasAudio
      ? `measured audio=${audioCodec ?? "ABSENT"} vs expected ${expect.audioCodec ?? "present"}`
      : `no audio expected; measured ${audioCodec ?? "absent"} (DECLARED silent, not a silent failure)`
  );
  check("frame-count-present", nbFrames !== null && nbFrames > 0, `nb_frames=${String(nbFrames)}`);

  const decode = await decodeScan(videoPath);
  check("full-decode-clean", decode.errors === 0, decode.errors === 0 ? `decoded ${decode.frames} frames, no errors` : `decode ERRORS — ${decode.stderrTail}`);

  const black = await blackScan(videoPath);
  const maxBlack = expect.maxBlackFrames ?? 0;
  check(
    "unexplained-black-frames",
    black.usable ? black.count <= maxBlack : false,
    black.usable ? `${black.count} black window(s)${black.windows.length ? `: ${black.windows.join(", ")}` : ""} (tolerance ${maxBlack})` : "the black scan could not run (decode failure)"
  );

  const failing = checks.filter((c) => !c.passed);
  return {
    video: videoPath,
    expectation: expect,
    checks,
    verdict: failing.length === 0 ? "pass" : "fail",
    measured: {
      containerValid: checks[0].passed,
      durationSec,
      width,
      height,
      fps,
      videoCodec,
      audioCodec,
      hasAudioStream: a !== undefined,
      nbFrames,
      blackFrames: black.usable ? black.count : null,
      decodeErrors: decode.errors,
    },
  };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const argOf = (name: string): string | null => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : null;
  };
  const video = argOf("--video");
  const expectPath = argOf("--expect");
  const outPath = argOf("--out");
  if (!video || !expectPath) {
    console.error("usage: evidence-techqa.mts --video <mp4> --expect <json> [--out <report.json>]");
    process.exit(2);
  }
  const expect = JSON.parse(fs.readFileSync(expectPath, "utf8")) as TechQcExpectation;
  const report = await runTechnicalQc(path.resolve(video), expect);
  const json = JSON.stringify(report, null, 2) + "\n";
  if (outPath) fs.writeFileSync(outPath, json);
  for (const c of report.checks) console.log(`  ${c.passed ? "✓" : "✗"} ${c.id} — ${c.detail}`);
  console.log(`evidence-techqa: ${report.verdict.toUpperCase()}${outPath ? ` → ${outPath}` : ""}`);
  process.exit(report.verdict === "pass" ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error("evidence-techqa crashed:", e);
    process.exit(2);
  });
}
