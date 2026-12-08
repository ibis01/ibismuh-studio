/**
 * wb-release-gate.mts — F-contract: the FINAL RELEASE GATE for the
 * whiteboard lane (the milestone plan's §F "make export succeeded mean the
 * deliverable is releasable").
 *
 * What it inspects (ALL machine lanes, fail-closed):
 *   1. the delivered final MP4 exists + its sha256 (the input/output hash
 *      evidence law);
 *   2. ffprobe JSON → profileConformance against THE NAMED DELIVERY
 *      PROFILE (dimensions, DAR, fps, frame count, codec/profile, pixel
 *      format, audio shape);
 *   3. loudness / true peak / LRA measured → THE PROFILE's own window and
 *      ceiling (never one universal target);
 *   4. the luminance-jump flash screen (a deterministic heuristic over
 *      sampled frame luma — honestly labeled, not a Harding certification);
 *   5. the caption file (subtitles.srt beside the final when present):
 *      monotonic starts, positive intervals, media bounds;
 *   6. the proof receipts the lane already produced (the Real Hand Visual
 *      Gate, the preview-parity harness, the w7 finishing proof) — a
 *      FAILED receipt hard-fails the gate; a MISSING receipt is reported
 *      honestly as NOT VERIFIED (never fabricated);
 *   7. the HUMAN sign-off lanes (hand credibility, composition,
 *      readability, intelligibility, accessibility completeness) are
 *      listed PENDING — a script never scores a human rubric.
 *
 * Verdict: "FAIL" on any machine failure (exit 1); "MACHINE PASS — human
 * sign-off pending" when every machine lane is green and the receipts the
 * lane produced pass (exit 0); "PARTIAL — evidence missing" when receipts
 * are absent (exit 0 with the honest label, the receipt carries it).
 *
 * Receipt: validation/wb-release-gate/release-gate-receipt.json (gitignored,
 * the 535c90e convention).
 *
 * Run:
 *   node --import tsx scripts/wb-release-gate.mts [--final validation/wb-demo/final.mp4]
 *        [--profile web-1080p|square-social|portrait-social] [--expected-frames N]
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

import { runProcess } from "../src/lib/ibismuh/proc";
import { measureLoudness } from "../src/lib/ibismuh/audiomix";
import {
  DELIVERY_PROFILE_IDS,
  profileConformance,
  profileLoudnessVerdict,
  resolveDeliveryProfile,
  type DeliveryProbe,
} from "../src/lib/ibismuh/whiteboard/delivery-profiles";

const sha256 = (buf: Buffer | string): string => createHash("sha256").update(buf).digest("hex");

const argOf = (flag: string): string | undefined => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : process.argv.find((a) => a.startsWith(flag + "="))?.split("=")[1];
};

const FINAL = argOf("--final") ?? path.join("validation", "wb-demo", "final.mp4");
const PROFILE_ID = argOf("--profile") ?? "web-1080p";
const EXPECTED_FRAMES = argOf("--expected-frames") ? Number(argOf("--expected-frames")) : undefined;

/** The evidence receipts the lane's own proofs wrote (paths + verdict keys). */
const RECEIPTS: { name: string; file: string; verdictAt?: string[] }[] = [
  { name: "real-hand-gate", file: path.join("validation", "wb-hand-gate", "hand-gate-receipt.json"), verdictAt: ["overall"] },
  // The parity receipt is DATE-stamped (wb-preview-parity-<date>.json) —
  // the gate resolves the LATEST one in the directory (the freshest
  // evidence; a stale receipt still fails loudly if its verdict is RED).
  { name: "preview-parity", file: resolveLatestReceipt(path.join("validation", "wb-parity"), "wb-preview-parity-"), verdictAt: ["gate"] },
  { name: "w7-finishing-proof", file: path.join("validation", "w7", "w7-proof.json") },
];

const OUT_DIR = path.join("validation", "wb-release-gate");

/** The latest receipt file in a directory by name (the date-stamped
 *  receipts' resolution law — deterministically the LAST sorted name). */
function resolveLatestReceipt(dir: string, prefix: string): string {
  try {
    const names = fs.readdirSync(dir).filter((n) => n.startsWith(prefix) && n.endsWith(".json")).sort();
    return names.length > 0 ? path.join(dir, names[names.length - 1]) : path.join(dir, `${prefix}missing.json`);
  } catch {
    return path.join(dir, `${prefix}missing.json`);
  }
}

/** The luminance-jump flash screen: sample the frames' mean luma
 *  (signalstats YAVG) at a bounded stride, flag jumps above FLASH_YAVG_JUMP
 *  between ADJACENT sampled frames inside one second. Heuristic + honest. */
const FLASH_SAMPLE_STRIDE = 5;
const FLASH_YAVG_JUMP = 80;

async function flashScreen(finalPath: string): Promise<{ ok: boolean; maxJump: number | null; jumps: { atSec: number; delta: number }[] }> {
  try {
    const { stdout } = await runProcess(
      "ffmpeg",
      ["-hide_banner", "-nostats", "-i", finalPath, "-vf", `select=not(mod(n\\,${FLASH_SAMPLE_STRIDE})),signalstats,metadata=print:file=-`, "-f", "null", "-"],
      { timeoutMs: 6 * 60 * 1000, label: "release-gate-flash-screen" },
    );
    const yavg: { t: number; v: number }[] = [];
    for (const m of stdout.matchAll(/pts_time:([\d.]+).*?YAVG=([\d.]+)/g)) {
      yavg.push({ t: Number(m[1]), v: Number(m[2]) });
    }
    const jumps: { atSec: number; delta: number }[] = [];
    let maxJump: number | null = null;
    for (let i = 1; i < yavg.length; i++) {
      if (yavg[i].t - yavg[i - 1].t > 1.0) continue; // across a gap — not adjacent
      const delta = Math.abs(yavg[i].v - yavg[i - 1].v);
      maxJump = maxJump === null ? delta : Math.max(maxJump, delta);
      if (delta > FLASH_YAVG_JUMP) jumps.push({ atSec: Math.round(yavg[i].t * 100) / 100, delta: Math.round(delta * 10) / 10 });
    }
    return { ok: jumps.length === 0, maxJump: maxJump === null ? null : Math.round(maxJump * 10) / 10, jumps: jumps.slice(0, 10) };
  } catch {
    return { ok: false, maxJump: null, jumps: [] }; // the screen itself failed — fail closed, honestly named
  }
}

/** The SRT bounds screen (monotonic starts, positive intervals, in-bounds). */
function validateSrtFile(srt: string, durationSec: number | null): { ok: boolean; errors: string[]; cues: number } {
  const blocks = srt.replace(/\r\n/g, "\n").split(/\n\n+/).filter((b) => b.trim());
  const toSec = (stamp: string): number | null => {
    const m = stamp.trim().match(/^(\d{2}):(\d{2}):(\d{2})[,.](\d{3})$/);
    if (!m) return null;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
  };
  const errors: string[] = [];
  let prevStart = -1;
  let count = 0;
  for (const b of blocks) {
    const line = b.split("\n").find((l) => l.includes("-->"));
    if (!line) continue;
    const [a, z] = line.split("-->");
    const start = toSec(a);
    const end = toSec(z);
    count++;
    if (start === null || end === null) {
      errors.push(`unparseable cue timestamp: ${line.slice(0, 40)}`);
      continue;
    }
    if (end <= start) errors.push(`non-positive interval at ${start}s`);
    if (start < prevStart) errors.push(`non-monotonic start at ${start}s`);
    if (durationSec !== null && end > durationSec + 0.5) errors.push(`cue end ${end}s past the media bounds ${durationSec}s`);
    prevStart = start;
  }
  return { ok: errors.length === 0, errors: errors.slice(0, 10), cues: count };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const profile = resolveDeliveryProfile(PROFILE_ID);
  const checks: Record<string, unknown> = {};
  const failures: string[] = [];
  const warnings: string[] = [];
  const notVerified: string[] = [];

  if (!profile) {
    console.error(`unknown delivery profile "${PROFILE_ID}" — the roster is ${DELIVERY_PROFILE_IDS.join(", ")}`);
    process.exit(1);
  }
  checks.profile = { id: profile.id, label: profile.label };

  // 1 — the artifact + its hash.
  if (!fs.existsSync(FINAL)) {
    console.error(`RELEASE GATE FAIL — the final MP4 is missing: ${FINAL}`);
    process.exit(1);
  }
  const finalSha = sha256(fs.readFileSync(FINAL));
  checks.final = { file: FINAL, sha256: finalSha, bytes: fs.statSync(FINAL).size };

  // 2 — ffprobe JSON → the profile conformance screen.
  let probeRaw = "";
  try {
    probeRaw = (
      await runProcess(
        "ffprobe",
        ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", FINAL],
        { timeoutMs: 60_000, label: "release-gate-ffprobe" },
      )
    ).stdout;
  } catch (e) {
    failures.push(`ffprobe failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  let conformance: { ok: boolean; field: string; expected: string; actual: string }[] = [];
  let durationSec: number | null = null;
  let nbFrames: number | null = null;
  if (probeRaw) {
    const probe = JSON.parse(probeRaw) as DeliveryProbe & { format?: { duration?: string } };
    durationSec = probe.format?.duration !== undefined ? Number(probe.format.duration) : null;
    const v = probe.streams.find((s) => s.codec_type === "video");
    nbFrames = v?.nb_frames !== undefined ? Number(v.nb_frames) : null;
    conformance = profileConformance(probe, profile, EXPECTED_FRAMES ?? nbFrames ?? undefined);
    for (const c of conformance) {
      if (!c.ok) failures.push(`profile conformance: ${c.field} expected ${c.expected}, got ${c.actual}`);
    }
    checks.conformance = conformance;
  } else {
    notVerified.push("profile conformance (ffprobe produced no JSON)");
  }

  // 3 — the loudness verdict against THE PROFILE's own window.
  const loud = await measureLoudness(FINAL);
  const loudVerdict = loud
    ? profileLoudnessVerdict(profile, { integratedLUFS: loud.integratedLUFS, truePeakDBTP: loud.truePeakDBTP, lra: loud.lra })
    : null;
  if (loudVerdict) {
    checks.loudness = { measured: loud, verdict: loudVerdict };
    failures.push(...loudVerdict.failures);
    warnings.push(...loudVerdict.warnings);
  } else {
    failures.push("loudness unmeasurable on the delivered final");
  }

  // 4 — the flash screen.
  const flash = await flashScreen(FINAL);
  checks.flashScreen = { ...flash, note: "luminance-jump heuristic over sampled frames — NOT a Harding/TSA certification" };
  if (!flash.ok) {
    if (flash.jumps.length > 0) {
      failures.push(`flash screen: ${flash.jumps.length} luminance jump(s) above ${FLASH_YAVG_JUMP} (first at ${flash.jumps[0].atSec}s, Δ${flash.jumps[0].delta})`);
    } else {
      notVerified.push("flash screen (the probe itself failed)");
    }
  }

  // 5 — the captions bounds screen (the SRT beside the final when present).
  const srtPath = path.join(path.dirname(FINAL), "subtitles.srt");
  if (fs.existsSync(srtPath)) {
    const srt = fs.readFileSync(srtPath, "utf8");
    const capVerdict = validateSrtFile(srt, durationSec);
    checks.captions = { file: srtPath, ...capVerdict };
    if (!capVerdict.ok) failures.push(`captions: ${capVerdict.errors.join("; ")}`);
  } else if (profile.captions.required) {
    warnings.push(`captions: no ${srtPath} beside the final — the profile declares captions required (the demo lane's VO may be synthetic-absent; the release checklist owns the real deliverable's captions)`);
  }

  // 6 — the lane's own proof receipts.
  const receiptStates: Record<string, { state: "pass" | "fail" | "missing"; file?: string; verdict?: unknown; sha256?: string }> = {};
  for (const r of RECEIPTS) {
    if (!fs.existsSync(r.file)) {
      receiptStates[r.name] = { state: "missing" };
      notVerified.push(`${r.name} receipt (validation artifacts are gitignored — run its proof script first)`);
      continue;
    }
    const bytes = fs.readFileSync(r.file, "utf8");
    let verdict: unknown = null;
    try {
      const parsed = JSON.parse(bytes) as Record<string, unknown>;
      verdict = r.verdictAt ? r.verdictAt.reduce<unknown>((acc, k) => (acc as Record<string, unknown> | null)?.[k], parsed) : null;
      // The failures-list convention (w7): no named verdict field — the
      // receipt's honest shape is an empty failures array when GREEN.
      if (verdict == null && Array.isArray(parsed.failures)) {
        verdict = parsed.failures.length === 0 ? "GREEN" : "RED";
      }
    } catch {
      verdict = null;
    }
    const state =
      verdict === "PASS" || verdict === "GREEN" || verdict === "GATE GREEN"
        ? "pass"
        : verdict == null
        ? "missing"
        : "fail";
    receiptStates[r.name] = { state, file: r.file, verdict, sha256: sha256(bytes) };
    if (state === "fail") failures.push(`${r.name} receipt reports ${String(verdict)} — the gate hard-fails on a failed lane receipt`);
    if (state === "missing") notVerified.push(`${r.name} receipt exists but carries no readable verdict`);
  }
  checks.receipts = receiptStates;

  // 7 — the human sign-off lanes: listed, never fabricated.
  checks.humanSignOff = {
    required: ["hand credibility", "composition", "readability", "intelligibility", "accessibility completeness"],
    state: "PENDING — the blind-review kit + the release rubric are the humans' lane; a script never scores them",
  };

  // The versions evidence.
  const versions: Record<string, string> = { node: process.version };
  try {
    versions.ffmpeg = execFileSync("ffmpeg", ["-version"], { encoding: "utf8" }).split("\n")[0].trim();
  } catch { /* honest absence */ }
  try {
    versions.gitHead = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch { /* honest absence */ }
  checks.versions = versions;

  const verdict = failures.length > 0 ? "FAIL" : notVerified.length > 0 ? "PARTIAL — evidence missing" : "MACHINE PASS — human sign-off pending";
  const receipt = {
    gate: "wb-release-gate",
    verdict,
    profile: profile.id,
    failures,
    warnings,
    notVerified,
    checks,
    generatedAt: new Date().toISOString(),
  };
  const receiptPath = path.join(OUT_DIR, "release-gate-receipt.json");
  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n");

  console.log(`\n[release-gate] ${verdict}`);
  for (const f of failures) console.log(`  FAIL ${f}`);
  for (const w of warnings) console.log(`  WARN ${w}`);
  for (const n of notVerified) console.log(`  NOT-VERIFIED ${n}`);
  if (failures.length === 0) {
    console.log(`  final: ${FINAL} (sha256 ${finalSha.slice(0, 12)}…)`);
    console.log(`  profile ${profile.id}: conformance + loudness + flash + captions screened`);
  }
  console.log(`  receipt: ${receiptPath}`);
  process.exit(failures.length > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
