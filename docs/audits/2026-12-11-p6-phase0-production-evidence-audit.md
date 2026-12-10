# P6 Phase 0 — Current-State Audit: From Architecture Repair to Production Evidence

- **Date:** 2026-12-11
- **Status:** AUDIT ONLY — no product code modified. This document is the approval gate required by the P6 prompt. All subsequent phases wait for explicit approval.
- **Exact current remote HEAD:** `b3500fe8` (`097ebac`-recovery incident below — the reported baseline is the commit actually used: **local HEAD == origin/main == `b3500fe8`**, verified by fresh clone).
- **Registered lanes (discovered from the live registry, not from the prompt):** `classic, story, whiteboard, graphics2d, character, slides, advertisement, podcast` — `LANE_ORDER` in `src/lib/ibismuh/lane-contracts.ts`, contract stamp **v3** (`fb3984cd…`).

---

## 0. Worktree state and the recovery incident (recorded honestly)

The sandbox recycle replaced the local clone directory with a foreign skeleton (single "Initial commit" `097ebac`, no remotes, no project tree). **No work was lost**: the remote was verified intact via the GitHub API (`origin/main == b3500fe8`, the close-out record commit, CI run `48628714315` green). Recovery: the stray skeleton was preserved at `/home/z/my-project/_stray-skeleton-backup/` (not deleted), the repository was re-cloned with a one-time token URL (origin URL reset to the clean form afterward), and the clone was verified: HEAD `b3500fe8`, clean tree, full history, `b3500fe8` is origin/main itself. Every test result below was produced by this fresh clone.

## 1. Per-lane execution seams (verified at source)

| Lane | Planner | Payload admission | Renderer | Preview | Queue | QC | Export |
|---|---|---|---|---|---|---|---|
| classic | `planners/index.ts` → `planClassic` (+ `planners/documentary.ts` evidence grading) | `lane-payload.ts` (bare shell legal, documentary grades) | kenburns compositor (`assemble.ts` family) | shared applier | `queue-handlers.ts` `runRenderJob` | `qc-engine.ts` image-lane lenses | `api/videos/[id]/export/route.ts` |
| story | `planStory` | bare shell legal | kenburns compositor | shared applier | `runRenderJob` | continuity + genre batteries | same export |
| whiteboard | `planWhiteboard` | per-scene valid ink (kernel path judge) | `whiteboard/render.ts` + `wb-page.ts` | iframe + `PreviewClock` + generation token | `runWhiteboardJob` (kernel-preflighted launch) | draw-coverage lenses + `wb-runtime-p0` + parity gate | same export |
| graphics2d | `planGraphics` | component-closed-kind law | `graphics/render.ts` | shared applier | `runGraphicsJob` (column-first admission) | design-system + s123 proof | same export |
| character | `planCharacter` | pose or declared `mode` | `characters/rig-*` (native rig; storyboard-fallback declared) | shared applier | character jobs | rig batteries | same export |
| slides | `planSlides` | slide beat + template whitelist | `slides.ts` / `slides-kinetic.ts` | shared applier | `runRenderJob` | deck-structure lenses | same export |
| advertisement | `advertisement/planner.ts` | headline copy + counter provenance law | GraphicsDoc → shared substrate | shared applier | `runGraphicsJob` | `test:advertisement-engine` (15 pins incl. real golden render) | same export |
| podcast | `podcast/planner.ts` | speaker-turn law; missing waveform = declaration | GraphicsDoc waveform → shared substrate | shared applier | `runGraphicsJob` | `test:podcast-engine` (13 pins incl. real golden render) | same export |

Shared infrastructure (neutral kernel, untouched by this audit): `render-kernel/{chromium,audio,text,svg,frame-clock,gates,llm}.ts`; queue leases with monotonic `leaseToken` + renewal (`queue.ts`); lane identity = persisted `Video.lane` column (ADR 0004); import-direction battery enforces the kernel/lane inversion.

## 2. Existing rendered samples and receipts (ffprobe-verified in this session)

| Artifact | Resolution | FPS | Codec | Duration | Location / status |
|---|---|---|---|---|---|
| classic golden | 1920×1080 | 30 | h264 | 8.9s | `scripts/golden/classic/` committed, harness-enforced |
| story golden | 1920×1080 | 30 | h264 | 14.8s | `scripts/golden/story/` committed |
| character golden | 480×270 | 24 | h264 | 3.0s | `scripts/golden/character/` committed |
| slides golden | 480×854 (9:16) | 24 | h264 | 6.0s | `scripts/golden/slides/` committed |
| whiteboard golden | 640×360 | 24 | h264 | 3.0s | `scripts/golden/s165/` committed, re-baselined at `884360c9` under the P5 hand law |
| graphics golden | 1920×1080 | 24 | h264 | 4.0s | `scripts/golden/s165/` committed |
| advertisement golden | 1920×1080 | 30 | h264 | 10.3s | `validation/advertisement/golden/` (gitignored; re-rendered by `test:advertisement-engine` — receipt in this sandbox, evidence exists in CI logs) |
| podcast golden | 1920×1080 | 30 | h264 | 12.9s | `validation/podcast/golden/` (same — `test:podcast-engine`) |
| studio explainer demo | 1920×1080 | 24 | h264 | 70.6s | `docs/demos/ibismuh-studio-explainer/` — **PRE-P5 artifact, receipt records no revision; superseded by the hand law, not acceptable as P6 acceptance evidence** |

Frame-rate law for the evidence framework (P6 Phase 1): 24 FPS is declared for whiteboard/graphics/character/slides, 30 FPS for classic/story/advertisement/podcast. The framework must record the lane's declared rate, never impose 30 universally. Aspect diversity is real (9:16 slides golden + 16:9 everything else + the recorded 1:1 parity receipts at `docs/baselines/phase0-parity-*.json`).

Receipts in-repo: `validation/wb-p5/*.json` (15 P0 fixture runs), `validation/wb-parity/wb-preview-parity-2026-12-10.json` (GATE GREEN, 30/30), `docs/baselines/mp7-lane-manifest-2026-11-28.json` (stamp v3), `docs/audits/2026-12-11-lane-program-shared-infra-record.md` (P0–P5 close-out).

## 3. Environment and provider requirements (this sandbox)

| Requirement | State | Consequence |
|---|---|---|
| Node + tsx + prisma client | present (postinstall run, client generated) | batteries runnable |
| Chromium (Playwright) | installed (`chromium-1255` + headless shell) | real-render batteries runnable |
| FFmpeg 7.1.5 | present at `/usr/bin/ffmpeg` | renders + QC runnable |
| `DATABASE_URL` | present, scheme `file:` (SQLite) | queue/integration batteries runnable locally |
| `IBISMUH_STUDIO_AUTH_SECRET` / `ENCRYPTION_KEY` | present in `.env` | route/security batteries runnable |
| **LLM provider API keys** | **ABSENT** (registry declares zai/openai/anthropic/gemini/nvidia/… BYOK; none configured) | **live-planner runs are `BLOCKED`**; evidence renders ride the zero-AI deterministic render path with committed/recorded plans — exactly the substrate the golden harness uses. Provider-gated qualityCriteria stay honestly un-measured. |
| TTS/voice providers | BYOK registry (`voice-router/executor`); the explainer demo used real TTS at some earlier revision | voice-bearing evidence needs either a configured key (`BLOCKED`) or the declared silent/recorded-fixture path used by the existing goldens |

## 4. Known defects (consolidated at `b3500fe8`)

1. Whiteboard: preview's first paint after a document swap shows a clean board briefly before setup (declared transient, improvement over pre-P5).
2. Whiteboard: hand ENTRY at t=0 is the designed scene-open receipt (pinned plan-DOM agreement, not absence).
3. Whiteboard: the P5 **human visual review checklist is unfilled** — no `HUMAN REVIEWED` status exists anywhere in the repo.
4. Manifest drift: `mp7-lane-manifest` records benchmark/golden gaps for advertisement + podcast **even though both batteries render real goldens** (their registry `benchmarkScripts`/golden paths are not declared into the manifest corpus) — the manifest under-reports reality; consolidation is P6 Phase 4 item 1–2.
5. Parity: measured ONLY for whiteboard; `NOT VERIFIED` for the other 7 lanes (where applicable).
6. Character golden is 480×270 @ 3s — a smoke-scale fixture, not a production-shaped sample.
7. `od/h` derived-stroke opacity classes ride unchanged (declared P5 limitation).
8. The mp7 manifest's character golden entry is duplicated (cosmetic manifest bug).

## 5. Missing end-to-end evidence (the P6 gap list)

- No whiteboard 30–60s acceptance render under the NEW (P5) hand law; no 90–120s flagship.
- No intended-lane production-shaped sample committed under `docs/demos/p6-production-evidence/<lane>/` for ANY lane (the required P6 package shape).
- No agent-inspection records (frame extraction + motion/audio inspection) for any lane's current revision.
- No parity evidence beyond whiteboard.
- Provider-gated criteria (classic narrative-coherence, story ai-painted-art, character rig-provider, slides progressive-reveal) — un-measured, needs a key/cost decision (BLOCKED, honestly).
- No user-facing journey walkthrough recorded at the current revision.

## 6. Test baseline at `b3500fe8` (exact results, this session)

| Command | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npm test` (full unit suite) | **1150 passed, 0 failed** |
| `npm run test:import-direction` | 6/6 |
| `npm run test:lane-column-precedence` | 12/12 |
| `npm run test:lane-payload` | 27/27 |
| `npm run test:planner-refusal` | 10/10 |
| `npm run test:whiteboard-runtime-p0` (real Chromium) | 17/17 |
| `node --import tsx scripts/s87-acceptance-battery.mts --only=D` (real Chromium+FFmpeg) | ALL GREEN 46/46 (97.4s) |
| `node --import tsx scripts/wb-preview-parity.mts` | GATE GREEN — 30/30 in codec band |
| `npm run test:advertisement-engine` (incl. real golden render) | 15/15 |
| `npm run test:podcast-engine` (incl. real golden render) | 13/13 |

Nothing BLOCKED at baseline: every required battery ran (chromium + ffmpeg + SQLite all present). BLOCKED applies to live-provider work only.

## 7. THE MATRIX

| Lane | Intended workflow | Current implementation | Existing sample | Technical QA | Visual QA | Parity | Provider/fallback status | Next action |
|---|---|---|---|---|---|---|---|---|
| whiteboard | narrated hand-drawn explainer | FULL: planner→payload→renderer→preview→queue→QC→export, P5 runtime laws | 3s committed golden @640×360/24 + PRE-P5 70s demo (superseded) | 17/17 P0 + 46/46 harness + parity 30/30 | checklist EXISTS, unfilled | MEASURED (preview≡export) | zero-AI deterministic; live LLM/TTS BLOCKED (no keys) | **P2A gaps → 2B short acceptance render → 2C human review → 2D flagship** |
| graphics2d | component-animated motion graphics | FULL seams | 4s committed golden @1080p/24 | s123 proof + design-system batteries | none recorded | NOT VERIFIED | zero-AI; live BLOCKED | P3 sample ("solar power") + parity |
| classic | narration-led documentary (kenburns) | FULL seams + documentary evidence grading | 8.9s committed golden @1080p/30 | benchmark + compositor arm | none recorded | NOT VERIFIED | narrative-coherence provider-gated | P3 sample ("AI everyday life") + declared limitation |
| story | narrative kenburns | FULL seams | 14.8s committed golden @1080p/30 | continuity + genre batteries | none recorded | NOT VERIFIED | ai-painted-art provider-gated | P3 sample (original short story), label kenburns honestly |
| character | rig-animated educational scene | rig batteries native; storyboard-fallback declared | 3s committed golden @270p/24 (smoke scale) | rig/k1 batteries | none recorded | NOT VERIFIED | provider path needs decision; fallback is DECLARED | P3 sample; record native-vs-fallback honestly |
| slides | progressive deck presentation | FULL seams | 6s committed golden @480×854/24 | benchmark battery | none recorded | NOT VERIFIED | progressive-reveal provider-gated | P3 sample ("renewable energy") + declared limitation |
| advertisement | spotlight ad grammar, counter-provenance | FULL seams + engine battery | 10.3s real golden @1080p/30 (validation/, gitignored) | 15/15 battery | none recorded | NOT VERIFIED | zero-AI by law (no invented claims) | **manifest consolidation** (P4.1) + P3 sample |
| podcast | speaker-turn waveform show | FULL seams + engine battery | 12.9s real golden @1080p/30 (validation/, gitignored) | 13/13 battery | none recorded | NOT VERIFIED | waveform honesty law (absent WAV = declared) | **manifest consolidation** (P4.2) + P3 sample |

## 8. Estimated implementation scope (P6 phases 1–6)

| Phase | Scope | Complexity | Main proposed files (extend, not parallel) |
|---|---|---|---|
| 1 — evidence framework | evidence-receipt schema + per-sample dir convention + shared technical-QC checker (ffprobe facts: media validity, dims, fps, duration, codecs, audio behavior, black/corrupt-frame scan) | M | new `src/lib/ibismuh/evidence/receipt.ts` + `scripts/evidence-techqa.mts`; extend `phase7-lane-manifest.mts` consumer |
| 2A — whiteboard runtime gaps | overlay generation-race test; fixture env doc (ALREADY prisma-free — verified: `wb-runtime-p0.mts` imports no prisma/DB); first-paint transition review | S | `scripts/wb-runtime-p0.mts`, `wb-canvas.tsx` (only if a real overlay race exists) |
| 2B/2C — short acceptance | 30–60s whiteboard explainer ("web request travel"), render + QA package + human checklist fill | M–L | new `docs/demos/p6-production-evidence/whiteboard/*`; render rides `wb:studio-explainer` precedent |
| 2D — flagship | 90–120s flagship after 2C passes | L | same package |
| 3 — one sample per lane | 7 lanes × (brief→plan→admission→render→export→techQA→frames→inspection→receipt) | L total | `docs/demos/p6-production-evidence/<lane>/*`; ride existing benchmark scripts as render drivers |
| 4 — parity/manifest consolidation | ad/podcast manifest entries; parity where applicable (documented tolerances) | M | `phase7-lane-manifest.mts`, registry `benchmarkScripts` fields, per-lane parity scripts |
| 5 — Director/composition verification | existing seams only; identity survival through queue/retry/export | S–M | `scripts/test-lane-column-precedence.mts` extension |
| 6 — journey verification | live route walkthrough (create→lane→brief→plan→render→preview→export) | M | needs running app + SQLite; no code change expected |

**Smallest safe change sequence:** Phase 1 framework first (pure additive), then 2A (test-only), then 2B render (no product-code change expected — the engine seams are complete), then 2C human gate, then everything else one lane at a time. Zero changes to: auth, tenant isolation, queue/lease/billing, upload validation, kernel architecture, renderer cores, payload admission.

## 9. Stop gate

Per the P6 prompt: **implementation waits for explicit approval.** The next artifact after approval is the Phase 1 evidence framework + the Phase 2A whiteboard runtime gap closure, then the Phase 2B short acceptance render.
