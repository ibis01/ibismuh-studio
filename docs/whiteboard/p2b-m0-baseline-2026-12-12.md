# Priority 2B — the M0 baseline audit record (2026-12-12)

Status: **M0 CLOSED.** This doc is the gate artifact for M0 (source audit and
integration design) of the narration-aware choreography integration. It records
the repository state, the verified pipeline, the battery baselines, the
reconciliation finding, and the gate ledger — all claims below were re-verified
in THIS session against the live remote and the working tree, never assumed.

> **Reconciliation (2026-12-13).** The audit below ran against main `a595444`
> (the PR #91 merge). Since then the P2B integration merged at `5659982`
> (PR #92; hosted CI run `48877945127`, green), and main advanced to `de44cc3e`
> (PR #93, docs-only). The §1 "remote `main` HEAD" row is therefore a historical
> snapshot, not current state; the §4 battery baselines remain the recorded
> evidence for the merged content. Full ledger:
> `docs/quality/reconciliation-2026-12-13.md`.

Companion documents: `p2b-integration-design.md` (the M0 design record — its §1
pipeline and §3 seam were re-verified line-by-line this session), and the
integration battery `scripts/test-p2b-choreography-integration.mts` (the
behavior contract).

> **Reconciliation note (added 2026-12-12, M1 evidence closure).** The P2B
> implementation merged at `5659982` (PR #92, 2026-12-11T21:19:07Z) and the
> merge commit's CI run `48877945127` finished 9/9 green — WITHOUT the three
> P2B batteries: the workflow-file write had been refused for lack of the
> `workflow` scope (PR #92's honest note), so the CI registration existed in
> `package.json` but not in `ci.yml` at merge time. §1's HEAD values are the
> M0-time record and stay as written. The registration closes on
> `chore/m1-evidence-closure` (the `test:ci-registration` drift assertion
> enforces it); the byte-frozen ci.yml change rides as
> `docs/baselines/m1-ci-registration-3of5.patch` pending a workflow-scoped
> credential.

## 1. The repository state at M0 (re-verified 2026-12-12)

| fact | value | evidence |
| --- | --- | --- |
| remote `main` HEAD | `a595444` "Merge pull request #91 from ibis01/dashboard/phase1-vertical-slice" | `git ls-remote origin` |
| PR #90 (feat/compiled-stroke-ir → main) | MERGED 2026-12-11T10:13:51Z | GitHub PR API, `merged: true` |
| PR #91 (dashboard/phase1-vertical-slice → main) | MERGED 2026-12-11T10:14:31Z | GitHub PR API, `merged: true` |
| CI on the merged content (PR #91 head `03f9f18` — byte-identical to what main merged) | **GREEN**: 8 checks success, 1 skipped (Docker smoke, conditional) | authenticated check-runs API |
| CI on main's own merge commit | unverifiable from this sandbox (unauthenticated REST rate-limited by IP); the merged content's checks are the verified signal | honest gap, recorded |
| stale branches `feat/compiled-stroke-ir`, `feat/choreography-planner`, `dashboard/phase1-vertical-slice` | still present on the remote, all three FULLY MERGED (PRs #90/#89/#91 `merged: true`) — deletion-safe cleanup pending a delete-refs capability | PR API |
| working branches | `feat/p2b-choreography-integration` (3 commits: benchmark harness 341fd52, design record 2aac24e, M1 IR law 6d2d8b8) and `feat/photo-real-hand` (empty branch at main, reserved) | `git ls-remote` |

## 2. The reconciliation finding (the honesty ledger)

The prior session's design record §7 claimed "all of §3–§6 landed on
`feat/p2b-choreography-integration`" — but the REMOTE branch carried only 3
files (design doc, benchmark harness, the M1 IR change). The remaining
implementation (the shared seam, the render/preview wiring, the opt-in field,
the CI registration) survived ONLY as uncommitted working-tree edits in the
session clone — the exact loss mode the design record's own re-landing note
warns about, happening AGAIN to the re-landing itself.

This session's reconciliation:
- the local working tree was verified to be a clean SUPERSET: the three
  untracked files are byte-identical to the branch's committed versions
  (`diff` empty), the local `compiled-stroke-ir.ts` edit is byte-identical to
  commit 6d2d8b8 (`git diff origin/feat/...` empty);
- the full implementation was audited file-by-file (see §3), the batteries
  re-run (§4), and the tree committed locally as an immutable snapshot;
- the remote branch was then reconciled by pushing the implementation through
  the authenticated API, and the push was verified by byte-comparing every
  pushed file against the local snapshot (empty diff required).

Law reinforced: **evidence lives on the remote, not in a working tree.** A
gate is not closed while its code exists only locally.

## 3. The source audit (the 12 mandatory checks, re-verified)

1. **Branch/HEAD recorded** — §1 above.
2. **Priority 2 merge confirmed** — main `a595444` contains PR #90 (the
   compiled-stroke-ir superset, incl. #89).
3. **Planner/adapter inspected** — `stroke-choreography.ts` (now ~1,428 lines):
   `planStrokeChoreography`, `choreographyWorkOrder`, `choreographyGeometry`
   (the order surface: fresh Maps, plan-first-mention insertion order, shared
   geometry untouched), `choreographySceneEvents` (the direct-schedule adapter,
   NOT a production entry), and the P2B additions (§3 of the design record).
4. **`beatSceneEvents` and all callers** — definition `beat-plan.ts:984`; the
   ONLY two production callers: export `render.ts:777` and preview
   `wb-canvas.tsx:209` (inside `sceneRuntime`, `wb-canvas.tsx:125`). No other
   call site exists. Both now consume the prepared geometry when the scene
   opts in; the function itself and its scheduler stay UNMODIFIED.
5. **`scheduleScene` contract** — `timing.ts:493`; geometry keys are
   ELEMENT-granular (one `PathSegment[]` per source path), map insertion order
   is the intra-placement draw order — the root of the subpath limitation and
   the reason Option 1 (the single-subpath contract + the
   `subpath-unrepresentable` gate) is the correct surface law.
6. **Preview event path** — `sceneRuntime`: `loadLibrary → buildGeometry →
   (P2B: prepareChoreographyGeometry when opted in) → tracedSplitForScene →
   beatSceneEvents`, per scene change; `sceneRuntime` is now EXPORTED for the
   parity battery.
7. **Production render event path** — the render loop: pre-flight
   `buildGeometry` → per scene `prepareChoreographyGeometry` (opt-in) → the
   prepared map BINDS the scene's `geometry` name → `beatSceneEvents` →
   traced/camera/compose/applier all read THE scene's geometry; receipts ride
   `WhiteboardRenderResult.choreography` (present only when a scene opted in —
   the additive law).
8. **Narration anchors / spoken-window** — `planBeats` (`beat-plan.ts:543`)
   builds sentence windows from narration + word anchors; the battery §B pins:
   flag-off byte-identity, flag-on same clock/work/claim-key multiset, the
   spoken-window schedule unchanged by choreography.
9. **Explicit event priorities** — `eventClaimKey` (`timing.ts:380`) /
   `claimedKeys` untouched; authored `draw_path`/`write_text` claims stay
   senior everywhere; the seam's work order excludes claimed keys.
10. **Traced assets / accent carriers / fills / connectors / pen groups** —
    traced cap follows the prepared map (risk R1, recorded, both surfaces
    consistent); the S147 accent mark still punctuates LAST (battery §B);
    fills slot on the hard law (P2 battery); connector law intact (P2
    battery §7); pen groups are the M1 authored-group authority (battery §A).
11. **Compatibility and fallback laws** — the closed refusal vocabulary
    (`no-ir`, `stale-fingerprint`, `incomplete-plan`, `unknown-stroke`,
    `subpath-unrepresentable`) is fail-closed per placement, every refusal
    named on the receipt and in the warnings; the validator refuses non-boolean
    opt-ins; absent flag reconstructs the legacy shape byte-identically.
12. **Batteries run BEFORE further changes** — §4 below; all green on the
    exact tree that was pushed.

The design record's line citations were re-verified against clean
`origin/main`: `beat-plan.ts:984/543/704`, `timing.ts:493/1937/671/380`,
`storyboard.ts:108`, `render.ts:777`, `wb-canvas.tsx:125/209`,
`assets.ts:690/708/772` — every one lands on the cited symbol. 11/11 exact.

## 4. The battery baselines (run on the reconciled tree, 2026-12-12)

| suite | result |
| --- | --- |
| `test:compiled-stroke-ir` (the M1 compile contract) | **22 passed, 0 failed** |
| `test:stroke-choreography` (the P2 26-check acceptance battery) | **26 passed, 0 failed** |
| `test:p2b-integration` (the integration battery §A–§F) | **24 passed, 0 failed** |
| full unit suite (`npm run test`, `scripts/test-unit.mts` untouched) | **1150 passed, 0 failed** |
| `npx tsc --noEmit` | 0 errors |
| `npm run lint` | exit 0 |

Battery highlights that close specific gates: §A = M1 (authored-group legs,
subpath Option 1, loud metadata) + M2 (the seam + the full fallback
vocabulary + immutability); §B/§C = M3/M4 (the beat compiler stays the only
production entry; the REAL `sceneRuntime` vs the render-side build agree on
prepared geometry, emit IDENTICAL event sequences, produce the SAME frame
states); §D determinism byte-identical; §E the R2 estimator-equivalence proof;
§F the strict opt-in contract.

## 5. The gate ledger

| gate | status |
| --- | --- |
| M0 source audit + integration design | **CLOSED** (this doc + the design record, re-verified) |
| M1 pen-group / subpath correctness | **CLOSED** (`CompiledBlock.authored`, the three-legged authored law, the loud `incomplete-group-metadata` warning, the `subpath-unrepresentable` gate — battery §A green) |
| M2 the shared adapter | **CLOSED** (`prepareChoreographyGeometry` + `choreographyPlanUsable`, 10 requirements, 8 fallback cases named — battery §A/§D green) |
| M3 the beat-compiler integration | **CLOSED** (render loop + `sceneRuntime` wired behind the opt-in; `beatSceneEvents`/`planBeats`/`compileBeats`/`scheduleScene`/`timing.ts` byte-untouched — battery §B green) |
| M4 preview/export parity | **CLOSED** (battery §C: geometry orders, byte-identical events, identical frame states) |
| M5 opt-in activation + rendered benchmark | re-run this session: fresh A/B receipt (see `validation/wb-p2b-benchmark/receipt.json` and the M6 report) |
| M6 final report | the M6 engineering report rides the merge PR description and the repo docs |

## 6. The residual risks, restated (unchanged from the design record §4)

R1 traced cap follows the prepared order (recorded, consistent across
surfaces); intermediate event starts move when a reorder assigns strokes of
different lengths to different positions — that IS choreography, the pinned
invariants are the envelope (first start, span end), the duration multiset and
coverage; library art rides authored order (B-auto ≡ A — the law working);
the rendered benchmark needs a chromium toolchain and stays a local/runner
command, not a CI step. (M1 update 2026-12-12: `bench:p2b-render` joins CI
on `chore/m1-evidence-closure` via the byte-frozen ci.yml patch — this
sentence is the pre-M1 record.)
