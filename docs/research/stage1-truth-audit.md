# Stage 1 — Repository Truth Audit

**Audited HEAD:** `47017140952ee72a10cc62a1172f3c6033dc0909` (main, 2026-11-30)
**Audit date:** 2026-11-30 · **Auditor:** engineering session (live clone, live probes, local batteries)
**Scope:** the three reported failures + a baseline verdict for every directive phase the
directive names. Every claim below is labeled with its evidence class.

---

## 1. The three reported failures

### 1.1 "Pixabay free-music provider fails" — **PARTIAL (fail by design, honestly surfaced; one genuine defect found nearby)**

* The Music Director V2.1 acquisition registry (`src/lib/ibismuh/music-acquisition.ts`,
  `ACQUISITION_CHANNELS`) marks `pixabay` **BLOCKED**: *"no authorized music API exists
  (the official API covers images/videos only)"*. **Live probe confirms the rationale**:
  `https://pixabay.com/api/?key=…` serves images/videos only (audio requests are not a
  product surface; probe returned the images-API error contract). Pixabay's own music
  license text is not machine-verifiable — automated acquisition would violate the
  repo's own acquisition law (official-API-only, license evidence mandatory).
* The refusal is honest to the user: `POST /api/music/acquire` returns **409 with the
  named reason** (`channelOrThrow`), and `music-director-panel.tsx` renders blocked
  channels **disabled with a tooltip** explaining why. PASS on UX honesty at HEAD.
* The three ACTIVE channels were **verified live** during this audit (raw API probes):
  Wikimedia Commons (MediaWiki API, per-asset license metadata), Openverse
  (`api.openverse.org/v1/audio`, license filter), ccMixter (`ccmixter.org/api/query`,
  machine-readable `license_url`). **PASS — the free-music path exists and is lawful.**
* **GENUINE DEFECT FOUND (fixes in this audit series):** `searchCommonsMusic` sends the
  user's query verbatim + `filetype:audio` to the Commons search API. Commons AND-combines
  terms over a *small* audio corpus: multi-word natural queries return **zero results**
  ("calm ambient piano filetype:audio" → 0 pages; "calm piano" → 12; "ambient music" → 12;
  measured live). A user's first natural-language search therefore *looks like* "the free
  music provider is broken". Openverse (30 results for the same 3-word query) and ccMixter
  do not share the failure. This is the real, reproducible residue of the reported bug.

### 1.2 "Background music out of sync with the video" — **NOT REPRODUCIBLE AT HEAD (verified empirically); one verification GAP real**

* Empirical drift test (ffmpeg 7.1.5, five 3.333 s segments encoded exactly as
  `buildSegment` does — libx264 + AAC 48 kHz stereo, `-t dur`), joined with the SAME
  `-f concat -safe 0 -i list -c copy` command `concatSegments` runs:
  * Per-segment stream delta: video 3.333333 s vs audio 3.333000 s.
  * Joined: video 16.666667 s vs audio 16.687667 s → **+4.4 ms/segment AAC-frame overhang,
    and the onset drift is CONSTANT (~21 ms = AAC priming), NOT cumulative**
    (tone onsets measured at +21/+22/+22/+21/+22 ms across all five scenes —
    `silencedetect`, joined.mp4). Constant <45 ms offsets are below the perceptual
    threshold; there is no accumulating drift in the "cut" concat path.
* The xfade/acrossfade blend path shares the same debt math (`transitionOffsetsMulti` —
  video offset = audio acrossfade duration at every boundary); the blend probe returned
  video 6.166667 / audio 6.198 with the **first onset exact** (0.500083 s) — consistent.
* The engine lanes (whiteboard/graphics) lay the bed over a **contract-asserted clock**:
  `whiteboard/render.ts` refuses to assemble when `plan.totalSec` diverges from the sum of
  delivered per-scene seconds (the "assembly clock diverged" guard). The bed is trimmed to
  the delivered sum (`assembleEngineFinal`), never to a plan estimate. PASS by construction.
* Ducking/loudness law (`audiomix.ts`) is broadcast-sane (sidechaincompress 25 ms attack /
  450 ms release at "standard"; linear two-pass loudnorm to −16 LUFS / −1 dBTP). PASS.
* **GENUINE GAP (built in this audit series):** the QC battery (`qc.ts`) verifies
  `playable / black-frames / frozen-frames / dead-air / captions` plus a **coarse**
  duration-vs-narration sanity (±2 s tolerance). There is **no frame-level A/V sync
  measurement** — a real desync (upstream TTS issue, a bad probe, a future engine bug)
  would ship undetected. The directive's Phase Twelve explicitly demands genuine
  audio/video sync verification. This audit adds the lens (see the research doc).

### 1.3 Historical CI failure (`render/route.ts` missing exports + `role` arg) — **PASS (already fixed at HEAD)**

* `src/app/api/videos/[id]/render/route.ts` imports `createHash` (line 2, `node:crypto`),
  `parseScenes` + `storyboardComplete` (line 7, `@/lib/ibismuh/story`), and passes
  `auth.ctx.role` to both tier gates (lines 182/190). The fix commit is
  `b1d4bbe fix(render): restore the story render route — missing imports + the operator
  exemption landed in tier-limits` (2026-11-29), **in main's ancestry** (`git branch
  --contains`).
* Local typecheck at HEAD: **exit 0**. Local unit battery: **1084 passed / 0 failed**.

---

## 2. Baseline verdicts (directive phases → repo reality)

| Directive area | Repo state at HEAD | Verdict | Evidence |
| --- | --- | --- | --- |
| Six production lanes preserved (no new lane) | `resolveRenderLane` contract: kenburns / stock / slides / animated / whiteboard / graphics — engine lanes pinned through the same POST route | **PASS** | `render/route.ts` lane contract + `render-lane.ts` truth table + unit pins |
| Whiteboard = genuine drawing reconstruction | full pipeline present: trace (`trace.ts`), stroke splitting/direction, draw-order, pen lifts, camera director, VO-aware timing, recipes/compounds libraries (100+ stroke assets) | **PASS (existing, not rebuilt)** | `whiteboard/*` (30 modules) + batteries `test:whiteboard-trace/-profiles/-placement/-multipick/-compounds/-recipes` all green in the unit run |
| Animated engine = scene graph/keyframes/physics | `anim/` (easing, keyframe, clock, camera, IK, gait, contact), kinetic deck pass (S153), motion compiler | **PASS (existing)** | `anim/*`, `animation-compiler.ts`, unit pins |
| Real 3D (geometry/camera/light/material/shadow) | three.js r187 WebGL2 via headless Chromium (SwiftShader), blob-injected module (no CDN), per-frame screenshots → ffmpeg; Neutral tone mapping, gated sun shadows / sky dome / fog (S160) | **PASS (existing)** | `render3d.ts` + `scene3d.ts` + `scene3d-panel.tsx` + API route |
| AI Director mode (LLM plans, engine renders deterministically) | director plan contracts (`director-plan.ts`), planners per lane, approval law ("explicit, re-verified, never silently applied" — unit-pinned MD-3) | **PASS (existing)** | unit battery MD-* checks |
| Music Director (acquisition, rights, approval) | V2.1 controlled acquisition, 10-step receipt, fail-closed license gate (CC0/CC BY/CC BY-SA/PD only), rights classifier MD-2 | **PASS (existing) + 1 defect (§1.1)** | `music-acquisition.ts` + MD-4 unit pins + live probes |
| Upload security | magic-byte walls (audio/video/brand), SVG sanitizer, container sniff, quota seam, owner gates, gitleaks in CI | **PASS (existing)** | unit battery F-* checks + CI `Secret scan: success` |
| Render queue / worker recovery | durable Job rows, idempotency keys, crash-recovery replay, queue batteries (`test:queue`, `test:queue-reliability`, queue drill) | **PASS (existing)** | CI jobs green at HEAD-1; unit battery |
| Visual QC (blank/black frames, bad SVG, text clip) | `qc.ts` lenses: playable / black-frames / frozen-frames / dead-air / captions | **PASS (existing)** | `qc.ts` + battery |
| **Frame-level A/V sync verification** | **absent** (coarse ±2 s duration check only) | **FAIL → built in this series** | §1.2 |
| CI green on main | **FAIL at HEAD** — `Typecheck · Lint · Unit: failure` | **FAIL → fixed in this series** | §3 |

---

## 3. CI truth at HEAD (live GitHub runs)

* Run `46380329845` (HEAD `4701714`): Release-gate **success** · Clean-clone **success** ·
  Money-path **success** · Production build **success** · PostgreSQL integration **success** ·
  Docker smoke **success** · gitleaks **success** · **Lint step FAILURE** ·
  E2E **skipped** (blocked).
* Root cause, isolated by per-commit bisect of check-runs: `2e40558` (eslint 10.15) green ·
  `d26f903` (minor+patch group) green · **`2f142c0` (typescript 5.9.3 → 7.0.2) FAILURE** —
  `typescript-eslint` declares no support for TS 7.0 ("Please … run typescript-eslint using
  the TS 6 API", typescript-eslint#10940). The bump was merged while its CI run was still
  pending (concurrent dependabot merges cancel runs — run `46380184984` on `b6a9580` shows
  the cancellation), so the red gate reached main unnoticed.
* Fix (Stage 5 of this series): pin `typescript` back to `^5.9.3`; re-run lint + typecheck +
  unit locally; verify the CI job green. No type-checker weakening — the repo's own TS is
  what typescript-eslint supports.

---

## 4. Environment facts recorded during the audit

* Clone: fresh `git clone` of `main`; remote URL sanitized immediately (credential removed
  from `.git/config`; nothing credential-bearing committed).
* Local DB bootstrapped for live probing: `DATABASE_URL=file:./db/ibismuh.db` +
  `npm run setup:local` (SQLite schema pushed; stage-2 migration clean).
* Upstream services probed live 2026-11-30: Commons ✓, Openverse ✓, ccMixter ✓,
  Pixabay images-API ✓ (audio absent — supports the BLOCKED verdict).
* Local batteries at HEAD: `tsc --noEmit` exit 0 · `npm test` **1084/0**.
