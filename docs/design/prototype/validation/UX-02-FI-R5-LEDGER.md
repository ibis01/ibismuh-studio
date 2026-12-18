# UX-02-FI-R5 — Durable Ledger (working record, append-only)

Continuation of `UX-02-FI-R4-LEDGER.md`. Every entry records what ran, where, against what bytes, and how to re-verify.

## Baseline (carried from R4 closure)

- Branch `design/ux-01-cinematic-studio`; PR #129 open/unmerged; base `main@00b19bb6`.
- Frozen runner `dbfad5c8a0579365a6da4581cec5d24d05cf91d74268c84e7d198e5e33738687` (v2, 71 journeys / 453 assertions / 5 viewports).
- R4 receipts verified (adversarial battery 25/25; screenshots 22/22 + remote-raw hash samples).

## WP0/WP1 — re-verification on session restarts

- Remote branch tips confirmed per restart: UX tip, `integration/wb-complete-engine@ceb93797`, `main@00b19bb6`.
- Worktree `/home/z/my-project/wt-work` clean; `npm install` exit 0 (586 packages; two corrupted packages — `date-fns`, `next` — detected via `npm ls` and repaired by reinstall; typecheck red → green after repair).

## WP2 — typography hotfix (owner-authorized)

- Reproduction at `f7ebed2e` worktree: exit 1, 1/709 files, `whiteboard-studio.tsx:1286` `text-[11px]`.
- Blob inheritance: `a7c9ca63…` identical on `main@00b19bb6` / `f7ebed2e` (defect inherited, untouched by UX work); fix blob `d1b759f5…` byte-identical to PR #128's own fix at `ceb93797`.
- Local commit built (ad808712-equivalent tree), delivered via MCP Contents API → remote `96fe7f79`; `git rev-parse` tree comparison proved **identical trees** before rebinding local work to the remote revision.
- Gates at `96fe7f79` (fresh): typography PASS / typecheck PASS / lint PASS / unit 1150/1150 / wb01-contract 113/113.

## WP3/WP4 — acceptance + reproducibility

- Tip run at `96fe7f79`: 453/453, 71/71, exit 0 (receipt `915cfdd0…`).
- Fresh-checkout: clean `git clone` of the remote branch, checkout `96fe7f79`, runner bytes re-verified → 453/453, 71/71, exit 0 (receipt `fdad3302…`); verifier ACCEPTANCE + REGRESSION modes pass at the clone.
- Regression chain revalidated: 188/300 → 233/317 → 453/453 → 453/453 (frozen runner throughout; R4 receipts preserved).
- Transport-fidelity incident: first tip-receipt push (`8c6dd768`) drifted in 3 places; disclosed in the commit message and corrected byte-exact (`3028d955`). Fresh-checkout receipt first-push blob-verified (`41363703`).

## WP5 — PR #128 integration

- `git merge-tree --write-tree` both directions: clean; result tree `a4b149a3…`; sole overlap file `whiteboard-studio.tsx` converged `d1b759f5…` on both sides.
- Combined-tree typography battery: PASS (0 sub-12px / 728 files). Local-only simulation object `d1053bd5…`; no remote merges.

## WP7 — CI findings (the M1 exposure)

- Run `50327006854` (tip `3028d955`): steps 1–55 success incl. step 25 typography (first green); step 56 M1 **failure**; cascade skip to step 83; E2E skipped via `needs: check`.
- M1 root cause: `test:whiteboard-wb01-production-contract` registered by `6cade536`, merged to `main` via PR #111 (`00b19bb6`), never registered in `ci.yml`, never excluded. Inputs byte-identical across main/branch. Latent on both (typography aborted at step 25); exposed here by the fix. `main` push CI red since 2026-12-15 (`49469330037`); main's "green" runs are schedule events running only E2E + Route-probe.
- Battery proven 113/113 locally → remedy is registration, not exclusion. Both fix sites outside the authorized boundary → left red, scoped proposal in `UX-02-FI-R5-ACCEPTANCE.md` §6.

## WP7 — final CI record (docs tip `619f5a70`)

- Run `50331889909` (2026-12-18T15:54Z): **6 success / 2 skipped / 1 failure** — Production build, Clean-clone bootstrap, PostgreSQL integration, Release-gate governance, Secret scan, Money-path all success; E2E (Playwright) skipped via `needs: check` cascade and Docker production smoke strategic-skipped (both honestly recorded, skip ≠ success); the sole failure is the check job.
- The check-job failure profile is identical to run `50327006854` **by construction**: `96fe7f79..619f5a70` touches `docs/design/**` exclusively (0 non-docs files, proven), so the typography battery's `src/**` scan and M1's `package.json`/`ci.yml`/`scripts` inputs are unchanged — typography green, M1 red. Locally reproduced on the same inputs: exactly 1 registration-drift violation.
- Final disposition: **CONDITIONAL PASS** — AC-11 (typography) CLOSED and CI-proven; the M1 registration drift is the sole remaining red, awaiting the one-line owner-authorized ci.yml registration proposed in `UX-02-FI-R5-ACCEPTANCE.md` §6.

## Verdict

**CONDITIONAL PASS** — R4 blocker AC-11 CLOSED (typography, CI-proven green); sole remaining red is the inherited M1 registration drift requiring a one-line owner-authorized ci.yml addition. E2E real execution is queued behind it (`needs: check`).

## Resume instructions (if session dies)

Recovery phrase `continue R5`. Worktree `/home/z/my-project/wt-work` (detached; rebind to `origin/design/ux-01-cinematic-studio` tip). All state durable in git; no credentials anywhere. Remaining work is documentation-only unless the owner authorizes the M1 registration.
