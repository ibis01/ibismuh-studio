# M1-C — Canonical skeletonization audit and topology-preserving remediation (2026-12-14)

**Branch:** `fix/m1c-skeleton-safeguard-2026-12-14` (stacked on PR #103's head `19faa6fa`; **no merge is performed by this program**)
**Subject:** `src/lib/ibismuh/whiteboard/trace.ts` — the raster-to-stroke skeletonization stage
**Trigger:** the M1 acceptance report's Finding M1-C (the X-class trace loses the ~140-px arms; ink-IoU vs source 0.0504 in both trace modes) and the follow-up directive: audit the production Zhang–Suen against the canonical algorithm before accepting the prior "inherent to Zhang–Suen" root-cause conclusion.
**Evidence classes used below:** `SOURCE_VERIFIED` (read at exact blobs/line numbers) · `TEST_VERIFIED` (deterministic experiments re-runnable from committed scripts/receipts) · `RENDER_VERIFIED` (rendered before/after artifacts, hash-recorded) · `HUMAN_REVIEWED` **is deliberately NOT claimed anywhere** — the visual verdict belongs to the operator.

---

## 1. Canonical algorithm audit (item 1)

### 1.1 The production implementation, at source

`SOURCE_VERIFIED` — production `skeletonize()` at blob `ee5bd5d8c4a2da1f559939bca42961f0ffb1217e` (branch head `19faa6fa`; byte-identity of the local clone proven by `git hash-object` against the remote blob):

| property | trace.ts line | finding |
|---|---|---|
| Neighbour ring `ZS` | :379 | P2..P9 = N, NE, E, SE, S, SW, W, NW — **canonical order** |
| B/A gate | :409 | `b < 2 \|\| b > 6 \|\| a !== 1` — **canonical bounds**, A = cyclic 0→1 transitions |
| Sub-iteration 1 (step 0) | :415 | `p2 * p4 * p6 !== 0 \|\| p8 * p2 * p4 !== 0` — first product canonical; **second product is P2·P4·P8 where the canonical paper requires P4·P6·P8 — CONFIRMED DEVIATION** |
| Sub-iteration 2 (step 1) | :417 | `p2 * p4 * p8 !== 0 \|\| p2 * p6 * p8 !== 0` — **canonical** |
| Parallel semantics | :387-427 | decisions read the snapshot `cur`, deletions land in `nxt` — correct parallel form |
| Scan domain | :389-390 | interior only (border pixels never deleted) — documented behaviour |
| Termination | :426-429 | breaks when a step/pass deletes nothing; pass-cumulative counter means the reported `skeletonIterations` can differ by one from sub-iteration-level accounting (cosmetic; the fixpoint is unaffected) |

The deviation is one condition: sub-iteration 1's second deletion gate tests the canonical **sub-iteration 2** condition (P2·P4·P8) instead of the paper's P4·P6·P8. This is a real bug against the algorithm's letter (Zhang & Suen, CACM 27(1), 1984) and it measurably changes output (§5): it is **not**, however, the cause of the arm loss (§2).

### 1.2 The independent reference implementation

`TEST_VERIFIED` — a fresh Zhang–Suen was written from the paper definition (`scripts/m1c-zs.mts`, `zsReference`; structure and instrumentation deliberately different from production). Arbitration against **OpenCV `ximgproc.thinning(THINNING_ZHANGSUEN)` 5.1.0** (a widely deployed direct implementation of the paper):

- exhaustive 3×3 decision table (all 256 neighbourhood configurations, centre-survival bit, run to convergence): **256/256 byte-identical** (`docs/whiteboard/benchmarks/m1c-skeleton-audit-2026-12-14/decision-table/cv2-arbitration.json`);
- the exact X mask: **byte-identical** skeleton (15 px both).

A second fresh implementation of **Guo–Hall (1989)** in the same file was arbitrated the same way against OpenCV `THINNING_GUOHALL`: **256/256 byte-identical** and byte-identical on the X mask (`decision-table/guo-hall-arbitration.json`).

**A caution recorded for the programme:** scikit-image 0.24.0's `skeletonize` and `thin` were also probed (unit battery + decision table) and **neither is a faithful canonical Zhang–Suen**: `skeletonize` fails 90°-rotation symmetry (a 5×5 block yields an asymmetric skeleton — impossible for the symmetric paper conditions), deletes B=1 endpoint pixels in a 3-px blob, and differs from cv2-ZS on 25/256 configurations; `thin` differs in the opposite direction on the same configs. Their apparent arm-retention on the X is a property of **their own (unpublished-condition) variants**, not evidence about the canonical algorithm. Any future third-party comparison in this programme must arbitrate a library's decision table first.

### 1.3 Hand-verifiable unit battery (expectations recorded before running)

`TEST_VERIFIED` — ten synthetic masks with hand-derived expectations (`scripts/m1c-unit-battery.mts`; receipt `unit-battery-receipt.json`): 1-px horizontal / vertical / ±45° diagonal lines, digital thick diagonal band, T / X / Y junctions, closed ring, connected 2-px squiggle. Both engines (production conditions and canonical) satisfy every fixed-point and topology expectation; **canonical == scikit-image EXACT on all pure-1px masks** (corroborating §1.2's arbitration on the 1-px subset). Two of the original hand expectations were corrected after the first run (T: 4 junction pixels not 1; ring: 8 not 0 — diagonal-adjacency degree inflation), documented in the receipt; the corrected values are re-derived by hand and agreed by all three engines.

---

## 2. Root-cause report (item 2)

### 2.1 The X defect reproduced on the exact benchmark input

`TEST_VERIFIED` — the battery's `svgX` (verbatim, `test-whiteboard-trace.mts:111`), rasterized exactly like the benchmark (sharp density 72), pushed through the exact production preprocessing (grayscale 1024 → Otsu → isolated-pixel cleanup): **160×160, Otsu 129, 3754 ink px, one component, quadrants [716, 725, 721, 716]** — byte-identical mask to the prior investigation's receipt (sharp 0.35.6 reproduces the recorded 0.35.5 rasterization exactly).

Arms measured (`x-repro-receipt.json`):

| arm | X skeleton | extent×mask | quadrant retention | junction px | thickness |
|---|---|---|---|---|---|
| A production (`skeletonize()`) | 54 px | 0.200 | [0,0,0,0] | 7 | 2 |
| A′ reference w/ production conditions | 54 px | 0.200 | [0,0,0,0] | 7 | 2 |
| B canonical Zhang–Suen | **15 px** | 0.118 | [0,0,0,0] | 2 | 1 |
| C existing sequential prototype | 242 px | 0.991 | [46,44,45,47] | 11 | 1 |
| D canonical + B≥3 | 347 px | 0.836 | [59,60,59,59] | **335** | 2 |
| G Guo–Hall 1989 | 182 px | 0.845 | [30,29,32,30] | **1** | 1 |
| E scikit-image thin / skeletonize (context only, non-canonical) | 180 / 183 px | 0.836/0.855 | [30,30,30,30] / [30,29,32,30] | 1 / 1 | 1 / 2 |

Convergence: **the thinning converges on every fixture; the 64-pass guard never fires** — production 256-pass and 64-pass skeletons are byte-identical (and the same holds under canonical conditions). The prior session's refutation of the "guard fires" claim is confirmed.

### 2.2 The mechanism, pinned to the exact iteration and rule

`TEST_VERIFIED` — instrumented per-sub-iteration snapshots and per-deletion condition logs (188 evolution frames in the operator package; the deletion records are in `x-repro-receipt.json`):

1. **Bulk erosion (passes 1–5)** removes the antialiased band's bulk (pass-deleted history of the single bar: 426, 410, 395, 380, 186, then **exactly 4 per pass**).
2. **The remnant phase** after pass 6 is a 2-px "double staircase" — 87 two-pixel horizontal runs stepping diagonally (measured run structure: `y=36: x37-38 | y=37: x38-39 | …`). The digital band of equal thickness, by contrast, lands on a stable 1-px diagonal phase (its lane pixels have B=2 with ring-non-adjacent neighbours ⇒ A=2 ⇒ protected) — which is why digital diagonals thin correctly and the antialiased raster does not.
3. **The staircase's lane pixels satisfy every Zhang–Suen deletion condition**: B=2, A=1, and **all four products (P2·P4·P6, P4·P6·P8, P2·P4·P8, P2·P6·P8) = 0** — the killing deletions are legal under the production set, the canonical set, and even a strictest-four-products set simultaneously.
4. **The self-erosion chain (passes 6–33)**: deleting one run exposes the next; 4 px per pass, from both tips, until each quadrant's last skeleton pixel dies at passes 33–34. The four quadrant-death deletion records are in the receipt — every one has B=2, A=1, all products 0.
5. **The production-vs-canonical condition difference is real but secondary**: on the X run, 19 deletions were legal only under the production set and 60 only under the canonical set (the canonical set eats MORE); the arm-killing deletions are common to both. Fixing the letter of the algorithm does not save the arms — **canonical collapses the X harder (15 px vs 54 px)**.

**One-sentence root cause:** parallel Zhang–Suen thinning — canonically implemented or as shipped — converges to an unstable fixed point on antialiased 45° diagonal linework because the bulk erosion lands on a 2-px double-staircase phase whose pixels satisfy every deletion condition; the arms are erased by deletions that are legal under *all* Zhang–Suen condition sets, so no condition correction can fix the class.

### 2.3 Classification against the mission's candidate causes

| candidate | verdict |
|---|---|
| 1. incorrect production implementation | **REAL but SECONDARY** — the :415 condition is wrong against the paper (14/256 decision-table configs differ from canonical; 19 prod-only-legal deletions on the X run); it degrades measured centerline fidelity on ordinary linework (the T fixture's skeleton support 0.626 vs 0.987 canonical, deviation 1.46 vs 0.58) — but fixing it does NOT fix the arm loss |
| 2. rasterization/antialiasing | **CONTRIBUTORY, NOT THE CAUSE** — the collapse persists at every tested sub-pixel offset (support 0.013–0.015 at density 72) and is a function of the eroded remnant's phase, not of one unlucky raster |
| 3. skeleton topology / diagonal connectivity | **THE MECHANISM** — the 2-px double-staircase phase (§2.2), established by remnant-run measurement + minimal-repro logic (a 1-px diagonal of the same shape is stable) |
| 4. junction extraction / centerline following | **RULED OUT for the loss** — the arms are already gone before `followCenterlines` runs; the stage's spur behaviour is downstream of the skeleton shape |
| 5. length-floor filtering | **AGGRAVATING, NOT CAUSAL** — the floor drops what thinning left; on 2-px diagonals the collapse is total and production even throws TraceError (0 strokes) before the floor matters |
| 6. interaction of stages | **NO** — a single stage (skeletonization) is sufficient to reproduce; the harness isolates it byte-exactly |

---

## 3. Experiment methodology (item 3)

- **Isolation:** production `trace.ts` is imported read-only by every harness script; every variant lives in `scripts/m1c-*.mts`; nothing under `src/` except the guarded remediation (§7) is touched — `git diff 19faa6fa..HEAD -- src/` contains exactly the NEW `skeleton-safeguard.ts` and the +10-line trace.ts wiring, nothing else.
- **Push scope (contents API):** the sandbox holds no git-push credential (the recorded push-path note in the mission register) and the contents API caps a single push at ~25KB — trace.ts (47.6KB base) cannot ride a push at all. The remote branch therefore carries, via the contents API: the NEW pure module `src/lib/ibismuh/whiteboard/skeleton-safeguard.ts` (the whole Stage 3.5 implementation), the byte-frozen integration patch `docs/baselines/m1c-trace-safeguard.patch` (7,316 B: wires the module into trace.ts + grows the battery by the four M1-C pins; `git apply --check` clean against base `19faa6fa`; predicted result blobs trace.ts `ee5bd5d8→0826e6c6`, battery `0d5a7fb4→28c0295e` — exactly the bytes the 35/35 battery ran against), this report, the core instrument (`m1c-zs.mts` + the skimage bridge), the arbitration/remediation/x-repro receipts, and the fix-evidence SVG geometry-of-record. The truncated trace.ts the first push attempt left on the branch was deleted (recorded); the remaining harness scripts, the register row, and the large raw receipts ship in the operator artifact package beside the PNG evidence. Applying the patch is the operator's one-command act — the exact recorded R5 precedent (workflow-scope / transport walls are patched, not worked around).
- **Arbitration before comparison:** every condition set used in a comparison was first proven against a third-party implementation on the exhaustive 256-config decision table (cv2 5.1.0; scikit-image 0.24.0 probed and **disqualified as non-canonical**, §1.2).
- **Exact inputs:** the battery's fixture SVGs verbatim; benchmark rasterization (density 72) and production preprocessing reused, not re-implemented; mask reproduction verified against the recorded receipts (3754 px @ 129).
- **Forensic depth:** per-sub-iteration snapshots (not per-pass re-runs), per-deletion condition records, quadrant-death analysis, remnant run-structure dumps, 256-config decision tables.
- **Determinism:** every arm double-run byte-compared; all deterministic.
- **Pre-registration:** unit-mask expectations were hand-derived and recorded in the battery file before the first run; the two corrected derivations are flagged in the receipt (§1.3).
- **Negative controls:** the "healthy" fixture set (T, circle, ellipse, diagram, multi-object, handwriting, multi-fragment, scan-proxy) is measured under every arm so a candidate cannot win on the X while regressing elsewhere; the mission's own acceptability bars (hundreds of false junctions = unacceptable; thin-but-disconnected = unacceptable) are applied explicitly (B≥3 is disqualified by the first, the eaten skeletons by the second).

---

## 4. Before/after visual comparisons (item 4)

`RENDER_VERIFIED` — rendered artifacts (PNGs stay out of git per the benchmarks evidence law; they ship in the operator artifact package with this report):

- `x-junction-before-overlay.png` / `x-junction-after-overlay.png` — the battery's X: before, a red central stub of ~20 px inside the gray source arms; after, red centerlines spanning all four arms through the crossing.
- `thin-diagonal-before.svg` records the honest "before": **production throws TraceError (0 strokes)** on the 2-px diagonal class; `thin-diagonal-after-overlay.png` shows both diagonals traced full-length.
- The per-sub-iteration evolution frames (188 PNGs) show the double-staircase erosion pass by pass for both condition sets.
- The broad benchmark's per-fixture × per-arm skeleton renders (60 PNGs) are in the same package.

Committed text geometry-of-record: `docs/whiteboard/benchmarks/m1c-skeleton-audit-2026-12-14/fix-evidence/*.svg` (before/after SVGs; the before files are the production trace at `19faa6fa`, byte-derived via `git show`).

---

## 5. Quantitative benchmark table (item 5)

`TEST_VERIFIED` — ten categories × five arms (`broad-benchmark-receipt.json`; support = fraction of mask ink within Chebyshev 2 of the skeleton; gtCov = fraction of the known vector centerline within Chebyshev 2 of the skeleton; jcl = junction clusters). Highlights:

| fixture (category) | prod A | canonical B | sequential C | B≥3 D | Guo-Hall G |
|---|---|---|---|---|---|
| thin diagonals (1): skel px / gtCov | 11 / **0.053** | 14 / 0.061 | 240 / 1.0 | 470 / 1.0 (466 jx) | **241 / 1.0** |
| thick diagonal (2): skel / gtCov | 104 / 0.968 | 104 / 0.968 | 122 / 0.981 | 104 / 0.968 | 106 / 0.968 |
| X (3): skel / jcl / gtCov | 54 / 1 / 0.142 | 15 / 1 / 0.096 | 242 / **5** / 0.943 | 347 / 3 / 0.929 | **182 / 1 / 0.926** |
| T (3): support / gtDev mean | 0.626 / 1.46 | 0.987 / 0.58 | 0.992 / 0.56 | 0.987 / 0.57 | **0.993 / 0.59** |
| circle (4): traced strokes | **133** | 133 | 1 | 133 | **1** |
| ellipse (4): traced strokes | 215 | 216 | 1 | 216 | **1** |
| engineering diagram (5): jx / strokes | 378 / 375 | 371 / 365 | **8** / 14 | 375 / 369 | 16 / 24 |
| handwriting (7): strokes / jcl | 607 / 117 | 596 / 116 | 186 / 46 | 613 / 120 | **182 / 46** |
| math notation (8): strokes / jcl | 356 / 47 | 366 / 47 | 120 / 21 | 405 / 51 | **132 / 23** |
| multi-object (9): strokes / support | 594 / 0.908 | 575 / 0.997 | 49 / 1.0 | 587 / 1.0 | **65 / 1.0** |
| scan proxy (10): strokes / jcl | 136 / 14 | 130 / 15 | 31 / 5 | 132 / 16 | **27 / 5** |

Reading of the table against the mission's bars:

- **The arm-loss class is the NORM for diagonal linework**, not an X edge case: 2-px diagonals measure 5–6% centerline coverage under both ZS condition sets (this is the class the house-roof rescue fought from downstream).
- **D (B≥3) is disqualified by the mission's own bar** — 335–466 false junction pixels; a retained-pixels result with hundreds of false junctions is not acceptable.
- **C (sequential) is fidelity-strong but topologically noisy on the X** (5 junction clusters, 8 endpoints vs the true 1/4), 2–4× slower, and its conditions are a same-day prototype rather than a published algorithm.
- **G (Guo-Hall) matches or beats every arm on the defect class and the fragmentation class** (junction clusters near truth on the X: 1; circles/ellipses: one closed stroke; 3–9× fewer traced strokes on text/diagram/composition), while matching ZS on healthy fidelity (T/diagram deviation ≈ equal), running at ≤ production's cost (it needs fewer passes), deterministically, with a published, cross-validated condition set.
- The **canonical correction alone (B) does not fix the class** and moves every fixture's bytes; its genuine improvement is on non-diagonal fidelity (the T), which is a separate, optional correction (§7/§8).

---

## 6. Test results (item 6)

`TEST_VERIFIED` at the fix branch head (Node v24.23.0, sharp 0.35.6):

| suite | result |
|---|---|
| `test:whiteboard-trace` (the battery, now **35 pins** = 31 original + 4 new M1-C pins) | **35 passed, 0 failed** |
| `test:compiled-stroke-ir` | 22/22 |
| `test:drawable-ir` | 21/21 |
| `test:whiteboard-quality-profile` | 53/53 |
| `test:whiteboard-quality-assessment` | 17/17 |
| `test:whiteboard-reconstruction-fixtures` | 14/14 |
| `test:whiteboard-reconstruction-pipeline` | pass |
| `test:ci-registration` | PASSED (no unexplained steps) |
| `tsc --noEmit` | no whiteboard/trace errors (the sandbox's pre-existing unrelated Prisma/asset errors unchanged) |
| determinism double-render checks | byte-identical on every battery subject and both new fixtures |

The four new battery pins (the M1-C block): the X arms survive (fragment span ≥ 85 px per axis — the collapse spanned ~22; `safeguardRethinned` recorded), thin diagonals survive (span ≥ 100 — the class production traced to zero strokes), the safeguard is a no-op on healthy fixtures (structural byte-identity), and the thresholds are the exported calibration law.

---

## 7. Production integration diff (item 7)

**The smallest change that fixes the defect class with measured zero movement elsewhere** (`fix/m1c-skeleton-safeguard-2026-12-14`; **not merged** — the operator reviews and merges):

- `src/lib/ibismuh/whiteboard/skeleton-safeguard.ts` (NEW, 8,310 B, pure — zero imports): `TRACE_SAFEGUARD_THRESHOLDS` (support floor 0.5, fill ceiling 0.5), `guoHallThinning()` (the published Guo–Hall conditions, 256/256-arbitrated against OpenCV), `safeguardSkeleton()` (per-8-connected-component fill-ratio + skeleton-support check; failing components re-thinned and spliced), with the full mechanism/forensics/calibration block comment.
- `src/lib/ibismuh/whiteboard/trace.ts`: the wiring is +10 lines (the module import, the `TRACE_SAFEGUARD_THRESHOLDS` re-export so the battery's import path is unchanged, the guarded call between `skeletonize()` and `followCenterlines()`, the receipt's `safeguardRethinned` field) — trace.ts `ee5bd5d8 → 0826e6c6` via the frozen patch.
- `scripts/test-whiteboard-trace.mts`: the four M1-C regression pins + the thin-diagonal fixture — battery `0d5a7fb4 → 28c0295e` via the same patch (31 original pins byte-unchanged).
- **Blast radius, measured** (`remediation-receipt.json`): only the defect-class fixtures move (x-junction, thin-diagonal). T, circle, engineering-diagram, multi-object are byte-identical to production (`rethinned = 0` ⇒ the skeleton is the unchanged Zhang–Suen result). No frozen W1 byte moves; every pre-existing pin passes unmodified — **no test was weakened and no benchmark fixture was altered**.
- The Stroke IR, choreography planner, timing kernel, render kernel, preview/export parity, and the P1 refinement default-OFF law are untouched.
- Deliberately **NOT bundled**: the canonical condition correction at :415 (it moves bytes on T/diagram/handwriting and does not fix the defect class; it is offered to the operator as a separate one-line correctness decision with the measured trade in §5).
- Why Guo-Hall as the in-safeguard algorithm: published (CACM 1989), same algorithm class (parallel, two sub-iterations, deterministic, no dependencies), validated 256/256 against OpenCV, and it is the only candidate that passes both of the mission's bars on the X (arms kept, one junction cluster) while matching ZS on healthy fidelity.

---

## 8. Remaining limitations (item 8)

1. **The safeguard is a per-component rescue, not a proof.** A hypothetical linework component with a partially-collapsed skeleton whose support lands above 0.5 would pass. The measured margin is wide (collapsed 0.013–0.082 vs healthy ≥ 0.626) but the floor is calibrated on the fixtures of record; a re-calibration ride-along belongs with any future fixture-family change.
2. **Guo-Hall's diagonal skeletons are slightly less smooth than an ideal centerline** (its X arms are 1-px staircases; gtDev mean 0.82 vs sequential's 0.91 — comparable, but not perfectly smooth). The P1 smoothing stage rides downstream and can budget-correct residual zigzag.
3. **The condition bug at :415 remains in production** pending the operator's separate decision; the battery pins the shipped behaviour's letter (the direct `skeletonize()` pins) — no test asserts the buggy condition as correct.
4. **A real-upload fixture class is still UNVERIFIED** — the repo's `uploads/` is empty; the scan-proxy fixture is a labelled proxy.
5. **The acceptance benchmark's committed x-junction geometry-of-record predates the safeguard** (it is the historical record of the defect and is deliberately not rewritten); the fix branch's own evidence directory carries the after state.
6. `HUMAN_REVIEWED` is **not claimed** anywhere: the rendered package is ready for the operator's visual verdict, which no experiment can supply.
7. The evidence bundle was produced with sharp 0.35.6 (the recorded 0.35.5 rasterization byte-reproduced on the X mask and unit battery); CI runs the lockfile pair.

---

## 9. Rollback procedure (item 9)

1. **Revert the branch's fix:** the branch carries the fix as the NEW module + the frozen patch; rolling the code back = `git apply -R docs/baselines/m1c-trace-safeguard.patch` (restores trace.ts `0826e6c6 → ee5bd5d8` and the battery `28c0295e → 0d5a7fb4` byte-exactly) and removing `skeleton-safeguard.ts`. There are no migration steps, no data, no CI file changes.
2. **Emergency kill-switch without a revert** (if a bad component rescue is observed in the wild): raise `TRACE_SAFEGUARD_THRESHOLDS.supportFloor` to `1.1` — every component then passes the floor, the safeguard becomes a structural no-op (re-thinned = 0 everywhere), and all outputs return to pre-fix bytes while the receipt keeps reporting. (One constant, one reviewable line.)
3. **Verification after rollback:** `npm run test:whiteboard-trace` — expect the four M1-C pins to FAIL (they are the defect's regression gate; their failure after a rollback is the expected, honest signal) and all 31 original pins to pass; `test:ci-registration` unchanged.

---

## 10. Updated roadmap entry (item 10)

The M1-C register row (drafted in this package, §10 text below) lands in `docs/quality/engineering-roadmap.md` §2 with the operator's merge decision; the PR description carries it verbatim in the meantime.

> **Mission M1-C — canonical skeletonization audit + topology-preserving remediation (2026-12-14, branch `fix/m1c-skeleton-safeguard-2026-12-14`, IN REVIEW).** Root cause established at the canonical level: a fresh canonical Zhang–Suen, arbitrated 256/256 byte-identical against OpenCV `THINNING_ZHANGSUEN` (and byte-identical on the X mask), collapses the X harder than the shipped code (15 px vs 54 px) — the mechanism is the 2-px double-staircase phase whose pixels satisfy EVERY Zhang–Suen deletion condition (B=2, A=1, all four products 0), erasing the arms pass by pass (convergent; the guard never fires). The production bug at `trace.ts:415` (P2·P4·P8 where the paper has P4·P6·P8) is REAL and measured (14/256 configs; T support 0.626 vs 0.987 canonical) but does not fix the class; scikit-image's `skeletonize`/`thin` are disqualified as non-canonical. The branch's Stage 3.5 safeguard re-thins collapsed stroke-like components (support < 0.5, fill ≤ 0.5) with published Guo-Hall (1989) conditions (256/256-arbitrated vs `THINNING_GUOHALL`); measured blast radius: ONLY the defect-class fixtures move — all 31 original battery pins pass unmodified. Evidence: `SOURCE_VERIFIED` + `TEST_VERIFIED` + `RENDER_VERIFIED`; `HUMAN_REVIEWED` deliberately outstanding; exit gate honestly unmet pending the operator's visual review and merge. No production-readiness claim.

---

## Final decision

**ACCEPT ALTERNATIVE TOPOLOGY-PRESERVING METHOD** — specifically, the measured Guo-Hall-based skeletonization safeguard as implemented on `fix/m1c-skeleton-safeguard-2026-12-14`.

The evidence and the risks, compactly:

- **Why not ACCEPT CANONICAL CORRECTION:** the condition bug at `trace.ts:415` is real and worth fixing on its own merits, but two independent canonical implementations (this audit's reference and OpenCV's ZHANGSUEN, byte-identical to each other on all 256 configurations and on the X mask) prove the canonical algorithm **eats the arms harder than the shipped code** (15 px vs 54 px). Correctness of the letter does not fix the class; shipping it alone would be a regression on the headline defect.
- **Why not RETAIN CURRENT:** the defect class is not an edge case — every thin/thick antialiased diagonal in the benchmark loses 90–95% of its centerline (the 2-px class traces to zero strokes and throws); the failure is invisible to the battery's stroke-count pins by construction, and the fix for that blindness (geometry pins + safeguard) is now written.
- **Why not the sequential prototype or B≥3:** the prototype wins fidelity on some fixtures but carries spurs on the X (5 junction clusters), costs 2–4× runtime, and its conditions are a same-day self-authored prototype; B≥3 violates the mission's own false-junction bar (335+ junction pixels on the X). Guo-Hall matches or beats both where it matters, is published, costs ≤ production runtime, and is validated at the same forensic standard as the canonical reading.
- **Why the safeguard shape:** it confines the new algorithm to components the thinning measurably failed (support < 0.5, stroke-like), so every healthy fixture stays byte-identical — the frozen W1 set, all goldens and all 31 original pins pass **unmodified**. The operator gets the defect class fixed with a one-constant rollback switch, before any decision about the larger re-baseline that a full thinning swap (or the canonical correction) would imply.
- **Risks, honestly:** the calibration margin rests on the fixture families of record (documented thresholds; re-calibrate with any new family); Guo-Hall's diagonal centerlines are marginally less smooth than ideal (measured; P1 smoothing rides downstream); the acceptance benchmark's committed x-junction record predates the fix (deliberately preserved as the defect's historical evidence); and the human visual verdict — the only `HUMAN_REVIEWED` claim this programme accepts — is still the operator's to make.

**Status of this package:** `SOURCE_VERIFIED` + `TEST_VERIFIED` + `RENDER_VERIFIED` throughout; `PRODUCTION_APPROVED` is NOT claimed — production approval and merge belong to the operator, exactly as the mission's governance requires.
