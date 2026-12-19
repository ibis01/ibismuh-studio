/** WB-02B — build artifacts-ledger.json: SHA-256 of every evidence artifact
 *  at execution time (the PR #104/#109 ledger precedent). Committed files
 *  are hashed from docs/demos/wb02b-graph-extraction/; the session-local
 *  video artifacts are pinned from validation/wb02b-videos/. */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const evidenceDir = path.join(root, "docs", "demos", "wb02b-graph-extraction");
const videosDir = path.join(root, "validation", "wb02b-videos");

const sha256File = (f: string): string => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");

const artifacts: Record<string, string> = {};
const addDir = (dir: string, prefix: string): void => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      addDir(full, `${prefix}${entry.name}/`);
    } else if (entry.name !== "artifacts-ledger.json") {
      artifacts[`${prefix}${entry.name}`] = sha256File(full);
    }
  }
};
addDir(evidenceDir, "");

const volatile: Record<string, string> = {};
const videoFiles: Array<[string, string]> = [
  ["variant-A/final.mp4", "videos/variant-A.mp4"],
  ["variant-B/final.mp4", "videos/variant-B.mp4"],
  ["variant-C/final.mp4", "videos/variant-C.mp4"],
  ["variant-D/final.mp4", "videos/variant-D.mp4"],
  ["contact-sheet-A.png", "videos/contact-sheet-A.png"],
  ["contact-sheet-B.png", "videos/contact-sheet-B.png"],
  ["contact-sheet-C.png", "videos/contact-sheet-C.png"],
  ["contact-sheet-D.png", "videos/contact-sheet-D.png"],
  ["contact-sheet-all-variants.png", "videos/contact-sheet-all-variants.png"],
];
for (const [local, key] of videoFiles) {
  const full = path.join(videosDir, local);
  if (fs.existsSync(full)) artifacts[key] = sha256File(full);
  else console.error(`  WARNING: video artifact missing: ${local}`);
}
const summary = path.join(videosDir, "render-summary.json");
if (fs.existsSync(summary)) volatile["videos/render-summary.json"] = sha256File(summary);

const ledger = {
  probe: "wb02b-artifacts-ledger",
  note: "SHA-256 of every evidence artifact at execution time; regenerable artifacts re-emit byte-identically from the committed scripts (see reproduction.md); the four MP4s + contact sheets ride the channel-limited replay (PR #104/#109 precedent)",
  artifacts,
  volatile,
};
fs.writeFileSync(path.join(evidenceDir, "artifacts-ledger.json"), JSON.stringify(ledger, null, 2) + "\n");
console.log(`ledger: ${Object.keys(artifacts).length} pinned artifacts, ${Object.keys(volatile).length} volatile`);
