# GFX-SPRINT-02 — evidence

Sprint: professional 2D motion-graphics engine, first repair and production
brief (GFX-02.md sections A–E). Branch `integration/gfx-professional-engine`,
PR #130. Base reference `fd2c4cf4`; corrected-tree films rendered at the
commit recorded in each receipt (`sourceRevision.commit`).

## What is committed here (receipts law)

Media (.mp4) is delivered to the owner as artifacts; this directory carries
per film the render `receipt.json` (ffprobe-measured, sha256-pinned, and
pinning the strict-write doc hash), the `contact-sheet.png`, and
`SHA256SUMS.txt` covering the mp4 + every representative frame. The strict
`graphics-doc.json` is deterministic — rebuild it with the driver command
below; its exact sha256 rides the receipt (`doc.strictWriteSha256`).

## Programs

| Film | Topic | Duration | Surface | Scenes |
|---|---|---|---|---|
| film-a | How Solar Energy Becomes Electricity (GFX-02 corrected tree) | 72.00 s | 1920×1080@24 | 8 |
| film-b | The Numbers Behind a Solar Home — illustrative data, exact math | 50.00 s | 1920×1080@24 | 6 |
| film-c | How a Letter Reaches Your Door — process, unequal routes | 52.00 s | 1920×1080@24 | 6 |
| film-portrait | 9:16 layout check (§B narrow law) | 9.00 s | 1080×1920@24 | 1 |

Owner artifact hashes (delivered set, incl. the kit reference):

```
1dcfd3bc9b59077ae9d978e0813c35951ebc815f0c333ceb4744a61e8207da62  film-a.mp4
c4b2e1639edcd5a82ba14f47e8e66c74867aba9c595d90fdb08937ef5a94b571  film-b.mp4
b3781502f6f8bc1989ba96a89464b0079254cee4adaac07a5ab1143107e82c63  film-c.mp4
ba37325c5a943d88c88aa755920537b3a6360ff539c327aa1565bf5f8f84600f  film-portrait.mp4
2061db085c066ecea65b3f3eb78017de0b13c25730f95bc7c282f11e47f00c19  reference-Solar-Flow.mp4 (kit input)
```

Determinism: the delivery set was rendered twice (two independent sandbox
sessions) with byte-identical sha256 for all four films.

Audio (honesty law, §D): no narration audio is rendered — no approved voice
provider exists in this sandbox, none was paid, none fabricated. The
narration copy rides each doc (`narration` fields); the sound/sync rubric
dimension stays UNVERIFIED until a measured voice track exists.

## Before/after (the §A repair, pixel-measured)

Original renderer vs GFX-02-R2 (counts = amber-stroke pixels, blue<100,
1920×1080, sharp SVG rasterizer, times 1.600/1.830/5.000 s — kit table
reproduced exactly):

| Geometry | Original | Patched |
|---|---|---|
| horizontal | 0 / 0 / 0 | 0 / 1667 / 2597 |
| vertical | 0 / 0 / 0 | 0 / 633 / 991 |
| offset | 0 / 271 / 450 | 0 / 579 / 898 |
| diagonal | 0 / 454 / 707 | 0 / 469 / 721 |

Browser (real Chromium + the ONE applier): horizontal 0/1540/2431, vertical
0/601/941, offset 0/530/825, diagonal 0/473/730 — rasterizer variance as the
brief predicts; all asserts pass. The film-a sun-ray frames show the repaired
reveal (contact-sheet tile 2).

## Motion vocabulary exercised (§C, real usage)

- film-c scene-2: the letter rides the conveyor route (compilePathFollow,
  vertex-exact keys, tip ≤2 px, corners as keyframes).
- film-c scene-4: the truck rides the uneven town route (same table law).
- film-c scene-3: the scan lane draws stroke-by-stroke
  (buildSequentialIcon — TrimModifier windows via authored semantic group).
- film-b scene-5: the year trend draws as a polyline derived from THE data
  table; the peak callout sits on the July vertex.
- film-b scenes 3/4: bar lengths = value/scaleMax × box (engine law, pinned
  by battery section 3); counters land exactly on fixture values.

## Composition gates (§B)

- Every film-b/film-c callout is authored through the solver
  (resolveCalloutTarget by element id + named anchor; stable-side ranking).
- Portrait: verified manual placement (left band, leader to the panel's left
  edge); the solver probe is printed at build time and the portrait quirk
  (post-hoc ranking mis-penalty) is recorded in the ledger — the horizontal
  placements are pinned by the battery.
- Collision detector (note-class): `collisions.json` lists every finding.
  film A's partial overlaps are the light aimed AT the sun/panel (narrative),
  film C's are the mover ON its route (letter ON the conveyor, truck ON the
  road) — permitted relationships by design; film-b and the portrait are
  clean (0 findings).

## Commands

```
npm ci
npm run test:gfx-production-quality          # 44 checks
npm run typecheck && npm run lint
GFX_SOURCE_COMMIT=$(git rev-parse HEAD) node --import tsx \
  scripts/gfx-sprint02-render.mts --film a|b|c|portrait
node --import tsx scripts/gfx02-validate-films.mts   # local pre-render gate
```

Dependency versions: node v24.23.0, npm 11.21.3, ffmpeg 7.1.5 (libx264),
sharp (lockfile-pinned), playwright 1.66.0 + chromium cache (1259 symlinked
to the 1200 build present in the image), 2 vCPU.
