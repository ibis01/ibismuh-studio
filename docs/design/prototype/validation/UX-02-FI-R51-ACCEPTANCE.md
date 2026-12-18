# UX-02-FI-R5.1 — Acceptance Report: Production Thumbnails, Create-Page Refinement, M1 Closure

**Scope:** R5.1 engineering assignment — close the M1 CI-registration red (authorized ci.yml change), install the eight owner-supplied production thumbnails, refine the "Create a production" page, verify against PR #128's tip, and re-run the governed acceptance on the final implementation commit.

- **Base (remote tip at start):** `85b4f7a5cd6cdd46c05fbf9c831475817db9adad`
- **Implementation commits:** `07b6e826` (ci: WB-01 registration) → `1a5a1812888dfa333d02e02c08a39dd0d6c12c20` (feat: thumbnails + refinement)
- **Frozen R4 runner:** untouched this revision (`validation/ux-02-fia-browser-tests.py` byte-unchanged; receipts below are new files, historical receipts unmodified)
- **Companion test:** `validation/r51-create-refinement-playwright.py` (new, Playwright/Chromium 143.0.7499.4)

## 1. M1 CI registration — CLOSED

Reproduced on `85b4f7a5` exactly as R5 characterized it: `npm run test:ci-registration` → `FAILED: 1 registration-drift violation(s)` — `test:whiteboard-wb01-production-contract is registered but runs nowhere in ci.yml and carries no exclusion entry`.

Fix (`07b6e826`): the exact command registered as a real named step (`Whiteboard WB-01 production-contract battery (PR #128)`) directly after the Whiteboard workflow UI-state battery and before the M1 assertion, in the `check` job, following repository step conventions. No thresholds, exclusions, skips or duplicate registrations.

Post-fix on the implementation commit: checker reports `unexplained: 0` → **PASSED**; the battery itself executes and passes **113/113**.

## 2. Assets — 8/8 verified

All eight WebP files were SHA-256-verified against the supplied `SHA256SUMS.txt` before and after copy (byte-exact, `sha256sum -c` → 8×OK) and decode-verified at **832×468** (PIL). They sit at `assets/production-previews/` with the canonical lane mapping (`classic→narration`, `story→scene-story`, `whiteboard`, `graphics2d→motion-graphics`, `character→character-animation`, `slides→keynote-slides`, `advertisement`, `podcast`), card order unchanged (LANE_ORDER). The ZIP and prompt are not in Git. The page source states these are AI-generated concept illustrations, never engine renders; no stock substitution, no base64, no hotlinks, no fake video controls.

## 3. Create-a-production refinement

- Heading kept (`Create a production`); subtitle is now `Choose a format to get started.`
- Exact customer-facing descriptions per the assignment table replace the jargon-bearing purpose lines (`classic compositor`, `declarative doc`, `native rig channel`, `TTS stack`, `graphics substrate` removed; unverified `$0` cost claims removed).
- Thumbnails edge-to-edge in consistent 16:9 frames (explicit `width="832" height="468"` attributes, `object-fit: cover`, rounded top corners, full-bleed to the card top); image unobstructed — the selected checkmark moved from the overlapping absolute badge into the title row; the duplicate `::after` badge is suppressed on this page.
- Violet selected outline (border + 2px ring, `--primary`), visible `:focus-visible` outline (WCAG 2.4.7), subtle hover that collapses under the prototype's global `prefers-reduced-motion` law.
- Empty `alt` (decorative; the card's accessible label names the format); first four thumbnails `loading="eager"`, offscreen four `loading="lazy"`; a failed image keeps the 16:9 frame and the layout.
- Responsive: 1 column at 390, 3 at 1024, 4 at 1440/1920, 4 inside the constrained 1280px content area at 3440. Both sub-12px text usages on this page (`--text-xs` = 11px token) are pinned to the 12px `--text-sm` token — minimum rendered font size on the page is 12px at every viewport.
- Sticky Continue bar: bottom padding verified — at every viewport the last row renders fully above the bar at max scroll and the last card stays keyboard-reachable. (The app shell is a fixed 100vh grid whose scroll container is `.main`; the pre-existing fixed 224px sidebar at narrow widths is shell behavior shared by all prototype pages, unchanged by R5.1 — dedicated `mobile-*.html` pages remain the mobile surface.)
- Selection/announcement hygiene: the redundant `"X selected"` toast is removed (aria-pressed + action-bar label + hint remain — one live announcement instead of two); hint copy is customer-facing; the invalid-deep-link refusal message is preserved verbatim (governed assertion). Continue gained a re-entrancy guard (no double navigation / duplicate drafts); project identity, canonical route builder, state store, lane-aware routing and dedicated brief flows are untouched.

## 4. Verification (all at `1a5a1812…`)

| Gate | Result |
|---|---|
| Companion Playwright battery (105 checks × mappings/decode/keyboard/selection/reduced-motion/image-failure/clearance/columns) | **105 passed, 0 failed** — twice (worktree + clean checkout) |
| Governed browser suite (71 journeys, 5 viewports) on a clean checkout | **453/453 assertions, 0 unexpected errors, ALL PASS** — receipt `validation/evidence/r51/ux-02-fia-r51-test-receipt.json` |
| Receipt verifier (repository checker) | **ACCEPTANCE VERIFIED** with `--expect-revision 1a5a1812…` + **REGRESSION EVIDENCE VALID** |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS (exit 0) |
| `npm run test` (unit) | **1150 passed, 0 failed** |
| `npm run test:typography-scale` | PASS — 0 sub-12px / 709 files |
| `npm run test:whiteboard-wb01-production-contract` | **113 passed, 0 failed** |
| `npm run test:ci-registration` | PASSED (`unexplained: 0`) |
| Screenshots | 9 new captures bound to `1a5a1812…` in `validation/evidence/r51/` (manifest `r51-companion-manifest.json`; historical manifests untouched) |

## 5. PR #128 combined-tree assessment (disposable worktree, not pushed)

- SHAs: #128 `ceb93797ad3c6513743818f86140ccb81f5ee489` + UX `1a5a1812888dfa333d02e02c08a39dd0d6c12c20`; Git merge clean both relevant files auto-merged.
- **Untouched combination: FAILS** `scripts/check-ci-registration.mts` — `exclusion entry test:whiteboard-wb01-production-contract (check-chain-local) claims chain-only but ci.yml now runs it — the CI-widening decision happened; prune the entry and record it` (1 violation). This is exactly the predicted stale-exclusion inconsistency; merge order cannot resolve it.
- **Local correction required (disposable tree only):** remove that single stale exclusion row (diff below). After the correction: checker **PASSED** (`unexplained: 0`), WB-01 contract battery **117/117** (the #128 tip carries four more contract checks than the UX branch — both counts pass on their own bases), typography battery **PASS — 0 sub-12px / 728 files**. `wb-acceptance` and all engine tests untouched; no #128 ref was modified or pushed.

```diff
--- a/scripts/check-ci-registration.mts
+++ b/scripts/check-ci-registration.mts
@@ -144,7 +144,6 @@ const EXCLUSIONS: Array<[string, "bench-harness" | "check-chain-local" | "drill"]
   // (ci.yml) — their exclusion rows were PRUNED per this checker's own
   // drift law (a claimed-claim must match reality).
   ["test:whiteboard-quality-profile", "check-chain-local", "rides the local check chain"],
-  ["test:whiteboard-wb01-production-contract", "check-chain-local", "rides the local check chain (the WB-01 milestone battery: pure, no DB/DOM; CI-widening is a per-suite decision recorded HERE when made)"],
   ["test:whiteboard-e2-boundary", "check-chain-local", "rides the local check chain — the R6 e2/ boundary battery (mission M1); CI-widening is a per-suite decision recorded HERE when made"],
   ["test:playbooks", "check-chain-local", "rides the local check chain"],
   ["test:playbooks-workspace", "check-chain-local", "rides the local check chain"],
```

**Integration readiness (separate from UX acceptance):** Git merge is clean, but the combined tree requires the one-line exclusion prune above in `scripts/check-ci-registration.mts` (an engine-repo file outside this engagement's write boundary). Until that lands on the integration side, combined CI stays red on the stale row — **integration blocked on that single-line reconciliation**, everything else verified green on the combined tree.

## 6. Hard rules honored

No merge, no force-push, no deployment, no `main` changes, no #128 edits, no engine work; writes confined to `docs/design/**` plus the one authorized ci.yml registration step; the ZIP/prompt excluded from Git; no credentials requested or persisted; historical receipts and manifests byte-unchanged; the frozen runner untouched; skip ≠ success respected (new receipts are executed-run artifacts, validated against the tested SHA).
