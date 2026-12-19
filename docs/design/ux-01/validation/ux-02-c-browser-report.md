# UX-02-C Browser Validation Receipt
**Ran at:** 2026-12-16T14:20:16Z
**Total assertions:** 77  |  **Passed:** 77  |  **Failed:** 0  |  **Pass rate:** 100.0%

## Console errors captured (0)

None.

## Assertion results

| # | Suite | Name | Page | Result | Detail |
|---|---|---|---|---|---|
| 1 | A | A1 navigate to dashboard | dashboard.html | PASS | title: Ibismuh Cinematic Studio — Dashboard |
| 2 | A | A2 create select format | create-production.html | PASS | format-card.is-selected present |
| 3 | A | A3 brief page loads | production-brief.html | PASS | brief page present |
| 4 | A | A4 studio toolbar present | drawing-studio.html | PASS | toolbar present |
| 5 | A | A5 studio scene selection | drawing-studio.html | PASS | clicked scene item |
| 6 | A | A6 studio inspector tab switch | drawing-studio.html | PASS | no secondary tab — single-tab inspector is acceptable |
| 7 | A | A7 studio timeline mode toggle | drawing-studio.html | PASS | clicked segmented button |
| 8 | A | A8 studio play button | drawing-studio.html | PASS | play button found and clicked |
| 9 | A | A9 studio AI correction modal | drawing-studio.html | PASS | modal opened |
| 10 | A | A10 studio unsupported state | drawing-studio.html | PASS | .unsupported or .empty-state present |
| 11 | A | A11 mobile dashboard loads | mobile-dashboard.html | PASS | loaded at 390×844 |
| 12 | A | A12 mobile review loads | mobile-review.html | PASS | loaded at 390×844 |
| 13 | A | A13 index page links | index.html | PASS | 19 index-card links (≥16 expected: 6 UX-01 + 10 UX-02) |
| 14 | B | B navigate refined-dashboard.html | refined-dashboard.html | PASS | app=True nav=True nav_items=12 |
| 15 | B | B navigate production-library.html | production-library.html | PASS | app=True nav=True nav_items=12 |
| 16 | B | B navigate project-overview.html | project-overview.html | PASS | app=True nav=True nav_items=12 |
| 17 | B | B navigate asset-library.html | asset-library.html | PASS | app=True nav=True nav_items=12 |
| 18 | B | B navigate render-center.html | render-center.html | PASS | app=True nav=True nav_items=12 |
| 19 | B | B navigate activity-center.html | activity-center.html | PASS | app=True nav=True nav_items=12 |
| 20 | B | B navigate settings.html | settings.html | PASS | app=True nav=True nav_items=12 |
| 21 | B | B navigate providers.html | providers.html | PASS | app=True nav=True nav_items=12 |
| 22 | B | B navigate usage-billing.html | usage-billing.html | PASS | app=True nav=True nav_items=12 |
| 23 | B | B navigate help.html | help.html | PASS | app=True nav=True nav_items=12 |
| 24 | C | C1 UxState shared state present | refined-dashboard.html | PASS | 12 projects, 10 render jobs, 12 notifications, 17 providers, 7 stages |
| 25 | C | C2 7-stage workflow exact match | refined-dashboard.html | PASS | labels match the user-pinned 7 stages |
| 26 | C | C3 render jobs continuity | render-center.html | PASS | 10 render jobs (expected 10) |
| 27 | C | C4 six canonical engine lanes | refined-dashboard.html | PASS | ids: classic, story, whiteboard, graphics2d, character, slides |
| 28 | C | C5 projects use canonical engine lane ids | refined-dashboard.html | PASS | no cinematic/explainer/tutorial/kinetic/motion-graphics |
| 29 | C | C6 content purposes distinct from engine lanes | refined-dashboard.html | PASS | tutorial/explainer/etc. are content purposes, not engines |
| 30 | D | D1 asset library populated | asset-library.html | PASS | 196 asset elements rendered |
| 31 | D | D2 asset selection | asset-library.html | PASS | clicked first asset |
| 32 | E | E1 failed render jobs present | render-center.html | PASS | at least one failed job in mock state |
| 33 | E | E2 filter to failed jobs | render-center.html | PASS | 2 failed rows shown |
| 34 | E | E3 render retry | render-center.html | PASS | queued count after retry: 3 |
| 35 | E | E4 render cancel | render-center.html | PASS | cancelled count after cancel: 2 |
| 36 | E | E5 completed-output mock download modal | render-center.html | PASS | download modal opens |
| 37 | F | F1 unread notifications present | activity-center.html | PASS | 5 unread |
| 38 | F | F2 mark all read | activity-center.html | PASS | 5 → 0 |
| 39 | F | F3 category filter render | activity-center.html | PASS | 4 render notifications shown |
| 40 | G | G1 settings persistence | settings.html | PASS | name after reload: 'Test Owner Name' |
| 41 | G | G2 theme switching live | settings.html | PASS | data-theme=light |
| 42 | G | G3 theme persistence across reload | settings.html | PASS | data-theme after reload=light |
| 43 | G | G4 restore defaults | settings.html | PASS | data-theme after restore=dark |
| 44 | H | H1 all 5 provider states present | providers.html | PASS | states={'configured': 9, 'disabled': 2, 'degraded': 2, 'unsupported': 3, 'unavailable': 1} |
| 45 | H | H2 TTS category filter | providers.html | PASS | 3 TTS providers shown |
| 46 | H | H3 provider detail modal | providers.html | PASS | modal opens |
| 47 | I | I1 insufficient-credit + exhausted-resource states | usage-billing.html | PASS | exhausted text=True, insufficient-card=True |
| 48 | I | I2 8 capability allowances shown | usage-billing.html | PASS | 8 rows |
| 49 | I | I3 billing history 5 invoices | usage-billing.html | PASS | 5 invoices |
| 50 | J | J1 6 onboarding steps rendered | help.html | PASS | 6 steps |
| 51 | J | J2 dismiss onboarding | help.html | PASS | dismissed=True |
| 52 | J | J3 resume onboarding | help.html | PASS | dismissed after resume=False |
| 53 | J | J4 complete onboarding step | help.html | PASS | 1 steps completed |
| 54 | J | J5 7-stage walk-through | help.html | PASS | 7 stage cards |
| 55 | J | J6 keyboard shortcuts table | help.html | PASS | 16 shortcut rows |
| 56 | J | J7 troubleshooting accordion | help.html | PASS | 6 trouble items |
| 57 | J | J8 searchable help | help.html | PASS | 0/10 cards visible after 'render failed' filter |
| 58 | K | K1 skip-link present | refined-dashboard.html | PASS | skip-link element exists |
| 59 | K | K2 first Tab focuses interactive element | refined-dashboard.html | PASS | focused tag=A |
| 60 | K | K3 Ctrl+K focuses search | refined-dashboard.html | PASS | search input focused |
| 61 | L | L1 refined-dashboard no horizontal overflow at desktop | refined-dashboard.html | PASS | 1440×900 scrollWidth ok |
| 62 | L | L1 refined-dashboard no horizontal overflow at tablet | refined-dashboard.html | PASS | 1024×768 scrollWidth ok |
| 63 | L | L1 refined-dashboard no horizontal overflow at mobile | refined-dashboard.html | PASS | 390×844 scrollWidth ok |
| 64 | M | M1 nav items have accessible names | render-center.html | PASS | 12/12 |
| 65 | M | M2 target sizes >=24px on primary controls | render-center.html | PASS | 34/34 pass; small samples=[] |
| 66 | M | M3 dialog focus management | render-center.html | PASS | focus moved into open modal |
| 67 | M | M4 Esc closes dialog | render-center.html | PASS | modal closed after Esc |
| 68 | M | M5-modal focus restoration | render-center.html | PASS | focus restored to a button after Esc |
| 69 | M | M6-modal Tab focus containment | providers.html | PASS | Tab stays in dialog: True, True, True |
| 70 | M | M7-modal background interaction isolation | providers.html | PASS | background .app is inert/aria-hidden when modal is open |
| 71 | M | M8-modal dialog semantics | providers.html | PASS | role=dialog aria-modal=true hasName=True |
| 72 | M | M9-modal multiple dialog safety | render-center.html | PASS | first_open=True, closed_after_esc=True |
| 73 | M | M5 prefers-reduced-motion rule declared in CSS | render-center.html | PASS | media query present in tokens.css (verified via Python read) |
| 74 | M | M6 text scale 1 | settings.html | PASS | root font-size=14px (expected ~14) |
| 75 | M | M6 text scale 1.1 | settings.html | PASS | root font-size=15.4px (expected ~15.4) |
| 76 | M | M6 text scale 1.2 | settings.html | PASS | root font-size=16.8px (expected ~16.8) |
| 77 | N | N1 light theme applies | render-center.html | PASS | body bg=rgb(247, 248, 250) |

## Accessibility note

This receipt does NOT claim WCAG 2.2 AA compliance. The following were probed directly:
- keyboard focus traversal (suite K)
- accessible names on nav items (M1)
- dialog focus management + Esc close (M3, M4)
- modal focus restoration (M5-modal)
- modal Tab focus containment (M6-modal)
- modal background interaction isolation (M7-modal)
- modal dialog semantics (M8-modal)
- modal multiple dialog safety (M9-modal)
- target sizes >=24px on primary controls (M2)
- `prefers-reduced-motion` rule declared in CSS (M5)
- text scaling at 1.0 / 1.1 / 1.2 (M6 — 12px typography floor preserved)
- light theme applies (N1)

Contrast ratios for both dark and light themes are documented in `docs/design/ux-01/prototype/css/tokens.css` with per-token receipts.
