# UX-02-FI-R3 — three-revision regression evidence (WP10/WP11)

> **R4 update (WP1/WP2).** The receipt checker has been replaced by the
> hardened `validation/receipt-integrity-check.py` (six verification layers,
> explicit modes `structural` / `regression` / `acceptance` / `artifacts`,
> governed requirements in `validation/acceptance-manifest.json`). The
> historical receipts below remain valid under the new checker at
> `--mode regression` (inventory generation v1, runner sha
> `a2f001f4…`); they are NOT acceptance evidence. For historical receipts,
> pass the v1 runner bytes (extract from git history, e.g.
> `git show e72b16fa:docs/design/prototype/validation/ux-02-fia-browser-tests.py`)
> as `--runner`. The adversarial battery
> `validation/verifier-adversarial-tests.py` proves the checker rejects 18
> reproduced forgery classes and accepts only honest evidence. See
> `validation/receipt-integrity-check.py --help`.

All three receipts below were produced by the **same frozen runner bytes**
(`sha256 = a2f001f4bf6a96df81f3d3139095dd5835505a99bef3d13a15b305f3459f7f43`,
`validation/ux-02-fia-browser-tests.py`), executed for real in Chromium via
Playwright 1.57.0 against three distinct revisions of this branch. Nothing
was hand-edited; verify any copy with `validation/receipt-integrity-check.py`.

| Revision | Role | Assertions | Journeys | Outcome |
| --- | --- | --- | --- | --- |
| `d884bd4f` | UX-02-FI-A defect baseline (the revision whose 4 known defect coordinates opened this task) | 171/276 | 64 attempted, 37 raised | **FAIL** (exit 1) |
| `fcbdbf35` | UX-02-FI-A-R3 audit start (R2 lint-gate repairs, pre-rebuild) | 216/293 | 64 attempted, 31 raised | **FAIL** (exit 1) |
| `e5d07e84` | Fixed tip pushed for R3 acceptance | **377/377** | 64/64 executed, 0 missing, 0 raised | **PASS** (exit 0) |

## How the runs were produced

1. The frozen runner bytes were copied unmodified into a `git worktree`
   checked out at each historical revision (the pre-fix revisions have no
   committed copy of the 64-journey runner; the frozen bytes are the
   single constant across the comparison).
2. Each worktree's `docs/design/prototype` was served with
   `python3 -m http.server` (ports 8090/8091/8092) and the suite run with
   `python3 validation/ux-02-fia-browser-tests.py --base-url
   http://localhost:<port>` from that worktree's `docs/design/prototype`.
3. Receipts are written by the runner itself to
   `validation/ux-02-fia-test-receipt.json` and copied here unmodified,
   named by the revision that produced them.

## What the FAIL receipts prove

The identical runner that passes 377/377 at the fixed tip **detects the
defect class** at both pre-fix revisions: at `d884bd4f` 105 assertions
fail across the then-broken lifecycle/inspector/object-op/timeline
surfaces, and at `fcbdbf35` 77 assertions fail plus the studio journeys
still raise (the DOM contract and state wiring repaired in R3 did not
exist yet). Every attempted journey is accounted for in each receipt
(statuses `executed`/`exception`); no journey was skipped silently.

## Verification

```
python3 validation/receipt-integrity-check.py --runner \
  validation/ux-02-fia-browser-tests.py \
  validation/regression-evidence/d884bd4f-receipt.json \
  validation/regression-evidence/fcbdbf35-receipt.json \
  validation/regression-evidence/e5d07e84-receipt.json
```

Expected: `consistent (outcome=FAIL)` twice, `consistent (outcome=PASS)`
once, exit 0.
