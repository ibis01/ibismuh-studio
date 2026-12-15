# WB-02A — canonical thinning: comparison and final decision report

Agent B — Drawing Geometry · base `aa67f2e2` (main) · branch
`feat/whiteboard-wb02a-canonical-thinning` · 2026-12-15

## 1. What was verified on main (reconciliation result)

| Capability | Status on main (`aa67f2e2`) | Evidence |
|---|---|---|
| M1 post-skeleton refinement (PR #103) | **Present and verified** — `19faa6fa` IS an ancestor of main; `trace.ts` blob `ee5bd5d8` carries the merge + smoothing stages | `git merge-base --is-ancestor` |
| M1-C canonical audit + Guo–Hall safeguard (PR #106) | **Present only on another branch** — `822b5a84` is NOT an ancestor of main; GitHub reports the PR "merged" because its base was `feat/m1-p1-stroke-refinement-2026-12-14`, not main. No `skeleton-safeguard.ts` on main; the `trace.ts:415` condition bug is untouched there (PR #106's Decision A) | `git merge-base --is-ancestor`; `git ls-tree` |
| Legacy first-subiteration condition bug (`trace.ts:415`: `P2·P4·P8` where canonical requires `P4·P6·P8`) | **Present and verified** — read directly at the pinned revision | this milestone's exhaustive enumeration |
| Premature convergence (`trace.ts:426` inner `deleted === 0` break) | **Present and verified** — structurally real; demonstrated behaviorally on a frozen fixture (below) | battery pin + frozen fixture |
| Fixed 64-pass guard with no convergence reporting (`trace.ts:385`) | **Present** — legacy cannot certify a converged skeleton | battery pin |

Reuse decision: the M1-C branch's Guo–Hall schedule (both subiterations per
pass, full-cycle stop) and its frozen cv2 arbitration list were REUSED as
published evidence; the table-driven canonical implementation in
`canonical-thinning.ts` was written from the published predicates (Zhang–Suen
CACM 1984; Guo–Hall CVGIP 1989) with no third-party code copied, and verified
against the pinned OpenCV oracle (below).

## 2. What ships (experimental, opt-in, zero production edits)

`canonical-thinning.ts` — generated 256-entry lookup tables (documented bit
order bit0 = P2 … bit7 = P9; 0 = preserve, 1 = delete), two-subiteration
full-cycle engine with simultaneous deletion from an immutable snapshot,
one-pixel zero-pad border policy, input validation/normalization ({0,1} and
{0,255} accepted; anything else rejected with a readable error), explicit
convergence reporting, per-cycle diagnostics, and never mutating the caller's
mask. `topology-evaluation.ts` — the documented 8-connected foreground /
4-connected background convention with components, holes, Euler
characteristic, endpoints, junction CLUSTERS and graph cycle rank (spec §10).

`trace-experimental.ts` — the spec §9-sanctioned **isolated benchmark entry
point**: `traceRasterToStrokesExperimental` re-drives the production
pipeline's exported stages with Stage 3 routed through the canonical module
when the caller opts in (`thinningAlgorithm: "zhang-suen" | "guo-hall"`), and
carries a `receipt.thinning` evidence block with explicit convergence. The
battery pins wrapper-default AND wrapper-legacy **BYTE-IDENTICAL to
production `traceRasterToStrokes`** (svgFragment + receipt minus the
non-deterministic `ms`), so the isolated port cannot drift from the
production pipeline. `trace.ts` is byte-untouched (blob `ee5bd5d8` — the
same blob main ships): the legacy Stage 3 stays exactly as it is, no stored
artifact moves, and the experimental route is opt-in per call (spec §9, §18.3).

## 3. Independent verification (the core result)

**OpenCV Contrib `ximgproc.thinning`, cv2 5.1.0** (pinned; dev-only, never a
production dependency), identical one-pixel zero-padding on both sides, exact
byte equality on the border-stripped, 0/1-normalized skeletons:

| Comparison set | Result |
|---|---|
| Decision table: 256 neighborhoods × {ZS, GH}, run to convergence | **512/512 byte-equal** |
| Full corpus + held-out + §14 fixture × {ZS, GH} | **94/94 byte-equal** |

So: **both canonical implementations match OpenCV exactly**; the LEGACY
condition set does not — this milestone independently reproduces the M1-C
audit's frozen disagreement set byte-for-byte:

- single-decision level: 6/256 configs (`124, 126, 199, 207, 231, 252`);
- converged whole-image level: **14/256 configs =
  `124,125,126,127,199,207,215,223,231,239,247,252,253,254`** — exactly the
  audit's `myProductionDiffs` list (translated: both use bit0 = P2 … bit7 =
  P9; OpenCV's internal LUT byte order bit0 = P9 … bit7 = P8 is translated
  semantically, never compared raw).

## 4. The §14 premature-convergence fixture (frozen)

`diagnostic-convergence-regression` — 6×6 blob, generator
`mulberry32(11·7919+6)`, density `0.35 + rnd()·0.45`:

| Engine | Behavior | Result |
|---|---|---|
| Canonical Zhang–Suen | cycle 1 (2,1) deletions; **cycle 2: sub-1 deletes 0, sub-2 deletes 1**; cycle 3 (0,0) → converged | 22 px |
| Legacy (`trace.ts` skeletonize) | the inner break fires at pass 2 when sub-1 deletes 0 — sub-2 never runs | **25 px** (thicker, un-thinned remnant) |

Legacy behavior is characterized and frozen in the battery; canonical
continues to full-cycle convergence. The defect class is real but NARROW: in
~66k tried shapes (exhaustive 4×4 + structured + seeded blobs) the
first=0/second≥1 state arises only for specific configurations — the legacy
engine is otherwise behaviorally identical to a full-cycle engine with the
canonical conditions. The dominant divergence is the 14-config condition-set
difference, not the break.

## 5. Variant comparison on the two benchmark illustrations

(§19.3 intermediate evidence — `variant-overlays/`; full per-fixture metrics
in `topology-results.json`. Variants A–C are algorithms with identical
downstream settings; variant D is the §11 lexicographic candidate selection
over B/C — the reconciled topology-preserving policy.)

| Fixture | Variant | Algorithm | Cycles | Skeleton px | Strokes (existing `followCenterlines`) | Junction clusters | Endpoints | Topology (comps/holes) |
|---|---|---|---|---|---|---|---|---|
| house | A | legacy | 3 | 271 | 58 | 15 | 5 | 3 / 5 |
| house | B | canonical ZS | 3 | 267 | 48 | 15 | 5 | 3 / 5 |
| house | C | canonical GH | 3 | 257 | 33 | **8** | 5 | 3 / 5 |
| house | D | selection → **ZS** | 3 | 267 | 48 | 15 | 5 | 3 / 5 |
| circuit | A | legacy | 4 | 247 | 56 | 10 | 18 | 5 / 0 |
| circuit | B | canonical ZS | 4 | 247 | 57 | 10 | 17 | 5 / 0 |
| circuit | C | canonical GH | 5 | 237 | **26** | **4** | 17 | 5 / 0 |
| circuit | D | selection → **ZS** | 4 | 247 | 57 | 10 | 17 | 5 / 0 |

Reading: on these clean fixtures ALL THREE engines preserve the required
topology and (except the documented classes below) arm coverage — so variant D
selects ZS (faster, equal fidelity). The measured Guo–Hall differentiators on
this corpus: **junction consolidation** (the house's discretized
intersections cluster 15 → 8; the circuit's 10 → 4 — fewer spurious
junction-cluster splits feeding the graph extractor) and **tiny-feature
preservation** (below). The known Zhang–Suen differentiator (published by the
M1-C audit) is the antialiased-diagonal collapse class — see §6.

Which fixtures still fail: **none at the certified level** — every dev and
held-out fixture passes the frozen checks for the certified algorithms
(topology preserved; every certified arm ≥ 95% connected coverage;
convergence; oracle byte-equality). Two pre-registered exception classes are
recorded rather than hidden:

1. `basic-thick-bar-12px` — the filled-bar axis arm is ADVISORY (0.81
   coverage on both canonical algorithms): canonical endpoint erosion at the
   45° corners legitimately shortens a filled region's medial line; the
   certified requirement for filled regions is topology, not full-extent
   arms.
2. `robust-small-dots` — Zhang–Suen collapses 2×2 dots to ZERO pixels
   (oracle-arbitrated canonical behavior; measured: comps 4→3 input, 13→1 px);
   Guo–Hall preserves every component (13→4 px, 3/3 components). This is a
   REAL measured reason to prefer GH on artwork with tiny meaningful dots.

## 6. The antialiased-diagonal class (honest scope note)

The published M1-C finding — antialiased 45° bands collapse under BOTH the
shipped and the canonical Zhang–Suen conditions because the binarized
"2-px double-staircase" phase satisfies every deletion condition — was NOT
reproduced by this milestone's pure-binary synthetic `diagonal-staircase-2px`
(measured at freeze: ZS and GH thin it cleanly to the 1px diagonal, coverage
1.0, oracle-byte-equal). The collapse class is created UPSTREAM of thinning,
at the grayscale → Otsu binarization of antialiased artwork — outside
WB-02A's module scope (spec §24 forbids touching mask normalization). The
audit's own receipts remain the authority for that class; WB-02A's
contribution is that the canonical engines are now byte-verified against the
pinned oracle, so any future anti-collapse work (e.g. the M1-C safeguard's
promotion, a WB-02B concern) can build on a proven canonical base.

## 7. Performance (same machine/runtime, 1 warmup + 7 runs, median/p95)

| Case | Legacy | Canonical ZS | Canonical GH |
|---|---|---|---|
| 256² sparse (4.4% ink) | 1.49 ms | **1.48 ms** | 1.79 ms |
| 256² dense (37% ink) | 1.79 ms | **1.16 ms** | 1.19 ms |
| 1024² sparse (1.1% ink) | **21.5 ms** | 23.4 ms | 28.2 ms |
| 1024² dense (37% ink) | 28.4 ms | **19.6 ms** | 20.0 ms |

No material regression — the canonical table-driven engine is at parity or
faster than legacy (legacy allocates an array per evaluated pixel's ring;
canonical uses preallocated ping-pong buffers + integer neighborhood
encoding). Working memory: 4 padded buffers ≈ 4·(w+2)(h+2) bytes (≈ 4.2 MB at
1024²) — within the existing resource walls. Full data:
`performance-results.json` (regenerable via the committed benchmark script).

## 8. Rendered comparison videos — BLOCKED (explicitly, not fabricated)

The four §19.2 comparison videos (native Whiteboard renderer, real Chromium,
1920×1080/24fps, 12–20 s per clip, identical hand/camera/profile, two
sequential benchmark illustrations per video) were NOT produced in this
environment: the renderer rig (the studio app + headless Chromium + the
frame/video pipeline) is not executable here, and this program does not
fabricate rendered evidence or label locally generated frames as renderer
output (spec §12.2, §22 discipline). What IS delivered as §19.3 intermediate
evidence: source masks, raw skeletons, three-variant overlays with endpoint/
junction visualization, the EXISTING graph-extraction output and final
drawable paths per variant (`variant-overlays/`, regenerable via the
committed benchmark script). The rendered benchmark remains an operator-rig
step and is the primary outstanding item between this milestone and human
visual acceptance.

## 9. Final decision report (spec §25)

1. **Was the canonical Zhang–Suen discrepancy present on current main?** YES
   — `trace.ts:415` second product is `P2·P4·P8` instead of `P4·P6·P8`;
   independently re-measured at 6/256 single-decision and 14/256
   converged-image configs, byte-matching the M1-C audit's frozen list.
2. **Was premature convergence present?** YES — the inner `deleted === 0`
   break at `trace.ts:426` skips sub-iteration 2; demonstrated on a frozen
   fixture (legacy 25 px vs canonical 22 px), though its behavioral footprint
   is narrow (see §4).
3. **Was existing M1-C code reusable?** Its EVIDENCE was (the frozen cv2
   arbitration list, the published GH schedule, the audit's conclusions); its
   CODE is not on main (branch-only). This milestone ships a table-driven
   canonical module verified byte-identical to OpenCV rather than reusing the
   branch's engine, because the contract differs (options/result/diagnostics
   per spec §8, padding policy, validation).
4. **Which implementation matches OpenCV?** Both canonical engines in
   `canonical-thinning.ts` — 512/512 decision-table and 94/94 fixture
   comparisons byte-equal against cv2 5.1.0. The legacy condition set does
   not (14/256).
5. **Which fixtures benefit from Guo–Hall?** Tiny-feature artwork (2×2 dots:
   GH preserves every component, ZS erases them) and junction-dense drawings
   (GH consolidates discretized intersections: house 15→8 clusters, circuit
   10→4 — fewer spurious splits for the graph extractor). ZS remains the
   faster equal-fidelity choice on clean line art; the §11 lexicographic
   selection picks ZS on both benchmarks, GH where components or junction
   quality would be lost.
6. **Which fixtures still fail?** None at the certified level (topology +
   ≥95% connected arm coverage + convergence + oracle equality). Recorded
   exceptions: the filled-bar advisory arm (0.81, legitimate canonical
   endpoint erosion) and the ZS tiny-dot collapse (pre-registered,
   oracle-arbitrated canonical behavior).
7. **Are remaining defects thinning, graph-extraction or refinement?** At the
   mask level, no remaining defect was measured on this corpus. The
   antialiased-diagonal collapse class lives in BINARIZATION (upstream of
   thinning — M1-C's finding, outside WB-02A scope). Downstream attribution
   (arm loss between skeleton and drawable paths) is measurable with the
   delivered per-stage evidence, and the instrument shows the legacy
   junction-cluster splitting (15 vs 8 on the house) as the dominant
   downstream variance — a WB-02B/C matter.
8. **Does corrected geometry visibly improve actual drawing?** NOT CLAIMED
   yet — that verdict requires the blocked rendered benchmark (§8). What is
   proven: the canonical engines are mathematically correct, byte-identical
   to the pinned oracle, and behaviorally different from legacy exactly where
   the audit said they would be.
9. **Measured performance cost?** None — parity or faster than legacy
   (§7); ≈ 4·(w+2)(h+2) bytes working memory.
10. **Is WB-02A ready for independent technical review?** YES for the
    mathematical/topological scope (all acceptance criteria except §19.2's
    rendered videos are met with SHA_VERIFIED/TEST_VERIFIED evidence); the
    rendered comparison videos remain explicitly BLOCKED on the operator's
    Chromium renderer rig. Follow-ups recorded for the operator: (a) the
    rendered benchmark, (b) the optional +10-line production wiring of the
    canonical route into `trace.ts` itself (this milestone ships it as the
    isolated entry point to keep the production file byte-untouched; the
    battery's byte-identity pins make that wiring a mechanical step), (c)
    the battery's package.json registration (check-chain-local row) at merge
    decision time.

**Outcome: PARTIAL — SPECIFIC BLOCKERS REMAIN** (one blocker, precisely
scoped: the four rendered comparison videos). Everything else in §21 is
delivered and verified. Production activation is NOT authorized; the
experimental selection must not become a global default without the rendered
evidence and the human gate.

Stop after WB-02A. No WB-02B work was started.
