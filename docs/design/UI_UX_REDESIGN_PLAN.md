# Ibismuh Studio — UI/UX Redesign Plan

**Directive stage mapping** — what shipped in this wave, and the honest sequence for the rest.

## Shipped in this wave (Stage A audit + the space-efficiency implementation)

The directive's gate: "no unexplained or unnecessary empty space" + the editor's viewport law. The Task-13 wave (829e4ba) had already closed the whole-view empty-state class; this wave closed the remaining ten measured offenders (see MASTER_AUDIT §3 and IMPLEMENTATION_REPORT), all with the repo's own proven clamp patterns — zero new components, zero logic changes, zero dependencies.

## Remaining stages (in directive order, each gated by the repo's own tests)

**Stage B — Design system & shell**
- Consolidate the two radius conventions (16px glass vs 12px `.tf-card`/shadcn token) into one scale; sweep the border-alpha drift (`white/5…/30`) into the `--border`-token family; fold inline text alphas into `--tf-text-*`.
- GATES: `test:typography-scale`, `lint:budget`, visual spot-checks; no behavior change.

**Stage C — Projects & creation** — already substantially compliant (exemplary clamps, complete states); verify-only pass after Stage B.

**Stage D — Production board** — status vocabulary already implements the directive's state family (draft/processing/blocked/stale via `data-states`); add "what should happen next" hints where the data supports them WITHOUT manufacturing progress (the `test:data-states` + `test:render-cta` laws pin the honesty).

**Stage E — Studio editor (highest priority, deliberate)**
- Converge the two editor shells: adopt the `/studio` app-shell posture (`h-screen overflow-hidden`, per-tab `flex-1 overflow-y-auto`) for `production-workspace` on ≥1024px, keeping the document-scroll fallback for narrow screens.
- Panel persistence via the existing preference mechanism; reset-layout control; resizable timeline height.
- CONSTRAINTS: no second timeline, no duplicated scene data, scene ids + revision relations preserved, `test:responsive-layout` + Playwright editor flows must stay green.

**Stage F — Creative tools** — stock-media provenance surfacing rides the media ledger (PR #42: `MediaAsset`/`SceneMediaDecision` now carry per-clip provenance the inspector can read); whiteboard/graphics engines untouched.

**Stage G — QC & publishing** — rights display reads the ledger's rightsStatus (the honest `unreviewed` default); export/publish gates untouched.

**Stage H — Final QA** — full `npm run check` + Playwright + the responsive matrix of the directive (360 → 1920).

## Non-negotiables carried from the directive

- Preserve every backend contract, gate, and state transition (the §3.1 list).
- Reuse the shared primitives in COMPONENT_INVENTORY; never introduce a second state system, editor, or timeline.
- Any requirement not verifiable is reported NOT VERIFIED (never PASS).
