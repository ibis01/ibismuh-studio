# WB-P2 AFTER — the competitive-standard programme's closing receipt

**Date:** 2026-12-04 · **Harness:** `scripts/wb-p2-after-harness.mts` · **Slices landed:** P2-0, P2-A, P2-B, P2-C, P2-D, P2-E, P2-F

## What this is

The programme's closing measurement. Two renders, one receipt:

1. **The frozen-check** — the P2-0 baseline definition re-rendered exactly
   as it shipped. The law: the library grew by three packs (S-PAK-3, S-PAK-4)
   and two engine laws (the paper registers, the punchline ordering), so any
   change in the frozen render is a regression, loudly.
2. **The AFTER render** — the SAME six corpus classes re-authored WITH the
   new supply, rendered, blind-clipped, packaged.

## The frozen-check: PASS (byte-identical)

| Receipt | Value |
|---|---|
| Re-render sha256 | `19b3eb8182bf2694312eaceaa10d5243f3e9707f09d56e50634f4ad1bb6cd68b` |
| Committed baseline | `19b3eb8182bf2694312eaceaa10d5243f3e9707f09d56e50634f4ad1bb6cd68b` |
| Verdict | **IDENTICAL** — the frozen baseline survives the library growth; the additive law held end to end |

## The AFTER render

| Receipt | Value |
|---|---|
| File | `validation/wb-p2/after/final.mp4` (gitignored; manifest committed) |
| sha256 | `a5812a9ee8795daf3a5c83ceb420dd6792203866782ffc781eae0450e72e783e` |
| Frames | 1128 @ 24/1 fps, exactly 47.000 s, 7,879,052 bytes |
| progressiveShare | **100% on every scene** — everything genuinely drawn |

Per-scene delivered clocks (one corpus class per scene, frozen order):

| Scene | Corpus class | Clock | The new supply riding |
|---|---|---|---|
| `p2-boardroom` | boardroom | 8.0 s | the presenter (char-present), the desk, the chair, the shelf, the plant, the ground line, the diegetic counter |
| `p2-machine` | machine-metaphor | 8.5 s | the gears + the diegetic counter drawn as part of the machine (L10) |
| `p2-network` | network-diagram | 8.0 s | the dashed cluster box, the medallion avatar, the elbow connectors (L10) |
| `p2-conversation` | character-conversation | 7.5 s | TWO figures with the speech between them; the attached speech bubble (L2+L12) |
| `p2-family` | sketch-family | 7.5 s | the family IS there (char-family-hands), on a ground line (L2+L3) |
| `p2-emotion` | character-emotion | 7.5 s | the marks hang AT the character — sweat, tick, bubble attached to the head (L12) |

The before/after on the delivered pixels: the P2-0 baseline's conversation
frame drew speech with nobody to speak; the family frame drew the world
around people who were not there; the boardroom drew a board with nobody at
it. The AFTER frames draw the people, the furniture, the connectors, the
counter — at the same clocks, on the same harness definition, with
progressiveShare 100% both times (the craft machinery never moved; the
SUPPLY moved).

## The blind gate status

The judge kit is cut on the AFTER clock (`validation/wb-p2/after/blind-review/`):
one clip per scene, opaque keys, scrambled order, the private map operator-only.

**votes: PENDING.** The honesty law stands — no aggregate verdict exists
until real human judges vote on the kit. The programme's claim is
deliberately narrow: the corpus's supply gaps are CLOSED structurally
(positively-pinned library scans) and VISIBLY (the delivered frames); the
"does this pass as a professionally produced whiteboard explainer"
question belongs to the judges, and the kit is ready for them.

## The slice ledger

| Slice | PR | What landed |
|---|---|---|
| P2-0 corpus baseline | #57 | the six classes authored on the frozen library; the before picture; the blind machinery |
| P2-A accent law | (prior, #54 wave) | ONE accent per scene; the secondary palette collapses |
| P2-B paper registers | #58 | plain/cream/grey-grain/crumpled — designed surfaces under the ink, deterministic, preview ≡ final |
| P2-C character supply | #59 | S-PAK-3: 12 faceless-minimal figures, one design language, weight hierarchy baked |
| P2-D env + diagram kits | #60 | S-PAK-4: desk/chair/shelf/plant/ground-line; elbow connectors, the hand-dashed box, medallion, the diegetic counter |
| P2-E punchline ordering | #61 | the accent lands as the beat's final word (ink → accent → mark), additive-absent byte-identical |
| P2-F emotion marks | #62 | sweat/tick/bubble + the attach-to-character law (head anchors, one-writer resolution) |

Battery: 1150/1150 · lint + typecheck green · the frozen baseline
byte-identical through every slice.

## What remains honest

- The human blind votes (W-series AND this P2 kit) are PENDING — the gate
  machinery is ready, the judges have not voted; no machine number claims
  the "professionally produced" verdict.
- The gap annotations now name the NEXT honest gaps (the audience ENSEMBLE,
  the director's by-feeling mark choice, the counter's data wiring) — the
  same law that made the before picture measurable keeps the after picture
  honest.
