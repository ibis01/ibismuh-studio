# Creative Workflow Contracts — the product layer above the lane registry

- **Status:** M0 governance publication (docs-only). The contracts below are
  **defined** here; the typed registry that enforces them is a later implementation
  milestone and must be validated against real files and tests with the same
  discipline as the lane registry (the `test:lane-drift` pattern).
- **Audited commit:** `5659982` · **Re-verified at:** `de44cc3e` (2026-12-13) —
  ledger: [`reconciliation-2026-12-13.md`](./reconciliation-2026-12-13.md).
- **Constitutional basis:** [`video-production-benchmark.md`](./video-production-benchmark.md)
  §2 (the four-tier taxonomy), ADR 0006 (per-criterion gates, no universal score),
  [`engineering-roadmap.md`](./engineering-roadmap.md) §1 (standing laws).

## 1. Where this sits

`video-production-benchmark.md` §2 is the execution truth: eight closed engine
lanes (`LANE_ORDER`, `LANE_CONTRACT_VERSION = 3`), creative disciplines,
policy/direction overlays (`LANE_OVERLAY_STAGES`), and delivery profiles. This
document adds the one layer the **user** sees: eight creative workflows that
**compose** those primitives. The taxonomy is extended by exactly one concept —
the workflow — which owns editorial intent and routes work to lanes; it never
renders anything itself.

**Production identity** (stored, receipted, and rendered as separate fields —
never conflated in the database, API, receipts, or UI):

```
creativeWorkflow + discipline[] + overlay[] + engineLane + deliveryProfile[]
```

Example: `workflow=islamic-history, engineLane=classic, discipline=[documentary],
overlays=[islamic-history], deliveryProfiles=[landscape]`.

**Governance laws (binding on every future slice):**

1. A workflow is never a lane. `LANE_ORDER` stays closed at eight;
   `workflow=documentary` persists as a workflow record, not a ninth renderer.
2. A discipline is never a lane; an overlay is never a lane (islamic-history, the
   spotlight-ad playbook, and the podcast direction profile stay in
   `LANE_OVERLAY_STAGES`); a delivery profile is never a lane (Social/Shorts stays
   a `shorts.ts` post-render transform).
3. Workflow semantics live in workflow contracts and their specialist planners;
   shared execution (render kernel, timing truth, queues, media ledger, storage,
   QC, evidence framework, export) is reused, never duplicated. The Director is an
   orchestrator — never one giant planner containing every workflow's semantics.
4. When the typed registry lands, every cited planner/battery path below must
   resolve, and unclassified fields must fail closed (the registry's own law).
5. Provider-dependent claims inside any workflow stay `not-verified` until
   measured (roadmap M5); fallbacks are named and visible, never silent.

## 2. The contract shape (typed preview — implementation milestone)

```ts
interface CreativeWorkflowContract {
  id: CreativeWorkflowId;            // the eight ids of §3
  label: string;
  briefSchema: string;               // pointer to the validated brief schema
  defaultDisciplineIds: readonly string[];
  allowedOverlayIds: readonly string[];
  allowedDeliveryProfileIds: readonly string[];
  specialistDirector: string;        // existing planner/director module paths first
  plannerStages: readonly WorkflowStageId[];    // the §4 lifecycle subset
  requiredArtifacts: readonly WorkflowArtifactKind[];
  qualityRubric: string;             // blinded, workflow-specific dimensions
  acceptanceSuite: readonly string[]; // REAL battery/script names only; honest
                                      // not-verified markers where un-benchmarked
  laneRecommendationPolicy: string;  // how the Director picks host lanes
  fallbackPolicy: string;            // named fallback codes; no silent substitution
}
```

Recommended implementation homes (inspect for equivalents before creating —
the plan's own rule): `src/lib/ibismuh/workflows/{types,registry,contracts}.ts`,
`src/lib/ibismuh/director/*`, `src/lib/ibismuh/planners/*` (mostly existing).

## 3. The eight workflow contracts

| Workflow | Primary host lane | Support lanes | Overlay(s) | Delivery profiles | First acceptance focus |
| --- | --- | --- | --- | --- | --- |
| `documentary` | classic | story, graphics2d, slides | islamic-history (research-led) | landscape (+ social-shorts) | claim-evidence balance, source attribution |
| `social` | any passing sample | classic, graphics2d, slides, story, advertisement, podcast | spotlight-ad (ad-shaped) | **social-shorts required** | hook clarity, caption safety, ≤45 s |
| `explainer` | whiteboard | graphics2d, slides, classic, story | islamic-history | landscape / shorts | every concept has a useful visual |
| `narrative` | story | character, classic | — | landscape (+ aspect variants) | character/environment continuity |
| `animation` | character | graphics2d, whiteboard, slides | — | aspect-specific framing | real movement, no static-image substitution |
| `islamic-history` | classic | story, character, whiteboard | **islamic-history (policy)** | conservative treatment | source traceability, restricted-subject compliance |
| `advertisement` | advertisement | story, classic (playbook) | spotlight-ad playbook | social/campaign formats | hook, CTA landing, claim provenance |
| `podcast` | podcast | classic (direction profile) | podcast direction profile | full episode + clips | speaker identity, transcript accuracy |

### 3.1 `documentary` — the recommended first slice

- **Discipline:** documentary — `src/lib/ibismuh/planners/documentary.ts`
  (evidence grading), pinned by `test:documentary-discipline` (8 checks, CI).
- **Brief schema:** `researchQuestion`, `chapterOutline`, `sourceRegister[]`
  (url / publisher / date / claim / confidence), `evidenceGrading`,
  `narrationTone`, `durationTarget`, `aspectTargets`.
- **Stages:** full §4 lifecycle; Development = research & evidence grading;
  Pre-production = chapter/shot plan with per-claim source links.
- **Required artifacts:** evidence-graded plan, source register, per-chapter
  narration, lane assignments, receipts.
- **Quality rubric (blinded, extends classic's §5.1):** claim-evidence balance;
  source-attribution clarity; visual authenticity (no invented archival claim);
  chapter continuity; narration↔visual relevance.
- **Acceptance suite:** `test:documentary-discipline`, `test:lane-payload`,
  `test:plan-contracts`, `test:planner-refusal`,
  `scripts/benchmark-classic.mts` (golden path), brief `B-classic-doc`
  (benchmark-test-plan §2). *Not-verified:* real-TTS narration quality (M5).
- **Lane recommendation policy:** classic for narration-led chapters; graphics2d
  for data/charts; slides for quotations; story where an illustrative treatment
  serves a chapter.
- **Fallback policy:** provider narration unavailable → the declared synthetic
  slot (a named degradation in the receipt, never presented as measured voice);
  a fallback render never promotes the evidence state (readiness report §2 law).

### 3.2 `social`

- **Shape:** delivery-profile-led — the workflow is its brief and edit law, not a
  renderer. Delivery via `src/lib/ibismuh/shorts.ts` (9:16, ≤45 s,
  vertical-safe captions, thumb) and `resolveRenderAspect` aspect variants.
- **Brief schema:** `hook`, `beatCards[]`, `captions`, `platformTargets`, `cta`,
  `durationTarget` (≤45 s law), `aspectTargets`.
- **Quality rubric:** hook clarity on a cold viewer; retention structure; caption
  readability at mobile dimensions; pacing density; ending strength.
- **Acceptance suite:** `test:journey-ux`, `test:responsive-layout`,
  `test:typography-scale`, `test:ui-events`. *Not-verified:* the dedicated
  shorts delivery benchmark (roadmap R-8 / M4) — the transform's laws are
  declared, not yet benchmark-receipted.
- **Fallback policy:** crop/caption transform failures are named in the receipt;
  a missing thumb or a duration overflow fails QC rather than shipping quietly.

### 3.3 `explainer`

- **Host lanes:** whiteboard (primary — narration-aware drawing is the identity),
  graphics2d, slides, classic, story.
- **Brief schema:** `learningObjectives[]`, `conceptMap`, `visualTeachingAssignments`,
  `narrationScript`, `durationTarget`.
- **Quality rubric:** concept-to-visual coverage (every concept gets a useful
  visual); explanation clarity; cognitive load; completion law (nothing left
  half-drawn); stroke authenticity.
- **Acceptance suite:** the whiteboard battery set
  (`test:whiteboard-reconstruction-fixtures/-pipeline/-sequencing/-fallback`,
  `test:whiteboard-quality-profile`, `test:whiteboard-quality-assessment`,
  `test:anchors-parity`, `test:whiteboard-trace`), `test:stroke-choreography`,
  `test:compiled-stroke-ir`, `test:p2b-integration` (registered; **CI wiring
  pending — roadmap R-2/M1**), `bench:stroke-choreography`, `test:graphics-design`.
- **Fallback policy:** choreography refusals ride document order per placement
  (the named-receipt law); traced-cap behavior on opted-in assets is the
  recorded R1 note — visible, never silent.

### 3.4 `narrative`

- **Host lanes:** story (primary), character, classic.
- **Brief schema:** `premise`, `characters[]`, `conflict`, `sceneOutline[]`,
  `emotionalArc`, `continuityRefs`.
- **Quality rubric:** character identity persistence; environment continuity;
  shot grammar (Director); art-style coherence; emotional beat landing.
- **Acceptance suite:** `scripts/benchmark-story.mts`,
  `scripts/s47-continuity-benchmark.mts`, `scripts/s51-continuity-benchmark.mts`,
  `scripts/s54-genre-benchmark.mts`, `scripts/benchmark-character.mts`,
  `test:visual-beats`. *Not-verified:* `ai-painted-art` (provider-gated, M5).
- **Fallback policy:** image-provider failure → the declared storyboard-fallback
  modes (`character` contract's mode law), named in the receipt.

### 3.5 `animation`

- **Host lanes:** character (primary), graphics2d, whiteboard, slides.
- **Brief schema:** `styleRules`, `poseFamilies`, `keyframeIntents[]`,
  `movementTiming`, `cameraPlan`.
- **Quality rubric:** movement naturalness; timing; pose continuity; absence of
  static-image substitution; camera comfort.
- **Acceptance suite:** `scripts/benchmark-character.mts`, `scripts/k1-rig-smoke.mts`,
  `scripts/s93-rig-smoke.mts`, `test:graphics-design`, `test:visual-beats`,
  `test:whiteboard-camera-groups`. *Not-verified:* `native-sync` — the
  five-shape mouth swap is the declared current law; the rubric judges whether it
  is acceptable, never pretends it is lip-sync.
- **Fallback policy:** rig path unavailable → declared storyboard fallback with
  the mode named in the receipt.

### 3.6 `islamic-history`

- **Shape:** policy-overlay-led. Host lanes per `LANE_OVERLAY_STAGES`: classic,
  story, character, whiteboard — only where the policy allows.
- **Brief schema:** `historicalTopic`, `sourceRegister[]` (claim confidence),
  `sensitiveSubjectFlags`, `reconstructionLabels`, `citationPolicy`.
- **Quality rubric:** source traceability; uncertainty labels; restricted-subject
  compliance; no invented archival claim; respectful visual treatment.
- **Acceptance suite:** `scripts/s55-acceptance-probe.mts`,
  `scripts/s55-dense-qc-probe.mts` (the five-layer doctrine),
  `src/lib/ibismuh/restricted-subjects.ts` policy, plus the host lane's own
  battery set. Policy substitutions are declared in the receipt, never silent.
- **Provenance law:** a stock clip is **never** presented as archival evidence
  unless its provenance supports the claim (the asset-source contract, §5);
  reconstruction visuals carry reconstruction labels.

### 3.7 `advertisement`

- **Host lanes:** the advertisement engine lane (primary); story/classic via the
  spotlight-ad playbook overlay (the direction grammar — distinct from the lane).
- **Brief schema:** `campaignObjective`, `proposition`, `proof[]` (provenance),
  `brandSystem`, `productShots`, `cta`, `conversionEdit`.
- **Quality rubric:** hook strength on a cold viewer; product accuracy; brand
  consistency; persuasive structure; CTA credibility.
- **Acceptance suite:** `test:advertisement-engine` (15 checks incl. a real
  golden render), `test:playbooks`, `test:playbooks-compositor`,
  `test:playbooks-render`.
- **Fallback policy:** counter/statistic provenance is structural (G1) and must
  be visible in every brief; compositor-lane hosting keeps the playbook grammar.

### 3.8 `podcast`

- **Host lanes:** the podcast engine lane (primary); classic via the podcast
  direction profile (`production-profiles.ts`, `voice-director.ts`).
- **Brief schema:** `audioInput`, `speakerTurns[]`, `transcript`,
  `highlightSelection`, `captionPolicy`.
- **Quality rubric:** speaker identity; transcript/caption accuracy; waveform
  alignment to actual audio; audio clarity; visual variety across turns.
- **Acceptance suite:** `test:podcast-engine` (13 checks incl. a real render),
  `test:voice-director`, `test:tts-contract`, `test:voice-segments`,
  `test:voice-library`. *Not-verified:* real multi-speaker speech quality
  (operator provider decision, M5).
- **Fallback policy:** waveform-absent is a *declared* honesty mode, never a
  silent degradation.

## 4. The production stage lifecycle

Nine persisted stages (the outer lifecycle every workflow recognizes; workflows
may omit, reorder, or add specialist sub-stages):

```
Brief → Direction → Development → Pre-production → Asset production
      → Assembly → Finishing → Quality control → Export
```

A stage record carries: project and organization scope; workflow ID and registry
version; stage ID and status; input/output artifact IDs and hashes; planner or
worker identity; approval requirement and user approval record; retry and
fallback state; error code and human-readable explanation; timestamps and
revision number. Stages are **persisted production state** — resumable,
reviewable, artifact-connected — never progress labels over an opaque job.

Implementation law: reuse the existing durable job system (queue leases with
monotonic tokens, `runRenderJob` family, organization scoping). **No second job
system.** Recommended homes: `src/lib/ibismuh/workflows/{stage-contracts,
stage-state,stage-runner,artifacts}.ts` (inspect for equivalents first).

## 5. Workflow evidence receipts (extends, never replaces)

The lane receipt (the canonical 12-field record, benchmark §4; the capture
protocol, benchmark-test-plan §5) is the base. A **workflow receipt** adds:

- workflow ID + registry version;
- `discipline[]`, `overlay[]`, `deliveryProfile[]` as separate fields;
- per-lane sub-receipts (a multi-lane production keeps each lane's status
  visible — the Director aggregates without hiding per-lane truth);
- the stage ledger reference (§4);
- the asset provenance block — `sourceKind` (stock | uploaded | generated |
  procedural | fallback), provider + provider asset ID, source URL + retrieval
  timestamp, license/provenance status, checksum, semantic match or selection
  reason, visual role, fallback reason — the contract the stock-footage
  milestone implements (additive, provider-neutral, after M2).

Receipts stay commit-addressable under `docs/baselines/`; large media stay CI
artifacts (the §8 receipt law, closing X-3). The evidence state machine is
unchanged: `NOT STARTED → IN PROGRESS → BLOCKED → FALLBACK RENDERED → RENDERED →
MACHINE VERIFIED → AGENT INSPECTED → HUMAN REVIEWED → PRODUCTION APPROVED`.

## 6. Sequencing and UI law

- **First slice:** `documentary` on `classic` (the 90-day order's decision) — it
  exercises the full contract + stage layer on one lane before any expansion.
- **Then:** explainer + the Social/Shorts delivery receipt (M4's first delivery
  benchmark), then advertisement/podcast hardening, then narrative/animation/
  islamic-history expansion contract-first.
- **UI:** one shared production workspace shell (project/workflow, current stage,
  approval state, artifacts, render/QC status, provider/fallback notices,
  preview/export actions, issue panel) with workflow-specific inner surfaces.
  Dense, readable, responsive; primary actions visible. **Not eight duplicated
  applications.** UI is a later milestone — nothing here ships UI.
- **Tests:** the existing `test:journey-ux` / `test:responsive-layout` /
  `test:typography-scale` / `test:ui-events` batteries are extended with
  workflow-specific journey tests, never replaced.

## 7. Forbidden moves (the workflow layer's own list)

- Adding a ninth engine lane for any workflow, or relabeling an overlay/profile
  as a lane.
- Duplicating `lane-contracts.ts`, the queue, the media ledger, the evidence
  framework, or the render kernel.
- Editing `timing.ts` / `beatSceneEvents` to make a workflow demo easier.
- Hiding provider failure behind a successful fallback, or marking anything
  `HUMAN REVIEWED` / `PRODUCTION APPROVED` without the human record.
- Implementing all eight workflows in one pull request; changing rubrics without
  the governing documents and registry version moving together.
- Presenting a stock clip as archival, authentic, or licensed without provenance.
