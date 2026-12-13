#!/usr/bin/env node
/**
 * R6 — the `e2/` boundary battery (mission M1, next slice; audit §1.4/§10 R6).
 *
 *   node --import tsx scripts/test-whiteboard-e2-boundary.mts
 *
 * The disposition (audit §1.4 option (b)): `whiteboard/e2/` is designated
 * THE research harness — a complete second engine (own schemas, animator
 * `evaluateFrame`, composer, rasterizer, encoder, renderer, sample project)
 * that is deliberately NOT wired into any production route or queue
 * handler. The M0 audit verified that fact at the audited SHA
 * (`SOURCE_VERIFIED`); the drift this battery kills is the silent kind:
 * nothing fails today when a route grows an import of the harness, so the
 * "no second production renderer" verdict can rot without a pin.
 *
 * The law, in four pins:
 *   1. PRODUCTION WALL — every code file under src/ (excluding the harness
 *      directory itself) carries ZERO references to `whiteboard/e2` —
 *      static import, dynamic import, require, re-export, or comment: the
 *      production surface cannot reach the harness, full stop.
 *   2. ALLOWLIST EXACT — the set of code files outside the harness that DO
 *      reference `whiteboard/e2` equals EXACTLY the three named harness
 *      scripts (subset checks rot; equality catches a new script silently
 *      adopting the second engine).
 *   3. HARNESS ALIVE — the three scripts exist on disk and each still
 *      references the harness (a disposition of designation without a
 *      live harness is a lie — the structural claim cannot hold quietly).
 *   4. DESIGNATION RECORD — `src/lib/ibismuh/whiteboard/e2/README.md`
 *      exists, names this battery, and states the disposition verbatim
 *      (research harness, not a production renderer; audit §1.4, §10 R6).
 *
 * Evidence class: TEST_VERIFIED (this battery). Docs-only surface beyond
 * the battery itself: the designation README; no production code, CI,
 * schemas, or migrations are touched.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const HARNESS_DIR = path.join(ROOT, "src/lib/ibismuh/whiteboard/e2");
const HARNESS_REL = "src/lib/ibismuh/whiteboard/e2";
const MARKER = "whiteboard/e2";
const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]);

const HARNESS_SCRIPTS = [
  "scripts/render-sample-whiteboard-e2.mts",
  "scripts/render-validation-run.mts",
  "scripts/test-whiteboard-e2.mts",
];

// This battery names the harness path itself (it must, to scan for it) —
// it is a sanctioned SELF-reference, part of the expected allowlist, so a
// new adopter cannot hide behind the battery's own marker.
const BATTERY_REL = "scripts/test-whiteboard-e2-boundary.mts";

let passed = 0;
const failures: string[] = [];
function ok(msg: string): void {
  passed += 1;
  console.log(`  ✓ ${msg}`);
}
function fail(pin: string, msg: string): void {
  failures.push(pin);
  console.error(`  ✗ ${pin}: ${msg}`);
}

function* walk(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

function isCodeFile(rel: string): boolean {
  return CODE_EXTENSIONS.has(path.extname(rel));
}

function referencesToMarker(abs: string): number[] {
  const lines = fs.readFileSync(abs, "utf8").split("\n");
  const hits: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes(MARKER)) hits.push(i + 1);
  }
  return hits;
}

function rel(abs: string): string {
  return path.relative(ROOT, abs).split(path.sep).join("/");
}

async function pin(name: string, body: () => void): Promise<void> {
  console.log(`\n[${name}]`);
  body();
}

async function main(): Promise<void> {
  if (!fs.existsSync(HARNESS_DIR)) {
    console.error("FATAL — the harness directory is gone entirely; the disposition cannot be evaluated");
    process.exit(1);
  }

  // ------------------------------------------------------------------
  await pin("pin 1 — the production wall: src/ (minus the harness) never references the harness", () => {
    const srcDir = path.join(ROOT, "src");
    const offenders: string[] = [];
    let scanned = 0;
    for (const abs of walk(srcDir)) {
      const r = rel(abs);
      if (!isCodeFile(r)) continue;
      if (r === HARNESS_REL || r.startsWith(`${HARNESS_REL}/`)) continue;
      scanned += 1;
      const hits = referencesToMarker(abs);
      if (hits.length > 0) {
        offenders.push(`${r} (lines ${hits.join(", ")})`);
      }
    }
    if (offenders.length > 0) {
      fail(
        "pin 1",
        `the production surface references the research harness — the boundary is breached: ${offenders.join(" · ")}`,
      );
      return;
    }
    ok(`zero references across ${scanned} src/ code files (harness excluded)`);
  });

  // ------------------------------------------------------------------
  await pin("pin 2 — the importer allowlist is EXACTLY the three named harness scripts", () => {
    const importers: string[] = [];
    for (const dir of ["src", "scripts", "voice-server", "preview"]) {
      const absDir = path.join(ROOT, dir);
      if (!fs.existsSync(absDir)) continue;
      for (const abs of walk(absDir)) {
        const r = rel(abs);
        if (!isCodeFile(r)) continue;
        if (r.startsWith(`${HARNESS_REL}/`)) continue;
        if (referencesToMarker(abs).length > 0) importers.push(r);
      }
    }
    importers.sort();
    const expected = [...HARNESS_SCRIPTS, BATTERY_REL].sort();
    const unexpected = importers.filter((f) => !expected.includes(f));
    const missing = expected.filter((f) => !importers.includes(f));
    if (unexpected.length > 0 || missing.length > 0) {
      fail(
        "pin 2",
        `allowlist drift — unexpected importers: [${unexpected.join(", ")}]; named scripts that lost their reference: [${missing.join(", ")}]`,
      );
      return;
    }
    ok(`importers == { ${importers.join(", ")} } (exact equality)`);
  });

  // ------------------------------------------------------------------
  await pin("pin 3 — the harness scripts exist and still exercise the harness", () => {
    const dead: string[] = [];
    for (const s of HARNESS_SCRIPTS) {
      const abs = path.join(ROOT, s);
      if (!fs.existsSync(abs)) {
        dead.push(`${s} (missing)`);
        continue;
      }
      if (referencesToMarker(abs).length === 0) {
        dead.push(`${s} (exists but no longer references the harness)`);
      }
    }
    if (dead.length > 0) {
      fail("pin 3", `the designated research harness is going dead — the disposition claim rots: ${dead.join(" · ")}`);
      return;
    }
    ok(`all ${HARNESS_SCRIPTS.length} harness scripts live and referencing e2/`);
  });

  // ------------------------------------------------------------------
  await pin("pin 4 — the designation record exists and names this battery", () => {
    const readmeAbs = path.join(HARNESS_DIR, "README.md");
    if (!fs.existsSync(readmeAbs)) {
      fail("pin 4", "src/lib/ibismuh/whiteboard/e2/README.md is missing — the designation is unwritten");
      return;
    }
    const text = fs.readFileSync(readmeAbs, "utf8");
    const mustName = [
      "research harness",
      "not a production renderer",
      "test-whiteboard-e2-boundary",
      "audit §1.4",
      "R6",
    ];
    const absent = mustName.filter((m) => !text.includes(m));
    if (absent.length > 0) {
      fail("pin 4", `the designation record is missing required content: ${absent.join(" · ")}`);
      return;
    }
    ok("the designation record states the disposition and names this battery");
  });

  // ------------------------------------------------------------------
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.error(`FAILED PINS: ${failures.join(" · ")}`);
    process.exit(1);
  }
  console.log("ALL CHECKS PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
