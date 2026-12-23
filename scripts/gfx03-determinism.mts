// GFX-SPRINT-03 — the DETERMINISM INVESTIGATION (WP-01h).
//
// Film C produced different MP4 hashes from identical document inputs
// (sprint-02 evidence: b3781502 / 4bd6f2bc / b3781502 across three
// renders; doc strict-write hash constant; 4/5 representative frames
// constant; only the 05-c5 frame extraction differed). This probe
// renders the EXACT committed film-c doc twice and compares every layer
// the brief names:
//   1. the canonical document hash (strict write — must be identical)
//   2. the per-scene/window encode products (rasterizer + encoder truth)
//   3. the decoded frame hashes (ffmpeg → raw rgb24, what viewers see)
//   4. the container metadata (ffprobe: encoder tags, creation times)
//   5. the MP4 file hash + a byte-level diff of the two containers
//
// Run: node --import tsx scripts/gfx03-determinism.mts
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { validateGraphicsDoc, parseGraphicsDoc, type GraphicsDoc } from "../src/lib/ibismuh/graphics/types";
import { renderGraphics } from "../src/lib/ibismuh/graphics/render";

const execFileP = promisify(execFile);
const sha = (p: string) => createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const shaBuf = (b: Buffer) => createHash("sha256").update(b).digest("hex");

async function main() {
  const docPath = process.argv[2] ?? path.join("docs", "demos", "gfx-sprint-02", "film-c", "graphics-doc.json");
  const raw = fs.readFileSync(docPath, "utf8");
  const parsed = parseGraphicsDoc(raw);
  if (parsed === null) throw new Error("doc unreadable");
  const validated = validateGraphicsDoc(JSON.parse(raw));
  if (validated.doc === null) throw new Error("doc invalid: " + validated.errors.join("; "));
  const doc: GraphicsDoc = validated.doc;
  console.log(`[doc] ${doc.title}; scenes=${doc.scenes.length}; strictWrite sha256=${shaBuf(Buffer.from(raw))}`);

  const runs: string[] = [];
  for (const run of ["run1", "run2"]) {
    const outDir = path.join("docs", "demos", "gfx-sprint-03", "determinism", run);
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const t0 = Date.now();
    const result = await renderGraphics(doc, { outDir });
    console.log(`[${run}] ${result.file} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    runs.push(result.file);
  }

  const [a, b] = runs;
  const hashA = sha(a), hashB = sha(b);
  console.log(`[mp4] run1=${hashA.slice(0, 16)} run2=${hashB.slice(0, 16)} identical=${hashA === hashB}`);

  // The scene/window encode products (the frames dirs are cleaned by the
  // renderer after each scene encode — the persisted per-scene files are
  // the rasterizer+encoder truth).
  const dirA = path.dirname(a), dirB = path.dirname(b);
  const files = fs.readdirSync(dirA).filter((f) => /^(scene|window)-\d+\.mp4$/.test(f)).sort();
  let productDiffs = 0;
  for (const f of files) {
    const fa = path.join(dirA, f), fb = path.join(dirB, f);
    if (!fs.existsSync(fb)) { console.log(`[product] ${f}: MISSING in run2`); productDiffs++; continue; }
    if (sha(fa) !== sha(fb)) { console.log(`[product] ${f}: BYTES DIFFER`); productDiffs++; }
  }
  console.log(`[products] ${files.length} compared, ${productDiffs} differ`);

  // The decoded truth (what a viewer's pixels are).
  const decA = await execFileP("ffmpeg", ["-v", "error", "-i", a, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  const decB = await execFileP("ffmpeg", ["-v", "error", "-i", b, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  const decAHash = shaBuf(decA.stdout), decBHash = shaBuf(decB.stdout);
  console.log(`[decoded] run1=${decAHash.slice(0, 16)} run2=${decBHash.slice(0, 16)} identical=${decAHash === decBHash}`);

  // The container metadata.
  for (const [name, f] of [["run1", a], ["run2", b]] as const) {
    const probe = await execFileP("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", f]);
    const fmt = JSON.parse(probe.stdout).format ?? {};
    console.log(`[meta] ${name}: format=${fmt.format_name}; tags=${JSON.stringify(fmt.tags ?? {})}`);
  }

  // The byte-level diff (WHERE the containers differ).
  if (hashA !== hashB) {
    const ba = fs.readFileSync(a), bb = fs.readFileSync(b);
    const n = Math.min(ba.length, bb.length);
    const diffs: number[] = [];
    for (let i = 0; i < n; i++) if (ba[i] !== bb[i]) diffs.push(i);
    console.log(`[bytes] sizes=${ba.length}/${bb.length}; differing bytes=${diffs.length}`);
    for (const i of diffs.slice(0, 6)) {
      const ctx = (buf: Buffer) => buf.slice(Math.max(0, i - 24), i + 24).toString("latin1").replace(/[^\x20-\x7e]/g, ".");
      console.log(`[byte@${i}] A="${ctx(ba)}" B="${ctx(bb)}"`);
    }
  }
}

main().catch((err) => { console.error("DETERMINISM PROBE FAILED:", err?.message ?? err); process.exit(1); });
