// Opt-in, operator-provisioned, offline Story narration. No SDK/provider fallback.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { sha256Hex } from "../canonical";
import type { AudioReceipt } from "../audio-receipt";
import { isLocalNarrationVoiceId, isClassicLocalNarrationVoice } from "../studio-catalogs";
import type { TtsResult } from "./zai-tts";
import { directAuditionIdentity, extraPiperVoice } from "./direct-voice-contract";
import { localVoiceModelSelection } from "./local-voice-files";

const exec = promisify(execFile);
const MAX_PARTS = 180;
const MAX_TOTAL_CHARS = 18000;
const MAX_PART_CHARS = 1000;
const MAX_PART_SECONDS = 120;
const MAX_TOTAL_SECONDS = 600;
const MAX_BATCH_MS = 25 * 60 * 1000;
const MAX_PROCESS_BUFFER = 128 * 1024;
const processLocalVoice = globalThis as typeof globalThis & { __ibismuhLocalVoiceRunning?: boolean };

export function localNarrationIdentity(voice: string): { provider: string; model: string; sampleRate: number } | null {
  return isLocalNarrationVoiceId(voice) ? directAuditionIdentity(voice) : null;
}

export function localNarrationTextHash(text: string): string {
  return sha256Hex(text.replace(/\s+/g, " ").trim());
}

/** Old local voice receipts must not be reused after changing the selected voice/text. */
export function narrationReceiptMatchesVoice(receipt: AudioReceipt | null, voice: string, text?: string): boolean {
  if (!receipt) return false;
  const identity = localNarrationIdentity(voice);
  if (identity) return receipt.provider === identity.provider && receipt.model === identity.model &&
    typeof text === "string" && receipt.narrationTextHash === localNarrationTextHash(text);
  if (/^(?:kokoro|piper):/i.test(voice)) return false;
  return receipt.provider !== "kokoro-local" && receipt.provider !== "piper-local";
}

export class LocalNarrationError extends Error {
  constructor(message: string, public readonly status = 502) { super(message); }
}

/** Validate the worker's exact canonical PCM contract rather than trusting stdout metadata. */
export function parseLocalNarrationWav(bytes: Uint8Array, expectedSampleRate: number): TtsResult {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const marker = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes.length < 46 || marker(0) !== "RIFF" || marker(8) !== "WAVE" || marker(12) !== "fmt " || marker(36) !== "data") {
    throw new LocalNarrationError("local voice returned an invalid PCM WAV");
  }
  const dataBytes = view.getUint32(40, true);
  if (view.getUint32(4, true) !== bytes.length - 8 || view.getUint32(16, true) !== 16 || view.getUint16(20, true) !== 1 ||
      view.getUint16(22, true) !== 1 || view.getUint32(24, true) !== expectedSampleRate || view.getUint32(28, true) !== expectedSampleRate * 2 ||
      view.getUint16(32, true) !== 2 || view.getUint16(34, true) !== 16 || dataBytes !== bytes.length - 44 || dataBytes % 2 !== 0 ||
      dataBytes > expectedSampleRate * 2 * MAX_PART_SECONDS) {
    throw new LocalNarrationError("local voice returned invalid PCM metadata");
  }
  // An empty/silent output is not a measured narration success.
  let nonSilent = false;
  for (let i = 44; i < bytes.length; i += 2) {
    if (Math.abs(view.getInt16(i, true)) > 16) { nonSilent = true; break; }
  }
  if (!nonSilent) throw new LocalNarrationError("local voice returned silent audio");
  return { wav: bytes, durationMs: Math.round(dataBytes / (expectedSampleRate * 2) * 1000), sampleRate: expectedSampleRate, channels: 1 };
}

export interface LocalNarrationBatch {
  parts: TtsResult[];
  modelLoadMs: number;
  partWallMs: number[];
  maxRssKiB: number;
}

/** Fully measured per-sentence outputs from a single loaded local model (one process/batch). */
export async function synthesizeLocalNarrationParts(texts: string[], voice: string, options?: { signal?: AbortSignal; audition?: boolean }): Promise<LocalNarrationBatch> {
  // Exact native project voices only; callers own the Story/Slides lane gate.
  const identity = options?.audition === true ? directAuditionIdentity(voice) : localNarrationIdentity(voice);
  if (!identity || (options?.audition !== true && !isLocalNarrationVoiceId(voice))) throw new LocalNarrationError("unknown local Story voice", 400);
  if (!Array.isArray(texts) || texts.length < 1 || texts.length > MAX_PARTS || texts.some(t => typeof t !== "string" || !t.trim() || t.length > MAX_PART_CHARS) ||
      texts.reduce((sum, t) => sum + t.length, 0) > MAX_TOTAL_CHARS) {
    throw new LocalNarrationError("local Story narration exceeds the bounded sentence or text limit", 400);
  }
  const purpose = options?.audition === true ? "audition" : !isClassicLocalNarrationVoice(voice) ? "project" : undefined;
  const python = process.env.IBISMUH_LOCAL_TTS_PYTHON;
  const selected=localVoiceModelSelection(voice);
  const extra=extraPiperVoice(voice);
  if (!python || !isAbsolute(python) || !selected) {
    throw new LocalNarrationError(`local Story voice is not configured — set IBISMUH_LOCAL_TTS_PYTHON and ${extra?"IBISMUH_PIPER_EXTRA_MODEL_DIR":"IBISMUH_LOCAL_TTS_MODEL_DIR"} to operator-provisioned absolute paths`, 503);
  }
  const modelDir=selected.directory;
  if (options?.signal?.aborted) throw new LocalNarrationError("local voice audition cancelled", 499);
  if (options?.audition && (texts.length !== 1 || texts[0].length > 300)) throw new LocalNarrationError("local audition is limited to 300 characters", 400);
  if (processLocalVoice.__ibismuhLocalVoiceRunning) throw new LocalNarrationError("local Story voice is busy — retry after the active narration finishes", 429);
  processLocalVoice.__ibismuhLocalVoiceRunning = true;
  let dir: string | undefined;
  try {
    dir = await mkdtemp(resolve(tmpdir(), "ibismuh-story-voice-"));
    const request = resolve(dir, "request.json");
    await writeFile(request, JSON.stringify({ texts, voice, ...(purpose ? { purpose } : {}) }), { encoding: "utf8", mode: 0o600 });
    try {
      await exec(python, [resolve(process.cwd(), "scripts/story-local-tts.py"), "--model-dir", modelDir, "--request", request, "--out", dir], {
        cwd: dir,
        timeout: options?.audition ? 45_000 : MAX_BATCH_MS,
        signal: options?.signal,
        maxBuffer: MAX_PROCESS_BUFFER,
        killSignal: "SIGKILL",
        windowsHide: true,
        // Do not inherit provider credentials or other app secrets. Model files are local-only.
        env: { NODE_ENV: "production", PATH: "/usr/bin:/bin", HOME: dir, TMPDIR: dir, LANG: "C.UTF-8", PYTHONUTF8: "1", HF_HUB_OFFLINE: "1", TRANSFORMERS_OFFLINE: "1", OMP_NUM_THREADS: "4", OPENBLAS_NUM_THREADS: "1", MKL_NUM_THREADS: "1" },
      });
    } catch {
      if (options?.signal?.aborted) throw new LocalNarrationError("local voice audition cancelled", 499);
      let phase: string | undefined;
      try { phase = JSON.parse(await readFile(resolve(dir, "error.json"), "utf8")).phase; } catch { /* no child receipt */ }
      throw new LocalNarrationError(phase === "configuration" || phase === "model-load"
        ? "local Story voice failed model or runtime verification — check pinned model files and Python packages in the setup guide"
        : "local Story voice could not complete the bounded synthesis — check the local CPU runtime and retry; no fallback was used", phase === "configuration" || phase === "model-load" ? 503 : 502);
    }
    if (options?.signal?.aborted) throw new LocalNarrationError("local voice audition cancelled", 499);
    const report = JSON.parse(await readFile(resolve(dir, "receipt.json"), "utf8"));
    if (report.voice !== voice || (purpose !== undefined && report.purpose !== purpose) || !Array.isArray(report.parts) || report.parts.length !== texts.length ||
        !Number.isFinite(report.modelLoadMs) || report.modelLoadMs < 0 || !Number.isFinite(report.maxRssKiB) || report.maxRssKiB < 0) {
      throw new LocalNarrationError("local Story voice returned invalid measurement evidence");
    }
    if(extra){
      const proof=report.extraModel;
      if(!proof||Object.keys(proof).length!==3||proof.model!==extra.model||proof.revision!==extra.revision||
        !proof.sha256||Object.keys(proof.sha256).length!==3||proof.sha256.model!==extra.sha256.model||
        proof.sha256.config!==extra.sha256.config||proof.sha256.card!==extra.sha256.card){
        throw new LocalNarrationError("local Piper voice returned invalid pinned model evidence");
      }
    }
    const parts: TtsResult[] = [];
    let totalSamples = 0;
    for (let i = 0; i < texts.length; i++) {
      const file = resolve(dir, `${String(i).padStart(3, "0")}.wav`);
      const info = await stat(file);
      if (!info.isFile() || info.size > identity.sampleRate * MAX_PART_SECONDS * 2 + 44) {
        throw new LocalNarrationError("local Story voice part exceeded the WAV size limit");
      }
      const part = parseLocalNarrationWav(await readFile(file), identity.sampleRate);
      const frames = (part.wav.length - 44) / 2;
      if (report.parts[i]?.frames !== frames || report.parts[i]?.sampleRate !== identity.sampleRate ||
          !Number.isFinite(report.parts[i]?.wallMs) || report.parts[i].wallMs < 0) {
        throw new LocalNarrationError("local Story voice measurement did not match decoded PCM");
      }
      totalSamples += frames;
      if (totalSamples > identity.sampleRate * MAX_TOTAL_SECONDS) throw new LocalNarrationError("local Story narration exceeds ten minutes");
      parts.push(part);
    }
    return { parts, modelLoadMs: report.modelLoadMs, partWallMs: report.parts.map((p: { wallMs: number }) => p.wallMs), maxRssKiB: report.maxRssKiB };
  } catch (error) {
    if (error instanceof LocalNarrationError) throw error;
    throw new LocalNarrationError("local Story voice failed to return verified narration; no fallback was used");
  } finally {
    try { if (dir) await rm(dir, { recursive: true, force: true }); } finally { processLocalVoice.__ibismuhLocalVoiceRunning = false; }
  }
}
