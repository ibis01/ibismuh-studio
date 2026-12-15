# Engineering Roadmap — order of work, standing laws, and forbidden moves

- **Audited commit:** `5659982` · **Date:** 2026-12-12 · **Re-verified at:** `de44cc3e` (2026-12-13 — ledger: `reconciliation-2026-12-13.md`)
- **Re-verified at:** `7788394b` (2026-12-14 — ledger: `reconciliation-2026-12-14.md`; PRs #94/#96/#98/#99/#100 landed since the previous anchor)

## 1. Standing laws (unchanged by this program)

1. **No new engines.** The eight-lane registry is closed; new production types are overlays, disciplines, or delivery profiles on existing lanes.
2. **The timing kernel is frozen.** `timing.ts` and `beatSceneEvents` (`beat-plan.ts:984`) remain the single scheduling truth; choreography prepares geometry, narration stays authoritative.
3. **Share execution infrastructure; do not share creative semantics** unless lanes genuinely have compatible production requirements (registry v2 decision).
4. **A criterion without an enforcing battery is a documentation bug, not a gate** (ADR 0006); provider-gated criteria stay honestly `not-verified`.
5. **Evidence lives on the remote, not in a working tree** — every gate closes with commit-addressable evidence (the P2B reconciliation law).
6. **Feature discipline:** docs-first for quality work; production code changes only with a passing battery and a receipt.

## 2. Milestone ladder

M0 — this audit (closed with the `docs/quality/` specification, no production code touched).

### M1 — Evidence closure (P0 items R-1, R-2, R-6) — CLOSED 2026-12-13 (PR #96 merged; exit gate MET)

Landed, commit-addressable, on branch `chore/m1-evidence-closure` (base `de44cc3e` = main):

- **1/5 `c85b5671`** — `package.json`: the three P2B batteries + the drift assertion join the `npm run check` chain tail; `test:ci-registration` + `bench:p2b-render` registered.
- **2/5 `5f3e0259`** — `scripts/check-ci-registration.mts`: the drift assertion — the unshieldable must-run list (the three batteries + `bench:p2b-render` + itself), the chain law (both surfaces carry the batteries), the 48-entry runtime-verified exclusion table (8 bench harnesses / 35 check-chain suites awaiting a deliberate CI-widening decision / 5 individually-noted drills), no-dead-steps. 125 registered / 77 in CI / 0 unexplained at this tree.
- **3/5 BLOCKED — byte-frozen patch** (`docs/baselines/m1-ci-registration-3of5.patch`, commit `c8c82ac7`): the ci.yml battery/benchmark/drift steps were REFUSED by the GitHub integration (403 "Resource not accessible by integration" — workflow-file writes need the `workflows` permission, the same refusal PR #92 recorded). The patch applies onto ci.yml blob `bcbd7445` and yields blob `370e0bc0` (proven by git apply + hash-object). The exit gate stays unmet until an operator applies it with a workflow-scoped credential and CI runs the batteries green.
- **4/5 `d5fa5655`** — D-1/D-2/D-3/D-5 reconciled byte-exact (ARCHITECTURE.md Node 24 ×3 → blob `2c6381a5`; both `docs/whiteboard/p2b-*.md` reconciliation notes + reworded claims; the production-readiness current-status pointer). D-4 and X-2 remain open (not in this pass's scope).
- **5/5a `b1599346`** — `scripts/wb-p2b-render-benchmark.mts` gains the additive provenance block (blob `80f72a30`): renderedAtCommit + tree-clean state, fixture raw+sanitized sha256, plan fingerprint, per-arm MP4 sha256 + full ffprobe JSON + three extracted frame hashes, toolchain versions, exact reproduction commands.
- **5/5b `00f34f44`** — the tracked receipt `docs/baselines/wb-p2b-render-benchmark-b159934.json`: rendered at `b1599346` on a CLEAN tree (194/194 frames, every equality invariant IDENTICAL, plan fingerprint `5a2e62e6…` byte-stable across runs), full provenance embedded. Independently re-verified after landing: recomputed arm-A/arm-B MP4 sha256 (`9bf4d13f…` / `1bb2860a…`), all six frame hashes, and the full ffprobe JSON all match; a fresh `bench:p2b-render` run reproduced the receipt byte-for-byte, including both MP4 files.
- **6/6 (this commit) — the CI half lands.** The byte-frozen 3/5 patch is applied by the operator with a workflow-scoped PAT, overcoming the integration 403 that blocked 3/5. ci.yml blob `bcbd7445` → `370e0bc0`, exactly the patch's byte-frozen prediction (verified by `git hash-object` after apply). The check job now runs the three P2B batteries, the rendered A/B benchmark (no `if` guard, strict 10-minute step budget, evidence uploaded as the `p2b-render-evidence` artifact with `if-no-files-found: error`), and the `test:ci-registration` drift assertion. Local proof at this tree: batteries 22/0, 26/0, 24/0; drift assertion PASSED (125 registered / 77 CI steps / 48 exclusions / 0 unexplained / 0 dead steps); workflow YAML parses with 9 jobs.

**Exit gate: MET.** PR #96 merged 2026-12-13T12:16:09Z (merge commit `20b8b06f`) carrying the title-recorded verdict "CI GREEN at b972e8be, exit gate MET" (verified against the GitHub PR API on 2026-12-14). The corrections in this heading and this paragraph are the only edits to the historical record above, which is preserved verbatim.

### M2 — Whiteboard human gate + A/B verdict (P0/P1 items R-3, R-4)
- Complete `docs/whiteboard/p5-human-visual-review-checklist.md` on the 44.7 s acceptance sample → first `HUMAN REVIEWED` status.
- Run the A/B visual protocol (`benchmark-test-plan.md` §6) → blind verdict recorded in the scoreboard.
- **Exit gate:** the choreography superiority claim is either supported by blinded scores or retired; the scoreboard row moves accordingly.

### M3 — Production-shaped samples, all lanes (P1 item R-5)
- Render the simple-tier brief per lane (§2 of the test plan), then intermediate as receipts allow; commit tracked receipts + frame captures.
- Fix manifest under-reporting (X-2) in the same phase so the manifest and reality agree.
- **Exit gate:** every lane's T3 slot filled with a commit-qualified receipt.

### M4 — Parity + delivery (P2 items R-7, R-8)
- Port the preview≡export parity battery beyond whiteboard (classic/story first — they share the compositor; then graphics/character/slides; advertisement/podcast ride the graphics substrate).
- Land the shorts/delivery benchmark on one host sample.
- **Exit gate:** parity `NOT VERIFIED` retires lane by lane; delivery claims become receipt-backed.

### M5 — Provider-backed measurement (P2 item R-9 — **operator decision required**)
- Configure provider keys (the §13.8 cost decision), measure the four `not-verified` criteria with live runs, record receipts labeled provider-run.
- **Exit gate:** each criterion becomes measured, or the deferral is recorded with the decision that caused it.

### The whiteboard production-quality track (added 2026-12-14 — reconciled with PR #100 and the operator's directive)

Three milestone vocabularies now coexist; cite them by full name, never by
number alone:

1. **The governance ladder (this section, M0–M5)** — the evidence and
   acceptance programme for all lanes. Its M1 (evidence closure) is CLOSED
   via PR #96. Its M2 human gate (the blind vote + the M0 audit's Appendix B
   checklist) is the standing acceptance instrument for any whiteboard
   re-render.
2. **The audit's defect queue (R1–R7)** — evidence-backed, from
   [`../whiteboard/m0-production-quality-audit-2026-12-14.md`](../whiteboard/m0-production-quality-audit-2026-12-14.md)
   §10, with two uncompensable critical-gate failures (§7.7: M4 hand
   scale/occlusion, M8 camera title crop).
3. **The operator's mission ladder (directive of 2026-12-14, M0–M7)** — the
   operative ORDER of engineering work for the whiteboard lane: M0 research
   and baseline (docs-only, no production-code changes) → M1 drawing
   authenticity → M2 hand and pen choreography → M3 composition and camera →
   M4 typography and illustration → M5 production workflow → M6 audio and
   export → M7 professional acceptance.

Mapping — one source of truth for "what is next": the mission ladder orders
the work, the audit's R-items name the defects, the governance ladder
enforces the evidence. R1 (hand visual-mass law + occlusion QC lens) lands
in mission M2; R2 (title-crop guard) in mission M3. Mission M0 is
docs-only by law; every later milestone exits with rendered evidence (MP4 +
QC receipts + human/blind review), per §6's forbidden moves, which still
govern: no engine rewrite, no second renderer, no `timing.ts` behavior
edits.

### Mission M1 — drawing authenticity (opened 2026-12-14, IN FLIGHT)

The operator approved the M0 research package (PR #102) with the directive
"approved implement" (2026-12-14, recorded as a PR comment with its
evidence) — mission M0's acceptance instrument ("operator review of this
PR") is thereby SATISFIED; the mission closes when #102 merges under the
branch discipline (this program never merges). Mission M1 opened the same
day on branch `feat/m1-p1-stroke-refinement-2026-12-14` (stacked on the
research branch, base `cf188993`), carrying the single target **P1
(matrix T06 — post-skeleton stroke refinement)**; the parallel-safe
process items R5/R6 remain open in this branch — R5's manifest home and
receipt shape are landed by 3/4 below, its pixel-diff CI job repeats the
workflow-permission precedent (the 403 record of PR #96's item 3/5), and
R6's `e2/` disposition rides this mission's next slice.

- **1/4 `2cf4506` + newline-exactness `8b43303`** — `trace.ts`: the P1
  refinement stage behind `opts.refine` (DEFAULT OFF — additive-absent):
  (a) the collinear / short-orphan merge through shared junction clusters
  (3px Chebyshev union-find, ≤ 0.35 rad collinear / ≤ 0.79 rad orphan
  turns, firstSelfCross-guarded, skeleton untouched — the
  junction-topology law, verified as a fixpoint); (b) budgeted quadratic
  smoothing through the retained samples (the pipeline's own
  max(epsilon·s, 0.5) budget, fixed-precision LS, flattened self-cross
  guard, "otherwise keep the polyline"). Emission stays single-subpath
  fixed-precision; Q rides the existing kernel grammar
  (render-kernel/svg.ts parses and flattens Q; the W3 validator and the
  stroke IR read through it). The receipt gains refined / mergedSegments /
  smoothedStrokes / curveCommands. No `timing.ts`/`beat-plan.ts` diff; no
  new dependency; no production caller turns it on (the wall's output is
  byte-identical today). `8b43303` restores the final newline the API push
  of `2cf4506` dropped — the remote bytes are the battery-verified bytes
  (blob `ee5bd5d8`, sha256-checked against the tested tree).
- **2/4 `c46089a`** — the trace battery 25 → 31 pins: OFF byte-identity,
  the T's crossbar merge (3 → 2 strokes, junctions invariant), the X never
  one stroke, the merge fixpoint, Q budgets + validator, the wall
  default-OFF.
- **3/4 `d1ac8d8`** — the rendered before/after fixture + tracked receipt
  under `docs/whiteboard/benchmarks/p1-refinement-fixture-2026-12-14/`
  (the R5/A7 manifest home): 16 → 13 strokes, 27 → 18 commands, the
  S-curve polyline becomes one multi-Q flow; rendered locally through
  sharp at the recorded Node/sharp pair; every artifact sha256-recorded.
- **4/4 (this commit)** — the register row.

**Evidence at this tree (Node v24.23.0 — the audit's own version):**
`test:whiteboard-trace` 31/31; `test:compiled-stroke-ir` 22/22;
`test:drawable-ir` 21/21; `test:whiteboard-quality-profile` 53/53;
`test:whiteboard-quality-assessment` 17/17; reconstruction fixtures 14/14
and pipeline 10/10; `tsc --noEmit` clean on the touched seam (three
pre-existing asset-module errors elsewhere, untouched files). **BLOCKED,
environment not code:** `test:whiteboard-profiles` (better-sqlite3 native
binding unbuilt in the sandbox; no import path to the touched seam — CI
runs it). **Mission M1's exit gate stays unmet** until the governance M2
human gate (Appendix B) runs on re-rendered fixtures, and the default
stays OFF until a quality-profile decision opts in with rendered evidence.

**Observed pre-existing limitation (recorded, not fixed here):** a bilevel
(pixel-aligned pure black/white) raster degenerates Otsu to threshold 0
and is classified blank — discovered while building the T fixture; the
threshold-law decision rides a later milestone.

**Slice 2 — the parallel-safe pair, R6 + R5 (landed on the mission branch
2026-12-14, cited by remote hash per the register's law):**

- **R6, the `e2/` disposition (audit §1.4 option (b)), landed in two
  commits.** Part 1/2 `b98d8417` — the designation record
  `src/lib/ibismuh/whiteboard/e2/README.md` (blob `024f0f0b`): `e2/` is
  explicitly designated THE research harness — not a production renderer,
  not abandoned — with the sanctioned importer allowlist (the three named
  harness scripts), the four failure laws, and the mission provenance.
  Part 2/2 `1c5c7f62` — `scripts/test-whiteboard-e2-boundary.mts` (blob
  `72a88aa9`) pins four laws: (1) the production wall — zero
  `whiteboard/e2` references across all 699 src/ code files (harness
  excluded; static import, dynamic import, require, re-export, and comment
  all count); (2) the importer allowlist is EXACTLY the three named
  scripts plus the battery's own sanctioned self-reference (equality, not
  subset); (3) the harness is alive — the three scripts exist and still
  exercise `e2/`; (4) the designation record exists and names this
  battery. Registration rides the same commit: `test:whiteboard-e2-boundary`
  joins package.json (script + local check chain, right after
  `test:whiteboard-trace`; blob `416a9e9d` after the byte-exactness fixes
  below) and the ci-registration exclusion table as `check-chain-local`
  (`scripts/check-ci-registration.mts`, blob `32097862` — the structural
  claim is runtime-verified: in chain, out of ci.yml).
- **The byte-exactness ledger for this slice (honest, per-push):** the
  part-2/2 API push of package.json carried two mistranscribed dependency
  lines (`@radix-ui/react-dialog` landed `^1.2.2` vs the tested `^1.1.14`;
  `@radix-ui/react-menubar` landed `^2.2.2` vs the tested `^1.2.2`) —
  caught by the per-push blob-sha verification (remote `28fe61b8` vs the
  tested `416a9e9d`); `dec37290` restored the dependency lines but the
  create-contents API dropped the trailing newline (blob `acc22b9b`,
  20983 bytes); `62a5472c` restored the newline through the push path that
  preserves bytes — the remote package.json is now blob `416a9e9d`, the
  exact bytes every battery ran against. The `8b43303` pattern's third
  occurrence: remote bytes must be the battery-verified bytes, checked per
  push, restored when they are not. The battery, the drift assertion, and
  the README all landed byte-exact on their first push.
- **R5, the pixel-diff CI job (A7), attempted and refused — recorded, not
  worked around.** The workflow-file write via the integration returned
  403 "Resource not accessible by integration" (on
  `.github/workflows/whiteboard-fixture-pixel-diff.yml`) — the same
  refusal class PR #92 recorded and PR #96's item 3/5 recorded; this is
  the third recording. The byte-frozen patch landed as `0ebb74c2` (the
  patch file blob `6e0af417`): it applies onto ci.yml blob `30bc0512` and
  yields blob `cd311ccb` — proven by `git apply` + `git hash-object` in a
  scratch repo (apply-check clean; the applied result hashes to exactly
  the predicted blob). The job the patch adds: checkout → `npm ci` (sharp
  lockfile-pinned) → re-run `scripts/wb-p1-refinement-fixture.mts` (trace
  + sharp, zero AI spend) → `git diff --exit-code` against the committed
  fixture directory (the diff IS the pixel-diff; the receipt additionally
  pins the two uncommitted PNGs' sha256) → the re-rendered evidence rides
  out as an artifact. **The exit gate stays unmet until an operator
  applies the patch with a workflow-scoped credential and CI runs the job
  green** — the exact 3/5 → 6/6 precedent of PR #96. Local proof at this
  tree: the generator re-run is byte-identical (counters 16/27 legacy,
  13/18 refined, merged=9, smoothed=7, curveCmds=10 — receipt-identical).
- **Evidence at this tree (Node v24.23.0):** the boundary battery 4/4;
  `test:ci-registration` PASSED (129 registered / 80 ci.yml steps / 49
  exclusions: 8 bench-harness + 36 check-chain-local + 5 drill / 0
  unexplained / 0 dead steps); `test:whiteboard-trace` 31/31 unchanged;
  `test:whiteboard-e2` 74/74 (the harness's own battery — its subject is
  now designated, not abandoned). **A push-path note for the record:** the
  sandbox holds no git-push credential, so this slice landed through the
  contents API in five commits (`b98d8417` → `1c5c7f62` → `dec37290` →
  `62a5472c` → `0ebb74c2`); the local working copy carries the same trees
  under its own commit pair, and the remote branch is the evidence surface
  the register cites. **Mission M1's exit gate stays unmet** (the
  governance M2 human gate, Appendix B); R6 and R5 were the two
  parallel-safe items riding this slice, and both are now either landed
  (R6) or patch-frozen with the refusal recorded (R5).

- **The 2026-12-14 acceptance-phase rendered benchmark (the exit gate's
  machine-checkable items, closed with rendered evidence):** the audit's
  own acceptance requirement — M1 is not decidable from source inspection
  or unit tests alone — is now served by
  `scripts/wb-m1-acceptance-benchmark.mts` + the artifacts under
  `docs/whiteboard/benchmarks/m1-acceptance-2026-12-14/` +
  `docs/whiteboard/m1-acceptance-2026-12-14.md` (the full report). Eight
  fixture classes (three battery subjects VERBATIM, five new), traced
  legacy vs refined and MEASURED on sharp-rendered pixels: junctions
  identical across modes on all eight (270/563/4/7/0/537/378/609);
  double-run determinism exact on all eight; every emitted path
  single-subpath in both modes; no fixture regresses — three show clear
  rendered improvements (ΔIoU vs source +0.1515 simple-object,
  +0.0205 engineering-diagram, +0.0130 multi-object). **The headline
  finding (M1-A): the refinement RESCUES strokes legacy silently drops**
  — on two independent fixtures the legacy trace loses the house's
  entire gable roof (each thin-diagonal fragment dying individually at
  the 6-px length floor; 240 dropped-short strokes, zero strokes above
  the roofline) and the P1 merge stage — running BEFORE the floor,
  exactly as designed — chains the fragments through their shared
  junction clusters into one surviving stroke (240 → 237 dropped; the
  full gable emitted; the skeleton untouched, junctions 270 = 270). The
  audit's "no missing strokes" verify item: legacy FAILS on ordinary
  line-art; the P1 stage is the fix, with rendered proof. **M1-B (the
  command budget, measured not gated):** refined ≤ legacy holds on 7/8
  fixtures and is exceeded by exactly +1 command on simple-object — the
  arithmetic cost of emitting the rescued gable; the battery's pin stays
  true on its own subjects and the invariant's domain is now measured.
  **M1-C (pre-existing, recorded for a later milestone):** the battery's
  X fixture traces to near-nothing in BOTH modes (ink-IoU vs source
  0.0504 — the ~140-px arms are gone; the skeleton's spur junctions
  fragment the arms below the floor) and the battery's stroke-count pins
  are structurally blind to it; the acceptance benchmark's ink-IoU
  metric catches it. Not a P1 regression (4 → 3 strokes, ΔIoU ±0.0000);
  deliberately not fixed inside M1's slice. **M1-D:** the pixel-aligned
  bilevel Otsu degeneracy reproduced a second time (integer-aligned
  rects classify blank; the committed fixture offsets +0.5 px). **R5
  status: the block is now a one-command operator act** — the patch is
  verified applicable TODAY (the M1 branch's ci.yml is still blob
  `30bc0512`; apply-check clean; predicted result `cd311ccb`), and the
  job's exact logic re-executed in the sandbox is byte-identical to the
  committed fixture (the two PNGs' sha256 match the receipt; the 403's
  cause is the integration token's missing `workflow` scope — the job
  itself needs no special permissions once landed). Evidence classes:
  `RENDER_VERIFIED` + `TEST_VERIFIED` + `INDEPENDENTLY_REVIEWED` (the
  machine review of the rendered PNGs); **`HUMAN_REVIEWED` remains
  deliberately outstanding** — the review package (regenerate the PNGs,
  verify hashes, judge at playback speed) is ready for the operator, and
  the exit gate's remaining items are exactly that review plus the R5
  green run.

### Mission M2 — hand and pen choreography (opened 2026-12-14, IN FLIGHT)

Branch `feat/m2-hand-mass-law-2026-12-14` (stacked on the M1 branch,
base `b032014a`), single target per the M0 research package's proposal
**P2 = audit R1** (the hand visual-mass law + the occlusion QC lens — the
audit's "single highest-impact verified defect" and an UNCOMPENSABLE
critical-gate failure, §7.7 M4). Slice 1:

- **1/2 — the A1 law, additive-absent** (the law commit `ebdf8202` on the
  branch, pushed through the contents API in one commit with its battery
  and registration): the whole-asset law lands in
  `src/lib/ibismuh/whiteboard/hand-mass-law.ts` (NEW, pure):
  `scale = 0.22 × minDim / (PAINTED_HEIGHT × 0.84)`, floored to 2 decimals
  (the ≤ gate is never crossed by rounding), where PAINTED_HEIGHT is
  MEASURED from the traced art itself — the marker pose's painted path
  bbox, 429 asset units, fist + wrist + forearm (never the fist alone the
  G3 receipt measured) — and 0.84 is the audit-calibrated
  visible/unrotated ratio at real draw points (the audit's own measured
  55–65% band is the calibration of record; the battery reproduces it as
  a consistency pin). Dense boards (≥ 8 total placements) auto-reduce
  ×0.85. **ADDITIVE-ABSENT (the standing law: new behaviors ship behind
  quality-profile decisions until the evidence opts in): this slice lands
  the LAW, NOT THE FLIP — the scaffold default stays 1.8**, every existing
  fixture/golden/pin composes byte-identically, and the flip (the scaffold
  riding `wbScaffoldHandScale`, one reviewable line) is gated on the
  audit's own acceptance path: the occlusion lens calibrated on p1 first,
  the re-rendered WB-G p4/p5 against the ≤22% gate, Appendix B items 1 &
  4 re-run by a human, goldens re-baselined through `--write-golden` only.
  The G2 tension is carried honestly in the module receipt: the law's
  scale puts the fist below the old vector-art readability wall — the
  readability re-measure at the new scale is what the human review exists
  to answer, with the P3 pose-family slice as the designed follow-up
  lever. The occlusion lens is DECLARED in the same module
  (`WB_HAND_INK_OCCLUSION_LENS`: block-class, status "unmeasured", the
  acceptance path verbatim); its promotion into the central QC matrix +
  the qc.ts contract-scoped emission rides the calibration slice as one
  deliberate commit (the M10 discipline: measured or honestly unmeasured,
  never a silent pass).
- **2/2 (this commit) — the battery + the register row.**
  `scripts/test-whiteboard-hand-mass-law.mts` (NEW, registered
  `test:whiteboard-hand-mass-law`, check-chain-local): 33 checks pinning
  BOTH sides — the measured model (500×429, deterministic, box-bounded),
  the law arithmetic (0.65 @1080, 0.21 @360, 1.31 @2160, monotone,
  floor-not-round), the cap recomputed at four board sizes, the
  calibration band reproduction, the dense boundary (7 → base, 8 → 0.55,
  saturated), **ADDITIVE-ABSENT (the scaffold still rides 1.8 sparse AND
  dense, with the flip's ready values computed per fixture)**, the
  profile-recipe precedence seam, and the lens declaration.

**Evidence at this tree (Node v24.23.0):** the battery 33/33;
`tsc --noEmit` clean; `test:ci-registration` PASSED (130 registered / 80
ci.yml steps / 50 exclusions: 8 bench-harness + 37 check-chain-local + 5
drill / 0 unexplained / 0 dead steps); `test:whiteboard-trace` 31/31 (the
W1 frozen set untouched). No production behavior changes: zero
`timing.ts`/`beat-plan.ts` diff, no renderer change, no scaffold change.
**Mission M2's exit gate stays unmet** until the acceptance path above has
run with rendered evidence and the human record — the flip itself is that
path's deliberate act.

**The 2026-12-14 independent review round (commit after the ancestry
repair `db985145`):** the repair itself verified at the SHA level —
`merge-base(#103-head, #104-head)` = `b032014a` (the M1 head exactly),
`rev-list --left-right --count` = `0 ↔ 5`, and the M1→M2 diff touches
exactly the five intended files (no M1 implementation lost; the backup
branch `backup/m2-hand-mass-law-2026-12-14-03df2a77` preserved; PR #104
open, unmerged). The review confirmed CI 6 success / 1 failure / 2 skip on
run 49224130946 and raised three blockers + one recommendation; this
round's commit addresses them WITHOUT moving the law:

- **The 22%-gate interpretation discrepancy — DECLARED, not silently
  fixed.** The audit's M4 gate language is the WHOLE-ASSET painted
  footprint ≤ 22% of frame min-dimension; the law's formula divides the
  cap by the calibrated 0.84 visible/unrotated factor, so the battery's
  cap pin enforced only the CROP-ADJUSTED reading. Both readings are now
  named measurable helpers (`wbHandFullFootprintRatio` /
  `wbHandVisibleFootprintRatio`), both numbers are pinned at the house
  board — full **25.82%** (OVER the literal gate) vs crop-adjusted
  **21.69%** (under it) at 1080p @ 0.65 — and the discrepancy is carried
  by `WB_HAND_GATE_INTERPRETATION` (status `"pending-decision"`,
  including the ≈0.55 scale the literal reading requires). The formula,
  the cap, and the scaffold are NOT moved: which reading the gate means
  is the owner's recorded decision, and the rendered WB-G p4/p5 evidence
  then runs against the decided gate. New pin 9 pins both numbers, the
  declaration, and the no-silent-change invariant itself.
- **The battery's `ok()` helper could never fail** (it took a message
  string and printed the condition as `✓ true` without asserting — a
  silent-pass defect in the slice's own deliverable, the exact failure
  mode the M10 discipline forbids). Fixed to a real
  `(condition, message)` assertion; the battery is 40 checks, all of
  which can now fail.
- **CI-widening of the battery (recorded decision, riding the operator
  patch):** the review recommended the critical law's battery become
  CI-enforced; the battery is arithmetic-only (seconds of runner time).
  The workflow-file write is outside the assistant API's scope — the PR
  #92 refusal, the R5 blocker, and the `b972e8be` precedent ("the
  byte-frozen ci.yml patch applied by the operator") all record the same
  wall — so the change is BYTE-FROZEN at
  `docs/baselines/m2-ci-registration-hand-mass-law.patch`: the ci.yml
  step "Whiteboard hand-mass law battery (M2 A1)" AND the
  `check-chain-local` entry's prune, applied atomically by the operator
  (the established M1 registration path). Until the patch lands the
  entry stays and its claim still holds; `test:ci-registration` fails if
  the step lands without the prune, so the pair cannot drift apart
  silently. The decision is recorded in the registration table, this
  roadmap, and PR #104.
- **The lint failure + the evidence-upload "missing artifact":** the lint
  failure was an unused `ROOT` variable in the battery (removed, with the
  now-unused imports). The `validation/wb-p2b-benchmark/` upload error is
  a CASCADE, not an independent defect: the P2B benchmark step that
  GENERATES the gitignored evidence directory was skipped because lint
  had already failed upstream, and the upload step runs `if: always()`
  with `if-no-files-found: error` — i.e. the workflow failed loudly
  rather than publishing success without evidence, which is the honest
  behavior the review asked to keep. Fixing lint restores the full chain;
  no workflow-logic change was needed.

**Evidence after this round (Node v24.23.0):** battery 40/40 (real
assertions); `tsc --noEmit` exit 0; `npm run lint` exit 0;
`test:ci-registration` PASSED (130 registered / 80 ci.yml steps / 50
exclusions: 8 bench-harness + 37 check-chain-local + 5 drill / 0
unexplained / 0 dead steps — the hand-mass entry stays until the operator
patch lands, as its own record requires). **Mission M2's exit gate stays
unmet** — unchanged: the gate-interpretation decision, the occlusion-lens
calibration, the rendered hand-size/occlusion evidence under real
camera/rotation conditions, and the Appendix B human review are all
outstanding; the flip remains gated on them.

**The 2026-12-15 calibration slice (the occlusion lens MEASURED — the
acceptance path's first two items, closed with rendered evidence):**
`scripts/wb-m2-hand-quality-fixture.mts` (registered `wb:m2-hand-quality`,
an on-demand fixture outside the test/bench registration law) drives the
PRODUCTION applier (composeScene → setupScenePage → frameAt →
APPLY_FRAME_FN on chromium) over the WB-G acceptance fixtures (p1 the
calibration-first fixture, then p4 with its continuous carry and p5 the
transport compound), reads the actual transform strings back off the live
page, and measures pixel-space on lossless PNGs (hand = A−B, ink = B−C).
The lens machinery is pure arithmetic in `hand-mass-law.ts`
(`wbHandTransformedFootprint`, `wbHandScaleGateTable`, `WB_HAND_TIP` pinned
cross-module against assets.ts's HAND_TIP). **The measured result (receipt:
`docs/whiteboard/benchmarks/m2-hand-quality-2026-12-15/receipt.json`, 18
draw-point frames, 72 assertions, 0 failures; paired frames pinned beside
it — session-local evidence under the recorded 2026-12-15 transport wall,
the pinned hashes + the fixture command reproduce the bytes exactly):**
the baseline 1.8 spans 41.9–64.6% of frame min-dimension at
real draw points and occludes up to **28.53% of completed ink** (p5, 104
elements) — the audit's D1 defect reproduced in production pixels; the
candidates 0.65/0.55 (riding the authored-override seam, NOT a default
change) span **12.8–19.8% — every measured draw point under the 22% gate
under BOTH readings** — and occlude ≤5.77% (the residual is the tip's own
active-stroke neighborhood). Pen-tip synchronization and the G15
camera-zoom cancellation are asserted at every candidate scale, both pure
(battery pin 10) and against the live page (the fixture's assertions). The
lens declaration moves to status "measured" with the receipt cited; **the
QC-matrix/qc.ts promotion stays PENDING** (one deliberate commit, provably
absent from qc.ts by pin 8), and the gate-interpretation decision, the
goldens re-baseline, and the Appendix B human review (readability at the
new scale, items 1 & 4) remain with the owner. **Mission M2's exit gate
stays unmet** — the rendered evidence now exists, the human record does
not; the flip remains gated on it.

**The 2026-12-14 recorded decision commit (the 22%-gate interpretation —
Option A implemented; the law's arithmetic moved once, citably):** the
independent review round's declared `WB_HAND_GATE_INTERPRETATION`
discrepancy was DECIDED by the owner the same day (the PR #104
engineering-decision record, "Option A adopted per owner directive"): the
FULL painted footprint is the hard limit; visible footprint and
completed-ink occlusion are measured separately by the occlusion lens;
rotation and camera movement ride the rendered measurements. This slice
is the recorded decision commit that declaration's decisionPath required:
the 0.84 divisor left the cap enforcement (`wbHandScaleForBoard` =
floor(0.22 × minDim / 429 × 100)/100 → **0.55 @1080p, 0.18 @360p,
1.10 @2160p** — the decision record's illustrative "0.21 @360p" was the
OLD formula's value; the record's own "recomputed, re-pinned" protocol
governs), the dense auto-reduce rides it (0.55 × 0.85 floored →
**0.46**), `WB_HAND_SCALE_DEFAULT` moves 0.65 → **0.55**,
`WB_HAND_VISIBLE_CROP_FACTOR` (0.84) STAYS — re-purposed as the occlusion
lens's visible-footprint measurement definition (at the decided 0.55:
full 21.85% ≤ 22% ✓, visible 18.35%), `WB_HAND_GATE_INTERPRETATION` moves
to **`"decided-whole-asset"`** citing the owner directive and the PR
record verbatim, and the battery re-pins every affected number and grows
pin 12 (the DECISION CITATION itself — a future arithmetic move without
the record fails CI). **ADDITIVE-ABSENT preserved: the FLIP stays gated
exactly as before** — the production scaffold still rides 1.8, the
calibration receipt is untouched (it measured the pre-decision candidates
0.65/0.55 and remains the lens's measured record), and the acceptance
path (the QC-matrix/qc.ts promotion, the goldens re-baseline, the
Appendix B human review) is unchanged. Landed as the law commit
`863ba11a`, the battery commit `a9158f6e`, and the byte-exactness repair
`5b12e663` (the 8b43303 pattern's recurrence: the first pushes dropped
the final newlines; the per-push blob verification caught them; the
tested bytes — law `6411d12a`, battery `249bd65f` — were restored and
verified). **Evidence, re-verified on a FRESH CLONE at `5b12e663` (Node
v24.23.0):** battery **80/80**, `tsc --noEmit` exit 0, scoped lint exit
0, `test:whiteboard-trace` 35/35 (the W1 frozen set untouched).
**Mission M2's exit gate stays unmet** — unchanged: the human record.

## 3. Relationship to existing programs

- **P6 Production-Evidence program:** its Phase 3 (per-lane samples) and Phase 4 (parity + manifest consolidation) are absorbed as M3 and M4 here; the scoreboard stays the verdict surface.
- **P2B whiteboard program:** M1 (evidence closure) is closed — PR #96 merged 2026-12-13 with the exit gate MET; M2 (human gate + A/B verdict) is the outstanding governance item and stands as the acceptance instrument for every whiteboard re-render, including the mission ladder's defect fixes (see the 2026-12-14 addendum in §2).
- **`docs/production-readiness.md` (P0.x):** closed; its governance job (`release-gate.mts`) continues enforcing honest statuses and will also police the new tracked receipts.
- **Stock-footage asset pipeline (the prior review's P3):** remains **additive and deferred** — it starts only after M2, because no rendering feature outranks evidence closure, and it must reuse `asset-intelligence.ts` decisions, the media ledger, and the declared-source manifest law (stock/generated/uploaded/fallback, no silent replacement).

## 4. Drift-repair backlog (mechanical, exact locations)

| Item | Location | Action | Status (re-verified 2026-12-14 at `7788394b`) |
| --- | --- | --- | --- |
| D-1 | `docs/whiteboard/p2b-integration-design.md:158,186` | reword CI-registration claims to match reality (or land M1 first and update to "wired as of run X") | **closed** — reworded in place; the inaccurate "CI steps" claims now carry the correction |
| D-2 | both `docs/whiteboard/p2b-*.md` headers | add reconciliation note: merged at `5659982` (PR #92), CI run `48877945127` 9/9 | **closed** — reconciliation notes added; the run was re-verified against the Actions API |
| D-3 | `ARCHITECTURE.md:40,113,261` | Node 20 → Node 24 (per `engines.node`) | **closed** — in-place edit landed by PR #96 (M1 item 4/5, commit `d5fa5655`: "ARCHITECTURE.md Node 24 ×3 → blob `2c6381a5`"); per the evidence law the merged commit is the receipt |
| D-4 | `lane-contracts.ts` podcast overlay note | scope the note to the classic-lane direction profile; reference the engine lane | **still open** — M1 closed without it (PR #96's item 4/5 covered D-1/D-2/D-3/D-5 only); it is a src edit and rides the next src-touching milestone's battery run (mission M2's R1 work per the operator directive) |
| D-5 | `docs/production-readiness.md` | add current-status pointer (P6 audit, scoreboard, `docs/quality/`) | **closed** — current-status pointer landed by PR #96 (M1 item 4/5, commit `d5fa5655`); the pointer text recorded in `reconciliation-2026-12-13.md` §4 is now the historical label |
| X-2 | `docs/baselines/mp7-lane-manifest-2026-11-28.json` | register the advertisement/podcast battery-rendered goldens; de-duplicate the character entry | **deferred to M3** — a tracked receipt is not edited in a docs-only pass; consolidation rides the M3 sample receipts |

## 5. Decision points reserved to the operator

1. **Provider keys and cost** (unblocks T6 everywhere): which providers, which budget, which lanes first.
2. **Human reviewers**: who reviews, under which rubric training, with what agreement threshold.
3. **Competitor anchor set** per lane (whiteboard's is already established; others optional).
4. **Stock-footage start** (after M2): provider-neutral contract approval before any adapter code.

## 6. Forbidden moves (explicit)

- Starting another rendering engine or a whiteboard rewrite before M2 closes.
- Editing `timing.ts`/`beat-plan.ts` scheduling behavior.
- Adding a lane, or relabeling an overlay/profile as a lane, to inflate coverage.
- Claiming `HUMAN REVIEWED` or `PRODUCTION APPROVED` without the corresponding human record.
- Committing large benchmark media to git instead of artifacts + tracked receipts.
- Letting a benchmark "pass" stand in for an un-measured provider criterion.