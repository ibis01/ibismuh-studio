# UX-02-FI-R5 — Typography Closure, Fresh-Checkout Reproduction and the M1 Exposure

**Engineering verdict: CONDITIONAL PASS — the R4 blocker (AC-11, inherited production typography violation) is CLOSED and proven green in CI; a second, previously-latent INHERITED defect (M1 CI-registration drift) surfaced as the sole remaining red and requires a one-line owner-authorized CI registration. PR remains open and UNMERGED.**

- Final tip: `413637035af86d61346dd8bc6d1a1b47b4d2402b` (evidence-only; see §8 for the executable-source relationship)
- Implementation revision under test: `96fe7f7986e2aac90ff975441d06765b9e71cfbc` (typography hotfix; parent `f7ebed2e`)
- Frozen runner: `dbfad5c8a0579365a6da4581cec5d24d05cf91d74268c84e7d198e5e33738687` — byte-identical since R4, re-verified at every run site
- Evidence root: `docs/design/prototype/validation/` — R4 documents retained; this arc adds `UX-02-FI-R5-LEDGER.md` and `UX-02-FI-R5-FIB-HANDOFF.md`

## 1. WP2 — the owner-authorized typography hotfix (AC-11 CLOSED)

**Reproduction (pre-fix, revision `f7ebed2e`, temporary worktree):**
`node --import tsx scripts/test-typography-scale.mts` → exit **1** — `FAIL — 1 sub-12px font-size utility(ies) under src/ (scanned 709 files)` — `components/ibismuh/whiteboard/whiteboard-studio.tsx:1286: <span className="font-mono text-[11px] tracking-tight opacity-90">`.

**Blob inheritance proof (defect predates and was unchanged by the UX engagement):**

| Revision | Blob of whiteboard-studio.tsx |
|---|---|
| `main` @ `00b19bb6` | `a7c9ca637a98f17094c6b4c199bef36cbd89d869` (violating) |
| `f7ebed2e` (R4 tip) | `a7c9ca637a98f17094c6b4c199bef36cbd89d869` (identical — inherited) |
| `96fe7f79` (R5 fix) | `d1b759f5ff964bfc73db0e8ae52ab817f9f89dfc` (compliant) |
| PR #128 @ `ceb93797` | `d1b759f5ff964bfc73db0e8ae52ab817f9f89dfc` (**byte-identical to the R5 fix**) |

The fix (`text-[11px]` → `text-xs`, 1 file / 1 line) converges byte-for-byte with the same one-line fix already carried by `integration/wb-complete-engine` — independent confirmation of the compliant replacement, and a guarantee of no cross-PR conflict (§4). Post-fix battery: **PASS — 0 sub-12px utilities across 709 scanned files**, and **CI step 25 "Typography scale (12px floor law)" = success** for the first time in this branch's history (run `50327006854`).

## 2. WP2.3 — local gates at the corrected revision (fresh runs)

| Gate | Result |
|---|---|
| `test:typography-scale` | PASS (0 violations / 709 files) |
| `typecheck` (preflight + tsc) | PASS (exit 0) |
| `lint` (eslint .) | PASS (exit 0) |
| `test` (unit suite) | **1150 passed, 0 failed** |
| `test:whiteboard-wb01-production-contract` | **113 passed, 0 failed** (the battery at the center of §6) |

## 3. WP3/WP4 — behavioral acceptance and reproducibility (453/453, twice)

| Run | Site | Receipt (committed) | Verifier |
|---|---|---|---|
| Tip acceptance | worktree @ `96fe7f79` | `validation/ux-02-fia-test-receipt.json` (blob `915cfdd0…`, commit `3028d955`) | ACCEPTANCE VERIFIED (`--expect-revision 96fe7f79`) + REGRESSION EVIDENCE VALID |
| Fresh-checkout | clean remote clone @ `96fe7f79` (tree clean, runner bytes re-verified) | `validation/regression-evidence/96fe7f79-fresh-checkout-receipt.json` (blob `fdad3302…`, commit `41363703`) | ACCEPTANCE VERIFIED + REGRESSION EVIDENCE VALID at the fresh clone |

Both runs: **71/71 governed journeys executed, 0 missing, 0 skipped-as-success; 453/453 assertions, 0 unexpected errors, exit 0**; viewports 390×844 / 1024×768 / 1440×900 / 1920×1080 / 3440×1440. The two receipts are independent runs — 32 differing lines (run-generated draft ids, placement ids, timestamps; identical byte size is a coincidence of equal-length substitutions). The R4 chain is preserved unmodified (`d884bd4f-receipt-r4.json` 188/300 FAIL, `fcbdbf35-receipt-r4.json` 233/317 FAIL, `a71be14-receipt.json` + `a71be14-fresh-checkout-receipt.json` 453/453 PASS — all frozen-runner evidence).

**Receipt transport-fidelity disclosure:** the first tip-receipt push (`8c6dd768`) carried three transport artifacts against the local authoritative receipt (one `journey_outcomes` key-order swap, one viewport field, one extra detail fragment). The verifier passed on both copies (structural verification is insensitive to them), but evidence must be a faithful copy: commit `3028d955` restores byte-fidelity and the commit message discloses the drift verbatim. The fresh-checkout receipt matched its local blob on first push.

## 4. WP5 — cross-branch integration assessment (PR #128)

`git merge-tree --write-tree` (read-only, both directions, merge-base `main@00b19bb6`): **clean merges, identical result tree `a4b149a3…`**; the sole overlapping file between the two PRs' changesets (156 vs 260 files) is `whiteboard-studio.tsx` — converged byte-identical (`d1b759f5…`) on both sides by §1. The anticipated combined tree passes the typography battery (0 sub-12px across 728 scanned files). Simulation ran on a local-only `commit-tree` object (`d1053bd5…`); no remote merge was performed and neither PR is merged.

## 5. WP6 — authenticated delivery and byte verification

All writes rode the connected GitHub authentication (MCP Contents API). The sandbox holds **no** git credentials (credential-helper probe empty; no env tokens, no netrc/ssh/helpers), and none were created: no token appears in any log, file, remote URL or commit. The fix commit's tree was verified **identical** to the locally-built commit before rebinding local work to the remote revision. Every pushed evidence blob was hash-checked against its local authoritative artifact (`915cfdd0…`, `fdad3302…`) — see §3 for the one disclosed correction.

## 6. WP7 — CI on the corrected line (the M1 exposure)

Run `50327006854` (tip `3028d955`, event `pull_request`), job "Typecheck · Lint · Unit", 90 steps:

- Steps 1–55 **success** — including, for the first time on this branch, step 25 **Typography scale (12px floor law)**: the R4 sole red is green in CI.
- Step 56 **"CI-registration drift assertion (M1)" — failure**; steps 57–83 skipped as its cascade; **E2E (Playwright) skipped via `needs: check`** (recorded honestly: skip ≠ success).

**The M1 failure is an inherited, previously-latent main defect — not a regression of this engagement:**

1. `test:whiteboard-wb01-production-contract` was registered in `package.json` by `6cade536` ("WB-01 — the canonical production configuration contract…") **without a ci.yml step and without an exclusion entry**; it reached `main` through the PR #111 merge (`00b19bb6`, 2026-12-15).
2. `ci.yml`, `scripts/check-ci-registration.mts` and `package.json` are **byte-identical** between `main` and this branch (diff-empty), so M1's inputs — and its verdict — are identical on both.
3. M1 never surfaced on `main` because `main` fails earlier: `main` carries the same violating blob `a7c9ca63…`, so its check job dies at step 25 and never reaches 56. `main`'s last push run (`49469330037`, `00b19bb6`) is **failure**; its recent "green" runs are `schedule` events that execute only 2 jobs (E2E + Route-probe) — the check job is not created at all.
4. This engagement's typography fix unlocked steps 26–56 for the first time on this branch — exactly the latent-defect exposure the M1 battery exists to provide.

Local M1 output: 130 registered scripts, 80 run as ci.yml steps, 49 exclusions, **1 unexplained: `test:whiteboard-wb01-production-contract`**. The battery itself passes **113/113** locally on this revision — the remedy is **registration (one ci.yml step alongside the other Whiteboard batteries), not exclusion**, and both candidate fixes (`ci.yml` or `scripts/check-ci-registration.mts`) sit **outside this engagement's authorized write boundary** (`docs/design/**` + the one authorized typography line). Per the engagement rules (no CI masking, no boundary violation) the red is left standing, precisely characterized, with the scoped one-line fix ready for owner authorization:

```yaml
# after the "Whiteboard workflow UI-state battery" step:
- name: Whiteboard WB-01 production-contract battery (PR #128 contract)
  run: npm run test:whiteboard-wb01-production-contract
```

## 7. WP7 — what remains for FULL green

With the M1 registration authorized and landed: check reaches green → `E2E (Playwright)` fires for real on the `pull_request`-event run (its condition `github.event_name == 'pull_request'` holds for this PR; it is currently skipped only through the `needs: check` cascade). Docker production smoke remains a documented strategic skip (opt-in via `workflow_dispatch` / label, unchanged from R4).

## 8. Evidence-revision vs final-tip relationship

`git diff 96fe7f79..41363703` (implementation revision → pre-docs tip) touches **only** `docs/design/prototype/validation/ux-02-fia-test-receipt.json` (61/61 lines within the receipt) — zero executable source changes; every subsequent evidence commit adds files under `docs/design/**` only. The acceptance evidence therefore binds exactly to the executable source at the tip.

## 9. AC-11…AC-12 status carry-over

| ID | Finding | Status |
|---|---|---|
| AC-11 | Inherited production typography violation | **CLOSED** (authorized hotfix `96fe7f79`; blob-proven inherited; CI step 25 green) |
| AC-12 | Clean-checkout + CI acceptance | **CLOSED in scope** (fresh-checkout 453/453 at the corrected revision; CI inspected — sole red reclassified to the new finding below) |
| **NEW** | **M1 CI-registration drift: `test:whiteboard-wb01-production-contract` registered on `main` (via `6cade536`/PR #111) without a ci.yml step or exclusion** | **OPEN — owner authorization required** (one-line registration; battery proven 113/113; previously masked on `main` and on this branch by the typography failure aborting at step 25) |

## 10. Hard rules honored

PR open and **not merged**; no force-push; writes confined to `docs/design/**` plus the single owner-authorized typography line; no engine/test/config changes; no runner regeneration (receipts remain identical-runner evidence); no credentials requested, persisted or logged; the receipt-transport drift was disclosed and corrected rather than silently kept; the newly exposed M1 red was left standing and characterized instead of being masked.
