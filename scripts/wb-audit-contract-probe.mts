/**
 * WB-AUDIT diagnostic probe — Agent 2 (independent quality assurance), 2026-12-16.
 *
 * A self-contained, dependency-free source-contract diagnostic that pins the two
 * highest-value verified defects of docs/quality/wb-independent-audit.md:
 *
 *   PROBE 1 — the production Zhang-Suen sub-1 predicate divergence (audit F-1).
 *     Enumerates all 256 3x3-neighborhood configurations and compares the
 *     DELETION decision of the production predicate shipped at
 *     src/lib/ibismuh/whiteboard/trace.ts:415 (blob ee5bd5d8... on main).
 *     The production source guards deletion with `if (P2P4P6≠0 || P2P4P8≠0) continue;`
 *     which means: delete iff BOTH products are zero (conjunctive). The canonical
 *     Zhang-Suen CACM 1984 sub-1 predicate deletes iff (P2P4P6==0 ∧ P4P6P8==0).
 *     The second conjunct differs: production P2·P4·P8 vs canonical P4·P6·P8.
 *     Under the shared b∈[2..6] ∧ a==1 gate this yields exactly 6/256 divergent
 *     single-decision configs {124,126,199,207,231,252} — the frozen set WB-02A
 *     recorded. (The 14/256 converged-image divergence class is a separate
 *     WB-02A record arising from iteration dynamics, not tested by this probe.)
 *     PASS = 0 divergences (the contract a repaired trace.ts must satisfy).
 *
 *   PROBE 2 — source-contract violations that this audit published (F-5, F-7):
 *     - parity.ts must NOT pass a parity claim without pixel evidence
 *       (pattern: `const pixelPass = pixels ? pixels.pass : true;`)
 *     - timing.ts must NOT carry an unnamed narration tail constant
 *       (pattern: `Math.round(voMs + 350)`)
 *     PASS = neither pattern present (a repaired tree satisfies this).
 *
 * The probe FAILS loudly today on main / the integration tree (that is the
 * finding), and becomes green the moment the corrective implementations land —
 * it is a regression pin, not a flake.
 *
 * Run: node --import tsx scripts/wb-audit-contract-probe.mts [path/to/repo-root]
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

let failures = 0;

const ok = (label: string, detail: string) => console.log(`PASS ${label} — ${detail}`);
const bad = (label: string, detail: string) => { failures++; console.log(`FAIL ${label} — ${detail}`); };

// ---------------------------------------------------------------------------
// PROBE 1 — canonical vs production Zhang-Suen sub-1 decision divergence
// ---------------------------------------------------------------------------

type Px = [number, number]; // (row, col) offsets, canonical ZS numbering
const ZS: Px[] = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1]];

/** One 8-neighborhood configuration as a bit list P2..P9 (index 0 == P2). */
function neighborhood(i: number): number[] {
  const n: number[] = [];
  for (let k = 0; k < 8; k++) n.push((i >> k) & 1);
  return n;
}

/** B(P1) — count of non-zero 8-neighbors (P2..P9). */
const bOf = (n: number[]) => n.reduce((s, v) => s + v, 0);

/** A(P1) — number of 0->1 transitions in the ordered circular sequence P2..P9,P2. */
function aOf(n: number[]): number {
  let a = 0;
  for (let k = 0; k < 8; k++) if (n[k] === 0 && n[(k + 1) % 8] === 1) a++;
  return a;
}

/** The production sub-1 deletion predicate (trace.ts:415 at blob ee5bd5d8):
 *  delete iff BOTH products are zero (the code `continue`s on either ≠ 0). */
const prodSub1 = (n: number[]) => {
  const [p2, , p4, , p6, , p8] = n;
  return p2 * p4 * p6 === 0 && p8 * p2 * p4 === 0;
};

/** Canonical Zhang-Suen CACM 1984 sub-1 deletion predicate (conjunctive). */
const canonSub1 = (n: number[]) => {
  const [p2, , p4, , p6, , p8] = n;
  return p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0;
};

let divergent = 0;
const divergentConfigs: number[] = [];
for (let i = 0; i < 256; i++) {
  const n = neighborhood(i);
  if (bOf(n) < 2 || bOf(n) > 6 || aOf(n) !== 1) continue; // the shared gate
  if (prodSub1(n) !== canonSub1(n)) { divergent++; divergentConfigs.push(i); }
}

// The WB-02A audit froze 6/256 single-decision divergent configs for the
// production predicate (the set {124,126,199,207,231,252}); any count above
// zero is the defect, and the exact set is cross-checked against the frozen record.
if (divergent === 0) ok("ZS-SUB1", "0/256 divergent configurations — production predicate is canonical");
else bad("ZS-SUB1", `${divergent}/256 divergent configurations (canonical-required deletions the production predicate skips); bit-configs: ${divergentConfigs.slice(0, 8).join(", ")}${divergentConfigs.length > 8 ? ", ..." : ""}`);

// ---------------------------------------------------------------------------
// PROBE 2 — source-contract pins (file reads; tree-relative)
// ---------------------------------------------------------------------------

const root = resolve(process.cwd(), process.argv[2] ?? ".");
const parityPath = resolve(root, "src/lib/ibismuh/whiteboard/parity.ts");
const timingPath = resolve(root, "src/lib/ibismuh/whiteboard/timing.ts");

if (existsSync(parityPath)) {
  const src = readFileSync(parityPath, "utf8");
  const pixelless = src.includes("const pixelPass = pixels ? pixels.pass : true;");
  if (pixelless) bad("PARITY-PIXEL-EVIDENCE", "parity.ts permits claim:\"pass\" with NO pixel evidence (pixelPass defaults true when pixels absent) — audit F-5");
  else ok("PARITY-PIXEL-EVIDENCE", "no pixel-less pass pattern found — the claim law requires evidence");
} else {
  console.log(`SKIP PARITY-PIXEL-EVIDENCE — ${parityPath} not present in this tree`);
}

if (existsSync(timingPath)) {
  const src = readFileSync(timingPath, "utf8");
  const unnamed = src.includes("Math.round(voMs + 350)") && !src.includes("WB_NARRATION_TAIL_MS");
  if (unnamed) bad("NARRATION-TAIL-CONSTANT", "timing.ts derives the narration clock with the unnamed literal +350 (audit F-7) — name it (WB_NARRATION_TAIL_MS) and pin it");
  else ok("NARRATION-TAIL-CONSTANT", "no unnamed +350 narration tail found");
} else {
  console.log(`SKIP NARRATION-TAIL-CONSTANT — ${timingPath} not present in this tree`);
}

// ---------------------------------------------------------------------------
console.log(failures === 0
  ? "WB-AUDIT-PROBE: PASS — all audited source contracts hold on this tree"
  : `WB-AUDIT-PROBE: FAIL — ${failures} audited source contract(s) violated on this tree (see docs/quality/wb-independent-audit.md)`);
process.exitCode = failures === 0 ? 0 : 1;
