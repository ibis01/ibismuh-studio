# Whiteboard Intelligence Engineering — MILESTONE 0 AUDIT (baseline)

Date: 2026-12-10 · Scope: `ibis01/ibismuh-studio` · Method: read-only inspection + first-hand battery re-runs. No source code was modified; no branch of the repository was reset or overwritten. This document is the baseline record the implementation milestones (M1–M9) build on and against which they report.

---

## 1. Repository state at audit time

| Item | Value |
| --- | --- |
| Default branch | `main` (the **only** branch; no work-in-progress branches exist) |
| HEAD | `36bb7916a1b8a3fba0423cb569ac9a36090df90c` — "lint: the explainer's unused DEMO_DIR constant removed…" (2026-12-08T18:35:24Z) |
| Working tree (inspection clone) | clean |
| The prior engineering review reference | The master prompt cites `36bb7916…360df90c`; the real commit is `36bb7916…3609**0**df90c`. It is the same commit with a 2-character transcription typo — **main has not advanced past the prior review reference** |
| CI at HEAD | 11 check runs recorded for HEAD via the check-runs API, **all `success`**: Typecheck·Lint·Unit, E2E (Playwright), Route-probe battery (17 probes), Docker production smoke (P0.6), Release-gate governance, PostgreSQL integration, Clean-clone bootstrap (P0.1), Money-path coverage, Production build, and 2 further jobs |
| Uncommitted user work | none found (single branch, clean tree) |

### First-hand verification performed by this audit (not inherited claims)

Environment: fresh clone of HEAD, Node v24.23.0. Prerequisites applied exactly as the repo's own baseline documents record: explicit `DATABASE_URL` for DB-backed batteries (SQLite via `prisma/schema.sqlite.prisma` + `prisma db push`), `npm rebuild better-sqlite3` after a `--ignore-scripts` install, `npx prisma generate` before typecheck.

| Command | Result |
| --- | --- |
| `node --import tsx scripts/test-whiteboard-reconstruction-fixtures.mts` | **14/14 pass** |
| `node --import tsx scripts/test-whiteboard-reconstruction-pipeline.mts` | **10/10 pass** |
| `node --import tsx scripts/test-whiteboard-quality-profile.mts` | **53/53 pass** |
| `npm test` (unit battery) | **1150/1150 pass, exit 0** |
| `npm run typecheck` | **exit 0** |
| `npm run lint` | **clean (exit 0)** |

The environment friction encountered (SQLite URL resolution, native-module rebuild) is precisely the friction the repo's own `docs/baselines/wb-milestone-0-baseline.md` and `prisma.config.ts` comments document — no new environment facts were discovered.

---

## 2. Existing architecture (verified against ADR 0003 and the source)

The four canonical seams are real and unchanged:

1. **`src/lib/ibismuh/whiteboard/timing.ts`** (1,987 lines) — the pure frame-plan authority: `frameAt`, `scheduleScene` (the one scheduler), `handAt` (the one hand-motion law riding pen progress on the active path), `cameraAt`, `drawingGenuineness` (fail-closed genuine-stroke accounting), `sceneHoldMs`/`scenePauseMs` closing stages, and the `wbq-v1` quality-profile laws (stable tangent + pose-family wrist, phased pen-up travel, ink-aware park, payload detours, contact shadow, role pressure, glyph variants, budgeted micro-pauses) that are byte-identical when the profile stamp is absent.
2. **`src/lib/ibismuh/whiteboard/wb-page.ts`** (505 lines) — the one SVG composition and the `APPLY_FRAME_FN` seam; preview and export consume the identical applier string.
3. **`src/lib/ibismuh/whiteboard/render.ts`** (1,170 lines) — the production Chromium/FFmpeg lane (network-disabled Chromium, house audiomix contract, delivery profiles, ffprobe evidence).
4. **`src/components/ibismuh/whiteboard/wb-canvas.tsx`** — the editor preview caller; owns no timing and no second composition.

Derivative authorities (named in ADR 0003, all verified present): `whiteboard-planner.ts` (authoring scaffold, `WB_HAND_SCALE_DEFAULT = 1.8`), `storyboard.ts` (project schema + budgets + refuse-don't-clamp validator), `layout.ts` (composition lenses under the compose-law rect model), `camera-director.ts` (declared-layer camera follow via `groupsForBeat`), `beat-plan.ts`, `assets.ts` (asset + hand family registry, the G2 illustrated hand), plus `quality-profile.ts`, `delivery-profiles.ts`, `captions.ts`, `drawable-ir.ts`, `blind-review.ts` (1–5 score axis).

**The reconstruction lane** is an additive producer bolted in front of the existing asset library, exactly as the master prompt §4 requires:

```
reference image (route transport walls)
  → preprocess.ts (sharp: alpha→white BEFORE resize, long edge 2048, gray 2048² pad)
  → unlimited-svg-provider.ts (HTTP client to an EXTERNAL worker; optional by config)
  → extract.ts (SVG span law + census BEFORE sanitize)
  → normalize.ts (fail-closed, 10-step deterministic normalizer incl. the finiteness gate)
  → validateUploadedSvg (the EXISTING admission wall)
  → classify.ts (evidence-based per-element statuses + draw-order PROPOSAL)
  → compile.ts (manifest → EXISTING WhiteboardAsset contract fields only)
  → job.ts (queue handler on the EXISTING lease queue; web process never touches inference)
  → candidate storage {videoId}/whiteboard/reconstruction/{candidateId}/{source,raw.svg,candidate.svg,receipt.json,manifest.json}
  → approval route (wall re-runs on the candidate bytes) → saveVideoUpload (the EXISTING upload seam)
```

There is no second renderer, no second compositor, no second frame clock, no competing admission wall, no second hand, no duplicate asset library. The provider adapter performs no inference in-repo (no weights, no GPU code); availability is a config fact (`IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT`), and the feature is dark by default.

---

## 3. Already implemented capabilities (status per master-prompt phase)

| Master-prompt phase | Status | Evidence |
| --- | --- | --- |
| §6.1 Preprocessing | **PASS (PNG/JPEG)** | `preprocess.ts` (69 lines): deterministic double-run pinned, alpha→white before resize, 2048 pad, provenance fields on the receipt |
| §6.2 Extraction + normalization | **PASS (fixture-validated)** | `extract.ts` census-before-sanitize; `normalize.ts` (837 lines) with the finiteness gate, shapes→paths, inheritance materialization, translate-only bake+strip, compound split/retire, ID namespacing, canonical formatting |
| §6.2 Security admission | **PASS** | existing `validateUploadedSvg` wall runs in-pipeline AND again at approval; hostile-fixture zero-residue + full census pinned (battery check 7) |
| §6.3 Geometry intelligence | **PARTIAL** | `classify.ts` computes command counts, anchors, chord length, bbox, closed-ness per element; `drawable-ir.ts` (344 lines, pinned by `test:drawable-ir`) adds measured arc length, start/end points, role, semantic group, resolved order, provenance hash, tamper-evident fingerprint |
| §7 Quality assessment | **NOT IMPLEMENTED** | no similarity/SSIM/edge-map/fragmentation metric exists anywhere in `reconstruction/` (verified by search); no `ACCEPTABLE…REJECTED` outcome taxonomy |
| §8 Drawing intelligence / sequencing | **PARTIAL** | `classify.ts` proposes draw order (document order → fills after containing outlines → labels near strokes) with `reviewRequired` ALWAYS; `compile.ts` compiles `drawOrder` + `penGroups` into existing contract fields; no dedicated deterministic sequence planner (no pen-travel minimization, connectivity analysis, or direction selection) |
| §9 Genuine hand-drawn animation | **PASS (existing engine)** | `handAt` rides pen progress; G2 hand art + the 18-case pixel-evidence `wb-real-hand-gate` (`scripts/wb-real-hand-gate.mts`, committed report `docs/audits/whiteboard-real-hand-gate.md`); `drawingGenuineness` accounting pinned so fills can never be counted as strokes |
| §10 Studio UI integration | **NOT IMPLEMENTED** | zero references to "reconstruct" in `src/components/` (verified); no entry point, no job lifecycle UI, no candidate review panel, no approval UX |
| §11 Editable reconstructed artwork | **PARTIAL** | approved assets are ordinary library rows operated on natively by the existing `draw-map-editor.tsx`, `behaviour-inspector.tsx`, `draw-timeline.tsx`; no reconstruction-specific element editing (hide/show, stroke colour/width per element, re-grouping, direction) |
| §12 Scene placement | **PARTIAL (seam exists, not wired)** | the validated WhiteboardProject edit/save path and the 27-pin placement battery exist; no "Place in scene" flow from an approved candidate |
| §13 Fallback system | **PARTIAL** | honest statuses (progressive-stroke / fill-reveal / handwritten-text / compound-review / unsupported / rejected) + the honest traced-fade raster fallback for raster uploads exist; no explicit author-facing fallback decision contract |
| §14 Benchmarking | **PARTIAL** | `wb-g-product-benchmark` (5 projects × 16:9 / 9:16 / 1:1, receipts), `blind-review.ts` 1–5 axis, delivery-profile conformance + release gate all exist; **no reconstruction-specific benchmark, no VideoScribe/Doodly comparative renders** (only the analysis document `docs/whiteboard/reference-analysis-doodly-videoscribe-2026-11-30.md`) |
| §15 Performance/reliability | **PARTIAL / NOT VERIFIED** | lease queue (fencing, backoff, per-org caps), budgets (`WB_BUDGETS`, frame budgets), async worker separation all exist; no reconstruction latency/queue measurements possible without a real worker |
| §16 Security/tenancy | **PASS (verified in routes)** | both routes: `requireUser` + video ownership + format check + storage quota; candidate keys tenant-scoped under the video id; approval is explicit, single-shot (409 on re-approve/reject), wall re-run at approval; provider never configured by default |
| §5 Phase One real-model validation | **BLOCKED / NOT VERIFIED** | no GPU worker has ever been available; the 8-reference corpus ships as committed fixtures (`scripts/test-whiteboard-reconstruction-fixtures.mts` §1), receipt schema carries `modelInferenceRun: false`; the completion experiment is designed in `docs/whiteboard/unlimited-svg-reconnaissance.md` + `unlimited-svg-feasibility-report.md` |

---

## 4. Missing capabilities (the gap list, with the master-prompt sections they answer)

1. **Real inference validation (§5)** — BLOCKED on a BF16-capable worker. The lane ships dark and remains operationally optional; nothing pretends fixture output is model output.
2. **Reconstruction quality assessment (§7)** — absent. A safe SVG today reaches the author with census + warnings only; there is no measurable similarity, fragmentation, duplicate-path, proportion-distortion, continuity, stroke-consistency, drawability, completeness, or composition score, and no `ACCEPTABLE / ACCEPTABLE_WITH_WARNINGS / NEEDS_EDITING / FILL_REVEAL_ONLY / RASTER_FALLBACK_ONLY / REJECTED` outcome.
3. **Studio UI (§10)** — absent. The backend lane is undiscoverable: no "Create drawable asset from image" action, no source selection (scene image, upload, existing reference), no Queued/Running/Completed/Failed/Provider-unavailable/Awaiting-review/Approved/Rejected lifecycle display, no candidate review panel, no explicit approve/reject UX, no asset-refresh surface.
4. **Sequence planner (§8)** — the proposal is document-order + bbox-containment heuristics, always flagged review-required. Missing: object grouping into logical visual parts, stroke-continuity and proximity ordering, pen-travel minimization with deterministic tie-breaking, per-path direction selection, travel/pause/park state separation (travel and park exist in `timing.ts` laws but are not sequence-driven).
5. **Reconstruction element editing (§11)** — post-approval generic editors only; no per-element show/hide, stroke restyling, speed, direction, or group editing on the candidate before approval, and no candidate revision history.
6. **Place-in-scene wiring (§12)** — the seam exists but nothing carries an approved candidate into a selected scene with stable placement identity, safe-area fitting, pen-group preservation and duplicate-placement guards.
7. **Explicit fallback contract (§13)** — statuses exist but the author is never told "why fallback", "what will be drawn vs revealed", and there is no labelled raster-reveal outcome.
8. **Input format coverage (§6.1)** — `sniffRasterImage` admits PNG and JPEG only; **WebP is refused** (master prompt requires it). HEIC already has a fixture in the upload lane; reconstruction shares the raster wall, so WebP is the concrete gap.
9. **Route-level DB batteries (§17)** — the two reconstruction routes mirror pinned route patterns and typecheck, but have no dedicated embedded-DB battery (the repo's own report names this as the next hardening step).
10. **Reconstruction benchmark + perf receipts (§14/§15)** — nothing reconstruction-specific exists; the generic benchmarking instruments are ready to extend.

---

## 5. Relevant source files (current paths)

**Reconstruction lane** (`src/lib/ibismuh/whiteboard/reconstruction/`):

| File | Lines | Role |
| --- | --- | --- |
| `contract.ts` | 224 | provider-neutral `SvgReconstructionProvider` seam, options, storage path law, preprocess constants |
| `preprocess.ts` | 69 | deterministic sharp preprocessing (alpha→white, 2048 pad) |
| `extract.ts` | 127 | SVG span law + pre-sanitize census |
| `normalize.ts` | 837 | the 10-step fail-closed deterministic normalizer (incl. finiteness gate) |
| `classify.ts` | 365 | per-element evidence-based statuses, roles, draw-order proposal |
| `compile.ts` | 139 | manifest → existing `WhiteboardAsset` contract fields; exclusion surgery |
| `pipeline.ts` | 216 | orchestration: preprocess → provider → census → normalize → wall → classify → compile |
| `job.ts` | 134 | queue handler (worker-only), progress, persistence, approve/reject receipt helpers |
| `receipts.ts` | 196 | receipt schema, parse/serialize (lossless round-trip pinned) |
| `unlimited-svg-provider.ts` | 182 | HTTP adapter to the external worker; `resolveReconstructionProvider()` |

**Routes:** `src/app/api/videos/[id]/whiteboard/asset/reconstruct/route.ts` (115), `src/app/api/videos/[id]/whiteboard/reconstruction/[candidateId]/route.ts` (189).

**Engine seams:** `timing.ts` (1,987), `wb-page.ts` (505), `render.ts` (1,170), `storyboard.ts` (1,261), `whiteboard-planner.ts` (1,596), `assets.ts` (916), `quality-profile.ts` (289), `drawable-ir.ts` (344), `beat-plan.ts`, `camera-director.ts`, `layout.ts`, `delivery-profiles.ts`, `blind-review.ts`.

**Studio UI:** `whiteboard-studio.tsx` (2,661) + `wb-canvas.tsx`, `draw-map-editor.tsx`, `behaviour-inspector.tsx`, `direction-panel.tsx`, `scene-recipe-panel.tsx`, `draw-timeline.tsx` — **none reference reconstruction today**.

**Asset seams:** `asset-store.ts` (`saveVideoUpload` L91, `loadVideoLibrary` L175), `upload.ts` (raster walls, `sniffRasterImage`, `validateUploadedSvg`), `upload.ts` `TracedUploadMeta.reconstruction` provenance block.

**Tests:** `scripts/test-whiteboard-reconstruction-fixtures.mts` (515; the fixed 8-reference corpus + wall-refusal matrix), `scripts/test-whiteboard-reconstruction-pipeline.mts` (497; 10 end-to-end checks), plus the ~100-battery check chain and the 1,150-pin unit battery.

**Existing reports this audit builds on:** `docs/whiteboard/unlimited-svg-reconnaissance.md`, `unlimited-svg-feasibility-report.md`, `unlimited-svg-implementation-report.md` (the lane's own honest final report), `drawable-ir-design.md`, the `excellence-*` series, `docs/decisions/0003-whiteboard-canonical-seams.md`, `docs/baselines/*`, `docs/audits/whiteboard-real-hand-gate.md`, `docs/audits/whiteboard-productization-report.md`.

---

## 6. Existing API contracts

**POST `/api/videos/:id/whiteboard/asset/reconstruct`** — multipart `file` (PNG/JPEG), optional `{temperature, maxTokens, modelRevision}`. Walls: 8 MB byte cap (`WB_RASTER_MAX_BYTES`), 4096 px dimension ceiling (`WB_RASTER_DIMENSION_MAX`), magic-byte sniff. Provider pre-flight → **503 with the readable fix** when unconfigured. Stores the reference tenant-scoped, enqueues ONE `reconstruction` job on the existing lease queue (`idempotencyKey: recon:{videoId}:{candidateId}`). Returns **202** `{accepted, candidateId, status:"queued"}` (200 when already accepted).

**GET `/api/videos/:id/whiteboard/reconstruction/:candidateId`** — `{candidateId, receipt, manifest, candidateSvg}`; 404 when no candidate exists on this video (tenant-scoped lookup by storage key). This is the review surface's source of truth.

**POST same route** — `{action: "approve"|"reject", note?}`. Approve: 409 on already-approved/rejected, 409 on missing candidate document, **wall re-run** with reserved-id set (built-ins + current uploads), manifest compile, `saveVideoUpload(video, asset, "reconstruction", meta)` where `meta.reconstruction` carries candidateId, provider/model/revision, temperature, source/raw/normalized hashes, normalizer version, approver + timestamp, status counts → **201** `{candidateId, status:"approved", assetId, paths, commands, bytes}` + activity record. Reject: receipt update + activity → `{status:"rejected"}`.

**Job status:** job progress rides the existing job snapshot polling surface (`isJobRunning`/`jobProgress`/`lastJobError`, as consumed by e.g. the `/qc` route contract); the reconstruction kind is registered in the queue registry (27 resumable kinds, exhaustiveness pinned).

**Asset library:** approved assets load through `loadVideoLibrary` like any upload — the palette, draw-map editor, behaviour inspector and scene placement operate on them natively.

---

## 7. Current test coverage

- **Reconstruction:** 14 fixture pins (corpus, wall matrix, the recorded non-finite gap, genuineness non-inflation) + 10 pipeline checks (preprocess determinism/pixels, span+census, finiteness gate, normalization determinism, compound retirement, end-to-end through the real wall, refusal paths, provider unavailability at both seams, engine integration incl. genuineness share 0.6 / reveal-only 0 / deterministic three-aspect clocks, receipt round-trip).
- **Engine:** 1,150-pin unit battery; `draw-timeline` 42, `placement` 27, `camera-groups` 19 (incl. reduced-motion), `quality-profile` 53, `profiles` 27 (delivery), `layout` 21, `semantic-groups` 17, `behaviours` 15, `path-authoring` 17, `scene-recipe-route` 36, `draw-map-route` 26, `compounds` 55, `narrative` 41, `trace` 25 (frozen W1 untouched), `drawable-ir`, `smoke-render` 7 (real MP4), anchors-parity, captions-state 13, and the CI-only batteries (postgres drift gate, slides CI render, mp4-range 25, csrf probe).
- **Gaps:** no route-level DB battery for the two reconstruction routes; no UI tests (no UI); no real-provider test (impossible without a worker); no reconstruction benchmark.

---

## 8. Technical risks

1. **Model quality is unmeasured (highest).** Real outputs may lean on fill-carrying compounds and non-translate transforms, both of which retire elements (deliberately, never silently). The candidate could arrive visually hollow; only the Phase-1 GPU experiment measures how much survives.
2. **Authors judge blind.** Without §7 quality assessment, approval is an unaided eyeball decision; the UI (M2) amplifies this unless quality signals land beside it.
3. **Sequencing naivety.** Document-order proposals will read poorly on complex illustrations (pen zig-zag); the fix must stay deterministic and inside `compile.ts`'s existing fields.
4. **Dark launch.** The feature is complete-ish and invisible; until M2, "reconstruction" exists only for API callers.
5. **Input format mismatch.** WebP references are refused today while the master prompt requires them.
6. **Shared queue lane.** Reconstruction rides the per-video job lane; a slow worker could delay other jobs for the same video. Queue caps/backoff exist; measure under load in M9.
7. **Token hygiene (process, not code).** A GitHub PAT was pasted into the prompting chat; it must be revoked/rotated immediately (the repo already runs gitleaks; no secret material exists in the tree).
8. **Sandbox fragility of the DB batteries** (documented, not new): explicit `DATABASE_URL` + SQLite mirror + native-module rebuild are required outside CI; the clean-clone bootstrap CI job guards this.

---

## 9. Proposed implementation sequence (exact paths, dependencies)

- **M0 — this audit. DONE.**
- **M1 — Real provider validation.** BLOCKED on a BF16 worker. Prepare (unblocked, small): an experiment runner script + receipt ingest reusing `reconstruction/receipts.ts` and the committed 8-class corpus; document operator steps in `docs/whiteboard/unlimited-svg-feasibility-report.md`. The lane stays optional; nothing else waits on this.
- **M2 — Studio reconstruction UI + candidate lifecycle (RECOMMENDED NEXT; unblocked).** New `src/components/ibismuh/whiteboard/reconstruction/` panel(s) (entry point, job lifecycle, candidate review, approve/reject) consumed by `whiteboard-studio.tsx`; poll the existing job snapshot + GET candidate route; provider-absent UX from the 503 contract; asset-refresh through `loadVideoLibrary`. Tests: UI/API battery + the route DB battery named above.
- **M3 — Approved-asset integration + "Place in scene".** Wire approval → existing placement edit/save path (`test:whiteboard-placement` contract): stable placement id, safe-area fit, pen-group/draw-order preservation, duplicate guards, provenance in the manifest. Depends on M2.
- **M4 — Reconstruction quality assessment.** New `src/lib/ibismuh/whiteboard/reconstruction/quality.ts`: deterministic rasterized SVG/reference comparison (sharp), edge-map + bbox + fragmentation + duplicate + continuity + stroke-consistency metrics, the six-outcome taxonomy, per-candidate quality report persisted with the receipt. Cannot override the wall's verdict. Depends on M2 (visibility), independent of M1.
- **M5 — Intelligent stroke grouping + sequencing.** New `src/lib/ibismuh/whiteboard/reconstruction/sequencing.ts` over `drawable-ir.ts` measured geometry (length, start/end, bbox, groups): grouping, continuity/proximity ordering, travel-minimizing plan with deterministic tie-breaking, direction preservation; compiled through `compile.ts`'s existing `drawOrder`/`penGroups` fields only. Depends on M4 (outcomes gate which candidates get planned).
- **M6 — Hand coordination refinements.** Timing/applier changes ONLY inside `timing.ts`/`wb-page.ts` behind the quality-profile laws; extend `scripts/wb-real-hand-gate.mts` with reconstructed-asset cases. Depends on M5.
- **M7 — Editable reconstruction workflow.** Candidate-level element editing (show/hide, stroke restyle, direction, groups) persisted as a validated candidate revision; approval compiles the edited revision; provenance chain preserved. Depends on M2/M4.
- **M8 — Fallback intelligence.** Map statuses → the six explicit outcomes with author-facing rationale; labelled raster-reveal path; provider-outage guarantees (already pinned) surfaced in UI. Depends on M4.
- **M9 — Benchmark + production hardening.** Extend `wb-g-product-benchmark` + `blind-review.ts` with the reconstruction corpus at three aspects; route DB batteries; perf receipts (latency/queue/memory); the four required reports kept current (`whiteboard-intelligence-implementation.md`, `whiteboard-quality-benchmark.md`, `whiteboard-known-limitations.md` get their standing files as their milestones complete — this audit is the first of the four).

Non-negotiables carried into every milestone: no second renderer/compositor/hand/clock; the wall's verdict outranks quality scores; fills never count as progressive strokes; fixture output never passes as model inference; deterministic timing; preview/export parity through the one applier.

---

## 9b. MILESTONE LEDGER (updated at M9, 2026-12-10) — where each milestone landed

| Milestone | Status | Commit |
| --- | --- | --- |
| M0 — this audit | PASS | `6b0cbeeb` |
| M1 — real provider validation | PARTIAL (instrument PASS; the run itself BLOCKED — honest `blocked-no-endpoint` record) | `853ae1ff` |
| M2 — Studio UI + candidate lifecycle | PASS (51→37-pin battery, WebP end-to-end) | `0d252cc2` |
| M3 — asset integration + place in scene | PASS (initial draw map law + safe-area fit) | `3ff1df4b` |
| M4 — quality assessment | PASS (advisory axis, 6-outcome taxonomy) | `d3326b4c` |
| M5 — grouping + sequencing | PASS (deterministic chain, direction preserved, −47% fixture travel) | `18a3f296` |
| M6 — hand coordination | PASS (13/13 gate cases incl. recon-reversed; zero engine changes needed) | `f815a974` |
| M7 — editable reconstruction | PASS (candidate revisions, 51-pin battery) | `34773c17` |
| M8 — fallback intelligence | PASS (the explicit A–F ladder) | `cc98e3d2` |
| M9 — benchmark + hardening | PASS (24/24 admitted, 24/24 deterministic, p50 322 ms) | the M9 commit |

The standing reports: `whiteboard-intelligence-implementation.md`, `whiteboard-quality-benchmark.md`, `whiteboard-known-limitations.md` (the audit — this file — is the fourth). The §9 plan below is preserved verbatim as the original commitment.

---

## 10. What this milestone did NOT do

No production code was changed. No branch was created from stale assumptions; the audit commit lands on a dedicated documentation branch derived from current `main`. Milestone 1 remains BLOCKED on infrastructure; Milestone 2 is the recommended next actionable milestone. (M2–M8 have since landed — see §9b.)
