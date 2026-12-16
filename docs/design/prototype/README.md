# Ibismuh Cinematic Studio — Prototype

**Branch:** `design/ux-01-cinematic-studio` (design-only; no production code changes)
**Baseline:** `main` @ `00b19bb` · Capability matrix inspects `integration/wb-complete-engine` @ `6c9c986`

## What lives here

This is the consolidated prototype directory. All HTML, CSS, JavaScript,
specs, and validation files live under one tree. A fresh clone launches
without archive extraction or copying files between directories.

```
docs/design/prototype/
├── index.html                 ← prototype entry point (links to everything)
├── dashboard.html             ← main dashboard (1440×900)
├── create-production.html     ← six engine lane selection (1440×900)
├── production-brief.html      ← whiteboard brief (1440×900)
├── drawing-studio.html        ← drawing studio (1440×900 + 3440×1440)
├── mobile-dashboard.html      ← mobile dashboard (390×844)
├── mobile-review.html         ← mobile production review (390×844)
├── css/                       ← tokens, components, page-specific styles
│   ├── tokens.css             ← design tokens + WCAG AA + light theme
│   ├── components.css         ← shared UI components
│   ├── ux-02.css              ← UX-02 shared styles + [inert] support
│   ├── pages/                 ← page-specific CSS (extracted from HTML)
│   └── ux-02-pages/           ← UX-02 page-specific CSS
├── js/                        ← icons, app, page-specific behavior
│   ├── icons.js               ← Lucide icon helper
│   ├── app.js                 ← shared app behavior (toast, navigate, shortcuts)
│   ├── ux-02-state.js         ← shared mock state (projects, jobs, notifications, providers, settings)
│   ├── ux-02-app.js           ← UX-02 page behavior (modal accessibility, theme toggle, onboarding)
│   ├── pages/                 ← page-specific JS (extracted from HTML)
│   └── ux-02-pages/           ← UX-02 page-specific JS
├── ux-02/                     ← UX-02 global platform pages (10)
│   ├── refined-dashboard.html ← Page 01
│   ├── production-library.html← Page 02
│   ├── project-overview.html  ← Page 03
│   ├── asset-library.html     ← Page 04
│   ├── render-center.html     ← Page 05
│   ├── activity-center.html   ← Page 06
│   ├── settings.html          ← Page 07
│   ├── providers.html         ← Page 08
│   ├── usage-billing.html     ← Page 09
│   └── help.html              ← Page 10
├── specs/                     ← HTML spec documents
├── specifications/            ← Markdown specs (capability matrix)
└── validation/                ← browser test receipts
```

## Running the prototype

The prototype is plain static HTML/CSS/JS — no build step, no dependencies.

```bash
# From the repository root:
cd docs/design/prototype
python3 -m http.server 8080
# Open http://localhost:8080/index.html
```

UX-02 pages:
```bash
# Open http://localhost:8080/ux-02/refined-dashboard.html
```

## Canonical engine lanes

The six engine lanes are aligned with `lane-contracts.ts` @ `6c9c986`:

| Lane id | Label | Render mode |
|---|---|---|
| `classic` | Narration | `kenburns` |
| `story` | Ken Burns | `kenburns` |
| `whiteboard` | Whiteboard | `whiteboard` |
| `graphics2d` | 2D Motion Graphics | `graphics` |
| `character` | Character Animation | `kenburns` |
| `slides` | Keynote Slides | `slides` |

Content purposes (tutorial, explainer, kinetic typography) are distinct
from engine lanes — they ride on top of the six lanes.

## 7-stage Whiteboard workflow

1. Production brief
2. Script and teaching plan
3. Visual storyboard
4. Drawing studio
5. Voice and sound
6. Review and quality control
7. Render and delivery

## Browser tests

```bash
cd docs/design/prototype
python3 -m http.server 8080 &
python3 validation/browser-tests.py
```

## Mock data

All prototype interactions use mock data. No prototype action invokes a real
generation API, render, or AI model.
