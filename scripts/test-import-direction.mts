// test-import-direction.mts — THE IMPORT-DIRECTION LAW (Slice A of the
// multi-engine repair).
//
// The law: a non-whiteboard LANE (graphics, advertisement, podcast,
// character, slides, 3D — server lib and client components both) must
// never import a whiteboard implementation module. Compatible lanes share
// the neutral render kernel (src/lib/ibismuh/render-kernel/*); sharing a
// substrate never merges lane identity. Before the kernel existed the
// graphics/ad/podcast/character rasterizers imported the launch args, the
// VO normalizer, the sentence tokenizer, the SVG geometry and the
// placement type FROM whiteboard — 30 banned imports, all retired this
// slice; this battery pins the boundary so it cannot regrow.
//
// The inverse law too: the KERNEL imports no lane package — it is
// infrastructure, below every lane.
//
// Run: npm run test:import-direction   (pure fs scan — CI step)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: string): void {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? `\n    ${detail}` : ""}`);
  }
}

// ---------- the scan ----------

/** Every .ts/.tsx file under `dir` (recursive). */
function walk(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) out.push(p);
  }
  return out;
}

/** The static import/`export from` specifiers of a file (strings only;
 *  dynamic `await import(...)` literals are caught too — a lane cannot
 *  smuggle the boundary behind a runtime import). */
function importSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const re = /(?:import|export)\s+(?:type\s+)?[\s\S]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|export\s+type\s*\{[\s\S]*?\}\s*from\s*["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    specs.push(m[1] ?? m[2] ?? m[3]);
  }
  // Bare `import "x"` side-effect lines.
  for (const m2 of source.matchAll(/^\s*import\s+["']([^"']+)["']/gm)) specs.push(m2[1]);
  return specs;
}

/** Resolve a specifier to a repo-internal module path, or null when it is
 *  external (npm) — external packages are out of scope for this law. */
function repoInternal(file: string, spec: string): string | null {
  if (!spec.startsWith(".") && !spec.startsWith("@/")) return null;
  const base = spec.startsWith("@/")
    ? path.join(ROOT, "src", spec.slice(2))
    : path.resolve(path.dirname(file), spec);
  for (const cand of [base, `${base}.ts`, `${base}.tsx`, `${base}.mts`, path.join(base, "index.ts")]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
  }
  return base; // unresolvable — treat as internal-but-missing; the boundary check below still applies textually
}

/** The banned-lane files: every server module of the non-whiteboard lanes
 *  (their packages + the flat lane files) and their client components. */
const BANNED_DIR_PREFIXES = [
  "src/lib/ibismuh/graphics/",
  "src/lib/ibismuh/advertisement/",
  "src/lib/ibismuh/podcast/",
  "src/lib/ibismuh/characters/",
  "src/components/ibismuh/graphics/",
  "src/components/ibismuh/advertisement/",
  "src/components/ibismuh/podcast/",
  "src/components/ibismuh/characters/",
];
const BANNED_FILES = [
  "src/lib/ibismuh/slides.ts",
  "src/lib/ibismuh/slides-kinetic.ts",
  "src/lib/ibismuh/render3d.ts",
  "src/lib/ibismuh/scene3d.ts",
];

function rel(p: string): string {
  return path.relative(ROOT, p).replaceAll("\\", "/");
}

// ---------- 1. banned lanes never import whiteboard ----------

const laneFiles = [
  ...BANNED_DIR_PREFIXES.flatMap((d) => walk(path.join(ROOT, d))),
  ...BANNED_FILES.map((f) => path.join(ROOT, f)),
].filter((f) => fs.existsSync(f));

const violations: string[] = [];
for (const file of laneFiles) {
  const source = fs.readFileSync(file, "utf8");
  for (const spec of importSpecifiers(source)) {
    const resolved = repoInternal(file, spec);
    if (resolved && rel(resolved).includes("whiteboard/")) {
      violations.push(`${rel(file)} → ${spec}`);
    }
  }
}
check(
  "banned lanes import no whiteboard module",
  violations.length === 0,
  violations.length > 0 ? `${violations.length} violation(s):\n    ${violations.join("\n    ")}` : undefined,
);
check(
  "the scan saw the lane files (guard against a silent empty scan)",
  laneFiles.length >= 15,
  `only ${laneFiles.length} files scanned`,
);

// ---------- 2. the kernel imports no lane package ----------

const kernelFiles = walk(path.join(ROOT, "src/lib/ibismuh/render-kernel"));
const kernelViolations: string[] = [];
for (const file of kernelFiles) {
  const source = fs.readFileSync(file, "utf8");
  for (const spec of importSpecifiers(source)) {
    const resolved = repoInternal(file, spec);
    if (!resolved) continue;
    const r = rel(resolved);
    if (
      r.includes("ibismuh/graphics/") ||
      r.includes("ibismuh/advertisement/") ||
      r.includes("ibismuh/podcast/") ||
      r.includes("ibismuh/characters/") ||
      r.includes("ibismuh/whiteboard/") ||
      r === "src/lib/ibismuh/slides.ts" ||
      r === "src/lib/ibismuh/slides-kinetic.ts" ||
      r === "src/lib/ibismuh/render3d.ts"
    ) {
      kernelViolations.push(`${rel(file)} → ${spec}`);
    }
  }
}
check(
  "render-kernel imports no lane package (infrastructure stays below every lane)",
  kernelViolations.length === 0,
  kernelViolations.length > 0 ? kernelViolations.join("\n    ") : undefined,
);
check("the kernel exists with its modules", kernelFiles.length >= 6, `${kernelFiles.length} files`);

// ---------- 3. the compatibility shims really shim ----------

const shims: Array<[string, string]> = [
  ["src/lib/ibismuh/whiteboard/svg.ts", "../render-kernel/svg"],
  ["src/lib/ibismuh/whiteboard/preview-clock.ts", "../render-kernel/frame-clock"],
];
for (const [shimPath, target] of shims) {
  const source = fs.readFileSync(path.join(ROOT, shimPath), "utf8");
  check(
    `${shimPath} re-exports the kernel module`,
    source.includes(target),
    "shim does not point at the kernel — the moved module has a second copy",
  );
}

// ---------- verdict ----------

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
