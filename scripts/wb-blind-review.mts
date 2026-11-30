// W1-B — the blind-review CLI (the machinery the receipt's "human blind
// gate" sentence rides). Three commands, one state directory:
//
//   node --import tsx scripts/wb-blind-review.mts package
//       Reads validation/wb-demo/receipt.json + render/final.mp4, cuts one
//       clip per scene (the scene's own delivered clock), strips every
//       engine tell, and writes:
//         blind-review/package.json   — the judge sheet (opaque keys)
//         blind-review/private.json   — itemKey→sceneKey (OPERATOR ONLY)
//         blind-review/clips/item-*.mp4
//
//   node --import tsx scripts/wb-blind-review.mts vote --file votes.json
//       Validates each vote against the package (fail-closed) and merges
//       the accepted ones into blind-review/votes.json; refusals are
//       printed with their reasons and counted in the receipt.
//
//   node --import tsx scripts/wb-blind-review.mts aggregate
//       Computes the blind receipt (per-criterion pass rates, Krippendorff
//       alpha, verdicts) into blind-review/receipt.json and prints it.
//
import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";

import {
  aggregateBlindVotes,
  buildBlindReviewPackage,
  validateBlindVotes,
  type BlindVote,
} from "../src/lib/ibismuh/whiteboard/blind-review";

const execFileAsync = promisify(execFile);
const OUT_DIR = path.resolve("validation/wb-demo");
const BR_DIR = path.join(OUT_DIR, "blind-review");
const CLIPS_DIR = path.join(BR_DIR, "clips");
const RECEIPT_PATH = path.join(OUT_DIR, "receipt.json");
const FINAL_PATH = path.join(OUT_DIR, "render", "final.mp4");
const PKG_PATH = path.join(BR_DIR, "package.json");
const PRIVATE_PATH = path.join(BR_DIR, "private.json");
const VOTES_PATH = path.join(BR_DIR, "votes.json");
const AGG_PATH = path.join(BR_DIR, "receipt.json");

const stage = (process.argv[2] ?? "").toLowerCase();

if (stage === "package") {
  if (!fs.existsSync(RECEIPT_PATH)) {
    throw new Error(`missing ${RECEIPT_PATH} — run the demo render (wb-demo-genuine-stroke.mts assemble) first`);
  }
  if (!fs.existsSync(FINAL_PATH)) {
    throw new Error(`missing ${FINAL_PATH}`);
  }
  const receipt = JSON.parse(fs.readFileSync(RECEIPT_PATH, "utf8")) as {
    project?: { title?: string; scenes?: string[] };
    render?: { scenes?: { sceneId: string; durationMs: number }[] };
  };
  const scenes = receipt.render?.scenes ?? [];
  if (scenes.length === 0) throw new Error("receipt carries no scene clock — nothing to blind");
  fs.mkdirSync(CLIPS_DIR, { recursive: true });

  // Cut one clip per scene on its delivered clock (the receipt's own numbers).
  let t = 0;
  const sceneClips: { sceneKey: string; clipPath: string; durationSec: number }[] = [];
  for (const [i, s] of scenes.entries()) {
    const durSec = Math.max(0.5, s.durationMs / 1000);
    const clipPath = path.join(CLIPS_DIR, `scene-${i + 1}-src.mp4`);
    await execFileAsync(
      "ffmpeg",
      [
        "-y", "-v", "error",
        "-ss", t.toFixed(3),
        "-i", FINAL_PATH,
        "-t", durSec.toFixed(3),
        "-c", "copy",
        clipPath,
      ],
      { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 }
    );
    sceneClips.push({ sceneKey: s.sceneId ?? `scene-${i + 1}`, clipPath: `clips/scene-${i + 1}-src.mp4`, durationSec: durSec });
    t += durSec;
  }

  const built = buildBlindReviewPackage({
    subjectIdentity: `${receipt.project?.title ?? "unknown"}|${path.basename(FINAL_PATH)}`,
    scenes: sceneClips,
    createdAt: new Date().toISOString(),
  });
  fs.writeFileSync(PKG_PATH, JSON.stringify(built.pkg, null, 2));
  fs.writeFileSync(PRIVATE_PATH, JSON.stringify(built.privateMap, null, 2));
  console.log(`package: ${PKG_PATH}`);
  console.log(`private map (OPERATOR ONLY): ${PRIVATE_PATH}`);
  console.log(`clips: ${sceneClips.length} (opaque keys, scrambled order)`);
  console.log(`subject: ${built.pkg.subject}`);
  process.exit(0);
}

if (stage === "vote") {
  const fileIdx = process.argv.indexOf("--file");
  if (fileIdx === -1 || !process.argv[fileIdx + 1]) {
    throw new Error("usage: vote --file votes.json");
  }
  const votesPath = process.argv[fileIdx + 1];
  if (!fs.existsSync(PKG_PATH)) throw new Error(`missing ${PKG_PATH} — run "package" first`);
  const pkg = JSON.parse(fs.readFileSync(PKG_PATH, "utf8"));
  const incoming = JSON.parse(fs.readFileSync(votesPath, "utf8")) as BlindVote[];
  const existing: BlindVote[] = fs.existsSync(VOTES_PATH)
    ? (JSON.parse(fs.readFileSync(VOTES_PATH, "utf8")) as BlindVote[])
    : [];
  const { accepted, refused } = validateBlindVotes(incoming, pkg);
  // Merge by (judgeId, itemKey, criterion) — a re-vote REPLACES the earlier
  // one from the same judge on the same pair (last-write-wins, visible).
  const byKey = new Map(existing.map((v) => [`${v.judgeId}|${v.itemKey}|${v.criterion}`, v]));
  for (const v of accepted) byKey.set(`${v.judgeId}|${v.itemKey}|${v.criterion}`, v);
  fs.writeFileSync(VOTES_PATH, JSON.stringify([...byKey.values()], null, 2));
  console.log(`accepted ${accepted.length} vote(s); refused ${refused.length}:`);
  for (const r of refused) console.log(`  REFUSED ${r.vote.judgeId}/${r.vote.criterion}/${r.vote.itemKey}: ${r.reason}`);
  process.exit(0);
}

if (stage === "aggregate") {
  if (!fs.existsSync(PKG_PATH) || !fs.existsSync(VOTES_PATH)) {
    throw new Error('missing package.json / votes.json — run "package" and "vote" first');
  }
  const pkg = JSON.parse(fs.readFileSync(PKG_PATH, "utf8"));
  const votes = JSON.parse(fs.readFileSync(VOTES_PATH, "utf8")) as BlindVote[];
  const { accepted, refused } = validateBlindVotes(votes, pkg);
  const receipt = aggregateBlindVotes(accepted, pkg, refused.length);
  fs.writeFileSync(AGG_PATH, JSON.stringify(receipt, null, 2));
  console.log(`=== blind review — ${receipt.subject} ===`);
  console.log(`judges: ${receipt.judges} · votes counted: ${receipt.votesCounted} · refused: ${receipt.votesRefused}`);
  for (const c of receipt.perCriterion) {
    console.log(
      `  ${c.criterion}: ${c.verdict.toUpperCase()} — pass ${c.passCount} / fail ${c.failCount} / flag ${c.flagCount}` +
        `${c.passRate !== null ? ` · rate ${c.passRate}` : ""}${c.alpha !== null ? ` · α ${c.alpha}` : " · α n/c"}`
    );
    console.log(`    ${c.reason}`);
  }
  console.log(`OVERALL: ${receipt.overall.toUpperCase()}`);
  console.log(`receipt: ${AGG_PATH}`);
  process.exit(0);
}

throw new Error(`unknown stage "${stage}" — use package, vote, or aggregate`);
