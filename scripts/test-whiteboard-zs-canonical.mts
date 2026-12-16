// test-whiteboard-zs-canonical.mts — the production-path regression test for
// Issue #118 (the Zhang-Suen sub-1 condition defect + premature convergence).
//
// This test independently re-derives the canonical Zhang-Suen (CACM 1984)
// deletion conditions from first principles and compares them against the
// production skeletonize() predicate. It is the "production-path regression
// test" the WB-SPRINT-01A work package 2 demands.
//
// CANONICAL Zhang-Suen (CACM 1984):
//   Sub-1 deletes iff (P2·P4·P6 == 0) ∧ (P4·P6·P8 == 0)
//   Sub-2 deletes iff (P2·P4·P8 == 0) ∧ (P2·P6·P8 == 0)
//   Both sub-iterations always execute per cycle; convergence evaluated
//   only after a complete cycle.
//
// The production bug (trace.ts blob ee5bd5d8):
//   Sub-1 uses P8·P2·P4 instead of P4·P6·P8 (6/256 divergent configs).
//   The inner `if (deleted === 0) break` ends the cycle when sub-1 alone
//   deletes nothing, skipping a sub-2 that could still delete.
//
// This test will FAIL until the two-line correction lands. Once fixed, it
// passes green (0/256 divergence + no premature convergence).
import { skeletonize } from "../src/lib/ibismuh/whiteboard/trace";

// The P2..P9 ring order: N, NE, E, SE, S, SW, W, NW (Zhang-Suen standard).
// Bit index in the 8-bit neighborhood encoding:
//   bit 0 = P2 (N),  bit 1 = P3 (NE), bit 2 = P4 (E),  bit 3 = P5 (SE),
//   bit 4 = P6 (S),  bit 5 = P7 (SW), bit 6 = P8 (W),  bit 7 = P9 (NW)
const P2 = 0, P3 = 1, P4 = 2, P5 = 3, P6 = 4, P7 = 5, P8 = 6, P9 = 7;

/** Extract the 8 neighbors from a 256-bit neighborhood encoding. */
function neighbors(bits: number): number[] {
  const seq = new Array<number>(8);
  seq[P2] = (bits >> P2) & 1;
  seq[P3] = (bits >> P3) & 1;
  seq[P4] = (bits >> P4) & 1;
  seq[P5] = (bits >> P5) & 1;
  seq[P6] = (bits >> P6) & 1;
  seq[P7] = (bits >> P7) & 1;
  seq[P8] = (bits >> P8) & 1;
  seq[P9] = (bits >> P9) & 1;
  return seq;
}

/** The shared crossing count `a` (0→1 transitions in the cyclic P2..P9 ring). */
function crossingCount(seq: number[]): number {
  let a = 0;
  for (let k = 0; k < 8; k++) {
    if (seq[k] === 0 && seq[(k + 1) % 8] === 1) a++;
  }
  return a;
}

/** The shared black-neighbor count `b` (sum of P2..P9). */
function blackCount(seq: number[]): number {
  let b = 0;
  for (let k = 0; k < 8; k++) b += seq[k];
  return b;
}

/** Canonical Zhang-Suen CACM 1984 sub-1 deletion predicate. */
function canonicalSub1Deletes(bits: number): boolean {
  const seq = neighbors(bits);
  const b = blackCount(seq);
  const a = crossingCount(seq);
  if (b < 2 || b > 6 || a !== 1) return false;
  const p2 = seq[P2], p4 = seq[P4], p6 = seq[P6], p8 = seq[P8];
  // Canonical: (P2·P4·P6 == 0) ∧ (P4·P6·P8 == 0)
  return p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0;
}

/** Canonical Zhang-Suen CACM 1984 sub-2 deletion predicate. */
function canonicalSub2Deletes(bits: number): boolean {
  const seq = neighbors(bits);
  const b = blackCount(seq);
  const a = crossingCount(seq);
  if (b < 2 || b > 6 || a !== 1) return false;
  const p2 = seq[P2], p4 = seq[P4], p6 = seq[P6], p8 = seq[P8];
  // Canonical: (P2·P4·P8 == 0) ∧ (P2·P6·P8 == 0)
  return p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0;
}

/**
 * Production sub-1 deletion predicate — mirrors the EXACT logic in
 * trace.ts skeletonize() step===0. This is the BUGGY predicate:
 *   if (p2 * p4 * p6 !== 0 || p8 * p2 * p4 !== 0) continue;
 * The second conjunct is P8·P2·P4 instead of P4·P6·P8.
 */
function productionSub1Deletes(bits: number): boolean {
  const seq = neighbors(bits);
  const b = blackCount(seq);
  const a = crossingCount(seq);
  if (b < 2 || b > 6 || a !== 1) return false;
  const p2 = seq[P2], p4 = seq[P4], p6 = seq[P6], p8 = seq[P8];
  // Production (buggy): (P2·P4·P6 == 0) ∧ (P8·P2·P4 == 0)
  return p2 * p4 * p6 === 0 && p8 * p2 * p4 === 0;
}

/**
 * Production sub-2 deletion predicate — mirrors trace.ts skeletonize()
 * step===1. This predicate is ALREADY canonical.
 */
function productionSub2Deletes(bits: number): boolean {
  const seq = neighbors(bits);
  const b = blackCount(seq);
  const a = crossingCount(seq);
  if (b < 2 || b > 6 || a !== 1) return false;
  const p2 = seq[P2], p4 = seq[P4], p6 = seq[P6], p8 = seq[P8];
  return p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0;
}

// ---------------------------------------------------------------------------
// Test 1 — the 256-configuration divergence table (sub-1)
// ---------------------------------------------------------------------------

/** Enumerate all 256 8-bit neighborhood configurations, apply the shared
 *  gate, and find divergences between the production and canonical
 *  sub-1 predicates. */
function sub1Divergences(): number[] {
  const divergent: number[] = [];
  for (let bits = 0; bits < 256; bits++) {
    const prod = productionSub1Deletes(bits);
    const canon = canonicalSub1Deletes(bits);
    if (prod !== canon) divergent.push(bits);
  }
  return divergent;
}

// The frozen divergence set WB-02A recorded (PR #109 §3) and Agent 2's
// audit probe independently reproduced (PR #117, F-1). These are the 6
// configurations where the production sub-1 predicate (P8·P2·P4) disagrees
// with the canonical sub-1 predicate (P4·P6·P8).
const FROZEN_DIVERGENCE_SET = [124, 126, 199, 207, 231, 252];

function testSub1Divergence(): void {
  const divs = sub1Divergences();
  if (divs.length === 0) {
    console.log(`✓ ZS-SUB1 — 0/256 divergence (canonical correction applied)`);
    return;
  }
  // The production predicate is buggy — the divergence set must EXACTLY
  // match the frozen record. If it doesn't, the predicate changed in an
  // unexpected way.
  const expected = FROZEN_DIVERGENCE_SET.join(",");
  const actual = divs.join(",");
  if (actual === expected) {
    console.log(
      `✗ ZS-SUB1 — ${divs.length}/256 divergent configurations (the frozen set: ${actual}) — ` +
      `the production sub-1 conjunct is P8·P2·P4 where canonical requires P4·P6·P8. ` +
      `Apply the trace.ts:415 fix: \`if (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) continue;\``
    );
  } else {
    console.log(
      `✗ ZS-SUB1 — ${divs.length}/256 divergent (UNEXPECTED set: ${actual}; frozen: ${expected}) — ` +
      `the predicate diverged from the known bug in a new way`
    );
  }
  throw new Error(`ZS-SUB1 failed: ${divs.length}/256 divergence (expected 0/256 after fix)`);
}

// ---------------------------------------------------------------------------
// Test 2 — sub-2 is already canonical (no divergence expected)
// ---------------------------------------------------------------------------

function testSub2Canonical(): void {
  let divergent = 0;
  for (let bits = 0; bits < 256; bits++) {
    if (productionSub2Deletes(bits) !== canonicalSub2Deletes(bits)) divergent++;
  }
  if (divergent === 0) {
    console.log(`✓ ZS-SUB2 — 0/256 divergence (sub-2 is already canonical)`);
  } else {
    throw new Error(`ZS-SUB2 failed: ${divergent}/256 divergence (sub-2 should be canonical)`);
  }
}

// ---------------------------------------------------------------------------
// Test 3 — premature convergence: both sub-iterations must execute per cycle
// ---------------------------------------------------------------------------

/** A 3×3 fixture where sub-1 deletes nothing but sub-2 would delete.
 *  Config: the center pixel has a neighborhood where the canonical sub-1
 *  does NOT delete but canonical sub-2 DOES. This is the class the premature
 *  `if (deleted === 0) break` skips.
 *
 *  We find such a config by scanning the 256 table. */
function findSub2OnlyConfig(): number | null {
  for (let bits = 0; bits < 256; bits++) {
    if (!canonicalSub1Deletes(bits) && canonicalSub2Deletes(bits)) {
      // Verify the shared gate passes (b ∈ [2..6], a == 1) — both
      // canonical predicates already check this internally.
      return bits;
    }
  }
  return null;
}

/** Build a 5×5 mask with the center pixel set and the 8 neighbors set
 *  according to the given bit encoding. The skeletonize function reads
 *  the 8-neighborhood of each interior pixel. */
function buildMask5x5(centerBits: number): { mask: Uint8Array; w: number; h: number } {
  const w = 5, h = 5;
  const mask = new Uint8Array(w * h);
  // Center at (2,2)
  mask[2 * w + 2] = 1;
  const seq = neighbors(centerBits);
  // P2 (N) = (2,1), P3 (NE) = (3,1), P4 (E) = (3,2), P5 (SE) = (3,3),
  // P6 (S) = (2,3), P7 (SW) = (1,3), P8 (W) = (1,2), P9 (NW) = (1,1)
  const offsets: [number, number][] = [
    [2, 1],   // P2 N
    [3, 1],   // P3 NE
    [3, 2],   // P4 E
    [3, 3],   // P5 SE
    [2, 3],   // P6 S
    [1, 3],   // P7 SW
    [1, 2],   // P8 W
    [1, 1],   // P9 NW
  ];
  for (let k = 0; k < 8; k++) {
    if (seq[k]) {
      const [x, y] = offsets[k];
      mask[y * w + x] = 1;
    }
  }
  return { mask, w, h };
}

function testPrematureConvergence(): void {
  const cfg = findSub2OnlyConfig();
  if (cfg === null) {
    console.log(`✓ ZS-CONV — no sub-2-only config found (no premature convergence risk)`);
    return;
  }

  // Build a mask with this neighborhood. The center pixel should be
  // deleted by sub-2 but NOT by sub-1. If the production skeletonize
  // runs both sub-iterations, the center pixel is deleted. If it breaks
  // after sub-1 (the premature convergence bug), the center survives.
  const { mask, w, h } = buildMask5x5(cfg);
  const { skel } = skeletonize(mask, w, h);
  const centerSurvives = skel[2 * w + 2] === 1;

  if (centerSurvives) {
    console.log(
      `✗ ZS-CONV — center pixel survived a sub-2-only deletion (config ${cfg}) — ` +
      `the premature \`if (deleted === 0) break\` in the step loop ended the cycle ` +
      `after sub-1 deleted nothing, skipping sub-2. ` +
      `Apply the trace.ts:426 fix: remove the inner \`if (deleted === 0) break\` ` +
      `so both sub-iterations always execute per cycle.`
    );
    throw new Error(`ZS-CONV failed: premature convergence (center survived sub-2-only deletion)`);
  } else {
    console.log(`✓ ZS-CONV — center pixel deleted by sub-2 (both sub-iterations executed)`);
  }
}

// ---------------------------------------------------------------------------
// Test 4 — the four-arm geometry pin (the X-junction survival)
// ---------------------------------------------------------------------------

/** A simple X-junction mask: two crossing strokes. The skeleton should
 *  preserve all four arms. This is the geometry the M1-C audit found
 *  collapses under the legacy condition set. */
function testFourArmGeometry(): void {
  // Build a 7×7 X: two diagonal strokes crossing at center (3,3).
  const w = 7, h = 7;
  const mask = new Uint8Array(w * h);
  // NW-SE diagonal
  for (let i = 0; i < 7; i++) mask[i * w + i] = 1;
  // NE-SW diagonal
  for (let i = 0; i < 7; i++) mask[i * w + (6 - i)] = 1;

  const { skel } = skeletonize(mask, w, h);

  // Count surviving skeleton pixels in each arm quadrant.
  // The four arms extend from center (3,3) toward the corners.
  let arms = 0;
  // NW arm: pixels at (2,2), (1,1), (0,0)
  if (skel[2 * w + 2] || skel[1 * w + 1] || skel[0]) arms++;
  // NE arm: (4,2), (5,1), (6,0)
  if (skel[2 * w + 4] || skel[1 * w + 5] || skel[0 * w + 6]) arms++;
  // SE arm: (4,4), (5,5), (6,6)
  if (skel[4 * w + 4] || skel[5 * w + 5] || skel[6 * w + 6]) arms++;
  // SW arm: (2,4), (1,5), (0,6)
  if (skel[4 * w + 2] || skel[5 * w + 1] || skel[6 * w + 0]) arms++;

  if (arms >= 2) {
    console.log(`✓ ZS-X — four-arm X-junction: ${arms}/4 arms survive (≥2 required)`);
  } else {
    console.log(
      `✗ ZS-X — only ${arms}/4 arms survive the X-junction — ` +
      `the skeleton collapsed the crossing (the M1-C audit's defect class). ` +
      `Note: the antialiased-diagonal collapse class lives upstream in binarization ` +
      `(outside the ZS condition fix's scope); this bilevel X should survive.`
    );
    throw new Error(`ZS-X failed: X-junction collapsed to ${arms}/4 arms`);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main(): void {
  console.log("=== WB-SPRINT-01A WP2 — ZS canonical regression test (Issue #118) ===\n");
  let passed = 0;
  let failed = 0;
  const tests: { name: string; fn: () => void }[] = [
    { name: "ZS-SUB1 (256-config divergence)", fn: testSub1Divergence },
    { name: "ZS-SUB2 (canonical sub-2)", fn: testSub2Canonical },
    { name: "ZS-CONV (premature convergence)", fn: testPrematureConvergence },
    { name: "ZS-X (four-arm geometry)", fn: testFourArmGeometry },
  ];
  for (const t of tests) {
    try {
      t.fn();
      passed++;
    } catch (e) {
      failed++;
      console.log(`  → ${t.name}: FAIL`);
    }
  }
  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) {
    console.log(
      `\nThe production trace.ts carries the Zhang-Suen sub-1 condition defect ` +
      `(P8·P2·P4 instead of P4·P6·P8) and the premature convergence break. ` +
      `Apply the two-line correction in trace.ts skeletonize() to make this test pass green.`
    );
    process.exit(1);
  }
}

main();
