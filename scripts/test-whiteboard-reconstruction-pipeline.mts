#!/usr/bin/env node
/**
 * Whiteboard reconstruction PIPELINE battery — Unlimited-SVG Phases 2–6.
 *
 *   node --import tsx scripts/test-whiteboard-reconstruction-pipeline.mts
 *   (wired into `npm run check` beside test:whiteboard-reconstruction-fixtures)
 *
 * WHAT THIS IS: the fixture-validated proof that the reconstruction LANE
 * works end-to-end against the REAL production admission wall — with a
 * clearly-labeled FakeProvider standing in for the model. NO model
 * inference runs here and NO model-output quality claim is made anywhere
 * (the honest NOT-TESTED verdicts live in
 * docs/whiteboard/unlimited-svg-feasibility-report.md; model feasibility
 * stays NOT VERIFIED until a BF16 GPU runs the Phase 1 experiment).
 *
 * What IS proven (master prompt §12 test classes):
 *   1. preprocess: the 2048 policy (alpha→white, gray pad) is deterministic
 *      byte-for-byte on double-run (§12.2 determinism law).
 *   2. extract: the SVG span law + the census names every unsupported
 *      feature BEFORE sanitization (§7.1 — no silent permits).
 *   3. normalize: THE FINITENESS GATE closes the recorded Phase-1 gap
 *      (non-finite coordinates now fail the candidate, never degrade
 *      silently); stroke-only compounds split; fill-carrying compounds
 *      retire to review; shapes→paths; inheritance materializes; pure
 *      translate bakes; gradients flatten to first stop; ids namespace;
 *      double-runs are byte-identical.
 *   4. pipeline: candidates flow through the REAL wall
 *      (validateUploadedSvg — transport → sniff → sanitize → budgets →
 *      W3) — admitted candidates compile into the existing WhiteboardAsset
 *      contract (drawOrder/penGroups/role/textMode), refusals produce
 *      receipts with reasons, the raw output stays recoverable (§6.2).
 *   5. classify: honest statuses (strokes vs fills vs unsupported vs
 *      compound-review), evidence strings, review-required flags.
 *   6. engine integration (§10): the compiled asset schedules through the
 *      REAL planner (buildGeometry → scheduleScene), the genuineness
 *      receipt reports fills as reveals (progressiveShare < 1 — never
 *      inflated), and handAt rides the active path deterministically.
 *   7. provider seam: unconfigured endpoint ⇒ null provider (new jobs fail
 *      clearly, nothing else changes); a failing provider produces a
 *      rejected RECEIPT, not a crash.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const RECEIPT_PATH = "validation/wb-reconstruction-pipeline-receipt.json";
const receiptOut: Record<string, unknown> = { battery: "scripts/test-whiteboard-reconstruction-pipeline.mts", modelInferenceRun: false, checks: [] as string[] };
function pass(name: string, detail: Record<string, unknown> = {}) {
  (receiptOut.checks as unknown[]).push({ name, ...detail });
  console.log(`  PASS ${name}`);
}

// ---------------------------------------------------------------------------
// The model-shaped fixture (a realistic reconstruction output: groups with
// inherited paint, a translate, a compound stroke path, fills, a gradient,
// a scaled decoration, an unresolvable paint server, ASCII text).
// ---------------------------------------------------------------------------
const FIXTURE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
  <g id="frame" transform="translate(10,20)" fill="none" stroke="#1a1a1a" stroke-width="4" stroke-linecap="round">
    <path id="outline-box" d="M0 0 H120 V80 H0 Z"/>
    <path id="compound-strokes" d="M10 10 L 30 30 M 40 10 L 60 30"/>
  </g>
  <g id="ink" stroke="#1a1a1a" stroke-width="4" stroke-linecap="round">
    <path id="dot-outline" fill="none" d="M182 60 a18 18 0 1 0 36 0 a18 18 0 1 0 -36 0"/>
    <circle id="dot" cx="200" cy="60" r="12" fill="#3b82f6" stroke="none"/>
    <path id="panel-outline" fill="none" d="M150 120 h80 v40 h-80 Z"/>
    <path id="panel" d="M158 128 h64 v24 h-64 Z" fill="#3b82f6" stroke="none"/>
    <path id="badge-outline" fill="none" d="M300 220 h60 v24 h-60 Z"/>
    <rect id="badge" x="308" y="226" width="44" height="12" fill="url(#glow)" stroke="none"/>
    <path id="grad-stroke" fill="none" d="M320 40 L 330 50" stroke="url(#nope)"/>
  </g>
  <defs><linearGradient id="glow"><stop stop-color="#f59e0b"/><stop offset="1" stop-color="#ef4444"/></linearGradient></defs>
  <path id="scale-deco" d="M0 0 L 20 0" transform="scale(2)" stroke="#111111" stroke-width="3" fill="none"/>
  <text id="title" x="20" y="280" font-size="24" fill="#111111">Car engine</text>
</svg>`;

function fakeProviderFor(output: () => string | null) {
  return {
    id: "fixture-provider",
    async capabilities() {
      return {
        id: "fixture-provider",
        model: "fixture/svg-emitter",
        preprocess: { longEdge: 2048, alphaPolicy: "composited-white" as const, padBackground: "#808080" },
        maxInputBytes: 8 * 1024 * 1024,
        maxOutputBytes: 2 * 1024 * 1024,
        available: true,
      };
    },
    async reconstruct(_input: { image: Buffer; mime: string }) {
      const svgText = output();
      const hash = createHash("sha256").update(svgText ?? "").digest("hex");
      return {
        svgText,
        receipt: {
          providerId: "fixture-provider",
          model: "fixture/svg-emitter",
          preprocessing: {
            inputWidth: 2048,
            inputHeight: 2048,
            paddedSize: 2048,
            alphaPolicy: "composited-white" as const,
          },
          rawOutputHash: hash,
          rawBytes: Buffer.byteLength(svgText ?? "", "utf8"),
          implementation: "fixture-provider" as const,
          completedAt: new Date(0).toISOString(),
        },
      };
    },
  };
}

const RESERVED = new Set<string>(["up-existing"]);

// ---------------------------------------------------------------------------
// 1 — preprocess determinism + the alpha/flatten law
// ---------------------------------------------------------------------------
await test("recon pipeline: preprocess is deterministic and composites alpha onto white", async () => {
  const { preprocessForReconstruction } = await import("../src/lib/ibismuh/whiteboard/reconstruction/preprocess");
  // 2×1 RGBA: pixel 0 fully transparent (10,20,30,0), pixel 1 opaque red.
  const rawBuf = Buffer.from([10, 20, 30, 0, 200, 30, 40, 255]);
  const png = await sharp(rawBuf, { raw: { width: 2, height: 1, channels: 4 } }).png().toBuffer();
  const a = await preprocessForReconstruction({ image: png, mime: "image/png" });
  const b = await preprocessForReconstruction({ image: png, mime: "image/png" });
  assert.equal(createHash("sha256").update(a.png).digest("hex"), createHash("sha256").update(b.png).digest("hex"), "byte-identical double run");
  assert.equal(a.paddedSize, 2048, "padded canvas is 2048");
  assert.equal(a.contentWidth, 2048, "long edge scales to 2048 (upscale allowed — ImageOps.pad law)");
  assert.equal(a.contentHeight, 1024, "short edge aspect-locks");
  // The transparent pixel lands white (flatten BEFORE resize); the opaque
  // red pixel survives. Content area starts at y = (2048-1024)/2 = 512;
  // sample WELL inside each source pixel's upscaled region (lanczos blends
  // the boundary — a 2px-wide source spans half the canvas each).
  const { data, info } = await sharp(a.png).raw().toBuffer({ resolveWithObject: true });
  const px = (x: number, y: number) => {
    const o = (y * info.width + x) * info.channels;
    return [data[o], data[o + 1], data[o + 2]];
  };
  const white = px(200, 700);
  assert.ok(white[0] > 245 && white[1] > 245 && white[2] > 245, `transparent composited onto white (got ${white.join(",")})`);
  const red = px(1800, 700);
  assert.ok(red[0] > 150 && red[1] < 100, `opaque ink survives (got ${red.join(",")})`);
  pass("preprocess: deterministic double-run + alpha→white + 2048 pad policy");
});

// ---------------------------------------------------------------------------
// 2 — extraction + census (BEFORE sanitization)
// ---------------------------------------------------------------------------
await test("recon pipeline: extractSvgSpan + the census names unsupported features pre-sanitize", async () => {
  const { extractSvgSpan, censusUnsupportedFeatures, structureCensus } = await import("../src/lib/ibismuh/whiteboard/reconstruction/extract");
  const raw = `Sure! Here is the SVG:\n${FIXTURE_SVG}\nHope that helps.`;
  const span = extractSvgSpan(raw);
  assert.ok("svg" in span && span.svg.includes("viewBox"), "the span is found inside chatter");
  const truncated = extractSvgSpan('<svg viewBox="0 0 10 10"><path d="M0 0"/>');
  assert.ok("error" in truncated && /never closed/.test(truncated.error), "truncation is named honestly");
  const census = censusUnsupportedFeatures(FIXTURE_SVG);
  const grad = census.features.find((f) => f.feature === "linearGradient");
  assert.ok(grad && grad.count === 1 && grad.klass === "unsupported", "the gradient is censused as unsupported");
  const hostile = `<svg viewBox="0 0 10 10"><script>alert(1)</script><a onclick="x()"/><image href="https://evil/x.png"/><animate attributeName="x"/></svg>`;
  const hc = censusUnsupportedFeatures(hostile);
  for (const expected of ["script", "image", "animate", "event-handler-attributes", "external-references"]) {
    assert.ok(hc.features.some((f) => f.feature === expected), `census names ${expected}`);
  }
  const structure = structureCensus(FIXTURE_SVG);
  assert.equal(structure.paths, 8, "raw path count (8 <path> tags)");
  assert.equal(structure.texts, 1, "raw text count");
  assert.equal(structure.gradients, 1, "raw gradient count");
  pass("extract: span law + pre-sanitize census + structure census");
});

// ---------------------------------------------------------------------------
// 3 — normalization laws
// ---------------------------------------------------------------------------
await test("recon pipeline: THE FINITENESS GATE fails the candidate before the engine can degrade", async () => {
  const { normalizeReconstructedSvg } = await import("../src/lib/ibismuh/whiteboard/reconstruction/normalize");
  const bad = '<svg viewBox="0 0 100 100"><path id="p" d="M 10 10 L NaN 50 L 90 90"/></svg>';
  const r = normalizeReconstructedSvg(bad, { idSeed: "seed01" });
  assert.ok(!r.ok && r.errors.some((e) => /non-finite/i.test(e)), "NaN in d fails the candidate (the recorded Phase-1 gap, closed)");
  const badT = '<svg viewBox="0 0 100 100"><g transform="translate(NaN,5)"><path id="p" d="M 0 0 L 1 1"/></g></svg>';
  const r2 = normalizeReconstructedSvg(badT, { idSeed: "seed01" });
  assert.ok(!r2.ok, "non-finite transform fails the candidate");
  pass("normalize: finiteness gate fail-closed (d + transform)");
});

await test("recon pipeline: compound split / fill-compound retirement / shapes / inheritance / translate bake / gradient flatten", async () => {
  const { normalizeReconstructedSvg } = await import("../src/lib/ibismuh/whiteboard/reconstruction/normalize");
  const r = normalizeReconstructedSvg(FIXTURE_SVG, { idSeed: "seed01" });
  assert.ok(r.ok, `fixture normalizes (${r.ok ? "" : r.errors.join("; ")})`);
  if (!r.ok) return;
  // stroke-only compound → two single-subpath paths
  assert.ok(/-s1"/.test(r.svg) && /-s2"/.test(r.svg), "stroke-only compound split into single-subpath paths");
  // fill-carrying compound retirement happens at the classification layer —
  // this fixture's compounds are stroke-only, so nothing was retired
  assert.equal(r.compoundReview.length, 0, "no fill-compounds in this fixture");
  // shapes → paths
  assert.ok(r.svg.includes("<circle") === false && r.svg.includes("<rect") === false, "rect/circle converted to paths");
  // translate baked: the box outline moved by (10,20)…
  assert.ok(/d="M10 20 L130 20/.test(r.svg), "translate(10,20) baked into the outline path");
  // …and the container's transform REMOVED (baked twice would be a lie)
  assert.ok(!r.svg.includes("translate(10,20)"), "the baked transform attribute is stripped from the container");
  // scale transform left in place (the classifier will retire it)
  assert.ok(r.svg.includes("scale(2)"), "non-bakeable transform left untouched for honest classification");
  // gradient flattened to first stop
  assert.ok(r.svg.includes("#f59e0b"), "gradient fill flattened to its first stop");
  // ids namespaced
  assert.ok(/id="rseed01-/.test(r.svg), "ids namespaced under the candidate seed");
  // determinism: same input + seed ⇒ byte-identical
  const r2 = normalizeReconstructedSvg(FIXTURE_SVG, { idSeed: "seed01" });
  assert.ok(r2.ok && r2.svg === r.svg, "double normalization is byte-identical");
  // different seed ⇒ different ids (cross-candidate collision law)
  const r3 = normalizeReconstructedSvg(FIXTURE_SVG, { idSeed: "seed02" });
  assert.ok(r3.ok && r3.svg !== r.svg && /id="rseed02-/.test(r3.svg), "different seed namespaces differently");
  pass("normalize: split/retire/shapes/inheritance/bake/flatten/namespace/determinism");
});

await test("recon pipeline: fill-carrying compounds retire to review instead of corrupting", async () => {
  const { normalizeReconstructedSvg } = await import("../src/lib/ibismuh/whiteboard/reconstruction/normalize");
  const doc = `<svg viewBox="0 0 100 100"><path id="donut" fill="#ff0000" d="M10 10 h80 v80 h-80 Z M30 30 h40 v40 h-40 Z"/></svg>`;
  const r = normalizeReconstructedSvg(doc, { idSeed: "sd0001" });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.compoundReview.length, 1, "the donut retires to compound-review");
  assert.ok(r.compoundReview[0].reason.includes("holes"), "the reason names the fill-corruption law");
  assert.ok(!r.svg.includes("donut") || !/d="M 10 10/.test(r.svg), "the compound is REMOVED from the candidate document (the wall would refuse it whole)");
  pass("normalize: fill-compound → compound-review (removed from candidate, retained in manifest)");
});

// ---------------------------------------------------------------------------
// 4 — the end-to-end pipeline through the REAL wall (FakeProvider)
// ---------------------------------------------------------------------------
const result: { ok: boolean; summary?: Record<string, unknown> } = { ok: false };
await test("recon pipeline: fixture candidate flows preprocess → provider → census → normalize → WALL → classify → compile", async () => {
  const { runReconstructionPipeline } = await import("../src/lib/ibismuh/whiteboard/reconstruction/pipeline");
  const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .png()
    .toBuffer();
  const outcome = await runReconstructionPipeline({
    candidateId: "rc-test0001",
    input: { image: png, mime: "image/png" },
    provider: fakeProviderFor(() => FIXTURE_SVG),
    options: { temperature: 0 },
    reservedIds: RESERVED,
  });
  assert.ok(outcome.ok, `fixture candidate ADMITTED through the real wall (${outcome.ok ? "" : outcome.receipt.rejected?.errors.join("; ")})`);
  if (!outcome.ok) return;
  result.ok = true;
  // The wall's asset id law: deriveUploadAssetId("rc-test0001.svg") = up-rc-test0001
  assert.equal(outcome.asset.id, "up-rc-test0001", "the asset id rides the upload-seam law");
  assert.ok(outcome.asset.tags.includes("reconstructed"), "the provenance tag rides the compiled asset");
  // Honest classification
  const statuses = outcome.byStatus;
  assert.ok((statuses["progressive-stroke"] ?? 0) === 6, `6 genuine strokes (box + 2 split halves + 3 outlines), got ${statuses["progressive-stroke"]}`);
  assert.ok((statuses["fill-reveal"] ?? 0) === 3, `3 fill reveals (dot, panel, badge), got ${statuses["fill-reveal"]}`);
  assert.ok((statuses["handwritten-text"] ?? 0) === 1, "ASCII text → handwritten-text");
  assert.ok((statuses["unsupported"] ?? 0) === 2, `scale-deco + grad-stroke → unsupported, got ${statuses["unsupported"]}`);
  // Compiled contract fields
  assert.ok(outcome.asset.drawOrder && outcome.asset.drawOrder.length === 10, "drawOrder compiled (10 engine-representable elements)");
  assert.ok(outcome.asset.penGroups && Object.keys(outcome.asset.penGroups).length === 1, "one pen group (all strokes share width/cap)");
  assert.equal(outcome.asset.textMode, "glyph", "ASCII text switches the glyph handwriting policy on");
  // The exclusion surgery: unsupported elements LEFT the compiled fragment
  assert.ok(!/scale\(2\)/.test(outcome.asset.svg), "the scale-transformed decoration is NOT in the compiled fragment");
  assert.ok(!/url\(#/.test(outcome.asset.svg), "the unresolvable paint server is NOT in the compiled fragment");
  // Draw-order SEQUENCE (M5): each fill draws after its CONTAINING stroke
  // (the group-aware §8.4 law — a fill slots into the chain right after the
  // outline it belongs to, so an object completes before the pen moves on);
  // labels close the drawing.
  const order = outcome.asset.drawOrder ?? [];
  const manifestById = new Map(outcome.manifest.map((m) => [m.id, m]));
  for (const m of outcome.manifest) {
    if (m.status !== "fill-reveal") continue;
    const fillIdx = order.indexOf(m.id);
    assert.ok(fillIdx >= 0, `compiled fill ${m.id} rides the draw order`);
    for (const dep of m.dependencies) {
      const depIdx = order.indexOf(dep);
      assert.ok(depIdx >= 0 && depIdx < fillIdx, `fill ${m.id} draws after its container ${dep} (group-aware fill-after-outline)`);
    }
  }
  const labelIdx = order.findIndex((id) => manifestById.get(id)?.status === "handwritten-text");
  const lastStrokeIdx = order.reduce((acc, id, i) => (manifestById.get(id)?.status === "progressive-stroke" ? i : acc), -1);
  assert.ok(labelIdx > lastStrokeIdx, "labels close the drawing (after the stroke chain)");
  // The sequence carries per-stroke direction + group evidence (M5)
  assert.ok(outcome.manifest.some((m) => m.status === "progressive-stroke" && m.groupId?.startsWith("obj-")), "strokes carry their logical group ids (obj-N)");
  assert.ok(outcome.manifest.some((m) => m.evidence.some((e) => e.includes("pen travels") || e.includes("opens obj-"))), "the sequence evidence names the pen travel");
  // Every manifest entry carries evidence + review flags
  assert.ok(outcome.manifest.every((m) => m.evidence.length > 0), "every manifest entry carries its evidence");
  assert.ok(outcome.manifest.filter((m) => m.reviewRequired).length >= 7, "the ordering + composite entries require author review");
  // Receipt completeness (§7.4)
  const receipt = outcome.receipt;
  assert.equal(receipt.rawOutput.complete, true, "raw output marked complete");
  assert.ok(receipt.rawOutput.hash.length === 64, "raw output hash recorded");
  assert.ok(receipt.normalization.normalizedOutputHash.length === 64, "normalized output hash recorded");
  assert.equal(receipt.normalization.deterministic, true, "determinism recorded");
  assert.ok(receipt.census.unsupported.features.some((f) => f.feature === "linearGradient"), "census rode the receipt");
  assert.equal(receipt.admission?.wall, "validateUploadedSvg", "THE WALL is named on the receipt");
  assert.equal(receipt.admission?.ok, true, "admission verdict recorded");
  assert.equal(receipt.provider.implementation, "fixture-provider", "the receipt honestly marks the provider kind");
  result.summary = {
    assetId: outcome.asset.id,
    statuses,
    drawOrderDepth: outcome.asset.drawOrder?.length ?? 0,
    unsupported: receipt.census.unsupported.total,
  };
  mkdirSync("validation", { recursive: true });
  writeFileSync(RECEIPT_PATH, JSON.stringify({ ...receiptOut, pipelineSummary: result.summary }, null, 2));
  pass("pipeline: end-to-end through the REAL wall (fixture provider, honestly labeled)", result.summary);
});

// ---------------------------------------------------------------------------
// 5 — refusal paths: receipts with reasons, raw output recoverable
// ---------------------------------------------------------------------------
await test("recon pipeline: truncation and budget overflow produce REJECTED receipts, not crashes", async () => {
  const { runReconstructionPipeline } = await import("../src/lib/ibismuh/whiteboard/reconstruction/pipeline");
  const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .png()
    .toBuffer();
  // (a) truncated stream
  const trunc = await runReconstructionPipeline({
    candidateId: "rc-test0002",
    input: { image: png, mime: "image/png" },
    provider: fakeProviderFor(() => '<svg viewBox="0 0 10 10"><path d="M0 0 L 5 5"/>'),
    reservedIds: RESERVED,
  });
  assert.ok(!trunc.ok, "truncated output → rejected candidate");
  assert.ok(trunc.receipt.rejected?.reason.length, "the rejection reason is readable");
  assert.equal(trunc.receipt.rawOutput.complete, false, "the receipt marks the output incomplete");
  // (b) per-path budget overflow: 600 commands — the wall refuses WHOLE (fail-closed)
  const bigD = `M 0 0 ${Array.from({ length: 600 }, (_, i) => `L ${i % 50} ${i % 37}`).join(" ")}`;
  const overflow = await runReconstructionPipeline({
    candidateId: "rc-test0003",
    input: { image: png, mime: "image/png" },
    provider: fakeProviderFor(() => `<svg viewBox="0 0 100 100"><path id="dense" d="${bigD}" stroke="#000000" fill="none"/></svg>`),
    reservedIds: RESERVED,
  });
  assert.ok(!overflow.ok, "budget overflow → rejected candidate (never truncated into success)");
  assert.ok(overflow.receipt.rejected?.errors.some((e) => /512-command per-path budget/.test(e)), "the wall's own budget message rides the receipt");
  // (c) hostile markup: neutralized by the sanitizer, named by the census
  const hostile = await runReconstructionPipeline({
    candidateId: "rc-test0004",
    input: { image: png, mime: "image/png" },
    provider: fakeProviderFor(() => `<svg viewBox="0 0 50 50"><script>alert(1)</script><path id="ok" d="M0 0 L 10 10" stroke="#000000" fill="none"/></svg>`),
    reservedIds: RESERVED,
  });
  assert.ok(hostile.ok, "hostile markup is neutralized (the pipeline's documented design), not hidden");
  if (hostile.ok) {
    assert.ok(hostile.receipt.census.unsupported.features.some((f) => f.feature === "script"), "the census NAMED the script before sanitization");
    assert.ok(!/<script/.test(hostile.asset.svg), "zero script residue in the stored fragment");
  }
  pass("pipeline: refusal paths produce honest receipts (truncation / budget / hostile)");
});

await test("recon pipeline: provider unavailability is readable at both seams", async () => {
  const { resolveReconstructionProvider } = await import("../src/lib/ibismuh/whiteboard/reconstruction/unlimited-svg-provider");
  const { ProviderUnavailableError } = await import("../src/lib/ibismuh/whiteboard/reconstruction/contract");
  const { runReconstructionPipeline } = await import("../src/lib/ibismuh/whiteboard/reconstruction/pipeline");
  const saved = process.env.IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT;
  delete process.env.IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT;
  try {
    assert.equal(resolveReconstructionProvider(), null, "unconfigured endpoint ⇒ null provider (config fact, not a crash)");
    const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 255, g: 255, b: 255 } } })
      .png()
      .toBuffer();
    const failing = fakeProviderFor(() => {
      throw new ProviderUnavailableError("the worker socket died");
    });
    const outcome = await runReconstructionPipeline({
      candidateId: "rc-test0005",
      input: { image: png, mime: "image/png" },
      provider: failing,
      reservedIds: RESERVED,
    });
    assert.ok(!outcome.ok, "provider failure → rejected candidate");
    assert.ok(/provider unavailable or inference failed/.test(outcome.receipt.rejected?.reason ?? ""), "the receipt names the failure class");
  } finally {
    if (saved !== undefined) process.env.IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT = saved;
  }
  pass("provider seam: null provider + rejected receipt (nothing else breaks)");
});

// ---------------------------------------------------------------------------
// 6 — engine integration: schedule, genuineness honesty, hand following
// ---------------------------------------------------------------------------
await test("recon pipeline: the compiled asset schedules through the REAL engine — genuineness stays honest, the hand rides the path", async () => {
  const { runReconstructionPipeline } = await import("../src/lib/ibismuh/whiteboard/reconstruction/pipeline");
  const { buildGeometry, scheduleScene, handAt, drawingGenuineness, penProgress } = await import("../src/lib/ibismuh/whiteboard/timing");
  const { extractAsset } = await import("../src/lib/ibismuh/whiteboard/assets");
  const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .png()
    .toBuffer();
  const outcome = await runReconstructionPipeline({
    candidateId: "rc-test0006",
    input: { image: png, mime: "image/png" },
    provider: fakeProviderFor(() => FIXTURE_SVG),
    reservedIds: RESERVED,
  });
  assert.ok(outcome.ok);
  if (!outcome.ok) return;

  // The engine's own geometry builder over the compiled asset.
  const ex = extractAsset(outcome.asset);
  assert.ok(ex.paths.length === 9 && ex.texts.length === 1, `extraction: 9 drawable paths + 1 text, unsupported elements EXCLUDED (got ${ex.paths.length}/${ex.texts.length})`);
  const geo = buildGeometry([{ id: outcome.asset.id, paths: ex.paths }]);
  const scene = {
    id: "s1",
    narration: "A reconstructed asset draws on the board.",
    background: "#ffffff" as const,
    placements: [{ assetId: outcome.asset.id, placement: { x: 0, y: 0, scale: 1, rotateDeg: 0 } }],
    animations: [],
  };
  const events = scheduleScene(scene, 10000, geo);
  assert.equal(events.length, ex.paths.length, "the default schedule covers every drawable path (the engine's own fill law)");
  assert.ok(events.every((e) => e.type === "draw_path"), "default schedule: draw_path events (the engine's law, untouched by the lane)");
  assert.equal(JSON.stringify(scheduleScene(scene, 10000, geo)), JSON.stringify(events), "default schedule deterministic");

  // §10.6 — the genuineness receipt stays honest for AUTHORED events. The
  // manifest is what makes the honest event set COMPUTABLE: strokes →
  // draw_path, fills → reveal_color, text → write_text. Building that set
  // here is what the director/author compiles from the manifest — and the
  // receipt reports fills as reveals, never as drawing.
  const authored = [];
  let t = 500;
  for (const m of outcome.manifest) {
    if (m.status === "progressive-stroke") {
      authored.push({ type: "draw_path" as const, assetId: outcome.asset.id, pathId: m.pathIds[0], startMs: t, durationMs: 500 });
    } else if (m.status === "fill-reveal") {
      authored.push({ type: "reveal_color" as const, assetId: outcome.asset.id, pathId: m.pathIds[0], startMs: t, durationMs: 300 });
    } else if (m.status === "handwritten-text") {
      authored.push({ type: "write_text" as const, assetId: outcome.asset.id, textId: m.id, startMs: t, durationMs: 400 });
    }
    t += 550;
  }
  const gen = drawingGenuineness(authored);
  assert.equal(gen.progressiveStrokes, 6, `strokes counted as progressive (${gen.progressiveStrokes})`);
  assert.equal(gen.fadedReveals, 3, `fills counted as reveals, never as drawing (${gen.fadedReveals})`);
  assert.equal(gen.maskWipeTexts, 1, "text counted as a wipe, not drawing");
  assert.ok(gen.progressiveShare > 0 && gen.progressiveShare < 1, `the share is honest — strokes AND reveals both counted (${gen.progressiveShare})`);
  assert.ok(JSON.stringify(drawingGenuineness(authored)) === JSON.stringify(gen), "genuineness deterministic");
  // The no-false-success law: a reveal-only event list reports 0.
  const revealOnly = authored.filter((e) => e.type !== "draw_path");
  assert.equal(drawingGenuineness(revealOnly).progressiveShare, 0, "reveal-only scenes report progressiveShare 0");

  // §10.2 — the real hand follows the active path (deterministic, no
  // model-generated hand anywhere — the engine's own HAND_TIP system).
  const strokes = events.filter((e) => e.type === "draw_path");
  assert.ok(strokes.length >= 3, "stroke events exist for the hand to ride");
  const first = strokes[0];
  if (first.type !== "draw_path") return;
  const tMid = first.startMs + Math.round(first.durationMs * 0.5);
  const hand = handAt(events, scene, geo, tMid);
  assert.equal(hand.visible, true, "the hand is visible mid-stroke");
  assert.ok(Number.isFinite(hand.x) && Number.isFinite(hand.y), "hand position is finite");
  // The hand rides penProgress along the FIRST stroke's own geometry: sample
  // the same point the pen law produces and compare.
  const strokePaths = geo.get(outcome.asset.id);
  assert.ok(strokePaths, "asset geometry registered");
  if (!strokePaths) return;
  const segs = strokePaths.paths.get(first.pathId);
  assert.ok(segs && segs.length > 0, "the active path has flattened segments");
  if (!segs || segs.length === 0) return;
  // The hand rides penProgress along the stroke's own geometry: sample the
  // arclength the pen law produces through the engine's OWN sampler.
  const { totalLength, sampleAtLength } = await import("../src/lib/ibismuh/whiteboard/svg");
  const want = totalLength(segs) * penProgress(0.5);
  const sample = sampleAtLength(segs, want);
  const dist = Math.hypot(hand.x - sample.point.x, hand.y - sample.point.y);
  assert.ok(dist < 8, `the hand sits ON the active path (dist ${Math.round(dist * 100) / 100} < 8)`);
  const hand2 = handAt(events, scene, geo, tMid);
  assert.equal(hand2.x, hand.x, "hand position deterministic");
  assert.equal(hand2.y, hand.y, "hand position deterministic");

  // §10.4 — three aspect framings: the schedule completes and stays
  // deterministic for 16:9, 9:16 and 1:1 clocks (the compositor's framing
  // parity is pinned by the existing phase0-parity batteries).
  for (const window of [8000, 12000, 15000]) {
    const ev = scheduleScene(scene, window, geo);
    assert.equal(JSON.stringify(scheduleScene(scene, window, geo)), JSON.stringify(ev), `schedule deterministic at ${window}ms`);
    assert.ok(ev.length === events.length, `same element coverage at ${window}ms`);
  }
  pass("engine integration: schedule + honest genuineness + hand-following + aspect clocks", {
    progressiveShare: gen.progressiveShare,
    strokes: gen.progressiveStrokes,
    reveals: gen.fadedReveals,
  });
});

// ---------------------------------------------------------------------------
// 7 — receipt round-trip (§12.4 workflow tests, unit level)
// ---------------------------------------------------------------------------
await test("recon pipeline: receipts round-trip through JSON untouched", async () => {
  const { parseReceipt } = await import("../src/lib/ibismuh/whiteboard/reconstruction/receipts");
  const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .png()
    .toBuffer();
  const { runReconstructionPipeline } = await import("../src/lib/ibismuh/whiteboard/reconstruction/pipeline");
  const outcome = await runReconstructionPipeline({
    candidateId: "rc-test0007",
    input: { image: png, mime: "image/png" },
    provider: fakeProviderFor(() => FIXTURE_SVG),
    reservedIds: RESERVED,
  });
  assert.ok(outcome.ok);
  if (!outcome.ok) return;
  const round = parseReceipt(outcome.receiptJson);
  assert.ok(round, "receipt parses back");
  assert.deepEqual(round, JSON.parse(outcome.receiptJson), "round-trip is lossless (the stored bytes are the receipt)");
  assert.equal(parseReceipt('{"schema":"other"}'), null, "foreign schemas refuse");
  assert.equal(parseReceipt("not json"), null, "garbage refuses");
  pass("receipts: lossless round-trip + schema law");
});
