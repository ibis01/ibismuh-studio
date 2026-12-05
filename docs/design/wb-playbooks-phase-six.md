# WB-PLAYBOOKS PHASE SIX — ARCHITECTURE AUDIT AND DESIGN FREEZE

Status: COMPLETE (Phase Six gate artifact — the master prompt's P6-A)
Branch: `phase-six-adapters` (cut from `main` @ `0df65e2`)
Date: 2026-12-05
Directive: "Phase Six — Remaining Playbook Adapters, Full Production Integration & One-Minute Video Proof"

---

## 1. Repository baseline (verified, read-only)

| Item | Value |
|---|---|
| HEAD at survey | `main` @ `0df65e2` ("Merge PR #68: WB-PLAYBOOKS-5b — the graphics2d apply path … CI all green") |
| Working tree | clean (0 modified, 0 untracked) |
| Node | v24.23.0 (the pinned runtime), ffmpeg 7.1.5, bun 1.3.14 |
| Stack | Next 16, React 19, Prisma 7.10.1 (SQLite local / PostgreSQL deploy), TypeScript 5.9.x |
| Playbook phases landed | Phase 0 (design freeze), 1 (whiteboard contract/registry/adapter/resolver), 2 (creator workspace), 3 (render receipt), 4 (human review — NOT RUN, by design), 5a+5b (graphics2d adapter + apply path) |
| Baseline verification | typecheck 0 errors · lint 0/0 · unit suite green (fresh-clone re-run below) |

## 2. The lane map — video types → production lanes (the directive's §2 law: never assume a type is an engine)

The product registry (lane-contracts.ts) pins SIX lanes. Every master-prompt category seats in one of
them; several categories share a lane deliberately.

| Master-prompt category | Lane (registry id) | format | renderMode | Rendering engine (real code) | Playbook status at 0df65e2 |
|---|---|---|---|---|---|
| Social media | `story` (or `classic`) | story | kenburns | story-compositor (ffmpeg Ken Burns + transitions + audiomix) | NONE |
| Explainer | `whiteboard` | story | whiteboard | whiteboard-engine (chromium + ffmpeg, native strokes) | 3 published playbooks + adapter + resolver + apply (Phases 1–3) |
| Narrative / storytelling | `story` | story | kenburns | story-compositor | NONE |
| Whiteboard animation | `whiteboard` | story | whiteboard | whiteboard-engine | COMPLETE — verify, do not rebuild |
| 2D motion graphics | `graphics2d` | story | graphics | graphics-engine (chromium, declarative doc) | COMPLETE (5a/5b) — verify |
| Character animation | `character` | story | kenburns | story-compositor + native-rig channel (rig rides INSIDE the kenburns lane) | NONE |
| Islamic-history | content policy on `story`/`classic` | — | kenburns | story-compositor + S49 content-policy enforcement chain | Policy exists (S49/S52); playbook: advisory only (a direction must never weaken a safety policy) |
| Advertisement | `story` (or `classic`) | story/script | kenburns | story-compositor | NONE |
| Podcast | `classic` | script | kenburns | story-compositor (audio-led narration + thumbnail package) | NONE |
| Documentary | `story` | story | kenburns | story-compositor | NONE |
| Keynote / presentation | `slides` | story | slides | slides-deck (kinetic typography, chromium raster + zoompan) — pinned 9:16 | NONE |

**Lanes WITHOUT playbook support at 0df65e2: `classic`, `story`, `character`, `slides`.** That is the
Phase Six adapter scope. The whiteboard and graphics2d adapters are COMPLETE — Phase Six verifies
them (the battery suite) and does not rebuild them.

## 3. Where compositor/slides settings genuinely live (the supported-field matrix)

The engine lanes apply playbooks onto declarative DOCS (`WhiteboardDoc`, GraphicsDoc envelope). The
compositor family has NO doc column: its settings are ROW COLUMNS on `Video`, written through the
ONE row write authority — `PATCH /api/videos/[id]` — whose catalog gates (motion.ts, transitions.ts,
music.ts catalogs) already enforce every id/range fail-closed. The slides lane additionally owns
`brandAccent` (the slides ONE-accent knob, currently only writable via the brand route).

| Playbook setting (dotted) | Owner column | Consumer (real code) | Validation authority | Test plan |
|---|---|---|---|---|
| `motion.mode` | `Video.motionMode` | render.ts sanitizeMotion → zoompan | MOTION_MODE_IDS (motion.ts) | adapter + resolver + apply battery |
| `motion.intensity` | `Video.motionIntensity` | zoompan amplitude % | MOTION_INTENSITY_MIN/MAX 0..30 | contract |
| `motion.curve` | `Video.motionCurve` | easing | MOTION_CURVE_IDS | contract |
| `motion.vary` | `Video.motionVary` | per-scene variation | boolean | contract |
| `transition.style` | `Video.transitionStyle` | transitions.ts xfade | TRANSITION_IDS (transitions.ts) | contract |
| `transition.durationSec` | `Video.transitionDuration` | xfade blend length | 0.2..1.5 (route gate) | contract |
| `music.mood` | `Video.musicMood` | music.ts mood resolver | MUSIC_MOODS (types.ts) | contract |
| `music.ducking` | `Video.musicDucking` | audiomix ducking | boolean | contract |
| `music.duckingIntensity` | `Video.musicDuckingIntensity` | audiomix.ts | isDuckIntensity (subtle/standard/strong) | contract |
| `brand.accent` (slides only) | `Video.brandAccent` | slides.ts slideBrandFor → CSS vars | 6-digit hex (sanitizeBrandAccent) | slides adapter + battery |

**Provenance home (the §5 design):** the compositor/slides rows carry no doc envelope to host
`meta`, so the receipt rides a NEW additive nullable JSON column `Video.playbookReceipt`
(the established "JSON doc column" house pattern — verifyReport/commentsKit/retentionReport
precedents). Shape: the provenance.ts `WhiteboardDocMeta` block verbatim (`playbook` identity +
`provenance` map), tolerant-parse on read. Legacy rows (null) behave exactly as today.

**Apply-path transaction (the §11 law, mirrored onto rows):** the client submits the reviewed
resolution request + hash to PATCH `/api/videos/[id]` `playbookApply` block. The route
re-resolves against the CURRENT row (server-side re-computation — client never submits patch
bytes), verifies the hash (409 on drift), lands the patch through the EXISTING catalog gates
(one write authority), and stamps the receipt + provenance in the same write.

## 4. Implementation matrix (the directive's §2 required table)

| Lane | Existing adapter | Missing functionality | Rendering engine | Phase Six action |
|---|---|---|---|---|
| classic | none | playbook adapter + resolver + apply path + receipt | story-compositor | NEW adapter-compositor (member) + resolver-row + PATCH playbookApply + receipt |
| story | none | same as classic | story-compositor | NEW (member of the compositor family) |
| character | none | same as classic (shares the kenburns surface; rig channel is authored per scene, NOT playbook-owned) | story-compositor + rig | NEW (member; rig stays authored — declared UNSUPPORTED) |
| slides | none | slides adapter (brand.accent + the shared motion/transition/music surface) + resolver + apply | slides-deck | NEW adapter-slides + same apply path |
| whiteboard | adapter-whiteboard (Phase 1) | nothing — verify only | whiteboard-engine | VERIFY via existing batteries; render evidence |
| graphics2d | adapter-graphics2d (5a/5b) | nothing — verify only | graphics-engine | VERIFY via existing batteries; render evidence |

**New playbook records (immutable NEW versions — existing records never move):**
`cinematic-doc@1.0.0` (documentary: story+classic), `bold-social@1.0.0` (social: story+classic+character),
`spotlight-ad@1.0.0` (advertisement: story+classic), `calm-narration@1.0.0` (podcast: classic),
`keynote-mono@1.0.0` (keynote: slides). Every record: truth-mapped settings, honest unsupported list,
ONE hard constraint (the signature knob), advisories, sample policy `unavailable` until evidence lands.

## 5. One-minute video benchmark plan (the directive's §4)

Eleven categories, eleven REAL renders through the real queue + engines + QC:

| # | Category | Lane | Playbook applied | Aspect | Duration control |
|---|---|---|---|---|---|
| 1 | social-media | story | bold-social (applied through the real resolve→apply path) | 9:16 | `sixty` length preset (~150 words / 6 scenes) |
| 2 | explainer | whiteboard | classic-ink (the existing whiteboard path) | 16:9 | sixty |
| 3 | narrative | story | none (house default — the control render) | 16:9 | sixty |
| 4 | whiteboard-animation | whiteboard | warm-storyboard | 16:9 | sixty |
| 5 | motion-graphics-2d | graphics2d | clarity-motion (the existing 5b path) | 16:9 | sixty |
| 6 | character-animation | character | bold-social member lane (storyboard-fallback or native rig — the DECLARED lane modes) | 16:9 | sixty |
| 7 | islamic-history | story | none + `contentPolicy:"islamic-history"` (S49 enforcement on) | 16:9 | sixty |
| 8 | advertisement | story | spotlight-ad | 16:9 | sixty |
| 9 | podcast | classic | calm-narration | 16:9 | sixty |
| 10 | documentary | story | cinematic-doc | 16:9 | sixty |
| 11 | keynote | slides | keynote-mono | 9:16 (pinned by law) | sixty |

Duration law: `LENGTHS` gains an additive `sixty` preset (~150 words, 6 scenes) — the pipeline's
shortest preset (250 words ≈ 100 s) cannot reach the 55–65 s window; the preset rides the SAME
free-form `length` string the script job already keys (`SCENE_COUNTS[opts.length] ?? 6`), so the
change is a catalog row + the script job's words map — no behavior change for existing presets.

## 6. Test plan (per the Phase One/Two gate pattern)

- `scripts/test-playbooks-compositor.mts` — the compositor/slides contract battery (registry
  integrity for the five new records; adapter translation; fail-closed adapter; override
  vocabulary; registry validation twin; engine-catalog parity — every bound id is a REAL
  motion/transition/music catalog member).
- `scripts/test-playbooks-row-workspace.mts` — the apply-path battery through the REAL PATCH
  route + REAL resolve route + scratch DB (guard 401; resolve shape; hash law 409; scope law;
  happy path stamps receipt; idempotence; legacy invariance; artifact invalidation).
- Existing batteries stay untouched and green (whiteboard + graphics2d suites re-run).

## 7. Security & tenancy (unchanged surfaces)

The resolve route rides `requireUser` + `auth.enter()` + org-scoped db exactly like the
whiteboard/graphics twins. The PATCH playbookApply path adds NO new write authority — it lands
through the existing catalog gates; the hash re-verification happens server-side. The receipt
column is additive and nullable; no destructive migration (SQLite push + one Postgres
migration file, `ADD COLUMN` only).

## 8. Honest limitations carried into Phase Six

1. Phase Four human aesthetic review remains NOT RUN (≥5 reviewers; out of automated scope) —
   generating evidence does not change that.
2. NVIDIA hosted i2v is unavailable to free accounts (pinned in the provider truth work) — the
   `animated` sub-mode falls back to Ken Burns per the lane's DECLARED fallback policy; the
   benchmark uses kenburns lanes where the storyboard fallback is the declared behavior.
3. Character native-rig mode requires a generated rig; if the rig pipeline cannot complete in the
   sandbox, the render uses the lane's DECLARED storyboard-fallback mode and the report labels it.
4. Compositor/slides direction cards in the create flow UI remain a whiteboard-only surface (the
   §10.1 gate); Phase Six ships the adapter + API apply path; UI catalog expansion is Phase Seven.
