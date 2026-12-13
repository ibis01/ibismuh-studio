# Implementation Report — Simplified Creation, Type-Specific Workflows & Shared Render Experience

> *Relocated from the repository root to `docs/audits/` by the 2026-12-13 documentation audit (see `docs/audits/documentation-audit-2026-12-13.md`) — content unchanged, git history preserved.*

Task: improve the creation-to-render journey so beginners can create videos without
production terminology while experienced creators keep every capability they had.
Every claim below is evidence-backed at the recorded SHA; the four-state honesty
sections (implemented+tested / implemented-not-verified / blocked / not-implemented)
are explicit at the end.

## Repository baseline

| Item | Value |
|---|---|
| Starting SHA | `6d75fe4d5302171454dab591b0ed60928682dae7` (origin/main, clean tree) |
| Implementation SHA | `6775320` (report follows at the next commit) |
| Branch | `main` (local implementation; small reviewable commits per phase) |
| Node / npm | v24.23.0 / 11.21.3 (engines: node ≥24 satisfied) |
| Working tree at implementation | clean (all phase work committed; `.env` and `db/custom.db` are gitignored local artifacts) |
| Baseline checks BEFORE changes | typecheck ✓ · lint ✓ · test:render-cta 14✓ · test:lane-drift 9✓ · test:data-states 16✓ · test:ui-events 7✓ · test:typography-scale ✓ · test:playbook-create-flow 32✓ |

## Six-type flow map (verified at the starting SHA)

Full evidence table: `docs/plans/create-render-journey-map.md` (committed at
bfe8de9). Summary — the six types are declared ONCE in
`src/lib/ibismuh/lane-contracts.ts` (`LANE_CONTRACTS`, :187-318), both surfaces
derive from it, and every journey below was traced in code:

| Type | Creation | Generation service | Persistence | Editor | Render adapter | Job kind |
|---|---|---|---|---|---|---|
| classic (Classic narration) | `/` → view `create` → 5-step guided brief | `runScriptJob` (+ synchronous custom-script path) | Video row (`format=script`) | ProductionWorkspace Director+Inspector | `story-compositor` via `runRenderJob` | render |
| story (Scene story) | same wizard | `runScriptJob` | + `scenes` JSON | all five areas | `story-compositor` | render |
| whiteboard (Whiteboard explainer) | same wizard + optional production-direction playbook | `POST /whiteboard/scaffold` (native $0 planner) | + `whiteboardProject` doc (rev envelope) | WhiteboardStudio (inside Storyboard area) | `runWhiteboardJob` (whiteboard-engine) | whiteboard |
| graphics2d (Motion graphics 2D) | same wizard | `POST /graphics/scaffold` | + `graphicsDoc` (rev envelope) | GraphicsStudio | `runGraphicsJob` (graphics-engine) | graphics |
| character (Character animation) | same wizard + cast select (voice adopted) | `runScriptJob` + native-rig channel | + `characterId` FK | all five areas (+ Cast page rig) | `story-compositor` + native-rig channel | render |
| slides (Keynote slides) | same wizard (no storyboard stage; 9:16 pinned server-side) | `runScriptJob`; deck designed at render | row only | storyboard grid + slide re-roll | `runRenderJob` mode=slides (slides-deck) | render |

Shared across types (verified, unchanged by design): lane registry + UI meta,
`POST /api/videos` creation, Zod admission, tenant scoping, the durable queue
(lease-fenced, boot recovery), tier/credit gates, cancellation, artifact storage
with attempt keys, mp4/export/captions/publish delivery.

## Implementation changes

1. **Phase A** (bfe8de9) — `docs/plans/create-render-journey-map.md`: the flow
   matrix with file:line evidence and the eight verified gaps (G1–G8). No source
   changes.
2. **Phase C pilot** (9aa2f62) — **G1, the wrong-service retry**: a failed
   whiteboard/graphics scaffold retried through `/storyboard` (a paid AI-art job
   on a $0 engine lane; the storyboard route has no engine guard). Fix:
   - NEW `src/lib/ibismuh/engine-retry.ts` — the one dispatch law (pure):
     `engineLaneOf` (closed engine set), `engineDocProbePath`, `engineDocPresent`.
   - `create-view.tsx` — `retryStoryboardLeg`: probes the lane's own GET
     (`project`/`doc` null = not scaffolded); a landed doc satisfies the stage
     (refetch, never re-POST — a re-POST would 409, and `force:true` would
     regenerate OVER the user's edited doc, which never happens); an absent doc
     re-scaffolds with the autopilot's exact DirectionChoice derivation.
   - NEW `scripts/test-engine-retry.mts` (11 checks; registered in `check`).
3. **Phase B** (5e1796d) — creation entry:
   - `bestFor` added to `LANE_UI_META_BASE` (single source; both surfaces
     inherit — the drift pin `test:lane-drift` learned the shared field), the
     six step-0 cards render "Best for: …"; `aria-pressed` + a visible focus
     ring on every card.
   - **G5** — the character card's honest state: picked-with-no-cast renders a
     `role="note"` hint ("…runs as a Scene story") with a one-click "Open Cast".
   - **G4** — the classic lane's empty step 2 now states what it really renders
     (Smart Motion + cover image; no controls the lane can't use).
4. **Phases E+F** (e5f82c0) — editor entry + render experience:
   - **G2** — `workspace-view.tsx`: a failed detail fetch now renders the
     designed `ErrorState` + `RetryButton` (the pending id rides the error; Retry
     re-issues the SAME load); a non-2xx response throws before parsing (it can
     never masquerade as "no project"); a genuine 404 still reads as the honest
     empty state.
   - **G3** — `poll.ts` `RenderStatus` now carries `staleness`;
     `production-workspace.tsx` derives the verdict read-time (no final ⇒ null),
     refetches whenever the content moves (`updatedAt` is the row's clock), and
     renders the non-fresh banner next to the player with a re-render CTA riding
     `renderGateReason` (the ONE gate law — a locked gate shows its unlock
     sentence, never a dead button). No stale MP4 silently poses as current; the
     export/publish 409s are now explained BEFORE they trip.
   - **G6** — the render strip/header badge carry the OBSERVED elapsed time
     (`elapsedSec` from the poll's own ticks; no invented percentage/ETA).
   - **G8** — the library card downloads completed MP4s through the same
     authorized `/api/videos/[id]/mp4?download=1` route (no workspace detour).
   - NEW `scripts/test-journey-ux.mts` (9 checks; registered in `check`).
5. **Phase G** (6775320) — NEW `e2e/create-types.spec.ts` (6 browser tests):
   six honest cards + keyboard operability + `aria-pressed`; the full wizard walk
   creates NOTHING; the character hint; classic-vs-story step 2 content; the
   picker at 390px; the G2 recovery law live (route-intercepted 500 → Retry →
   recovered; 404 → honest empty).

No renderer, planner, queue, schema, or API contract changed. No migration. The
one persistence-adjacent choice — deriving staleness at read time instead of
storing it — follows the server's own law (`render-assembly.ts` computes live,
never stores).

## Adapter verification (each type reaches its correct renderer)

| Type | Adapter reached via | Proof |
|---|---|---|
| classic / story / character / slides | `resolveRenderLane(bodyMode, row.renderMode)` → story branch → `startJob(id,"render")` → `runRenderJob` | unchanged code path; `test:render-cta` 14✓ lockstep; journey unchanged by this task |
| whiteboard | render route engine branch (doc 409 + validator 400) → `startJob(id,"whiteboard")` → `runWhiteboardJob`; wizard scaffold leg → `POST /whiteboard/scaffold`; retry → probe + scaffold via `engine-retry.ts` | `test:engine-retry` 11✓ (dispatch law + probe contract + 409 walls); e2e whiteboard.spec **real scene-preview render** ✓ |
| graphics2d | render route engine branch (doc 409 + preflight wall 400) → `startJob(id,"graphics")` → `runGraphicsJob`; retry law shared with whiteboard | `test:engine-retry` pins both lanes; e2e graphics.spec ✓ |

The retry-dispatch fix is the one place this task touched a generation-service
decision, and it makes the retry MATCH the autopilot instead of diverging from it
(test B pins: the old unconditional `startStoryboard(video.id)` in the retry
branch is gone).

## Verification (commands executed, results captured)

Backend/unit batteries (local, SQLite sandbox DB, no external providers):

```
npm run typecheck        → exit 0
npm run lint             → exit 0 (0 problems)
npm run test:render-cta  → 14 passed
npm run test:lane-drift  → 9 passed (extended for the shared bestFor field)
npm run test:engine-retry→ 11 passed (new)
npm run test:journey-ux  → 9 passed (new)
npm run test:typography-scale → PASS (12px floor holds)
```

Browser (Playwright, live app on a dedicated dev server, real registrations,
real DB writes, one real engine render):

```
npx playwright test create-types         → 6 passed (Desktop Chrome)
npx playwright test premium-ux
  + studio-failure-states                → 12 + 5 passed (incl. keyboard-only
                                            whiteboard loop at desktop AND narrow)
npx playwright test shell-responsive
  + mobile-sweep + studio-preview        → 16 passed, 1 skipped (3 widths)
npx playwright test premium-ux whiteboard.spec graphics.spec pipeline.spec
                                         → 16 passed (incl. a REAL whiteboard
                                            scene-preview render)
```

Full chain and build, executed at the implementation SHA:

```
npm run check  → CHECK_EXIT=0  (typecheck + lint + the full ~70-battery chain
                                incl. lint:budget, restore drill, alert probe)
npm run build  → BUILD_EXIT=0  (standalone production build; / and /studio
                                compiled; middleware wired)
```

The one `✗` visible in the chain log is a failpoint drill's EXPECTED-failure
scenario ("still dead" assertion inside the failpoint battery); the battery and
the chain exited 0.

Environment prerequisites discovered during setup (local, not product defects):
the sandbox shell exports `DATABASE_URL` globally, which overrides `.env` —
services must be started with the repo's own URL; `IBISMUH_STUDIO_AUTH_SECRET` /
`IBISMUH_STUDIO_ENCRYPTION_KEY` auto-provision into `.env` only when `.env`
exists (postinstall's documented local-dev fallback).

## Limitations (the four states)

**Implemented and tested**
- G1 engine-lane retry dispatch (unit + source pins; the engine lanes' real
  scaffold→editor→preview path exercised by e2e including a real render).
- G2 workspace failure honesty (unit pins + live browser test with recovery).
- G3 staleness surfacing (unit pins; the banner's data path is the same GET the
  workspace already polls — the STALE visual state itself needs a post-render
  content edit to appear live, see below).
- G4/G5/G7 creation-entry truth (unit pins + live browser tests).
- G6 elapsed (unit pin; observed rendering exercised by the e2e render).
- G8 library retrieval (unit pins; live download verified via the authorized
  route in the deck already, the card chip rides the identical route).

**Implemented but not independently verified end-to-end**
- The G3 banner in its STALE state was not observed live: producing a genuinely
  stale final requires a completed render followed by a content edit — the
  render itself needs the full ffmpeg pipeline (available — whiteboard e2e
  rendered) plus a scene-revision edit; the verdict computation, client type,
  effect, and banner are source-pinned and the FRESH path renders no banner
  (verified by absence in the e2e workspace loads).
- The /studio surface inherits `bestFor` through the shared base but its dialog
  does not RENDER the new field yet (additive surface; its own lanes' copy is
  honest as-is).

**Blocked by external dependency**
- classic/story/character/slides END-TO-END renders with real providers (image
  generation + TTS) — unchanged scope: the repo's own law keeps AI-provider
  stages out of e2e (pipeline.spec's documented boundary; smoke scripts own
  them). The creation→draft→editor paths for all six types ARE verified; the
  final-render legs for the paid lanes ride the unchanged production path.
- Slides/character full renders likewise need providers; their dispatch,
  gates and geometry laws are pinned by existing batteries (render-cta, lane
  contracts, resolveRenderAspect).

**Not implemented (deliberate, per the strict scope)**
- No new video types, no universal wizard, no universal render payload, no
  editor-internals rewrite, no dashboard/library redesign beyond the single
  retrieval chip, no /studio dialog redesign, no aspect picker in the wizard
  (slides' 9:16 pin is server law and the copy says so), no global save-state
  header (per-surface save states are accurate today), no migration.

## Rollback

Everything lives in five commits on top of the starting SHA; none touch schema,
queue, renderer or API contracts:

```
git revert 6775320 e5f82c0 5e1796d 9aa2f62   # keep bfe8de9 (docs only)
```

- The two new batteries are additive; removing them restores the old `check`
  chain exactly (they are appended, not interleaved).
- `test:lane-drift` gained the shared `bestFor` projection in the SAME commit as
  the field — reverting the field without the pin keeps the chain green.
- No feature flags, no route changes, no persistence changes: a revert is a pure
  source rollback with zero data implications (the DB never moved).
