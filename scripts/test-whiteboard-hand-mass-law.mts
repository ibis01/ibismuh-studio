#!/usr/bin/env node
/**
 * A1 — the whole-asset hand visual-mass law battery (mission M2 slice 1,
 * audit R1 / defect D1 / the M4 critical gate).
 *
 *   node --import tsx scripts/test-whiteboard-hand-mass-law.mts
 *
 * The law: the photo hand's FULL on-screen mass (fist + wrist + forearm —
 * never the fist alone the G2/G3 receipts measured) stays ≤ 22% of frame
 * min-dimension at the draw point — the HARD LIMIT under the owner's
 * Option A decision (2026-12-14, PR #104) — and dense boards (placements
 * ≥ 8) auto-reduce further. Visible footprint and completed-ink occlusion
 * are MEASURED SEPARATELY by the occlusion lens, never gated. The M0 audit
 * measured the old flat 1.8 default at ~55–65% of frame height — the
 * single highest-impact verified defect and an UNCOMPENSABLE critical-gate
 * failure.
 *
 * THE GATE-INTERPRETATION DECISION (recorded 2026-12-14, PR #104): the
 * independent review round DECLARED the whole-asset vs crop-adjusted
 * discrepancy (full 25.82% OVER the gate vs visible 21.69% under it at
 * the old 0.65); the owner DECIDED Option A the same day — the FULL
 * painted footprint is the hard limit, measured separately for occlusion.
 * THIS battery rides the recorded decision commit that declaration's
 * decisionPath required: the 0.84 divisor LEFT the cap (scale =
 * floor(0.22 × minDim / 429 × 100)/100 → 0.55 @1080p, 0.18 @360p, 1.10
 * @2160p), the dense value rides it (0.55 × 0.85 floored → 0.46), the
 * 0.84 factor is re-purposed as the lens's visible-footprint measurement
 * definition, and pin 12 pins the DECISION CITATION itself — a future
 * edit that moves the arithmetic without the record fails here.
 *
 * ADDITIVE-ABSENT (the slice's own law): the law and the lens land; the
 * scaffold FLIP does not. Upstream commit 469762808 subsequently set the
 * production scaffold to 1.5 from its own rendered evidence. Pin 6 preserves
 * that accepted value independently of the candidate law; the flip (the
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
 *   2. LAW ARITHMETIC — wbHandScaleForBoard: 0.55 at 1080p min-dim, 0.18
 *      at 360p (min-dim proportional, floored), monotone in min-dim, and
 *      rounded DOWN so the ≤ gate is never crossed by rounding.
 *   3. CAP HOLDS — at the law's scale the model's implied FULL painted
 *      ratio stays ≤ 0.22 (the decided whole-asset gate, recomputed here,
 *      not asserted from the const).
 *   4. CALIBRATION — the model at the OLD 1.8 default reproduces the
 *      audit's measured 55–65% band (the 0.84 factor's own consistency
 *      check against the evidence that calibrated it).
 *   5. DENSE — wbScaffoldHandScale auto-reduces from exactly 8 total
 *      placements (7 → base, 8 → ×0.85 floored, saturated beyond).
 *   6. ADDITIVE-ABSENT — the scaffold rides the accepted upstream 1.5 at
 *      every board size this battery builds (sparse and dense alike).
 *      The candidate law value rides wbScaffoldHandScale,
 *      ready but not wired; and the flip's one-line diff is named in the
 *      law module's own receipt.
 *   7. PRECEDENCE — a chosen profile's hand recipe wins over any default
 *      (classic-whiteboard → marker @1): the seam the flip rides, pinned
 *      so the flip cannot silently break recipe precedence.
 *   8. LENS MEASURED — WB_HAND_INK_OCCLUSION_LENS: block-class, status
 *      "measured" (the calibration slice's rendered receipt on the WB-G
 *      p1/p4/p5 acceptance fixtures through the production applier), the
 *      measuredScope never broader than the receipt, the promotion into
 *      the central QC matrix + qc.ts emission STILL PENDING, and the qc
 *      source carries no hand-ink-occlusion entry yet (the promotion
 *      cannot land silently).
 *   9. GATE INTERPRETATION — DECIDED whole-asset (Option A): the full
 *      footprint 21.85% ≤ 22% at 1080p @ 0.55, the visible reading 18.35%
 *      recorded as the lens's measurement definition, the declaration
 *      carries the owner's directive and the PR record verbatim.
 *   12. DECISION CITED — the declaration's status, basis, and record are
 *      pinned; the old crop-adjusted scale (0.65) is asserted to NOT be
 *      the law's scale anymore (the 0.84 divisor provably left the cap).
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
  WB_HAND_TIP,
  WB_HAND_VISIBLE_CROP_FACTOR,
  WB_HAND_WHOLE_ASSET_CAP,
  wbHandFullFootprintRatio,
  wbHandScaleForBoard,
  wbHandScaleGateTable,
  wbHandTransformedFootprint,
  wbHandVisibleFootprintRatio,
  wbScaffoldHandScale,
} from "../src/lib/ibismuh/whiteboard/hand-mass-law";
import { HAND_TIP } from "../src/lib/ibismuh/whiteboard/assets";
import { PHOTO_HAND_ART } from "../src/lib/ibismuh/whiteboard/photo-hand-art";
import { scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { WHITEBOARD_PROFILES, applyWhiteboardProfile } from "../src/lib/ibismuh/whiteboard/profiles";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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
    eq(wbHandScaleForBoard(1080), 0.55, "the law at the house 1080p min-dim (the decided whole-asset arithmetic)");
    eq(wbHandScaleForBoard(360), 0.18, "the law at a 640×360 board's min-dim (floor(18.46)/100 — the floor never rounds up through the cap)");
    eq(wbHandScaleForBoard(2160), 1.10, "the law scales with min-dim (4K board, floor(110.77)/100)");
    ok(
      wbHandScaleForBoard(360) < wbHandScaleForBoard(1080) && wbHandScaleForBoard(1080) < wbHandScaleForBoard(2160),
      "the law is monotone in min-dim",
    );
    // Floor-not-round: the cap is a ≤ gate, rounding may never cross it.
    const raw = (WB_HAND_WHOLE_ASSET_CAP * 1080) / 429;
    ok(raw > 0.55 && raw < 0.56, `the raw law value sits between the floored 0.55 and the would-be rounded 0.56 (${raw.toFixed(4)})`);
  });

  // ------------------------------------------------------------------
  await pin("pin 3 — the cap holds at the law's scale (recomputed, the decided whole-asset reading)", () => {
    for (const minDim of [360, 720, 1080, 2160]) {
      const s = wbHandScaleForBoard(minDim);
      const fullRatio = (429 * s) / minDim;
      ok(
        fullRatio <= WB_HAND_WHOLE_ASSET_CAP,
        `full painted footprint at ${minDim}p = ${(fullRatio * 100).toFixed(2)}% ≤ ${WB_HAND_WHOLE_ASSET_CAP * 100}% (the decided whole-asset gate)`,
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
    eq(wbScaffoldHandScale(1920, 1080, 7), 0.55, "7 placements ride the base law");
    eq(wbScaffoldHandScale(1920, 1080, 8), 0.46, "8 placements auto-reduce (floor(0.55 × 0.85 × 100)/100)");
    eq(wbScaffoldHandScale(1920, 1080, 13), 0.46, "dense saturates (no further reduction)");
  });

  // ------------------------------------------------------------------
  await pin("pin 6 — ADDITIVE-ABSENT: preserve the upstream 1.5 scaffold (candidate law is not wired)", () => {
    const sparseScenes = [{ index: 1, title: "The law board", narration: "one two three four five" }];
    const sparse = scaffoldWhiteboardProject({ scenes: sparseScenes, topic: "hand mass law sparse" });
    const sparseAgain = scaffoldWhiteboardProject({ scenes: sparseScenes, topic: "hand mass law sparse" });
    eq(JSON.stringify(sparse), JSON.stringify(sparseAgain), "sparse scaffold is deterministic");
    eq(sparse.hand.style, "photo", "the scaffold's style is the photo hand");
    eq(sparse.hand.scale, 1.5, "the sparse scaffold preserves the upstream 469762808 production default");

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
    eq(rich.hand.scale, 1.5, "the dense scaffold preserves the upstream production default, without activating the candidate law");
    // The flip's ready value, computed for both fixtures (what the ONE-LINE
    // diff will emit when the acceptance evidence lands) — each fixture's
    // value follows ITS OWN placement count through the same law:
    const sparsePlacements = sparse.scenes.reduce((n, s) => n + s.placements.length, 0);
    const richPlacements = rich.scenes.reduce((n, s) => n + s.placements.length, 0);
    const expectedSparse = sparsePlacements >= WB_HAND_DENSE_PLACEMENTS ? 0.46 : 0.55;
    const expectedRich = richPlacements >= WB_HAND_DENSE_PLACEMENTS ? 0.46 : 0.55;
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
  await pin("pin 8 — the occlusion lens is MEASURED (honestly scoped; the promotion stays pending)", () => {
    eq(WB_HAND_INK_OCCLUSION_LENS.id, "hand-ink-occlusion", "the lens id");
    eq(WB_HAND_INK_OCCLUSION_LENS.severity, "block", "block-class (the M4 critical gate)");
    eq(WB_HAND_INK_OCCLUSION_LENS.status, "measured", "the lens carries the calibration slice's rendered receipt");
    ok(WB_HAND_INK_OCCLUSION_LENS.why.includes("22%"), "the lens names the gate it enforces");
    ok(
      WB_HAND_INK_OCCLUSION_LENS.calibrationPath.includes("p1") &&
        WB_HAND_INK_OCCLUSION_LENS.calibrationPath.includes("Appendix B") &&
        WB_HAND_INK_OCCLUSION_LENS.calibrationPath.includes("--write-golden"),
      "the lens carries the audit's acceptance path verbatim (p1 calibration, the human review, the golden law)",
    );
    // The default and the lens agree on the number the flip will enforce.
    eq(WB_HAND_SCALE_DEFAULT, 0.55, "the named default is the law's decided house-board value");

    // The measured scope cites the receipt, and the receipt EXISTS with the
    // numbers the scope quotes (measured or honestly unmeasured — never a
    // scope pointing at nothing).
    const receiptPath = WB_HAND_INK_OCCLUSION_LENS.receiptPath ?? "";
    ok(receiptPath.endsWith("receipt.json"), `the lens cites its receipt (${receiptPath})`);
    const receiptFile = path.resolve(REPO_ROOT, receiptPath);
    ok(fs.existsSync(receiptFile), "the cited receipt file EXISTS in the tree");
    if (fs.existsSync(receiptFile)) {
      const receipt = JSON.parse(fs.readFileSync(receiptFile, "utf8")) as {
        measurements: number;
        assertionFailures: string[];
        fixtures: Record<string, { scales: Record<string, unknown> }>;
      };
      ok(receipt.measurements === 18, `the receipt carries 18 measured draw-point frames (${receipt.measurements})`);
      ok(Array.isArray(receipt.assertionFailures) && receipt.assertionFailures.length === 0, "the receipt's assertions all held (tip lockstep, zoom cancellation, applier identity)");
      for (const fid of ["p1-simple-object", "p4-educational-scene", "p5-complex-infographic"]) {
        ok(Boolean(receipt.fixtures?.[fid]?.scales), `the receipt measured ${fid} (the acceptance path's fixture set)`);
      }
    }
    ok(
      (WB_HAND_INK_OCCLUSION_LENS.measuredScope ?? "").includes("18 measured draw-point frames") &&
        (WB_HAND_INK_OCCLUSION_LENS.measuredScope ?? "").includes("28.53%"),
      "the measuredScope quotes the receipt's real numbers (the baseline defect: up to 28.53% of completed ink occluded)",
    );
    // THE PROMOTION IS PENDING — and provably absent from the qc source:
    // a measured-but-unpromoted lens never gates production until the
    // deliberate promotion commit lands (which will have to move this pin).
    ok(
      (WB_HAND_INK_OCCLUSION_LENS.promotion ?? "").toUpperCase().includes("PENDING"),
      "the lens declaration carries the promotion-pending state",
    );
    const qcSource = fs.readFileSync(path.resolve(REPO_ROOT, "src/lib/ibismuh/qc.ts"), "utf8");
    ok(!qcSource.includes("hand-ink-occlusion"), "qc.ts carries NO hand-ink-occlusion entry yet — the promotion has not landed silently");
  });

  // ------------------------------------------------------------------
  await pin("pin 9 — the gate interpretation is DECIDED (whole asset; both footprints still measured)", () => {
    // The 2026-12-14 independent review declared the whole-asset vs
    // crop-adjusted discrepancy; the owner DECIDED Option A the same day
    // (the PR's engineering-decision record): the FULL painted footprint
    // is the hard limit; visible footprint and completed-ink occlusion
    // are measured separately by the occlusion lens. THIS battery rides
    // the recorded decision commit that declaration's decisionPath
    // required — the formula, the default, and the dense value moved
    // HERE, once, citably (never silently).
    const full = wbHandFullFootprintRatio(1080);
    const visible = wbHandVisibleFootprintRatio(1080);
    ok(Math.round(full * 10000) / 10000 === 0.2185, `the FULL painted footprint at 1080p @ the decided 0.55 = ${(full * 100).toFixed(2)}% (pinned 21.85%)`);
    ok(Math.round(visible * 10000) / 10000 === 0.1835, `the VISIBLE footprint (× the 0.84 lens factor) at 1080p = ${(visible * 100).toFixed(2)}% (pinned 18.35% — the lens's measurement definition, never gated)`);
    ok(
      full <= WB_HAND_WHOLE_ASSET_CAP,
      `the full footprint HOLDS the decided whole-asset gate — ${(full * 100).toFixed(2)}% ≤ ${(WB_HAND_WHOLE_ASSET_CAP * 100).toFixed(0)}%`,
    );
    ok(
      visible <= WB_HAND_WHOLE_ASSET_CAP,
      `the visible footprint also sits under it — ${(visible * 100).toFixed(2)}% ≤ ${(WB_HAND_WHOLE_ASSET_CAP * 100).toFixed(0)}%`,
    );
    eq(WB_HAND_GATE_INTERPRETATION.status, "decided-whole-asset", "the gate interpretation is DECIDED (the recorded Option A decision)");
    ok(WB_HAND_GATE_INTERPRETATION.decisionBasis.includes("full painted footprint the hard limit"), "the declaration cites the owner's directive verbatim (the decision basis)");
    ok(WB_HAND_GATE_INTERPRETATION.decisionRecord.includes("PR #104"), "the declaration cites the decision record (PR #104's engineering-decision comment)");
    eq(WB_HAND_SCALE_DEFAULT, 0.55, "the law's default IS the decided scale (0.65 → 0.55, once, citably)");
  });

  // ------------------------------------------------------------------
  await pin("pin 10 — the transformed-footprint machinery (the applier chain mirrored; the tip and the zoom laws pinned)", () => {
    // The machinery's art source is THE traced art (one source).
    const art = PHOTO_HAND_ART["hand-photo-marker"];
    if (!art) {
      fail("the photo marker art is missing from both the assets map and the source module");
      return;
    }
    // The tip anchor constant is the ONE source (assets.ts HAND_TIP) — the
    // law module keeps its import graph timing-free, so the battery pins
    // the two declarations against each other (the D1 pinned-riders
    // pattern): a drift here fails before any footprint number can lie.
    eq(WB_HAND_TIP.x, HAND_TIP.x, "WB_HAND_TIP.x == assets HAND_TIP.x (the cross-module pin)");
    eq(WB_HAND_TIP.y, HAND_TIP.y, "WB_HAND_TIP.y == assets HAND_TIP.y (the cross-module pin)");

    const frame = (rotDeg: number, scale: number, camScale = 1, poseScale = 1) => ({
      width: 1920,
      height: 1080,
      camera: { cx: 960, cy: 540, scale: camScale },
      hand: { x: 960, y: 540, poseScale },
      handScale: scale,
      rotDeg,
    });

    // PEN-TIP SYNCHRONIZATION: for ANY rotation, scale and camera zoom,
    // the tip's screen position is EXACTLY the camera projection of the
    // follow point — the tip never leaves the stroke (the tip-anchoring
    // law the fixture re-asserts against the live page).
    for (const [rot, s, k] of [[0, 0.65, 1], [-32, 0.65, 1], [17.3, 1.8, 1], [-9, 0.55, 1.4], [45, 0.65, 0.7], [-24, 1, 2]] as const) {
      const fp = wbHandTransformedFootprint(frame(rot, s, k), art);
      const tx = 1920 / 2 - 960 * k;
      const ty = 1080 / 2 - 540 * k;
      const expectedTipX = 960 * k + tx;
      const expectedTipY = 540 * k + ty;
      ok(
        fp.tipScreen.x === expectedTipX && fp.tipScreen.y === expectedTipY,
        `tip locked at the follow point through rot ${rot} / scale ${s} / camera ${k} (${fp.tipScreen.x.toFixed(1)}, ${fp.tipScreen.y.toFixed(1)})`,
      );
    }

    // CAMERA-ZOOM COMPENSATION (G15): the on-screen painted extent is
    // independent of the camera scale — zooming must not resize the hand.
    const at1 = wbHandTransformedFootprint(frame(0, 0.55, 1), art);
    const at14 = wbHandTransformedFootprint(frame(0, 0.55, 1.4), art);
    const at07 = wbHandTransformedFootprint(frame(0, 0.55, 0.7), art);
    ok(
      Math.abs(at1.fullSpanRatio - at14.fullSpanRatio) < 1e-9 && Math.abs(at1.fullSpanRatio - at07.fullSpanRatio) < 1e-9,
      `the transformed span is camera-independent (${(at1.fullSpanRatio * 100).toFixed(2)}% = ${(at14.fullSpanRatio * 100).toFixed(2)}% = ${(at07.fullSpanRatio * 100).toFixed(2)}% under zoom 1 / 1.4 / 0.7)`,
    );
    ok(
      Math.abs(at1.screenScale - 0.55) < 1e-9 && Math.abs(at14.screenScale - 0.55 / 1.4) < 1e-9,
      `the applier's s rides handScale × poseScale ÷ camera.scale (${at1.screenScale} @ zoom 1, ${at14.screenScale.toFixed(4)} @ zoom 1.4)`,
    );

    // MODEL CROSS-CHECK: the machinery at rot 0 / zoom 1 reproduces the
    // pinned model numbers EXACTLY (one model, two doors).
    ok(
      Math.round(at1.fullSpanRatio * 10000) / 10000 === 0.2185,
      `the transformed path reproduces the pinned 21.85% full footprint at the decided law's scale`,
    );
    ok(
      Math.abs(wbHandTransformedFootprint(frame(0, 1.8, 1), art).fullSpanRatio - (429 * 1.8) / 1080) < 1e-9,
      `the transformed path reproduces the unrotated model at the legacy 1.8 (71.5%)`,
    );

    // The runs' bbox IS the painted extent the model pins (one parse).
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const run of art.svg.matchAll(/d="([^"]+)"/g)) {
      const nums = run[1].match(/-?\d+/g);
      if (!nums) continue;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const x = Number(nums[i]);
        const y = Number(nums[i + 1]);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    eq(maxX - minX, PHOTO_HAND_PAINTED["hand-photo-marker"].w, "the runs' x-span == the pinned painted width");
    eq(maxY - minY, PHOTO_HAND_PAINTED["hand-photo-marker"].h, "the runs' y-span == the pinned painted height");
  });

  // ------------------------------------------------------------------
  await pin("pin 11 — the candidate-scale gate table (the decided whole-asset gate)", () => {
    const table = wbHandScaleGateTable(1080);
    eq(table.length, 3, "the three candidates: legacy 1.8, the law's decided 0.55, the dense 0.46");
    const rowFor = (scale: number, role: string) => table.find((r) => r.scale === scale && r.role === role);

    const legacy = rowFor(1.8, "legacy-default");
    if (legacy) {
      ok(
        Math.round(legacy.fullSpanRatio * 10000) / 10000 === 0.715,
        `the legacy 1.8 spans ${(legacy.fullSpanRatio * 100).toFixed(2)}% of min-dim — the audit's D1 defect, reproduced by the machinery`,
      );
      ok(!legacy.literalPass && !legacy.cropAdjustedPass, "the legacy default fails the gate under BOTH readings — the defect is real at the model level");
    } else fail("the legacy row is missing from the gate table");

    const law = rowFor(0.55, "law-whole-asset");
    if (law) {
      ok(
        Math.round(law.fullSpanRatio * 10000) / 10000 === 0.2185,
        `the law's 0.55 spans ${(law.fullSpanRatio * 100).toFixed(2)}% full — UNDER the decided whole-asset gate`,
      );
      ok(
        Math.round(law.lawVisibleSpanRatio * 10000) / 10000 === 0.1835,
        `the visible reading at 0.55 = ${(law.lawVisibleSpanRatio * 100).toFixed(2)}% (the lens's measurement definition, recorded alongside)`,
      );
      ok(law.literalPass && law.cropAdjustedPass, "the law's row passes under BOTH readings — the decided gate holds with margin");
    } else fail("the law row is missing from the gate table");

    const dense = rowFor(0.46, "law-dense");
    if (dense) {
      ok(dense.literalPass && dense.cropAdjustedPass, "the dense-reduced 0.46 candidate passes under both readings at the model level");
    } else fail("the dense row is missing from the gate table");

    // The table MEASURES — the decided values ride the formula, citably.
    eq(WB_HAND_SCALE_DEFAULT, 0.55, "the law's value IS the decided scale");
    eq(WB_HAND_GATE_INTERPRETATION.status, "decided-whole-asset", "the gate interpretation is the recorded decision");
  });

  // ------------------------------------------------------------------
  await pin("pin 12 — the decision is CITED (no silent formula moves, ever)", () => {
    // The Option A decision's own protocol: the formula, the cap, and the
    // scale move ONLY in the recorded decision commit, with the decision
    // cited. This pin makes the CITATION itself a CI-visible fact — a
    // future edit that moves the arithmetic without the record fails here.
    eq(WB_HAND_GATE_INTERPRETATION.id, "hand-mass-gate-interpretation", "the declaration's id");
    eq(WB_HAND_GATE_INTERPRETATION.status, "decided-whole-asset", "the recorded status");
    ok(
      WB_HAND_GATE_INTERPRETATION.decisionBasis.includes("0.65 to approximately 0.55 at 1080p"),
      "the decision basis carries the owner's scale directive verbatim (0.65 → ≈0.55 at 1080p)",
    );
    ok(
      WB_HAND_GATE_INTERPRETATION.decisionRecord.includes("Option A") &&
        WB_HAND_GATE_INTERPRETATION.decisionRecord.includes("PR #104"),
      "the decision record names the decision (Option A) and its recording surface (PR #104)",
    );
    // The decided arithmetic, recomputed here from the audit's own numbers
    // (not asserted from the module's constants):
    const decided = Math.floor(((WB_HAND_WHOLE_ASSET_CAP * 1080) / PHOTO_HAND_PAINTED["hand-photo-marker"].h) * 100) / 100;
    eq(decided, WB_HAND_SCALE_DEFAULT, "the law's default equals the decided arithmetic recomputed here (floor(0.22 × 1080 / 429 × 100)/100)");
    // And the cap arithmetic carries NO crop factor (the 0.84 left the cap):
    const oldFormulaScale = Math.floor(((WB_HAND_WHOLE_ASSET_CAP * 1080) / (PHOTO_HAND_PAINTED["hand-photo-marker"].h * WB_HAND_VISIBLE_CROP_FACTOR)) * 100) / 100;
    ok(oldFormulaScale === 0.65 && WB_HAND_SCALE_DEFAULT !== oldFormulaScale, `the old crop-adjusted scale (${oldFormulaScale}) is NOT the law's scale anymore — the 0.84 divisor provably left the cap`);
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
