# Multi-Engine Production Architecture — Target Design

- **Date:** 2026-12-10
- **Status:** PROPOSED (Phase 0 deliverable — status line as written 2026-12-10). As of 2026-12-13 the programme has landed: §3 records the implemented shape, and the roadmap's own ledger tracks Phases 1–6 (S1–S8) as LANDED — read §3 and `multi-engine-production-roadmap.md` §progress for the current truth, not this header.
- **Companion documents:** `multi-engine-production-audit.md` (current state, evidence), `multi-engine-production-roadmap.md` (sequence, acceptance criteria), `decisions/` (ADRs 0001–0006).

---

## 1. Design principles

1. **Independent creative production. Shared technical execution.** Engines own their thinking (planning, decomposition, asset strategy, choreography, quality criteria); the platform owns the machinery (timeline execution, audio, compositing, rendering, storage, queue, billing, delivery).
2. **The registry is the contract, the contract is the registry.** One versioned, capability-declaring, quality-declaring object remains the single source of engine truth (today: `src/lib/ibismuh/lane-contracts.ts` + `scripts/test-lane-registry-drift.mts`).
3. **Envelope, not replacement.** The S169 `universal-scene.ts` envelope carries narration, timing, assets, provenance and directives over each engine's own doc; it never flattens engine semantics into a universal scene algorithm (master prompt §13.4).
4. **Adapters at the seams, freedom in the interior.** Each engine emits its specialized representation; the emission seam (`{engine}/tracks.ts`) translates it into `TimelineClip[]`/`TimelineOp` for the shared execution layer. This pattern already exists three times (`whiteboard/tracks.ts`, `graphics/tracks.ts`, `characters/tracks.ts`) — the architecture generalizes it rather than inventing a new one.
5. **Fail-closed at every wall, honest receipts at every exit.** Admission gates (lane validation, upload walls, render eligibility, QC ship-gate, tier/cost gates) and receipts (audio, reconstruction, plan envelopes, release-gate governance) are load-bearing and are extended to new engines, never bypassed.
6. **One creation surface, one identity law.** A lane/engine is persisted data on the project row, not reconstructed metadata; AI recommendation never overrides an explicit user choice (master prompt §6).

---

## 2. The five layers mapped to real files

```
LAYER 1 — STUDIO EXPERIENCE            (exists, two surfaces to reconcile)
  /            src/components/ibismuh/views/*           canonical (ADR 0001, docs/studio-capability-matrix.md)
  /studio      src/components/studio/*                  read-mostly preview until ADR 0004 supersedes
  workspaces   whiteboard/ graphics/ characters/ panels (exist) + NEW ad/podcast/documentary panels

LAYER 2 — AI DIRECTOR                  (exists, partial; target per ADR 0003)
  shot pass        src/lib/ibismuh/director.ts + director-plan.ts        (gated, never auto-applies)
  profiles         src/lib/ibismuh/production-profiles.ts (8 profiles)   (vocabulary + validation notes)
  authority        src/lib/ibismuh/director-vocabulary.ts (S168)         (closed decision domains)
  NEW: engine recommendation  src/lib/ibismuh/director/recommend.ts      (explainable, advisory-only)
  NEW: supervisory loop       src/lib/ibismuh/director/supervisor.ts     (critic → targeted scene revisions)

LAYER 3 — SPECIALIZED PRODUCTION ENGINES (the lane registry + planners + engine packages)
  registry         src/lib/ibismuh/lane-contracts.ts         (single source; becomes LANE_CONTRACTS v2)
  planners         src/lib/ibismuh/planners/{classic,story,whiteboard,graphics,character,slides}.ts
  engine packages  src/lib/ibismuh/whiteboard/**  graphics/**  characters/**  slides*
                   src/lib/ibismuh/scene3d.ts (experimental)   NEW: advertisement/**  podcast/**
  dispatch         src/lib/ibismuh/planners/index.ts planLane (guarded)

LAYER 4 — SHARED PRODUCTION INFRASTRUCTURE (exists, battery-pinned)
  timeline     timeline.ts + timeline-ops.ts + composition-plan.ts   (+ ADR 0002 edit-back adapter)
  scene        universal-scene.ts + canonical.ts + scene-revisions.ts + dto-mappers.ts
  assets       upload-limits.ts + image-upload.ts + storage.ts + storage-quota.ts + media-ledger.ts
  audio        providers/tts.ts + wav.ts + audio-decode.ts + audiomix.ts + ambience.ts + sfx.ts + music-rights.ts
  animation    animation-compiler.ts + anim/* + cross-mode.ts
  queue        queue.ts + jobs.ts + queue-handlers.ts + cancel.ts + failpoints.ts
  providers    llm.ts + providers/* + zai-config.ts + provider-score.ts + net-guard.ts
  money        budget.ts + cost-guard.ts + billing.ts + tier-limits.ts + storage-quota.ts

LAYER 5 — OUTPUT AND DELIVERY          (exists; new engines reuse, never fork)
  render       render.ts + render-lane.ts + render-eligibility.ts (+ per-engine loops: whiteboard/render.ts,
               graphics/render.ts, render3d.ts, characters/rig-render.ts; e2 resvg lane per its own ADR)
  qc           qc.ts (13 lenses) + visual-qc.ts + scene-qc.ts + qc-policy.ts ship-gate
  export       api/videos/[id]/{export,mp4,publish,captions} + delivery-profiles.ts + youtube.ts
  receipts     audio-receipt.ts + plan-envelope.ts + reconstruction/receipts.ts + release-gate.mts
```

---

## 3. Engine registry design (`LANE_CONTRACTS v2` — IMPLEMENTED, Phase 1/S1)

The registry grew **additively**; no existing field changed meaning. The v2 fields now live in `src/lib/ibismuh/lane-contracts.ts`:

```ts
// src/lib/ibismuh/lane-contracts.ts (v2 — implemented)
{
  type, renderMode, planner, renderer, queueJobKind, qcProfile,   // existing, unchanged
  engineVersion: "1.0.0",               // per-lane engine contract version (semver, ADR 0001 law)
  engineCapabilities: {                 // Gate-D machine-readable truth (feeds recommendation)
    durationModel,                      // "measured-narration" — durations ride measured narration;
    inputCharBudget,                    //   the real input wall (api-schemas script limit), no invented numeric cap
    nativeText, nativeAudio,            // does the engine render its own text/audio?
    requiresProvider: ProviderCap[],    // == capabilities filtered to the "-provider" slice (validated; zero drift)
    deterministicWithoutProvider: boolean
  },
  qualityCriteria: QualityCriterion[],  // Gate-G per-engine QC contract (ADR 0006); battery fs-checks enforcedBy
  workspace: WorkspaceId,               // Layer-1 binding — WORKSPACE_COMPONENTS maps it to the real component file
}
// overlays (islamic-history policy, advertisement pre-v1, podcast pre-v1) register in the closed
// LANE_OVERLAY_STAGES table: { id, kind, hostLanes (real lanes only), evidence (fs-checked), note }
```

Aspects/fps truths stay single-sourced in `supportedAspects`/`supportedFps` — the capability block deliberately does not duplicate them. The contract fingerprint hashes the compile-relevant field projection only (`LANE_CONTRACT_COMPILE_FIELDS` vs `LANE_CONTRACT_DECLARATION_FIELDS`, fail-closed partition): declaration-only additions do not move the stamp, so persisted stamped plans keep parsing; semantic edits still refuse them under the plan-envelope recompile law, with the concrete fingerprint value pinned in `scripts/test-lane-registry-drift.mts`.

Laws carried forward unchanged:

- `LANE_ORDER` stays the closed list of selectable lanes; unknown types throw (`resolveLane`).
- `video-lanes.ts` / `studio-lanes.ts` keep re-exporting the **same object identity**; `test-lane-registry-drift.mts` keeps pinning zero drift.
- Overlay disciplines (islamic-history policy, ad playbook, podcast profile) are **registered as overlays on a host lane**, never as fake lanes with no renderer (master prompt §13.5 — no superficial wrappers).

---

## 4. Engine contract

The contract formalizes what every engine already does through existing seams. It defines **interoperability boundaries, not creative implementation** (master prompt §4):

| Contract stage | Interface (existing) | New-engine obligation |
|---|---|---|
| Identification | `LaneContract.type`, new `version` | declare identity + version in the registry only |
| Capability declaration | new `capabilities` block | honest machine-readable limits; consumed by Director recommendation + tier gates |
| Input validation | `videoCreateSchema` / `api-schemas.ts` + `createProject` registry validation | schema for its inputs; fail-closed on unknown fields |
| Production planning | `planLane` → `PlannerInput → PlannerOutput` with `guarded` fallback (`minimalOutput`) | implement `plan{Engine}` with deterministic fallback; register in `planners/index.ts` |
| Asset generation | `storage.ts` + `upload-limits.ts` + engine admission walls | never bypass walls; declare engine-specific validators (pattern: `whiteboard/asset-validate.ts`) |
| Scene construction | engine doc + `universal-scene.ts` envelope (`KIND_TO_TRACK`) | own doc grammar; envelope kind if a new kind is needed (extends the closed S169 list via ADR, not ad hoc) |
| Timeline compilation | `assemble.ts` → `TimelineOpInput`; `{engine}/tracks.ts` emission | provide the emission adapter; one applier law for frame state |
| Quality assessment | `qcProfile` + new `qualityCriteria[]`; `render-eligibility.ts` fingerprint gate | declare criteria the QC battery actually enforces (no criterion without a check) |
| Progress reporting | `setJobProgress` + status law (`status.ts`) | per-stage progress events on its job kinds |
| Cancellation | `cancel.ts` cooperative ALS + `resumableKinds()` | register cancellable/resumable kinds in the live registry |
| Failure handling | queue backoff, `permanent-failure.ts`, `failpoints.ts` injection | declare retry class; heavy-cap membership in `HEAVY_JOB_KINDS` |
| Recovery | `queue-handlers.ts` registration + crash recovery | register handlers in `instrumentation.ts` + `scripts/worker.mts` |

**Anti-goal enforcement:** the contract deliberately does NOT dictate stages inside an engine. Whiteboard keeps beat-plan/anchors/choreography; graphics keeps doc/scaffold/compose; a future podcast engine keeps speaker planning/waveform synthesis — none of this appears in the shared contract.

---

## 5. Production handoff (how engine semantics survive execution)

```
engine plan (PlannerOutput + engine doc)
  → universal-scene envelope (narration, duration, assets[], directives, provenance)
  → {engine}/tracks.ts           ← THE HANDOFF ADAPTER (per-engine, ADR 0002)
      emits TimelineClip[] with kind mapping (KIND_TO_TRACK) + engine-specific payload refs
  → timeline.ts tracks → composition-plan.ts (compositor plan)
  → render-eligibility.ts (QC-fingerprint admission) → engine render loop → frames
  → ffmpeg encode → audiomix (−16 LUFS) → audio-receipt → qc.ts lenses → qc-policy ship-gate
  → export profiles → delivery
```

The law (ADR 0002): a documentary shot, a whiteboard draw order, a character pose and a slide reveal each keep their **specialized payload** in the engine doc; the shared representation carries **timing, track membership, asset references and directives** — never a lossy copy of creative semantics. The existing `docs/audits/s169-universal-scene-schema.md` + `s170-animation-compiler.md` records prove this boundary compiles offline with zero AI imports.

**The one gap this design closes (edit-back seam):** whiteboard's `draw-timeline-model.ts` edits currently never re-enter the universal doc. ADR 0002 adds a bounded **read-back adapter** (universal doc → per-engine edit projection) so Layer-1 timeline edits on any surface reach the engine's one-source model through a declared, battery-pinned translation — the engine doc remains the single source of creative truth.

---

## 6. AI Director architecture (ADR 0003)

What exists and stays: gated shot pass (`director.ts`, human `approve|dismiss|reset`, "the plan NEVER applies itself"), 8 production profiles, S168 closed vocabulary, advisory critic.

What is added, in order:

1. **Engine recommendation API** (`director/recommend.ts`): pure function `(brief) → {recommendedLanes, reasons[]}` reading ONLY `capabilities` from the registry (no hardcoded genre lists). Every recommendation carries explicit reasons; the UI renders them; the user's explicit choice always wins (law already enforced in both create routes — recommendation is advisory by construction).
2. **Brief → profile binding at creation** (today profiles are chosen post-hoc via the director route).
3. **Supervisory loop** (`director/supervisor.ts`): after render+QC, the critic's findings become **targeted scene-revision requests** (via the existing `scene-revisions.ts` append-only chain and repair lanes), each gated by the same human-approval seams that exist today. The loop proposes; humans and walls decide. No automatic re-render loops (master prompt §13.10 observability over autonomy).

---

## 7. Error handling and recovery

Carried forward unchanged (all battery-pinned): Postgres queue lease+fencing with exponential backoff; crash recovery via `queue-handlers.ts`; cooperative cancellation with resumable-kind derivation; permanent-failure classification; env-gated failpoints (`queue.claim`, `queue.lease.renew`, `storage.put`); billing webhook dead-letter; render-failure states; QC three-state law (pass/fail/unknown — never silently pass).

New-engine obligations: each new engine adds its kinds to the registry-derived lists (cancellation, heavy caps) so error behavior is **declared, not accidental**.

---

## 8. Testing strategy (per-engine, per master prompt §10)

The universal vs per-engine split already exists (`qc.ts` generic lenses; `quality-profile.ts`/`graphics/qc.ts` engine laws). The architecture makes per-engine criteria **declared and enforced**:

| Engine | Quality criteria (declared in registry, enforced by batteries) |
|---|---|
| whiteboard | stroke authenticity, hand continuity (pixel-evidence gate), drawing order, teaching clarity, camera movement — existing 27 batteries + `wb-real-hand-gate.mts` + blind review (Krippendorff-α) |
| graphics2d | motion quality (mg1), transition coherence, timing precision, pre-render QC matrix — `s123`/`s148` batteries |
| character | identity consistency, movement quality, honest narration-sync claim, scene continuity — `benchmark-character.mts` pixel proof, `k1-blind-rubric.md` |
| classic / story | narrative coherence, visual continuity, composition — golden batteries today; AI halves stay NOT VERIFIED until provider-gated runs (honest-status law, enforced by release-gate governance) |
| slides | readability, hierarchy, pacing, PSNR ≥30 dB golden law |
| advertisement (new) | hook strength (opening-intelligence scoring), CTA presence/compliance (playbook CTA check), pacing |
| podcast (new) | audio loudness conformance, speaker-turn structure, caption sync, visualizer-audio alignment |
| islamic-history (overlay) | five-layer policy probes (`s55-*`), export gate |
| ALL | tenant isolation, authorization, upload walls, money path, export authorization — the §6 preserve-list batteries run on every push regardless of engine |

Objective automated metrics where deterministic; blinded human evaluation where subjective (whiteboard blind-vote runbook is the pattern: `docs/runbooks/whiteboard-blind-vote.md`). **No generic quality score certifies all categories** — `qcProfile` stays per-engine.

---

## 9. Explicitly out of scope / anti-goals

- No new microservice or deployment unit; the web + worker topology (one image) stays (master prompt §13.2).
- No second renderer; the e2 resvg stack remains justified by its own documented determinism ADR — converging it away requires a new decision record with measured evidence.
- No universal scene-generation algorithm; no artificial interface methods to satisfy the contract.
- No paid AI provider introduction without an explicit provider + cost decision (master prompt §13.8); recommendation may declare `requiresProvider` but never dispatches.
- No weakening of any §6-preserve-list control; tenant isolation, walls and gates extend to new engines on day one.
