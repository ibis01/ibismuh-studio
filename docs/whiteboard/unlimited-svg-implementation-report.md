# Unlimited-SVG reconstruction lane — FINAL ENGINEERING REPORT (2026-12-08)

**Deliverable:** the complete reconstruction lane (master prompt Phases 2–6 +
the Phase 7 provider seam), fixture-validated end-to-end through the
EXISTING production admission wall, with the provider behind an OPTIONAL
external-worker HTTP contract.

**The one-sentence architecture (preserved verbatim):**
AI creates visual material. Vector processing prepares it. Native Ibismuh
engines animate it. The existing compositor renders it.

---

## 1. Repository state

| Item | Value |
| --- | --- |
| Starting HEAD (this session) | `main` @ `208dc163356b42484af903142ad3df23f64a183d` (clean) |
| Branch | `unlimited-svg-phase0-feasibility` (rebased onto `208dc16`; the Phase 0/1 record carries forward) |
| Final HEAD | this branch's tip (commits listed in §7) |
| Working tree | clean after each commit |
| Files changed | all listed in §7 — additive except five pinned one-line-scale edits (jobs.ts union, queue-handlers registration, asset-store tag rule, upload.ts optional meta field, package.json script chain) |
| Frozen W1 baseline | untouched — `test:whiteboard-trace` re-run green (25/25, includes the "frozen W1 set is untouched" pin) |

## 2. Implementation (what was built, where, and why it is safe)

### 2.1 The provider-neutral boundary (Phase 2 — `reconstruction/contract.ts`, `preprocess.ts`, `unlimited-svg-provider.ts`)

- **`SvgReconstructionProvider`** (`capabilities()` / `reconstruct()`): the
  master prompt §6.1 seam. Unlimited-SVG is backend #1 and is replaceable
  without touching admission, normalization, classification, approval, or
  rendering.
- **No weights, no inference, no GPU code anywhere in this repository.**
  The adapter is an HTTP client to an EXTERNAL worker
  (`POST {IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT}/v1/reconstruct`).
  Inference is INVOKED only inside the queue handler (worker process): the
  adapter's `reconstruct()` is called by nothing else. The web route
  imports only the config pre-flight (`resolveReconstructionProvider()`),
  which reads environment configuration and never performs inference; render
  workers never touch the module (constraints 7/8).
- **Availability is a config fact**: no endpoint configured ⇒
  `resolveReconstructionProvider()` returns null ⇒ the route answers 503
  with the readable fix; approved assets keep rendering (constraint 9, gate
  3 — pinned by the provider-seam test).
- **Preprocess** mirrors the published upstream policy deterministically:
  alpha composited onto white BEFORE resize, long edge → 2048
  (ImageOps.pad semantics, upscale included), centered on the gray 2048²
  canvas; fixed kernel/compression. Byte-identical double-run is pinned.
- **Cache-key law documented** in the adapter header: worker caches key on
  {sourceHash, modelRevision, inference settings, preprocessing version,
  normalizerVersion} — all five (master prompt §11).

### 2.2 Extraction + the census (Phase 3 — `extract.ts`)

- **The census runs BEFORE sanitization** (the census law): the upload
  pipeline neutralizes silently by design, so the lane counts every
  blocked/unsupported feature on the RAW output first — script,
  foreignObject, image, use, animate*/set, filters, gradients, patterns,
  event handlers, unsafe URL schemes, external references. Nothing survives
  sanitization that the receipt did not name.
- **The SVG span law** mirrors upstream decoding (regex
  `<svg…</svg>`, exactly one root) and names the two honest failure shapes
  (no SVG at all vs a truncated stream at the token ceiling).

### 2.3 The deterministic normalizer (Phase 3 — `normalize.ts`)

Fail-closed, PURE, byte-deterministic for the same input + seed + version.
In one fixed order:

1. wrapper stripping + exotic-markup refusal (CDATA/ENTITY);
2. balance check (fail-closed);
3. **THE FINITENESS GATE** — every numeric token in d/transform/points/numeric
   attrs must be finite. This CLOSES the recorded Phase-1 gap (the path
   parser silently degrading `NaN`): from this lane, non-finite input fails
   the candidate with the element named, and can never reach the parser;
4. viewBox synthesis from width/height when the model omitted it (warned);
5. paint servers: gradient fill → FIRST STOP (warned, deterministic); any
   other url() ref left for the classifier's honest verdict;
6. shapes → paths (rect/circle/ellipse/line/polyline/polygon; rounded rects
   via arcs);
7. **inheritance materialization** — model SVGs hang paint on `<g>`; the
   engine reads per-path attrs, so every path gets its effective
   fill/stroke/stroke-width/linecap/… stamped; engine-owned properties
   (stroke-dasharray) are intentionally DROPPED (the dash-reveal law owns
   them); a stroke without a usable width is defaulted to the corpus marker
   width 4 (warned — the caps law would refuse it otherwise);
8. **transforms: translate-only chains are BAKED exactly** into path
   coordinates (and into text x/y), and the baked transform attributes are
   STRIPPED from the containers — otherwise the engine (and Chromium) would
   shift twice; scale/rotate/skew/matrix subtrees are left untouched for the
   classifier's unsupported verdict — never silently mis-rendered;
9. **compound paths**: stroke-only compounds SPLIT into single-subpath
   paths (the `checkTeleport` law would refuse them whole); fill-carrying
   compounds RETIRE to compound-review and are REMOVED from the candidate
   document — splitting a donut would turn its hole solid, and that is an
   author decision, not a default;
10. **ID namespacing + reference rewriting** under the candidate seed
    (charset law `WB_ID_RE` respected, collision-free across candidates);
11. canonical numeric formatting (2 dp, -0 → 0).

### 2.4 Classification (Phase 4 — `classify.ts`)

- Every generated element receives ONE evidence-based
  `GeneratedElementStatus` (§8.1) computed from the ADMITTED fragment's own
  attributes + geometry — never from a provider claim:
  progressive-stroke (stroke geometry that the existing path animation
  reveals along its own path), fill-reveal (fills, never faked as pen
  strokes), handwritten-text (printable-ASCII text — the glyph policy's
  coverage), compound-review (retired fill compounds), unsupported
  (non-bakeable transforms, clip/mask/filter, non-gradient paint servers,
  unmeasurable geometry), rejected (dropped elements). Low-confidence
  elements carry `reviewRequired`.
- Geometry metrics per element (command count, anchor-point count,
  chord-length, bbox, closed-ness) — preparation evidence, NOT a competing
  grammar; the schedule reads only the compiled WhiteboardAsset fields.
- Roles (§8.3) inferred conservatively (outline/detail/fill/label);
  arrows/emphasis are NOT guessed.
- **Draw-order candidate** (§8.4): strokes (document order) → fills after
  their containing outlines (bbox-containment evidence) → labels near their
  nearest stroke. Confidence "heuristic", `reviewRequired` on the ordering
  ALWAYS — extraction proposes, the author disposes.

### 2.5 Compile + the author-review surface (Phase 5 — `compile.ts`, routes)

- **`compileManifest` / `classificationForAsset`**: the ONE seam that lands
  reconstruction metadata in the EXISTING contract fields only
  (`drawOrder`, `penGroups` by pen identity, `role`, `textMode:"glyph"`,
  tags+`"reconstructed"`). The manifest never becomes a second grammar.
- **The exclusion surgery**: unsupported/rejected elements are REMOVED from
  the compiled fragment — deletion-only post-wall surgery (it can never
  introduce content) — otherwise the engine would schedule them as genuine
  strokes (an honesty hole the wall's own fill law helped expose).
- **The review surface** (`GET/POST /api/videos/[id]/whiteboard/reconstruction/[candidateId]`):
  GET returns the receipt (provenance, census, warnings), the manifest
  (statuses + evidence + draw-order proposal), and the candidate document —
  the four §9.1 representations an author needs. POST records the explicit
  decision: approve re-runs THE WALL on the candidate bytes (defense in
  depth, current-library collision check) and lands the asset through the
  EXISTING upload seam (`saveVideoUpload`, uploadedBy `"reconstruction"`,
  reconstruction provenance on the row); reject records the decision. Raw
  output + candidate + receipt stay stored for audit (§6.2). A candidate
  NEVER becomes an asset because a job completed.
- **Library integration**: approved assets load through
  `loadVideoLibrary` like any upload — the draw-map editor, behaviour
  inspector and every existing authoring surface operate on them natively
  (constraint 15: no second editing vocabulary). The row carries the
  `"reconstructed"` tag (NOT the traced tag — the traced cap is a
  trace-flow law, not a reconstruction one).

### 2.6 The queue job (Phase 7 seam — `reconstruction/job.ts`, `jobs.ts`, `queue-handlers.ts`)

- ONE additive `JobKind` ("reconstruction") + ONE handler on the EXISTING
  lease queue (fencing, backoff, per-org caps ride for free). The route
  pre-flights provider config; the worker re-checks. Provider missing/dead
  ⇒ readable failed job; nothing else changes. A REJECTED CANDIDATE is a
  VALID completion: receipt records the reason, raw output stays stored.
- Candidate storage is tenant-scoped:
  `{videoId}/whiteboard/reconstruction/{candidateId}/{source,raw.svg,candidate.svg,receipt.json,manifest.json}`
  — the four §6.2 representations, separate lives, raw recoverable.

## 3. Model feasibility — NOT VERIFIED (unchanged, and stated loudly)

- **No inference was run. No model-output quality claim is made.** The
  receipt schema carries `implementation` and the battery receipt carries
  `modelInferenceRun: false`; a production receipt can never claim the
  "fixture-provider" kind.
- The Phase 1 per-class verdict table remains **NOT TESTED for all 8
  classes** (no GPU in any available environment; no published
  VRAM/latency numbers either). The completion experiment is ready and
  committed (corpus + receipt schema + decision framework in the Phase 0/1
  documents).
- Published upstream facts (MIT license, DeepSeek-OCR/MoE base, 2048
  preprocessing, greedy decoding, >10k-token outputs) are cited in the
  reconnaissance document; the activated-parameter count is NOT treated as
  a deployment budget.

## 4. Evidence (all reproducible from the committed battery)

Battery: `scripts/test-whiteboard-reconstruction-pipeline.mts`
(`npm run test:whiteboard-reconstruction-pipeline`, wired into `npm run
check` beside the fixtures battery). **10/10 pass**:

| # | Check | Master prompt § |
| --- | --- | --- |
| 1 | preprocess deterministic double-run + alpha→white + 2048 pad (pixel-verified) | §12.2, §7.2 |
| 2 | SVG span law + pre-sanitize census + structure census | §7.1 |
| 3 | THE FINITENESS GATE (d + transform) fails the candidate | §7.1 (the recorded gap, closed) |
| 4 | compound split / shapes / inheritance / translate bake + strip / gradient flatten / ID namespacing / byte-determinism | §7.2 |
| 5 | fill-carrying compound → compound-review, removed from candidate | §8.1 |
| 6 | end-to-end through the REAL wall (`validateUploadedSvg`) → honest statuses → compiled contract fields → complete receipt | §6, §7.4, §8.5 |
| 7 | refusal paths: truncation / budget overflow / hostile markup — receipts with reasons, census names everything, zero residue | §12.1, §12.4 |
| 8 | provider unavailability readable at BOTH seams (null provider; rejected receipt) | §3.9 |
| 9 | engine integration: default schedule deterministic; manifest-authored events → genuineness honest (6 strokes / 3 reveals / 1 wipe → share 0.6; reveal-only → 0); handAt rides penProgress on the active path deterministically; three aspect clocks schedule deterministically | §10.2, §10.4, §10.6 |
| 10 | receipt round-trip lossless + schema law | §12.4 |

Regression batteries re-run this session: fixtures 14/14, trace 25/25
(frozen W1 untouched), upload-limits PASS, profiles 27/27,
provider-registry 16/16, tenant-isolation PASS. `tsc --noEmit` exit 0;
eslint clean on every new/edited file.

## 5. Acceptance gates (the plan's §14, honestly mapped)

| Gate | Status |
| --- | --- |
| 1. Real inference feasibility demonstrated or provider explicitly marked unavailable | **PASS (unavailable branch)** — provider seam + 503 + readable job failure; feasibility NOT TESTED, documented |
| 2. Approved candidates render through the existing production renderer | **PASS (fixture-validated)** — compiled assets are ordinary upload-seam assets; the render path is untouched and already battery-pinned |
| 3. Model unavailability does not break approved-asset rendering | **PASS** — approved assets are library rows; provider outage fails only new jobs (pinned by test) |
| 4. All generated SVG passes existing security admission | **PASS** — the wall runs in the pipeline AND again at approval; hostile fixture: zero residue + full census |
| 5. Complexity budgets fail closed | **PASS** — wall budgets fire on overflow (receipt, never truncation); raw-output wall separately enforced |
| 6. Honest per-element animation-readiness classification | **PASS (fixture-validated)** — statuses evidence-based; exclusion surgery prevents false strokes |
| 7. Genuine progressive-stroke accounting evidence-based | **PASS** — the engine's own `drawingGenuineness` pins the numbers; manifest-authored events give share 0.6; reveal-only gives 0 |
| 8. Authors can inspect and edit grouping and draw order | **PASS (seam-level)** — GET review surface + manifest + the EXISTING draw-map/behaviour editors operate on approved assets natively |
| 9. Raw and normalized candidates separately recoverable | **PASS** — four stored representations per candidate |
| 10. Provenance and validation receipts persisted | **PASS** — receipt.json + manifest.json + row provenance |
| 11. Readable in landscape, portrait, square | **PARTIAL — fixture-level** — schedule deterministic across three clocks; full pixel rendering awaits real GPU-era content (existing parity batteries pin the compositor itself) |
| 12. Preview/export parity | **PASS (inherited)** — the lane adds no render path; parity batteries pin the shared applier |
| 13. Deterministic real-hand visual gate | **PARTIAL — logic-level** — handAt rides the active path deterministically (battery); the pixel gate (`wb-real-hand-gate`) applies to rendered scenes and needs real approved content |
| 14. Existing whiteboard regression tests pass | **PASS** — trace/upload-limits/profiles/provider-registry/tenant-isolation all green |
| 15. Tenant isolation and authorization intact | **PASS** — routes mirror `requireUser` + video ownership + storage quota exactly; tenant-isolation battery green |
| 16. ≥3 independent reviewers assess representative final renders | **OPEN — NOT VERIFIED** — no real-model renders exist to review; the standing human-review gate inherits |

## 6. Limitations (honest, itemized)

1. **Model output quality: UNMEASURED.** Everything above proves the LANE,
   not the MODEL. The Phase 1 GPU experiment remains the only way to score
   visual similarity, grouping quality, text fidelity, and animation
   suitability per asset class.
2. **Fill-compound retirement**: fill-carrying compound paths (donuts,
   multi-region fills) never auto-compile; they need the author. Real model
   outputs may lean heavily on compounds — the Phase 1 experiment measures
   how much survives.
3. **Non-translate transforms** (scale/rotate/skew/matrix) retire to
   unsupported; heavy use would hollow out candidates. A Phase-3+ normalizer
   could bake uniform scales exactly — deliberately deferred until real
   outputs justify it (no speculative work past the gate).
4. **Gradient flattening** maps to the first stop — a visual approximation
   the author reviews, never a silent one.
5. **The draw-order proposal is heuristic** and always flagged
   review-required; the author decides.
6. **Route-level DB batteries** were not added in this phase: the routes
   mirror the pinned generate/asset route patterns and are typechecked, but
   a dedicated route battery (embedded-PG harness) is the natural next
   hardening step.
7. **Phase 7 worker** (warm loading, VRAM monitoring, cache, cost metering)
   is deliberately NOT built — its gate (whiteboard integration passing
   with REAL content) cannot pass without a GPU. The HTTP contract it must
   serve is fully specified in the adapter header.

## 7. Changed files (exact)

**New (lane):**
`src/lib/ibismuh/whiteboard/reconstruction/{contract,preprocess,unlimited-svg-provider,extract,normalize,classify,compile,receipts,pipeline,job}.ts`

**New (routes):**
`src/app/api/videos/[id]/whiteboard/asset/reconstruct/route.ts`,
`src/app/api/videos/[id]/whiteboard/reconstruction/[candidateId]/route.ts`

**New (tests/docs):**
`scripts/test-whiteboard-reconstruction-pipeline.mts`,
`docs/whiteboard/unlimited-svg-implementation-report.md` (this file)

**Edited (additive):**
`src/lib/ibismuh/jobs.ts` (one JobKind member),
`src/lib/ibismuh/queue-handlers.ts` (one import + one registration),
`src/lib/ibismuh/whiteboard/upload.ts` (optional `reconstruction` meta field),
`src/lib/ibismuh/whiteboard/asset-store.ts` (tag rule by `uploadedBy`),
`package.json` (one script + one check-chain entry),
`docs/whiteboard/unlimited-svg-feasibility-report.md` (pointer addendum).

## 8. FINAL STATUS

- **Pipeline (Phases 2–6 + the Phase 7 seam): GO at the fixture-validated
  level** — the lane is real, tested, additive, and honest; it admits
  nothing that did not pass the existing wall, and it changes nothing when
  the provider is absent.
- **Model feasibility (Phase 1): NOT VERIFIED** — no GPU environment ever
  produced a real inference row; the per-class verdicts stay NOT TESTED and
  the completion experiment stays ready and committed.
- **Production enablement: BLOCKED pending the Phase 1 experiment.** The
  lane ships dark (the provider is unconfigured by default); the day a
  BF16 worker exists, Phases 1→6 evidence flows into the existing gate
  structure with zero code changes.

*No fabricated inference results, similarity scores, VRAM/latency numbers,
or human reviews appear anywhere in this report. Unlimited-SVG remains an
optional asset-construction backend — never the production whiteboard
renderer.*
