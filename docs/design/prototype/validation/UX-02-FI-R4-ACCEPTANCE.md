# UX-02-FI-R4 — Final Acceptance Report (AC-01…AC-12 closure)

Engagement: UX-02-FI-R4 — final functional-integrity, evidence-integrity and
CI acceptance closure for PR #129 (branch `design/ux-01-cinematic-studio`).
Implementation revision under test: **`a71be14fa38ddfefa2a2cd4ef4bed4ce31aa1128`**
(remote tip of the branch at closure; base `main` @ `00b19bb6`).

## Verdict: CONDITIONAL PASS — READY FOR OWNER ACCEPTANCE REVIEW

Every in-scope functional, evidence and delivery gate passes with inspectable
artifacts. The single remaining CI red is the pre-existing **production**
typography violation `src/components/ibismuh/whiteboard/whiteboard-studio.tsx:1286`
(`text-[11px]`, 12px floor law) — demonstrated inherited (see G17), outside
this engagement's authorized write boundary (`docs/design/**` only), and
unchanged by it. The WP6 hotfix remains BLOCKED pending explicit owner
authorization; PR stays open and **unmerged**.

## AC closure matrix

| ID | Finding | Closure | Evidence |
| --- | --- | --- | --- |
| AC-01 | Verifier accepted a synthetic false-pass receipt | **CLOSED** — rebuilt checker rejects it in every mode | `validation/verifier-adversarial-tests.py` case 01a/01b (exit 1); 24/24 battery PASS |
| AC-02 | No source-revision validation | **CLOSED** — 40-hex git identity + `git cat-file -e` existence + `--expect-revision` binding | battery cases 02/03/18; checker layers 1/3/5 |
| AC-03 | Mandatory journey inventory not enforced | **CLOSED** — governed `acceptance-manifest.json` inventory generations pinned per runner SHA; invented/missing/duplicate ids rejected | battery cases 05/06/08; manifest v1 (64) + v2 (71) |
| AC-04 | Viewport coverage not enforced | **CLOSED** — required viewports enforced from the manifest; fictional viewports and missing per-viewport rows rejected | battery cases 09/10 |
| AC-05 | Placement persistence unproven | **CLOSED** — journey `asset:studio-place-persist` | R4 tip receipt; stable place-* id + edited property survive reload; canvas reflects persisted state; removal persists |
| AC-06 | Dependency-protected deletion unproven | **CLOSED** — journey `asset:dependency-guard` + new shared refusal dialog | refusal names production+placement; scenes intact; placement removal permitted; asset deletes once unreferenced |
| AC-07 | Render-center transitions unverified | **CLOSED** — journeys `render:queue-advance-complete`, `render:cancel-and-retry` | queued→rendering→completed, cancel, failure→retry on stored+visible state, persist across reload; honestly labeled simulation |
| AC-08 | Adversarial safe rendering insufficient | **CLOSED** — journeys `xss:project-title-surfaces`, `xss:asset-name-upload` | payloads through rename dialog/toast/card/chip/delete dialog/upload name render as inert text; no unauthorized nodes; handlers never execute |
| AC-09 | Independent-project editing unproven | **CLOSED** — journey `isolation:two-projects` | distinct canonical ids, independent models/placements/history, persistence after reload, no benchmark leakage |
| AC-10 | Revision-bound screenshots unavailable | **CLOSED** — 22 genuine PNGs + manifest, hashes verified | `validation/evidence/manifest.json` + `screenshots/`; `--mode artifacts` VERIFIED |
| AC-11 | Inherited production typography violation | **BLOCKED (owner authorization)** — precisely classified, inherited, out of scope | G17 below |
| AC-12 | Final clean-checkout + CI acceptance outstanding | **CLOSED (in-scope portion)** — fresh-checkout acceptance run + full CI inspection | fresh-checkout receipt bound to `a71be14`; CI run 50304325983 profile unchanged by this engagement |

## Gate matrix

| Gate | Classification | Evidence |
| --- | --- | --- |
| G01 remote baseline verified | **PASS** | remote tip fetched and pinned = `a71be14`; PR #129 head matches |
| G02 previous work preserved | **PASS** | 64 existing journeys byte-carried into the 71-journey runner; no assertion weakened; R2/R3 receipts retained |
| G03 false-pass receipt rejected | **PASS** | battery 01a/01b reject |
| G04 revision validation enforced | **PASS** | battery 02/03/18 |
| G05 journey inventory enforced | **PASS** | governed manifest + battery 05/06/08 |
| G06 viewport coverage enforced | **PASS** | battery 09/10; receipts carry rows at all 5 viewports |
| G07 historical regression evidence validated | **PASS** | v1 trio re-verified under the hardened checker (regression mode only) |
| G08 placement persistence | **PASS** | `asset:studio-place-persist` executed+passed |
| G09 dependency protection | **PASS** | `asset:dependency-guard` executed+passed |
| G10 render-center transitions | **PASS** | both render journeys executed+passed (simulated, honestly labeled) |
| G11 adversarial safe rendering | **PASS** | both XSS journeys executed+passed |
| G12 project isolation | **PASS** | `isolation:two-projects` executed+passed |
| G13 mandatory journeys pass | **PASS** | 71/71 executed, 453/453 assertions, exit 0 |
| G14 five viewports exercised | **PASS** | rows recorded at 1920×1080/1440×900/1024×768/390×844/3440×1440 |
| G15 identical-runner three-revision regression | **PASS** | runner `dbfad5c8…` across d884bd4f (188/300 FAIL), fcbdbf35 (233/317 FAIL), a71be14 (453/453 PASS) |
| G16 screenshots retrievable + hash-verified | **PASS** | artifacts mode VERIFIED; remote raw fetch re-verified post-push |
| G17 typography gate | **BLOCKED (inherited, out of scope)** | `scripts/test-typography-scale.mts` exit 1, sole offender `whiteboard-studio.tsx:1286` across 709 src files, 0 docs/design offenders; file blob `a7c9ca63…` **identical** on `main`@00b19bb, `d884bd4f`, `e72b16fa`, `a71be14` — predates and is unchanged by this engagement; owner authorization for the WP6 hotfix was not provided |
| G18 fresh-checkout acceptance | **PASS** | clean clone of remote @ `a71be14`, working tree clean, runner SHA matched `dbfad5c8…`, suite ALL PASS (see receipt) |
| G19 remote implementation verified | **PASS** | pushes verified by ref updates + fresh clone bytes |
| G20 applicable CI checks green | **BLOCKED (sole inherited offender)** | run 50304325983: 6 success (Typecheck, Lint and Unit steps inside the failing job passed BEFORE the typography step), 2 skipped-by-design (E2E, Docker smoke), 1 failure = typography step; the P2B upload annotation is a documented cascade (bench step sits after typography and never runs; upload has `if: always()` + `if-no-files-found: error`) |
| G21 PR remains unmerged | **PASS** | PR #129 open, not merged |
| G22 owner acceptance package complete | **PASS** | this report + receipts + screenshots + ledger + updated PR description |

## Final numbers

- Journeys: **71** (64 preserved + 7 new), 5 mandated viewports.
- Tip acceptance: **453/453 assertions**, 0 unexpected errors, exit 0.
- Comparative (identical frozen runner `dbfad5c8…`): d884bd4f **188/300 FAIL**,
  fcbdbf35 **233/317 FAIL**, a71be14 **453/453 PASS**.
- Verifier battery: **24/24 executed expectations**, 1 documented deferral
  (case 18 executes only when the receipt revision differs from HEAD; it
  passed in the pre-evidence run when tip was behind HEAD).
- Screenshots: **22** revision-bound PNGs, SHA-256 verified.

## Remaining prototype limitations (honest)

1. Render queue advancement is a visible simulation; no backend render is
   performed or claimed (labeled in UI and journeys).
2. Asset upload is a mock file picker; no real binary ingestion.
3. One accepted `text-[11px]` production file blocks the CI typography step
   until the owner-authorized WP6 hotfix lands.
4. The `refresh`/`selectJob`/`openDownload` render-center handlers were
   never exported before this engagement (every header/detail control threw
   on click); repaired here and journey-verified.
