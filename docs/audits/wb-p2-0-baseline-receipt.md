# WB-P2-0 — the corpus-matched baseline receipt (the BEFORE picture)

**Date:** 2026-12-04 · **Aspect:** 16:9 (the reference corpus's register) · **Harness:** `scripts/wb-p2-0-baseline.mts` · **Definition:** `src/lib/ibismuh/whiteboard/p2-benchmark-scenarios.ts`

## What this is

The blind gate can only measure the corpus's standard if it judges the SAME
scene classes the operator's reference corpus shows. This slice authors one
scene per reference class — boardroom, machine-metaphor, network-diagram,
character-conversation, sketch-family, character-emotion — renders them
through the REAL `renderWhiteboard` pipeline, and records the honest before
picture every P2 slice is measured against. The receipts welcome FAILs: a
baseline that flatters today's library would make every later claim
unmeasurable.

The scenes are composed **from today's built-in library only** (the S64
starter set + S-PAK/S-PAK-2). That is the point: the baseline scores the
library that ships now, and the P2-C/P2-D supply slices re-render THIS
harness with their packs and re-run THIS gate.

## The delivered render (real bytes, real clocks)

| Receipt | Value |
|---|---|
| File | `validation/wb-p2/16x9/final.mp4` (gitignored binary; manifest committed) |
| sha256 | `19b3eb8182bf2694312eaceaa10d5243f3e9707f09d56e50634f4ad1bb6cd68b` |
| Frames | 1128 @ 24/1 fps, measured duration exactly 47.000 s, 8,972,930 bytes |
| Render wall time | 83.7 s (1920×1080, six scenes) |
| Machine-readable receipt | `docs/baselines/wb-p2-0-baseline-2026-12-04.json` (committed copy of `validation/wb-p2/receipt.json`) |

Per-scene delivered clocks (one class per scene, in frozen render order):

| Scene | Corpus class | Clock | Frames | progressiveShare |
|---|---|---|---|---|
| `p2-boardroom` | boardroom | 8.0 s | 192 | 100% |
| `p2-machine` | machine-metaphor | 8.5 s | 204 | 100% |
| `p2-network` | network-diagram | 8.0 s | 192 | 100% |
| `p2-conversation` | character-conversation | 7.5 s | 180 | 100% |
| `p2-family` | sketch-family | 7.5 s | 180 | 100% |
| `p2-emotion` | character-emotion | 7.5 s | 180 | 100% |

**progressiveShare 100% on every scene** — every stroke is genuinely drawn
along its own geometry (draw_path events; zero mask wipes, zero fades). The
craft MACHINERY is at the corpus standard, exactly as the gap table claims;
what the frames cannot show is the supply the library does not carry.

## The honest gap — pinned as data, not vibes

The unit battery pins the gap twice over:

1. **As annotations** (`P2_HONEST_GAP`, one per scene): what each class
   demands (`P2_CORPUS_DEMAND`, with the law references) vs what today's
   scene actually composed with.
2. **As structural absence** (word-boundary scans of the LOADED library):
   zero human-character assets (L2), zero furniture/room-kit assets (L3),
   zero diagram-grammar primitives — elbow connectors, dashed group boxes,
   medallions (L10), zero diegetic counter primitives (L10). The marks DO
   exist (`fx-burst`, `fx-exclaim`, `fx-mini-sparks`, `fx-underline`) — L12's
   supply half is present, the face they attach to is not.

What the probe frames show (extracted from the delivered MP4, mid-draw and
mid-scene): the boardroom draws a board, a chart, a handshake, a target and
a cup — nobody presents them; the conversation frame draws speech bubbles, a
pointing hand and an envelope — with nobody to speak. The before picture is
visible, not rhetorical.

## The blind gate status

The judge kit is cut on the delivered clock — one clip per scene, opaque
keys, scrambled order (`validation/wb-p2/blind-review/package.json`; the
itemKey→sceneKey map is OPERATOR ONLY and never leaves the operator's
machine):

- **votes: PENDING.** The gate machinery exists and the kit is ready;
  human judges have not voted. The receipt says so and the code pins it —
  no aggregate verdict exists until real judges return, and no slice may
  claim a win against this baseline on machine numbers alone.

## The pins (all green at `3ade355` + this slice)

- `wb-p2-0: the corpus-matched benchmark definition is pure, fixed and
  library-true` — six frozen ids, byte-identical builds across all three
  aspects, engine-gate validation against the REAL library, viewBox mirror
  cross-check, no-clip law on every mapped rect, the 47 s total clock.
- `wb-p2-0: the honesty law` — both annotations substantive per scene, the
  four structural absence scans, the marks-present check.
- `wb-p2-0: the harness script is committed`.
- Battery: **1143/1143** locally (1140 + 3), lint + typecheck green.

## What every later slice owes this receipt

Re-render THIS harness (same definition, new supply), probe the same frames,
re-cut the blind kit, and present before/after on the SAME classes — never a
different scene set, never a claimed improvement without the delivered
pixels. The blind gate's human votes are the verdict; everything else is
preparation for them.
