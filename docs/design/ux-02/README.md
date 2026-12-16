# UX-02 — Global Platform Experience

**Branch:** `design/ux-01-cinematic-studio`
**Status:** UX-02 pages 01–04 built and validated.

## Pages

| # | Page | File | Description |
|---|---|---|---|
| 01 | Refined Dashboard | `ux-02/refined-dashboard.html` | KPI strip, continue-card, 6 format shortcuts, approvals + render queue + usage panels, recent activity grid |
| 02 | Production Library | `ux-02/production-library.html` | Grid/list toggle, 4 filters + archived switch, 12 projects, contextual menu (Rename/Duplicate/Archive/Delete) |
| 03 | Project Overview | `ux-02/project-overview.html` | Hero preview, 7-stage pipeline (Brief → Render) with done/active/outdated/pending/failed states, AI Director side panel |
| 04 | Asset Library | `ux-02/asset-library.html` | 3-pane layout: 9 category sidebar, asset grid with 36 mock assets, contextual inspector, upload modal |

## Running

```bash
cd docs/design/ux-01/prototype
python3 -m http.server 8080
# Open http://localhost:8080/ux-02/refined-dashboard.html
```

## Design system reuse

Each UX-02 page links to the UX-01 shared CSS and JS:
- `../css/tokens.css` + `../css/components.css`
- `../js/icons.js` + `../js/app.js`

## Pages 05–10

The UX-02 specification was cut off at Page 04 (Asset Library). Pages 05–10 are
planned for the next phase after owner acceptance of pages 01–04.

Planned pages (inferred from the platform's existing navigation):
- 05: Voice & Audio Studio
- 06: Approvals Inbox
- 07: Analytics & Insights
- 08: Publish & Channels
- 09: Settings
- 10: Creator Intelligence
