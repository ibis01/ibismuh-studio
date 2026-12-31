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

## Separate 30s comparison B: purposeful changes of hierarchy (not yet rendered)

A remains the completed historical six equal five-second visual baseline. B is an explicit isolated second proof using the same eight-claim source, same original five owned/uploader-attested PNGs and source hash pins from actual A. B uploads and verifies all five original assets, but selects only three: the opening overview, heat path and combined fan/fins. The processor and separate fins close-ups are intentionally left unused because the remaining diagrams cover the same teaching arc. There is no new media, hidden image generation, changed license, music, voice, paid provider, or automated AI layout claim. The authoring choices are curated, not generated by the rule Director. No renderer changes; both variants use the existing native V3 landscape workflow.

| Time | Treatment | Visible editorial purpose |
|---|---|---|
| 0–4 | Photo, original overview | Ask “How does laptop heat escape?” and show a complete cooling path. |
| 4–7 | Large statement | Identify the processor as the heat source without another repetitive split. |
| 7–14 | Original heat-path diagram plus 3 steps | Follow the component sequence, retaining “Heat pipe (some models)” and providing longer reading time. |
| 14–20 | Original fan/fins diagram | Show fins exchanging heat with the moving air, using actual fan/airflow drawing rather than an invented visual. |
| 20–26 | Text-only 3-step recap | “Air passes cooling fins”, “Fan moves air”, “Air exits through vents”. |
| 26–30 | Statement | “Keep the vents clear so air can flow”: concrete actionable payoff from the source. |

A used four identical photo-split layouts and one image-steps split (five image-based scenes total). B uses two photo splits and one image-steps split (three image-based scenes total). The existing photo CSS still requires a two-column layout (0.76:1.24, 720px card), and image-steps uses a two-column 1.02:0.98 split (740px card). Neither can become a full-bleed hero via supported authored controls; don't claim B fixes canvas utilization globally. Measure the actual rendered difference. No source claim about cooling rate or a particular model is added. Baseline source SHA verification is a hard gate: a re-encoded or different PNG is not silently accepted.

An independently approved **one-shot PR-opened** proof branch `proof/presentable-slides-laptop-cooling-ab` selects `STUDIO_SLIDES_VISUAL_PROFILE=editorial-b` on the same locked hosted dependency/Chromium path. The original branch still selects `baseline-a`, and omitted profile defaults to A; no rerun or normal CI expansion. After source review, run only the isolated B render (do not rerender A). The script keeps A and B artifact filenames unchanged inside separate run/head-namespaced artifacts and records B's explicit profile, original source SHA list, selected diagram count, exact persisted visible composition and preview start frame in its receipt.

Existing native authenticated handlers and durable worker must accept/return exact persisted layout, text, image binding and clock. B total 900 video frames; scene 3 preview 210 frames aligns to final frames [210,420), i.e. 7–14s. PSNR threshold unchanged 40dB, exact per-frame timestamps, zero black/audio/usage/provider fetches and one claim each. Decode settled frames at 100,195,385,570,750,880 (zero-based). Report actual measurements, not expected values as proof. If source SHA, native route, decode, parity or safety fails, stop with the first real failure; no automatic retry.

Review the actual A and B videos/contact sheets side-by-side under the existing rubric. Specifically check whether B's question makes sense in the first four seconds; whether the longer heat-path slide is readable and visually balanced; whether the fan/fins labels clearly convey the explanation; whether the three-step recap is a concise meaningful sequence rather than repetitive text; and whether the final action is clear. Watch movement and holds at real playback speed. A lower split-count alone is not an improvement, and a passing technical receipt is not a quality score. Any unchanged fixed-composition limitation remains a renderer follow-up, not an excuse to inflate quality.
