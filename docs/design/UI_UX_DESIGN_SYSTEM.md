# Ibismuh Studio — Design System (as-inspected baseline)

**Baseline:** `main` @ `f0afe10` · verified against `src/app/globals.css` (line refs in MASTER_AUDIT §4).
**Purpose:** the factual token inventory the Stage-B consolidation builds on. Nothing here was changed in this wave.

## Color (dark-first, oklch)

| Token | Value | Use |
|---|---|---|
| `--background` | `oklch(0.145 0.02 248)` near-black navy | app background |
| `--foreground` | `oklch(0.95 …)` | primary text |
| `--card` | `oklch(0.19 0.024 250)` | shadcn panels (dialogs/selects — opaque) |
| `--popover` | `oklch(0.205 …)` | overlays |
| `--primary` | `oklch(0.8 0.105 205)` cyan | THE accent (buttons, active nav, ring) |
| `--secondary` / `--muted` | `oklch(0.24 / 0.225 …)` | secondary surfaces |
| `--accent` | `oklch(0.27 0.04 232)` | hover accent |
| `--destructive` | `oklch(0.704 0.191 22.216)` | destructive |
| `--border` / `--input` / `--ring` | `white/10` / `white/14` / `= primary` | hairlines / inputs / focus |
| `--sidebar` | `oklch(0.16 0.02 248)` | sidebar surface |
| `--tf-text-*` | the text-alpha ramp | secondary/muted text |

## Surfaces (the "tf" layer)

- `.glass` — white/4 + `blur(14px)` + white/8 border: the view-card material.
- `.glass-strong` — opaque `rgb(13 20 35)`: sticky bars ONLY (header, mobile nav).
- `.tf-card` — white/3 + white/8 hairline + **12px** radius: the dashboard's secondary cards.
- `.tf-elev-1/2/3` — elevation ladder; `.tf-scroll-bar` — the custom scrollbar (pair with every `overflow-y-auto`).
- `.tf-hairline-fade` — footer/top hairline.

## Geometry

- Radius: `--radius: 0.75rem` (12px) with sm/md/lg/xl derivations — **inconsistency recorded:** the dominant view-card recipe is `glass rounded-2xl` (16px) while `.tf-card` + shadcn tokens are 12px. Stage-B consolidates.
- Spacing scale: Tailwind's 4px grid; view roots use `space-y-5/6`; cards `p-4/p-5/p-6`. The measured law: ≤ one rhythm step between sibling sections (world's `space-y-8` was the outlier — fixed).
- Header `h-16` (64px) matches the sidebar logo row exactly.

## Typography & states

- Typography: Tailwind scale; the **12px floor is executable law** (`test:typography-scale`, 590 files, PASS).
- Status colors: destructive red / amber warnings / emerald success via the semantic classes — never color alone (icon + text always present; `test:data-states` pins the vocabulary).
- Focus: `--ring` = primary cyan; a dedicated focus-visible sweep is queued for Stage B.

## Laws for every new screen

1. Reuse the primitives in COMPONENT_INVENTORY (clamps, EmptyState, tf-scroll-bar) — never invent a second pattern.
2. Viewport clamp any list that can exceed one screen when it sits beside fixed-height siblings.
3. Document scroll is the standard for catalog/library pages; app-shell scroll (`h-screen overflow-hidden`) only for real workspaces.
4. Intentional breathing room (heroes, empty states) is exempt — but measured, never assumed.
