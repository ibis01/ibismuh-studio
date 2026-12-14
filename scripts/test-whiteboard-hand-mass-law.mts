#!/usr/bin/env node
/**
 * A1 — the whole-asset hand visual-mass law battery (mission M2 slice 1,
 * audit R1 / defect D1 / the M4 critical gate).
 *
 *   node --import tsx scripts/test-whiteboard-hand-mass-law.mts
 *
 * The law: the photo hand's FULL on-screen mass (fist + wrist + forearm —
 * never the fist alone the G2/G3 receipts measured) stays ≤ 22% of frame
 * min-dimension at the draw point, with the audit-calibrated crop factor
 * carrying the visible/unrotated gap, and dense boards (placements ≥ 8)
 * auto-reduce further. The M0 audit measured the old flat 1.8 default at
 * ~55–65% of frame height — the single highest-impact verified defect and
 * an UNCOMPENSABLE critical-gate failure.
 *
 * THE GATE-INTERPRETATION DISCREPANCY (declared 2026-12-14, the independent
 * review round; a RECORDED DECISION, never a silent fix): the audit's M4
 * gate language says the WHOLE-ASSET painted footprint stays ≤ 22% of frame
 * min-dimension, while the law's formula divides the cap by the calibrated
 * 0.84 visible/unrotated factor — so the cap pin (pin 3) enforces the
 * CROP-ADJUSTED reading. At the house board the two readings disagree: the
 * full painted footprint at the law's 0.65 is 25.82% of min-dim (OVER the
 * literal 22% gate); the crop-adjusted visible footprint is 21.69% (under
 * it). Both readings are named helpers (wbHandFullFootprintRatio /
 * wbHandVisibleFootprintRatio), both numbers are pinned (pin 9), and the
 * interpretation is declared in the module (WB_HAND_GATE_INTERPRETATION,
 * status "pending-decision", carrying the ≈0.55 scale the literal reading
 * would require). Moving the formula, the cap, or the scale is a RECORDED
 * DECISION — never a silent edit.
 *
 * ADDITIVE-ABSENT (the slice's own law): the law and the lens land; the
 * scaffold FLIP does not. The scaffold default stays 1.8 — every existing
 * fixture, golden, and pin composes byte-identically — and the flip (the
 * scaffold riding wbScaffoldHandScale) is the deliberate next act, gated
 * on the audit's acceptance path (the lens calibrated on p1 first, the
 * re-rendered WB-G p4/p5 against the ≤22% gate, the Appendix B human
 * review, goldens through --write-golden only). This battery pins BOTH
 * sides: the law's arithmetic AND the not-yet-flipped scaffold — the flip
 * cannot land silently.
 *
 * The pins, in order:
 *   1. MODEL — the painted-extent measure: the photo art's own paths give
 *      500×429 asset units for the marker pose (fist + wrist + forearm),
 *      deterministic across double-run; a re-traced art that moves the
 *      numbers fails here before it can silently move the law.
 *   2. LAW ARITHMETIC — wbHandScaleForBoard: 0.65 at 1080p min-dim, 0.21
 *      at 360p (min-dim proportional, floored), monotone in min-dim, and
 *      rounded DOWN so the ≤ gate is never crossed by rounding.
 *   3. CAP HOLDS — at the law's scale the model's implied visible ratio
 *      stays ≤ 0.22 (the cap is the gate, recomputed here, not asserted
 *      from the const).
 *   4. CALIBRATION — the model at the OLD 1.8 default reproduces the
 *      audit's measured 55–65% band (the 0.84 factor's own consistency
 *      check against the evidence that calibrated it).
 *   5. DENSE — wbScaffoldHandScale auto-reduces from exactly 8 total
 *      placements (7 → base, 8 → ×0.85 floored, saturated beyond).
 *   6. ADDITIVE-ABSENT — the scaffold STILL rides 1.8 at every board size
 *      this battery builds (sparse and dense alike): the legacy contract
 *      composes byte-identically; the law value rides wbScaffoldHandScale,
 *      ready but not wired; and the flip's one-line diff is named in the
 *      law module's own receipt.
 *   7. PRECEDENCE — a chosen profile's hand recipe wins over any default
 *      (classic-whiteboard → marker @1): the seam the flip rides, pinned
 *      so the flip cannot silently break recipe precedence.
 *   8. LENS DECLARED — WB_HAND_INK_OCCLUSION_LENS: block-class, status
 *      "unmeasured", carrying the audit's acceptance path verbatim; the
 *      promotion into the central QC matrix + the qc.ts contract-scoped
 *      emission rides the calibration slice as one deliberate commit.
 *   9. GATE INTERPRETATION — the whole-asset vs crop-adjusted footprint
 *      discrepancy (25.82% vs 21.69% at 1080p @ 0.65) is MEASURED and
 *      DECLARED (WB_HAND_GATE_INTERPRETATION, status "pending-decision");
 *      the formula, the cap, and the scale are NOT moved here.
 *
 * Evidence class: TEST_VERIFIED (this battery). Zero timing.ts /
 * beat-plan.ts diff; no renderer change (the applier already reads
 * hand.scale per frame); the W1 frozen fixtures hardcode their own hand
 * config and are pinned by the trace battery, which must still pass
 * unchanged; the S165 golden, the profiles battery, and the unit suite's
 * hand pins all compose byte-identically under the additive-absent law.
 */

import {
  PHOTO_HAND_PAINTED,
  WB_HAND_DENSE_FACTOR,
  WB_HAND_DENSE_PLACEMENTS,
  WB_HAND_GATE_INTERPRETATION,
  WB_HAND_INK_OCCLUSION_LENS,
  WB_HAND_SCALE_DEFAULT,
  WB_HAND_VISIBLE_CROP_FACTOR,
  WB_HAND_WHOLE_ASSET_CAP,
  wbHandFullFootprintRatio,
  wbHandScaleForBoard,
  wbHandVisibleFootprintRatio,
  wbScaffoldHandScale,
} from "../src/lib/ibismuh/whiteboard/hand-mass-law";
import { scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { WHITEBOARD_PROFILES, applyWhiteboardProfile } from "../src/lib/ibismuh/whiteboard/profiles";

let passed = 0;
const failures: string[] = [];
function pass(msg: string): void {
  passed += 1;
  console.log(`  ✓ ${msg}`);
}
function fail(msg: string): void {
  failures.push(msg);
  console.error(`  ✗ ${msg}`);
}
/** A REAL assertion: every call site passes (condition, message); the
 *  condition MUST hold or the pin fails. (The original helper took only a
 *  message string and could never fail — a silent-pass defect found and
 *  fixed in the 2026-12-14 review round, per the M10 discipline: a pin
 *  that cannot fail is not a pin.) */
function ok(condition: boolean, msg: string): void {
  if (condition) pass(msg);
  else fail(`${msg} — the pin's condition was false`);
}
function eq(actual: unknown, expected: unknown, msg: string): void {
  if (actual === expected) pass(`${msg} (${String(actual)})`);
  else fail(`${msg} — expected ${String(expected)}, got ${String(actual)}`);
}

async function pin(name: string, body: () => void | Promise<void>): Promise<void> {
  console.log(`\n[${name}]`);
  await body();
}

async function main(): Promise<void> {
  // ------------------------------------------------------------------
  await pin("pin 1 — the painted-extent model (measured from the traced art)", () => {
    const marker = PHOTO_HAND_PAINTED["hand-photo-marker"];
    if (!marker) {
      fail("PHOTO_HAND_PAINTED carries no hand-photo-marker entry — the model is empty");
      return;
    }
    eq(marker.w, 500, "the marker pose's painted width (fist + wrist + forearm, x-span)");
    eq(marker.h, 429, "the marker pose's painted height (the law's model constant)");
    // The model is INSIDE the declared box (a bbox larger than the viewBox
    // would mean the parse caught the box, not the ink).
    ok(marker.h <= 513 && marker.w <= 572, "the painted extent sits inside the declared 572×513 box");
  });

  // ------------------------------------------------------------------
  await pin("pin 2 — the law arithmetic (min-dim proportional, floored)", () => {
    eq(wbHandScaleForBoard(1080), 0.65, "the law at the house 1080p min-dim");
    eq(wbHandScaleForBoard(360), 0.21, "the law at a 640×360 board's min-dim (floor(21.98)/100 — the floor never rounds up through the cap)");
    eq(wbHandScaleForBoard(2160), 1.31, "the law scales with min-dim (4K board, floor(131.87)/100)");
    ok(
      wbHandScaleForBoard(360) < wbHandScaleForBoard(1080) && wbHandScaleForBoard(1080) < wbHandScaleForBoard(2160),
      "the law is monotone in min-dim",
    );
    // Floor-not-round: the cap is a ≤ gate, rounding may never cross it.
    const raw = (WB_HAND_WHOLE_ASSET_CAP * 1080) / (429 * WB_HAND_VISIBLE_CROP_FACTOR);
    ok(raw > 0.65 && raw < 0.66, `the raw law value sits between the floored 0.65 and the would-be rounded 0.66 (${raw.toFixed(4)})`);
  });

  // ------------------------------------------------------------------
  await pin("pin 3 — the cap holds at the law's scale (recomputed)", () => {
    for (const minDim of [360, 720, 1080, 2160]) {
      const s = wbHandScaleForBoard(minDim);
      const visibleRatio = (429 * s * WB_HAND_VISIBLE_CROP_FACTOR) / minDim;
      ok(
        visibleRatio <= WB_HAND_WHOLE_ASSET_CAP,
        `visible mass at ${minDim}p = ${(visibleRatio * 100).toFixed(2)}% ≤ ${WB_HAND_WHOLE_ASSET_CAP * 100}%`,
      );
    }
  });

  // ------------------------------------------------------------------
  await pin("pin 4 — the calibration reproduces the audit's measured band", () => {
    // The audit's D1 evidence: ~55–65% of frame height at the old 1.8.
    // The model × the calibrated factor must land inside that band — if a
    // future art re-trace or factor edit moves this out of the band, the
    // law's calibration has drifted from its own evidence.
    const implied = (429 * 1.8 * WB_HAND_VISIBLE_CROP_FACTOR) / 1080;
    ok(implied >= 0.55 && implied <= 0.65, `the model at 1.8 implies ${(implied * 100).toFixed(1)}% visible — inside the audit's 55–65% band`);
  });

  // ------------------------------------------------------------------
  await pin("pin 5 — the dense auto-reduce (boundary at 8 total placements)", () => {
    eq(WB_HAND_DENSE_PLACEMENTS, 8, "the dense trigger (the audit's A1 constant)");
    eq(WB_HAND_DENSE_FACTOR, 0.85, "the dense factor");
    eq(wbScaffoldHandScale(1920, 1080, 7), 0.65, "7 placements ride the base law");
    eq(wbScaffoldHandScale(1920, 1080, 8), 0.55, "8 placements auto-reduce (floor(0.65 × 0.85 × 100)/100)");
    eq(wbScaffoldHandScale(1920, 1080, 13), 0.55, "dense saturates (no further reduction)");
  });

  // ------------------------------------------------------------------
  await pin("pin 6 — ADDITIVE-ABSENT: the scaffold still rides 1.8 (the flip is not wired)", () => {
    const sparseScenes = [{ index: 1, title: "The law board", narration: "one two three four five" }];
    const sparse = scaffoldWhiteboardProject({ scenes: sparseScenes, topic: "hand mass law sparse" });
    const sparseAgain = scaffoldWhiteboardProject({ scenes: sparseScenes, topic: "hand mass law sparse" });
    eq(JSON.stringify(sparse), JSON.stringify(sparseAgain), "sparse scaffold is deterministic");
    eq(sparse.hand.style, "photo", "the scaffold's style is the photo hand");
    eq(sparse.hand.scale, 1.8, "the scaffold default is STILL the recorded G2 value (byte-identical legacy contract)");

    const richScenes = Array.from({ length: 5 }, (_, i) => ({
      index: i + 1,
      title: `Beat ${i + 1}`,
      narration: [
        "Money moves faster than ever in global markets.",
        "One idea can change how an industry measures success.",
        "And growth compounds when the data backs the decision.",
        "The launch begins with a single check on the clock.",
        "The world of revenue rewards the trend you verify.",
      ][i],
    }));
    const rich = scaffoldWhiteboardProject({ scenes: richScenes, topic: "hand mass law dense" });
    eq(rich.hand.scale, 1.8, "the dense scaffold ALSO still rides 1.8 — the flip is gated on the acceptance evidence");
    // The flip's ready value, computed for both fixtures (what the ONE-LINE
    // diff will emit when the acceptance evidence lands) — each fixture's
    // value follows ITS OWN placement count through the same law:
    const sparsePlacements = sparse.scenes.reduce((n, s) => n + s.placements.length, 0);
    const richPlacements = rich.scenes.reduce((n, s) => n + s.placements.length, 0);
    const expectedSparse = sparsePlacements >= WB_HAND_DENSE_PLACEMENTS ? 0.55 : 0.65;
    const expectedRich = richPlacements >= WB_HAND_DENSE_PLACEMENTS ? 0.55 : 0.65;
    eq(wbScaffoldHandScale(sparse.width, sparse.height, sparsePlacements), expectedSparse, `the flip's sparse value is ready (${sparsePlacements} placements → ${expectedSparse})`);
    eq(wbScaffoldHandScale(rich.width, rich.height, richPlacements), expectedRich, `the flip's rich value is ready (${richPlacements} placements → ${expectedRich})`);
    // And the dense arithmetic is already pinned synthetically in pin 5.
  });

  // ------------------------------------------------------------------
  await pin("pin 7 — the profile recipe wins over any default (precedence unchanged)", () => {
    const sparseScenes = [{ index: 1, title: "The law board", narration: "one two three four five" }];
    const scaffolded = scaffoldWhiteboardProject({ scenes: sparseScenes, topic: "hand mass law profile" });
    const classic = WHITEBOARD_PROFILES["classic-whiteboard"];
    eq(classic.recipe.hand.scale, 1, "the classic profile's own hand recipe (the fixture of this pin)");
    const applied = applyWhiteboardProfile(scaffolded, "classic-whiteboard").project;
    eq(applied.hand.scale, 1, "the applied project rides the RECIPE's scale, not any default");
    eq(applied.hand.style, "marker", "the applied project rides the RECIPE's style");
  });

  // ------------------------------------------------------------------
  await pin("pin 8 — the occlusion lens is declared (honestly unmeasured until calibrated)", () => {
    eq(WB_HAND_INK_OCCLUSION_LENS.id, "hand-ink-occlusion", "the lens id");
    eq(WB_HAND_INK_OCCLUSION_LENS.severity, "block", "block-class (the M4 critical gate)");
    eq(WB_HAND_INK_OCCLUSION_LENS.status, "unmeasured", "the lens measures NOTHING yet — never a silent pass");
    ok(WB_HAND_INK_OCCLUSION_LENS.why.includes("22%"), "the lens names the gate it enforces");
    ok(
      WB_HAND_INK_OCCLUSION_LENS.calibrationPath.includes("p1") &&
        WB_HAND_INK_OCCLUSION_LENS.calibrationPath.includes("Appendix B") &&
        WB_HAND_INK_OCCLUSION_LENS.calibrationPath.includes("--write-golden"),
      "the lens carries the audit's acceptance path verbatim (p1 calibration, the human review, the golden law)",
    );
    // The default and the lens agree on the number the flip will enforce.
    eq(WB_HAND_SCALE_DEFAULT, 0.65, "the named default is the law's house-board value");
  });

  // ------------------------------------------------------------------
  await pin("pin 9 — the gate interpretation is declared (both footprints measured, never silent)", () => {
    // The independent review's 2026-12-14 finding: the M0 audit's M4 gate
    // language says the WHOLE-ASSET painted footprint stays ≤ 22% of frame
    // min-dimension, while the law's formula divides the cap by the
    // calibrated 0.84 visible/unrotated factor — so pin 3 enforces the
    // CROP-ADJUSTED reading, and at the law's own 0.65 scale the literal
    // whole-asset footprint is OVER the gate. Both measurements are named
    // helpers, both numbers are pinned here, and the interpretation is an
    // explicit pending decision — the formula, the cap, and the scale are
    // NOT moved by this battery (the no-silent-change rule).
    const full = wbHandFullFootprintRatio(1080);
    const visible = wbHandVisibleFootprintRatio(1080);
    ok(Math.round(full * 10000) / 10000 === 0.2582, `the FULL painted footprint at 1080p @ the law's scale = ${(full * 100).toFixed(2)}% (pinned 25.82%)`);
    ok(Math.round(visible * 10000) / 10000 === 0.2169, `the CROP-ADJUSTED visible footprint at 1080p = ${(visible * 100).toFixed(2)}% (pinned 21.69%)`);
    ok(
      full > WB_HAND_WHOLE_ASSET_CAP,
      `the full footprint EXCEEDS the literal gate — ${(full * 100).toFixed(2)}% > ${(WB_HAND_WHOLE_ASSET_CAP * 100).toFixed(0)}%: the discrepancy is real and CI-visible`,
    );
    ok(
      visible <= WB_HAND_WHOLE_ASSET_CAP,
      `the visible footprint holds the crop-adjusted reading — ${(visible * 100).toFixed(2)}% ≤ ${(WB_HAND_WHOLE_ASSET_CAP * 100).toFixed(0)}%`,
    );
    eq(WB_HAND_GATE_INTERPRETATION.status, "pending-decision", "the gate interpretation is an EXPLICIT pending decision, not a silent choice");
    ok(WB_HAND_GATE_INTERPRETATION.requiredScaleIfLiteral.includes("0.55"), "the declaration carries the literal-gate scale (≈0.55 at the house 1080p board)");
    eq(WB_HAND_SCALE_DEFAULT, 0.65, "the law's value is NOT moved by the declaration (no silent formula change)");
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
