#!/usr/bin/env node
/**
 * WB-02A — the canonical thinning battery (Agent B — Drawing Geometry).
 *
 *   node --import tsx scripts/test-whiteboard-wb02a-thinning.mts
 *
 * The pins, in the spec's own order:
 *   1. INPUT VALIDATION — dimensions, length match, safe arithmetic, pixel
 *      wall, {0,1}/{0,255} normalization, ambiguous-value rejection, and
 *      caller-buffer immutability (spec §8.1, §16.8).
 *   2. EXHAUSTIVE NEIGHBORHOOD TESTS — all 256 eight-neighbor configurations
 *      × 4 subiterations = 1,024 predicate comparisons: the module's generated
 *      lookup tables must match THIS battery's independently written scalar
 *      predicates (never the same table — no circular test, spec §13, §8.5).
 *      Plus bit-order, transition-counting, foreground/background-center and
 *      simultaneous-deletion pins.
 *   3. LEGACY DISCREPANCY REGRESSION — the frozen set of neighborhood
 *      configurations where the legacy first-subiteration predicate
 *      (trace.ts:415: P2·P4·P8 where canonical Zhang–Suen requires P4·P6·P8)
 *      disagrees with canonical: 6 configs at the single-decision level,
 *      14 configs at the converged whole-image level — the latter byte-equal
 *      to the M1-C audit's independently recorded list (cv2-arbitration.json).
 *   4. CONVERGENCE REGRESSION (spec §14) — the frozen seeded fixture whose
 *      canonical cycle 2 deletes 0 pixels in sub-iteration 1 and ≥1 in sub-
 *      iteration 2: canonical performs the second subiteration and converges;
 *      the legacy early break stops there and leaves a different (thicker)
 *      skeleton. Plus: stable skeleton, empty mask, single pixel, filled
 *      region, cycle-limit termination (reported NOT converged), border-
 *      touching foreground.
 *   5. PROPERTY PINS (spec §16) — anti-extensivity, determinism, idempotence,
 *      monotonic deletion, connectivity preservation on certified fixtures,
 *      translation, rotation/reflection topology consistency, input
 *      immutability.
 *   6. FIXTURE CORPUS (spec §15, §10.5) — annotation self-consistency
 *      (describeTopology must match the annotated required topology),
 *      certified topology + ≥95% connected arm coverage for certified arms,
 *      pre-registered expectations honored, held-out set evaluated with the
 *      SAME frozen thresholds (no post-hoc tuning, spec §15.7).
 *   7. INTEGRATION (spec §9, §18) — the isolated experimental entry point's
 *      legacy routes are BYTE-IDENTICAL to production traceRasterToStrokes;
 *      a canonical selection carries the receipt.thinning evidence block with
 *      explicit convergence; the production default never changes (requires
 *      sharp — skipped honestly when the dependency is not built here).
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  GUO_HALL_DELETE_TABLES,
  THINNING_MAX_CYCLES_CEILING,
  THINNING_MAX_PIXELS,
  ZHANG_SUEN_DELETE_TABLES,
  ThinningInputError,
  applySubiteration,
  canonicalThinning,
  guoHallThinning,
  normalizeThinningInput,
  padZeroBorder,
  removePadding,
  zhangSuenThinning,
} from "../src/lib/ibismuh/whiteboard/canonical-thinning";
import { describeTopology } from "../src/lib/ibismuh/whiteboard/topology-evaluation";
import {
  buildFixtureCorpus,
  buildHeldOutCorpus,
  measureArmCoverage,
  mulberry32,
  WB02A_ARM_COVERAGE_MIN,
} from "./wb02a-fixtures.mts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

let passed = 0;
const failures: string[] = [];
const skipped: string[] = [];
async function pin(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  PASS ${name}`);
  } catch (err) {
    if (err instanceof SkipSignal) {
      skipped.push(name);
      console.log(`  SKIP ${name} — ${err.message}`);
    } else {
      failures.push(name);
      console.error(`  FAIL ${name}`);
      console.error(err instanceof Error ? err.message : err);
    }
  }
}
class SkipSignal extends Error {}

const sha256 = (bytes: Uint8Array): string => crypto.createHash("sha256").update(bytes).digest("hex");
const ink = (m: Uint8Array): number => {
  let n = 0;
  for (const v of m) n += v;
  return n;
};

// ---------------------------------------------------------------------------
// THE BATTERY'S OWN SCALAR PREDICATES — written independently of
// canonical-thinning.ts's generation-time predicates (spec §8.5: the test
// oracle must not read the same lookup table, or share its code). Same
// published mathematics, separate implementation: the ring arrives as
// explicit p2..p9 arguments (no array indexing), transitions are counted by
// explicit comparison pairs, and the products use boolean logic rather than
// multiplication.
// ---------------------------------------------------------------------------

function ringB(
  p2: number, p3: number, p4: number, p5: number,
  p6: number, p7: number, p8: number, p9: number
): number {
  return p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
}
function ringA(
  p2: number, p3: number, p4: number, p5: number,
  p6: number, p7: number, p8: number, p9: number
): number {
  // 0→1 transitions around p2,p3,p4,p5,p6,p7,p8,p9, then p9→p2.
  let a = 0;
  if (p2 === 0 && p3 === 1) a++;
  if (p3 === 0 && p4 === 1) a++;
  if (p4 === 0 && p5 === 1) a++;
  if (p5 === 0 && p6 === 1) a++;
  if (p6 === 0 && p7 === 1) a++;
  if (p7 === 0 && p8 === 1) a++;
  if (p8 === 0 && p9 === 1) a++;
  if (p9 === 0 && p2 === 1) a++;
  return a;
}
function zsBattery(ring: number[], sub: 0 | 1): 0 | 1 {
  const [p2, p3, p4, p5, p6, p7, p8, p9] = ring;
  const b = ringB(p2, p3, p4, p5, p6, p7, p8, p9);
  if (b < 2 || b > 6) return 0;
  if (ringA(p2, p3, p4, p5, p6, p7, p8, p9) !== 1) return 0;
  if (sub === 0) {
    // canonical: P2·P4·P6 == 0 AND P4·P6·P8 == 0 (all three of each triple
    // background — boolean form, deliberately not multiplication)
    if (p2 && p4 && p6) return 0;
    if (p4 && p6 && p8) return 0;
  } else {
    if (p2 && p4 && p8) return 0;
    if (p2 && p6 && p8) return 0;
  }
  return 1;
}
function ghBattery(ring: number[], sub: 0 | 1): 0 | 1 {
  const [p2, p3, p4, p5, p6, p7, p8, p9] = ring;
  const not = (v: number) => (v ? 0 : 1);
  const or = (a: number, b: number) => (a || b ? 1 : 0);
  let c = 0;
  if (!p2 && or(p3, p4)) c++;
  if (!p4 && or(p5, p6)) c++;
  if (!p6 && or(p7, p8)) c++;
  if (!p8 && or(p9, p2)) c++;
  if (c !== 1) return 0;
  const n1 = or(p9, p2) + or(p3, p4) + or(p5, p6) + or(p7, p8);
  const n2 = or(p2, p3) + or(p4, p5) + or(p6, p7) + or(p8, p9);
  const n = Math.min(n1, n2);
  if (n < 2 || n > 3) return 0;
  // sub 1: m = (P6 ∨ P7 ∨ ¬P9) ∧ P8 ; sub 2: m = (P2 ∨ P3 ∨ ¬P5) ∧ P4
  const m = sub === 0 ? or(p6, or(p7, not(p9))) && p8 : or(p2, or(p3, not(p5))) && p4;
  if (m) return 0;
  return 1;
}
// the LEGACY first-subiteration predicate (trace.ts:415): second product is
// P2·P4·P8 instead of the canonical P4·P6·P8
function zsBatteryLegacySub1(ring: number[]): 0 | 1 {
  const [p2, p3, p4, p5, p6, p7, p8, p9] = ring;
  const b = ringB(p2, p3, p4, p5, p6, p7, p8, p9);
  if (b < 2 || b > 6) return 0;
  if (ringA(p2, p3, p4, p5, p6, p7, p8, p9) !== 1) return 0;
  if (p2 && p4 && p6) return 0;
  if (p2 && p4 && p8) return 0; // the noncanonical product
  return 1;
}

/** The neighborhood byte for a ring, per the module's documented bit order
 *  (bit0 = p2 … bit7 = p9). */
function ringIndex(ring: number[]): number {
  return (
    ring[0] | (ring[1] << 1) | (ring[2] << 2) | (ring[3] << 3) |
    (ring[4] << 4) | (ring[5] << 5) | (ring[6] << 6) | (ring[7] << 7)
  );
}

// ---------------------------------------------------------------------------
// a faithful legacy-engine port (trace.ts@main skeletonize) for §14
// characterization ONLY — never used as a canonical reference.
// ---------------------------------------------------------------------------

function legacySkeletonize(mask: Uint8Array, w: number, h: number): { skel: Uint8Array; iterations: number } {
  const ZS = [
    [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
  ] as const;
  let cur = Uint8Array.from(mask);
  let nxt = new Uint8Array(cur.length);
  let iterations = 0;
  for (let pass = 0; pass < 64; pass++) {
    let deleted = 0;
    for (let step = 0; step < 2; step++) {
      nxt.set(cur);
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!cur[i]) continue;
          const seq = [
            cur[i + ZS[0][1] * w + ZS[0][0]], cur[i + ZS[1][1] * w + ZS[1][0]],
            cur[i + ZS[2][1] * w + ZS[2][0]], cur[i + ZS[3][1] * w + ZS[3][0]],
            cur[i + ZS[4][1] * w + ZS[4][0]], cur[i + ZS[5][1] * w + ZS[5][0]],
            cur[i + ZS[6][1] * w + ZS[6][0]], cur[i + ZS[7][1] * w + ZS[7][0]],
          ];
          let b = 0;
          let a = 0;
          for (let k = 0; k < 8; k++) {
            b += seq[k];
            if (seq[k] === 0 && seq[(k + 1) % 8] === 1) a++;
          }
          if (b < 2 || b > 6 || a !== 1) continue;
          const p2 = seq[0];
          const p4 = seq[2];
          const p6 = seq[4];
          const p8 = seq[6];
          if (step === 0) {
            if (p2 * p4 * p6 !== 0 || p8 * p2 * p4 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
          }
          nxt[i] = 0;
          deleted++;
        }
      }
      const swap = cur;
      cur = nxt;
      nxt = swap;
      if (deleted === 0) break;
    }
    iterations = pass + 1;
    if (deleted === 0) break;
  }
  return { skel: cur, iterations };
}

/** The frozen §14 fixture generator — MUST stay byte-identical to
 *  wb02a-fixtures.mts's diagnostic-convergence-regression. */
function convergenceFixture(): { mask: Uint8Array; w: number; h: number } {
  const w = 6;
  const h = 6;
  const mask = new Uint8Array(w * h);
  const rnd = mulberry32(11 * 7919 + 6);
  const density = 0.35 + rnd() * 0.45;
  for (let i = 0; i < 36; i++) mask[i] = rnd() < density ? 1 : 0;
  return { mask, w, h };
}

/** Padded full-cycle engine used ONLY for the legacy-discrepancy decision
 *  table (independent of the module's engine; battery-local). */
function runPredicateSetToConvergence(
  mask: Uint8Array,
  w: number,
  h: number,
  sub1: (ring: number[]) => 0 | 1,
  opts: { legacyEarlyBreak?: boolean } = {}
): Uint8Array {
  const { padded, w: W, h: H } = padZeroBorder(mask, w, h);
  let cur = padded;
  let nxt = new Uint8Array(padded.length);
  for (let cycle = 0; cycle < 128; cycle++) {
    const first = subBattery(cur, nxt, W, H, sub1);
    [cur, nxt] = [nxt, cur];
    if (opts.legacyEarlyBreak && first === 0) break;
    const second = subBattery(cur, nxt, W, H, (ring) => zsBattery(ring, 1));
    [cur, nxt] = [nxt, cur];
    if (first + second === 0) break;
  }
  return removePadding(cur, w, h);
}
function subBattery(src: Uint8Array, dst: Uint8Array, w: number, h: number, pred: (ring: number[]) => 0 | 1): number {
  dst.set(src);
  let deleted = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!src[i]) continue;
      const ring = [
        src[i - w], src[i - w + 1], src[i + 1], src[i + w + 1],
        src[i + w], src[i + w - 1], src[i - 1], src[i - w - 1],
      ];
      if (pred(ring)) {
        dst[i] = 0;
        deleted++;
      }
    }
  }
  return deleted;
}

// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  console.log("WB-02A canonical thinning battery");

  // --- 1. INPUT VALIDATION ---------------------------------------------------
  await pin("validation: non-integer dimensions rejected", () => {
    assert.throws(() => normalizeThinningInput(new Uint8Array(4), 2.5, 2), ThinningInputError);
    assert.throws(() => normalizeThinningInput(new Uint8Array(4), 0, 2), ThinningInputError);
    assert.throws(
      () => canonicalThinning(new Uint8Array(4), 2.5, 2, { algorithm: "zhang-suen", maxCycles: 8, borderPolicy: "zero-pad" }),
      ThinningInputError,
      "non-integer dims must fail the canonical entry too"
    );
    try {
      canonicalThinning(new Uint8Array(4), 2.5, 2, { algorithm: "zhang-suen", maxCycles: 8, borderPolicy: "zero-pad" });
      assert.fail("expected ThinningInputError");
    } catch (err) {
      assert.ok(err instanceof ThinningInputError);
      assert.match(err.message, /positive integers/);
    }
  });

  await pin("validation: mask length mismatch rejected", () => {
    assert.throws(() => normalizeThinningInput(new Uint8Array(5), 2, 2), ThinningInputError);
  });

  await pin("validation: pixel wall enforced", () => {
    const w = THINNING_MAX_PIXELS / 1024 + 1024;
    const h = 1024;
    const big = new Uint8Array(Math.min(w * h, 64));
    // dims exceed the wall while the buffer is (necessarily) smaller — the
    // dimension check must fire; the wall constant itself is also pinned:
    assert.throws(() => normalizeThinningInput(big, w, h), ThinningInputError);
    assert.equal(THINNING_MAX_PIXELS, 4096 * 4096);
  });

  await pin("validation: {0,255} masks normalize to 0/1", () => {
    const m = new Uint8Array([0, 255, 0, 255]);
    const n = normalizeThinningInput(m, 2, 2);
    assert.deepEqual([...n.mask], [0, 1, 0, 1]);
    assert.equal(n.inputForegroundPixels, 2);
    assert.equal(n.representation, "binary-0255");
    const r = zhangSuenThinning(m, 2, 2);
    assert.equal(r.inputForegroundPixels, 2);
  });

  await pin("validation: ambiguous representation rejected (no silent threshold)", () => {
    assert.throws(() => normalizeThinningInput(new Uint8Array([0, 1, 255, 0]), 2, 2), ThinningInputError);
    assert.throws(() => normalizeThinningInput(new Uint8Array([0, 2, 0, 0]), 2, 2), ThinningInputError);
    assert.throws(() => normalizeThinningInput(new Uint8Array([0, 128, 0, 0]), 2, 2), ThinningInputError);
  });

  await pin("validation: maxCycles bounded positive integer", () => {
    const m = new Uint8Array(9);
    m[4] = 1;
    for (const bad of [0, -1, 1.5, THINNING_MAX_CYCLES_CEILING + 1]) {
      assert.throws(
        () => canonicalThinning(m, 3, 3, { algorithm: "zhang-suen", maxCycles: bad, borderPolicy: "zero-pad" }),
        ThinningInputError
      );
    }
  });

  await pin("validation: legacy algorithm rejected by the canonical module", () => {
    assert.throws(
      () => canonicalThinning(new Uint8Array(9), 3, 3, { algorithm: "legacy", maxCycles: 8, borderPolicy: "zero-pad" }),
      ThinningInputError
    );
  });

  await pin("validation: caller buffer never mutated (spec §16.8)", () => {
    const m = new Uint8Array([0, 255, 255, 0, 255, 255, 0, 255, 255]);
    const before = Uint8Array.from(m);
    const r = guoHallThinning(m, 3, 3);
    assert.deepEqual([...m], [...before]);
    assert.ok(r.outputForegroundPixels <= r.inputForegroundPixels);
  });

  // --- 2. EXHAUSTIVE NEIGHBORHOOD TESTS (1,024 comparisons) --------------------
  await pin("exhaustive: 256 configs × 4 subiterations — tables match the battery's independent predicates (1,024/1,024)", () => {
    let checked = 0;
    for (let idx = 0; idx < 256; idx++) {
      const ring = [
        (idx & (1 << 0)) ? 1 : 0, (idx & (1 << 1)) ? 1 : 0,
        (idx & (1 << 2)) ? 1 : 0, (idx & (1 << 3)) ? 1 : 0,
        (idx & (1 << 4)) ? 1 : 0, (idx & (1 << 5)) ? 1 : 0,
        (idx & (1 << 6)) ? 1 : 0, (idx & (1 << 7)) ? 1 : 0,
      ];
      assert.equal(ZHANG_SUEN_DELETE_TABLES[0][idx], zsBattery(ring, 0), `ZS sub1 idx=${idx}`);
      assert.equal(ZHANG_SUEN_DELETE_TABLES[1][idx], zsBattery(ring, 1), `ZS sub2 idx=${idx}`);
      assert.equal(GUO_HALL_DELETE_TABLES[0][idx], ghBattery(ring, 0), `GH sub1 idx=${idx}`);
      assert.equal(GUO_HALL_DELETE_TABLES[1][idx], ghBattery(ring, 1), `GH sub2 idx=${idx}`);
      checked += 4;
    }
    assert.equal(checked, 1024);
  });

  await pin("exhaustive: bit order pinned (bit0 = p2 N … bit7 = p9 NW)", () => {
    const ringP4 = [0, 0, 1, 0, 0, 0, 0, 0];
    assert.equal(ringIndex(ringP4), 4);
    assert.equal(ZHANG_SUEN_DELETE_TABLES[0][4], 0);
    const ringP9 = [0, 0, 0, 0, 0, 0, 0, 1];
    assert.equal(ringIndex(ringP9), 128);
    // p2 + p3 (N + NE — ADJACENT in the ring): B=2, A=1 → ZS-sub1 DELETES
    const adjacentPair = [1, 1, 0, 0, 0, 0, 0, 0];
    assert.equal(ringIndex(adjacentPair), 3);
    assert.equal(ZHANG_SUEN_DELETE_TABLES[0][3], 1);
    // p2 + p4 (N + E — separated by p3): B=2 but A=2 → NOT deletable
    const splitPair = [1, 0, 1, 0, 0, 0, 0, 0];
    assert.equal(ringIndex(splitPair), 5);
    assert.equal(ZHANG_SUEN_DELETE_TABLES[0][5], 0);
  });

  await pin("exhaustive: circular transition counting (A) pinned on constructed rings", () => {
    assert.equal(ringA(1, 1, 0, 0, 0, 0, 0, 0), 1, "adjacent pair p2,p3 = one arc");
    assert.equal(ringA(1, 0, 0, 0, 0, 0, 0, 1), 1, "p9,p2 are ADJACENT in the circular sequence — one arc, not two");
    assert.equal(ringA(1, 0, 1, 0, 0, 0, 0, 0), 2, "split pair p2,p4 = two arcs");
    assert.equal(ringA(0, 0, 0, 0, 0, 0, 0, 0), 0);
    assert.equal(ringA(1, 0, 1, 0, 1, 0, 1, 0), 4);
  });

  await pin("exhaustive: foreground-center requirement + background-center preservation", () => {
    const w = 5;
    const h = 5;
    const m = new Uint8Array(w * h);
    for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) m[y * w + x] = 1;
    m[2 * w + 2] = 0; // the background center
    for (const algo of ["zhang-suen", "guo-hall"] as const) {
      const r = canonicalThinning(m, w, h, { algorithm: algo, maxCycles: 64, borderPolicy: "zero-pad" });
      assert.equal(r.skeleton[2 * w + 2], 0, `${algo}: background center stayed background`);
    }
  });

  await pin("exhaustive: simultaneous deletion semantics (one immutable snapshot per subiteration)", () => {
    const w = 12;
    const h = 5;
    const m = new Uint8Array(w * h);
    for (let x = 1; x <= 10; x++) m[2 * w + x] = 1;
    const { padded, w: W, h: H } = padZeroBorder(m, w, h);
    const next = new Uint8Array(padded.length);
    const deleted = applySubiteration(padded, next, W, H, ZHANG_SUEN_DELETE_TABLES[0]);
    let recount = 0;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (!padded[i]) continue;
        const ring = [
          padded[i - W], padded[i - W + 1], padded[i + 1], padded[i + W + 1],
          padded[i + W], padded[i + W - 1], padded[i - 1], padded[i - W - 1],
        ];
        if (zsBattery(ring, 0)) recount++;
      }
    }
    assert.equal(deleted, recount);
    assert.equal(ink(padded), 10);
  });

  // --- 3. LEGACY DISCREPANCY REGRESSION ---------------------------------------
  const AUDIT_FROZEN_14 = [124, 125, 126, 127, 199, 207, 215, 223, 231, 239, 247, 252, 253, 254];

  await pin("legacy discrepancy: 6/256 configs differ at the single-decision level (frozen)", () => {
    const diffs: number[] = [];
    for (let idx = 0; idx < 256; idx++) {
      const ring = Array.from({ length: 8 }, (_, bit) => ((idx & (1 << bit)) ? 1 : 0));
      if (zsBatteryLegacySub1(ring) !== zsBattery(ring, 0)) diffs.push(idx);
    }
    assert.deepEqual(diffs, [124, 126, 199, 207, 231, 252]);
  });

  await pin("legacy discrepancy: 14/256 configs differ at the converged whole-image level — byte-equal to the M1-C audit's frozen list", () => {
    const diffs: number[] = [];
    for (let idx = 0; idx < 256; idx++) {
      const w = 5;
      const h = 5;
      const mask = new Uint8Array(w * h);
      const put = (dx: number, dy: number, v: number) => { mask[(2 + dy) * w + (2 + dx)] = v; };
      put(0, -1, (idx & 1) ? 1 : 0); put(1, -1, (idx & 2) ? 1 : 0);
      put(1, 0, (idx & 4) ? 1 : 0); put(1, 1, (idx & 8) ? 1 : 0);
      put(0, 1, (idx & 16) ? 1 : 0); put(-1, 1, (idx & 32) ? 1 : 0);
      put(-1, 0, (idx & 64) ? 1 : 0); put(-1, -1, (idx & 128) ? 1 : 0);
      mask[2 * w + 2] = 1;
      const legacyOut = runPredicateSetToConvergence(mask, w, h, zsBatteryLegacySub1);
      const canonicalOut = runPredicateSetToConvergence(mask, w, h, (ring) => zsBattery(ring, 0));
      if (sha256(legacyOut) !== sha256(canonicalOut)) diffs.push(idx);
    }
    assert.equal(diffs.length, 14);
    assert.deepEqual(diffs, AUDIT_FROZEN_14, "must equal the M1-C audit's cv2-arbitration.json myProductionDiffs under the documented bit-order translation (bit0=p2…bit7=p9)");
  });

  await pin("legacy discrepancy: the regression set demonstrates REAL divergence on a whole fixture (legacy ≠ canonical ZS bytes)", () => {
    const { mask, w, h } = convergenceFixture();
    const legacy = legacySkeletonize(mask, w, h);
    const canonical = zhangSuenThinning(mask, w, h, 4096);
    assert.notEqual(sha256(legacy.skel), sha256(canonical.skeleton));
    assert.notEqual(ink(legacy.skel), canonical.outputForegroundPixels);
  });

  // --- 4. CONVERGENCE REGRESSION (spec §14) ------------------------------------
  await pin("convergence regression: frozen fixture — cycle 2 has firstSubiterationDeleted=0 AND secondSubiterationDeleted>=1; canonical continues to convergence", () => {
    const { mask, w, h } = convergenceFixture();
    const r = zhangSuenThinning(mask, w, h, 4096);
    assert.ok(r.cycleDiagnostics, "diagnostics recorded");
    const cycle2 = r.cycleDiagnostics.find((d) => d.cycle === 2);
    assert.ok(cycle2, "cycle 2 recorded");
    assert.equal(cycle2.firstSubiterationDeleted, 0, "sub-1 deletes nothing in cycle 2");
    assert.ok(cycle2.secondSubiterationDeleted >= 1, "sub-2 still deletes — legacy's break point");
    assert.equal(r.converged, true, "canonical runs the second subiteration and converges");
    assert.equal(r.terminationReason, "converged");
    assert.equal(r.converged && r.cycleDiagnostics[r.cycleDiagnostics.length - 1].firstSubiterationDeleted + r.cycleDiagnostics[r.cycleDiagnostics.length - 1].secondSubiterationDeleted, 0, "the final full cycle deletes zero");
  });

  await pin("convergence regression: legacy's early break stops at the same fixture and leaves the skeleton thicker (characterized)", () => {
    const { mask, w, h } = convergenceFixture();
    const legacy = legacySkeletonize(mask, w, h);
    const canonical = zhangSuenThinning(mask, w, h, 4096);
    assert.equal(legacy.iterations, 2, "legacy stops after pass 2 — the premature break");
    assert.equal(ink(legacy.skel), 25, "frozen legacy endpoint (the 8b43303-style byte pin)");
    assert.equal(canonical.outputForegroundPixels, 22, "frozen canonical endpoint");
  });

  await pin("convergence: already-stable skeleton converges in one cycle with zero deletions", () => {
    const w = 16;
    const h = 8;
    const m = new Uint8Array(w * h);
    for (let x = 2; x <= 13; x++) m[4 * w + x] = 1;
    const r = zhangSuenThinning(m, w, h, 64);
    assert.equal(r.converged, true);
    assert.equal(r.cycles, 1);
    assert.equal(r.cycleDiagnostics[0].firstSubiterationDeleted + r.cycleDiagnostics[0].secondSubiterationDeleted, 0);
    assert.equal(r.outputForegroundPixels, r.inputForegroundPixels);
  });

  await pin("convergence: empty mask, single pixel, filled region", () => {
    const empty = new Uint8Array(25);
    const re = zhangSuenThinning(empty, 5, 5, 64);
    assert.equal(re.converged, true);
    assert.equal(re.outputForegroundPixels, 0);

    const single = new Uint8Array(25);
    single[12] = 1;
    const rs = zhangSuenThinning(single, 5, 5, 64);
    assert.equal(rs.converged, true);
    assert.equal(rs.outputForegroundPixels, 1, "an isolated pixel is its own skeleton");

    const filled = new Uint8Array(12 * 12);
    for (let y = 2; y < 10; y++) for (let x = 2; x < 10; x++) filled[y * 12 + x] = 1;
    const rf = zhangSuenThinning(filled, 12, 12, 4096);
    assert.equal(rf.converged, true);
    assert.ok(rf.outputForegroundPixels >= 1 && rf.outputForegroundPixels < rf.inputForegroundPixels);
    const rg = guoHallThinning(filled, 12, 12, 4096);
    assert.equal(rg.converged, true);
  });

  await pin("convergence: cycle-limit termination reports NOT converged (spec §4.5)", () => {
    const filled = new Uint8Array(12 * 12);
    for (let y = 2; y < 10; y++) for (let x = 2; x < 10; x++) filled[y * 12 + x] = 1;
    const r = canonicalThinning(filled, 12, 12, { algorithm: "zhang-suen", maxCycles: 1, borderPolicy: "zero-pad" });
    assert.equal(r.converged, false);
    assert.equal(r.terminationReason, "cycle-limit");
    assert.equal(r.cycles, 1);
    assert.ok(r.deletedPixels > 0, "deletions happened — the skeleton is incomplete and must say so");
  });

  await pin("convergence: border-touching foreground thins identically to the padded interior (spec §4.4)", () => {
    const w = 24;
    const h = 8;
    const a = new Uint8Array(w * h);
    for (let x = 4; x <= 19; x++) { a[x] = 1; a[w + x] = 1; a[2 * w + x] = 1; }
    const b = new Uint8Array(w * h);
    for (let x = 4; x <= 19; x++) { b[2 * w + x] = 1; b[3 * w + x] = 1; b[4 * w + x] = 1; }
    const ra = zhangSuenThinning(a, w, h, 64);
    const rb = zhangSuenThinning(b, w, h, 64);
    const bShift = rb.skeleton.slice(2 * w);
    const aOnly = ra.skeleton.slice(0, 6 * w);
    assert.equal(sha256(bShift), sha256(aOnly), "border-adjacency must not change the thinning outcome");
    assert.ok(ra.outputForegroundPixels >= 1);
  });

  // --- 5. PROPERTY PINS (spec §16) ---------------------------------------------
  const corpus = buildFixtureCorpus();
  const heldOut = buildHeldOutCorpus();

  await pin("property: anti-extensivity — skeleton ⊆ input foreground, every fixture, both algorithms", () => {
    for (const f of [...corpus, ...heldOut]) {
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        const r = canonicalThinning(f.mask, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
        for (let i = 0; i < r.skeleton.length; i++) {
          if (r.skeleton[i]) assert.ok(f.mask[i], `${f.id} [${algo}]: skeleton pixel ${i} outside the input foreground`);
        }
      }
    }
  });

  await pin("property: determinism — identical input ⇒ byte-identical output (double run)", () => {
    for (const f of corpus) {
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        const a = canonicalThinning(f.mask, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
        const b = canonicalThinning(f.mask, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
        assert.equal(sha256(a.skeleton), sha256(b.skeleton), `${f.id} [${algo}]`);
        assert.equal(a.cycles, b.cycles);
      }
    }
  });

  await pin("property: idempotence — thinning a converged skeleton is a no-op", () => {
    for (const f of corpus) {
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        const a = canonicalThinning(f.mask, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
        const b = canonicalThinning(a.skeleton, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
        assert.equal(sha256(a.skeleton), sha256(b.skeleton), `${f.id} [${algo}]: second pass must not move bytes`);
        assert.equal(b.cycles, 1);
        assert.equal(b.converged, true);
      }
    }
  });

  await pin("property: monotonic deletion — foreground count never increases (per cycle too)", () => {
    for (const f of corpus) {
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        const r = canonicalThinning(f.mask, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
        assert.ok(r.outputForegroundPixels <= r.inputForegroundPixels, `${f.id} [${algo}]`);
        let cumulative = r.inputForegroundPixels;
        for (const d of r.cycleDiagnostics ?? []) {
          cumulative -= d.firstSubiterationDeleted + d.secondSubiterationDeleted;
          assert.ok(cumulative >= 0, `${f.id} [${algo}]: cumulative count went negative`);
        }
        assert.equal(cumulative, r.outputForegroundPixels, `${f.id} [${algo}]: diagnostics must sum to the deletion total`);
        assert.equal(r.deletedPixels, r.inputForegroundPixels - r.outputForegroundPixels);
      }
    }
  });

  await pin("property: connectivity — required topology preserved on certified fixtures (both algorithms)", () => {
    for (const f of corpus) {
      const expectation = f.expectations ?? {};
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        if (expectation[algo] === "known-collapse") continue; // pre-registered
        const r = canonicalThinning(f.mask, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
        const before = describeTopology(f.mask, f.w, f.h);
        const after = describeTopology(r.skeleton, f.w, f.h);
        assert.equal(after.foregroundComponents, before.foregroundComponents, `${f.id} [${algo}]: component count moved`);
        assert.equal(after.holes, before.holes, `${f.id} [${algo}]: hole count moved`);
        assert.equal(after.eulerCharacteristic, before.eulerCharacteristic, `${f.id} [${algo}]: Euler moved`);
      }
    }
  });

  await pin("property: translation — a translated mask thins to the translated skeleton (border effects excluded)", () => {
    const w = 40;
    const h = 40;
    const draw = (m: Uint8Array, ox: number, oy: number) => {
      for (let x = ox; x < ox + 20; x++) m[oy * w + x] = 1;
      for (let y = oy; y < oy + 10; y++) m[y * w + ox + 4] = 1;
    };
    const a = new Uint8Array(w * h);
    draw(a, 6, 6);
    const b = new Uint8Array(w * h);
    draw(b, 14, 18);
    const ra = zhangSuenThinning(a, w, h, 64);
    const rb = zhangSuenThinning(b, w, h, 64);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ax = x - 8;
        const ay = y - 12;
        const expected = ax >= 0 && ay >= 0 && ax < w && ay < h ? ra.skeleton[ay * w + ax] : 0;
        assert.equal(rb.skeleton[y * w + x], expected, `translation mismatch at ${x},${y}`);
      }
    }
  });

  await pin("property: rotation/reflection — topology consistency measured (geometry may legitimately differ)", () => {
    const w = 40;
    const h = 40;
    const t = new Uint8Array(w * h);
    for (let x = 6; x <= 33; x++) { t[8 * w + x] = 1; t[9 * w + x] = 1; t[10 * w + x] = 1; }
    for (let y = 8; y <= 30; y++) { t[y * w + 19] = 1; t[y * w + 20] = 1; t[y * w + 21] = 1; }
    const rotated = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (t[y * w + x]) rotated[x * w + (h - 1 - y)] = 1;
      }
    }
    for (const algo of ["zhang-suen", "guo-hall"] as const) {
      const r1 = canonicalThinning(t, w, h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
      const r2 = canonicalThinning(rotated, w, h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
      const t1 = describeTopology(r1.skeleton, w, h);
      const t2 = describeTopology(r2.skeleton, w, h);
      assert.equal(t2.foregroundComponents, t1.foregroundComponents, `${algo}: rotated component count`);
      assert.equal(t2.holes, t1.holes, `${algo}: rotated hole count`);
      assert.equal(t2.junctionClusters, t1.junctionClusters, `${algo}: rotated junction clusters`);
      assert.equal(t2.endpoints, t1.endpoints, `${algo}: rotated endpoints`);
    }
  });

  await pin("property: input immutability across the whole corpus (spec §16.8)", () => {
    for (const f of [...corpus, ...heldOut]) {
      const before = sha256(f.mask);
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        canonicalThinning(f.mask, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
      }
      assert.equal(sha256(f.mask), before, `${f.id}: caller's mask moved`);
    }
  });

  // --- 6. FIXTURE CORPUS (spec §15 + §10.5) -------------------------------------
  await pin("corpus: annotation self-consistency — describeTopology matches every annotated required topology", () => {
    for (const f of [...corpus, ...heldOut]) {
      const t = describeTopology(f.mask, f.w, f.h);
      assert.equal(t.foregroundComponents, f.requiredTopology.foregroundComponents, `${f.id}: annotated component count drifted`);
      assert.equal(t.holes, f.requiredTopology.holes, `${f.id}: annotated hole count drifted`);
    }
  });

  await pin("corpus: every fixture converges within the budget (both algorithms)", () => {
    for (const f of [...corpus, ...heldOut]) {
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        const r = canonicalThinning(f.mask, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
        assert.equal(r.converged, true, `${f.id} [${algo}] hit the cycle limit`);
        assert.equal(r.terminationReason, "converged");
      }
    }
  });

  await pin("corpus: certified arms ≥ 95% CONNECTED coverage (spec §10.5); pre-registered exceptions honored", () => {
    const report: string[] = [];
    for (const f of corpus) {
      const expectation = f.expectations ?? {};
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        const r = canonicalThinning(f.mask, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
        const cov = measureArmCoverage(r.skeleton, f.w, f.h, f.requiredArms);
        for (const arm of cov) {
          const declared = f.requiredArms.find((a) => a.id === arm.armId);
          if (declared?.advisory) continue; // measured, not certified
          report.push(`${f.id}/${algo}/${arm.armId}=${arm.coverage.toFixed(3)}`);
          if (expectation[algo] === "known-collapse") continue;
          assert.ok(
            arm.coverage >= WB02A_ARM_COVERAGE_MIN,
            `${f.id} [${algo}] arm ${arm.armId} coverage ${(arm.coverage * 100).toFixed(1)}% < ${(WB02A_ARM_COVERAGE_MIN * 100).toFixed(0)}%`
          );
        }
      }
    }
    fs.mkdirSync(path.join(root, "docs", "demos", "wb02a-canonical-thinning"), { recursive: true });
    fs.writeFileSync(path.join(root, "docs", "demos", "wb02a-canonical-thinning", "arm-coverage-battery.json"), JSON.stringify({ measured: report }, null, 2) + "\n");
  });

  await pin("corpus: pre-registered expectations hold (the known-collapse class measured, not assumed)", () => {
    const dots = corpus.find((f) => f.id === "robust-small-dots");
    assert.ok(dots?.expectations?.["zhang-suen"] === "known-collapse");
    const zs = canonicalThinning(dots.mask, dots.w, dots.h, { algorithm: "zhang-suen", maxCycles: 4096, borderPolicy: "zero-pad" });
    const tzs = describeTopology(zs.skeleton, dots.w, dots.h);
    assert.ok(tzs.foregroundComponents < 3, "ZS must collapse the 2×2 dots (published canonical behavior)");
    const gh = canonicalThinning(dots.mask, dots.w, dots.h, { algorithm: "guo-hall", maxCycles: 4096, borderPolicy: "zero-pad" });
    const tgh = describeTopology(gh.skeleton, dots.w, dots.h);
    assert.equal(tgh.foregroundComponents, 3, "GH preserves every dot component (the measured differentiator)");
  });

  await pin("held-out: frozen set evaluated with the SAME thresholds — topology + certified arms ≥ 95% (spec §15.7)", () => {
    for (const f of heldOut) {
      const expectation = f.expectations ?? {};
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        if (expectation[algo] === "known-collapse") continue;
        const r = canonicalThinning(f.mask, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
        const before = describeTopology(f.mask, f.w, f.h);
        const after = describeTopology(r.skeleton, f.w, f.h);
        assert.equal(after.foregroundComponents, before.foregroundComponents, `${f.id} [${algo}]: held-out topology (components) moved`);
        assert.equal(after.holes, before.holes, `${f.id} [${algo}]: held-out topology (holes) moved`);
        const cov = measureArmCoverage(r.skeleton, f.w, f.h, f.requiredArms);
        for (const arm of cov) {
          const declared = f.requiredArms.find((a) => a.id === arm.armId);
          if (declared?.advisory) continue;
          assert.ok(
            arm.coverage >= WB02A_ARM_COVERAGE_MIN,
            `${f.id} [${algo}] held-out arm ${arm.armId} coverage ${(arm.coverage * 100).toFixed(1)}%`
          );
        }
      }
    }
  });

  // --- 7. INTEGRATION (spec §9 + §18) -------------------------------------------
  await pin("integration: the isolated experimental entry point — wrapper WITHOUT selection (and with legacy) is BYTE-IDENTICAL to production traceRasterToStrokes; canonical selections carry receipt.thinning with explicit convergence (spec §9)", async () => {
    let sharp: typeof import("sharp");
    try {
      sharp = (await import("sharp")).default;
    } catch {
      throw new SkipSignal("sharp is not built in this environment — CI runs this pin (the M1 precedent)");
    }
    const { traceRasterToStrokes } = await import("../src/lib/ibismuh/whiteboard/trace");
    const { traceRasterToStrokesExperimental } = await import("../src/lib/ibismuh/whiteboard/trace-experimental");
    // synthetic raster: a 6px T with antialiased-looking values on white,
    // 96×72 — deliberately NOT bilevel (the recorded PR #103 limitation:
    // a pixel-aligned pure 0/255 raster degenerates Otsu) and NOT a
    // discrete 3-value histogram (Otsu's strict-improvement max ties and
    // keeps the ink bin itself as the threshold, classifying blank — a
    // real scan always carries spread, so the fixture spreads deterministically)
    const W = 96;
    const H = 72;
    const gray = Buffer.alloc(W * H, 0);
    for (let i = 0; i < W * H; i++) {
      const x = i % W;
      const y = (i - x) / W;
      gray[i] = 238 + ((x + y) % 16); // background: 238..253
    }
    for (let x = 12; x <= 83; x++) {
      for (let dy = 0; dy < 6; dy++) gray[(14 + dy) * W + x] = 32 + ((x * 7 + dy * 13) % 24); // 32..55
      gray[13 * W + x] = 140 + ((x * 5) % 48); // soft top edge: 140..187
      gray[20 * W + x] = 140 + ((x * 3) % 48); // soft bottom edge
    }
    for (let y = 14; y <= 60; y++) {
      for (let dx = 0; dx < 6; dx++) gray[y * W + 45 + dx] = 32 + ((y * 11 + dx * 17) % 24);
      gray[y * W + 44] = 140 + ((y * 5) % 48); // soft left edge
      gray[y * W + 51] = 140 + ((y * 3) % 48); // soft right edge
    }
    const png = await sharp(gray, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer();

    // THE FAITHFULNESS LAW: the wrapper's legacy routes must be byte-identical
    // to the PRODUCTION pipeline (same stages, same order, same constants) —
    // the port cannot drift without this pin failing.
    const production = await traceRasterToStrokes(png);
    const runDefault = await traceRasterToStrokesExperimental(png);
    const runExplicitLegacy = await traceRasterToStrokesExperimental(png, { thinningAlgorithm: "legacy" });
    assert.equal(runDefault.svgFragment, production.svgFragment, "wrapper default must be byte-identical to production traceRasterToStrokes");
    assert.equal(runExplicitLegacy.svgFragment, production.svgFragment, "wrapper explicit-legacy must be byte-identical to production");
    const stripMs = (r: unknown) => {
      const copy = JSON.parse(JSON.stringify(r)) as Record<string, unknown> & { ms?: unknown };
      delete copy.ms;
      return copy;
    };
    assert.deepEqual(stripMs(runDefault.receipt), stripMs(production.receipt), "legacy receipts must match production minus the non-deterministic ms");
    assert.deepEqual(stripMs(runExplicitLegacy.receipt), stripMs(production.receipt));
    assert.ok(!JSON.stringify(runDefault.receipt).includes('"thinning"'), "legacy receipts must not carry a thinning block");

    const runZs = await traceRasterToStrokesExperimental(png, { thinningAlgorithm: "zhang-suen" });
    assert.ok(runZs.receipt.thinning, "canonical selection carries the thinning evidence block");
    assert.equal(runZs.receipt.thinning.algorithm, "zhang-suen");
    assert.equal(runZs.receipt.thinning.converged, true);
    assert.equal(runZs.receipt.thinning.terminationReason, "converged");
    assert.ok(runZs.receipt.thinning.outputForegroundPixels < runZs.receipt.thinning.inputForegroundPixels);
    assert.equal(runZs.receipt.skeletonIterations, runZs.receipt.thinning.cycles);
    const runGh = await traceRasterToStrokesExperimental(png, { thinningAlgorithm: "guo-hall" });
    assert.ok(runGh.receipt.thinning);
    assert.equal(runGh.receipt.thinning.algorithm, "guo-hall");
    // Issue #118 closure (WB-SPRINT-01B): the production skeletonizer's
    // sub-1 predicate IS canonical now, so on healthy linework the
    // canonical-ZS route is byte-identical to production — the audit's
    // Decision A divergence class is gone, not merely moved. (The 45°
    // antialiased-diagonal class rides the M1-C safeguard; see the trace
    // battery's M1-C pins.)
    assert.equal(runZs.svgFragment, production.svgFragment, "canonical ZS ≡ production on healthy linework (the production predicate is canonical — Issue #118 closed)");
    const runZs2 = await traceRasterToStrokesExperimental(png, { thinningAlgorithm: "zhang-suen" });
    assert.equal(runZs.svgFragment, runZs2.svgFragment);
  });

  // --- summary ------------------------------------------------------------------
  console.log(`\n  ${passed} passed, ${failures.length} failed, ${skipped.length} skipped`);
  if (failures.length > 0) {
    console.error(`  FAILED: ${failures.join(", ")}`);
    process.exit(1);
  }
  if (skipped.length > 0) console.log(`  (skipped: ${skipped.join(", ")})`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
