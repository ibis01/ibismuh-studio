# Whiteboard Workspace — Eight-Page UX Specification

- **Date:** 2026-12-14 · **Milestone:** M0 deliverable (specification only — nothing is built in M0)
- **Purpose:** the production workspace through which a human (or the operator's AI assist) drives a whiteboard project from brief to delivered MP4 — on top of the EXISTING engine: the workflow coordinator (guided/automatic), the durable job queue, the planner/choreography/timing kernel, and the QC pipeline. This spec adds no engine, no clock, no second workflow system.
- **Context note:** PR #97's workflow vertical slice closed unmerged — this specification is the design baseline it informed, not an endorsement of its code. Nothing of the workspace exists on main today; M5 owns the build.
- **Non-goals:** replacing the workflow coordinator; hand-editing plans (plans are generated and fingerprinted); any page that bypasses QC gates or evidence labels.

## 0. Global laws (apply to all eight pages)

1. **One project, one truth:** every page reads project state through the workflow coordinator/store; no page keeps private state that survives navigation.
2. **Stage lifecycle everywhere:** every deliverable on every page shows its stage — `NOT_STARTED → IN_PROGRESS → READY_FOR_REVIEW → APPROVED`, plus `REVISION_REQUESTED` / `BLOCKED` / `FAILED`. Approval is always an explicit human action carrying a required note.
3. **Autosave + revision log:** edits autosave locally first (optimistic), then commit through the coordinator's append-only revision log; every revision is attributable and reversible.
4. **Evidence labels visible:** wherever a claim is shown (QC verdict, sync, parity), its evidence class is shown beside it (`RENDER_VERIFIED`, `HUMAN_REVIEWED`, …). Pages never display an unqualified "done".
5. **Jobs are durable:** anything long-running (render, TTS, ASR) goes through the existing durable job queue with progress, cancel, and receipt links; pages never render finals in-browser.
6. **AI proposes, human approves:** provider-backed drafts arrive as PROPOSAL objects with provenance (model, prompt fingerprint); nothing provider-generated becomes project state without an approval action.
7. **Keyboard + mouse parity:** every primary action has a shortcut; the workspace must be operable without menus.

## 1. Page 1 — Project Hub

- **Purpose:** the landing page: all whiteboard projects, their honest state, and the single action that moves each one forward.
- **Layout:** top bar (workspace switcher, search, "New project"); left filter rail (stage, aspect, owner, blocked); center project grid — each card shows title, stage chip, aspect(s), last evidence label, and a next-action button; right column "needs you" listing items awaiting human approval across projects.
- **Interaction model:** card click → deep-link to the project's current stage page; "needs you" items open the exact approval control; keyboard: `/` search, `N` new project, arrows navigate cards.
- **Data dependencies:** project list + stage states + pending approvals from the coordinator/store; evidence labels from the QC/receipt store.
- **Guardrails:** no rendering actions here; approvals always show what will be invalidated downstream (a scoped-invalidation preview before confirm).

## 2. Page 2 — Brief & Script

- **Purpose:** turn intent into an approved script — the only page where narration text is authored.
- **Layout:** two-pane: left = brief form (audience, tone, duration target, aspect, CTA); right = script editor (scene blocks, each with heading + narration text + duration estimate + ASR word-count hint).
- **Interaction model:** "Draft with AI" creates a PROPOSAL script (deterministic draft engine or provider-backed, labeled with provenance) into a side-by-side diff against the current script; accept = approval + revision-log entry; per-scene word budgets warn when narration exceeds the scene's drawable budget (estimated read-only from the timing kernel's per-character laws).
- **Data dependencies:** brief fields → planner inputs; script → ASR/beat planning downstream.
- **Guardrails:** narration freezes once audio production starts (stage gate); overrides require a revision that re-opens dependent stages — with the invalidation scope shown before confirm.

## 3. Page 3 — Storyboard

- **Purpose:** scene order, per-scene intent, and the visual brief for each scene — before any visual is produced.
- **Layout:** horizontal scene strip (drag to reorder); below, the selected scene's board: intended objects (count-capped per the bounded-plan law), roles (title/card/keyword/figure/fill/annotation), spoken window (from script), and notes.
- **Interaction model:** add/move/split scenes; assign intents; "plan preview" runs the deterministic planner to show what WOULD be scaffolded (an explicitly read-only preview — not a render).
- **Data dependencies:** script scenes; planner scaffold preview; the utilization floor/cap laws report placement warnings early.
- **Guardrails:** storyboard approval gates Page 4; the ≤8-objects guidance is an authoring constraint (warn + assist), never silently truncated (adoption matrix T13).

## 4. Page 4 — Visuals (Canvas Editor)

- **Purpose:** per-scene visual truth: place, adjust, and inspect exactly what will be drawn.
- **Layout:** center canvas (camera-group aware); left rail = element tree (blocks by role); right inspector = selected element properties (position, scale, fill style within the hachure family, hand-relevant notes); bottom strip = compile results filmstrip + the "compile" action producing the fingerprinted stroke-IR summary.
- **Interaction model:** direct manipulation on canvas; snap to golden-ratio guides (0.382/0.618) with a toggleable grid; per-element "how will this draw?" panel showing projected stroke order + draw window (computed from the plan, read-only); upload entry point behind the license wall: uploads declare provenance, line-art inputs trace, photo-class inputs are refused with the documented explanation (until P8 lands).
- **Data dependencies:** compiled stroke IR; choreography plan (read-only projection); asset library (Page 5).
- **Guardrails:** no hand-authoring of stroke order beyond intent hints; edits invalidate downstream stages with a visible scope; the plan fingerprint is shown after every compile (same-commit-same-plan law).

## 5. Page 5 — Assets & Lane Library

- **Purpose:** the licensed material surface: what may enter a project, with its provenance visible.
- **Layout:** left = category tree (whiteboard asset families: hand styles, line-art library, glyph fonts, fills, upload tray); right = asset grid with license badge, source (in-house / library / uploaded), size/aspect, "approved for" tags; detail drawer = full provenance card — the human surface of the registry law in [`third-party-provenance.md`](research/third-party-provenance.md).
- **Interaction model:** search + filter by license posture; the upload flow enforces the declaration step (provenance form + license field + refuse-if-uncertain); favorites/recents; "insert into scene" hands off to Page 4.
- **Guardrails:** no asset can be inserted without a license verdict; line-art uploads are flagged traceable; photo-class flagged refused-until-P8; nothing here bypasses the planner (assets are inputs, not overrides).

## 6. Page 6 — Timing & Choreography

- **Purpose:** make the invisible plan visible — stroke order, draw windows, narration sync — and let humans adjust INTENT, never the clock.
- **Layout:** top = scene timeline (draw windows as bars inside the ASR spoken envelope, micro-pauses marked, pen lifts as ticks); middle = per-block stroke-order lane (choreography output with order numbers); right = intent panel (authored-respect toggle per element, draw-order hints, fill-slot display); bottom = plan fingerprint + gate status (refusal plans surface their diagnostics here).
- **Interaction model:** scrub the timeline via the seek surface proposed in the implementation proposal (P6) — a playback head moves, windows are read-only; order/geometry hints are edited only through the intent panel; "re-plan" regenerates the fingerprinted plan after intent edits; an A/B toggle (document order vs choreography) supports reviewer insight.
- **Data dependencies:** beat-plan + timing outputs (read-only), ASR anchors, plan fingerprint, refusal diagnostics.
- **Guardrails:** this page CANNOT edit durations, gaps, or any timing constant (frozen kernel); every displayed window quotes its evidence class; approval records "plan reviewed" with the fingerprint in the revision log.

## 7. Page 7 — Camera & Composition

- **Purpose:** framing as a first-class reviewable object — including the M8 gate (the title is never cropped).
- **Layout:** center = frame preview with safe-area overlays (title-safe, drift envelope, utilization bands); right = camera-director panel (focus rect list, zoom/travel caps display — 0.4 zoom/s, ≤1.6× — drift policy: intentional, for freeze detection); bottom = per-scene composition checklist derived from the audit gates (title-in-frame, hand-footprint estimate, occlusion estimate) with current values + evidence classes.
- **Interaction model:** drag focus rects in preview (policy validates against the caps and reports violations per the policy table — warn/forbid); "simulate drift" replays the camera path frame-sampled; checklist items link straight to the QC lens receipts after render.
- **Guardrails:** the camera policy table is authoritative — the page edits focus intent, not the policy itself; the title-inclusion law (proposal P4, mission M3) displays as an enforced rule, not a suggestion.

## 8. Page 8 — Audio & Delivery

- **Purpose:** finish the job: voiceover, sync confirmation, render, QC gates, export — with nothing presented as "approved" while a critical issue is open.
- **Layout:** left = audio panel (VO takes via durable TTS jobs, take approval, ASR anchor view, sync-warning chips); center = render console (job list: segment/preview/final with progress, cancel, receipts; artifact links: MP4, ffprobe, QC report, frame extracts); right = gate panel: the 14 QC lenses plus the critical gates M4/M8 as named rows with verdict + evidence class; export section (aspect set, delivery profile).
- **Interaction model:** request render → durable job (progress, cancel); after render, the gate panel activates: each lens shows pass/fail/unmeasured with its receipt link; "request blind review" packages the blind-review harness (≥3 judges, α threshold shown); "declare delivery" is enabled ONLY when: all critical gates pass, no unresolved critical QC failure, and the human checklist (audit Appendix B) has a recorded session; export produces artifacts + a receipt bundle.
- **Guardrails:** the single most important rule of the whole workspace: **a video can never be presented as approved while a critical QC issue or failed gate remains unresolved** — the button simply does not enable. Synthetic-voice caveats (the tail-fade precedent) display as documented, never hidden.

## 9. Acceptance for this spec (when M5 builds it)

- Each page ships behind the stage lifecycle; BROWSER_VERIFIED interaction tests per page; the parity law asserted (preview frames == export frames at sampled times); the guardrail buttons' disabled states covered by tests; no new engine/queue/clock introduced (the architecture checklist runs on every PR).
