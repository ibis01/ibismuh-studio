# UX-01 Reconciliation Matrix

**Baseline:** `main` @ `00b19bb` · UX-01 prototype at `docs/design/ux-01/`
**Specs reconciled:** B1, B3, B4, R1, R2, UI_UX_COMPONENT_INVENTORY, UI_UX_MASTER_AUDIT, UI_UX_REDESIGN_PLAN
**Date:** 2026-12-16

## 1. Summary

The UX-01 prototype is an **isolated design exploration** that uses a purple-primary dark theme (`#7568F5`) distinct from the production app's current navy/cyan identity (B1/R1 specs). The prototype validates interaction patterns and workspace geometry for the Whiteboard format; it does not replace or modify the production app's code, tokens, or components.

The reconciliation below documents which existing design decisions are retained, which are proposed as changes, and where implementation conflicts may arise when the prototype direction is eventually integrated.

## 2. Reconciliation table

| Area | Existing decision (spec) | Retained | Proposed change | Reason | Conflict risk |
|---|---|---|---|---|---|
| **Color identity** | Navy/cyan `oklch` tokens (B1 §2.1) | No | Purple primary `#7568F5` + dark canvas `#0B0D12` | Owner-directed design direction; explores a more cinematic, less corporate palette | **High** — requires full token migration if adopted; affects every surface |
| **Typography** | Geist Sans/Mono (B1 §2.3) | No | Inter + JetBrains Mono | More widely available; matches the cinematic design language | Low — font swap is mechanical |
| **Navigation** | 4 destinations + Settings (B1 §3.1) | Partially | 5 groups (Workspace, Library, Insight) with more destinations | Prototype shows a denser nav suited to a production studio | Medium — IA change requires store/view updates |
| **Sidebar** | Active pill + left glow dot (B1 §3.2) | Yes | Same pattern, recolored to purple | Consistent interaction | Low |
| **Header** | Sticky glass header (R1) | Yes | Surface header with search + breadcrumb | Matches production pattern | Low |
| **Dashboard** | Hero + KPI row + continue row + activity (B2 §4) | Partially | Adds format shortcuts, approvals, render queue, failed jobs | Richer dashboard for production management | Low — additive |
| **Create flow** | Format previews (B2 §5.2) | Yes | Six-format grid with thumbnails, selected state, single Continue | Same concept, more visual | Low |
| **Production workspace** | 5-area tabs: Director/Storyboard/Canvas/Timeline/Inspector (B3 §2) | No | Dedicated whiteboard studio: toolbar + stage-nav + scene-nav/canvas/inspector + timeline | Whiteboard format needs a specialized workspace, not the generic 5-area tabs | **High** — separate editor architecture; B3 §3.2 law forbids competing editors |
| **Panel layout** | react-resizable-panels (B4-1) | No | CSS grid + manual resize handles | Prototype is static HTML; production uses React | Medium — needs reimplementation in React |
| **Simultaneity** | Canvas + Inspector + Timeline visible at once (B4-1) | Yes | Same principle — all panels visible simultaneously | Core B4-1 law retained | Low |
| **Error states** | ErrorState + RetryButton (R2 §1) | Yes (mock) | Unsupported-capability modal + outdated downstream markers | Extends the honest-failure pattern to capability gating | Low — additive |
| **Empty states** | EmptyState with max-w-xl (UI_UX_COMPONENT_INVENTORY) | Yes | Same pattern | Consistent | Low |
| **Scroll clamps** | tf-scroll-bar + overflow patterns (UI_UX_COMPONENT_INVENTORY) | Yes | CSS scrollbar styling | Same concept | Low |
| **Motion graphics** | GraphicsStudio with Motion panel (B4-2) | N/A | Not in UX-01 scope | UX-01 is Whiteboard-only | — |
| **3D scenes** | Scene3D card (B4-3) | N/A | Not in UX-01 scope | UX-01 is Whiteboard-only | — |
| **Audio** | sfx cue projection + Audio card (B4-4) | Partially | Timeline has music/SFX tracks (mock) | Visual representation only | Low |
| **Reduced motion** | Global guard (R1 §1) | Yes | `prefers-reduced-motion` collapses all transitions | Same law | Low |
| **Focus visibility** | `--ring` = primary (UI_UX_MASTER_AUDIT §5) | Yes | Focus ring with 2+4px halo | Stronger visibility | Low |
| **Accessibility** | 12px floor, AA contrast, 44px targets (UI_UX_MASTER_AUDIT §5) | Yes | Same + WCAG 2.2 AA validation with 2 token adjustments | Exceeds production baseline | Low |
| **Language** | No automation nouns (B1 §0) | Yes | "You direct · AI assists" framing | Same law | Low |

## 3. Reusable production components

If the prototype direction is adopted for integration, these production components can be reused directly:

- `EmptyState` (`shared.tsx`) — same composition law
- `StatusBadge` / `StatCard` — same status vocabulary
- `CommandPalette` (⌘K) — same keyboard-nav layer
- `ProductionBoard` — same stage status + history pattern
- `scene-editor.tsx` → `SceneStudioPanel` — the inline scene editing surface
- `TimelineStudio` — the timeline component (prototype's timeline is a mock of this)
- `WhiteboardStudio` / `GraphicsStudio` — the format-specific studio surfaces
- `qc.ts` / `qc-engine.ts` — the QC battery (prototype surfaces QC status)
- `production-board.tsx` — the approval line

## 4. Implementation conflicts (detailed)

### 4.1 Color token migration

The prototype uses `#7568F5` (purple) as primary; production uses `oklch(0.80 0.105 205)` (cyan). Adopting the prototype's palette requires:
- Updating `globals.css` `:root` and `.dark` token blocks
- Regenerating `public/formats/*.jpg` (currently cyan-graded)
- Regenerating `src/app/icon.svg` gradient
- Updating PWA manifest theme color
- Sweeping all `text-primary` / `bg-primary` / `border-primary` usage

**Risk:** Medium. Mechanical but wide-reaching. The B1 execution record (§10) shows this was done once for the navy/cyan migration; a purple migration follows the same pattern.

### 4.2 Editor architecture

The prototype's drawing studio is a **separate editor surface** from the production `production-workspace.tsx`. The B3 spec (§3.2 law) says "no competing editor architecture." If the prototype's studio is adopted, it must either:
- Replace the Whiteboard area inside `production-workspace.tsx` (preferred), OR
- Be mounted as the Storyboard area when `renderMode === "whiteboard"` (the existing lane law)

The prototype's seven-stage nav (Brief → Storyboard → Drawing → Camera → Voice → Audio → Export) is a **new UI pattern** not present in the production workspace. It should be implemented as a contextual stage strip inside the workspace, not as a separate page.

**Risk:** High. Requires careful integration to avoid creating a second editor.

### 4.3 Panel resizing

The prototype uses CSS grid with manual resize handles. Production uses `react-resizable-panels`. Integration should adopt the production library, not the prototype's CSS approach.

**Risk:** Low. The visual layout is identical; only the implementation mechanism changes.

### 4.4 Timeline

The prototype's timeline is a static mock. Production's `TimelineStudio` is a full React component with lanes, clips, and live preview. Integration should use `TimelineStudio` directly, with the prototype's visual styling applied via CSS overrides.

**Risk:** Low. The prototype's timeline CSS can be mapped to `TimelineStudio`'s class structure.

## 5. Decisions retained without change

These production design decisions are fully compatible with the prototype and require no reconciliation:

- **Approval mode** — the "AI proposes; never auto-edits" law (B1 §0, S111–S118)
- **Lane law** — Whiteboard/graphics own the Storyboard area (B3 §2)
- **Format law** — classic narration gets Director+Inspector only (B3 §2)
- **Sticky footer law** — footer pushed naturally on overflow (UI_UX_MASTER_AUDIT §6)
- **12px typography floor** — enforced by `test:typography-scale`
- **44px touch targets** on mobile
- **Semantic HTML structure** — `<aside>`, `<main>`, `<footer>`, `aria-label`

## 6. Conclusion

The UX-01 prototype is a **valid design exploration** that validates the Whiteboard workspace interaction model. The primary divergence is the color palette (purple vs cyan), which is an owner-directed aesthetic decision. The workspace geometry, interaction patterns, and accessibility posture are compatible with the production app's architecture.

Integration should proceed in this order:
1. **Token migration** (if purple palette is accepted) — mechanical, wide-reaching
2. **Whiteboard studio integration** — mount the prototype's studio inside `production-workspace.tsx` as the Storyboard area for `renderMode === "whiteboard"`
3. **Seven-stage nav** — add as a contextual strip inside the workspace
4. **Timeline styling** — map prototype CSS to `TimelineStudio`
5. **Dashboard enrichment** — add format shortcuts, approvals, render queue to `dashboard-view.tsx`

Each step is independently shippable and testable against the existing CI battery.
