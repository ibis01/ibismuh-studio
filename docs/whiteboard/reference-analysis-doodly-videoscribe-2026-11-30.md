# Whiteboard reference analysis — Doodly / VideoScribe mechanics (2026-11-30)

Companion to `docs/whiteboard/gap-analysis-2026-11-30.md` (this directive's
gap analysis) and to the earlier studies already in-repo:
`docs/design/whiteboard-videoscribe-reconciliation.md` (the plan-vs-engine
reconciliation) and `docs/whiteboard/reference-review-2026-11-24.md` (the
open-source renderer review).

## Verification level — stated honestly first

- **BLOCKED (pixel-level):** frame-by-frame analysis of the two cited
  Doodly YouTube videos (`b2sCpa9ITpk`, `NoUNPVpVx2I`). The sandbox egress
  IP is datacenter-range and YouTube's playback endpoints answer every
  extraction attempt (web, android, web_safari player clients; node JS
  runtime) with "Sign in to confirm you're not a bot" — download is
  blocked without browser cookies, which this environment does not have.
  Four attempts, logged in this session. No frame of either video was
  decoded here.
- **VERIFIED (fetch-level):** `https://www.videoscribe.co/en/scribes/`
  returned HTTP 200 (76,747 bytes) — the showcase index confirms the
  public example set exists but is a nav-heavy page carrying no
  per-video technique data. Sparkol's old help-center deep links
  (`Draw-Mode-Options`) and a `features` path 404'd from this network.
- **VERIFIED (in-repo):** the engine's own reference study —
  `docs/design/whiteboard-videoscribe-reconciliation.md` — plus the
  W1–W7 stage records it maps. The engine's tremble law cites a
  "reference study" ratio (7.3:3 Hz pair, `timing.ts` §S139).
- **REASONED (documented product mechanics):** everything below marked
  [documented] is the publicly documented, long-stable behavior of the
  two products (their manuals, marketing materials, and a decade of
  public teardowns) — used as the benchmark mechanics, NOT copied
  assets. No proprietary artwork, branding, scenes, or code from either
  product is reproduced anywhere; all implementation in this directive
  uses original assets and the house engine.

## The twelve directive questions

### 1. How illustrations are divided into individual strokes [documented]

Both products consume **vector line art authored as separate strokes**.
Doodly imports SVGs and treats each path element as one drawable stroke
(their docs recommend "SVG with separate paths for each stroke");
VideoScribe likewise draws SVGs per path/contour. Neither product
segments a filled bitmap into strokes automatically — bitmaps only get
"image pop-in" or fade reveals unless traced upstream (VideoScribe's
notable exception: its "draw" effect on an imported image without SVG
data degrades to a mask reveal, which every experienced user learns to
avoid). **Ibismuh today:** same model, plus MORE — the engine additionally
traces uploaded rasters into real centerline strokes (`trace.ts`,
skeletonize → centerline → Douglas-Peucker, budget-capped) and validates
stroke authoring (`asset-validate.ts`: teleport / self-intersection /
caps / closed-direction / fill-after-outline / orientation).

### 2. Progressive vs reveal [documented]

The signature look of both products is **true progressive stroke
drawing** for vector art: the stroke appears along its own geometry
(arc-length reveal), not a wipe or fade. Reveal-style effects exist as
deliberate alternates (VideoScribe: morph, fade, move-in; Doodly:
fade/annotate) — professional scribes use them sparingly, mostly for
background blocks and pre-existing ink. **Ibismuh today:** dash-offset
arc-length reveal (`stroke-dasharray/dashoffset` from the SAME flattened
geometry the hand samples — the lockstep law), eased per stroke. The
honest exception is unchanged: traced raster remainders over the stroke
budget fade as a labeled remainder (`tracedSplitForScene`, 600 ms) —
never reported as drawing.

### 3. The hand follows the actual path [documented]

Both products track the stroke's current endpoint: the hand sprite's
pen tip is pinned to the reveal front. This is THE load-bearing realism
cue; a hand that glides independently of ink reads as fake instantly.
**Ibismuh today:** the tip rides `sampleAtLength` at the SAME eased
progress the ink front consumes (`penProgress`, the lockstep law), with
micro-tremble perpendicular to the tangent. Verified stronger than the
references on lockstep (references' hand art is a static PNG; the house
hand is pose-switching vector art with tip anchoring).

### 4. Stroke direction affects hand and drawing [documented]

Both products honor authored point order as draw direction, and both
expose per-object direction controls (VideoScribe's "reverse path"
per item; Doodly's draw-order/direction settings per asset). A path
authored right-to-left draws right-to-left. **Ibismuh today — GAP:** point
order is honored, but there is NO per-stroke direction override: no
reverse/flip metadata exists anywhere (`WhiteboardAsset` metadata is
role/penGroups/drawOrder/durWeight/framing/alts/a11y/textMode/roughness/
bowing — no direction). A stroke authored "wrong-way" draws wrong-way.
**This directive closes it** (exact command-level path reversal, §D2 of
the gap analysis).

### 5. Drawing speed varies between objects and strokes [documented]

In both products, per-object **animate time is an explicit authored
property** (VideoScribe: seconds per item, default ~2 s; Doodly: per-item
duration), and within a stroke the draw eases (fast attack, settle).
Experienced scribes deliberately slow the "hero" object and speed through
support ink. **Ibismuh today:** PARTIAL — speed varies WITHIN strokes
(sine-in-out `penProgress`) and BETWEEN strokes by length weighting
(`scheduleScene` length-weighted slices + derived-stroke factors), but
the authored per-asset `durWeight` metadata (added W3 for exactly this)
is **never consumed** — dead metadata. **This directive wires it** (§D4).

### 6. Pen lifts and transitions between objects [documented]

Both products keep the hand visible between strokes: pen lifts, moves
along a straightened path to the next start, slight lift arc, and the
hand arrives already holding the next stroke's pose. Cross-OBJECT moves
are slower (a visible travel beat — scribes choreograph around it).
**Ibismuh today:** EXISTS and receipted — W7 pen-up travel (eased lerp +
sine pen-lift bump, zero at both joints), pose arrival, tail park
(P0-A). The gap analysis records the one honest nuance: inter-object
travel time is the same law as intra-object travel (no per-object
travel-length pacing); acceptable, noted.

### 7. Complex illustrations constructed progressively [documented]

The reference workflow is layered authoring: major contour strokes
first, then internal details, then labels/arrows, then (optionally) a
fill pass — the ORDER is authored, and the camera often frames each
group. Both products honor explicit per-object order; VideoScribe adds
"move to" ordering via the timeline. **Ibismuh today:** EXISTS with three
layers — document order = draw order, `drawOrder` override, `penGroups`
semantic grouping + compounds (multi-object compositions with derived
placements) + choreography presets (order-only retiming), and the W3
validator's fill-after-outline law. The DEMO requirement (a complex
multi-object illustration with internal details, connectors, labels)
exercises exactly this.

### 8. Handwritten text animation [documented]

Doodly ships handwriting fonts that draw as stroke data; VideoScribe
converts text to SVG outlines and draws them. Letter-by-letter timing
follows the stroke schedule. **Ibismuh today — GAP (the excellence
program's D3):** the engine has REAL handwriting (committed Caveat glyph
outlines, full ASCII, one path per contour, pen-ridden, OFL-licensed,
sha-pinned table) — but every production text asset renders the marker
wipe (mask reveal over browser `<text>`); glyph mode is opt-in metadata
used by ONE emphasis asset. **This directive flips production text to
handwriting by default through the planner + demo** (§D5), with the
two-level honest fallback (per-text, per-asset) preserved.

### 9. Camera pans, zooms, reframes [documented]

VideoScribe's signature is the large-canvas scribe: the camera pans and
zooms BETWEEN objects (each item framed while drawn), with zoom clamped
to keep the current object readable; Doodly uses per-scene canvas
moves/zooms keyframed on a timeline. In both, camera moves happen
between drawing beats, not during them (distracting). **Ibismuh today:**
EXISTS — the W5 camera director builds beat focus rects from REAL
flattened geometry, eased travel completing BEFORE stroke onsets
(policy `checkOnsetStability`), zoom clamp [1, 1.6] in-only + closing
settle, containment law, speed law. The camera does not track the
active stroke tip — by policy (onset stability), matching the
references' own restraint. No gap worth code; the DEMO proves it.

### 10. Narration determines drawing timing [documented]

In both products timing is authored per object on the timeline against
the voice track; neither auto-aligns to speech content (VideoScribe's
voiceover module aligns scene boundaries, not strokes). **Ibismuh today:
STRONGER than the references** — measured VO owns the scene clock
(explicit > ffprobe-measured VO + tail > 2.6-wps estimate), and the
W4 anchor ladder lands strokes on SPOKEN WORDS (ASR/silence-aligned
per-word spans → beat windows), degrading honestly to the estimator.
The DEMO must exercise the real-VO path end-to-end.

### 11. Scene transitions [documented]

References cut between ideas with either a clean board cut, an erase,
or a carried-canvas pan (VideoScribe's continuous canvas; Doodly's
scene transitions library). **Ibismuh today:** EXISTS — the W6 continuous
canvas (BoardPolicy clean/continuous, carry/exit keep/fade/erase/
pan-away) + page-turn SFX on clean-board starts.

### 12. Which effects are genuine stroke animation vs reveals [documented]

References: vector path drawing = genuine; text (pre-outline
conversion) = genuine after conversion; imported bitmaps, fills, and
morphs = reveals by design, labeled as such in the UIs. **Ibismuh today:
PARTIAL on the ACCOUNTING, not the mechanics** — the mechanics are
genuine (dash reveal) and the traced remainder is honestly faded, but
the render result never STATES the accounting: nothing in the manifest
counts progressive strokes vs mask-wipe texts vs faded fills vs traced
remainders. **This directive adds the genuineness receipt** (§D6) so no
render can silently pass off reveals as drawing.

## Capability matrix (directive requirement → references → Ibismuh)

| Directive capability | Doodly / VideoScribe [documented] | Ibismuh at HEAD b1d4bbe | Verdict |
| --- | --- | --- | --- |
| Progressive stroke reveal | genuine arc-length draw | dash reveal, lockstep law | EXISTS (benchmark-proven) |
| Per-stroke timing/delays | authored per item | fill law + beat windows + explicit events senior | EXISTS |
| Stroke direction control | per-item reverse | NONE | **GAP → D2** |
| Variable speed between objects | authored seconds per item | length-weighted only; `durWeight` dead | **GAP → D4** |
| Hand follows path + rotates | tip-follow; fixed-ish hand | tip-follow + tremble; **rotation computed, dead in applier** | **GAP → D1** |
| Pen lifts / travel | visible lifts | W7 travel + park | EXISTS |
| Complex illustrations | layered authoring | drawOrder + penGroups + compounds + validator | EXISTS (demo proves) |
| Handwritten text | stroke fonts / outlines | glyphs exist; production uses mask wipe | **GAP → D5** |
| Underline / emphasis | manual underline assets | authored underline paths; none generated | **GAP → D3** |
| Camera as storytelling | pan/zoom between beats | W5 director + policies | EXISTS |
| Narration sync | manual timing | measured VO + word anchors | EXISTS (stronger) |
| Honest accounting | UI labeling | mechanics honest; no receipt | **GAP → D6** |
| Deterministic output | n/a (desktop tools) | pure frame plan, byte-stable | EXISTS (house law) |
| Real MP4 + inspection | n/a | engine + QC + parity harness | EXISTS (demo delivers) |
