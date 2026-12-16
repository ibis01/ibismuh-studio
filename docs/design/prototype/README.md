# Ibismuh Cinematic Studio Prototype

**Branch:** `design/ux-01-cinematic-studio` (design-only; no production code changes)
**Baseline:** `main` @ `00b19bb` · Capability matrix also inspects `integration/wb-complete-engine` @ `6c9c986`
**Status:** UX-01-R complete; UX-02 global platform extension in progress.
**UX-02-FI-A:** eight-lane taxonomy + lane-aware creation/routing delivered (see `specifications/CAPABILITY_MATRIX.md` § "Eight-lane registry").

## Canonical production lanes (eight)

The prototype's single source of truth is `js/ux-02-state.js` (`UxState.LANE_REGISTRY`),
synchronized with the authoritative production contract `src/lib/ibismuh/lane-contracts.ts`
(read-only; **not** modified by this prototype). Exactly EIGHT lanes exist:

| # | Lane id | Label | renderMode | Workspace | Prototype availability |
|---|---------|-------|------------|-----------|------------------------|
| 1 | `classic` | Narration | kenburns | scene-editor | Entry state |
| 2 | `story` | Scene Story | kenburns | scene-editor | Entry state |
| 3 | `whiteboard` | Whiteboard | whiteboard | whiteboard-studio | **Full prototype** |
| 4 | `graphics2d` | 2D Motion Graphics | graphics | graphics-studio | Entry state |
| 5 | `character` | Character Animation | kenburns | scene-editor | Entry state |
| 6 | `slides` | Keynote Slides | slides | production-workspace | Entry state |
| 7 | `advertisement` | Advertisement | graphics | advertisement-studio | Entry state |
| 8 | `podcast` | Podcast | graphics | podcast-studio | Entry state |

Podcast and Advertisement are REAL production lanes (dedicated grammars, planners,
studios, planning routes and engine test harnesses) — not placeholders. Content
purposes (tutorial, explainer, kinetic typography, …) are NOT lanes; they ride on
top of a lane. The prototype treats them as separate `contentPurpose` data.

## What lives here

```
docs/design/prototype/
├── README.md                  ← you are here
├── dashboard.html             ← Page A: main dashboard — eight-lane shortcuts
├── create-production.html     ← Page B: EIGHT-lane selection (responsive)
├── production-brief.html      ← Page C: Whiteboard production brief (1440×900)
├── drawing-studio.html        ← Page D: drawing studio (Whiteboard lane)
├── lane-overview.html         ← shared lane-specific entry state (7 non-Whiteboard lanes)
├── mobile-dashboard.html      ← mobile dashboard — eight-lane shortcuts
├── index.html                 ← prototype overview
├── css/ · js/                 ← tokens, components, page-specific styles & behavior
│   └── js/ux-02-state.js      ← LANE_REGISTRY (eight lanes) + helpers
├── ux-02/                     ← 10 UX-02 pages (dashboard, library, overview, help, …)
├── specifications/            ← capability matrix (eight-lane registry §) + UX-02-FI-A registry
└── validation/                ← browser-tests.py (UX-01 suite) + ux-02-fia-browser-tests.py (20 assertions)
```

## Lane-aware routing (UX-02-FI-A)

- `create-production.html` renders exactly eight canonical lanes (`data-lane`).
- **Whiteboard** → its dedicated brief (`production-brief.html?lane=whiteboard&project=<id>`).
- **Every other lane** → the shared lane overview entry state
  (`lane-overview.html?lane=<id>&project=<id>`), which shows the lane's real identity,
  purpose, engine facts, and honestly marks the full specialized workflow as deferred
  (UX-07). No non-Whiteboard lane ever enters the Whiteboard editor.
- Project ids are stable and unique (`p_` + crypto UUID) — never derived from array length.

## Running the prototype

The prototype is plain static HTML/CSS/JS — no build step, no dependencies.

```bash
git clone --branch design/ux-01-cinematic-studio https://github.com/ibis01/ibismuh-studio.git
cd ibismuh-studio/docs/design/prototype
python3 -m http.server 8080
# Open http://localhost:8080/index.html
```

## Validation status (honest)

- `validation/browser-tests.py` — UX-01 suite (77 assertions), last executed against `cf1b74e`.
- `validation/ux-02-fia-browser-tests.py` — UX-02-FI-A taxonomy/routing suite (20 assertions).
  **NOT EXECUTED** in the delivery sandbox (no persistent browser); run with the exact
  command documented in that file's header.

All prototype interactions use mock data. No prototype action invokes a real generation
API, render, or AI model.
