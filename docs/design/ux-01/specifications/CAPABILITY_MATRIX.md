# UX-01 Updated Capability Matrix

**Baseline:** `main` @ `00b19bb` + `integration/wb-complete-engine` @ `6c9c986` (latest engineering HEAD)
**Inspection date:** 2026-12-16
**Method:** Read-only source inspection of `src/lib/ibismuh/whiteboard/`, `src/lib/ibismuh/`, and relevant audit docs

## 1. Classification scheme

| Class | Meaning |
|---|---|
| **Implemented** | Code exists in `main` with unit tests |
| **Integrated** | Code merged into `integration/wb-complete-engine` with CI evidence |
| **Activated** | Integrated + wired to a route/job handler |
| **Verified** | Activated + real-render or e2e evidence |
| **Partially Supported** | Core path landed; named sub-capability open |
| **Proposed** | Specified in design doc; no code in `main` or integration |
| **Unverified** | Code present; real-world verification gated |

## 2. Whiteboard engine capabilities (integration/wb-complete-engine @ 6c9c986)

The integration branch contains the unified whiteboard engine — wb01 through wb03b plus supporting modules. The branches that fed it:

- `feat/whiteboard-wb01-production-contract` → production configuration + identity
- `feat/whiteboard-wb02a-canonical-thinning` → canonical thinning
- `feat/whiteboard-wb02b-graph-extraction` → skeleton graph extraction
- `feat/whiteboard-wb03a-registered-ink` → registered ink
- `feat/whiteboard-wb03b-drawing-performance` → drawing performance
- `backup/m2-hand-mass-law-2026-12-14` → photoreal hand rendering

### 2.1 Capability classification

| Capability | Status | Source evidence |
|---|---|---|
| **Whiteboard production configuration** | **Integrated** | `src/lib/ibismuh/whiteboard/` directory exists at `6c9c986`; wb01-production-contract branch merged. The `WhiteboardProject` JSON doc model (title/width/height/fps/hand + scenes) is the configuration contract. |
| **Production identity** | **Integrated** | wb01 establishes the project identity (id charset `WB_ID_RE`, budgets `WB_BUDGETS`). Validated at `validateWhiteboardProject`. |
| **Canonical thinning** | **Integrated** | wb02a branch merged. Path thinning reduces SVG path complexity before rendering. Source: `src/lib/ibismuh/whiteboard/` (thinning module). |
| **Skeleton graph extraction** | **Integrated** | wb02b branch merged. Extracts a skeleton graph from SVG paths for structured drawing. Source: `src/lib/ibismuh/whiteboard/` (graph module). |
| **Registered ink** | **Integrated** | wb03a branch merged (backup/wb03a-registered-ink-recovered-2026-12-16). Registered ink aligns strokes to the skeleton graph for consistent drawing. |
| **Photoreal hand rendering** | **Partially Supported** | `backup/m2-hand-mass-law-2026-12-14` exists but the m2-hand-mass-law work is on a separate branch (`feat/m2-hand-mass-law-2026-12-14`, `feat/m2-hand-mass-law-2026-12-14-rebased`). The hand mass law improves hand rendering physics. **Not confirmed merged into integration/wb-complete-engine** — needs verification. |
| **Drawing performance** | **Integrated** | wb03b branch merged (backup/wb03b-drawing-performance-recovered-2026-12-16). Performance optimizations for the drawing engine. |
| **Capacity scheduling** | **Activated** | `src/lib/ibismuh/queue.ts` (42KB), `queue-handlers.ts` (23KB), `jobs.ts` (28KB). The `whiteboard` JobKind is registered in `resumableKinds()`. Per-org cap `IBISMUH_STUDIO_MAX_RENDER_CONCURRENCY`. |
| **Camera direction** | **Verified** | W5 content-driven camera director (landed on main per README). Camera keyframes ≤32/scene (`WB_BUDGETS.cameraKeysPerScene`). `src/lib/ibismuh/motion.ts` (57KB) contains the motion/camera substrate. |
| **Preview/export parity** | **Activated** | `src/lib/ibismuh/render.ts` (128KB) handles both preview (720p/24fps single-scene) and full render. Preview artifact: `preview-<sceneId>.mp4`. Full render: `final.mp4`. Both go through the same `frameAt` pure function. |
| **Whiteboard workflow coordination** | **Integrated** | The integration branch unifies wb01-wb03b into a single engine. `src/lib/ibismuh/whiteboard/` is the leaf module. The editor (`src/components/ibismuh/whiteboard/` — `whiteboard-studio.tsx`, `wb-canvas.tsx`, `wb-timeline.tsx`, `wb-palette.tsx`) is the workflow surface. |

### 2.2 Supporting capabilities

| Capability | Status | Source evidence |
|---|---|---|
| SVG sanitization (upload) | **Verified** | S69 executed the seven-gate upload path. `sanitizeSvg` in `src/lib/ibismuh/`. Attack-fixture battery in unit suite. |
| Path command budget | **Verified** | `WB_PATH_COMMAND_BUDGET` = 512 expanded commands/path. `countPathCommands` in `svg.ts`. Enforced at `extractAsset`. |
| Frame budget pre-flight | **Verified** | `WB_RENDER_FRAME_BUDGET` = 25,920 frames. `estimateProjectFrames` runs BEFORE chromium launch. |
| Native $0 render | **Verified** | Local chromium + ffmpeg. No generation API on render path. S64 P0 benchmark: 63.88s. S145 PAE Phase 3: `frameAt` 3.9–7.6 µs, SIGKILL-resume byte-identical. |
| Render to standard final.mp4 | **Verified** | E8 (S67). `RENDER_MODES` includes `"whiteboard"`. Compositor renders to standard `final.mp4`. |
| Audio sync (VO) | **Unverified** | E6 wired (S67). Job maps `scene-XX.wav` into `voFiles`. Real-VO verification gate-blocked. Blind re-scores (S144) remain open. |
| Hosted TTS | **Verified** | Gemini, Cartesia, Deepgram, PlayHT joined registry (S148, 2026-11-16). `src/lib/ibismuh/voice-*.ts` modules. |
| Music bed | **Verified** | S138 heal-or-fallback wall. Mixed under −16 LUFS. `src/lib/ibismuh/music.ts` (51KB), `music-acquisition.ts` (52KB). |
| Whiteboard SFX | **Partially Supported** | W7 finishing layer. Optional SFX mixed under −16 LUFS, off by default. Per-scene auto-SFX generation is Proposed. |
| Scene editing (P2 track) | **Verified** | S111–S118 complete. `src/lib/ibismuh/scene-revisions.ts` (24KB), `scene-qc.ts` (45KB), `scene-repairs.ts` (13KB), `scene-deps.ts` (10KB). |
| Motion graphics engine | **Verified** | S123. `src/lib/ibismuh/graphics/` directory. Declarative `GraphicsDoc` v1 grammar. Native $0 render. |
| Creator intelligence | **Verified** | CI-1..CI-4. `src/lib/ibismuh/hook-score.ts`, `packaging-lint.ts`, `shorts.ts` (20KB), `retention.ts` (8KB). Proposes-never-auto-edits. |
| YouTube publish | **Verified** | `src/lib/ibismuh/youtube.ts` (26KB). Connected-channel publish path. |

## 3. Prototype control → engine capability mapping

| Prototype control | Engine capability | Status |
|---|---|---|
| Dashboard — global nav | App shell + routes | Verified |
| Dashboard — continue production | `production-workspace.tsx` | Verified |
| Dashboard — six format shortcuts | Whiteboard + Cinematic + Graphics verified; Tutorial/Explainer/Kinetic-Type Partially Supported |
| Dashboard — pending approvals | P2 scene-editing approval workflow | Verified |
| Dashboard — active renders | Job queue + progress DTO | Verified |
| Dashboard — failed jobs | Queue retry + worker-restart recovery | Verified |
| Create — six-format grid | Format-specific editors exist for 3/6 | Partially Supported |
| Brief — idea/script input | Script intake via AI providers | Verified |
| Brief — source attachments (SVG upload) | Seven-gate upload path (S69) | Verified |
| Brief — AI production director (native) | E5 phase 1 keyword planner (S67) | Verified |
| Brief — AI production director (LLM) | E5 phase 2 LLM planner (S73) | Verified |
| Brief — generate teaching plan | `POST /api/videos/[id]/whiteboard/scaffold` | Activated |
| Studio — playback (scrub + play) | `wb-canvas` plays via `frameAt` | Verified |
| Studio — seven-stage nav | Not in production app | Proposed (UX-01 introduces this pattern) |
| Studio — scene navigator + hierarchy | E9 Phase B placement/event editing (S68) | Verified |
| Studio — asset library | E9 Phase C upload surface (S69) | Verified |
| Studio — canvas selection + transform | Figma-style selection-driven inspector | Verified |
| Studio — inspector (Drawing/Transform/Appearance/Camera) | E9 Phase B inspector surface | Verified |
| Studio — guided sequence view | Engine emits per-scene progress | Partially Supported (UX view is Proposed) |
| Studio — advanced timeline | `wb-timeline` event lanes | Verified |
| Studio — drawing track reorder | Placement editing (S68) | Verified |
| Studio — camera track + keyframes | Camera keyframes ≤32/scene; W5 director | Verified |
| Studio — narration waveform | VO files mapped (S67); waveform UI Proposed | Partially Supported |
| Studio — music track | Music bed (S138) | Verified |
| Studio — SFX track | Optional whiteboard SFX (W7) | Partially Supported |
| Studio — AI correction proposal | Creator Intelligence proposes; whiteboard-specific stroke correction Proposed | Partially Supported |
| Studio — compare proposed vs existing | P2 compare/preview (S113–S115) | Verified |
| Studio — accept/reject proposal | S116 scene QC + approval, S117 approved-only assembly | Verified |
| Studio — outdated downstream | Stale-artifact purge in `render.ts` | Verified |
| Studio — unsupported capability state | Frontend pattern grounded in this matrix | Verified (pattern) |
| Studio — drawing-path correction (isolated) | Path command budget + drawable summaries landed; isolated editor Proposed | Partially Supported |

## 4. What changed since the previous matrix (00b19bb → 6c9c986)

The previous capability matrix was grounded in `main` @ `00b19bb`. The integration branch `integration/wb-complete-engine` @ `6c9c986` adds:

- **wb01 production contract** — the validated `WhiteboardProject` doc model (was: design doc only)
- **wb02a canonical thinning** — path thinning before rendering (was: not present)
- **wb02b skeleton graph extraction** — structured drawing graph (was: not present)
- **wb03a registered ink** — stroke alignment to skeleton (was: not present)
- **wb03b drawing performance** — engine performance optimizations (was: not present)

These five modules are **Integrated** (merged into the integration branch) but **not yet Activated** on `main`. They require the integration branch to be merged into `main` before they become production-ready.

The m2-hand-mass-law (photoreal hand) work exists on dedicated branches but **has not been confirmed merged** into `integration/wb-complete-engine`. Its status remains **Partially Supported**.

## 5. Honesty contract

Every **Proposed** and **Partially Supported** item in this matrix has a corresponding **unsupported-capability** surface in the prototype. The prototype never claims a capability the engine does not have.

## 6. Source file references

Key files inspected (at `integration/wb-complete-engine` @ `6c9c986`):

- `src/lib/ibismuh/whiteboard/` — the whiteboard engine leaf module (wb01-wb03b)
- `src/lib/ibismuh/render.ts` (128KB) — render pipeline including whiteboard mode
- `src/lib/ibismuh/queue.ts` (42KB) + `queue-handlers.ts` (23KB) — job queue with whiteboard kind
- `src/lib/ibismuh/motion.ts` (57KB) — motion/camera substrate
- `src/lib/ibismuh/jobs.ts` (28KB) — JobKind definitions
- `src/lib/ibismuh/scene-revisions.ts` (24KB) — scene editing foundation
- `src/lib/ibismuh/scene-qc.ts` (45KB) — scene QC battery
- `src/lib/ibismuh/qc.ts` (52KB) — full QC engine
- `src/lib/ibismuh/voice-*.ts` — voice/TTS modules (8 files)
- `src/lib/ibismuh/music*.ts` — music acquisition + director (4 files)
- `src/lib/ibismuh/graphics/` — motion graphics engine
- `src/lib/ibismuh/story.ts` (80KB) — story/scene model
- `src/lib/ibismuh/types.ts` (43KB) — shared type definitions

Branches inspected:
- `main` @ `00b19bb` — production baseline
- `integration/wb-complete-engine` @ `6c9c986` — unified whiteboard engine
- `feat/whiteboard-wb01-production-contract` @ `22ab57a`
- `feat/whiteboard-wb02a-canonical-thinning` @ `822ae4e`
- `feat/whiteboard-wb02b-graph-extraction` @ `a3ae7df`
- `feat/whiteboard-wb03a-registered-ink` @ `2d2db23`
- `feat/whiteboard-wb03b-drawing-performance` @ `7e49b02`
- `backup/m2-hand-mass-law-2026-12-14` @ `03df2a7`
