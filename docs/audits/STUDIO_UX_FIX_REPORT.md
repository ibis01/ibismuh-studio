# STUDIO UX FIX REPORT — failure states + keyboard operation

> *Relocated from the repository root to `docs/audits/` by the 2026-12-13 documentation audit (see `docs/audits/documentation-audit-2026-12-13.md`) — content unchanged, git history preserved.*

**Commits:** `c5fdf94` (fix + tests), `df83e80` (harness lint compliance; includes the harness script)
**Baseline it fixes:** audit finding on `2133409c…` — "in `src/components/studio/studio-app.tsx`, project-list fetch failure can flow into a 'No projects yet' state, and selected-project fetch failure can remain in a loading state. This hides a recoverable error and can prompt duplicate creation… Also add keyboard-only placement selection, movement/nudge, undo and save coverage, and verify narrow-width timeline/canvas usability."

## Status legend
- **Implemented and tested** — code landed, Playwright/spec evidence captured this pass.
- **Implemented but not independently verified** — implemented; verification requires environments/humans not available here.
- **Not implemented** — deliberately out of scope this pass.

## Implemented and tested

### 1. The failure-state law (`src/components/studio/studio-app.tsx`)

The `!state` early-return block now answers FOUR mutually exclusive states, in priority order:

1. **Project-LIST error** (`projectsQuery.isError`) — a `role="alert"` card: "Couldn't load your projects", the API's own error message inline, and a real **Try again** button bound to `projectsQuery.refetch()` (disabled + spinner while `isFetching`). **No lane grid renders in this state** — the duplicate-creation prompt the audit called out is structurally gone, because the creation grid exists only in the true-empty branch.
2. **Project-DETAIL error** (`projectQuery.isError` with a live selection) — a `role="alert"` card: "Couldn't load this project", the error message, and **Try again** bound to `projectQuery.refetch()`. The persisted selection is untouched (`selectedId`/`effectiveSelectedId` are never reset on error), the nav rail still lists every project, and the retry re-fetches the SAME project.
3. **List pending** — the original "loading the studio…" spinner.
4. **True empty** (`projectsQuery.isSuccess` with zero rows) — the lane picker, exactly as before. This is the ONLY state that offers creation.
5. Residual `projectQuery.isPending` — "loading project…" (only reachable with a real selection).

### 2. The nav rail no longer lies (`src/components/studio/nav-rail.tsx`)

The rail's own empty hint ("No projects yet — pick a lane to start.") rendered whenever `projects.length === 0` — including during a list outage. It now takes `projectsUnavailable?: boolean`; during an outage it reads "Projects unavailable — the list couldn't load." All three NavRail mount points in the shell pass `projectsQuery.isError`.

### 3. The whiteboard keyboard loop (`src/components/ibismuh/whiteboard/whiteboard-studio.tsx`)

The canvas remains pointer-first by architecture (untouched, per the audit's own "do not replace" rule); the keyboard now has the FULL equivalent path:

- **Keyboard placement selection:** a labeled `<select>` ("Select a placement") lists every placed instance on the scene — the SAME `selKey` the canvas paints, driving the inspector, nudge and save. It renders whenever the scene has placements.
- **Focus follows selection:** choosing an instance moves focus onto a non-input keyboard sink (the hint line) so the arrow keys reach the nudge loop immediately — no pointer required anywhere in the loop.
- **Arrow-key nudge:** arrows move the selected placement ±10 px (the inspector's own step); Shift+Arrow = ±1 px fine nudge. A compound-group member moves its whole group body through the same `nudgeCompoundGroup` the group panel's arrows use, with the same LOCK LAW (locked groups refuse and say so). Guards: keys inside inputs/textareas/selects/content-editable and while a menu/dialog/listbox owns focus are never hijacked; with no selection, arrows keep their native scroll behavior.
- **Escape** deselects; **Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z** undo/redo (the pre-existing handler, now part of the documented loop); **Ctrl/Cmd+S** saves when the board is dirty and no operation is busy (otherwise the browser default is left alone).
- **A11y:** the inspector x/y number inputs gained `aria-label="Placement x"` / `"Placement y"`; the select and sink carry descriptive labels; the loop is printed in the UI ("Keyboard loop: choose above · arrow keys nudge (Shift = 1 px) · Esc deselects · Ctrl/Cmd+Z undo · Ctrl/Cmd+S saves").
- The handlers ride a ref kept fresh every render; the window listener binds once (no re-bind churn, no stale closures). The React-compiler lint rules (textual declaration order, memoization preservation) pass.

### 4. Playwright coverage (`e2e/studio-failure-states.spec.ts` — 5 tests, all passing)

Failure simulation is client-side (`page.route` interception) so the shared dev server stays healthy. Captured run (2026-12-06, real harness dev server):

```
✓ a failed project-LIST fetch shows a retryable error — never 'No projects yet'
      (asserts the alert + retry button; the lane grid text must NOT appear)
✓ a failed selected-project fetch shows a retryable error — never an eternal loading spinner
      (asserts no 'loading project…', no false-empty, selection preserved in the nav rail)
✓ retry recovers into the workspace once the API answers again
      (count-based outage: 2 fails then pass-through; the retry's GET lands the workspace;
       the network trace shows 500 → 500 → 200 exactly)
✓ keyboard-only select → nudge → undo → save (desktop)
      (select via ArrowDown on a closed select → focus follows to the sink →
       x: 760 → 770 (+10) → 769 (Shift −1) → undo 770 → undo 760 → nudge → Ctrl+S →
       the save control settles to its clean 'Saved' label)
✓ the same keyboard loop works at a narrow viewport (390×844)
```

Two defects were found BY the new tests during this work and fixed before landing:
- the nav rail's second false-empty site (the `projectsUnavailable` prop);
- the test's own undo assumption (each nudge is its own undo step — the test now pins two undo levels).

## Implemented but not independently verified

- **The full e2e battery at the new code** (`npx playwright test` across all 15 spec files, not just the new one) was not re-run end-to-end in this environment; the targeted new suite (5/5) plus the repo's unit battery (full `npm run check`, exit 0, 2807 checks — which includes the whiteboard placement/multipick/compound contracts) cover the change surface. A complete hosted-browser run belongs to the release-SHA verification step.
- **Screen-reader behavioral verification** (beyond semantic markup, roles, labels and focus order being implemented): needs an actual assistive-technology pass — recorded as pending human verification.

## Not implemented (by design)

- No second whiteboard scheduler or animation clock; no canvas rewrite. The inspector-based keyboard path is additive, exactly as the audit framed it ("or expose a clear equivalent inspector workflow with focus/selection state").

## Verification trail
- `npm run typecheck` clean; `npm run lint` clean (including the React-compiler rules).
- `npm run check` after Phase B — exit 0, 2807 checks (`validation/phaseB-check.log`).
- `npx playwright test e2e/studio-failure-states.spec.ts` — 5 passed, 0 failed.
