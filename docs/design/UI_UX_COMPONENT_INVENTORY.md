# Ibismuh Studio — Component Inventory (Phase Zero)

**Baseline:** `main` @ `f0afe10` · audited 2026-12-02 · code-verified line references in `UI_UX_MASTER_AUDIT.md`.

## Reusable primitives (reuse these — do not duplicate)

| Primitive | Where | Notes |
|---|---|---|
| `EmptyState` (`fill`) | `components/ibismuh/shared.tsx` | the Task-13 composition law: centers in the space the view owns, capped at `max-w-xl` |
| Glass card recipe | `glass border-white/8 rounded-2xl p-5` (view cards) + `.tf-card` (12px) | the DOMINANT recipe — see DESIGN_SYSTEM for the radius reconciliation note |
| Viewport scroll clamp | `lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto tf-scroll-bar` | create-view L1222 (blueprint card) — THE pattern; replicated this wave onto research-view's rail |
| List clamp | `max-h-96 overflow-y-auto tf-scroll-bar` | music track list, settings jobs, music-director panels — now also board history (`max-h-48`) + analytics (`max-h-[420px]`) |
| Dialog body clamp | `max-h-[60vh] overflow-y-auto pr-1 tf-scroll-bar` | cast-view dialogs — now also world + channels |
| Custom scrollbar | `.tf-scroll-bar` (`globals.css`) | pair with EVERY overflow-y-auto |
| Sticky inspector clamp | `lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto` | create-view blueprint card |
| Sticky save bar | `sticky bottom-4 z-20` | settings-view L2647 |
| Command palette | `command-palette.tsx` (⌘K, `max-h-[46vh]`) | the keyboard-nav layer |
| Production board | `production-board.tsx` | stage status + bounded history |
| Reduced-motion scroll | `ui-motion.ts scrollIntoViewRespectMotion` | ALL JS smooth scrolls must route through it (source-pinned) |

## Duplicated patterns (consolidation candidates — planned, not refactored this wave)

1. **Card recipes** — `glass rounded-2xl` (16px) vs `.tf-card` (12px) vs raw `bg-card` dialogs. Consolidate on ONE radius convention in the design-system stage.
2. **Border alphas** — `border-white/5 /6 /8 /10 /12 /15` inline classes vs the `--border` token. Sweep into a scale.
3. **Text alphas** — `text-white/45 /60` inline vs the `--tf-text-*` ramp / `text-muted-foreground`.
4. **Two editor shells** — `production-workspace` (document-scroll + resizable panels) vs `/studio` (`h-screen` app shell). The editor stage must converge deliberately; both remain functional.
5. **Dialog padding grammar** — cast/world/channels now share the clamp, but headers/footers vary slightly.

## Incomplete / requiring consolidation

- `production-workspace.tsx` (~5k lines): monolithic; a split is a dedicated stage (directive §3.2: no competing editor architecture). NOT touched beyond the floor-height fix.
- `scene-trust-panel.tsx` revisions list: `slice(0, 4)` expandable without a scroll clamp inside the scrollable rail — acceptable today; revisit when the rail gains density controls.
- PWA surface (`pwa.tsx`): present, not audited visually (NOT VERIFIED this wave).

## Components verified CLEAN (no action)

app-sidebar (bounded nav `overflow-y-auto`), command palette, dashboard (activity `max-h-80`), music lists (`max-h-96` ×2), calendar rail (flex-clamped), create-view (the exemplar), voice-view, library-view, login, review (Task-13 receipt).
