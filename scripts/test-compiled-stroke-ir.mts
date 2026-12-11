#!/usr/bin/env node
// compiled-stroke-ir — the M1 Compiled Stroke IR laws (the selective
// internal-redesign program; the contract is
// docs/whiteboard/m0-stroke-architecture-audit-2026-12-11.md §3/§8).
//
// Pinned here (M0 §8 — the M1 acceptance battery):
//   1. DETERMINISM    — identical input compiles to byte-identical
//                       serialization and an identical fingerprint.
//   2. SUBPATH LAW    — a compound `d` compiles to one stroke per `M` with
//                       `<id>#<i>` ids and a warning; single-subpath elements
//                       compile clean.
//   3. ROLE LAW       — the engine's own suffix conventions (-od/-h/
//                       -g<i>-<j>/-ul) resolve to closed roles, once.
//   4. BLOCK LAW      — penGroup blocks, fill blocks with bbox-containment
//                       dependencies (fill-after-outline as data), main
//                       fallback; empty blocks impossible; the block graph
//                       closes (enforced by the parser too).
//   5. ORDER LAW      — explicit drawOrder pins 0..k-1; the unlisted
//                       remainder follows document order (DrawableIr v1's
//                       law mirrored); drawOrder covers every stroke once.
//   6. MEASUREMENT    — per-stroke length/bbox/start/end ride the real
//                       pathSegments ground truth.
//   7. PROVENANCE     — content hash = sha256 of the fragment; version-first
//                       fail-closed parse; fingerprint mismatch refuses;
//                       foreign receipts and foreign extractions refuse.
//   8. ROUND TRIP     — parse(serialize(x)) ≡ x on a representative set.
//   9. ADDITIVE-ABSENT— no penGroups/no drawOrder/no suffixes compile with
//                       honest defaults (blk-main, outline roles). No
//                       invented semantics.
//  10. THE LIGHTBULB  — the real `lightbulb-wb` library asset compiles into
//                       its authored strokes and blocks in draw order, and
//                       the sketch pass's derived retraces ride as
//                       `overdraw` strokes of their elements.
//
// Run: npm run test:compiled-stroke-ir   (pure — no DB, no DOM, no network)

import { createHash } from "node:crypto";

import {
  compileStrokeGeometry,
  parseCompiledGeometry,
  serializeCompiledGeometry,
  COMPILED_STROKE_IR_VERSION,
  STROKE_COMPILER_VERSION,
} from "../src/lib/ibismuh/whiteboard/compiled-stroke-ir";
import type { CompiledAssetGeometry } from "../src/lib/ibismuh/whiteboard/compiled-stroke-ir";
import { ASSETS, extractAsset } from "../src/lib/ibismuh/whiteboard/assets";
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { withSketchPasses } from "../src/lib/ibismuh/whiteboard/sketch";
import { pathSegments, sanitizeSvg, totalLength } from "../src/lib/ibismuh/whiteboard/svg";

let passed = 0;
let failed = 0;
const failures: string[] = [];
let suite = "";

function suiteStart(name: string) {
  suite = name;
  console.log(`\n◆ ${name}`);
}

function ok(cond: unknown, msg?: string) {
  if (cond) return;
  throw new Error(msg ?? `assertion failed in "${suite}"`);
}

function eq(actual: unknown, expected: unknown, msg?: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) return;
  throw new Error(msg ?? `expected ${b}, got ${a} (in "${suite}")`);
}

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    failures.push(`${suite} — ${name}: ${err instanceof Error ? err.message : String(err)}`);
    console.log(`  ✗ ${name}`);
  }
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function asset(partial: Partial<WhiteboardAsset> & { id: string; svg: string }): WhiteboardAsset {
  return {
    id: partial.id,
    svg: sanitizeSvg(partial.svg),
    viewBox: partial.viewBox ?? { w: 100, h: 100 },
    tags: partial.tags ?? ["test"],
    role: partial.role,
    penGroups: partial.penGroups,
    drawOrder: partial.drawOrder,
  };
}

function compile(a: WhiteboardAsset, validation?: Parameters<typeof compileStrokeGeometry>[0]["validation"]) {
  return compileStrokeGeometry({ asset: a, extracted: extractAsset(a), sourceKind: "library", validation });
}

// --- fixtures -------------------------------------------------------------------

const TWO_STROKES_SVG = `
  <path id="alpha" d="M 10 10 L 90 10" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
  <path id="beta" d="M 10 30 L 90 30" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
`;

// --- the battery -----------------------------------------------------------------

await suiteStart("1 — determinism");
await test("double compile is byte-identical (serialization + fingerprint)", () => {
  const a = asset({ id: "det", svg: TWO_STROKES_SVG });
  const d1 = compile(a);
  const d2 = compile(a);
  eq(serializeCompiledGeometry(d1), serializeCompiledGeometry(d2));
  eq(d1.fingerprint, d2.fingerprint);
  ok(d1.fingerprint.length === 64, "fingerprint is sha256 hex");
});

await suiteStart("2 — the subpath law");
await test("a compound `d` compiles to one stroke per M with #i ids and a warning", () => {
  const a = asset({
    id: "compound",
    svg: `<path id="multi" d="M 10 10 L 50 10 M 10 30 L 50 30 M 10 50 L 50 50" fill="none" stroke="#1d3557" stroke-width="4"/>`,
  });
  const doc = compile(a);
  eq(doc.strokes.length, 3);
  eq(doc.strokes.map((s) => s.id), ["multi#0", "multi#1", "multi#2"]);
  eq(doc.strokes.map((s) => s.subpathIndex), [0, 1, 2]);
  eq(
    doc.warnings.filter((w) => w.code === "multi-subpath-split").length,
    1,
    "exactly one split warning",
  );
  ok(doc.warnings[0].detail.includes("3 subpaths"));
});
await test("a single-subpath element compiles clean (no warning, index 0, bare id)", () => {
  const doc = compile(asset({ id: "single", svg: TWO_STROKES_SVG }));
  eq(doc.warnings.length, 0);
  eq(doc.strokes.map((s) => s.subpathIndex), [0, 0]);
  eq(doc.strokes.map((s) => s.id), ["alpha", "beta"]);
});

await suiteStart("3 — the role law (the engine's own suffix conventions, resolved once)");
await test("the sketch pass's derived retrides and hatches ride closed roles", () => {
  // A filled shape (fill only) gains a `-h` hatch; the stroked shape gains a
  // `-od` retrace — exactly what withSketchPasses mints at registration.
  const a = asset({
    id: "derived",
    svg: `
      <path id="face" d="M 20 20 L 80 20 L 80 80 L 20 80 Z" fill="#e9c46a"/>
      <path id="rim" d="M 20 20 L 80 20 L 80 80 L 20 80 Z" fill="none" stroke="#1d3557" stroke-width="5"/>
    `,
  });
  const sketched = withSketchPasses(a.svg, a.id);
  const doc = compileStrokeGeometry({
    asset: { ...a, svg: sketched.svg },
    extracted: extractAsset({ ...a, svg: sketched.svg }),
    sourceKind: "library",
  });
  const face = doc.strokes.find((s) => s.id === "face");
  ok(face, "the base face stroke exists");
  eq(face.role, "fill-region", "filled + unstroked = fill-region");
  const hatch = doc.strokes.find((s) => s.id === "face-h");
  ok(hatch, "the derived hatch stroke exists");
  eq(hatch.role, "hatch");
  eq(hatch.source, "derived-sketch");
  const retrace = doc.strokes.find((s) => s.id === "rim-od");
  ok(retrace, "the derived retrace stroke exists");
  eq(retrace.role, "overdraw");
  eq(retrace.source, "derived-sketch");
  // The hatch lives in the face's fill block; the fill block depends on the
  // containing element block (the rim) — fill-after-outline as DATA.
  const fillBlock = doc.blocks.find((b) => b.id === "blk-fill-face");
  ok(fillBlock, "the face fill block exists");
  eq(fillBlock.kind, "fill");
  ok(fillBlock.strokes.includes("face-h"), "the hatch is a member of its shape's fill block");
  eq(fillBlock.dependsOn, ["blk-main"], "the fill depends on the containing element block");
});
await test("glyph-mode contours and underlines resolve to glyph roles", () => {
  const a = asset({
    id: "glyphy",
    svg: `
      <path id="word-g0-0" d="M 10 10 L 20 10" fill="#1d3557" stroke="#1d3557" stroke-width="3"/>
      <path id="word-g0-1" d="M 30 10 L 40 10" fill="#1d3557" stroke="#1d3557" stroke-width="3"/>
      <path id="word-ul" d="M 10 20 L 40 20" fill="none" stroke="#1d3557" stroke-width="3"/>
    `,
  });
  const doc = compile(a);
  eq(
    doc.strokes.map((s) => s.role),
    ["glyph-contour", "glyph-contour", "underline"],
  );
  eq(doc.strokes[0].source, "glyph");
  const glyphBlock = doc.blocks.find((b) => b.id === "blk-glyph");
  ok(glyphBlock && glyphBlock.kind === "glyph-word" && glyphBlock.strokes.length === 2);
  const ulBlock = doc.blocks.find((b) => b.id === "blk-underline");
  ok(ulBlock && ulBlock.kind === "annotation");
});
await test("an asset whose role is label marks its base strokes label", () => {
  const a = asset({
    id: "lab",
    role: "label",
    svg: `<path id="lab-line" d="M 10 10 L 90 10" fill="none" stroke="#1d3557" stroke-width="4"/>`,
  });
  const doc = compile(a);
  eq(doc.strokes[0].role, "label");
});

await suiteStart("4 — the block law");
await test("penGroup members form their own blocks; the rest falls to blk-main", () => {
  const a = asset({
    id: "grouped",
    penGroups: { body: ["alpha"], trim: ["beta"] },
    svg: `
      <path id="alpha" d="M 10 10 L 90 10" fill="none" stroke="#1d3557" stroke-width="4"/>
      <path id="beta" d="M 10 30 L 90 30" fill="none" stroke="#e63946" stroke-width="4"/>
      <path id="gamma" d="M 10 50 L 90 50" fill="none" stroke="#457b9d" stroke-width="4"/>
    `,
  });
  const doc = compile(a);
  const body = doc.blocks.find((b) => b.id === "blk-body");
  const trim = doc.blocks.find((b) => b.id === "blk-trim");
  const main = doc.blocks.find((b) => b.id === "blk-main");
  ok(body && trim && main, "all three blocks exist");
  eq(body.kind, "element");
  eq(body.role, "body");
  eq(body.strokes, ["alpha"]);
  eq(trim.strokes, ["beta"]);
  eq(main.strokes, ["gamma"]);
  ok(doc.blocks.every((b) => b.strokes.length > 0), "no empty blocks");
});
await test("block bounds are the union of member bounds", () => {
  const a = asset({
    id: "bounds",
    svg: `
      <path id="p1" d="M 10 10 L 30 10" fill="none" stroke="#1d3557" stroke-width="2"/>
      <path id="p2" d="M 20 40 L 90 40" fill="none" stroke="#1d3557" stroke-width="2"/>
    `,
  });
  const doc = compile(a);
  const main = doc.blocks.find((b) => b.id === "blk-main");
  ok(main);
  // p1: x 10..30 (stroke-width ignored — geometry bounds), p2: 20..90.
  ok(Math.abs(main.bounds.x - 10) < 1e-6 && Math.abs(main.bounds.w - 80) < 1e-6, `got ${JSON.stringify(main.bounds)}`);
  ok(Math.abs(main.bounds.y - 10) < 1e-6 && Math.abs(main.bounds.h - 30) < 1e-6);
});
await test("a fill with no containing element block is honestly dependency-free", () => {
  const a = asset({
    id: "lonefill",
    svg: `<path id="dot" d="M 40 40 L 60 40 L 60 60 L 40 60 Z" fill="#e9c46a"/>`,
  });
  const doc = compile(a);
  const fillBlock = doc.blocks.find((b) => b.id === "blk-fill-dot");
  ok(fillBlock, "the fill block exists");
  eq(fillBlock.dependsOn, [], "no invented dependency");
});

await suiteStart("5 — the order law (DrawableIr v1 mirrored)");
await test("explicit drawOrder pins 0..k-1; the unlisted remainder follows document order", () => {
  const a = asset({
    id: "ordered",
    drawOrder: ["beta", "alpha"],
    svg: `
      <path id="alpha" d="M 10 10 L 90 10" fill="none" stroke="#1d3557" stroke-width="4"/>
      <path id="beta" d="M 10 30 L 90 30" fill="none" stroke="#1d3557" stroke-width="4"/>
      <path id="gamma" d="M 10 50 L 90 50" fill="none" stroke="#1d3557" stroke-width="4"/>
    `,
  });
  const doc = compile(a);
  eq(doc.drawOrder, ["beta", "alpha", "gamma"]);
  eq(doc.strokes.find((s) => s.id === "beta").order, 0);
  eq(doc.strokes.find((s) => s.id === "alpha").order, 1);
  eq(doc.strokes.find((s) => s.id === "gamma").order, 2);
});
await test("drawOrder covers every stroke exactly once (the parser enforces it too)", () => {
  const doc = compile(asset({ id: "cover", svg: TWO_STROKES_SVG }));
  eq(doc.drawOrder.length, doc.strokes.length);
  eq(new Set(doc.drawOrder).size, doc.strokes.length);
  const tampered = JSON.parse(serializeCompiledGeometry(doc)) as CompiledAssetGeometry;
  tampered.drawOrder = ["alpha"];
  let threw: unknown = null;
  try {
    parseCompiledGeometry(JSON.stringify(tampered));
  } catch (err) {
    threw = err;
  }
  ok(threw instanceof Error && /drawOrder/.test(String(threw)), `got: ${String(threw)}`);
});

await suiteStart("6 — measurement rides the real geometry");
await test("per-stroke length/bbox/start/end match pathSegments ground truth", () => {
  const doc = compile(asset({ id: "measured", svg: TWO_STROKES_SVG }));
  const segs = pathSegments(`M 10 10 L 90 10`);
  const truth = totalLength(segs);
  const alpha = doc.strokes.find((s) => s.id === "alpha");
  ok(Math.abs(alpha.length - truth) < 1e-9, `length ${alpha.length} vs ${truth}`);
  eq(alpha.start, { x: 10, y: 10 });
  eq(alpha.end, { x: 90, y: 10 });
  eq(alpha.closed, false);
  eq(alpha.points.length, segs[0].points.length, "the flattened points are the ground truth points");
  eq(alpha.points[0], { x: 10, y: 10 });
});
await test("a closed subpath carries closed=true and its full ring", () => {
  const doc = compile(
    asset({
      id: "closed",
      svg: `<path id="ring" d="M 20 20 L 80 20 L 80 80 L 20 80 Z" fill="none" stroke="#1d3557" stroke-width="4"/>`,
    }),
  );
  const ring = doc.strokes[0];
  eq(ring.closed, true);
  eq(ring.start, ring.end, "a Z-closed ring starts and ends at the same point");
  ok(ring.length > 0);
});

await suiteStart("7 — provenance + fail-closed");
await test("content hash = sha256 of the sanitized fragment; compiler + params stamps ride", () => {
  const a = asset({ id: "prov", svg: TWO_STROKES_SVG });
  const doc = compile(a);
  eq(doc.source.contentHash, sha256(a.svg));
  eq(doc.compilerVersion, STROKE_COMPILER_VERSION);
  eq(doc.paramsFingerprint.length, 64);
  eq(doc.version, COMPILED_STROKE_IR_VERSION);
});
await test("version-first parse refusal + fingerprint tamper-evidence", () => {
  const doc = compile(asset({ id: "tamper", svg: TWO_STROKES_SVG }));
  const wrong = JSON.parse(serializeCompiledGeometry(doc)) as CompiledAssetGeometry;
  wrong.version = 99;
  let threw: unknown = null;
  try {
    parseCompiledGeometry(JSON.stringify(wrong));
  } catch (err) {
    threw = err;
  }
  ok(threw instanceof Error && /version/.test(String(threw)), `got: ${String(threw)}`);

  const flipped = JSON.parse(serializeCompiledGeometry(doc)) as CompiledAssetGeometry;
  flipped.strokes[0].points[0].x = 10.001;
  threw = null;
  try {
    parseCompiledGeometry(JSON.stringify(flipped));
  } catch (err) {
    threw = err;
  }
  ok(threw instanceof Error && /fingerprint mismatch/.test(String(threw)), `got: ${String(threw)}`);
});
await test("foreign validation receipts and foreign extractions refuse to compile", () => {
  const a = asset({ id: "foreign", svg: TWO_STROKES_SVG });
  let threw: unknown = null;
  try {
    compileStrokeGeometry({
      asset: a,
      extracted: extractAsset(a),
      sourceKind: "library",
      validation: { assetId: "other-asset", ok: true, findings: [] },
    });
  } catch (err) {
    threw = err;
  }
  ok(threw instanceof Error && /foreign receipts/.test(String(threw)), `got: ${String(threw)}`);

  const other = asset({ id: "other-asset", svg: TWO_STROKES_SVG });
  threw = null;
  try {
    compileStrokeGeometry({ asset: a, extracted: extractAsset(other), sourceKind: "library" });
  } catch (err) {
    threw = err;
  }
  ok(threw instanceof Error && /foreign geometry/.test(String(threw)), `got: ${String(threw)}`);
});
await test("a validation receipt rides the document (checks run, failures surfaced)", () => {
  const a = asset({ id: "receipted", svg: TWO_STROKES_SVG });
  const doc = compileStrokeGeometry({
    asset: a,
    extracted: extractAsset(a),
    sourceKind: "library",
    validation: { assetId: "receipted", ok: false, findings: [{ check: "caps", ok: false, reason: "stroke-width missing" }] },
  });
  eq(doc.validationReceipt.ran, true);
  eq(doc.validationReceipt.findingCount, 1);
  eq(doc.validationReceipt.failedChecks, ["caps"]);
  ok(doc.validationReceipt.checksRun.length > 0, "the check roster rides");
});

await suiteStart("8 — round trip");
await test("parse(serialize(x)) ≡ x across a representative set", () => {
  const set = [
    asset({ id: "plain", svg: TWO_STROKES_SVG }),
    asset({
      id: "compound",
      svg: `<path id="multi" d="M 10 10 L 50 10 M 10 30 L 50 30" fill="none" stroke="#1d3557" stroke-width="4"/>`,
    }),
    asset({
      id: "filled",
      svg: `<path id="face" d="M 20 20 L 80 20 L 80 80 L 20 80 Z" fill="#e9c46a"/>`,
    }),
    asset({
      id: "grouped",
      penGroups: { g: ["alpha"] },
      drawOrder: ["beta", "alpha"],
      svg: `
        <path id="alpha" d="M 10 10 L 90 10" fill="none" stroke="#1d3557" stroke-width="4"/>
        <path id="beta" d="M 10 30 L 90 30" fill="none" stroke="#1d3557" stroke-width="4"/>
      `,
    }),
  ];
  for (const a of set) {
    const doc = compile(a);
    const back = parseCompiledGeometry(serializeCompiledGeometry(doc));
    eq(serializeCompiledGeometry(back), serializeCompiledGeometry(doc), `round trip for ${a.id}`);
    eq(back.fingerprint, doc.fingerprint);
  }
});

await suiteStart("9 — additive-absent (no invented semantics)");
await test("no penGroups, no drawOrder, no suffixes → blk-main, outline roles, honest defaults", () => {
  const doc = compile(asset({ id: "plain", svg: TWO_STROKES_SVG }));
  eq(doc.blocks.length, 1);
  eq(doc.blocks[0].id, "blk-main");
  eq(doc.blocks[0].kind, "element");
  eq(doc.blocks[0].dependsOn, []);
  eq(doc.strokes.map((s) => s.role), ["outline", "outline"]);
  eq(doc.strokes.map((s) => s.source), ["authored", "authored"]);
  eq(doc.strokes.map((s) => s.direction), ["forward", "forward"]);
});
await test("rejected extractor elements surface as warnings, never silence", () => {
  const a = asset({
    id: "rejected",
    svg: `<path id="over" d="M 0 0 ${"L 1 0 ".repeat(600)}" fill="none" stroke="#1d3557" stroke-width="4"/>
          <path id="good" d="M 10 10 L 90 10" fill="none" stroke="#1d3557" stroke-width="4"/>`,
  });
  const doc = compile(a);
  ok(doc.strokes.some((s) => s.id === "good"), "the drawable stroke compiled");
  eq(doc.strokes.some((s) => s.sourcePathId === "over"), false, "the over-budget element is not drawable");
  ok(doc.warnings.some((w) => w.code === "rejected-elements" && w.pathId === "over"), "the rejection is a warning");
});

await suiteStart("10 — the lightbulb (the M1 acceptance exemplar)");
await test("the real library asset compiles into its authored strokes and blocks", () => {
  const bulb = ASSETS.find((a) => a.id === "lightbulb-wb");
  ok(bulb, "lightbulb-wb is registered");
  const doc = compile(bulb);
  eq(doc.viewBox, { w: 120, h: 130 });
  eq(doc.strokes.map((s) => s.id), ["lb-bulb", "lb-base1", "lb-base2", "lb-filament", "lb-ray-l", "lb-ray-r"]);
  eq(doc.drawOrder, doc.strokes.map((s) => s.id), "document order = draw order");
  eq(doc.strokes.every((s) => s.role === "outline"), true, "stroke-only art → outline roles");
  eq(doc.blocks.length, 1, "no penGroups → one honest element block");
  eq(doc.blocks[0].strokes.length, 6);
  ok(doc.blocks[0].bounds.w > 0 && doc.blocks[0].bounds.h > 0);
});
await test("the sketch pass's retraces ride as overdraw strokes of their elements", () => {
  const bulb = ASSETS.find((a) => a.id === "lightbulb-wb");
  ok(bulb, "lightbulb-wb is registered");
  const sketched = withSketchPasses(bulb.svg, bulb.id);
  ok(sketched.stats.overdraws > 0, `the pass derived retraces (${JSON.stringify(sketched.stats)})`);
  const doc = compileStrokeGeometry({
    asset: { ...bulb, svg: sketched.svg },
    extracted: extractAsset({ ...bulb, svg: sketched.svg }),
    sourceKind: "library",
  });
  const odStrokes = doc.strokes.filter((s) => s.id.endsWith("-od"));
  eq(odStrokes.length, sketched.stats.overdraws, "every derived retrace is a compiled stroke");
  eq(odStrokes.every((s) => s.role === "overdraw" && s.source === "derived-sketch"), true);
  ok(
    odStrokes.every((s) => s.blockId === "blk-main"),
    "derived retraces stay with their element's block",
  );
});

// --- teardown -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
