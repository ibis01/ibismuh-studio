# Presentable Slides acceptance: How a laptop sheds heat

Reference main `34573808c4052b394d6dce4619b3698f11fb442c`. This is an opt-in visual acceptance benchmark, not a provider feature, CI registration, or claim of a completed render. Topic covers a **typical fan-cooled laptop**, not all devices, a specific model, repair procedure or performance claim. The schematic artwork is original vector geometry rasterized locally; no logos, stock photos, existing copyrighted artwork, remote media, music or paid calls.

## First proof: 30s visual-only

Existing native silent Slides supports 3–7 scenes, each 2–8 whole seconds, at most 30s. Do not loosen it to fit a 64s film or pretend silence is narration. Explicitly author six 5s landscape (1920×1080, 30fps) slides:

| Time | Headline / role | Treatment |
|---|---|---|
| 0–5 | Where laptop heat goes / hook | Photo hero (original schematic laptop section) |
| 5–10 | The processor makes heat | Photo: processor plus heat arrows |
| 10–15 | Move heat to the cooler | Steps with original heat pipe/fins diagram; qualifier “some models” retained |
| 15–20 | Fins exchange heat with air | Photo: fin surface and airflow |
| 20–25 | The fan carries heat away | Photo: fan, fins, outgoing air |
| 25–30 | Keep the vents clear / payoff | Statement, intentionally uncluttered |

Palette: deep navy, pale white text, warm orange for heat, cyan for moving air. Avoid decorative motion, tiny labels, repeated unrelated imagery, unsupported numbers, clipped text, and forced categorical chart. One focal concept per scene. The existing rule Director provides eight-to-ten narrated source group proposals, not automatic silent-deck authorship. The shorter six-scene arrangement is deliberately creator-curated from the source below, a **visual subset**, not all eight narration claims. It omits electrical energy conversion detail, heat-spreader conduction and steady-state heat-removal equality. The later 64s narrated film retains all eight exact facts. Original uploaded asset rights are explicitly attested through the normal upload route.

### Genuine end-to-end opt-in command (private disposable checkout only)

Use a fresh/private exact checkout with matching already-installed dependencies, SQLite Prisma client, working Chromium and FFmpeg. If unavailable, stop; don't download models or bypass denied operations. Do not run against the user's existing app, DB, storage, checkout or active worker. This script does not install anything, register a CI step, or use mock artifact receipts. It refuses production/deployed environments, a non-SQLite generated client and a populated DB, and requires explicit opt-in.

```sh
root=$(mktemp -d /tmp/studio-presentable-XXXXXX)
export DATABASE_URL="file:$root/studio-presentable.db"
export CHECKPOINT_DISABLE=1 PRISMA_TELEMETRY_INFORMATION=none
node node_modules/prisma/build/index.js generate --schema prisma/schema.sqlite.prisma
node node_modules/prisma/build/index.js db push --schema prisma/schema.sqlite.prisma
STUDIO_SLIDES_VISUAL_PROOF=1 STUDIO_SLIDES_VISUAL_PROOF_DIR="$root" \
  node --import tsx scripts/prove-presentable-authored-slides.mts
```

The script creates a fictional owner in an empty isolated DB, invokes actual authenticated signed direction/upload/create/preview/render/download handlers, uses existing durable registered queue handler (one claim per preview/export and no intentional retries), verifies genuine authenticated artifact bytes, exact 900 final/150 selected frames, H264/yuv420p/CFR, zero audio and black frames, aligned 150-frame preview PSNR at least 40dB, and produces six settled decoded frames and a contact sheet. Output lives in `$root/evidence`: original PNGs, preview-scene-3.mp4, laptop-cooling-30s.mp4, six stills, contact-sheet.png, PSNR stats and a receipt. This is a route+durable-worker acceptance, **not** a browser UX claim. Existing renderer QC independently checks all frame timestamps and source authority during admission, worker and stream delivery. Actual provider usage records, fixture global fetch and net-guard safeFetch transport counters must stay zero; both transport paths are fail-closed. The local Chromium process has no external sources in the proof, but its network is not independently measured by these counters.

Do not rerun just to get a visually better result. If a gate fails, record the first failure; inspect source and fix only confirmed defects. Any admitted active job is cancelled via the authenticated normal route and awaited (bounded) with the network-refusal seams retained. Uncertain stop leaves private scratch and refuses retry. Contact sheet and final video are the primary quality evidence. Retain the private fixture long enough for artifact inspection; do not expose auth tokens, DB or storage.

## Next genuine 64s narrated film (separate creator approval)

Existing narrated contract requires 8–10 scenes and 60–90s, each 6–12 whole seconds. Use eight 8-second rows (64s) with the same exact fact-checked source, no music. Choose an installed verified stock Piper Joe or Kokoro voice only after confirming it is already working locally; no voice file/model downloads or synthetic tone. Never create fake narration receipts. Actual measured speech must fit each slot; if overflow, revise source/slot before approval. Captions optional explicit V5, editable source and existing measured sentence/proportional-word timing honesty. Preserve earlier immutable approved version.

| Scene | Literal cue | Exact narration |
|---|---|---|
| 1 | Move heat away | Most fan-cooled laptops must move heat away from the processor. |
| 2 | Into heat | The processor turns part of its electrical energy into heat. |
| 3 | Heat spreader | A metal heat spreader conducts heat away from the chip. |
| 4 | Sealed heat pipe | Some laptops use a sealed heat pipe to move heat toward the cooler. |
| 5 | Cooling fins | Cooling fins provide a larger surface for exchanging heat with air. |
| 6 | Out through vents | A fan moves air past those fins and out through vents. |
| 7 | Keep vents clear | Keeping the vents clear helps air move through this cooling path. |
| 8 | Cooling system | During steady operation, the cooling system must remove heat as quickly as the laptop produces it. |

Normal UI: Create → Keynote slides → landscape → choose local narrator → Creative Director → supply factual script and audience/educational purpose → inspect plan and scene roles → explicitly choose or upload original asset images (contain) → curate exact eight slides and 8s durations → save → generate local narration → audition actual take → approve → selected scene preview → export. The hero visual and chip, fin and fan treatments reuse the original geometry; a heat-pipe statement and vent steps provide variation without inventing an unimplemented template. The final takeaway is a plain statement. No automatic provider fallback, no paid API, no music; source facts and role/clock remain creator controlled.

For 64s target exact 1920×1080 CFR 1920 video frames, 3,072,000 PCM presentation samples/channel at 48kHz before AAC, one verified audio stream with declared codec priming/tail and no truncation or stretch. Captions (if chosen) must preserve every source word exactly once and in order, display no more than the existing caption-safe layout, and align to actual measured sentence windows. Sample beginning/middle/end cues and clear gaps. Do not claim word-accurate speech recognition if only proportional words exist. Use real local speech, not a synthetic sine tone.

## Visual acceptance (manual review of actual MP4, scores not prefilled)

Hard gates: 100% of displayed claims grounded in source and qualifiers; full eight-claim coverage required in the narrated film only; no licensing failure/unapproved assets; exact duration/frame clock; no black frames/failed source; preview/export aligned visually; no hidden provider spend/action. A measured human review of output, not source or test count:

- Story arc (20): quick hook, understandable cause → path → takeaway.
- Visual relevance (25): five distinct diagrams convey the actual component/flow; no unrelated decorative image; clear heat vs air colors.
- Composition/readability (20): one focal point, intentional alignment/spacing, headline and labels readable on normal desktop and mobile preview. No overlap/clipping, correct proportions, caption-safe zone if used.
- Motion/pacing (20): deliberate reveals, no distracting camera movement, settled states held long enough to comprehend, transitions clear.
- Finishing (15): coherent palette, no broken images, graceful final hold, sound/captions as actually selected and verified.

Target qualitative 80/100 after actual independent human inspection; a failed hard gate blocks acceptance irrespective of score. Do not invent scores. Review contact sheet and full final video. Actual proof execution and visual quality are pending; existing CI fixtures do not substitute for this presentable content benchmark.

## Internal image-led proof: diagram-focus-v1 (not a product layout)

The existing native landscape photo treatment has a fixed horizontal split: approximately 954x596 visible pixels on the original 960x600 schematic. This explicit private clean V3 proof places a concise title above the same uncropped verified image, inside at most 1344x840 physical pixels (~54% of canvas at that source aspect). No automatic old-project change, no new persisted version, no semantic movement inferred from a single bitmap. The title is stationary, the original diagram entrance fade is retained, and the entire diagram remains fixed and legible; a new authored layer/annotation authority would be needed to point or trace the actual heat path. The existing frame and hash paths are unchanged if the recipe is absent. The opt-in clip key includes its explicit recipe.

One separately approved PR-opened branch `proof/presentable-slides-diagram-focus`, run_attempt=1, uses the same locked supported Chromium/FFmpeg. The existing isolated authenticated fixture uploads all five exact original A PNGs and creates its normal V3 authored deck; then re-enters actual owner/tenant context, reads that persisted version and materializes verified asset sources using the existing rights contract. **The three renders are private direct calls to the native authored renderer, not durable job or editor export proof.** No production route is activated and no output is published in DB; the test asserts zero jobs/usage/credentials and no external fetch. The original opening scene defaults once, focused opening once, and full 900-frame deck once with focus only on scene 1. No rerender or retry. Same source and same title for the comparison; no provider, speech, music, or crop.

All 150 baseline/focus selected frames measure actual DOM image element natural aspect and visible contained bitmap rectangle, not the card alone. Focus requires no clipping, title/image vertical gap >=12px, exact 1344x840 bounds at every frame, at least 50% increased fully visible settled area at frame125, original source SHA pins, zero black/audio, exact H264/CFR clocks, and selected/full geometry equality and 150-frame preview/export PSNR>=40dB. Output is a real side-by-side decoded frame, two scene clips, the full movie, frame geometry and receipt. Review title legibility, actual labels, no hidden clipping, and useful disclosure of the diagram; score only after visual inspection. The proof deliberately refuses portrait, captions, cover, source/badge/footer overlays, long titles, brand, narration, score and picture reuse. A separately reviewed persisted recipe/version and creator approval are required before any normal editor production use.

## Explicit V8 creator-selectable focus activation candidate

New immutable silent V8 deck only when at least one photo row explicitly chooses diagram-focus-v1. V7 remains reserved for separate collection work. Ordinary V1–6 deck formats and artifacts are unchanged; explicit removal of all focus choices creates a new ordinary version, not modification of historical outputs. V8 is limited to silent landscape 3–7 slides, 2–8 seconds each and total <=30 seconds; eligible image ratio 1.4–1.8, contain fit, title <=44 chars, immutable original rights and bytes. Unsupported changes refuse rather than silently reset the recipe. The choice is distinct from fit and preserved in private draft, copied/reordered editable rows and exact creation submission fence. Director does not automatically select this treatment. No claim of two-minute narration, caption-safe focus or component animation.

Existing create/revision/preview/render/download routes and durable queue carry the server-derived focused scene map from the exact persisted deck fingerprint. For each focused scene all actual frames must satisfy computed CSS recipe, visible contained diagram area >=45% canvas, gap >=12px, and settled opacity 1. V8 immutable receipt carries per-scene aggregate geometry proof; selected previews and full export verify it. Historical receipts are not widened. Normal creator fixture branch `proof/presentable-slides-diagram-production` runs once on the locked supported browser: original six-scene 30s deck, explicit focus scenes s1 and s4 with different original diagrams, ordinary split/steps/statement peers, actual two selected previews and full durable worker export. Verify exact 900 frames, two 150-frame preview parity paths and geometry receipt equality, no paid calls/voice/music, 3 jobs one attempt each and contact sheet. Review actual motion, readable diagrams and intentional pacing; no aesthetic score before watching. This is separate from the previously successful direct renderer proof, and not yet executed.

## Next integrated benchmark: source-backed photos and narration-guided process (V10)

Research rationale: [Penn State assertion–evidence slide research](https://writing.engr.psu.edu/research.html) favors a concise message supported by meaningful visual evidence. [Cambridge instructional-video research](https://www.cambridge.org/core/books/abs/cambridge-handbook-of-multimedia-learning/multimedia-learning-with-instructional-video/ECE19433A23D0608BD6EE81CA7D224F2) supports coherence, segmenting and learner retrieval; [signaling research](https://www.cambridge.org/core/books/abs/cambridge-handbook-of-multimedia-learning/signaling-or-cueing-principle-in-multimedia-learning/E1DB12F23DEC7C6BABF198FB991523F4) supports cues that direct attention to the relevant concept. [PowerPoint video export](https://support.microsoft.com/en-gb/powerpoint/turn-your-presentation-into-a-video) preserves recorded timings with narration and animation. These support using the existing role-specific photo renderer and source-matched guided flow, not another generic template or unmeasured word timing. [HP ventilation guidance](https://support.hp.com/ee-en/document/ish_3894569-1692683-16) supports the simple practical takeaway.

Use the existing 64s, eight-scene limit before expanding length. A real benchmark must use the normal editor and worker, with a creator-reviewed brief, approved assets and actual local narration. Use the four independently verified CC0 photographs from the prior public proof (PR #239); the cut-open heat pipe is an example of its internal construction, not a complete laptop or a live heat visualization. Other photos depict different laptop models; do not imply they are the same machine. Reverify each asset's original bytes and current rights before admission, and use the normal verified source review for the heat-pipe photo. Keep the source-selection consent, revision and rights checks intact.

| Time | Editorial purpose | Suggested treatment |
|---|---|---|
| 0–8s | Ask why laptops become warm | Clean hook, one question |
| 8–16s | Identify the heat source | Actual processor photo, appropriate contained role |
| 16–24s | Explain the path | Guided process: chip gets hot → plate carries heat → fan moves air; exact sentence boundaries |
| 24–32s | Show the hidden construction | Actual cross-section photo, concise claim; identify hollow interior |
| 32–40s | Show where heat meets air | Actual fins/outlet photograph |
| 40–48s | Show how air moves | Actual fan photograph |
| 48–56s | Apply the concept | Source-confirmed ordered practical advice, e.g. use a firm surface and keep vents clear |
| 56–64s | Retrieval and payoff | Ask where heat goes, then recap the path clearly |

Do not count this plan, a still preview, or CI as a finished video. For each photo, use evidence from its actual subject rather than treating metadata alone as semantic approval. A creator can accept an eligible photo-role suggestion (only presentation changes) or keep standard layout; guided scene suggestions preserve original narration. Revisions must not silently select an image or insert unsupported facts.

Integration acceptance: `scripts/test-slides-mixed-editorial.mts` uses actual authenticated source review and catalog admission with hermetic transport, mixed V10 photo, guided process and statement rows, balanced captions, synthetic PCM timings, three selected preview admissions and one final admission. It asserts exact source bytes, source/narration/caption fingerprints, foreign-tenant and stale-rights refusal. With `IBISMUH_MIXED_CC0_ORIGINAL` set to the already downloaded exact image identified by `docs/quality/shared-media/commons-cc0-public-probe.json`, it additionally verifies the real original; this does not imply a live source API request or actual spoken/rendered output. Default CI is network-free and uses a generated JPEG. No cloud LLM, paid service, database schema or new worker. Once the combined branch is approved and CI green, produce the actual narrated MP4 separately and grade it against the existing visual rubric. Reassess the two-minute feature only after the shorter native output meets the quality bar.

## Next quality gate: narration-timed source photo signaling

V10's actual 64-second narrated export (#244, proof preserved) verified 1920 frames, four CC0 photo roles, two guided sequences, 16 caption cues, and no paid provider calls. Visual review still found the process cards text-heavy, the photos largely static, and the opening and conclusion spare. The next change targets meaningful **visual attention**, not arbitrary zoom or another backend.

Research: [Mayer (2021), evidence-based instructional-video principles](https://doi.org/10.1016/j.jarmac.2021.03.007) supports simultaneous relevant visual and verbal information, spatially adjacent labels, and removing distracting material. [Instructional technology review summarizing signaling research](https://pmc.ncbi.nlm.nih.gov/articles/PMC9762622/) distinguishes cues that point to already-present content from additional information. [Penn State assertion-evidence](https://writing.engr.psu.edu/assertion_evidence_EA.html) supports message headlines and actual visual evidence. A creator-reviewed target on the actual source photo is safer than an LLM guessing where a component is. A prepared image is not evidence of component motion.

The first bounded native renderer gate, **photo-signal-v1**, selects one adjacent concise literal spoken label (2–24 characters), an interior rectangular region in integer thousandths of the exact decoded bitmap, the exact source-image SHA-256 and one source sentence. The compiler checks the existing approved 48 kHz row and AudioReceipt's sentence clock; it refuses ambiguous or absent phrases, changed source, malformed/too-small/too-large regions, and <1200ms focus windows. It never estimates word timestamps or chooses a region from a keyword. The existing captioned landscape contained-photo treatment stays intact; the cue's double-contrast outline and label are mapped to the *actual* transformed bitmap on every frame and remain outside the caption band. The label cannot cover the target, headline or leave the image. No implicit cropping, provider call, new queue/database, or change to existing saved versions. Exact frame state and plan participate in reuse/cache identity. This is a private selected-preview renderer gate only; no saved-deck or Director authorization until verified and subsequently wired into the existing source review workflow.

The ordinary SL01E2 gate runs one 8-second selected native preview of a generated fictional raster and synthetic measured clock. Assert 240 frames, exactly 90 active frames (2–5s), exact image and source-clock refusal, existing caption/photographic QC, and independently decoded non-yellow/bright-yellow outline pixels before/during/after the selected sentence. Keep all old frozen pins/regressions; no additional standalone CI workflow. Do not claim actual speech or automatic semantic localization. Next visual comparison should use the already reviewed heat-pipe photo from #244: explicitly point to the visible hollow interior during its source sentence, then remove the cue. After real visual acceptance, expose precise source-bound region review and preserve the approved clock in a new, immutable authored format. Reuse existing source catalog, draft review and worker; then test the entire narrated 64-second output and address the sparse opening/ending. No extra provider or deployment costs.

### V11 normal authoring and production activation candidate

The private native signal gate passed ordinary CI on exact #245 head: 240 checked frames, 90 active frames, decoded marker pixels 0/6073/6120/0/0 at frames 30/75/120/180/239, both caption recalls 1.0 and all existing gates. The subsequent implementation makes one reviewed region per eligible captioned landscape photo available to the normal creator. The Creator/Director workspace suggests pointing to the evidence; the creator sees the authenticated exact image, selects opposite corners (or percentage inputs), chooses an actual narration sentence and enters a short literal label. It never guesses coordinates, inserts a fact, or applies the selection without a click. Changed photo/label/narration requires review or removal; normal draft submission binds the exact selection, and legacy saved versions remain unchanged.

New immutable V11 exists only if at least one explicit photo signal is present. It supports existing V10 guided process rows and all V9 caption-safe photo roles, with no music. Server authoring revalidates exact source SHA, source label and region; immutable revisions preserve old bytes. The measured local approval and any inherited take must compile the relevant signal plans against the exact approved full-program narration/caption fingerprint, sample clock and image identity. Preview and final enqueue server-owned plan seal, workers recheck it and exact rights, aggregate every selected scene's geometry/time QC, and playback verifies the same artifact receipt and plan. Old V1–10 and frozen source projection reverse byte-exactly through V10, V9 and V8. No schema, infrastructure, remote speech or extra inference service.

Normal CI retains the private gate's source/clock/admission/cache checks and moves its decoded marker and caption/geometry checks to the **actual authenticated worker-published V11 preview bytes**, avoiding a duplicate 240-frame render. Route fixture includes mixed V10 guided and V11 signal rows, standalone V11 without guide, wrong source/tenant/rights/timing/forged plan refusal, actual source and caption binding, preview and final admission, immutable V10 revision and private draft exact submission. Browser UI tests select a real synthetic uploaded image and commit a reviewed region; stale narration blocks creation. The next separately scoped actual example uses the already-reviewed real heat-pipe image and original approved narration; do not treat synthetic native CI or a creator-authored photo highlight as proof of automatic visual understanding or 10/10 video quality.
