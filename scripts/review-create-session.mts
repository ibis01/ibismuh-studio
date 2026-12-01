#!/usr/bin/env node
/**
 * W-review — mint a blind review session from the REAL rendered kit
 * (Phase C's operator tool).
 *
 * Binds the CURRENT blind kit on disk into an immutable manifest: the
 * silent lane's codenamed finals (validation/w1/blind/*.mp4 — the key
 * maps code→aspect locally) and, when present, the narrated lane's
 * 16:9 final. Each clip lands in storage under a content-addressed key;
 * the stills sheets (one per clip) are tiled from the blind kit's frame
 * stills. The reviewer links print ONCE — the DB stores only token
 * hashes.
 *
 *   node --import tsx scripts/review-create-session.mts \
 *     --reviewers alice@example.com,bob@example.com,cara@example.com \
 *     [--label "W1+W1N release-candidate kit"] [--deadline 2026-12-08]
 *     [--include-narrated] [--base http://localhost:3000]
 *
 * Output: the session id + the reviewer links to distribute. The score
 * stays human: this tool mints the kit, nothing more.
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";

import { db } from "../src/lib/db";
import { createReviewSession } from "../src/lib/ibismuh/review/service";
import { put } from "../src/lib/ibismuh/storage";

const execFileP = promisify(execFile);

const sha256 = (b: Buffer | string): string =>
  createHash("sha256").update(b).digest("hex");

async function probeDurationSec(file: string): Promise<number> {
  const { stdout } = await execFileP("ffprobe", [
    "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file,
  ]);
  return Number(stdout.trim());
}

interface KitClip {
  /** The TRUTH label (server-side key only): what this clip actually is. */
  label: string;
  file: string;
  /** The per-clip frame stills (tiled into the sheet). */
  stills: string[];
}

async function loadKit(includeNarrated: boolean): Promise<KitClip[]> {
  const clips: KitClip[] = [];
  const blindDir = path.resolve("validation/w1/blind");
  if (!fs.existsSync(blindDir)) {
    throw new Error(
      "no blind kit found — run the W1 benchmark first (node --import tsx scripts/w1-whiteboard-benchmark.mts); the review kit mints from real rendered output"
    );
  }
  const key: Record<string, string> = JSON.parse(
    fs.readFileSync(path.join(blindDir, "key.json"), "utf8")
  );
  // ONLY the clips the CURRENT run's key names — the blind dir
  // accumulates stale codenames across runs (deterministic re-renders
  // overwrite their own, but a changed build mints a new code); key.json
  // is the run's own truth about what this kit IS.
  const mp4s = Object.keys(key)
    .map((code) => `${code}.mp4`)
    .filter((f) => fs.existsSync(path.join(blindDir, f)))
    .sort();
  for (const f of mp4s) {
    const code = f.replace(/\.mp4$/, "");
    clips.push({
      label: `W1 silent lane — ${key[code] ?? "unknown"} (${code})`,
      file: path.join(blindDir, f),
      stills: fs.readdirSync(blindDir)
        .filter((s) => s.startsWith(`${code}-P`) && s.endsWith(".jpg"))
        .sort()
        .map((s) => path.join(blindDir, s)),
    });
  }
  if (includeNarrated) {
    const narrated = path.resolve("validation/w1/narrated/aspect-16x9/final.mp4");
    if (!fs.existsSync(narrated)) {
      throw new Error("--include-narrated: the narrated lane has not run yet (w1-whiteboard-benchmark.mts --narrated)");
    }
    const stillsDir = path.resolve("validation/w1/narrated/aspect-16x9/frames");
    clips.push({
      label: "W1N narrated lane — 16:9 (real VO)",
      file: narrated,
      stills: fs.existsSync(stillsDir)
        ? fs.readdirSync(stillsDir).filter((s) => s.endsWith(".jpg")).sort()
            .map((s) => path.join(stillsDir, s))
        : [],
    });
  }
  if (clips.length === 0) throw new Error("the blind kit carries no clips");
  return clips;
}

/** Tile a clip's stills into ONE contact sheet (the after-second-watch
 * artifact). Returns the sheet path (null when the kit has no stills). */
async function tileSheet(clip: KitClip, outDir: string): Promise<string | null> {
  if (clip.stills.length === 0) return null;
  const out = path.join(outDir, `sheet-${sha256(clip.file).slice(0, 8)}.jpg`);
  if (fs.existsSync(out)) return out;
  const inputs = clip.stills.flatMap((s) => ["-i", s]);
  const n = clip.stills.length;
  // scale each to 640x360 then hstack — a readable single-row sheet.
  const filter =
    clip.stills.map((_, i) => `[${i}:v]scale=640:360[v${i}]`).join(";") +
    ";" +
    clip.stills.map((_, i) => `[v${i}]`).join("") +
    `hstack=inputs=${n}[out]`;
  await execFileP("ffmpeg", [
    "-y", "-v", "error", ...inputs,
    "-filter_complex", filter,
    "-map", "[out]", "-q:v", "4", out,
  ]);
  return out;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const reviewersArg = args.find((a) => a.startsWith("--reviewers="))?.split("=")[1];
  const labelArg = args.find((a) => a.startsWith("--label="))?.split("=")[1];
  const deadlineArg = args.find((a) => a.startsWith("--deadline="))?.split("=")[1];
  const includeNarrated = args.includes("--include-narrated");
  const base = args.find((a) => a.startsWith("--base="))?.split("=")[1] ?? "http://localhost:3000";
  if (!reviewersArg) throw new Error("--reviewers=<tag1,tag2,...> is required (at least three for the gate; five preferred)");
  const reviewers = reviewersArg.split(",").map((r) => r.trim()).filter(Boolean);
  if (reviewers.length < 3) {
    console.warn(
      "[review] WARNING: fewer than 3 reviewers — the verdict will read 'pending' until three submissions exist (the standing gate)"
    );
  }

  const clips = await loadKit(includeNarrated);
  console.log(`[review] minting kit: ${clips.length} clips, ${reviewers.length} reviewers`);

  // Content-addressed storage keys; the sheets land beside the clips.
  const scratch = fs.mkdtempSync(path.join("/tmp", "review-kit-"));
  const artifacts: {
    label: string;
    storageKey: string;
    sha256: string;
    durationSec: number;
    sheetStorageKey?: string | null;
  }[] = [];
  for (const clip of clips) {
    const bytes = fs.readFileSync(clip.file);
    const digest = sha256(bytes);
    const storageKey = `review-kits/${digest.slice(0, 16)}/clip.mp4`;
    await put(storageKey, bytes);
    let sheetStorageKey: string | null = null;
    try {
      const sheet = await tileSheet(clip, scratch);
      if (sheet) {
        sheetStorageKey = `review-kits/${digest.slice(0, 16)}/sheet.jpg`;
        await put(sheetStorageKey, fs.readFileSync(sheet));
      }
    } catch {
      sheetStorageKey = null; // a failed tile is a missing sheet, not a dead mint
    }
    artifacts.push({
      label: clip.label,
      storageKey,
      sha256: digest,
      durationSec: Math.round((await probeDurationSec(clip.file)) * 100) / 100,
      sheetStorageKey,
    });
    console.log(`[review]   + ${clip.label} (${artifacts[artifacts.length - 1].durationSec}s, sha ${digest.slice(0, 12)}…)`);
  }

  const created = await createReviewSession({
    label: labelArg ?? `W1 blind kit — ${new Date().toISOString().slice(0, 10)}`,
    artifacts,
    reviewers,
    deadlineAt: deadlineArg ? new Date(`${deadlineArg}T23:59:59Z`) : null,
    provenance: {
      mintedFrom: "validation/w1 (the frozen silent baseline + the narrated lane's local receipts)",
      note: "the manifest binds the exact artifact hashes; the media route re-verifies them on every serve",
    },
  });

  console.log(`\n[review] session ${created.sessionId} minted (manifest ${created.manifestHash.slice(0, 16)}…)`);
  console.log("[review] distribute these links (each reviewer sees a different order; the tokens exist ONLY here):\n");
  for (const r of created.reviewerLinks) {
    console.log(`  ${r.reviewerTag.padEnd(28)} ${base}/review?t=${r.token}`);
  }
  console.log(
    `\n[review] unmask when every reviewer has submitted (or after the deadline):\n` +
      `  curl -X POST -H "Authorization: Bearer <operator-token>" ${base}/api/review/sessions/${created.sessionId}/unmask\n`
  );
  await db.$disconnect();
}

main().catch((err) => {
  console.error("REVIEW KIT MINT FAILED:", err);
  process.exit(1);
});
