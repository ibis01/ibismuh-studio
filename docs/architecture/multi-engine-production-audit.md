# Multi-Engine Production Architecture — PHASE 0 Audit

- **Date:** 2026-12-10
- **Commit audited:** `79598b0d` (origin/main, working tree clean). CI on parent `05465e08`: 9/9 check runs green (check, governance, build, coverage, postgres, clean-clone, docker-smoke, e2e, gitleaks).
- **Method:** read-only. Four parallel evidence passes (generation orchestration + Director; nine specialized production systems; shared technical infrastructure; security and production guarantees) produced file-path findings; every load-bearing claim used in this audit was then re-verified first-hand against the working tree (`lane-contracts.ts`, `prisma/schema.prisma`, `composition-plan.ts`, `production-profiles.ts`, `playbooks/registry.ts` are quoted from direct reads, not from prior documents).
- **Prior art consulted:** `docs/audits/phase0-architecture-audit.md` (2026-11-02, commercial-proposal Phase 0 — a different proposal), `ARCHITECTURE.md` (S75 reconciliation + 2026-12-08 delta note), `docs/studio-capability-matrix.md` (`/` vs `/studio` ownership law), `docs/baselines/mp7-lane-manifest-2026-11-28.json` (per-lane parity status), `docs/audits/six-engine-visual-quality-audit.md`.
- **No application code, schema, route, or rendering pipeline was changed by this audit.**

---

## 1. Executive summary

Ibismuh Studio is not a template-variety video generator. It is a **six-lane production platform with one contract layer and genuinely divergent render engines**, already substantially shaped like the target architecture in the multi-engine master prompt. The master prompt's nine engine candidates map onto today's codebase as follows: two are **fully implemented and verified** (whiteboard, 2D motion graphics), four exist as **implemented but partially verified lanes** (classic, story, character, slides), one is an **experimental renderer without a lane** (3D), and two exist **only as declarative overlays on shared lanes** (advertisement = one playbook + opening strategy; podcast = one production profile + voice style). Islamic history is a **five-layer content-policy overlay**, not an engine — by design, and verified at export.

The three structural facts that dominate every subsequent decision:

1. **The lane registry is already the engine contract, but it is not yet versioned, capability-declaring, or quality-declaring.** `src/lib/ibismuh/lane-contracts.ts` is a single source object re-exported by both `video-lanes.ts` and `studio-lanes.ts` with identity drift pinned by `scripts/test-lane-registry-drift.mts`. This is Gate-H's foundation — but a new engine today must still touch `planners/index.ts`, `queue-handlers.ts`, `render-lane.ts`, and the studio UI by hand.
2. **Engine identity is not persisted on the original surface.** `StudioProject.lane` exists (`prisma/schema.prisma:1469`); the older `Video` row has **no lane column** — engine identity on `/videos` is reconstructed from `(format, renderMode)` by `resolveLaneFromRow`, which by law reports the `story`+`kenburns` pair as `ambiguous` (`lane-contracts.ts:487-500`). A multi-engine platform cannot ship on reconstructed identity.
3. **Two creation surfaces run two orchestration stacks over the same registry.** `/videos` (`Video` row → `script-job` stage machine → `runRenderJob`) and `/studio` (`StudioProject` → plan-revision `compilePlan`) both exist; `docs/studio-capability-matrix.md` declares `/` canonical and `/studio` a read-mostly preview. Any multi-engine work must respect that ADR or replace it with a new one.

Gate readiness at audit time: **B (reuse) and F (security) are strong; E (backward compatibility) is strong; C (interoperability) is strong at the emission seam and weak at the edit-back seam; A (independence) is genuinely true for 4 engines and parameterized truth for 2 more; D (director intelligence) is partial; G (testability) is strong for verified engines and honestly NOT VERIFIED for the AI halves of the rest; H (extensibility) is medium.**

---

## 2. Current architecture snapshot

### 2.1 The two production stacks

| | `/videos` surface (canonical) | `/studio` surface (preview) |
|---|---|---|
| Project row | `Video` (no lane column; `format`/`renderMode`/`thumbStyle`...) | `StudioProject` (`lane String`, `briefJson`, `briefHash`) |
| Creation | `src/components/ibismuh/views/create-view.tsx` → `POST /api/videos` (`src/app/api/videos/route.ts`) | `src/components/studio/create-project-dialog.tsx` → `POST /api/projects` (`repo.ts createProject`) |
| Orchestration | `script-job` stage machine (`src/lib/ibismuh/script-job.ts`), per-stage POSTs driven by Auto-Pilot (`/storyboard`, `/whiteboard/scaffold`, `/graphics/scaffold`, `/stock`, `/voiceover`, `/thumbnail`, `/render`) | on-demand plan revision: `POST /api/projects/[id]/plan` → `pipeline.ts compilePlan` → `planLane(lane.type)` → `assembleLane` (`assemble.ts`) → stamped `PlanRevision` |
| Status law | artifact-derived `draft → scripted → voiced → ready → published` (`status.ts`) | plan-envelope + `RenderJob` state machine (`outputKey`/`outputSha256` artifact contract) |

Both surfaces dispatch renders through `runRenderJob` (`video-jobs.ts:1094`) → `resolveRenderLane` (`render-lane.ts`) into per-engine jobs; both read the same `LANE_CONTRACTS` object.

### 2.2 The engine substrate (measured, not assumed)

- `src/lib/ibismuh/` — **363 TypeScript modules**; `src/app/api/` — **177 route files**; `prisma/schema.prisma` — PostgreSQL, ~55 models, 44 migrations (SQLite mirror generated, cannot drift).
- One chromium-frame → ffmpeg substrate shared by four drawn engines; `docs/audits/six-engine-visual-quality-audit.md` Part 0 records "ONE chromium-screenshot → ffmpeg pipeline, ONE universal timeline (S87 tracks[]), ONE frame-truth law."
- Durable Postgres queue (`queue.ts`): atomic claim + renewable lease + fencing token, exponential backoff, per-org heavy-job caps, crash recovery via `queue-handlers.ts` registration in `instrumentation.ts` + `scripts/worker.mts`.
- The pre-push verification chain (`npm run check`) is **93 steps**; CI runs typecheck/lint/unit plus ~40 batteries in the `check` job, reconstruction batteries included since `735b69a4`.

---

## 3. Specialized production systems — classification

Legend: status classes follow the master prompt §2B. "Verified" always means: a battery or golden/benchmark receipt exists and is wired into CI or the documented check chain. "NOT VERIFIED" markers are carried verbatim from the repo's own manifests (`mp7-lane-manifest`, benchmark receipts) — this audit does not upgrade them.

| # | Master-prompt engine | Today's reality | Status | Implementation evidence | Test/evidence |
|---|---|---|---|---|---|
| 1 | Documentary Engine | `classic` lane: narration-led Ken Burns explainer (`planners/classic.ts`, 3–7 beats, LLM + deterministic fallback) on the shared `story-compositor`. Research/stock/hook features are platform-wide (`research.ts`, `stock-image.ts`, `opening-intelligence.ts`, `liveliness.ts`), not documentary-owned. No chapter/shot-list/evidence-grading discipline of its own beyond the Director's shot pass. | **IMPLEMENTED, PARTIALLY VERIFIED** | `src/lib/ibismuh/planners/classic.ts`, `render.ts`, `motion.ts`, `director.ts` | `scripts/benchmark-classic.mts` (golden, zero-AI), `scripts/golden/classic/`, `docs/audits/s87-acceptance-battery-record.md`; AI art/voice halves provider-gated |
| 2 | Narrative Engine | `story` lane: LLM 4–6 scenes, story bible (characters/locations/palette, topic-hash), adjacent-scene continuity checks, i2v support. Shares the identical `story-compositor` with classic — deliberately same renderer, different planner input class. | **IMPLEMENTED, PARTIALLY VERIFIED (AI half recorded NOT VERIFIED)** | `src/lib/ibismuh/planners/story.ts`, `story.ts` (1,674-line painter/continuity), `planners/character.ts` | `scripts/benchmark-story.mts`, `s47-continuity-benchmark.mts`, `s54-genre-benchmark.mts`; receipt states the AI half (CogView paints, director, ASR) "recorded NOT VERIFIED — never a PASS" |
| 3 | Whiteboard Engine | The flagship. 60+ modules (~26,900 LOC): planner → drawable IR → beat plan → ASR voice anchors → glyphs/text draw → choreography → camera director → render; plus the **provider-neutral reconstruction pipeline** (preprocess → external provider → classify → strict SVG admission → receipt → decision lock → revision → fallback ladder A–F) and the **e2 resvg lane** (browser-free deterministic rasterizer + encoder). | **FULLY IMPLEMENTED + VERIFIED** | `src/lib/ibismuh/whiteboard/**` (incl. `reconstruction/pipeline.ts`, `contract.ts`, `fallback.ts`, `e2/*`), `planners/whiteboard.ts` | 27 `scripts/test-whiteboard-*.mts` batteries + `wb-real-hand-gate.mts` (pixel-evidence hand proof), golden `scripts/golden/s165/whiteboard-golden.mp4`; mp7 parityStatus "measured"; docs/whiteboard/* (~30 reports) |
| 4 | 2D Motion Graphics Engine | `graphics2d` lane: declarative doc grammar, frame-state composer (ONE applier), zero-AI scaffold planner + LLM planner, font-metrics, transitions, camera, preflight + pre-render QC matrix, dedicated studio UI. | **FULLY IMPLEMENTED + VERIFIED** | `src/lib/ibismuh/graphics/**` (28 modules), `planners/graphics.ts`, `components/ibismuh/graphics/*` | `scripts/s123-graphics-proof.mts`, `test-playbooks-graphics2d.mts`, `test-graphics-design-system.mts`; `docs/audits/s123-motion-graphics.md` (battery 597→685), `s148-mg1-motion-quality.md` (852 passed); golden `scripts/golden/s165/graphics-golden.mp4` |
| 5 | Character Animation Engine | `character` lane with two real motion systems: S93 breath rig (`character-rig.ts`) and the K1 native 2D puppet rig (grammar + validator, `poseAt`, compose, render, director, BVH import, locomotion). Lip-sync is an honest 5-shape mouth **art swap** on narration — no phoneme timing. `storyboard-fallback` mode rides the story compositor. | **IMPLEMENTED, PARTIALLY VERIFIED** | `src/lib/ibismuh/characters/**` (`rig2d.ts`, `rig-frame.ts`, `rig-compose.ts`, `rig-render.ts`, `rig-director.ts`, `bvh.ts`, `locomote.ts`), `characters.ts`, `planners/character.ts`, `components/ibismuh/characters/*` | `scripts/benchmark-character.mts` (rig "actually MOVES" pixel proof), `k1-rig-smoke.mts`; `docs/archive/design/k1-character-engine.md`, `docs/audits/k1-blind-rubric.md`; golden `scripts/golden/s165/character-golden.mp4` |
| 6 | Presentation Engine | `slides` lane: 1,035-line deterministic deck engine (12 layouts, sanitizer, brand kit) + S153 kinetic pass; planner is LLM with deterministic fallback. | **IMPLEMENTED, PARTIALLY VERIFIED** (deterministic lane golden-pinned; the LLM deck planner is deliberately never exercised by the benchmark) | `src/lib/ibismuh/slides.ts`, `slides-kinetic.ts`, `slides-brand.ts`, `planners/slides.ts` | `scripts/benchmark-slides.mts` (PSNR ≥30 dB law), `scripts/golden/slides/golden-slides.mp4`; mp7 recorded slides as the gap, closed by MP8 |
| 7 | Islamic History Engine | **A content-policy overlay, not a pipeline** — and verified as such: five-layer doctrine (L1 compose-time in `story.ts`/`ai.ts`, L2 director prompt, L3 paint-time substitution in `shots.ts`, L4 dense VLM + face-detect frame scan, L5 export gate in `qc-policy.ts`), plus an object-only asset allowlist on whiteboard subjects. | **SHARED-WITH-OTHER-WORKFLOW (verified)** | `src/lib/ibismuh/restricted-subjects.ts` (779 lines), `whiteboard/policy.ts`, `production-profiles.ts` `islamic-history` profile | `scripts/s55-acceptance-probe.mts` (58/58), `s55-dense-qc-probe.mts`; `docs/audits/s55-islamic-dense-qc.md`, `s55-islamic-export-acceptance.md` |
| 8 | Advertisement Engine | No lane, no job, no renderer. What exists: `spotlight-ad` playbook (zoom-push grammar + CTA quality check, applied via the playbooks adapter-compositor), an "Advertisement" opening strategy, a graphics `cta-banner` component. Playbook evidence: "kind: unavailable… Phase Six evidence pending." | **MISSING as a production system (declarative fragments only)** | `src/lib/ibismuh/playbooks/registry.ts:609`, `opening-intelligence.ts`, `components/ibismuh/graphics/*cta*` | generic playbook batteries only (`test-playbooks-compositor.mts`, `test-playbooks-contract.mts`) |
| 9 | Podcast Engine | No lane. What exists: "Podcast / talking-head" production profile, `voice-director.ts` podcast style, calm-podcast playbook grammar, `ambience.ts` room bed, music ducking. Nothing produces podcast-shaped output (speaker structure, waveform/visualizer, captions-as-product). | **MISSING as a production system (declarative fragments only)** | `src/lib/ibismuh/production-profiles.ts`, `voice-director.ts`, `playbooks/registry.ts` | none podcast-specific |
| + | 3D Engine | Real three.js-under-SwiftShader renderer, versioned doc, crash-resumable job kind `scene3d`, `"3d"` in `PlanVisualKind` — but **no lane, no UI, no LLM planner**. | **EXPERIMENTAL** | `src/lib/ibismuh/scene3d.ts` (720), `render3d.ts`, `anim/*` | `s94-3d-smoke.mts` (14/14 real render), `s167-3d-assembly-smoke.mts`; `docs/design/s94-3d-engine.md` records tails |

### 3.1 Independence verdict

- **Genuinely independent production pipelines** (own doc grammar + planner + composer/applier + render loop): **whiteboard** (including reconstruction + e2), **graphics2d**, **character native rig**, plus **slides** (deck compositor + kinetic pass). 3D has an independent renderer but no lane.
- **Parameterized variants of one shared pipeline:** classic and story (identical `story-compositor`, different planner input), character's storyboard-fallback mode.
- **Overlays, not engines:** islamic-history (policy), advertisement (playbook), podcast (profile).

---

## 4. Generation orchestration findings

1. **Lane selection is always user-picked, fail-closed.** Both UIs render the registry; unknown lanes throw via `resolveLane`; `POST /api/videos` rejects engine modes unless `format === "story"` (`src/app/api/videos/route.ts:141`); `createProject` validates the lane against the registry before write (`repo.ts:100`). No AI may silently change the requested video type today — Gate-D's "must not silently change" is already enforced.
2. **One planner seam, six implementations.** `planners/index.ts planLane` dispatches a shared `PlannerInput → PlannerOutput` interface (`planner-types.ts`) with a `guarded` crash net emitting each lane's declared `minimalOutput`. Shared narration estimator `estimateNarrationMs`; shared beat contract `planners/visual-beats.ts` consumed by whiteboard + graphics planners.
3. **The Director is a gated shot-list producer, not a supervisor.** `director.ts runDirectorPass` produces per-scene shot lists (framing/camera/lens/composition/transition/ambience/sfx/ducking) persisted as `proposed`; `PATCH /api/videos/[id]/director` (`approve|dismiss|reset`) is the human gate — "the plan NEVER applies itself." Eight production profiles (`production-profiles.ts`: narrative, documentary, explainer, advertisement, animation, podcast, social, islamic-history) overlay vocabulary + validation notes. S168 closed decision domains + prohibitions live in `director-vocabulary.ts` with a typed animation catalog.
4. **The known Director gap is documented, not hidden:** `docs/director-audit-m0.md` — "the Director's shot list describes a video that does not exist" (one image per scene, no intra-scene cutting); `docs/director-m1-m2-spec.md` designed `shots.ts ShotExecution` to close it. There is **no closed supervisory loop** (plan → render → evaluate → targeted re-plan): `video-critic.ts` reports and proposes repairs but "does NOT gate anything."
5. **Providers sit behind adapters.** `llm.ts` (zai gateway + OpenAI-compatible transport) → `providers/{chat,tts,image,video,vision,asr}.ts` capability adapters + `providers/registry.ts`; ~17 TTS providers behind one `ttsSynthesize` interface; `provider-score.ts` explains choices and never makes them; `budget.ts aiCall` enforces fail-closed credit reservation; `cost-guard.ts` enforces per-project USD ceilings.
6. **Jobs are durable and recoverable.** ~28 `JobKind`s, Postgres queue with lease + fencing, cooperative cancel (`cancel.ts`, resumable kinds derived from the live registry), env-gated fault injection (`failpoints.ts`), webhook dead-letter for billing, artifact-derived status law.

---

## 5. Shared infrastructure inventory (agnostic vs coupled)

| Capability | Implementation | Verdict | Batteries |
|---|---|---|---|
| Timeline (composition doc) | `timeline.ts` (AssembledTimeline/TimelineTrack/TimelineClip, `deriveTracks` v2), `timeline-ops.ts` (closed 12-op vocabulary, fail-closed parse), `composition-plan.ts` (tracks → compositor plan; `PlanVisualKind = video\|image\|whiteboard\|graphics\|3d`), `preview-lanes.ts` DTO projections | **Agnostic** — but whiteboard keeps a parallel per-scene edit model (`whiteboard/draw-timeline-model.ts`, `timeline-edit.ts`) that never feeds back into the universal doc | `test-timeline-lanes.mts`, `test-plan-contracts.mts`, `test-draw-timeline.mts`, `test-whiteboard-timeline-edit.mts` |
| Scene model | `universal-scene.ts` (S169 envelope: closed six kinds, provenance closure, directive law), `types.ts` legacy `Scene` (video-row-centric), `canonical.ts` (canonicalStringify/sha256), `scene-revisions.ts` (append-only, optimistic concurrency), `dto-mappers.ts` | **Agnostic envelope deliberately over (not replacing) lane docs** — universal = narration/duration/assets/directives/track-kind; everything inside `doc` is lane-specific | `test-unit.mts` pins, `s170-offline-compile.mts`, `test-scene-revisions.mts` |
| Media assets | `upload-limits.ts` (shared request/file/format/concurrency walls), `image-upload.ts` (magic-byte sniff PNG/JPEG/WebP/HEIC + WASM decode with decompression wall), `storage.ts` (local + S3 SigV4 driver), `storage-quota.ts` (atomic reservations), `temp-sweep.ts`, `media-ledger.ts` (provenance rows), `src/app/api/assets/[id]/route.ts` (tenant-checked byte serving) | **Agnostic** for the walls/storage/quota; `whiteboard/upload.ts`+`asset-validate.ts` are whiteboard-coupled SVG gates (sanitize, 256 KB cap, command budgets); `media-ledger.ts`/`stock-image.ts` are welded to the video-row `Scene` type, not `AssetRecord` | `test-upload-limits.mts`, `test-media-ledger.mts`, `test-storage.mts`, `test-s3-signer.mts`, `w3-asset-golden.mts` |
| Audio | `providers/tts.ts` (~17 providers, one interface), `wav.ts`, `audio-decode.ts` (MP3 → 24 kHz mono PCM16), `audiomix.ts` (measure-then-normalize, −16 LUFS), `ambience.ts`/`sfx.ts` (ffmpeg-synthesized royalty-free), `music-rights.ts` (five-category rights law), `voice-*` (shared voice, previews, segments, usage), `captions.ts` | **Agnostic** (all lanes mix through `assembleEngineFinal`); `captions-publish.ts` whiteboard-coupled | `test-tts-providers-contract.mts`, `test-voice-library.mts`, `test-voice-segments.mts`, `test-captions-state.mts` |
| Compositing + rendering | `render.ts` (ffmpeg compositor, three story modes), `render-lane.ts` (lane resolver truth table), `assemble.ts` (lane → TimelineOpInput), `render-eligibility.ts` (QC-fingerprint admission gate, ADR 0002 D4), chromium frame loops in `whiteboard/render.ts` / `graphics/render.ts` / `render3d.ts` / `characters/rig-render.ts` (Playwright `chromium.launch`, network-aborted pages), ffmpeg via `proc.ts runProcess` | **Hybrid:** `composition-plan.ts` segments are agnostic-over-kinds; `render.ts` still branches per mode internally; encoders duplicated per lane; **`whiteboard/e2/*` is a second, deliberate rasterizer+encoder stack** (resvg determinism, `docs/audits/whiteboard-e2-resvg-lane.md`) | `test-whiteboard-smoke-render.mts`, `test-whiteboard-e2.mts`, s165 golden MP4s, `s167-3d-assembly-smoke.mts` |
| Animation | `animation-compiler.ts` (S170: re-validates S169, resolves S168 directives → CompiledOperation, zero AI imports), `anim/{primitives,easing,clock}.ts` (14 primitives, one curve table), `cross-mode.ts` capability matrix, per-lane tracks (`whiteboard/tracks.ts`, `graphics/tracks.ts`, `characters/tracks.ts`) | **Agnostic compiler; frame-state generation stays per-engine by design** | `s170-offline-compile.mts`, `s63-motion-vigor.mts` |
| Queue | `queue.ts`, `jobs.ts`, `queue-handlers.ts`, `cancel.ts`, `engine-retry.ts`, `failpoints.ts`, `instrumentation.ts` | **Agnostic — one queue for every kind** | `test-queue.mts`, `test-lease-fence.mts`, `test-queue-reliability.mts`, `test-engine-retry.mts`, `test-failpoints.mts` |
| Export/delivery | `src/app/api/videos/[id]/{export,mp4,publish,captions}` (ZIP bundle under QC ship-gate; HTTP Range streaming; YouTube OAuth + resumable upload), `whiteboard/delivery-profiles.ts` (closed F-contract roster: web-1080p / square-social / portrait-social), `zip.ts`, `subtitle-export.ts` | Routes agnostic; delivery profiles lane-specific by name; aspect catalog in `types.ts RENDER_ASPECTS` + `studio-catalogs.ts` | `test-mp4-range.mts`, `test-whiteboard-profiles.mts`, `wb-release-gate.mts` |
| QC | `qc.ts` (13-lens post-render ffmpeg battery, three-state law), `visual-qc.ts` (VLM lenses), `scene-qc.ts`, `quality.ts` (fail-open art gate), `video-critic.ts`, `qc-policy.ts` ship-gate; lane-specific: `whiteboard/quality-profile.ts`, `whiteboard/blind-review.ts` (Krippendorff-α human gate), `graphics/qc.ts` | Generic lenses agnostic (ride `aiCall`); quality *criteria* are lane-specific — the master prompt's §10 requirement is half-met by construction | `test-qc-gates.mts`, `test-whiteboard-quality-profile.mts`, `s55-dense-qc-probe.mts` |
| Provider/LLM layer | `llm.ts`, `providers/*`, `zai-config.ts`, `provider-score.ts`, `net-guard.ts` (SSRF wall), `cost-guard.ts`, `budget.ts` | **Agnostic — the adapter seam** | `test-provider-registry.mts`, `test-provider-status.mts`, `test-net-guard-provider.mts` |
| DB | `prisma/schema.prisma` (~55 models) + generated SQLite mirror (`sync-sqlite-schema.mjs`), `datasource-url.mjs` (one URL-resolution law), `tenant-db.ts` (ALS-injected `organizationId`) | **Agnostic**; `Job` (queue) and `RenderJob` (studio pipeline, artifact contract) are separate state machines today | `test-datasource-contract.mts`, `test-tenant-isolation.mts`, `pg-ci-verify.mts` |

---

## 6. Security and production guarantees (preserve-list)

These are load-bearing and must survive every phase of multi-engine work unchanged:

1. **Default-deny edge gate** — `src/proxy.ts`: every `/api/*` requires an HMAC-signed token (session cookie or Bearer) except the small public allow-list; missing production auth secret → 503 fail-safe. Pinned by `scripts/verify-proxy-convention.mjs`.
2. **Tenant isolation** — `tenant-db.ts` Prisma `$extends` injects `organizationId` into every org-scoped read/write (cross-tenant create throws; cross-tenant read → null → 404); routes use the `requireUser → auth.enter()` chain (e.g. `src/app/api/assets/[id]/route.ts`); ESLint `tf/no-raw-db-in-api` bans raw DB in routes. Batteries: `test-tenant-isolation.mts`, `test-tenant-registry.mts`, `test-route-guards.mts`, `e2e/isolation.spec.ts`.
3. **Sessions and tokens** — server-side `Session` rows (jti, instant revocation), PBKDF2 600k with transparent rehash, DB-backed login lockout, role rank owner>admin>editor>viewer (`tenant.ts`, `auth-token.ts`, `auth-throttle.ts`).
4. **Upload walls** — magic-byte sniffing, pre-buffer caps, SVG sanitize + command budgets, decompression wall (`upload-limits.ts`, `image-upload.ts`, `whiteboard/upload.ts`, `whiteboard/svg.ts sanitizeSvg`).
5. **Network guards** — in-memory per-IP rate limit at the proxy + DB-backed shared limiter (fail-open, loudly), trusted-proxy XFF walk, `cookieMutationGuard` CSRF, per-request-nonce CSP with `strict-dynamic`, `net-guard.ts safeFetch` SSRF wall (`rate-limit.ts`, `proxy-trust.ts`, `origin-trust.ts`, `csp.ts`).
6. **Money path** — fail-closed Stripe webhook HMAC (300 s replay window, 1 MiB cap, dead-letter), microcredit ledger with DB-enforced idempotency (`reconcilesId @unique`), reserve-before-execute credit holds, tier gates at render/script admission, storage reservations, per-project cost ceilings (`billing.ts`, `stripe.ts`, `budget.ts`, `tier-limits.ts`, `storage-quota.ts`, `cost-guard.ts`). CI runs a dedicated **Money-path coverage** job (≥50% floor) and `test-billing.mts`.
7. **Provider authorization** — credentials AES-256-GCM at rest, paid-dispatch laws with $5 stop line and `SpendPricingUnverifiedError`, advisory-only provider scoring, five-layer restricted-subjects doctrine, five-category music rights.
8. **Provenance/auditability** — JSON logs with x-request-id correlation and secret redaction (`log.ts`, `redact.ts`), versioned receipts (audio-receipt, hash-chained reconstruction receipts), `MediaAsset`/`SceneMediaDecision` legal provenance, account export/delete, release-gate governance with committed receipt JSON (CI `governance` job).

**Known weak points to carry as risks (not to fix in Phase 0):** duplicate password hashers (`auth.ts` 120k legacy vs `tenant.ts` 600k); fail-open DB limiters; the `orgId()` fallback `"local"` in `tenant.ts:74` (an authenticated route that forgets `auth.enter()` silently scopes to a sandbox org instead of failing); hand-mirrored embedded-cookie/CSRF laws across `proxy.ts`/`tenant.ts`/`auth.ts`; the growing `raw-db/*` gateway surface that bypasses the tenant guard by design.

---

## 7. Dependency map — the seams that matter

```
UI (create-view / studio-app)
  → POST /api/videos | /api/projects            (api-schemas, route guards, tenant ALS)
    → Video (NO lane col) | StudioProject.lane
    → planLane(planner-types.ts)                 [ENGINE PLANNERS: classic/story/whiteboard/graphics/character/slides]
      → PlannerOutput → universal-scene envelope (S169) → animation-compiler (S170)
      → assemble.ts → TimelineOpInput → timeline.ts tracks → composition-plan.ts
        → resolveRenderLane (render-lane.ts)     [ENGINE RENDERERS]
          → chromium frame loops | resvg e2 lane → ffmpeg (proc.ts) → audiomix → mp4
        → render-eligibility.ts (QC-fingerprint admission)
      → qc.ts 13-lens → qc-policy.ts ship-gate → export/publish
queue.ts (lease+fence) under every stage; budget.ts/cost-guard under every AI call;
storage.ts + storage-quota.ts under every byte; tenant-db.ts under every row.
```

---

## 8. Bottlenecks, duplications, and coupling risks

1. **Engine identity not persisted on `/videos`** — `resolveLaneFromRow`'s `story`+`kenburns` ambiguity is a standing landmine for any code that must know *which engine owns this row* (multi-engine billing, per-engine QC, per-engine exports). Severity: high; fix is a single additive migration.
2. **Two creation/orchestration stacks** (`/videos` stage machine vs `/studio` plan revisions) — duplicate responsibility the master prompt's Layer-1/Layer-2 design should collapse or explicitly separate. The `/`-canonical ADR (`docs/studio-capability-matrix.md`, review date 2027-05-31) is the governing law until a new ADR replaces it.
3. **Two timeline truths** — the S87 composition doc vs whiteboard's `scene.animations` one-source edit model; they meet only at the `whiteboard/tracks.ts` emission seam. Edits, locks and timing precedence never flow back into the universal model. A third engine copying the graphics pattern forks the same seam again. Severity: high for Gate C.
4. **Encoder duplication** — main path, whiteboard render, graphics render, and the e2 resvg stack each own ffmpeg invocation and (in the e2 case) an entire rasterizer. The e2 duplication is *documented and justified* (determinism); the others are accidental.
5. **`media-ledger.ts`/`stock-image.ts` welded to the video-row `Scene`** instead of `AssetRecord` — provenance for studio-surface assets is second-class.
6. **Director's plan/render mismatch** (M0 audit) — the shot plan describes cutting that the compositor cannot perform; the S168 vocabulary is typed but not fully wired to a compiler.
7. **Per-engine quality criteria missing where it matters** — whiteboard/graphics have real quality gates; classic/story/slides AI halves are honestly NOT VERIFIED; advertisement/podcast have nothing to gate.

---

## 9. Missing capabilities vs the master prompt

| Master-prompt capability | Status |
|---|---|
| Engine registry with capability declarations + versioning | **Partial** — `LANE_CONTRACTS` has queue kinds, QC profiles, golden MP4s, benchmark lists; no capability matrix, no version field, no per-engine quality-criteria contract |
| Explainable engine recommendation (Director) | **Missing** — profiles are chosen per-video by hand; no recommendation API exists |
| Supervisory loop (monitor → evaluate → targeted corrections) | **Missing** — critic reports only; scene-revisions machinery exists to receive targeted repairs |
| Advertisement engine | **Missing** (playbook fragments only) |
| Podcast engine | **Missing** (profile fragments only) |
| Documentary-grade research/evidence workflow owned by an engine | **Partial** — research/stock/references are platform-wide, not documentary-owned |
| Native character animation beyond the 2D rig (lip-sync phonemes, expression rigging) | **Partial** — honest narration-sync only |
| Universal scene model | **Exists** (S169) with the correct design stance (envelope over lane docs) |
| Per-engine workspaces | **Partial** — whiteboard/graphics/character have dedicated panels; documentary/ad/podcast/presentation have none |

---

## 10. Migration risks

1. **Regression surface is large but instrumented:** 93-step check chain + CI jobs (governance release gate with committed receipts, PG migrations + wedge recovery, clean-clone bootstrap, docker topology walk, e2e incl. isolation/CSP/integrity, money-path coverage floor). Every phase must keep all of these green — the repo's own history (CI receipt-vs-reality drift closed at `735b69a4`) proves the chain is only as strong as its wiring.
2. **The `Video` row is production data.** Adding a lane column must be additive-with-backfill (derive from `(format, renderMode)`, leave `story`+`kenburns` rows explicitly labeled `story` only after human-auditable backfill logic), never a destructive rewrite.
3. **Golden/benchmark receipts are load-bearing contracts.** Any renderer change re-runs goldens; the e2 resvg lane exists precisely because determinism was worth a second stack — do not "converge" it away without a new ADR.
4. **TS7/eslint blocker:** issue #47 (open) — typescript@7.0.2 cannot coexist with typescript-eslint 8.75.x peer range (`TS <6.1.0`). Toolchain work is blocked upstream; do not couple engine work to it.
5. **Model-quality verification requires live providers.** The AI halves marked NOT VERIFIED stay NOT VERIFIED until provider-gated runs are possible (cost decision per master prompt §13.8).

---

## 11. Acceptance-gate readiness (master prompt §15)

| Gate | Verdict | Evidence |
|---|---|---|
| **A — Independence** | **PARTIAL** | whiteboard/graphics/character-rig/slides own planners+renderers; classic/story share a compositor by declared contract (`lane-contracts.ts`); ad/podcast/islamic are overlays |
| **B — Reuse** | **STRONG** | queue, storage+quota, providers, budget, upload walls, tenant-db, canonical, audio receipts, planner seam — all genuinely shared, all battery-pinned |
| **C — Interoperability** | **PARTIAL** | strong emission seam (tracks → composition-plan → one substrate, `s170-offline-compile.mts`); weak edit-back seam (whiteboard timeline edits never re-enter the universal doc) |
| **D — Director intelligence** | **PARTIAL** | 8 profiles + S168 closed vocabulary + gated shot pass; no capability-aware recommendation, no supervisory loop |
| **E — Backward compatibility** | **STRONG** | golden MP4s per lane, parity batteries, additive-only migrations (44), ADR 0001/0002/0003 (`docs/decisions/`), `/`-canonical law |
| **F — Security** | **STRONG** | §6 preserve-list all battery-pinned; CI security jobs green at audit HEAD |
| **G — Testability** | **PARTIAL** | whiteboard 27 batteries + hand gate + blind review; graphics 685-pin battery; classic/story/slides deterministic halves pinned, AI halves honestly NOT VERIFIED; ad/podcast ungated |
| **H — Extensibility** | **MEDIUM** | one registry object with drift battery — but new-engine touchpoints (planners/index, queue-handlers, render-lane, studio UI, heavy-cap lists) are hand-wired, not declared |

## 12. Phase-0 conclusion

The master prompt's premise ("different video types must think, plan and produce differently, sharing carefully designed technical execution") is **already half-true in production code**: four engines think differently today; execution sharing is disciplined and battery-pinned; the gaps are identity persistence, two surfaces, the edit-back seam, the Director's supervisory intelligence, and two missing engines (advertisement, podcast). The smallest safe implementation sequence that closes exactly these gaps — and nothing else — is specified in `docs/architecture/multi-engine-production-roadmap.md` and awaits approval before any implementation begins.
