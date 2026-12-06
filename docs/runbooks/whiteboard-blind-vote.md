# Whiteboard blind-vote program — the human reviewer's role (2026-12-06)

Status: ACTIVE · the release's single open gate · machinery `scripts/wb-blind-review.mts`
+ the pure law in `src/lib/ibismuh/whiteboard/blind-review.ts` · rubric
`docs/audits/w1-blind-rubric.md` (§5 = the v2 ten-dimension extension) ·
release receipt `docs/audits/phase4-release-2026-12-05.md` §4–5.

## Why this runbook exists

The Whiteboard Engine program's release conclusion is **PARTIAL**: every
machine-verifiable gate (A–H in the release receipt) is green with committed,
re-runnable receipts, but the plan's VISUAL gate — the human blind vote — has
zero votes recorded. The aggregate receipt reads `overall: "pending"` because
the machinery refuses to fabricate a verdict. This runbook is the role
document the program called for: who judges, what they see, what they never
see, and exactly how a vote session turns the release conclusion into an
upgraded or failed verdict — nothing else needs to change.

## The reviewer's role (who may judge)

1. **Independence.** A judge never sees the engine's internals, scene ids,
   asset names, genuineness receipts, `progressiveShare`, or even the order
   the engine drew scenes in. The blind machinery enforces this structurally:
   clips are keyed by opaque fingerprints (`item-<8-hex>`), the presentation
   order is deterministically scrambled, and the code→scene map
   (`private.json`) is **operator-only** — it must never leave the operator's
   machine.
2. **Minimum panel.** ≥ 3 independent human judges (the machinery's own
   `minJudges: 3`). More judges sharpen Krippendorff's α; three is the floor,
   not the target.
3. **Never the author.** Anyone who authored the benchmark scenes, tuned the
   engine for this release, or watched a non-blind render of the same clips
   is disqualified for this kit. If the panel is short, cut a fresh kit from
   a render the candidate has never seen in non-blind form.
4. **One judge, one ballot file.** Votes are per-(judge, criterion, item)
   and are merged fail-closed; a judge resubmitting changes their own rows
   only (same `judgeId`).

## The two instruments every judge scores

An item is scored on BOTH instruments. The blind criteria sheet decides the
pass-rate gate; the ten-dimension rubric decides the ≥ 4/5 release gate.

### Instrument 1 — the blind criteria sheet (pass / fail / flag)

Seven criteria, each with the judge-facing prompt embedded in the package
(`BLIND_CRITERIA` in `blind-review.ts`; the package prints them):

| criterion | the judge asks |
|---|---|
| `drawing-authenticity` | Does the drawing appear GENUINELY drawn stroke by stroke (an ink front following a pen), rather than an image revealed through a mask, wipe, or fade? |
| `hand-behavior` | Does the hand behave like a real artist's — following the ink front, lifting between strokes, traveling to the next stroke, parking OFF the artwork when done? |
| `text-legibility` | Is all text comfortably readable at final size — inside the frame, not clipped, not crushed into margins? |
| `camera-intent` | Do camera moves read as DELIBERATE framing decisions, not constant purposeless drift? |
| `board-continuity` | Do transitions feel intentional (pan, carried ink, clean swap) rather than a mechanical default eraser wipe every time? |
| `audio-visual-sync` | Do strokes and beats land ON the narration — the picture introduces what the voice says, roughly when it says it? |
| `overall-craft` | Taken as a whole, could this clip pass as a professionally produced whiteboard explainer (VideoScribe/Doodly class)? |

Verdicts: `pass` when the criterion holds, `fail` when it visibly does not,
`flag` when you cannot tell (unclear, too short, ambiguous). Flags are
excluded from the pass-rate denominator but reported. Whole verdicts only —
no "half pass".

### Instrument 2 — the ten-dimension rubric (1–5)

Anchors are frozen in `docs/audits/w1-blind-rubric.md` §1 (the nine W1
dimensions: stroke-naturalness, semantic-order, narration-alignment,
camera-readability, hand-realism, continuity, text-readability, audio,
comprehension) and §5.1 (the tenth: **ensemble-composition** — pose-diverse
casts seat as groups; counters display the narration's OWN numbers, never a
made-up reading; every board reads as a COMPOSED scene). Score whole numbers
1–5. `N/A` is allowed ONLY for `audio` in a silent lane. Watch each clip at
least twice: once whole, once paused at each scene's hold.

## The operator's session flow (start to receipt)

All commands run from the repo root. `validation/` is gitignored BY DESIGN —
kits and private maps never enter the repo; only aggregate receipts do.

```bash
# 0. One-time: make sure the render you are judging exists and its
#    receipt carries the scene clock.
#    (For the demo subject: validation/wb-demo/receipt.json + render/final.mp4)

# 1. CUT the blind kit — one clip per scene on its delivered clock,
#    every engine tell stripped, keys fingerprinted, order scrambled.
node --import tsx scripts/wb-blind-review.mts package
#    writes validation/wb-demo/blind-review/
#      package.json   ← the judge sheet (safe to distribute)
#      private.json   ← itemKey→sceneKey — OPERATOR ONLY, never distribute
#      clips/item-*.mp4

# 2. DISTRIBUTE: send each judge the package.json + clips/ directory.
#    Judges fill a votes file (format below) independently.

# 3. MERGE the votes (fail-closed: unknown criterion / verdict / item key
#    is refused with a printed reason and counted in the receipt —
#    never silently recorded).
node --import tsx scripts/wb-blind-review.mts vote --file judge-alice.json
node --import tsx scripts/wb-blind-review.mts vote --file judge-ben.json
node --import tsx scripts/wb-blind-review.mts vote --file judge-cleo.json

# 4. AGGREGATE — computes per-criterion pass rates, Krippendorff's alpha
#    (nominal, coincidence-matrix), and the verdicts into receipt.json.
node --import tsx scripts/wb-blind-review.mts aggregate
#    writes validation/wb-demo/blind-review/receipt.json
```

### The vote file format (one file per judge)

```json
[
  {
    "itemKey": "item-1a2b3c4d",
    "judgeId": "alice",
    "criterion": "drawing-authenticity",
    "verdict": "pass",
    "note": "ink front tracks the pen on every stroke",
    "recordedAt": "2026-12-06T09:00:00.000Z"
  }
]
```

`recordedAt` is ISO-8601; `note` is optional; anything outside the closed
vocabularies (`BLIND_CRITERIA` ids, `pass|fail|flag`, known `itemKey`s) is
REFUSED with a reason. Fix the file and re-run — the machinery never guesses.

### The release gate (what the receipt must say)

| Threshold | Value | Source |
|---|---|---|
| Independent judges | ≥ 3 | `minJudges: 3` |
| Pass rate per blind criterion | ≥ 0.8 (flags excluded from the denominator, reported separately) | `aggregateBlindVotes` |
| Inter-rater reliability | Krippendorff's α ≥ 0.667 (nominal; Krippendorff's own floor for tentative conclusions) | `aggregateBlindVotes` |
| Ten-dimension rubric | ≥ 4/5 average on EVERY one of the ten dimensions | release receipt §3–4 |

A non-computable alpha (all judges disagree completely, or too few judges)
prints as **pending** — it is a state the receipt can honestly hold, never a
fabricated pass. Below the judge floor the verdict is `pending` too.

## How the vote session closes the release

1. Commit the aggregate `receipt.json` (and the ten-dimension score sheets)
   into `docs/baselines/` (gitignore-safe: no private map, no clips).
2. Append one line to the release receipt's ledger
   (`docs/audits/phase4-release-2026-12-05.md` §6): the receipt path and the
   verdict it carries.
3. The conclusion upgrades or fails **exactly** as the receipt says:
   - all gates met → the release conclusion becomes **PASS** (visual gate
     verified);
   - any gate missed → the conclusion becomes **FAIL** with the failing
     criterion/dimension named — the next engineering cycle owns it
     (re-render, not re-brief, when α ≥ 0.667 says the judges agree; re-brief
     the judges first when α < 0.667 says they disagree with each other).

## The comparison law (do not break it while voting)

The `overall-craft` criterion invites a VideoScribe/Doodly comparison in the
judge's head. That is fine PER JUDGE; the PROGRAM's claim is not. No
parity/superiority claim against VideoScribe/Doodly may be recorded until the
SAME clip pairs are rendered on both sides and scored by the SAME judges on
the SAME rubric (the no-evidence-no-claim law, `w1-blind-rubric.md` §5.2).
The reference analysis
(`docs/whiteboard/reference-analysis-doodly-videoscribe-2026-11-30.md`)
documents the competitors' OBSERVED mechanics and is the template for that
run.

## Honesty laws this runbook rides (do not weaken)

- **Human-only scoring.** No AI proxy scores render quality. The machinery
  computes statistics; humans make verdicts.
- **Blind until merged.** Judges must not discuss before voting (the
  package's own instruction line).
- **Fail-closed intake.** A refused vote is printed, counted, and dropped —
  never silently accepted, never silently discarded.
- **The private map never leaves the operator.** If it leaks, the kit is
  burned: cut a fresh kit from a new render and re-vote.
