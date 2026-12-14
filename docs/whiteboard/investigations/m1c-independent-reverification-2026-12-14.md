# M1-C — Independent re-verification of the canonical skeletonization audit (2026-12-14)

**Scope:** a fresh-session, independent re-verification of every decisive claim in
[`m1c-canonical-skeletonization-audit-2026-12-14.md`](m1c-canonical-skeletonization-audit-2026-12-14.md),
per the audit contract's own rule: prior conclusions are never inherited without
independent reproduction. Nothing here reuses the prior session's numbers as
input — every value was recomputed from new harness code, the real production
`trace.ts` import, and the committed reference engine (`scripts/m1c-zs.mts`,
blob `9680d98b`), which was first bound 256/256 to the fresh implementations.

**Result: all decisive claims reproduce. Two report-table corrections and three
new results are recorded below. The audit's verdict stands.**

---

## 1. Verification matrix (independent reproduction, this session)

Method: fresh canonical + production-conditions implementations written from the
paper (not copies of any committed engine), cross-bound to `zsReference` on the
exhaustive 256-config table; the real `skeletonize()` imported from production;
the X mask regenerated from the battery's verbatim `svgX` (sharp density 72 →
Otsu 129 → isolated-pixel cleanup).

| # | decisive claim | independent measurement | verdict |
|---|---|---|---|
| 1 | production sub-1 second product is `P2·P4·P8`, canonical requires `P4·P6·P8` (the `trace.ts:415` bug) | own static read of blob `ee5bd5d8` + own implementations: **6/256** center-survival-bit diffs (cfgs 124,126,199,207,231,252) and **14/256** full-grid converged-fate diffs (cfgs 124,125,126,127,199,207,215,223,231,239,247,252,253,254) | **CONFIRMED** |
| 2 | the condition sets differ from cv2 `THINNING_ZHANGSUEN` exactly as arbitrated | my full-grid diff list == the committed cv2 `myProductionDiffs` list, **exact match** (transitively re-confirms cv2 == canonical on the full-grid metric) | **CONFIRMED** |
| 3 | canonical ZS collapses the X harder than production (15 px vs 54 px) | reproduced exactly: prod **54** px (7 junction px, thickness 2, quadrants [0,0,0,0]), canonical **15** px (2 junction px, thickness 1) | **CONFIRMED** |
| 4 | the reference-with-production-conditions is byte-equal to the real `skeletonize()` | byte-equal on the X mask, on all 65,535 exhaustive 4×4 patterns, and on 50,000 random 5×5 masks | **CONFIRMED** |
| 5 | the staircase's killing deletions satisfy EVERY Zhang–Suen condition set (B=2, A=1, all four products 0) | the **last 8 deletions** (quadrant deaths) all have B=2, A=1, `p246=p468=p248=p268=0` | **CONFIRMED** |
| 6 | deletion classification: 19 production-only-legal (production run), 60 canonical-only-legal (canonical run) | reproduced exactly: **19** and **60** | **CONFIRMED** |
| 7 | the X rescue: safeguard re-thins 1 component, skeleton 54 → 182 px, 1 junction cluster, 4 endpoints; healthy fixtures byte-identical | unit-level: X `rethinned=1`, 54→182 px, byte-equal to the pure Guo-Hall skeleton; T fixture `rethinned=0`, **byte-identical** skeleton | **CONFIRMED** |
| 8 | the two committed Guo-Hall implementations are the same algorithm | byte-identical on the X mask (182 px both) | **CONFIRMED** |
| 9 | the battery passes at the patched tree | **35 passed, 0 failed** (`npm run test:whiteboard-trace`, Node v24.23.0, sharp 0.35.6, this session's own run) | **CONFIRMED** |
| 10 | PR #106's red CI is structural, not a regression | `trace.ts` is **absent** at the branch head (deleted in `53c689c3` after the truncated-push removal); Typecheck/Build/Money-path fail for exactly that reason | **CONFIRMED** |

Binding checks: fresh-canonical vs committed `zsReference(canonical)` = **256/256**;
fresh-production vs committed `zsReference(production)` = **256/256**; fresh engines
vs the committed `decision-table.json` tables = **256/256 both**; the committed
tables' inter-set diffs = 6 (center bit), the committed cv2 list = 14 (full grid).

## 2. Corrections to the audit report (recorded, not rewritten)

1. **§2.1 arm-G quadrant cell** — the report's G row reads `[30,29,32,30]`; no
   committed receipt contains that value for Guo-Hall (the x-repro receipt has no
   G arm; the remediation receipt's `guoHall` arm records no quadrant field), and
   the value is exactly arm E1's (scikit-image `skeletonize`) row. The corrected,
   measured value from the committed implementations (byte-equal to cv2
   `THINNING_GUOHALL` on the X per the arbitration receipt) is **`[30,31,31,30]`**.
   Non-load-bearing: G's 182 px / 1 junction pixel / 4 endpoints / extent 0.845
   all verify as printed.
2. **"14/256" needs its metric stated** — 14 is the **full-grid converged-fate**
   diff count (the cv2 arbitration's comparison unit); the center-survival-bit
   count is 6 (the committed decision-table's inter-set count). Both are correct;
   future citations should name the metric. (§2.3's wording "decision-table
   configs" without the metric invited this session's initial 6-vs-14 mismatch.)

Also noted for precision: `extentRatio` 0.200/0.118/0.845 are inclusive-bbox
conventions ((x1−x0+1)/(mask extent+1)); exclusive conventions give
0.193/0.110/0.844. Same measurements, different convention.

## 3. New results added by this re-verification

1. **Zero true connectivity splits.** Across the exhaustive 4×4 input space
   (65,535 patterns, padded to 6×6), NEITHER the production nor the canonical
   condition set ever increases an 8-connected component count. The 637
   (canonical) / 633 (production) component-count changes are all **vanishings**
   of tiny blobs (the ≤2×2-block class — e.g. cfg 51 is exactly a 2×2 block,
   which both sets erase legally in sub-iteration 1). This is a shared, benign
   Zhang–Suen property (such blobs are specks), and it strengthens the
   topology-safety statements for both condition sets.
2. **The production early-break termination is fixpoint-equivalent on every
   tested input.** Production skips sub-iteration 2 whenever sub-iteration 1
   deletes nothing; the reference/cv2 schedule always runs both. Fixpoints were
   byte-compared on all 65,535 exhaustive 4×4 patterns and 50,000 random 5×5
   masks: **0 differences** (empirical support for §1.1's "cosmetic" claim — not
   a proof, but now measured at scale).
3. **PR #106 integration path pinned.** Because the branch head lacks
   `trace.ts`, `git apply docs/baselines/m1c-trace-safeguard.patch` fails on a
   branch checkout. The operator's one-session path: from a checkout of the
   branch (or of base `19faa6fa`), first restore `trace.ts` from base
   (`git checkout 19faa6fa -- src/lib/ibismuh/whiteboard/trace.ts`, commit),
   then apply the frozen patch (predicted blobs `ee5bd5d8 → 0826e6c6` for
   trace.ts, `0d5a7fb4 → 28c0295e` for the battery — both re-verified as the
   exact bytes the 35/35 battery ran against), then run the battery.

## 4. Verdict (unchanged, now independently confirmed)

**ACCEPT ALTERNATIVE TOPOLOGY-PRESERVING METHOD** — the Guo-Hall-based Stage 3.5
safeguard as packaged on `fix/m1c-skeleton-safeguard-2026-12-14` (PR #106),
with the canonical condition correction at `trace.ts:415` offered to the
operator as a separate one-line correctness decision (it does not fix the
defect class and moves bytes on healthy fixtures; measured trade in the audit
report §5). `PRODUCTION_APPROVED` and `HUMAN_REVIEWED` remain deliberately
unclaimed — merge and the visual verdict belong to the operator.

Evidence classes: `SOURCE_VERIFIED` (blobs/line numbers re-read live),
`TEST_VERIFIED` (every number recomputed by fresh harness code; receipts
`independent-verify-receipt*.json` in the session record), `RENDER_VERIFIED`
carried over from the audit's committed package.
