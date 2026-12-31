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

## Real-photograph acceptance candidate (explicit opt-in, not a new engine)

The existing diagram proof deliberately uses stylized schematics. This separate native V3 benchmark addresses the user's realism feedback without pretending that a static photo demonstrates a dynamic process or that photos show one device. Use the original system-path diagram for s1, actual separate-device photos for s2–s5, and a concrete text/steps close for s6. Photos are **CC0 1.0**, not creator-owned by the fixture user. Source pages were reviewed and actual images inspected; each exact original file was retrieved with HTTP 200 and SHA-256 measured. Keep contain fit, no crops/semantic animation, no automatic Director selection or diagram-focus treatment. The original diagram is still accurately schematic, not a rendering of any photographed laptop.

| Scene | Photographer / edit credit | Source/version | File version UTC | Bytes | SHA-256 | Actual visual content |
|---|---|---|---|---:|---|---|
| s2 | Vitaly Zdanevich | [Commons version](https://commons.wikimedia.org/w/index.php?oldid=1098289277&title=File%3ALaptop-intel-core2duo-t5500.jpg) · [file](https://upload.wikimedia.org/wikipedia/commons/3/36/Laptop-intel-core2duo-t5500.jpg) | 2020-05-17T04:03Z | 327090 | `7d4f572ea4ca1e28146244b015637db7b92339851cc19489b86181ad33d476fd` | Detached Intel Core 2 Duo processor and socket, Sony VAIO VGN-C140G |
| s3 | Epbernard; retouched by Jacek Halicki | [Commons version](https://commons.wikimedia.org/w/index.php?oldid=1049403989&title=File%3ALaptop_CPU_Heat_Pipe_Cross_Section.jpg) · [file](https://upload.wikimedia.org/wikipedia/commons/c/ca/Laptop_CPU_Heat_Pipe_Cross_Section.jpg) | 2023-03-21T13:30Z | 742119 | `1fa0e8af2a13ea1c9528394257ff7574723fe95daf3b2cc59e494ca851d013e8` | Cross-section of copper heat pipe from 2008 HP laptop; interior and millimeter ruler visible |
| s4 | Pittigrilli | [Commons version](https://commons.wikimedia.org/w/index.php?oldid=1086329721&title=File%3AOutlet_of_microprocessor_fan_and_VGA_connector_on_Lenovo_ThinkPad_T410_laptop.jpg) · [file](https://upload.wikimedia.org/wikipedia/commons/6/62/Outlet_of_microprocessor_fan_and_VGA_connector_on_Lenovo_ThinkPad_T410_laptop.jpg) | 2024-02-04T14:22Z | 4440285 | `6e737e086b7c0ef9f445bb19310d7d00726f3f0fdf28cc6cf16f9a70653cd005` | ThinkPad T410 exhaust outlet and copper cooling fins visible beside VGA connector |
| s5 | Flanoz | [Commons version](https://commons.wikimedia.org/w/index.php?oldid=1199106534&title=File%3ALaptop_fan.jpg) · [file](https://upload.wikimedia.org/wikipedia/commons/1/1a/Laptop_fan.jpg) | 2021-09-15T15:01Z | 5738590 | `13705017815e3f0ae8dd9244eb3e7979505dfa5c48e75b1398f3c09d7da7afb6` | ThinkPad x240 blower fan, copper pipe and housing held in hand |

One-shot branch `proof/presentable-slides-real-photos` only, first run attempt only: exact immutable known image bytes are imported into a private fixture directory before the hermetic native proof starts. All four downloads are bounded and checked; no fallback URL or replacement image. The script decodes, rotates and resizes to max 1600px without crop/upscale, strips metadata, then uses the authenticated normal CC0 upload route, checks actual normalized private WebP bytes against the returned hash/geometry and records original, prepared and normalized SHA-256 in the receipt. No original JPEG/EXIF or fixture database is included in the evidence upload. Source credits remain in the receipt. Native caps are 10 MiB submitted and 24 MiB stored; fail closed on mismatch. The final proof is not yet run.

Required acceptance: valid version 3 silent landscape deck, six 5s scenes and exactly four distinct reviewed CC0 photo hashes, normal authenticated creation/preview/final queue (2 terminal jobs), full 900 frames 1080p30, selected scene 3 preview 150-frame parity ≥40dB, no black frames/audio/provider usage/outbound calls in proof; actual final/contact/preview human inspection for useful framing/legibility and relevance. This demonstrates creator-curated photo sourcing, not automated image intelligence or a quality score. No original A/B/V8 artifact or receipt is overwritten.

Preflight in disposable cloud (Sharp 0.35.6, not the lock-pinned worker): all four exact source hashes matched again; actual decode/resize/lossless WebP then same re-encode operation produced respectively 1,791,686 B (1200×1600 CPU), 1,204,688 B (1373×932 pipe), 2,191,756 B (1600×954 vent), and 1,787,292 B (1200×1600 fan). The preflight output had no EXIF/IPTC/XMP and each prepared/normalized hash matched within this runtime. Worker normalization hashes will be recorded from actual private persisted bytes, not assumed equal across versions.

## Private photographic editorial composition proof (not a new production deck version)

Same exact CC0 source bytes, authenticated V3 six-scene 30s creation and titles as the real-photo proof. Opening original whole-path schematic and action close are unchanged. Explicit s2/s5 portrait-detail role places the taller image on the left with clean title to the right; explicit s3/s4 landscape-detail role gives the landscape image the main stage below the title. Neither crops. Each selected photo-card contains only the complete bitmap, starts fully opaque at 0.94 scale, advances monotonically to 1.0 over frames12–90, then holds. All title words remain static and fully visible; body camera stays hold. This is subtle optical reframing, not semantic object motion, a captioned/narrated proof, or a learning outcome claim.

Proof-only branch `proof/presentable-slides-photo-editorial` on opening attempt1. Download the same pinned originals before hermetic rendering. Source persists as ordinary V3; the private renderer receives an exact four-scene proof map, never persisted or accepted by public routes. Reuse the actual standard private renderer to measure only four selected baseline clips (no replay or mutation of old proof artifacts), render one editorial 900-frame full clip, and two selected 150-frame previews (one per role). Validate computed DOM title/bitmap separation, title and image containment, role-specific actual CSS, stable title, opacity 1, image-card scale and monotonicity, min bitmap area ≥1.5× corresponding baseline settled frame **on all affected 600 frames**, computed dark/light text contrast ≥4.5 and 12px minimum gap. Verify native full geometry/timing/black-frame/no-audio QC and decoded preview/full parity ≥40dB for all300 preview frames; geometry parity exactly equal. Private scope, no queue/editor export claim, no provider calls, old defaults and prior artifacts unaffected. The final contact needs human readability/relevance inspection before rating.

Designed 1920×1080 geometry: standard image box ~953×684; portrait editorial 710×924 box contains 693×924 bitmap for 3:4 (min scaled area ~565k px²; baseline ~351k). Landscape 1360×864 contains entire 1.47–1.68 ratio photos (min scaled area ~972k to ~973k vs baseline ~617k/~542k). These are deterministic layout bounds, not actual browser measurements. Current V8 remains a different restricted recipe; no new persisted selection or activation.
