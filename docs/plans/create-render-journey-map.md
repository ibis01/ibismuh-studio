# Six-Type Flow Map — Creation-to-Render Journey (verified at 6d75fe4)

Phase A deliverable of the "Simplified Creation, Type-Specific Workflows & Shared
Render Experience" task. Every claim below was verified against the actual source
at the recorded SHA; evidence is `file:line`. Anything that could not be verified
in code is labeled UNVERIFIED.

## 1. The six verified video types

Single source: `src/lib/ibismuh/lane-contracts.ts` (`LANE_ORDER` :178-185,
`LANE_CONTRACTS` :187-318). Both surfaces derive from it (`video-lanes.ts` for
`/`, `studio-lanes.ts` for `/studio`; drift pinned by `test:lane-drift`).

| # | Type id | UI name | format / renderMode | queueJobKind | Renderer truth |
|---|---------|---------|--------------------|--------------|----------------|
| 1 | `classic` | Classic narration | script / kenburns | render | `story-compositor` |
| 2 | `story` | Scene story | story / kenburns | render | `story-compositor` |
| 3 | `whiteboard` | Whiteboard explainer | story / whiteboard | whiteboard | `whiteboard-engine` |
| 4 | `graphics2d` | Motion graphics (2D) | story / graphics | graphics | `graphics-engine` |
| 5 | `character` | Character animation | story / kenburns (+characterId) | render | `story-compositor` + native-rig channel |
| 6 | `slides` | Keynote slides | story / slides (9:16 pinned) | render | `slides-deck` (+ kinetic clips) |

## 2. Per-type journey matrix

Evidence keys: CV = `src/components/ibismuh/views/create-view.tsx`,
PW = `src/components/ibismuh/production-workspace.tsx`,
VJ = `src/lib/ibismuh/video-jobs.ts`,
RR = `src/app/api/videos/[id]/render/route.ts`.

| Field | classic | story | whiteboard | graphics2d | character | slides |
|---|---|---|---|---|---|---|
| Entry route | `/` → view `create` → `CreateView` (5-step guided brief, CV:90-96,363); `/studio` dialog is the additive preview surface | same | same | same | same | same |
| Required inputs | topic (≤300, API :70-74) | topic | topic | topic | topic | topic |
| Optional inputs | own script (classic-only, analyze+approve gate, API :93-108), niche/tone/length/voice/speed/thumbStyle, music/motion/transition (CV:830-889) | same minus own-script | + production direction playbook (CV:1827-1834, scaffold body CV:263-271) | same | + cast character (`characterId`, adopts voice CV:796-801) | (aspect pinned server-side, `lane-contracts.ts:426-433`) |
| Generation service | `runScriptJob` via `startJob(id,"script")` (API :345-350) | same | `POST /whiteboard/scaffold` — native rule-table planner, $0 (scaffold route :38) | `POST /graphics/scaffold` (mirrored) | `runScriptJob` + native-rig channel at render | `runScriptJob`; deck designed at render |
| Persistence | Video row (format/renderMode columns), `script` column | + `scenes` JSON | + `whiteboardProject` doc, rev envelope | + `graphicsDoc` doc, rev envelope | + `characterId` FK | row only |
| Draft creation | POST /api/videos → 202 + script job; custom script → synchronous `scripted` (API :292-328) | same | same, then scaffold call after script lands (CV:1195-1213) | same | same | same (storyboard stage skipped, CV:1191-1193) |
| Editor | ProductionWorkspace — Director+Inspector only (PW:5172-5189) | all five areas | WhiteboardStudio inside Storyboard area (PW:4712-4724) | GraphicsStudio inside Storyboard area (PW:4725-4737) | all five areas; rig lives on Cast page | storyboard grid + slide re-roll (PW:2153-2281) |
| Preview | final MP4 only | scene preview (`sceneIndex`), first-N `preview.mp4` (RR:378-391) | `whiteboard/preview-<sceneId>.mp4` 720p/24fps (VJ:2353-2401) | labelled draft MP4s + client canvas (graphics/render route :18-37) | same as story | slide PNG tiles (`slide.pngUrl`) |
| Render dispatch | `resolveRenderLane` → story branch (RR:201-207, render-lane.ts:79-103) | same | engine branch: doc 409 + validator 400 → `startJob(id,"whiteboard")` (RR:218-242) | engine branch: doc 409 + preflight wall 400 → `startJob(id,"graphics")` (RR:254-279) | story branch + rig fetch (VJ:1279-1284) | story branch with slides bypass (RR:293) |
| Job lifecycle | pending→running→done/failed/interrupted/cancelled; lease-fenced writes; boot recovery (jobs.ts:68, queue.ts) | same | `whiteboard` kind, attempts 2, $0 | `graphics` kind, attempts 2, $0 | `render` kind | `render` kind, daily quota applies |
| Retry | re-POST /render (new idempotency key via `updatedAt` epoch, RR:490-498); queue retry backoff while attempts<2 (queue.ts:801-824) | same | same + studio re-render buttons | same | same | same |
| Cancellation | POST /api/videos/[id]/cancel → `cancelRequested` → cooperative `JobCancelledError` (cancel route :13-26) | same | same | same | same | same |
| Artifact | `<videoId>/final.mp4` + `subtitles.srt`, lease-fenced attempt keys `<videoId>/.attempts/<leaseToken>/` (render.ts:1763-1784) | same | + per-scene `whiteboard/scene-N.mp4` | + per-scene `graphics/scene-N.mp4` | + scene rig clips | final (9:16 deck) |
| Provenance | RenderManifest + live `renderStaleness` (render-assembly.ts:476-494); export/publish 409 on stale | same | manifest with boardModes/narrationAlignment (VJ:2484-2517) | manifest (VJ:2790-2805) | story manifest | manifest |
| Delivery | mp4 Range streaming / s3 302 presigned (mp4 route), export ZIP with QC+staleness gates (export route), captions SRT/VTT, YouTube publish, 9:16 short | same | same | same | same | same |
| Billing | tier quota on admission (tier-limits.ts:60-64), credit spend on success only (VJ:1509-1531) | same | $0 — no credit gate (RR:248-252) | $0 + preflight wall | story billing | story billing |

## 3. What is genuinely shared vs type-specific

Shared (verified):
- Lane registry + UI meta (`lane-contracts.ts`) — both surfaces derive.
- Creation API (`POST /api/videos`), Zod admission, tenant scoping, job queue,
  billing/quota gates, cancel, artifact storage, mp4/export/captions/publish.
- The guided brief wizard (one form, branching on format/renderMode/character).
- ProductionWorkspace shell + render deck + Render & Ship CTA lockstep law
  (`render-cta.ts`, pinned by `test:render-cta-lockstep`).

Type-specific (must remain separate):
- Engine docs (`whiteboardProject`, `graphicsDoc`) + their studios + scaffold
  services + validators/preflight walls.
- Storyboard art vs deck design vs rig channel; stage lists per type.
- Slides 9:16 pin; engine-lane $0 billing; character cast adoption.

## 4. Verified UX gaps (the implementation targets)

| # | Gap | Evidence | Severity |
|---|-----|----------|----------|
| G1 | Engine-lane scaffold retry dispatches the WRONG generation service: `resumeStage("storyboard")` always calls `startStoryboard` (paid AI art on a $0 engine lane; the storyboard route has no engine guard) | CV:1309-1317 vs CV:1195-1213; storyboard/route.ts (no renderMode guard) | high |
| G2 | A failed workspace detail fetch presents as "No project open" (false-empty, no retry) | workspace-view.tsx:47-49,110-138 | high |
| G3 | Render staleness verdict is computed and returned by GET /render but no client type/UI consumes it — an edited-after-render video silently shows its old MP4 | poll.ts:20-28 vs RR:64-77; grep: no `staleness` consumer in src/components | high |
| G4 | Classic step 2 ("Shape & tone") renders only a heading — an empty step | CV:1755-1841 | medium |
| G5 | Selecting "Character animation" with no cast member is indistinguishable from Scene story (no hint, no path to Cast) | CV:1526-1537, cast fetch :592-611 | medium |
| G6 | No elapsed-time indication while rendering (mission 8 asks for it "where available") | PW:4901-4911 shows label+counts only | low |
| G7 | Type cards lack the mission's "Best for" line | LANE_UI_META_BASE (lane-contracts.ts:111-140) has title/desc/icon only | medium |
| G8 | Library cards offer no direct retrieval for completed videos (must open the workspace first) | library-view.tsx:194-233 (click → workspace only) | low |

## 5. Implementation plan (phases B–G, small reviewable commits)

- **B — Creation entry foundation**: add `bestFor` to `LANE_UI_META_BASE` (single
  source; both surfaces inherit); render it on the step-0 cards; visible
  selected/focus states on cards (`aria-pressed`); character-card cast hint (G5)
  with a link to the Cast view.
- **C — Pilot (whiteboard)**: fix G1 (engine-lane retry dispatch: probe doc via
  GET, scaffold only when absent, preserve the chosen direction; never
  force-regenerate). Unit battery pinning the dispatch law + registered in
  `check`. Whiteboard is the pilot because its whole path is provider-free
  ($0 scaffold → studio editor → $0 native render).
- **D — Remaining five types**: classic step-2 honest render-style card (G4);
  verify story/graphics2d/character/slides flows route through their correct
  services (tests from C cover the dispatch law for both engine lanes;
  character rides G5's hint; slides copy verified).
- **E — Shared editor entry**: fix G2 (retryable error state in
  workspace-view.tsx, preserving the selected project; same law the /studio
  surface already pins in e2e).
- **F — Shared render experience**: surface staleness honestly (G3: extend
  `RenderStatus`, "edited since render" banner + re-render CTA in the deck,
  pinned by the lockstep battery); observed elapsed time (G6); library
  download affordance for completed videos (G8).
- **G — Validation**: typecheck, lint, targeted batteries, production build,
  Playwright subset (responsive + keyboard + creation), honest report.

Out-of-scope items observed but NOT implemented (future opportunities): global
workspace save-state header; /studio dialog character-as-entity creation;
`queueStats` comment references a nonexistent `/api/status` route;
`RENDER_MICRO_PER_SEC` pricing placeholder.
