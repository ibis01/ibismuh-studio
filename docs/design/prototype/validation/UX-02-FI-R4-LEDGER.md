# UX-02-FI-R4 — Durable Execution Ledger

Engagement: final functional-integrity, evidence-integrity and CI acceptance
closure (WP0–WP9). All work confined to `docs/design/**` plus PR
documentation. Token handling: the push token was used only as an inline
remote URL for `git push`; never written to files, configs or outputs
(outputs redacted).

## Ground truth (WP0)

- Remote branch tip at start: `e72b16fa` (authoritative, verified by fetch).
- PR #129: open, unmerged, base `main`@`00b19bb`, mergeable_state unstable.
- CI at `e72b16fa` (run 50148655584): 6 success / 2 skipped / 1 failure —
  "Typecheck · Lint · Unit", failing step = typography scale; P2B evidence
  upload annotation is a cascade (bench step never runs after typography
  fails; upload is `if: always()` + `if-no-files-found: error`).
- Final CI at evidence tip `73fdfa9` (run 50310542581): 6 success / 2
  skipped / 1 failure — identical profile; the sole red remains the
  inherited typography step. CI at `a71be14` (run 50304325983) had the same
  profile: this engagement introduced no new CI failures.
- Worktrees rebuilt from remote objects: wt-d884 (`d884bd4f`),
  wt-fcbd (`fcbdbf35`), wt-work (`e72b16fa` → commits below).
- Typography inheritance re-proven: `whiteboard-studio.tsx` blob
  `a7c9ca637a98f17094c6b4c199bef36cbd89d869` identical on `main`@00b19bb,
  `d884bd4f`, `e72b16fa`, `a71be14`.

## Commits (this engagement)

| Commit | Content | Verification |
| --- | --- | --- |
| `908333b` | WP1+WP2: hardened receipt-integrity-check.py (6 layers, 4 modes, governed manifest) + verifier-adversarial-tests.py + acceptance-manifest.json (inventory v1) | battery 20/20 at commit time; all 4 committed receipts re-verified regression-valid |
| `a71be14` | WP3+WP4: 7 new journeys (64→71), prototype repairs (dependency guard + refusal dialog, assetUsageScan, honest simulated tickRenders, render-center handler exports, upload-name field), runner portability (script-dir receipt path, --auto-serve, --receipt-path, receipt-write-failure never success), manifest inventory v2 (runner `dbfad5c8…`) | smoke 76/76; full suite 453/453 ALL PASS; pushed and re-fetched |
| `d90ab23` | WP4+WP7: final regression receipts (comparative trio + fresh-checkout), rebuilt evidence capturer, battery artifact cases live (24/24), acceptance report + ledger | receipts verified regression+acceptance modes |
| `73fdfa9` | WP5: 22 revision-bound screenshot PNGs + evidence/manifest.json | --mode artifacts VERIFIED; 6/6 remote-raw samples hash-matched |

## Runs performed (frozen runner `dbfad5c8a0579365a6da4581cec5d24d05cf91d74268c84e7d198e5e33738687`)

| Run | Revision | Result | Receipt |
| --- | --- | --- | --- |
| Tip acceptance (auto-serve) | `a71be14` | 453/453 ALL PASS, exit 0, 71/71 executed, 0 unexpected | `validation/ux-02-fia-test-receipt.json` → `regression-evidence/a71be14-receipt.json` |
| Comparative d884bd4f | `d884bd4f` | 188/300, 43 raised, 0 missing, exit 1 | `regression-evidence/d884bd4f-receipt-r4.json` |
| Comparative fcbdbf35 | `fcbdbf35` | 233/317, 37 raised, 0 missing, exit 1 | `regression-evidence/fcbdbf35-receipt-r4.json` |
| Fresh-checkout acceptance | `a71be14` | 453/453 ALL PASS, exit 0, 71/71 executed (clean remote clone, working tree clean, runner SHA re-verified) | `regression-evidence/a71be14-fresh-checkout-receipt.json` |

## Evidence artifacts

- Screenshots: `validation/evidence/screenshots/*.png` (22, revision-bound,
  SHA-256 in `validation/evidence/manifest.json`), `--mode artifacts`
  VERIFIED.
- Adversarial battery final state: 24/24 executed expectations PASS, 1
  documented deferral (case 18 requires receipt revision ≠ HEAD; it PASSED
  in the pre-evidence state when tip was behind HEAD).
- Checker verdicts: tip receipt ACCEPTANCE VERIFIED; comparative trio
  REGRESSION EVIDENCE VALID (FAIL, FAIL, PASS); v1 historical trio
  regression-valid with the v1 runner bytes.

## Gate / AC classification

See `validation/UX-02-FI-R4-ACCEPTANCE.md` — verdict **CONDITIONAL PASS**;
G17/G20 (typography) BLOCKED as inherited, out-of-scope, owner
authorization unavailable.

## Next executable steps (for the owner)

1. Authorize (or decline) the WP6 hotfix: replace `text-[11px]` with
   `text-xs` at `src/components/ibismuh/whiteboard/whiteboard-studio.tsx:1286`
   (blob-verified inherited violation). CI typography step then gates the
   branch normally again.
2. Review PR #129 with the acceptance package; merge is owner-authorized
   only.
3. Rotate the push token that was pasted into chat (recommended regardless
   of outcome).
