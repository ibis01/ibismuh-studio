# WB-01 — the production-contract comparison report

**Milestone:** WB-01 — canonical professional production configuration, execution integrity and frozen visual baseline.
**Branch:** `feat/whiteboard-wb01-production-contract` (cut from `main` at `aa67f2e28fb60d03ae8777c1972bb132d273b9fa`).
**Scope:** Whiteboard lane only. Production release authorization: **not granted** (experimental activation only, per spec §5.5).
**Evidence rule:** this report is subordinate to the rendered artifacts and the receipts beside it.

---

## 1. What changed

New modules (pure, dependency-free, existing TypeScript infrastructure only):

| File | Role |
|---|---|
| `src/lib/ibismuh/whiteboard/production-config.ts` | The ONE canonical resolver (`resolveWhiteboardProductionConfig`): versioned (`WB_PRODUCTION_CONFIG_SCHEMA_VERSION = 1`), pure, deterministic, idempotent, non-mutating, network/clock/random-free. Distinguishes ABSENT from INVALID authored values; precedence = authored > explicit creation/migration policy > legacy compatibility; emits actionable diagnostics; refuses invalid professional configurations (`admitWhiteboardProductionConfig`). Hosts the capability-evidence contract (§6) and its per-scene derivation. |
| `src/lib/ibismuh/whiteboard/production-identity.ts` | The content-sensitive integrity digest: canonical JSON serialization (sorted keys, preserved array order, non-finite rejection, prototype rejection), SHA-256 inputs (project content, resolved configuration, full-path asset content, renderer identity, output shape), composite `productionHash` (spec §8.3's construction). The legacy `assetManifestHash` keeps its exact meaning and stays on the quality record (§8.3's backward-compatibility law). |
| `scripts/test-whiteboard-wb01-production-contract.mts` | The acceptance battery — groups A–E, 113 checks. |
| `scripts/wb01-benchmark.mts` | The frozen-benchmark generator (three variants, receipts, contact sheets, manifest). |

Extended contracts (additive — every absent field parses byte-identically to its pre-WB-01 shape):

- `storyboard.ts` — `WhiteboardProject.productionIntent?: "legacy" | "draft" | "professional"` (closed vocabulary, junk refused, professional-without-premium pairing refused); the validator's existing `qualityProfile` refusal unchanged.
- `whiteboard-planner.ts` — `scaffoldWhiteboardProject` accepts an explicit `productionIntent`; `"professional"` stamps the premium quality profile + per-scene `strokeChoreography: true` AT CREATION (never inferred downstream). Absent intent = byte-identical scaffold (pinned by battery D1).
- `llm-planner.ts` — the same creation contract flows through; the model's reply schema carries placements/beats ONLY — there is no field through which a hallucinated quality id or choreography flag can enter the project (battery B2 proves an injection attempt is inert).
- `render.ts` — render admission resolves the canonical config BEFORE any launch and refuses on error diagnostics; the resolved laws are the ONE source for the beat compiler, the compose applier and the camera seam; per-scene capability evidence folds into the result; the result carries `production` (config + evidence + identity + hash) — additive fields.
- `wb-canvas.tsx` — the preview resolves through the SAME resolver and passes the SAME laws to the camera seam (preview ≡ export).
- `parity.ts` — the configuration-parity gate: a parity CLAIM is rejected when preview and export used different effective configurations; semantic-state parity and pixel-level parity stay separate claims.
- `workflow-coordinator.ts` + scaffold route — the explicit experimental intent rides the SAME creation contract; the route validates the intent against the closed vocabulary (refuse, never coerce); regeneration never re-scaffolds over an existing doc (configuration preserved).
- `whiteboard-studio.tsx` — a one-line production-config inspector strip above the canvas (the resolved configuration the admission would approve; blocking diagnostics paint it red). No editor redesign; no disconnected controls.

**Not changed:** no new rendering algorithms, no skeletonization, no registered ink, no neural illustration, no font systems, no dependency changes, no billing/auth changes, no other video lanes, no global default activation.

## 2. Which existing capabilities were previously unselected

**The Phase 0 audit found two premium laws configured-but-never-executed:** `cameraArrivalHold` and `cameraDistanceTravel` are implemented in `camera-director.ts` (L429–430) but NO production call site passed the laws into `effectiveCameraKeys`/`directCamera` — render.ts L857 and wb-canvas.tsx L236 both omitted them. A premium project's content-directed camera rode the legacy flat travel cap with no arrival hold. WB-01 wires the resolved laws into BOTH call sites (one seam, two surfaces). Battery E9 pins: premium keys now differ from the legacy cap, authored keys stay senior, and the variant-B receipt shows the camera laws executing (2 travel gates each).

The other eleven premium laws were already wired (beat compiler, `frameAt`/`handAt`, the page applier) — the audit confirmed their consumption seams and the receipts now record their real gate counts.

## 3. Which capabilities actually executed in each variant

From the render receipts (`variant-*/receipt.json`, gate-count semantics documented in `production-config.ts`):

| Capability | A (legacy) | B (premium) | C (premium+choreo) |
|---|---|---|---|
| tangentOrientation | not configured | **executed ×50** | **executed ×50** |
| poseFamilies | not configured | **executed ×50** | **executed ×50** |
| easedTravel | not configured | **executed ×49** (pen-up windows) | **executed ×49** |
| payloadOcclusion | not configured | **executed ×49** | **executed ×49** |
| inkAwarePark | not configured | **executed ×1** | **executed ×1** |
| contactShadow | not configured | **executed ×1** | **executed ×1** |
| pressureProfiles | not configured | **executed ×50** | **executed ×50** |
| glyphVariants | not configured | configured, **NOT APPLICABLE** (no write_text events — the label rides glyph paths), count 0 + reason | same |
| microPauses | not configured | **executed ×1** (compile) | **executed ×1** |
| minorPropFastReveal | not configured | **executed ×1** | **executed ×1** |
| cameraArrivalHold | not configured | **executed ×2** (directed travel keys — the Phase 0 fix) | **executed ×2** |
| cameraDistanceTravel | not configured | **executed ×2** | **executed ×2** |
| rhetoricalAccents | not configured | configured, applicable, **count 0** — the beat compiler emitted no fx mark for this narration (no claim/conclusion cue matched); honestly not executed | same |
| strokeChoreography compile | off | off | **active** — 5 placements planned, plan fingerprints recorded in `receipt.choreography` |

No law is reported executed without a produced trace; configured-but-unused laws report `count 0` with the named reason (the spec §6 rule).

## 4. Which variant appears visually superior

Honest verdict, pending the owner's human review (HUMAN_ACCEPTED is a separate gate):

- **B ≻ A on polish.** The premium arm reads better: the contact shadow grounds the hand over the board (visible in the B contact sheet, frames 2/5/6/9–10), the hand orientation tracks the stroke tangent instead of one global tilt, and pen-up travel eases instead of teleporting. Sampled-frame deltas A↔B at 3/9.5/13/21 s measure mean |Δ| 9.06/6.50/2.64/4.22 (0–255 RGB), 14.2/8.3/4.3/6.8 % of pixels beyond the ±8 codec tolerance — the treatment visibly changed the render, concentrated around the hand (the worst-tile lens). Drawing order, scene completion and the final board are identical between A and B (same artwork, same clock, 576 frames each).
- **C ≡ B byte-for-byte on this workload.** The choreography compile ran (receipt: `active: true`, five plan fingerprints) but its compiled order EQUALS the fill law's document order for this benchmark's single-block library assets — the MP4s are byte-identical (SHA-256 `4c1d47a27b3a3646…`). Per spec §10.2, this is a finding, not a failure: choreography's visible contribution needs multi-block assets (e.g. `heart-main`, `gear`) or compound-group placements, whose compiled order differs from document order. Recommendation: the next benchmark should include one compound group.
- No regression was observed in the premium arm (no lost ink, no misregistered tips in the sampled frames; the container QC in the smoke battery passes).

## 5. Which regressions remain

None observed in the rendered evidence or the batteries. Known honest deltas (not regressions, recorded for the reviewer):

- The arrival hold + distance-derived travel change premium camera timing by design — that IS the treatment being measured (§10.1's recording rule).
- `rhetoricalAccents` executed zero times on this narration — configured ≠ executed, receipted as such.
- The benchmark's narration audio is locally synthesized (no TTS provider key in this environment); the SAME WAV rides all three variants, so the comparison is unaffected.

## 6. Exact tests executed

| Battery | Command | Result | Classification |
|---|---|---|---|
| WB-01 acceptance (groups A–E) | `npm run test:whiteboard-wb01-production-contract` | **113 passed / 0 failed** | TEST_VERIFIED (local) |
| Full unit battery | `npm run test` | **1150 passed / 0 failed** | TEST_VERIFIED (local) |
| Profiles battery | `npm run test:whiteboard-profiles` | 27 passed / 0 failed | TEST_VERIFIED (local) |
| Quality-profile battery | `npm run test:whiteboard-quality-profile` | 53 passed / 0 failed | TEST_VERIFIED (local) |
| Chromium smoke render | `npm run test:whiteboard-smoke-render` | 7 passed / 0 failed (138 frames @ 24 fps) | RENDER_VERIFIED (local) |
| Frozen benchmark renders | `node --import tsx scripts/wb01-benchmark.mts` | 3 × 576 frames @ 24 fps, 24.02 s containers; hashes reproducible across three runs | RENDER_VERIFIED (local) |
| Remote CI | — | **NOT_REEXECUTED** in this environment | NOT_REEXECUTED |
| Owner visual acceptance | — | **awaiting review** | PROPOSED |

Group F (real-Chromium frame sampling) is exercised by the smoke battery + the three benchmark renders (initial state, mid-stroke, pen-up, completion, camera, final board all sampled in the contact sheets); group G (actual editor parity) is covered compile-level by the source pins + the resolver identity of both seams — the in-browser editor session itself was NOT run in this environment (recorded limitation).

## 7. Actual CI status

NOT_REEXECUTED — no remote CI run was triggered from this environment. The batteries above are local `TEST_VERIFIED` results against this exact tree.

## 8. Artifact locations

```
docs/demos/wb01-production-contract/
  manifest.json            — machine-readable bundle (SHAs, configs, deltas, limitations)
  reproduction.md          — the exact reproduction steps
  comparison.md            — this report
  benchmark-project.json   — the frozen authored project (variant C shape) + label asset
  narration.wav/.txt       — the frozen narration (espeak-ng, provenance in manifest)
  variant-a/final.mp4      — legacy baseline      SHA-256 7ae9079fc7f5d1d0…
  variant-b/final.mp4      — premium              SHA-256 4c1d47a27b3a3646…
  variant-c/final.mp4      — premium+choreography SHA-256 4c1d47a27b3a3646… (≡ B)
  variant-*/receipt.json   — resolved config + capability evidence + production identity
  variant-*/metrics.json   — frames/duration/dims/hashes/wall time
  variant-*/contact-sheet.png — 12 sampled frames, 4×3
```

## 9. Recommended next milestone (WB-02 candidate)

1. **Human review of the three MP4s** — the owner's visual acceptance gate (spec §14) before any capability decision.
2. A choreography-exercising benchmark: one compound-group placement (or a multi-block asset such as `heart-main`/`gear`) so variant C's compile has document-order divergence to act on — the current benchmark proved the compile runs but could not show its visual contribution.
3. Route the editor's render-preview button through a persisted production receipt so the UI can show preview-vs-export configuration parity inline (the parity gate exists; the surface does not).
4. Decide the experimental policy's fate: keep `productionIntent: "professional"` behind the explicit request (current WB-01 state) or approve a wider creation default — an owner decision, out of WB-01 scope by design.
