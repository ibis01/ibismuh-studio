# Ibismuh Studio — UI/UX Regression Report (Wave 1)

**Branch:** `feat/premium-creative-workspace-redesign` · base `f0afe10` · 2026-12-02

## The directive's regression law, checked

| Protection | Status | Evidence |
|---|---|---|
| Authentication / sessions | PRESERVED — NOT VERIFIED end-to-end this wave (register + session cookie exercised live; full sign-in/out flow queued for Stage H) | register API returned user+org; app shell rendered behind the session |
| Tenant isolation | PRESERVED (no data-path touched) | `test:tenant-registry` PASS · `test:tenant-isolation` PASS (run on this tree during the same session) |
| API contracts | UNTOUCHED | zero files under `src/app/api/` in the diff |
| Business logic / workers / queue / rendering / billing / QC / publishing | UNTOUCHED | diff = 9 UI files + 6 docs; no imports of pipeline modules changed |
| Scene edits persist / revisions / timing | PRESERVED | editor fix is a className only |
| Rights metadata | PRESERVED | no scene-shape change |

## Visual regression (before/after pairs, live browser)

- **Chrome height** (home, 1366×768): main padding 32→24px top/bottom + footer 16→12px — the footer hairline now sits within the first viewport at 768px height; measured −28px.
- **Editor work surface** (Director, fixture project, 1366×768): surface fits the viewport remainder without the page double-scrolling (floor 600→480px vs the ~528px remainder at 768px height; verified at 1366×700 too).
- **Board history** (expanded): internal scroll at 192px max — the Director/Storyboard tabs stay put.
- **Analytics / Topic Radar**: side lists clamp at 420px / viewport-minus-chrome — the sibling fixed-height columns no longer pair with an infinitely tall neighbor.
- **Cast**: card grid height −25% (aspect 1:1 → 4:3) — verified live.
- **World / Calendar / Settings**: gap + cell-height + rail-gap deltas verified in code and rendered live.
- **Dialogs** (world, channels): bodies scroll internally past 60vh — the cast-view pattern.
- **Mobile 390×844**: home + drawer patterns intact, no horizontal overflow observed.

## Gates (this exact tree)

`tsc --noEmit` 0 · `lint` 0/0 · `lint:budget` PASS · `test` 1122/1122 · `test:responsive-layout` 18/18 · `test:typography-scale` PASS · `test:ui-events` 7/7 · browser console/page errors ZERO.

## NOT VERIFIED (honest, per the directive's law)

- Full Playwright E2E suite (editor flows) — queued Stage H.
- The directive's complete 6-viewport matrix — this wave verified 3 of 6 live + the responsive gate's 18 pins.
- PWA surface visual check — untouched, NOT VERIFIED.
- Screen-reader pass — queued (Stage B focus-visible + labels sweep).
