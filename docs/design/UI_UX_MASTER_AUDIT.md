# Ibismuh Studio — UI/UX Master Audit (Phase Zero)

**Directive:** the Master UI/UX Redesign & Engineering Implementation Directive
**Baseline:** `main` @ `f0afe10` (rc-2026-12-01), audited 2026-12-02
**Branch:** `feat/premium-creative-workspace-redesign`
**Method:** full code inspection (every route/view/component, line-verified) + live browser inspection (dev server on the repo-local SQLite, a fresh account registered through the real `/api/auth/register`, screenshots at 1366×768 and 390×844).

## 1. Repository baseline

- Next.js 16 App Router, React 19, TypeScript 5, Tailwind CSS 4, Radix/shadcn-style primitives (`src/components/ui/`), Zustand (`src/lib/store.ts` view router; `studio-store.ts`), TanStack Query present.
- Routes: `/` (the shell: sidebar + header + 13 views switched client-side), `/login`, `/review` (blind review), `/studio` (the planner app shell).
- The editor: `src/app/studio/page.tsx` is a thin host; the production workspace lives in `src/components/ibismuh/production-workspace.tsx` (~5k lines) with `scene-editor.tsx`, `timeline-studio.tsx`, `production-board.tsx`, and the `whiteboard/` + `graphics/` engine dirs.
- Tests that pin the UI: `test:responsive-layout` (18), `test:typography-scale` (12px floor across 590 files), `test:ui-events`, `test:data-states`, `test:render-cta`, plus Playwright E2E.
- Deployment: Fly (Docker), Postgres, S3-compatible storage — untouched by this work.

## 2. Route/screen inventory

| Screen | File | Purpose | State |
|---|---|---|---|
| Shell | `src/app/page.tsx` | sidebar + header + view switch + footer | COMPLETE (chrome tightened this wave) |
| Home | `views/dashboard-view.tsx` | studio at a glance, first-production rail | COMPLETE |
| New Project | `views/create-view.tsx` | brief → blueprint → 3-stage launch | COMPLETE (exemplary sticky clamp) |
| Projects | `views/library-view.tsx` | catalog + filters + detail | COMPLETE |
| Director/Storyboard/Canvas/Timeline/Inspector | `production-workspace.tsx` (+ `scene-editor`, `timeline-studio`) | the multi-panel editor | COMPLETE, space-law fixed this wave |
| Production Board | `production-board.tsx` | stage status + history | COMPLETE (history bounded this wave) |
| Cast | `views/cast-view.tsx` | recurring characters | COMPLETE (card aspect fixed) |
| World | `views/world-view.tsx` | locations + props | COMPLETE (gap + dialog fixed) |
| Voice Studio | `views/voice-view.tsx` | voices + clone studio | COMPLETE |
| Music Library | `views/music-view.tsx` + `settings-music`, `music-director-panel` | catalog + acquisition | COMPLETE (lists already bounded) |
| Analytics | `views/analytics-view.tsx` | YouTube performance | COMPLETE (list bounded this wave) |
| Topic Radar | `views/research-view.tsx` | keyword research | COMPLETE (rail clamped this wave) |
| Calendar | `views/calendar-view.tsx` | publishing calendar | COMPLETE (cell height fixed) |
| Channels | `views/channels-view.tsx` | YouTube channels | COMPLETE (dialog clamped) |
| Settings | `views/settings-view.tsx` | keys, defaults, jobs | COMPLETE (rail gap fixed) |
| Review | `src/app/review/page.tsx` | blind multi-reviewer verdicts | COMPLETE (Task-13 wave) |
| Planner | `src/app/studio/page.tsx` + `components/studio/*` | the six-lane planner | COMPLETE — already a true `h-screen` app shell |

## 3. Space-efficiency findings (the directive's §6 law)

Measured against the 1366×768 target. The Task-13 wave (829e4ba) already fixed the whole-view empty-state dead-space class; this audit found the remaining offenders, **all fixed in this wave** (see IMPLEMENTATION_REPORT):

1. **Editor work surface** — `h-[calc(100vh-15rem)] min-h-[600px]`: on viewports ≤840px tall the 600px floor exceeds the viewport remainder (~528px at 768px), so the page scrolls AND the panels scroll. Fixed → `min-h-[480px]`.
2. **Production history** (board, expanded) — unbounded list above a fixed-height work area. Fixed → `max-h-48 overflow-y-auto`.
3. **Analytics per-video list** — grows unbounded beside fixed-height siblings. Fixed → `max-h-[420px] overflow-y-auto`.
4. **Topic Radar left rail** — scan card + ≤8 sessions + pulse panel with no vertical clamp. Fixed → viewport-clamped scroll (mirrors create-view's proven pattern).
5. **World** — top-level `space-y-8` between mega-sections. Fixed → `space-y-6`.
6. **Cast cards** — `aspect-square` media made every card ~400px tall. Fixed → `aspect-[4/3]`.
7. **Shell chrome** — main `py-6 sm:py-8` + `h-16` header + footer `py-4` ≈ 180px on desktop. Fixed → `py-4 sm:py-6` + footer `py-3` (≈152px, −28px).
8. **Calendar day cells** — `min-h-28` forced a ≥800px month block. Fixed → `min-h-24`.
9. **Settings rail** — `xl:gap-8` (32px dead strip). Fixed → `xl:gap-6` (all three layouts).
10. **Dialog bodies** — world + channels dialogs lacked the cast-view clamp. Fixed → `max-h-[60vh] overflow-y-auto`.

**Intentional breathing room (measured, not changed):** hero/empty-state paddings (`dashboard-view` hero, `shared.tsx` EmptyState, create empty), the centered empty-state compositions pinned by the Task-13 wave and e2e, and catalog grids that are the page itself (document scroll is the deliberate standard for library/catalog surfaces).

## 4. Design-system findings (§20 law)

See `docs/uiux/DESIGN_SYSTEM.md` §9 (consolidated from the as-inspected snapshot). Four inconsistencies recorded (two radius conventions, border-alpha drift, two surface systems, inline text-alpha duplication) — **recorded, not refactored**: the directive's "do not refactor stable components merely for aesthetic purity" applies; consolidation is planned in the next design-system stage, not snuck into this space wave.

## 5. Accessibility + responsive findings

- Semantic structure is sound: real `<aside>/<main>/<footer>`, aria-labels on cards/buttons (cast card `aria-label`, `sr-only` usage present), keyboard nav via the command palette (⌘K).
- The 12px typography floor is enforced by an executable gate (`test:typography-scale`) — PASS.
- Responsive: `test:responsive-layout` 18/18 PASS; browser spot-checks at 390×844 show the mobile agenda/drawer patterns intact, no horizontal overflow.
- Focus visibility relies on the default ring token (`--ring` = primary cyan) — acceptable; a dedicated focus-visible audit is queued in the plan.

## 6. Architecture risks (recorded, none acted on)

- `production-workspace.tsx` is ~5k lines — a future split must not create a "second editor" (directive §3.2). Not attempted here.
- Two editor shells coexist (`production-workspace` document-scroll surface vs `/studio` `h-screen` app shell). The directive's editor stage should converge them deliberately; this wave only fixed the floor height that made the difference user-visible.
- Footer is `mt-auto` flex-pushed (not `position: sticky`); with long content it scrolls away. The Layout law (footer pushed naturally on overflow, never floating) is satisfied; a permanently-visible footer is a product decision left to the shell stage.
