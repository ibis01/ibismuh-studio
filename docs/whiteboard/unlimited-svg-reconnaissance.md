# Unlimited-SVG reconstruction lane — Phase 0 reconnaissance (2026-12-08)

**Status:** feasibility-first reconnaissance. No production code was written in
this phase. This document records what was VERIFIED against the repository and
the published Unlimited-SVG sources, what was NOT verifiable in this
environment, and the recommended Phase 1 experiment. Every repository claim
below carries a file reference that was opened and read this session; every
model claim carries the source it came from. Claims that could not be verified
are marked **NOT VERIFIED** — the plan's honesty law (§15: "Distinguish
verified results from assumptions") applied literally.

---

## 1. Repository HEAD and working-tree state

| Item | Value (verified) |
| --- | --- |
| Remote | `https://github.com/ibis01/ibismuh-studio` (public; anonymous clone succeeded) |
| Branch at recon start | `main` |
| HEAD | `7ff522f78008ff03bf36e178b21bac1f659664f1` |
| Working tree | clean (`git status --porcelain` = 0 entries) |
| License (repository) | Proprietary — "Copyright (c) 2026 Ismail Ibrahim. All rights reserved." (`LICENSE`) |
| Test convention | `node --import tsx scripts/test-*.mts` batteries; 95 test scripts; wired into `npm run check`; Playwright for e2e |
| Existing "reconstruction" references | None related. All `reconstruction` hits (`qc.ts`, `video-jobs.ts`, `render.ts`) refer to *timeline* reconstruction. There is no existing Unlimited-SVG lane, no `src/lib/ibismuh/whiteboard/reconstruction/` directory, and no prior art for this feature. |

The HEAD commit is the whiteboard "real hand gate" landing (deterministic
hand-visibility gate + G2 hand art revision), which is directly relevant: the
real-hand system this plan must preserve is freshly gated by
`scripts/wb-real-hand-gate.mts` (18 cases, fail-closed) per its commit message
and `docs/audits/whiteboard-real-hand-gate.md`.

## 2. Existing whiteboard architecture (verified by direct reads)

The architecture matches the master prompt's description exactly. One planner,
one applier, two callers, one renderer:

```
timing.ts (pure planner)  →  wb-page.ts composeScene / framePayload / APPLY_FRAME_FN
                          →  render.ts renderWhiteboard → Chromium (network-aborted) / FFmpeg
                          →  wb-canvas.tsx (editor preview — same applier)
```

Verified components and their actual responsibilities:

- **`src/lib/ibismuh/whiteboard/timing.ts`** (1,498 lines) — the pure frame
  planner. Constants (`WORDS_PER_SEC` 2.6, `PATH_GAP_MS` 130, `MIN_PATH_MS`
  260, `MAX_PATH_MS` 2600), `penProgress` (eased pen position, the lockstep law
  the hand rides), `scheduleScene` (the fill law), `FrameHandState` /
  `handAt` (hand pose, tremble, travel, tail park), narration anchor
  envelope, and — D6 of the genuine-stroke directive — the **genuineness
  receipt** `drawingGenuineness(events, opts)` (timing.ts:1464) which
  classifies a scene into `progressiveStrokes`, `handwrittenStrokes`,
  `maskWipeTexts`, `fadedReveals`, `tracedRemainderFades`, and a
  `progressiveShare` that reports 0 when nothing was genuinely drawn.
  **This is the accounting any reconstruction lane inherits for free; it
  cannot be inflated, because it reads the schedule, not asset claims.**
- **`src/lib/ibismuh/whiteboard/wb-page.ts`** (413 lines) — `composeScene`,
  `framePayload`, and the string-encoded `APPLY_FRAME_FN` shared by preview
  and export ("one compose, one applier, two callers").
- **`src/lib/ibismuh/whiteboard/render.ts`** (1,081 lines) — the production
  Chromium/FFmpeg renderer. Security posture documented at render.ts:11 and
  enforced twice: `context.route("**/*", (route) => route.abort())` at
  render.ts:478-479 (the rasterize probe) and render.ts:851-852 (the render
  page). `probeAssetRasterization` provides the rasterize-with-budget probe.
- **`src/lib/ibismuh/whiteboard/assets.ts`** (877 lines) — `WhiteboardAsset`
  contract (§4 below), the deterministic hand assets (`HAND_TIP {x:70,y:150}`,
  poses write/draw/point/circle/rest/erase, styles marker/pencil/chalk),
  `extractAsset`, `WB_PATH_COMMAND_BUDGET = 512`, `applyReversePaths`,
  `loadLibrary` (validate → reverse → roughen pass-through).
- **`src/lib/ibismuh/whiteboard/svg.ts`** (977 lines) — `sanitizeSvg` (§3),
  the full path grammar (`parsePathData`, M L H V C S Q T A Z absolute +
  relative), `flattenPath` (polylines + cumulative arc length),
  `sampleAtLength`, `reversePathD` (exact command-level reversal),
  `normalizeCommands`, RDP simplification (`rdp`), `flattenSubpathPoints`.
  Pure module; the determinism law lives here.
- **`src/lib/ibismuh/whiteboard/asset-validate.ts`** (449 lines) — the six
  W3 checks aggregated by `validateAsset`: `checkTeleport` (single-subpath
  law — a mid-path `M` teleports the hand), `checkSelfIntersection`,
  `checkCaps` (`WB_STROKE_WIDTH_MAX = 64`), `checkClosedDirection`,
  `checkFillAfterOutline` (a pure fill must appear after a containing stroke
  outline), `checkOrientation` (arrow head placement, label anchors inside
  the viewBox).
- **Geometry/semantics modules already present** (these are the Phase 4
  building blocks — do not duplicate them):
  `semantic-groups.ts` (431), `groups.ts` (452), `compounds.ts` (384),
  `drawable-ir.ts` (344), `glyphs.ts` (1,463 — Caveat handwriting outlines,
  full ASCII), `text-draw.ts` (372), `roughen.ts` (309), `fills.ts`,
  `sketch.ts`, `parity.ts` (192).
- **Editor surfaces:** `wb-canvas.tsx` (713), `draw-map-editor.tsx`,
  `behaviour-inspector.tsx`, `scene-recipe-panel.tsx` — the author-review
  pattern a Phase 5 surface would extend.
- **Docs required by the plan, read this session:**
  `docs/audits/whiteboard-productization-report.md` (the milestone receipt:
  recipes→product chain, three-aspect WB-G matrix 15/15, blind-review kit
  pending humans, two defects resolved, two open) and
  `docs/whiteboard/gap-analysis-2026-11-30.md` (the genuine-stroke directive
  D1–D7, all verified landed: hand lean, `reversePaths`, underline,
  `durWeight`, glyph-mode planner, `drawingGenuineness`, D7 clamp).
- **Frozen baselines:** W1 (three-aspect baseline, frozen authoring per the
  S146 finding-3 law) and WB-G (five-project matrix) — a reconstruction
  benchmark must stay separate from both, per constraint 10.

## 3. Existing security/admission pipeline (the wall every candidate passes)

The upload gates (S69) live in **`src/lib/ibismuh/whiteboard/upload.ts`** and
run in a fixed order, each wall exported and pinned by unit batteries:

1. **Transport** — `WB_UPLOAD_MAX_BYTES = 256 KB` for SVG; `WB_RASTER_MAX_BYTES = 8 MB` + `WB_RASTER_DIMENSION_MAX = 4096` for raster.
2. **Sniff** — `sniffSvgUpload`: UTF-8 fatal decode, exactly one root
   `<svg>`, required viewBox within `[WB_UPLOAD_VIEWBOX_MIN=16, MAX=4096]`.
3. **Sanitize** — `sanitizeSvg` (svg.ts:71): strips XML
   prolog/DOCTYPE/ENTITY, the blocked-element subtrees (`script`,
   `foreignObject`, `iframe`, `embed`, `object`, **`image`**, **`use`**,
   `animate`, `animateTransform`, `animateMotion`, `set` — svg.ts:33-45),
   `on*=` event handlers, `javascript:`/`data:`/`vbscript:` URLs, `src`
   attributes, external `url(...)`, and style-expression attributes.
4. **Budget** — `WB_PATH_COMMAND_BUDGET = 512` per path,
   `WB_UPLOAD_TOTAL_COMMAND_BUDGET = 2,048` per asset,
   `extractAsset(...).rejected` empty.
5. **Geometry validation** — `validateAsset` (the six W3 checks above).
6. **Quota/count walls** — `WB_UPLOADS_PER_VIDEO = 48`,
   `WB_UPLOADS_PER_ORG = 240`; byte quota rides `storage.ts assertQuota`.

Two properties matter for the reconstruction lane:

- **The sanitizer NEUTRALIZES rather than rejects.** upload.ts stores the
  *sanitized inner fragment*, never the raw document. This is the repo's
  documented design ("the pipeline neutralizes rather than punishes"). A
  reconstruction lane that must *account* for unsupported features
  (master prompt §7.1: "Do not silently permit an unsupported feature")
  therefore needs an explicit unsupported-feature census **before**
  sanitization — sanitization alone would silently delete, e.g., a
  `<filter>` (not in the blocked list) would pass through unchanged, and
  `<image>` would be stripped with no record. The Phase 1 battery covers
  exactly this distinction.
- **There is already a raster→stroke lane with an honest fallback:**
  `trace.ts` decodes PNG/JPEG (sharp), Otsu-thresholds, traces strokes, and
  classifies quality (`blank | dense | noisy | photo` → rejected classes)
  with `WB_TRACED_TOTAL_BUDGET` and the *traced-remainder fade* — over-budget
  remainder is revealed as a labeled fade, never reported as genuine drawing.
  The AI illustration bridge (P0-7) at
  **`src/app/api/videos/[id]/whiteboard/asset/generate/route.ts`** already
  runs: prompt → policy guard (`policy.ts` + `restricted-subjects`) →
  `imageGenerate` provider dispatch → PNG normalize →
  `validateUploadedRaster` (the SAME upload gates) → storage + manifest row
  with `uploadedBy: "ai"` and prompt/policyId provenance
  (`TracedUploadMeta`, upload.ts:71-81). **This route is the existing seam a
  reconstruction lane extends** — but note it terminates in raster→trace,
  whereas Unlimited-SVG terminates in structured SVG, which would take the
  SVG gate path (sniff → sanitize → budgets → validateAsset) instead of the
  tracer.

## 4. Existing asset contract (verified fields)

`WhiteboardAsset` (assets.ts:31): `id`, viewBox `{w,h}`, `tags`, `svg`
(inner fragment), `role` (`"outline" | "fill" | "label" | "arrow" |
"emphasis"` — assets.ts:29), `penGroups?: Record<string, string[]>`,
`drawOrder?: string[]`, `durWeight?: number`, `framing?`, `alts`, `a11y`,
`textMode?: "glyph" | "marker"`, `roughness?`/`bowing?` (S164),
`reversePaths?: string[]` (D2), `underline?: boolean` (D3).

This is the authoritative execution contract. The master prompt's proposed
`ReconstructedAssetProvenance` / `ReconstructedElementManifest` would be
**additive preparation metadata that compiles into these fields** — no new
animation grammar is needed, and the manifest must never leak into
`timing.ts`'s scheduling vocabulary (the schedule reads only these fields
and the extracted geometry).

## 5. Existing worker and queue boundaries (verified)

- **`src/lib/ibismuh/queue.ts`** — DB-backed lease queue:
  `QUEUE_TICK_MS = 1_000`, `CLAIM_BATCH = 4`,
  `MAX_ACTIVE_PER_PROCESS = 8` (`IBISMUH_STUDIO_MAX_ACTIVE_JOBS`),
  `MAX_HEAVY_PER_ORG = 2` (`IBISMUH_STUDIO_MAX_RENDER_CONCURRENCY`),
  `LEASE_TTL_MS = 90_000` with renewal at TTL/3, `LeaseLostError`
  fencing via `AsyncLocalStorage`, backoff 30 s → 10 min cap,
  `MAX_ATTEMPTS_BY_KIND` per kind (default 2).
- **`src/lib/ibismuh/jobs.ts:38`** — the closed `JobKind` union
  (`voiceover | thumbnail | variants | portrait | poses | storyboard |
  render | scene | slide | verify | comments | upload | short | convert |
  stock | research | script | director | continuity | consistency |
  identity | critic …`). A reconstruction job kind would be **one additive
  union member + one handler** in the existing queue — not a second queue
  subsystem.
- **`src/lib/ibismuh/queue-handlers.ts`** — the handler registry; workers
  run via `scripts/worker.mts` (`npm run worker`), web/worker roles via
  `initQueue(role)`.
- **Provider architecture** — `src/lib/ibismuh/providers/registry.ts`:
  capability-based (`chat | tts | asr | image | video`), provider kinds
  (`zai | openai | anthropic | gemini | native`), tiers
  (`free | local | budget | premium`), plus `status.ts`,
  `settings.ts`, `provider-score.ts`. There is **no SVG-reconstruction
  capability today**; adding one would follow this registry's pattern.
- **Model licensing gate** — `src/lib/ibismuh/providers/model-license-policy.ts`:
  fail-closed ("UNKNOWN = NOT SAFE"; an unreviewed engine can never reach a
  paying render). Any billing use of Unlimited-SVG requires a cited,
  reviewed row here — see §7.
- **Tenant isolation** — `requireUser` (`src/lib/ibismuh/tenant.ts`),
  tenant-scoped Prisma DB, per-video asset keys (`asset-store.ts
  whiteboardAssetKey(videoId, assetId)`), route guards; pinned by
  `test:tenant-isolation`, `test:route-guards`, `test:draw-map-route` (26
  route pins), `test:scene-recipe-route` (36 pins). The existing
  generate-route pattern (auth → video ownership → walls → storage) is the
  template.

## 6. Unlimited-SVG inference requirements (published sources, read this session)

Sources actually fetched 2026-12-08:
`https://github.com/baidu/Unlimited-SVG` (README),
`https://huggingface.co/baidu/Unlimited-SVG` (model card),
`https://unlimited-svg.github.io/` (project site).

| Property | Published value | Verification status |
| --- | --- | --- |
| License | MIT (code and model) | verified, both sources |
| Architecture | MoE built on DeepSeek-OCR; **3B total / ~0.5B activated params**; DeepEncoder compresses 2048×2048 into 1,024 vision tokens | verified (model card) |
| Preprocessing | long edge resized to 2048, aspect preserved, centered on a **gray 2048×2048 canvas** (no tiling); **transparent pixels composited onto white** (prevents black artifacts) | verified (both sources) |
| Sampling | default **greedy** (`do_sample=False, temperature=0`); temperature 0–0.3 for CAD/diagrams, 0.5–0.8 for natural scenes; no repetition penalty; **max 30,000 tokens** | verified |
| Output | raw text stream; SVG extracted by regex `r"<svg\b.*?</svg>"`; structured, editable SVG | verified |
| Serving | x86-64 Linux, `uv` env, compatible NVIDIA driver, **BF16-capable GPU**; Transformers path (`infer_hf.py`) or vLLM server (`gpu-memory-utilization 0.8`) + `infer_vllm.py` client | verified |
| Peak VRAM | **NOT VERIFIED** — neither source publishes a measured number. The vLLM `0.8` utilization flag is a config value, not a measurement. The prompt's own warning stands: the 0.5B *activated* count is not the deployment budget (3B total weights ≈ ≥6 GB BF16 for weights alone, plus activations at 30k-token decode). | open |
| Cold-start / latency / batch & concurrency behaviour | **NOT VERIFIED** — no published measurements. Must be measured in Phase 1 wherever a GPU is available. | open |
| Determinism | greedy default documented as deterministic; **bit-repeatability across driver/library versions NOT VERIFIED** | partially open |
| Known limitations | complex images can exceed 10k tokens (long-context regime by design); long-horizon decoding cost; photograph-heavy inputs produce denser SVG | verified as stated claims; quality claims themselves NOT independently verified |

**This sandbox cannot run the model:** no GPU (`nvidia-smi` absent), Node
24.23 / Python 3.12.16 only, ~8 GB free disk. Real inference is therefore
**impossible in this environment** — see the feasibility report's honest
NOT-TESTED verdicts and the fixture-only validation performed instead.

## 7. Dependency and licensing findings

- **Repository license is proprietary** (all rights reserved). The
  **Unlimited-SVG license is MIT**, which permits commercial use and
  redistribution with the license notice. Mechanically, integration is
  license-compatible.
- **However, the repo's own law is stricter than the license:**
  `model-license-policy.ts` refuses to *bill* any model without a reviewed
  license row ("UNKNOWN = NOT SAFE … promoting an engine to
  'commercial-ok' is a deliberate, reviewed act — a new cited row").
  Adding Unlimited-SVG to the registry for pay-render use therefore
  requires adding a cited `commercial-ok` row (evidence: the MIT license at
  the GitHub repo and HF model card) — a deliberate act, not a default.
- **Runtime dependencies:** the repo already ships `sharp` (raster decode —
  the preprocessing stage needs nothing new), Prisma, Next.js, Playwright.
  The *worker* (Phase 7, only after gates pass) would add
  `transformers`/vLLM dependencies in a **separate worker environment**, never
  in the Next.js server tree (constraint 7). The Phase 1 fixture battery
  added in this phase requires **zero new dependencies** (node:test + sharp).
- **Model weights**: `baidu/Unlimited-SVG` on Hugging Face / ModelScope;
  no gate noted on the card (public download). Weight caching, revision
  pinning, and VRAM measurement remain Phase 7 operational work.

## 8. Integration opportunities (the actual seams)

1. **The P0-7 AI-illustration bridge is the template seam.** A
   reconstruction route can mirror it exactly: auth (`requireUser`) → video
   ownership → policy guard → **reconstruction provider dispatch** (new
   capability; optional async worker) → **raw SVG + generation receipt**
   stored separately → the SAME SVG admission wall (sniff → sanitize →
   budgets → `validateAsset`) → manifest row with provenance
   (`uploadedBy: "reconstruction"`, model/revision/settings). An
   AI-generated candidate is an uploaded candidate with different
   provenance — "there is no second validation vocabulary" (the bridge's
   own words), and no second admission path (constraint 14/15).
2. **`trace.ts` is the honesty precedent.** The tracer already demonstrates
   the correct pattern for over-cap sources: bounded budget + labeled
   remainder + rejected quality classes. The reconstruction lane's
   unsupported-feature census and per-class budgets should ride the same
   fail-closed vocabulary.
3. **Genuineness accounting is already installed** (`drawingGenuineness`,
   timing.ts:1464). A reconstructed asset that enters a scene is measured
   by the same receipt — a candidate whose paths are all compound/fill
   *cannot* inflate `progressiveShare`, because the schedule emits
   `reveal_color` for fills and only `draw_path` for genuine strokes. No
   new accounting needed for Phase 1.
4. **The compound-path wall already exists** (`checkTeleport`). This is the
   single most important verified fact for this plan: generated SVGs
   typically emit multi-subpath compound paths; the existing validator
   *fails* every such path. A reconstruction normalizer must split
   compound paths into single-subpath paths (or route them to
   author-review) **before** `validateAsset` — the master prompt's
   `compound-review` status made concrete by an existing check.
5. **Queue fit:** one additive `JobKind` member + handler rides the
   existing lease queue (§5) with its fencing, backoff, and per-org heavy
   caps already proven (`test:queue`, `test:queue-drill`,
   `test:queue-reliability`, `test:lease-fence`).
6. **Author-review surfaces exist** (draw-map editor, behaviour inspector,
   scene-recipe panel): Phase 5 extends an existing editing pattern rather
   than inventing a review UI.

## 9. Architectural conflicts and hard walls (verified numbers)

| Conflict | Evidence | Consequence for the lane |
| --- | --- | --- |
| **Compound paths fail admission** | `checkTeleport` (asset-validate.ts:159) fails any path with >1 subpath | normalizer must split compounds pre-validation, or mark `compound-review`; naive import fails closed (good) |
| **256 KB SVG transport wall** | `WB_UPLOAD_MAX_BYTES` (upload.ts:27) vs. model outputs up to 30,000 tokens (≫256 KB possible) | dense candidates exceed the wall byte-for-byte; per-class budgets and/or candidate splitting must be explicit — never silent truncation (§7.3) |
| **512/path & 2,048/asset command budgets** | `WB_PATH_COMMAND_BUDGET` (assets.ts:642), `WB_UPLOAD_TOTAL_COMMAND_BUDGET` (upload.ts:40) | the model's "complex images >10k tokens" strength collides with the asset budgets by design; the honest outcome is per-class budget classification, not budget loosening (constraint: do not weaken security to make fixtures pass) |
| **viewBox walls [16, 4096]** | upload.ts:45-46 | model output in raw pixel space (e.g., 2048) fits; degenerate/extreme outputs must be rejected at the sniff |
| **Stroke-width wall 64 / pen aesthetics 3–7** | asset-validate.ts:31 + comment | generated stroke widths must be normalized into range or the candidate marks fallback-only |
| **Sanitizer strips silently** | svg.ts:71; blocked list svg.ts:33 | unsupported-feature *census must run before* sanitization (filters/clipPaths/patterns/gradients are NOT stripped and NOT blocked — they pass to Chromium; the census decides admit-vs-reject per the repo's security policy) |
| **Animation elements are stripped, not rejected** | `animate*`/`set` in BLOCKED_ELEMENTS | model SVGs containing SMIL are neutralized; the census must still count them (unsupported) |
| **No second renderer / no second grammar** | the whole chain above | the manifest is preparation metadata compiled into `WhiteboardAsset` fields; `timing.ts` vocabulary is untouched |
| **Model availability must not gate rendering** | queue/worker boundaries §5; constraint 9 | worker optional; approved assets are ordinary library assets; provider outage = new jobs fail clearly, nothing else breaks |

## 10. Unresolved questions and blockers

1. **GPU access (BLOCKER for Phase 1 real inference).** No GPU in this
   environment; no published VRAM/latency numbers to plan capacity from.
   Phase 1 real-inference rows cannot be filled here — they are NOT TESTED,
   and the fixture battery is explicitly labeled fixture-only.
2. **Model revision pinning.** Neither source publishes tag/revision
   conventions; Phase 1 must pin an explicit commit hash / revision and
   record it in every receipt (the plan's receipt schema requires it).
3. **Determinism across environments.** Greedy decoding is documented, but
   bit-repeatability across driver/library versions is NOT VERIFIED; the
   cache-key design must include model revision + preprocessing version.
4. **Text output quality.** The model card says nothing about how `<text>`
   vs. outlined glyphs are emitted; the repo's text policy (`textMode`,
   `glyphs.ts` Caveat outlines, `checkReadability`) needs real samples to
   decide `handwritten-text` vs `fallback-only` classification.
5. **Where compound-path splitting belongs** (normalizer pre-validation vs.
   author tooling) is a Phase 2 design decision that needs real output
   samples — do not build it speculatively.
6. **Billing**: MIT resolves the legal question; the `model-license-policy`
   row is a deliberate reviewed act that has not happened.
7. **Human review lane.** The productization report's own release gate
   (≥3 blind human reviewers) is still pending for the existing engine; a
   reconstruction lane inherits that standing gate — machine receipts never
   substitute (constraint 12, gate 16).

## 11. Recommended Phase 1 feasibility experiment

**Performed this session (fixture-only, honestly labeled):** a fixed
8-reference dataset (educational diagram, engineering/infrastructure
illustration, labelled process, character/prop, dense infographic, portrait,
square, landscape — deterministic SVG sources rasterized to PNG at test time,
sha256-recorded) plus a model-shaped-candidate battery that pushes fixtures
through the REAL gates (`sniffSvgUpload` → `sanitizeSvg` → budgets →
`validateAsset`), proving fail-closed behaviour against the exact
pathologies the plan predicts: hostile markup (script/event handlers/
foreignObject/external URLs), compound-path teleport, per-path and per-asset
command overflow, transport-wall overflow, degenerate viewBox, and the
happy-path admission of a well-formed stroke-authored candidate.
Results and verdicts: **`docs/whiteboard/unlimited-svg-feasibility-report.md`**.
Battery: `scripts/test-whiteboard-reconstruction-fixtures.mts`
(`npm run test:whiteboard-reconstruction-fixtures`).

**Recommended as the FIRST real-inference experiment (wherever a BF16 GPU
exists)** — deliberately minimal, before any production integration:

1. Pin the model revision; record `infer_hf.py` settings verbatim.
2. Run the 8-reference dataset, greedy (temperature 0), 2048 preprocessing,
   alpha→white — one row per reference in the plan's §5.2 receipt schema
   (hashes, sizes, latency, VRAM, parse result, element/path/group/text
   counts, unsupported-feature census, sanitizer/validator verdicts).
3. Score each candidate against the five animation-suitability questions
   (§5.3) with the corpus from §8: would it pass `validateAsset` as-is? How
   much survives compound-splitting? What is the honest
   `progressiveShare` ceiling per class?
4. Emit per-class GO / LIMITED-GO / NO-GO / NOT TESTED verdicts. A parse
   success is not a GO (the plan's own law).

Only a per-class GO/LIMITED-GO authorizes Phase 2 (the
provider-neutral `reconstruction/` boundary). Until then, no production
module is built — this document and the fixture battery are the complete
Phase 0/1 output.

## 12. Re-verification at the current main (second session, 2026-12-08)

The first session recorded its baseline at main @ `7ff522f`. Before any
further work, this session re-confirmed the repository state and re-ran the
full verification battery against the CURRENT main:

| Item | Value (re-verified) |
| --- | --- |
| main HEAD at re-verification | `208dc163356b42484af903142ad3df23f64a183d` ("wb: the whiteboard golden re-records to the G2 hand …") |
| main movement since `7ff522f` | 3 commits, all whiteboard-scoped (milestone report, the playbooks hand-scale-drift fix for `7ff522f`, golden re-records to the G2 hand) — none touch the admission wall, the asset contract, or the queue boundaries described in §2–§5 |
| Branch state | `unlimited-svg-phase0-feasibility` rebased onto `208dc16`; rebase clean (main's `package.json` check chain is unchanged in the touched region) |
| `test:whiteboard-reconstruction-fixtures` | **14/14 pass** — 8/8 references hash-recorded, 9 candidates through the real wall (3 admitted, 6 refused), the non-finite gap still recorded; receipt carries `modelInferenceRun: false` |
| `npx tsc --noEmit` | exit 0 |
| `eslint scripts/test-whiteboard-reconstruction-fixtures.mts` | exit 0 |
| `test:whiteboard-trace` | 25/25 pass — the frozen W1 set untouched (constraint 10) |
| `test:upload-limits` | PASS |
| GPU | still absent (`nvidia-smi` not available) — §10 blocker 1 unchanged |

Every §2–§10 claim was re-anchored against the rebased tree; the cited
constants, walls, and line anchors still verify (`drawingGenuineness`
timing.ts:1464, `checkTeleport` asset-validate.ts:159, `WB_STROKE_WIDTH_MAX`
asset-validate.ts:31, `HAND_TIP {x:70,y:150}` assets.ts:471, `BLOCKED_ELEMENTS`
svg.ts:33, `WB_UPLOAD_MAX_BYTES` upload.ts:27, `WB_UPLOAD_TOTAL_COMMAND_BUDGET`
upload.ts:40, viewBox walls upload.ts:45-46, `JobKind` jobs.ts:38 — and the
only `reconstruction` mentions in `src/` remain the timeline-reconstruction
hits in qc.ts / video-jobs.ts / render.ts; no reconstruction lane exists).

**Gate state after re-verification: unchanged.** Phase 1 real inference is
still NOT TESTED (no GPU in this environment); the per-class verdict table in
the feasibility report still reads NOT TESTED; Phase 2 remains NOT AUTHORIZED
by the plan's own gate law.

---

*Sources: repository files cited by path:line as opened 2026-12-08 at HEAD
`7ff522f` and re-anchored at `208dc16` the same day (§12); Unlimited-SVG
facts from the GitHub README, HF model card, and project site fetched
2026-12-08. No inference was run; no model-output quality claims are made.*
