# Ibismuh Studio — Whiteboard Parity Programme: status report

**Scope:** what landed on `main` in the whiteboard parity push (the semantic
groups layer, the element behaviour compiler, the timeline edit model, the
authored draw maps, the scene recipe templates, their routes, stores,
batteries and CI wiring), mapped against the quality-engineering programme's
phase list — with the honest status of each phase.

**The anchor research (December 2026):**

- VideoScribe's per-element model is three stages — an **entrance** (drawn /
  moved in / faded in / none), an **emphasis** (pulse / shake / spin / …)
  that runs after the entrance, and an **exit** (move-off / …) after the
  emphasis — configured per element on the timeline (blog.videoscribe.co,
  "Using Emphasis and Exit Animations in VideoScribe").
- Doodly's differentiator is the **draw-path editor for imported images**
  (point-and-click stroke paths) plus a base asset library and local
  rendering (pexo.ai, "Doodly vs VideoScribe", 2026).
- Neither product's value is a renderer: both ride standard video pipelines.
  The parity gaps are **authoring depth** (per-element behaviours, draw-path
  control for imports) and **composition depth** (semantic clusters,
  one-op templates).

**The standing decision (unchanged):** the Chromium + FFmpeg deterministic
frame-plan engine stays. Nothing in this push touches `render.ts`, the
scheduler, or the queue — every new module compiles INTO the existing
grammar (ordinary placements, ordinary `move_object`/`draw_path` events,
ordinary library registrations), which is why preview/export parity holds
by construction for all of it.

---

## Phase status

| Programme phase | Status | Evidence & notes |
| --- | --- | --- |
| Phase 0 — forensic audit | **complete (engine layers)** | The pre-push study read the document model (`storyboard.ts`), the scheduler seam (`scheduleScene`, `eventClaimKey`, `placementAt`), compounds/groups/recipes/profiles, upload gates, asset store, catalog manifest, and the routes. Findings: the engine already carries compounds, choreography receipts, profiles, camera policies, trace pipelines; the real gaps were semantic metadata, imported-art draw maps, per-element behaviours, timeline controls, one-op templates, and domain asset breadth. The studio components (`whiteboard-studio.tsx`, `wb-canvas.tsx`) were read but deliberately NOT modified in this push (see Limitations). |
| Phase 1 — benchmark & quality gate | **blocked by environment (this session)** | This session has no Chromium/FFmpeg app runtime; no MP4s or frame samples were produced here. The repo's own `npm run whiteboard:e2-sample` and the QC battery remain the artifact path for the operator. **No visual-rubric score is claimed anywhere in this push.** The 5-benchmark suite definition in the programme is the follow-up's first task. |
| Phase 2 — semantic composition layer | **complete** | `semantic-groups.ts` (role/importance/beatId/anchor/bounds/continuityPolicy, closed vocabularies, the member law, the binding law, setter verbs, the beat read, the repair op, the group-op seam) + `storyboard.ts` validator reads + `groups.ts` delete/ungroup cleanup (drop/unbind atomicity). |
| Phase 2b — Smart Draw authoring | **complete (engine + store + route)** | `path-authoring/draw-map.ts` (order/reverse/split/hide, the cover law, the closed-stroke split law, exact boundary math across M/L/H/V/C/S/Q/T/A/Z) + `draw-map-store.ts` (pristine-bytes-plus-graph persistence, corrupt maps degrade honestly) + `asset-store.ts` load-time derivation (preview ≡ load ≡ render) + `asset/[assetId]/draw-map/route.ts` (GET/PUT/DELETE, uploads-only scope). Merge is refused by design (the W3 one-stroke law). The visual hand-route preview editor is UI work (named below). |
| Phase 3 — one-op scene templates | **complete (engine + gate)** | `scene-recipes.ts`: 8 board templates over the EXISTING library (stakeholder map, process lane, journey board, comparison split, timeline milestones, the farm-system compound board, instruction board, cycle board), the cluster law (members = exactly what landed, in draw order; compound-only clusters bind, mixed stay unbound), the derive laws (instance namespace, primitive auto-numbering, explicit ids win), the tolerant origin, fail-closed budget/collision/shape refusals, and `assertSceneRecipeRegistry` riding the catalog manifest's dead-end gate. |
| Phase 4 — timeline & editor UX | **complete (pure model); UI pending** | `timeline-edit.ts`: snap targets (schedule edges + word anchors + boundary + grid), nearest-in-tolerance snapping, one-event retime with the MIN_BAR_MS floor, ripple with locked-hold, batch duration with named refusals, the one-hand-law overlap warner. The canvas/timeline components were not modified in this push. |
| Phase 5 — behaviour compiler | **complete (engine + route)** | `behaviours.ts` (closed vocabularies, the ink-window guards, the honest fade/erase contract, the entrance re-seat seam) + `behaviours/route.ts` (compile-and-stamp: read → compile against the render's own schedule → write explicit senior events → re-seat → validate → rev-check → save → invalidate). |
| Phase 6 — handwriting quality | **not started (pre-existing engine covered)** | The existing glyph/text-draw pipeline already carries letterforms + word timing. No new work here; unchanged. |
| Phase 7 — camera director & narrative sync | **not started (pre-existing engine covered)** | camera-director.ts already carries focus-rect framing, policies, drift/breath. The semantic layer now exposes `groupsForBeat` + declared bounds/anchors as the DIRECTOR's inputs — wiring them into the director is follow-up. |
| Phase 9 — render & production integration | **untouched by design** | No auth/tenancy/queue/storage/QC/billing files changed. The new routes ride `requireUser` + tenant scope + the engine validator + `invalidateRenderedArtifacts`, exactly like the choreography route they mirror. |
| Phase 10 — quality acceptance | **partial (test evidence only)** | Typecheck: clean (`tsc --noEmit`, zero errors). Lint: clean. Tests: 5 parity batteries (semantic-groups 17, behaviours 15, timeline-edit 15, path-authoring 17, scene-recipes 20 = 84 checks) all green and wired into `npm run check`, plus the pre-existing whiteboard suites re-run green (compounds 55, recipes 10, narrative 41, placement 27, multipick 16, drawable-ir 21, plan-contracts 19, catalog 31, draw-timeline). Rendered artifacts: none this session (environment); the parity claim is deliberately NOT made. |
| Domain asset expansion (S-PAK-5) | **queued (authored in an earlier session, lost to an environment recycle)** | The 10 infrastructure stroke assets, 6 domain compounds, their narration picks, the red-accent profile, and the catalog band receipt were battery-pinned locally but never pushed; they ride the next push as one unit. |

---

## What landed (the commit series)

| Commit | Content |
| --- | --- |
| `2e751a5` | `draw-map.ts` + `timeline-edit.ts` (the pure authoring engines) |
| `8f79d59` | `semantic-groups.ts` + `behaviours.ts` (the composition + stage layers) |
| `a4d33c7` | `storyboard.ts` validator integration (semanticGroups / behaviours / timelineLocks, absent = byte-identical) |
| `36008ab` | the behaviour compile-and-stamp route |
| `d038711` | `groups.ts` delete/ungroup semantic cleanup |
| `7f94c31` | the three parity batteries |
| `472bd52` + `d3ca02f` + `9bddc3b` | the draw-map persistence (store + route + load-time derivation; `drawMapPathIds` into the pure module) |
| `556c477` + `24f91e0` | the path-authoring battery + the four-battery CI wiring |
| `e3cac0c` | the dependency-range repair (three transcription typos the wiring commit introduced — fresh clones could not install; the fix restores the baseline's exact ranges, verified section by section) |
| `d4f5619` + `b49cc31` + `e117280` | the scene-recipes composition layer (module + battery + the manifest dead-end gate) |
| **this commit** | the five-battery CI wiring + this document |

**Engineering notes (the honest history):** the programme spanned several
environment recycles; several early commits' messages promised files their
payload did not carry (the batteries, the wiring, the store's pure-module
import). Each promise was completed by a follow-up commit NAMING the repair
— the table above is the receipt trail. One commit (`d3ca02f`) left a brief
red typecheck window (its store imported `drawMapPathIds` before the pure
module carried it), closed by `472bd52` and called out in both messages;
one commit (`24f91e0`) introduced three dependency typos that broke fresh
clones, repaired by `e3cac0c`. Every commit's message states exactly what
its payload carries; every claim above cites a battery or a file.

## Security notes

- The draw map is validated against the PRISTINE fragment's own path ids
  (the cover law) before any save; the derived fragment re-passes the
  loadLibrary gates every built-in rides. The map never injects markup —
  it only reorders/splits/hides EXISTING elements of a sanitized fragment.
- The routes keep the house gates: `requireUser`, tenant scope,
  upload-scoped asset existence (draw maps cannot author built-ins),
  validator-gated saves, render invalidation.
- No new env, no new dependency, no network surface added.

## Known limitations (the honest list)

1. **No rendered artifacts from this session.** The benchmark baseline
   (Phase 1) and every visual-rubric score remain OPEN. Nothing in this
   push claims visual parity.
2. **The editor UI was not modified.** The semantic-group setters, the
   draw-map graph editor, the behaviour pickers, the recipe picker, and
   the timeline drag handles exist as pure models + routes; the studio
   components still need the surfaces — deliberately, so the UI is built
   against tested verbs rather than the reverse.
3. **Merge strokes is refused** (the W3 one-stroke law) — Doodly-style
   fusion would produce multi-subpath paths the validator (correctly)
   rejects.
4. **Enter/exit "fade" compile to unsupported-with-reason** (the engine's
   opacity lane is the traced completion fade; a general per-element fade
   is a named future slice). Exit "erase" rides the board policy.
5. **Easing is advisory v1** — every compiled motion rides the engine's
   single easeInOut law; the field records intent.
6. **Label-collision and arrow-routing layout helpers** are not in this
   push. **Camera wiring to `groupsForBeat`** is follow-up.
7. **The domain asset expansion (S-PAK-5) is queued**, not landed — see
   the phase table.

## Recommended next step

Build the Phase 1 benchmark harness next (the five projects, the render
drill, the rubric), because every remaining phase's "done" is defined
against it — then wire the editor surfaces to the verbs this push landed,
and ride the queued S-PAK-5 unit behind them.
