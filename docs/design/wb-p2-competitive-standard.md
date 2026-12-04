# WB-P2 — The Competitive Standard: Research, Gap Law, and the Engine Plan

**Status:** research receipt (WB-P2 gate 0)
**Corpus:** 10 operator-supplied reference frames (2026-12-04 upload set) — professional
whiteboard-explainer work of the VideoScribe / Doodly / Yum-Yum class.
**Method:** every frame deconstructed (§1), distilled into craft laws (§2), each law compared
against the engine's ACTUAL code at main `59444ad` (§3), then a phased plan whose every slice
carries an evidence gate (§5). No claim below is made without either a corpus receipt or a
source receipt.

---

## §1 The corpus, deconstructed

| # | Frame | What it is | The craft it carries |
|---|-------|------------|----------------------|
| 1 | Storyboard + character sheet (KDL) | 6 composed scenes + 5 standing characters | Bespoke line art, uniform confident stroke; hair as solid-black fill; environment depth (shelves, lab bench, microscope, flasks, clothes rack); brand integrated into props (cloche, lab bag); character consistency across scenes |
| 2 | Boardroom (VideoScribe class) | 9+ characters around an ellipse table | **Selective color emphasis**: the whole scene is line art EXCEPT the discussed character (grey suit + red tie) and ONE orange diagram arrow; correct ellipse-perspective occlusion (tabletop clips characters); grey flat fills on chairs/suits as a middle tone; the hand's tip exactly ON the growing arrow (the emphasis element arrives LAST — the punchline law) |
| 3 | Hotel-brain scene | Two characters + props on a desk line | **Line-weight hierarchy** (thick silhouette outline, thin interior detail); warm dark-brown ink, not `#000`; detail-density as an attention tool (dense spiral brain vs clean vampire); full-width ground plane |
| 4 | Office pair | Two characters interacting at a desk | Relational posing (hand on chair, mirrored gaze direction = narrative); furniture occlusion (desk hides legs); expressive faces with directed pupils |
| 5 | Network diagram | Nodes + connectors infographic | Diagram grammar: **elbow connectors** (right-angle routes, rounded joins), **dashed group boundary** around a subgraph, avatar **medallions** (double-ring circles), flat-black emphasis fills (screens, doc lines, @) |
| 6 | Sketch family | Loose gesture register | A DIFFERENT lane: bold overlapping sketchy strokes, rounded caps, exaggeration, drawn-in motion marks ("!!" ticks) — style as a first-class choice |
| 7 | Vintage man (crumpled paper) | Fine-pen historical register | **Paper texture background** (crumpled); thin elegant ink with hatching for shading (lapels, hair); period-costume detail; generous negative space |
| 8 | Yum Yum machine | Machine-metaphor scene — the corpus's best frame | **The one-accent law executed perfectly**: everything is black line art except ONE flat orange rectangle behind the gears; **diegetic data counters** (COST 20 / TIME 35 / REVENUE 47 — handwritten labels, solid-black display boxes, the data lives INSIDE the drawing); hatched funnel/legs, stippled table edge; **deliberate negative space** reserved for the next content (draw-ahead composition) |
| 9 | Storyboard grid (BUDDY NETWERK) | 6-panel narrative storyboard | Every panel a COMPLETE composed scene (furniture, plants, floor line); numbered beat badges; diegetic speech bubble; faceless-minimal figures kept alive by gesture; small solid blacks (cats, caps, screens) as eye guides |
| 10 | Overwhelmed worker | Character-emotion scene | **Character-only limited palette** (brown hair, skin tone, yellow earring — the ONLY color; props stay line art = empathy focal point); grey speckled paper ground; emotion marks (exclamation ticks); props carry micro-detail (chart thumbnails on the papers) |

---

## §2 The craft laws (distilled)

- **L1 — Scene-as-illustration.** A scene is ONE composed drawing: environment + characters +
  props with occlusion and a ground plane. Never scattered floating icons.
- **L2 — Character supply.** Recurring, consistent, expressive characters (both the
  clean-line and faceless-minimal registers). Characters are the corpus's protagonists.
- **L3 — Environment kits.** Furniture, ground planes, plants, appliances — pieces characters
  can sit at, stand behind, be occluded by.
- **L4 — The ink law.** One ink (near-black or warm dark), ONE accent color per scene, and
  flat-black / grey fills as punctuation. Color = attention, never decoration.
- **L5 — Line-weight hierarchy.** Silhouette strokes thicker than interior detail strokes.
- **L6 — Draw-order storytelling.** Base → detail → accent. The emphasized element is drawn
  LAST, on its narration beat — the punchline law.
- **L7 — Hand/tool pairing.** A hand whose tool matches the register (marker / pencil / fine
  pen / brush), tip exactly on the ink front, parking off the artwork when done.
- **L8 — Surface law.** Paper is a designed surface: white, cream, grey grain, crumpled
  texture — always under the ink, deterministic, export-safe.
- **L9 — Texture craft.** Hachure / cross-hatch / stipple shading INSIDE drawings (not just
  outlines).
- **L10 — Diagram grammar.** Elbow connectors, dashed group boxes, medallion avatars, and
  DIEGETIC data (counters drawn as part of the machine, not overlaid captions).
- **L11 — Style registers.** Clean-infographic / sketch-gesture / fine-pen lanes as
  first-class per-project choices.
- **L12 — Emotion & motion marks.** Sweat drops, exclamation ticks, drawn speech bubbles.

---

## §3 The honest gap table (engine at main `59444ad`)

| Law | Engine reality (source receipt) | Gap | Severity |
|-----|--------------------------------|-----|----------|
| L1 | Director composes scenes from the library (beat-plan, compounds); **no environment supply to compose** | supply | **CRITICAL** |
| L2 | Library packs: `library-pack.ts` 55 assets + `library-pack-2.ts` 50 — **all object icons on a 120-grid (apple, umbrella, sun…); ZERO human characters** | supply | **CRITICAL** |
| L3 | Z-order + occlusion machinery exists (compose order); **zero furniture/room kit assets** | supply | **CRITICAL** |
| L4 | Packs carry a SIX-color clipart palette (`INK #1d3557`, BLUE, RED, TEAL, GOLD, GREEN); no per-scene accent token; no black/grey punctuation fill lane | engine + supply | **HIGH** |
| L5 | Per-path stroke widths ride the assets; no hierarchy law in normalization | supply (bake into assets) | MEDIUM |
| L6 | **READY**: `BeatPurpose = setup/subject/action/support/emphasis` + order-monotonic law + `fx-*` punctuation beats — the grammar is exactly the corpus's draw-order law; the library just has nothing layered to feed it | engine ready | LOW-MED |
| L7 | `HandStyle = marker/pencil/chalk`, W7 side, hand parking laws, ink-front following — machinery at standard; hand ART is SVG-drawn (references use photoreal composites — a style decision, not a defect) | minor | LOW |
| L8 | `sceneBackground: "#ffffff" \| "#f8f5ee"` only; no grain/texture surfaces | engine | MEDIUM |
| L9 | **AT STANDARD**: `fills.ts` true polygon-clipped hachure/cross-hatch/zigzag/dots, per-shape seeded, budget-clamped | none (assets must USE it) | LOW |
| L10 | No elbow connector / group box / medallion / data-counter primitives | supply + one compound class | **HIGH** |
| L11 | 5 recipes + roughen.ts + sketch.ts + global sketch passes — the lane machinery exists | small | MEDIUM |
| L12 | `fx-*` punctuation slot exists in the beat grammar; a handful of mark assets missing | supply | LOW-MED |

**The single structural finding:** the engine's CRAFT MACHINERY (progressive stroke reveal,
beat grammar, camera director, fills, roughening, recipes, blind gate) is largely AT the
reference standard. The gap is concentrated in **SUPPLY** — the library is an object-icon
library, and the references are character + environment + diagram driven — plus **two small
engine laws** (the accent law L4, the surface law L8). This is good news: it means the road to
the standard is asset acquisition + two contained engine slices, not a renderer rewrite.

---

## §4 The measurement plan (how we PROVE we reached the standard)

1. **The blind gate is already the law** (`blind-review.ts`): every render judged blind on
   7 criteria incl. `overall-craft` ("could this pass as a professionally produced whiteboard
   explainer (VideoScribe/Doodly class)?"), ≥3 judges, pass-rate ≥ 0.8, Krippendorff's
   alpha ≥ 0.667. The `overall-craft` criterion IS the user's standard, verbatim.
2. **Corpus-matched benchmark scenes** (add to `benchmark-scenarios.ts`): boardroom,
   machine-metaphor, network-diagram, character-conversation, sketch-family, character-emotion
   — one per reference class, so the blind gate judges the SAME classes the corpus shows.
3. **Baseline first**: render the corpus-matched set with TODAY's library → the blind package
   → the honest FAIL receipts are the before picture. Every slice re-runs the gate.

---

## §5 The plan (WB-P2 slices, each with an evidence gate)

| Slice | Scope | Files | Evidence gate |
|-------|-------|-------|---------------|
| **P2-0 Baseline** | Author the corpus-matched benchmark scenes; render; blind-package | `benchmark-scenarios.ts`, render scripts | the before-receipt (honest FAILs welcome) |
| **P2-A The ink law** (L4) | Single ink + per-scene `accent` token; tagged accent/fill slots ride the applier; pack palette migration (ink `#1a1a1a`-warm option); black/grey punctuation fills | `storyboard.ts` (types), applier/compose, packs, `profiles.ts` | rendered before/after of one scene; accent-count QC pin |
| **P2-B Surface lanes** (L8) | Paper surfaces: grey grain, cream (exists), crumpled — deterministic SVG pattern layers UNDER the ink; per-recipe field; preview ≡ final holds (same compose) | `compose`, `profiles.ts`, `recipes.ts` | rendered sample per surface; determinism pin (same bytes twice) |
| **P2-C Character supply** (L2) | The trace-to-stroke character pipeline: generate/author line-art characters → trace → validate (`asset-validate.ts`) → Character Pack 1 (10–14 figures, consistent design language, clean + faceless-minimal registers, per-path weight hierarchy baked) | new pack module, asset-store | a rendered character-conversation scene passing `asset-validate` |
| **P2-D Environment + diagram kits** (L1, L3, L10) | Furniture/room kit (desk, chair, shelf, plant, ground line); elbow connector + dashed group box + medallion compounds; the diegetic counter compound (handwritten label + black display box + drawn digits) | compounds, new packs | a composed office scene + a network-diagram scene |
| **P2-E Punchline ordering** (L6) | Accent-last compile law: the emphasis beat's accent/diagram element draws LAST on its narration beat (the fx slot extended to tagged accent assets) | beat-plan compiler | before/after video; anchor-alignment pin stays green |
| **P2-F Emotion marks** (L12) | Mark pack: sweat, ticks, speech bubble; attach-to-character placement law | small pack + placement | rendered emotion beat |

**Order:** P2-0 → P2-A → P2-B (cheap engine wins, immediate visible lift) → P2-C → P2-D
(the supply build — the big lever) → P2-E → P2-F. Every slice: dedicated branch, PR, CI green,
real rendered evidence, blind-gate re-run — never a claim without the video.

---

## §6 What this research deliberately does NOT claim

- The hand art (SVG vs photoreal) is a STYLE decision — the corpus mixes both; our SVG hands
  are legitimate. If the blind gate flags `hand-behavior` (not `hand-look`), the behavior laws
  (ink-front, parking) are already pinned.
- The blind gate needs HUMAN judges — the machinery exists; the receipts will print "pending"
  until real judges vote. That honesty is the law.
- No renderer rewrite is proposed anywhere: the gap is supply + two contained laws.
