# Ken Burns Baseline — Evidence Record (K0)

| Field | Value |
| --- | --- |
| Milestone | K0 — Investigation and baseline |
| Date | 2026-12-12 |
| Baseline state | `main` @ **`de44cc3ecd675c846ad28f7e6a5b6e5ea3cf1023`** |
| Companion documents | `ken-burns-k0-audit.md` (architecture, mathematics, parity), `ken-burns-improvement-roadmap.md` (K1–K5) |
| Rule honored | No benchmark was fabricated; every number below was produced by a command listed in §5, executed in the audit environment (node v24.23.0, ffmpeg 7.1.5-0+deb13u1). Where a render was not possible, the entry says so. |

---

## 1. Existing benchmark coverage (found, not created)

### 1.1 Lane benchmarks — the MP8 golden family

| Script | Command | What it pins |
| --- | --- | --- |
| `scripts/benchmark-classic.mts` | `node --import tsx scripts/benchmark-classic.mts` | The classic (Ken Burns) lane: two scenes, synthetic seeded-gradient art, sine narration (3.0 s / 3.5 s), assembled timeline with a studio hard-cut boundary edit, rendered through the **real** `renderVideo` kenburns path, twice, with the codec tolerance law (container metadata identical; cross-run PSNR ≥ 30 dB) |
| `scripts/benchmark-story.mts` | `npm run bench:story` | Story lane (same law set) |
| `scripts/benchmark-character.mts` | `npm run bench:character` | Character lane |
| `scripts/benchmark-slides.mts` | `npm run bench:slides` | Slides lane |
| `scripts/benchmark-lib.mts` | (library) | Owns the laws once: ffprobe container plane, PSNR pixel plane (30 dB S165 floor), fail-visible frame QC (black/empty = named failure), no DB, no network |

The classic fixture exercises: cover-fit of 1280×720 art into the 3840×2160 work raster, Smart Motion plans on both scenes (`"slow push"` visual → zoom family; `"gentle pan"` → pan family), the hard-cut boundary, narration-driven scene windows, and the full encode chain. It does **not** exercise: focal tokens, multi-shot Director graphs, S2 camera keys, the rig, 9:16/1:1 aspects, archival sources, or any aesthetic judgement.

Golden artifacts (tracked in git): `scripts/golden/classic/classic-golden.mp4`, `golden-metadata.json`, `thumbs/classic-0*.png` (6 frames), `classic-benchmark-receipt.json` (in `validation/mp8/classic/` on each run; `validation/` is gitignored — the committed receipt is the golden metadata + the benchmark output). Sibling goldens exist for character, story, slides.

### 1.2 Unit-pinned camera mathematics (selection, all green at the audited HEAD)

| Suite (test-unit.mts) | What it pins |
| --- | --- |
| `motion: panEndpoints never emits a dead pan` (L2858) | The clamp + anti-dead-pan fallbacks, on the real export |
| `shots M2:` family (L220–227 log) | `CAMERA_TO_MOVE` covers every `CAMERA_MOVES` entry; planned/legacy/extras budget paths; `movementForKind` for every MoveKind incl. the stills contract; `multiShotSceneGraph` exact frame budget |
| `shots M2 render contract` (L227 log) | 2-shot synthetic plan → **real ffmpeg** render, exact duration + distinct visual segments |
| `S48` family (L320–328 log) | v2 verbs engine-verbatim; per-shot focal + moveSpeed ride execution; `shotIntensity` + `focalFromToken` seams |
| `S50` fades (L339–342 log) | Per-shot xfade hand-offs with an exact frame budget (**real ffmpeg** render contract) |
| `S55` statics (L360–364 log) | Declared statics execute ambient drift (z 1.00→1.03) and stay freezedetect-clean on a real render; TRUE holds still flag |
| `C2-ext` verbs (L1180 log) | shake integer-cycle edge pinning; push-follow composition; drift-crawl linear clock; joins stay kind-agnostic |
| S93 rig (L126 log) | Breath cycle alternation, head focal, amplitude band, stillness contract |
| Preview clock (L4338 region) | `cameraAt` interpolation exactness + clamped ends; vary cycle; `previewSettingsFrom` clamps like the render (intensity 50 → 30) |
| `S89` stock motion verdicts (L90 log) | Motion-delta measurement used to reject static stock — the same lens family that watches KB output |

### 1.3 Render QC lenses that judge camera output (post-render)

- `qc.ts` L244: `blackdetect` + `freezedetect=n=0.004:d=1.00` on every render — exact freezes fail.
- `qc.ts` L769–817: the sampled visual-change scan (static-run detection) for motion too small for freezedetect's noise floor — the reason the 0.10 amplitude floor exists.
- `qc.ts` L874–926: cut-alignment lens — expected cuts (`shotGraphJoins` + timeline seams) must land within `CUT_TOL_SEC`.
- `qc-gates.ts` L221: `evaluateClassicFocalGate` — every classic/story/character scene must DECLARE a focal point (focal hardening; declaration-level, not pixel-level).
- `audiomix.ts` L674 note + `qc.ts` L770 note: moving-crop interplay with loudness/freeze checks is known and deliberate.

### 1.4 Predecessor evidence (historical, referenced not re-run)

- `docs/audits/s55-render-forensics.md` + data JSON: the frozen-frame forensics that produced the ambient-drift law (owner option ii, T-55.3a/b).
- `docs/baselines/s54-genre-benchmark-2026-11-07.txt`, `docs/baselines/mp8-lane-failure-injection-2026-11-28.json`, `mp7-lane-manifest` JSON: lane-level receipts (classic's "no golden" gap MP8 closed).
- `docs/audits/s87-acceptance-battery-record.md`: arm B compositor+kenburns acceptance that `benchmark-classic.mts` extracted.
- `docs/demos/p6-production-evidence/` SCOREBOARD + the whiteboard 44.7 s acceptance sample: the human-reviewed sample lineage (whiteboard lane, not KB).

---

## 2. Test results recorded at the baseline state

| Command | Result | Class |
| --- | --- | --- |
| `node --import tsx scripts/test-unit.mts` | **1150 passed, 0 failed** | `TEST_VERIFIED` |
| `node --import tsx scripts/benchmark-classic.mts` | **7 passed, 0 failed** — 1920×1080 h264 @ 30.071; delivered 8.94 s vs plan 8.90 s (tol 0.25); audio stream present; scene midpoints luma 47.4 / 40.5 (non-black); boundary mean |Δ| 6.90; two runs ffprobe-identical; **cross-run PSNR inf** (floor 30 dB) | `RENDER_VERIFIED` |
| `git status --porcelain` (post-benchmark) | Clean — the fresh render reproduced the committed golden (PSNR law held in this environment) | `RENDER_VERIFIED` |

---

## 3. K0 scenario probe — rendered evidence

The existing benchmark proves determinism and structure, not camera behaviour. Per the K0 brief ("propose an additional isolated benchmark without modifying production code"), an isolated probe was authored **outside the repository** and executed against the real engine exports. The script is preserved in the audit workspace; its full text is reproduced in the audit's companion record and can be re-created from §5. It renders with the exact `runKenburns` invocation shape (`-loop 1 -framerate 30 -t dur -i art` + `sceneFilterGraph`), synthetic lavfi fixtures, zero AI spend.

| Scenario | Fixture | Plan the engine produced | Measured result | Class |
| --- | --- | --- | --- | --- |
| **A — Portrait, off-centre subject** | 1200×1500 dark board, white subject box centred at source (0.32, 0.35); scene declares `focal: "upper-left"` | `emotional → Slow zoom in`, 1 shot, z 1→1.12, focal (0.32, 0.35) | Bright-region centroid (output space, 4:5→16:9 cover crop): t=0 → (0.320, 0.171); t=2.5 → (0.339, 0.181); t=4.9 → (0.358, 0.192). Subject inside frame at every sample — **retention PASS** | `RENDER_VERIFIED` |
| **B — Landscape, focal area** | 1920×1080 gradient + bright strip right third; visual "vast mountain landscape … wide shot" | `establishing → Slow zoom out`, z 1.12→1 | Mid-frame luma 88.1 (non-black); hfEnergy 0.41→0.37 (frames differ — motion present) | `RENDER_VERIFIED` |
| **C — Architecture, distributed detail** | 1600×1200 board with six bright "windows"; visual contains "inscriptions" (plural) | `standard` (morphology miss — not `detail`), 2 shots: `zoom-in` 3.6 s then `pan-right` @ z 1.3 travel 0.5 | Sampled hfEnergy 0.76–0.99 across 8 s (continuous motion); classification recorded as the L7 morphology finding | `RENDER_VERIFIED` |
| **D — Historical photograph (limited resolution)** | 640×360 gradient + subject box (3× upscale to output at z=1) | `detail → Pan right` @ z 1.14 (PAN_BASE_ZOOM(12)) | hfEnergy 0.43→0.43 (pan keeps energy). Deep-zoom softness NOT exercised (detail pans sit at base zoom); resolution-limit risk stays structural | `RENDER_VERIFIED` (fixture) / `NOT_VERIFIED` (perceptual softness) |
| **E — Narration-led 3-image sequence** | Three 1920×1080 distinct boards; 3 s narration sine each; ONE `planSceneMovements` call | Openings: `zoom-in` → `zoom-out` → `pan-right` (shared vary queue) | Joined duration exactly 9.000 s; openings differ — **variety PASS** | `RENDER_VERIFIED` |
| **panEndpoints law spot-check** | 4 cases (incl. travel=0 non-sweep axis and edge-pinned focals) | — | All windows legal (start/end within the work raster) | `TEST_VERIFIED` |
| **ffmpeg window clamp experiment** | Out-of-range window `z=2, x=0.9iw, y=0.9ih` | — | Final frame 0.00 % black; bottom-right band luma 78.4 — ffmpeg clamps internally (PAE unclamped lerp produces no dead edges on this fixture) | `RENDER_VERIFIED` |

Probe artifacts (this audit run): rendered MP4s + fixtures under the sandbox `/tmp/k0-evidence/` (`scenario-A-portrait.mp4`, `scenario-B-landscape.mp4`, `scenario-C-architecture.mp4`, `scenario-D-archival.mp4`, `scenario-E-sequence.mp4`, art PNGs). These are scratch evidence, not committed; §5 reproduces them exactly.

Contact-sheet observation (golden thumbs, 6 frames tiled): the committed classic golden shows gentle, continuous reframing on both gradient boards; no black frames, no dead stretches. Aesthetic judgement of these fixtures is not claimed — gradients cannot carry it.

---

## 4. Known visual defects and behaviour notes (candidate list for human review)

Nothing in the executed evidence shows a hard defect (no freeze, no black, no dead pan, no illegal window). The following are structural behaviour notes that require **human visual assessment on photographic art** before being promoted to defects:

1. Zoom-reset re-frame at `ZOOM_CEIL` (≈19 % FOV jump, unblended) — intra-scene.
2. Punch→wide hand-off reads as a deliberate re-frame; on sparse art may read as a stutter.
3. Cross-scene openings re-anchor at z≈1 (or band start) — no positional continuity; scenes vary direction but not framing state.
4. Lexical classification misses plurals/inflections ("inscriptions" → `standard` instead of `detail` lead-pan).
5. Low-resolution sources are always upscaled ~3× (640-wide → 1920 output) with no zoom-adaptive guard; deep zooms beyond native resolution will soften (not exercised by the executed fixtures).
6. Interactive preview camera differs from the engine (documented approximation) — creators may be surprised by render-day framing on 9:16 where the preview cycle differs most.
7. "Zoom intensity 1 %" renders a mandatory 10 % zoom (visible-motion floor) — honest law, surprising label.

Each is reproducible from §5; none was observed as an actual failure in the executed renders.

---

## 5. Reproduction instructions

All commands from the repository root at the baseline state. Requirements: node ≥ 24, ffmpeg 7.1-class on PATH, `npm install` once (generates the Prisma client + `db/custom.db` via postinstall/migrate-stage2; `db/` is gitignored).

```bash
# 1) Full unit suite (1150 tests; includes the real-ffmpeg motion contracts)
node --import tsx scripts/test-unit.mts

# 2) The classic (Ken Burns) lane benchmark — two real renders + golden PSNR
node --import tsx scripts/benchmark-classic.mts
#   artifacts: scripts/golden/classic/classic-golden.mp4 (+ thumbs, metadata)
#   scratch:   validation/mp8/classic/ (gitignored)

# 3) Inspect the golden contact sheet
ffmpeg -y -i scripts/golden/classic/thumbs/classic-%02d.png \
       -filter_complex "tile=3x2,scale=960:-1" /tmp/kb-contact.png

# 4) The K0 isolated probe (script text preserved in the audit workspace; keep it OUT of the repo)
#    It imports src/lib/ibismuh/motion.ts exports and renders scenarios A–E to /tmp/k0-evidence.
node --import tsx /home/z/my-project/scripts/k0-kenburns-probe.mts

# 5) ffmpeg window-clamp experiment (PAE safety question)
ffmpeg -y -v error -f lavfi -i "gradients=s=640x360:c0=0x804030:c1=0x204060:seed=9" -frames:v 1 /tmp/edge-src.png
ffmpeg -y -v error -loop 1 -framerate 30 -t 1 -i /tmp/edge-src.png \
  -vf "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,zoompan=z='2':x='(0.9)*iw':y='(0.9)*ih':d=30:s=640x360:fps=30,format=yuv420p" \
  -frames:v 30 -c:v libx264 -preset veryfast /tmp/edge-test.mp4
# decode last frame, count black pixels → 0.00 % (ffmpeg clamps internally)
```

Environment facts that affect reproduction: libx264 is not byte-stable across builds — the PSNR/container law, not byte-identity, is the pass condition (see `scripts/benchmark-lib.mts` header). The probe's plan outputs are deterministic given the same engine commit (pure functions; no clock, no randomness in the auto-planner).

---

## 6. Evidence classification summary

| Finding | Class |
| --- | --- |
| Unit suite 1150/0 incl. real-ffmpeg motion contracts | `TEST_VERIFIED` |
| bench:classic 7/7, PSNR inf, golden reproduced clean | `RENDER_VERIFIED` |
| Probe scenarios A–E plans + measurements | `RENDER_VERIFIED` |
| panEndpoints clamp legality | `TEST_VERIFIED` |
| ffmpeg internal window clamp (single fixture) | `RENDER_VERIFIED` |
| PAE executor easing ignored / no pad law | `SOURCE_VERIFIED` |
| Lexical focal chain (no pixel analysis) | `SOURCE_VERIFIED` |
| Resolution-aware zoom limit missing | `SOURCE_VERIFIED` (perceptual cost `NOT_VERIFIED`) |
| Cross-scene framing discontinuity aesthetics | `SOURCE_VERIFIED` behavior; severity needs `HUMAN_REVIEWED` |
| Canvas/CSS preview approximations | `SOURCE_VERIFIED` |
| Pixel-level preview↔export A/B | `NOT_VERIFIED` (no harness exists) |
| Cinematic quality on photographic art | `NOT_VERIFIED` (no provider fixtures / human review in K0) |
