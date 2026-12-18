# UX-01 — Ibismuh Cinematic Studio Prototype

**Branch:** `design/ux-01-cinematic-studio` (design-only; no production code changes)
**Baseline:** `main` @ `00b19bb` · Capability matrix also inspects `integration/wb-complete-engine` @ `6c9c986`
**Status:** UX-01-R (recovery + validation) complete; UX-02 (global platform extension) in progress.

## What lives here

```
docs/design/ux-01/
├── README.md                  ← you are here
├── prototype/                 ← clickable HTML/CSS/JS prototype
│   ├── dashboard.html         ← Page A: main dashboard (1440×900)
│   ├── create-production.html ← Page B: six-format selection (1440×900)
│   ├── production-brief.html  ← Page C: whiteboard brief (1440×900)
│   ├── drawing-studio.html    ← Page D: drawing studio (1440×900 + 3440×1440)
│   ├── mobile-dashboard.html  ← mobile dashboard (390×844)
│   ├── mobile-review.html     ← mobile production review (390×844)
│   ├── index.html             ← prototype overview (links to everything)
│   ├── css/                   ← tokens, components, page-specific styles
│   ├── js/                    ← icons, app, page-specific behavior
│   └── specs/                 ← design tokens, interaction spec, capability matrix (HTML)
├── screenshots/               ← 7 high-fidelity captures
├── specifications/            ← reconciliation matrix, updated capability matrix (Markdown)
└── validation/                ← interaction test results, browser validation receipts
```

## Running the prototype

The prototype is plain static HTML/CSS/JS — no build step, no dependencies.

```bash
# From the repository root:
cd docs/design/ux-01/prototype
python3 -m http.server 8080
# Open http://localhost:8080/index.html
```

Or open `docs/design/ux-01/prototype/index.html` directly in a browser.

## Reviewing the deliverables

1. **Start at `prototype/index.html`** — the overview page links to every page, screenshot, and spec.
2. **Click through the four pages** — dashboard → create → brief → drawing studio. The studio is the deepest; every interaction from the spec is wired (mock data only).
3. **Read the specs** — `prototype/specs/` has three HTML spec documents; `specifications/` has the Markdown reconciliation and updated capability matrix.
4. **Check the screenshots** — `screenshots/` has 7 high-fidelity captures at the required dimensions.

## Design language

**Ibismuh Cinematic Studio** — a dark-first creative workspace with a purple primary accent (`#7568F5`), Inter typography, JetBrains Mono for technical values, and Lucide icons.

This is a **design exploration** distinct from the production app's current navy/cyan identity (B1/R1 specs). The reconciliation matrix in `specifications/RECONCILIATION_MATRIX.md` documents the relationship.

## Mock data

All prototype interactions use mock data. No prototype action invokes a real generation API, render, or AI model. The capability matrix in `specifications/CAPABILITY_MATRIX.md` is the single source of truth for what the underlying engine actually supports.

## Acceptance gates

See `prototype/index.html` § "Acceptance gates" for the self-assessment table.
