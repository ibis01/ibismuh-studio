# WP9 — Professional production integration review: how the capacity scheduler enters the user-facing pipeline

**WB-SPRINT-01B-R · WP9 · Author:** Agent 1 (Principal Whiteboard Engine Implementation Engineer)
**Mandate:** determine exactly how the validated WB-03B-S capacity scheduler enters the actual user-facing professional Whiteboard pipeline; document the `whiteboard-premium-v1` vs `whiteboard-wb03bs-capacity-v1` difference; establish an explicit migration decision and compatibility plan. **This milestone authorizes correcting integration defects, not an uncontrolled change to the production profile contract.**

## 1. The current user-facing professional pipeline (source-verified)

| Seam | File:line | What it does |
|---|---|---|
| The professional stamp | `whiteboard-planner.ts:1547–1574` | An explicit `productionIntent: "professional"` request stamps `qualityProfile: "whiteboard-premium-v1"` + `strokeChoreography: true` per scene. The comment is the law: *"the execution tier is a CREATION DECISION recorded in the stored project, never inferred downstream (spec §5.2)"*. |
| The validator pairing | `storyboard.ts:1309–1311` | `productionIntent: "professional"` REQUIRES `whiteboard-premium-v1` — *"a professional configuration cannot silently degrade"*. Loud refusal otherwise. |
| The resolver constant | `production-config.ts:85` | `WB_PROFESSIONAL_QUALITY_PROFILE = "whiteboard-premium-v1"` — the admission contract's professional tier. |
| The render call | `render.ts` (the beat-compile seam) | `beatSceneEvents(..., resolveQualityLaws(project.qualityProfile), ...)` — the render executes the LAWS THE STAMP NAMES. One resolver, no side channel. |
| The preview call | `wb-canvas.tsx:259` | The SAME expression — preview ≡ final. |
| The scheduler's entry | `quality-profile.ts:280–298` | The scheduler executes **only under `capacityAwareScheduling: true`** — carried by exactly one tier: `whiteboard-wb03bs-capacity-v1`. |

**Finding:** the capacity scheduler enters the user-facing pipeline ONLY through an authored `whiteboard-wb03bs-capacity-v1` stamp. No production call site assigns it; the scaffold's professional intent stamps `whiteboard-premium-v1`, whose law set does NOT include `capacityAwareScheduling`. The scheduler is **reachable but not default** — exactly what an experimental tier's reachability should be.

## 2. The two tiers, precisely

| | `whiteboard-premium-v1` (quality-profile.ts:215–239) | `whiteboard-wb03bs-capacity-v1` (quality-profile.ts:280–298) |
|---|---|---|
| Reachability | The ONLY tier the validator pairs with professional intent; stamped by the scaffold | Authored-stamp only; rides benchmark A/B + the capacity batteries |
| Law set | 12 drawing-performance laws (tangent orientation, pose families, eased travel, ink-aware park, contact shadow, payload occlusion, pressure profiles, glyph variants, micro pauses, minor-prop fast reveal, camera arrival hold, camera distance travel) | The directed production laws **plus** `naturalVelocity`, `connectedPenFlow`, `fillSweeps`, `handExit`, **`capacityAwareScheduling`**; micro-pauses + minor-prop reveal NOT in its law set |
| Timing authority | The legacy timing kernel (durations ride VO + ink floors) | `schedule-capacity.ts` per scene; clocks can extend to `sceneRequiredClockMs` when authorized; the typed §6 report rides the receipt (`capacityFeasibilityByScene` since WP2) |
| Evidence status | The released professional tier | Validated by the WB-03B-S battery (25 pins) + the production-receipt battery (7 pins) + benchmark A/B — an EXPERIMENTAL tier by its own description |

Promoting the capacity tier wholesale would change clock behavior (durations extend), motion behavior (natural velocity + fill sweeps + hand exit), and receipts (typed §6 reports) on every professional render — the class the repo law says must ride a deliberate re-baseline with rendered evidence (the G3/`ae8a4537` precedent; the F-6 wrist-tilt finding).

## 3. The migration decision (explicit, no silent promotion)

**DECISION: `whiteboard-premium-v1` remains the user-facing professional tier, byte-unchanged. `whiteboard-wb03bs-capacity-v1` remains opt-in by authored stamp. No existing saved project changes behavior.**

The WP2 repair (`capacityFeasibilityByScene`) is what makes the eventual migration REVIEWABLE: any A/B between the tiers publishes comparable evidence instead of prose.

**The promotion path (owner-gated, recorded here, not executed):**
1. **Rendered A/B first** (the same workload, both tiers, the S87 lenses + the WP4 gates + the §6 receipts; benchmark A's arms already exist).
2. **A new tier version, never an in-place edit** (`whiteboard-premium-v2` or an explicit additive law flip recorded in the registry battery); existing v1 stamps resolve to v1 byte-identically forever.
3. **The validator pairing widens deliberately** (`storyboard.ts:1309`) in the SAME commit as the registry change.
4. **The release gate documents the wall decisions** (scene clocks can extend; the 900 s wall interplay) — the F-6 lesson.
5. **Saved-project compatibility:** absent stamps → legacy resolution; v1 stamps → v1 forever; authored capacity stamps keep their meaning.

## 4. Preview/production consistency

Both surfaces resolve laws through `resolveQualityLaws(project.qualityProfile)` and run `beatSceneEvents` with the same argument shape (one-source law). No forked second ladder exists on this seam.

## 5. What this milestone changed (and deliberately did not)

| Changed (authorized: integration-defect repair) | Deliberately NOT changed |
|---|---|
| The render result publishes the executed path's typed §6 reports (`capacityFeasibilityByScene`) | The tier registry (no law added/removed from any tier) |
| The capability aggregate cannot contradict its own counts | The scaffold's professional stamp (still `whiteboard-premium-v1`) |
| The unresolved-required-artwork preflight (WP1) — a transport defect, not a tier decision | Any existing saved project's resolution |

**No experimental tier was promoted. No production profile contract changed. The migration path requires the owner's explicit authorization and its rendered A/B before step 2 executes.**
