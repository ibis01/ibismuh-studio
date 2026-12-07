# Whiteboard Productization — the current-head baseline receipt (A1 + A3)

Milestone: **Whiteboard Productization and Visual Proof** — Workstream A
(stabilise the baseline) evidence, recorded before any productization
surface changed.

- **Commit under test:** `e9b7f47` — "Programme V — the Unified AI Voice
  Director & Multi-Provider TTS lands (#86)" (the stated milestone baseline).
  The Workstream B implementation (scene-recipe route + picker) began only
  after this receipt's numbers were recorded.
- **Recorded:** 2026-12-07 (Africa/Lagos), fresh clone in a clean sandbox.
- **Environment:** see `docs/runbooks/whiteboard-productization.md` —
  Node v24.23.0, npm 11.21.3, FFmpeg 7.1.5, Playwright headless-shell
  v1255, local SQLite `DATABASE_URL=file:../db/custom.db`.

## A1 — the "missing assets" review finding is STALE on current head

The review claimed three imports do not resolve on a fresh checkout:

- `src/components/ibismuh/motion-controls.tsx` → `@/assets/scene-a.jpg`
- `src/components/ibismuh/transition-controls.tsx` → `@/assets/scene-a.jpg`
- `src/components/ibismuh/transition-controls.tsx` → `@/assets/scene-b.jpg`

**Verdict: the claim does not reproduce at `e9b7f47`.** Both files are
tracked in git (`git ls-files src/assets/` → `src/assets/scene-a.jpg`,
`src/assets/scene-b.jpg`), present in the clean clone, and the imports
resolve. No TypeScript declaration shim exists or is needed — the finding
was checked against a stale tree. The clean-checkout gate sequence passes:

```
npm ci          → clean (2 install-script allowlist warnings, benign)
prisma generate → ok
npm run typecheck → ok (0 errors)
npm run lint      → ok (0 errors)
```

## A3 — the focused battery counts (current head, all green)

| Battery | Result |
| --- | --- |
| whiteboard-semantic-groups | 17 passed, 0 failed |
| whiteboard-behaviours | 15 passed, 0 failed |
| whiteboard-timeline-edit | 15 passed, 0 failed |
| whiteboard-path-authoring | 17 passed, 0 failed |
| whiteboard-scene-recipes | 20 passed, 0 failed |
| scene-recipe-route (Workstream B4, added with this milestone) | 36 passed, 0 failed |
| whiteboard-recipes | 10 passed, 0 failed |
| whiteboard-placement | 27 passed, 0 failed |
| whiteboard-compounds | 55 passed, 0 failed |
| whiteboard-narrative | 41 passed, 0 failed |
| draw-timeline | 31 passed, 0 failed |
| drawable-ir | 21 passed, 0 failed |
| plan-contracts | 19 passed, 0 failed |
| catalog | 31 passed, 0 failed |
| anchors-parity | PASS |
| whiteboard-trace | PASS |
| preview-clock / whiteboard-proc / captions-state / whiteboard-profiles | PASS |

## The standing render proof

**E2 sample** (`npm run whiteboard:e2-sample`, the 60s engineering sample):

- 1920×1080 @ 30fps — 1799 frames, 59.97s, 1955.0 KB
- sha256 `7a4b960e3228584e3bad2cf1b47114e1ee88927a6763051dfafd01a2eb243294`

**W1 perceptual baseline** (`scripts/w1-whiteboard-benchmark.mts
--no-repeat --no-blind`, the five fixed scene types × three aspects through
the real engine — validate → Chromium → ffmpeg):

| Aspect | Wall | Decoded frames | QC |
| --- | --- | --- | --- |
| 16:9 (1920×1080) | 91.6s | 912 / 912 | pass |
| 9:16 (1080×1920) | 90.1s | 912 / 912 | pass |
| 1:1 (1080×1080) | 56.6s | 912 / 912 | pass |

`GATE GREEN`. Full receipt: `validation/w1/w1-whiteboard-baseline-2026-12-07.json`
(gitignored by the W-convention; the committed frozen baselines under
`docs/baselines/` remain the deliberate ones).

## Known limitations of this receipt (honest scope)

1. **Determinism repeat not run** — the W1 harness's double-render frame-hash
   pin (`--no-repeat` was passed to bound this pass) is exercised in the
   benchmark milestone (Workstream G measures frame-hash stability).
2. **Blind kit not generated here** — same flag; Workstream H owns it.
3. **Preview/export parity** — the parity contract in this repo is
   structural: the studio and render ride ONE frame-plan applier (pinned by
   `anchors-parity` and `whiteboard-trace`), and the W1 lane renders the
   same engine at final quality. Frame-level preview-vs-export pixel
   receipts at frozen checkpoints are Workstream G's deliverable, not this
   baseline's.
4. The route battery needs the local SQLite DB + auth secret (the runbook
   covers both); it is part of `npm run check` and CI.

## Where the work goes next

Workstream B (scene recipes → the Studio) lands first — see the
milestone plan §3. The route + catalogue read surface + the Studio picker
+ this battery's 36 pins are the first productization commit.
