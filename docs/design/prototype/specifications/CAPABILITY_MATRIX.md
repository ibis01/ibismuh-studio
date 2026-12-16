# Capability Matrix — Ibismuh Cinematic Studio Prototype vs Engineering HEAD

> **Inspected branch:** `integration/wb-complete-engine` @ `6c9c98651fbc74874ba64cd3d143133d8cde8781`
> **Inspection date:** 2026-12-16
> **Inspection mode:** read-only. No production source, schemas, APIs or dependencies were modified.
> **Prototype branch:** `design/ux-01-cinematic-studio`
> **Replaces:** the prior capability matrix dated 2026-12-16 against `6c9c986` that conflated module presence with production activation. This version distinguishes **module presence · integration · production activation · executed validation · independent acceptance**.
> **Amended (UX-02-FI-A, 2026-12-16):** appended §7 — the canonical EIGHT-lane production registry (adds `advertisement` and `podcast`), with explicit production-source vs prototype-registry provenance. §1–§6 are unchanged and remain pinned to `6c9c986`.

## 1. The five-way distinction (correction of the prior matrix)

The prior matrix classified capabilities as "Supported / Partially supported / Proposed / Unverified" without separating these five independent questions. They are now distinct:

| Question | What it asks |
|---|---|
| **Module presence** | Does the source file exist on the inspected branch? |
| **Integration** | Is the module imported by another `src/` module that runs in production? |
| **Production activation** | Does the module's code path actually execute on the production render path (or the editor preview path) at the default quality profile? Or is it behind a flag / experimental opt-in / harness-only? |
| **Executed validation** | Does the module have a test script, benchmark or acceptance battery that runs and pins its behavior? |
| **Independent acceptance** | Has an independent reviewer signed off on the module's production activation? (Out of scope for this matrix — recorded as "not verified by this audit".) |

A module can be **present + integrated** without being **production-activated** (e.g. `canonical-thinning.ts` — experimental opt-in). A module can be **production-activated** without being **independently validated by an in-file test path** (e.g. `production-config.ts`). A module can be **present + production-activated** while a sub-feature stays **NOT AUTHORIZED** (e.g. `registered-ink.ts`'s rendering mode).

## 2. Per-module findings (commit-pinned)

Every SHA below is the blob SHA of the file at the inspected commit `6c9c986`. Every line/section reference is into that pinned blob.

### 2.1 `schedule-capacity.ts`
- **Blob SHA:** `53e78092b90fbe6f5fdf929b17e475a0eb05ae84`
- **Path:** `src/lib/ibismuh/whiteboard/schedule-capacity.ts` (842 lines)
- **Module purpose (header L1–L17):** the CAPACITY-AWARE SEMANTIC DRAWING SCHEDULER (WB-03B-S). A planning-stage extension of the beat scheduler that **measures per-guide draw-span capacity and negotiates it against narration windows**.
- **Critical correction — drawing capacity ≠ server-job concurrency:** this module measures **draw-span (drawing-time) capacity per guide, per scene, per beat-window**. It is NOT server-job concurrency across jobs. There is no notion of a cross-job or per-frame concurrency budget anywhere in the file. Defining evidence: header L13–L17 ("the underlying constraint is CAPACITY: the draw span cannot host the certified ink mass at the law's own speeds"); `GuideCapacity` type L87–L112 (`arcLengthUnits`, `screenLengthPx`, `naturalMs`, `minFeasibleMs` — all traversal time, not job slots); `auditSchedule` L428 audits ONE scene's draw event list; `negotiateWindow` L650 operates on ONE beat's window.
- **Module presence:** YES
- **Integration:** YES — imported by `beat-plan.ts` L81–L90.
- **Production activation:** CONDITIONAL — the capacity branch in `beat-plan.ts` runs only when `laws?.capacityAwareScheduling === true && laws.naturalVelocity === true` (beat-plan.ts L886, L1182). The `capacityAwareScheduling` law defaults to `false` in the baseline quality profile (`quality-profile.ts` L178) and is `true` only in premium profiles (L299, L315). `render.ts` L944 calls `beatSceneEvents` with `resolveQualityLaws(project.qualityProfile)`, so a project on a premium profile rides this scheduler on the production render path; a legacy project compiles byte-for-byte without it.
- **Executed validation:** NO in-file test path. The header references "the WB-03B-R receipt" and "the §6 contract" but does not name a `scripts/test-*` path.
- **Independent acceptance:** NOT VERIFIED by this audit.

### 2.2 `beat-plan.ts`
- **Blob SHA:** `29c3eaa9b5dbe5901388a9001eedba54b92b8667`
- **Path:** `src/lib/ibismuh/whiteboard/beat-plan.ts` (1399 lines)
- **Module purpose:** the W2 semantic beat compiler — derives narration-sentence "beats" and compiles them into `AnimationEvent`s scheduled against the narration windows.
- **Module presence:** YES
- **Integration:** YES — consumed by `render.ts` (`beatSceneEvents`, L68/L944); consumed by `camera-director.ts` (`planBeats`, L22/L264).
- **Production activation:** YES — unconditionally on the production render path (render.ts L944). The capacity branch is law-gated (L886/L1182); the legacy fill law (`scheduleScene`) runs byte-identically otherwise.
- **Executed validation:** NO in-file test path. Header L1262 states "the ONE entry the capacity-aware renderer, the capacity-aware preview and the benchmark receipts share — preview ≡ export by construction."
- **Independent acceptance:** NOT VERIFIED by this audit.

### 2.3 `production-config.ts`
- **Blob SHA:** `fc1dbdfbc9e5e6964cab808b8e375a7f06cc4ab1`
- **Path:** `src/lib/ibismuh/whiteboard/production-config.ts` (584 lines)
- **Module purpose (header L1–L10):** WB-01 — the ONE canonical resolver that answers "which production configuration will actually execute?" from a stored project.
- **Module presence:** YES
- **Integration:** YES — imported by `render.ts` L87–L94, `production-identity.ts` L37, `parity.ts` L15 (type-only).
- **Production activation:** YES — render.ts L723–L724 resolves the config; L725–L728 refuses the render if `admitWhiteboardProductionConfig` returns `!ok`. `capabilityEvidenceForScene` is called per-scene at render.ts L965–L967 and folded into the receipt at L1313.
- **Executed validation:** NO in-file test path. (The full unit battery `scripts/test-whiteboard-wb01-production-contract.mts` is mentioned in the WB-01 commit message but is not named inside this file.)
- **Independent acceptance:** NOT VERIFIED by this audit.

### 2.4 `production-identity.ts`
- **Blob SHA:** `22fee6a6445554f489e7b91c00df0a8c5fd5872f`
- **Path:** `src/lib/ibismuh/whiteboard/production-identity.ts` (273 lines)
- **Module purpose (header L1–L14):** WB-01 §8 — the versioned, content-sensitive SHA-256 production-identity digest (project + resolved config + asset content + renderer identity).
- **Module presence:** YES
- **Integration:** YES — imported by `render.ts` L95–L100.
- **Production activation:** YES — render.ts builds the production identity rows for the receipt (L731–L748 asset rows; the identity is computed for the `WhiteboardProductionReceipt`).
- **Executed validation:** NO in-file test path. Header L231 references "byte-identical identity (the battery pins it)".
- **Independent acceptance:** NOT VERIFIED by this audit.

### 2.5 `canonical-thinning.ts`
- **Blob SHA:** `efe53ee046f77aff2515db384e52c739cf4ccabe`
- **Path:** `src/lib/ibismuh/whiteboard/canonical-thinning.ts` (443 lines)
- **Module purpose (header L7–L8):** WB-02A — the EXPERIMENTAL canonical thinning engine (Zhang–Suen + Guo–Hall), lookup-table driven.
- **Critical correction:** the prior matrix marked this as "integrated". Integration is **conditional** — it is imported ONLY by `trace-experimental.ts` L53. The production default stays `trace.ts`'s `skeletonize()`. This module is **opt-in only (spec §9, §18.3)**.
- **Module presence:** YES
- **Integration:** YES (only by `trace-experimental.ts` L53)
- **Production activation:** **NO** — experimental, opt-in. Not imported by `render.ts`, `wb-page.ts`, or any route handler.
- **Executed validation:** YES — `scripts/test-whiteboard-wb02a-thinning.mts` (referenced at L114).
- **Independent acceptance:** NOT VERIFIED by this audit.

### 2.6 `trace.ts`
- **Blob SHA:** `ee5bd5d8c4a2da1f559939bca42961f0ffb1217e`
- **Path:** `src/lib/ibismuh/whiteboard/trace.ts` (1174 lines)
- **Module purpose (header L1–L18):** P0 — the raster-to-stroke TRACING CORE.
- **Module presence:** YES
- **Integration:** YES — imported by `upload.ts` L23 and `trace-experimental.ts` L48.
- **Production activation:** YES — production-activated via the upload path (`upload.ts`), which is the asset-ingestion route for raster uploads. It is NOT on the per-frame render path (render.ts does not import trace.ts). The `refine` stage is default-OFF (header L13).
- **Executed validation:** NO in-file test path (the test path `scripts/test-whiteboard-trace.mts` is named in `trace-budget.ts`, not here).
- **Independent acceptance:** NOT VERIFIED by this audit.

### 2.7 `registered-ink.ts`
- **Blob SHA:** `9cc72ff4a4bdf052118faa81b5af6aef2519e4f0`
- **Path:** `src/lib/ibismuh/whiteboard/registered-ink.ts` (637 lines)
- **Module purpose (header L1–L4):** WB-03A — the representation, registration validation and reveal-model primitives for the registered-ink rendering capability. Defines `V = A · O · R` (L16).
- **Critical correction:** the prior matrix marked this as "integrated". This is correct for the **identity/meta functions** (`registeredInkIdentityRow`, `guideMetaFromAsset`) — they ARE imported by `render.ts` L103 and `production-identity.ts` L38. But the **registered-ink RENDERING MODE itself is "PRODUCTION ACTIVATION: NOT AUTHORIZED"** (L28–L30). Legacy assets never carry the `registeredInk` field and every code path is additive-absent (absent field ⇒ byte-identical `DIRECT_STROKE`). `CONTOUR_FILL` is "DECLARED but not implemented this milestone" (L45).
- **Module presence:** YES
- **Integration:** PARTIAL — identity/meta functions integrated (render.ts L103, production-identity.ts L38); rendering mode NOT AUTHORIZED.
- **Production activation:** PARTIAL — identity/meta on production path; rendering mode additive-absent (NOT AUTHORIZED).
- **Executed validation:** NO in-file test path. Header L26 references "the battery" generically.
- **Independent acceptance:** NOT VERIFIED by this audit.

### 2.8 `photo-hand-raster.ts`
- **Blob SHA:** `79b716c463a0a7c7d0b0010854624dd2d1d3479e`
- **Path:** `src/lib/ibismuh/whiteboard/photo-hand-raster.ts` (87 lines, ~592 KB — base64 PNG payload)
- **Module purpose (header L1–L7):** WB-03B-R WP1 — the PHOTOGRAPHIC hand artwork (style "photo"). Replaces the ART PIXELS for the photo style while the applier's tip-anchored follow math stays byte-identical.
- **Module presence:** YES
- **Integration:** YES — imported by `render.ts` L19 AND the editor preview `wb-canvas.tsx` L39.
- **Production activation:** YES — called unconditionally on BOTH paths (render.ts L591–L597 stamps every hand pose through `handPoseSvgFor`; wb-canvas.tsx L469–L474 mirrors). The raster swap is style-gated (`tags.includes("photo")` L85), not a flag.
- **Executed validation:** YES — `scripts/wb03br-hand-stage1.py` + `stage2.py` (referenced at L15); `docs/demos/wb03b-r-acceptance-closure/` provenance receipt (L9).
- **Independent acceptance:** NOT VERIFIED by this audit.

### 2.9 `photo-hand-art.ts`
- **Blob SHA:** `cf9f5634a52cf1778914b2925b93ea39b3a0ad09`
- **Path:** `src/lib/ibismuh/whiteboard/photo-hand-art.ts` (211 lines)
- **Module purpose (header L1–L12):** the PHOTO-REAL hand family DATA (style "photo", G3) — traced from original AI-generated studio photographs, fill-only SVG paths, every contact point registered at `HAND_TIP (70,150)`.
- **Critical correction (the m2 hand-mass-law question):** the prior matrix marked this as "partial support — not confirmed merged". This is incorrect. `photo-hand-art.ts` IS merged into the production render path via the asset library (`assets.ts` L19/L657 → `loadLibrary` at render.ts L715). It is NOT behind an experimental flag. It is the m2 "realistic hand mass law" vector family — the traced photo-real hand data — and it is production-activated as registered library data. The on-screen photographic PIXEL override for style "photo" is `photo-hand-raster.ts`, which is also production-activated and rides the same `handPoseSvgFor` selector on both render and preview.
- **Module presence:** YES
- **Integration:** YES — imported by `assets.ts` L19/L657 → reaches render via `loadLibrary` (render.ts L715).
- **Production activation:** YES — library-registered data at module init; not experimental.
- **Executed validation:** YES — `scripts/hand-vectorize.py` (referenced at L3).
- **Independent acceptance:** NOT VERIFIED by this audit.

### 2.10 `camera-director.ts`
- **Blob SHA:** `00f8b543fe690efc0a4f144441fcddf210056c03`
- **Path:** `src/lib/ibismuh/whiteboard/camera-director.ts` (688 lines)
- **Module purpose (header L1–L18):** W5 — the content-driven camera director. Derives focus rects from the beat plan, frames before each beat's first stroke, eased travel between rects, rest at every stroke onset.
- **Critical correction (camera laws definition):** the two camera laws `cameraArrivalHold` and `cameraDistanceTravel` are **defined in `quality-profile.ts`** (`WhiteboardQualityLaws`, L81/L84; default `false` L171–L172; `true` in premium profiles L211/L231–L232/L274–L275/L296–L297), NOT in camera-director.ts. camera-director.ts CONSUMES them from `opts.laws` (L433–L434). `CAMERA_POST_ARRIVAL_MS = 300` is the settle duration (L42/L433); `CAMERA_TRAVEL_MAX_MS = 1400` clamps the magnitude-derived travel (L431/L434).
- **Module presence:** YES
- **Integration:** YES — imported by `render.ts` L81 (`carryRectFor`, `effectiveCameraKeys`) AND by the editor preview `wb-canvas.tsx` L81/L260/L265.
- **Production activation:** YES — render.ts L949 calls `carryRectFor`; L959 calls `effectiveCameraKeys` with `laws: productionLaws`. wb-canvas.tsx L260/L265 mirrors. Both camera laws ride when the project's quality profile enables them.
- **Executed validation:** NO in-file test path. Header L21 references "the suite pins the double-run"; L508–L509 references "the proof script re-runs as receipts".
- **Independent acceptance:** NOT VERIFIED by this audit.

### 2.11 `parity.ts`
- **Blob SHA:** `62592f9dca8f384e59ee6e74a50c7040055355f1`
- **Path:** `src/lib/ibismuh/whiteboard/parity.ts` (299 lines)
- **Module purpose (header L1–L13):** P1-F — the preview-vs-final parity metric. PURE (no fs/browser/clock). Also WB-01 §7.10 — the configuration-parity gate.
- **Critical correction — shared frame execution ≠ pixel parity:** the prior matrix conflated "shared frame execution" with "pixel parity". This is incorrect. `parity.ts` keeps **configuration parity** and **pixel parity** DISTINCT (L196–L206: "a pixel comparison between surfaces that never ran the SAME resolved production configuration is not parity evidence … Semantic-state parity (the events, the clock, the choreography receipts) is DISTINCT from pixel-level parity (the buffers above) — a claim of one never implies the other"). The overall claim gate (`whiteboardParityEvidence`, L280–L298) requires BOTH the configuration gate (`compareWhiteboardProductionConfigurations`, L224) AND the pixel gate (`compareFrameRgb` L79 + `parityVerdict` L169) to pass. The pixel gate has three budgets (`PARITY_BUDGET`: `meanAbsDeltaMax:3`, `fracOverToleranceMax:0.06`, `tileOverFracMax:0.5`) plus a length-mismatch hard-fail (L80, L174). **Shared frame execution alone is NOT sufficient evidence of pixel parity** — both gates must pass.
- **Module presence:** YES
- **Integration:** PARTIAL — imported by NO `src/` file. Driven by the external harness `scripts/wb-preview-parity.mts` (named at L3 and render.ts L516 comment).
- **Production activation:** **NO** — not on the runtime render path. render.ts references it only in a comment (L515–L516). It is a production-grade metric module, but its execution is harness-driven.
- **Executed validation:** YES — `scripts/wb-preview-parity.mts` (L3); codec experiment documented at L23–L32.
- **Independent acceptance:** NOT VERIFIED by this audit.

### 2.12 `render.ts`
- **Blob SHA:** `6634dc4d39f6098f059082e110eebb4dacdbede9`
- **Path:** `src/lib/ibismuh/whiteboard/render.ts` (1327 lines)
- **Module purpose (header L1–L9):** S64 — the Whiteboard Engine renderer.
- **Module presence:** YES (this IS the production render entry)
- **Integration:** N/A — is the render entry
- **Production activation:** YES
- **Executed validation:** YES — `scripts/wb-preview-parity.mts` (referenced at L516).
- **Independent acceptance:** NOT VERIFIED by this audit.
- **Workflow stage coordination (execution order, render.ts internal):**
  1. VO pre-flight (L700–L706)
  2. Library load / WB-P3 ink floors (L715)
  3. **WB-01 render admission gate** (L723–L728) — `resolveWhiteboardProductionConfig` → `admitWhiteboardProductionConfig`; throws if `!ok`
  4. Production identity asset rows (L731–L748)
  5. Geometry build — capacity scheduler vocab (L749–L754)
  6. Frame estimate + budget wall (L755–L762)
  7. Voice anchors (L773)
  8. Contract clock + tracks (L792–L807)
  9. P5 typed preflight pair — `assertFfmpegAvailable` + `launchRenderBrowser` (L866–L867)
  10. Per-scene loop (L885+):
      a. P2B choreography preparation (L910–L913)
      b. **W2 beat schedule** — `beatSceneEvents` (L944)
      c. **G14 carry rect** — `carryRectFor` (L949)
      d. **G2 effective camera** — `effectiveCameraKeys` (L959) — cameraArrivalHold/cameraDistanceTravel ride here
      e. **Capability evidence** — `capabilityEvidenceForScene` (L965)
      f. P0 traced-remainder fade keys (L973)
      g. D6 drawing-genuineness receipt (L977)
      h. W6 carry plan — `resolveCarriedInk` (L986–L989)
      i. Compose + setup — `composeScene` (L1027) + `handPoseSvgFor` (L1035–L1057) — photo-hand-raster plug
      j. Per-frame apply + screenshot (L1016, L1083–L1085); page recycling every 240 frames (L1064)
      k. Scene encode — `runFfmpeg` (L407)
  11. Assembly — `assembleEngineFinal` (concat + music bed)
  12. Receipt — `aggregateWhiteboardCapabilityEvidence` (L1313) + production identity folded into `WhiteboardRenderResult`
- **Admission gate evidence (render.ts L716–L729):**
  ```ts
  const productionConfig = resolveWhiteboardProductionConfig(project);
  const productionAdmission = admitWhiteboardProductionConfig(productionConfig);
  if (!productionAdmission.ok) {
    throw new Error(
      `whiteboard render admission refused the production configuration — ${productionAdmission.errors.join(" · ")} (production-config.ts is the contract; fix the project in the Studio)`
    );
  }
  ```

## 3. Summary table — five-way status

| Module | Present | Integrated | Production-activated | Executed validation | Independent acceptance |
|---|---|---|---|---|---|
| schedule-capacity.ts | yes | yes (beat-plan L81–90) | conditional — `capacityAwareScheduling` law, default off; on in premium profiles | no in-file test path | not verified by this audit |
| beat-plan.ts | yes | yes (render.ts L68/L944; camera-director L22) | yes (unconditional render path) | no in-file test path | not verified by this audit |
| production-config.ts | yes | yes (render.ts L87–94; production-identity L37; parity L15) | yes (admission gate L723–728) | no in-file test path | not verified by this audit |
| production-identity.ts | yes | yes (render.ts L95–100) | yes (receipt) | no in-file test path | not verified by this audit |
| canonical-thinning.ts | yes | yes (only trace-experimental L53) | **NO** — experimental opt-in; prod default is trace.ts skeletonize() | yes — `scripts/test-whiteboard-wb02a-thinning.mts` | not verified by this audit |
| trace.ts | yes | yes (upload.ts L23; trace-experimental L48) | yes (upload path); refine stage default-off | no in-file test path | not verified by this audit |
| registered-ink.ts | yes | PARTIAL — identity/meta on path; rendering mode NOT AUTHORIZED (L28–30); additive-absent; CONTOUR_FILL not implemented (L45) | PARTIAL — identity/meta on path; rendering mode additive-absent | no in-file test path | not verified by this audit |
| photo-hand-raster.ts | yes | yes (render.ts L19; wb-canvas.tsx L39) | yes (both render + preview, style-gated) | yes — `scripts/wb03br-hand-stage1.py` | not verified by this audit |
| photo-hand-art.ts | yes | yes (assets.ts L19/L657 → loadLibrary) | yes (library-registered data, not experimental) | yes — `scripts/hand-vectorize.py` | not verified by this audit |
| camera-director.ts | yes | yes (render.ts L81/L949/L959; wb-canvas.tsx L81/L260/L265) | yes (both render + preview) | no in-file test path | not verified by this audit |
| parity.ts | yes | PARTIAL — imported by no src file; driven by `scripts/wb-preview-parity.mts` | **NO** (not on runtime render path; harness-driven) | yes — `scripts/wb-preview-parity.mts` | not verified by this audit |
| render.ts | yes | N/A (is the render entry) | yes | yes — `scripts/wb-preview-parity.mts` (referenced at L516) | not verified by this audit |

## 4. What changed since the prior matrix (2026-12-16 → this version)

| Capability | Prior matrix | Corrected status | Reason |
|---|---|---|---|
| Drawing capacity scheduling | "supported" (conflated with server-job concurrency) | **CONDITIONAL** — per-guide draw-span capacity; law-gated; default off | `schedule-capacity.ts` L13–L17, L886/L1182 |
| Canonical thinning | "integrated" | **NOT production-activated** — experimental opt-in | `canonical-thinning.ts` L7–L8; only imported by `trace-experimental.ts` |
| Registered ink | "integrated" | **PARTIAL** — identity/meta integrated; rendering mode NOT AUTHORIZED; CONTOUR_FILL not implemented | `registered-ink.ts` L28–L30, L45 |
| m2 hand-mass-law (realistic hand) | "partial — not confirmed merged" | **YES — production-activated** as library data (`photo-hand-art.ts`); on-screen pixel override is `photo-hand-raster.ts`, also production-activated | `assets.ts` L19/L657 → `loadLibrary` render.ts L715; `render.ts` L19/L591–L597; `wb-canvas.tsx` L39/L469–L474 |
| Parity | "supported" (conflated shared frame execution with pixel parity) | **NOT production-activated**; harness-driven; config parity and pixel parity kept DISTINCT | `parity.ts` L196–L206, L280–L298; no `src/` importer |
| Camera direction | "supported" | **YES — production-activated on BOTH render + preview paths**; camera laws defined in `quality-profile.ts` (not in camera-director.ts) | `camera-director.ts` L433–L434; `render.ts` L949/L959; `wb-canvas.tsx` L260/L265 |
| Workflow coordination | "supported" | **YES** — admission gate at L723–728; 12-stage execution sequence pinned (see §2.12) | `render.ts` L716–L729, L885+ |
| Preview/export parity | "supported" (conflated) | **DISTINCT** — config-parity gate and pixel-parity gate are separate; shared frame execution is NOT sufficient | `parity.ts` L196–L206 |

## 5. Prototype-to-engine mapping (UX-02 controls)

These controls in the prototype map to the engine capabilities inspected above. **Mapping is descriptive, not a claim of production wiring.**

| Prototype control (UX-02 page) | Engine module referenced | Module status |
|---|---|---|
| Render & Delivery Center → job admission | `production-config.ts` (`admitWhiteboardProductionConfig`) | production-activated |
| Render & Delivery Center → failure detail (asset gate) | `registered-ink.ts` (`validateRegisteredInkAsset`) | PARTIAL — rendering mode NOT AUTHORIZED; validation runs additive-absent |
| Render & Delivery Center → failure detail (provider 503) | (no whiteboard module — provider layer) | n/a |
| Project Overview → 7-stage pipeline | `render.ts` (workflow coordination, L885+) | production-activated |
| Project Overview → "Drawing studio" stage | `camera-director.ts` + `beat-plan.ts` + `photo-hand-raster.ts` | production-activated |
| Project Overview → "Review and quality control" stage | `parity.ts` (config + pixel gates) | **NOT production-activated** (harness-driven) |
| Settings → Default video | `production-config.ts` (resolver reads `project.fps`, `project.width`, `project.height`) | production-activated |
| Providers → "Render" category → Local Chromium | `render.ts` (`launchRenderBrowser`) | production-activated |
| Help → 7-stage walk-through | `render.ts` workflow stages | matches engine |
| Help → "Preview does not match the final render" troubleshooting | `parity.ts` | harness-driven |

## 6. Caveats

- The `cameraArrivalHold` / `cameraDistanceTravel` laws are defined in `quality-profile.ts` (outside the 12 inspected files). Their definition and defaults were verified by grep to make the camera-laws distinction precise; `quality-profile.ts` is not one of the 12 files and is not summarized here.
- The "executed validation" column reflects in-file references to test scripts. A "no in-file test path" entry does NOT mean the module is untested — it means the file itself does not name a test path. The WB-01 module, for example, is exercised by `scripts/test-whiteboard-wb01-production-contract.mts` (113 checks, named in the WB-01 commit message); that path is not referenced inside `production-config.ts` itself.
- The "independent acceptance" column is uniformly "not verified by this audit". This audit is read-only source inspection; it does not constitute owner sign-off.
- This matrix is grounded in the actual source at commit `6c9c98651fbc74874ba64cd3d143133d8cde8781`. Any later commit on `integration/wb-complete-engine` may invalidate specific line references; the blob SHAs in §2 are immutable.

## 7. The eight-lane production registry (added by UX-02-FI-A, 2026-12-16)

### 7.1 Source provenance — the two registries and their roles

| Registry | File | Role | Access mode |
|---|---|---|---|
| Production contract | `src/lib/ibismuh/lane-contracts.ts` (`LANE_ORDER`, `LANE_UI_META_BASE`, `LANE_CONTRACTS`, `LANE_CONTRACT_VERSION = 3`) | THE authoritative registry. Defines exactly EIGHT lanes. Inspected read-only at design-branch blob `a75e435e1a54611d0a77ada49121c73e09655934`. | read-only — never modified by this prototype |
| Prototype registry | `docs/design/prototype/js/ux-02-state.js` (`UxState.LANE_REGISTRY`) | The prototype's single source of truth, synchronized from the production contract (documented field-by-field in `LANE_REGISTRY.provenance`). | prototype-only, `docs/design/` |

**Correction of record:** the PR #129 description and earlier prototype copy stated SIX lanes (`classic, story, whiteboard, graphics2d, character, slides`). The production contract defines EIGHT. `advertisement` and `podcast` are REAL lanes with dedicated grammars, planners, studios (`advertisement-studio`, `podcast-studio`), planning routes and declared test batteries — NOT placeholders. Content purposes (tutorial, explainer, kinetic typography…) are NOT lanes; the prototype carries them as a separate `contentPurpose` field.

### 7.2 The eight lanes (from the production contract)

| # | Lane id | Label | renderMode | Workspace | Aspects | FPS | Prototype availability |
|---|---------|-------|------------|-----------|---------|-----|------------------------|
| 1 | `classic` | Narration | kenburns | scene-editor | 16:9, 9:16, 1:1 | 30 | Entry state |
| 2 | `story` | Scene Story | kenburns | scene-editor | 16:9, 9:16, 1:1 | 30 | Entry state |
| 3 | `whiteboard` | Whiteboard | whiteboard | whiteboard-studio | 16:9, 9:16, 1:1 | 24, 30 | **Full prototype** |
| 4 | `graphics2d` | 2D Motion Graphics | graphics | graphics-studio | 16:9, 9:16, 1:1 | 30 | Entry state |
| 5 | `character` | Character Animation | kenburns | scene-editor | 16:9, 9:16, 1:1 | 30 | Entry state |
| 6 | `slides` | Keynote Slides | slides | production-workspace | 9:16 only | 30 | Entry state |
| 7 | `advertisement` | Advertisement | graphics | advertisement-studio | 16:9, 9:16, 1:1 | 30 | Entry state |
| 8 | `podcast` | Podcast | graphics | podcast-studio | 16:9, 9:16, 1:1 | 30 | Entry state |

### 7.3 The two new lanes under this matrix's five-way distinction

Applying the §1 vocabulary, sourced from the contract's DECLARED quality criteria (this audit did not execute those batteries — see the caveat below):

| Question | `advertisement` | `podcast` |
|---|---|---|
| Module presence | YES — `LANE_CONTRACTS.advertisement` in the contract | YES — `LANE_CONTRACTS.podcast` |
| Integration | YES — rides the graphics substrate (`renderMode: graphics`), `WORKSPACE_COMPONENTS` maps `advertisement-studio` to a real component file | YES — same shared-substrate law, `podcast-studio` mapped |
| Production activation | YES — dedicated planner (`advertisement-engine`), own QC profile (`advertisement-engine-v1`), workspace | YES — dedicated planner (`podcast-engine`), own QC profile (`podcast-engine-v1`), workspace |
| Executed validation | DECLARED — contract pins four enforced battery criteria via `scripts/test-advertisement-engine.mts` (hook-strength, cta-lands, pacing, substrate-parity) | DECLARED — contract pins three enforced battery criteria via `scripts/test-podcast-engine.mts` (speaker-turn-structure, waveform-alignment, substrate-parity) |
| Independent acceptance | NOT VERIFIED by this audit | NOT VERIFIED by this audit |

**Honesty note (the §1 law applies to lanes too):** the contract DECLARING an enforced battery is evidence of wiring intent, not a measurement. This matrix documents the declaration; it does not certify the output quality of either lane. Module presence does not by itself establish professional production quality.

### 7.4 Routing law implemented in the prototype (UX-02-FI-A)

- `whiteboard` → its dedicated production brief (`production-brief.html?lane=whiteboard&project=<id>`).
- All seven other lanes → the shared lane-overview entry state (`lane-overview.html?lane=<id>&project=<id>`), which renders the lane's real identity, purpose, engine facts and honestly marks the full specialized workflow as deferred (UX-07).
- No non-Whiteboard lane routes into the Whiteboard editor. Project ids are stable and unique (`p_` + UUID), never array-length-derived.
