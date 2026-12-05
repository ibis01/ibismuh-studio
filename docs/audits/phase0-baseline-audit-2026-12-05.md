# Phase 0 — baseline reproduction and engineering audit (2026-12-05)

**Program:** Whiteboard Engine — from the existing genuine-stroke architecture to professional
production quality · **Repository:** `ibis01/ibismuh-studio` · **Audited HEAD:** `a3a3bda7a8cede449e6caae6185ce6628923b13`
(main, clean tree at audit start) · **Machine manifest:** `docs/baselines/phase0-baseline-audit-2026-12-05.json`

Status vocabulary: PASS / PARTIAL / FAIL / BLOCKED / NOT VERIFIED.

## 1. What was verified (all on the audited HEAD, this machine)

| Gate | Script (exact, as shipped) | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | **PASS** (24 s, clean) |
| Lint | `npm run lint` | **PASS 0 / 0** |
| Lint budget | `npm run lint:budget` | **PASS** (0/0 vs baseline 0) |
| Unit battery | `npm run test` | **PASS 1150 / 1150** (matches committed receipts) |
| Trace | `npm run test:whiteboard-trace` | **PASS 25 / 25** |
| Placement | `npm run test:whiteboard-placement` | **PASS 27 / 27** |
| Compounds | `npm run test:whiteboard-compounds` | **PASS 55 / 55** |
| Profiles | `npm run test:whiteboard-profiles` | **PASS 22 / 22** |
| Anchors parity | `npm run test:anchors-parity` | **PASS — ALL CHECKS** |

Setup note: the audit sandbox's npm blocks install-scripts by default; the repo's own
`npm run setup` (conditional prisma bootstrap) was run manually — the shipped entry, no code changes.
Playwright chromium `1255` installed to match the repo's `playwright-core` resolution.

## 2. Baseline reproduction — the headline result

`scripts/wb-p2-after-harness.mts` re-rendered the frozen P2-0 six-class corpus baseline
through the real product path (`renderWhiteboard`: chromium rasterize + ffmpeg, network-aborted):

| Receipt | Value |
|---|---|
| Re-render sha256 | `19b3eb8182bf2694312eaceaa10d5243f3e9707f09d56e50634f4ad1bb6cd68b` |
| Committed baseline | `19b3eb8182bf2694312eaceaa10d5243f3e9707f09d56e50634f4ad1bb6cd68b` |
| Verdict | **BYTE-IDENTICAL ACROSS MACHINES.** The genuine-stroke doc listed cross-machine
x264 bit-determinism as "documented-not-chased"; this run CHASES it and it holds for the
frozen baseline. The deterministic frame plan is real end-to-end. |

The AFTER render reproduced byte-for-byte as well (`a5812a9e…`, 1128 frames @ 24/1,
47.000 s, 7,879,052 bytes, progressiveShare **100 % on all six scenes**) — matching the
committed `docs/baselines/wb-p2-after-2026-12-04.json` exactly. **Six-class benchmark: REPRODUCED.**

After the dependency-audit slice (§4) the frozen baseline was re-rendered once more and is
STILL `19b3eb81…` — the fix is provably render-inert.

## 3. Aspect probes + preview/render parity

`scripts/wb-preview-parity.mts` (the P1-F pixel-parity harness, receipted codec-band budgets
from `parity.ts`) was run on all three aspects through the real engine, 6 samples × 5 scenes each:

| Aspect | Samples | Worst mean \|Δ\| | Worst over-tol | Worst tile | Gate |
|---|---|---|---|---|---|
| 16:9 (1920×1080@24) | 30/30 PASS | 0.4988 | 2.754 % | 30.4 % | **GATE GREEN** |
| 9:16 (1080×1920@24) | 30/30 PASS | 0.4544 | 2.522 % | 35.6 % | **GATE GREEN** |
| 1:1 (1080×1080@24) | 30/30 PASS | 0.5452 | 3.319 % | 43.2 % | **GATE GREEN** |

All inside the receipted budgets (mean ≤ 3, over-tol ≤ 6 %, worst tile ≤ 50 %) — the editor
preview and the final MP4 carry the same picture at every sampled frame. Machine receipts
committed: `docs/baselines/phase0-parity-{16x9,9x16,1x1}-2026-12-05.json`.
**Portrait / square / landscape probes: RECORDED.**

## 4. Dependency audit — 7 high findings, root-caused and CLEARED

`npm audit` at HEAD: **7 HIGH, all in the dev-only eslint toolchain, zero production exposure:**

- `typescript-eslint` 8.74.0 (dev) → `@typescript-eslint/{eslint-plugin,parser,type-utils,utils,typescript-estree}` 8.74.0
- → nested **minimatch 11.0.1** under `typescript-estree` (advisory range 7.4.0–11.0.7:
  GHSA-cf2h-pxjq-68xw quadratic compile regression; GHSA-c859-jr93-m5j4 escape mismatch)

**Root cause:** the repo's own `package.json` overrides pinned
`@typescript-eslint/typescript-estree → minimatch: "11.0.1"` (an exact pin that predates the
advisory and sits inside the vulnerable window). Every OTHER minimatch copy in the tree
already dedupes to fixed 11.0.10 via the root `^11.0.1` override.

**Disposition (smallest appropriate change, no unrelated package touched):**

- `package.json`: nested override `"11.0.1"` → `"^11.0.10"`
- `package-lock.json`: the one nested entry rewritten to 11.0.10 (coordinates copied from the
  root dedupe entry; `dev: true` preserved)
- Post-fix: **`npm audit` → 0 vulnerabilities**; lint 0/0; lint-budget PASS; unit 1150/1150;
  frozen baseline re-render byte-identical.
- Upstream note: `typescript-eslint` 8.74.0 is still the registry's latest 8.x, so the
  override is the ONLY available fix and it avoids bumping the freshly-frozen eslint-10 toolchain.

## 5. Legacy demo — labeled, recovery scoped, honestly blocked

**Label: `UNVERIFIED LEGACY DEMO — SOURCE COMMIT UNKNOWN`** (per the program order; byte
comparison is impossible here — the supplied MP4 is present only as a hash in the plan).

- **Authored project: RECOVERED.** `scripts/wb-demo-genuine-stroke.mts` + `scripts/wb-demo-assets.mts`
  (16 original hand-authored SVGs) merged to main via `6f90b6e`; the implementation report's
  verified artifact metadata (76.2 s / 11.8 MB / 1920×1080@24 h264+AAC) matches the supplied
  file's stated metadata exactly — consistent with, but not proof of, that provenance.
- **Full narration-matched reproduction: BLOCKED** in this environment — the harness requires
  the house-TTS narration WAVs (`validation/wb-demo/vo/scene-N.wav`), gitignored artifacts of
  the producing machine; no TTS provider is wired here. A silent video-track render would NOT
  be metadata-comparable and was deliberately NOT produced (no misleading receipts).
  The WB-P2 byte-identical frozen-check (§2) serves as the reproducible-benchmark anchor.
- Incidental finding: `uploads/vid/final.mp4` in the tree is corrupt (no moov atom) —
  pre-existing, unrelated; flagged for owner cleanup.

## 6. Architecture confirmed (the preservation map)

The audit confirms the plan's preservation list is REAL and load-bearing, verified in source:

- `wb-page.ts` is the ONE compose (`composeScene`) + ONE applier (`APPLY_FRAME_FN`), consumed
  by the renderer (server-side) and the editor canvas (client-side) — no second implementation.
- `timing.ts` carries the full deterministic plan: `scheduleScene`, `frameAt`, `handAt`,
  `eraserWipeAt` (three-pass), `resolveCarriedInk`, `cameraAt`, `drawingGenuineness` (the receipt),
  `handTiltDeg` (the D1 lean law).
- `parity.ts` + `preview-clock.ts` + the parity harness give the preview≡final law its teeth.
- Library packs + W3 validator + `loadLibrary` merge; blind-review packaging; P2 frozen law.

## 7. Phase 0 exit gate

| Criterion | Status |
|---|---|
| Current-main rendering is reproducible | **PASS** (byte-identical, cross-machine) |
| Provenance manifest is complete | **PASS** (`docs/baselines/phase0-baseline-audit-2026-12-05.json`) |
| Legacy demo correctly labeled | **PASS** (UNVERIFIED — SOURCE COMMIT UNKNOWN) |
| Six-class benchmark reproduced | **PASS** |
| Portrait, square, landscape probes recorded | **PASS** (parity-backed) |
| Preview/render parity checks exist | **PASS** (ran green on all three aspects) |
| Dependency findings have dispositions | **PASS** (root-caused, fixed, 0 vulns) |
| Existing regression tests remain green | **PASS** (1150 unit + 129 suite tests) |

**PHASE 0 EXIT GATE: PASS.** Phase 1 (visual storytelling and composition) may begin.

## 8. Remaining blockers / next actions

1. Human blind votes remain PENDING by design (the judge kit is cut and committed-as-receipt;
   the honesty law holds) — carried into Phase 4's evaluation program.
2. The house-TTS narration WAVs for the legacy demo would unlock a full metadata-comparable
   reproduction if the operator exports them from the producing machine (`validation/wb-demo/vo/`).
3. `uploads/vid/final.mp4` corrupt artifact cleanup (owner decision).
4. The P2 receipt's named next gaps — audience ENSEMBLE, the director's by-feeling mark choice,
   the counter's data wiring — are exactly Phase 1 §5.1–5.3's scope; proceed there next.
