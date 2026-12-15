# WB-02A — reproduction

Every number in the evidence artifacts regenerates from the repository at the
implementation branch's HEAD with Node ≥ 24 (`.nvmrc`: 24) and, for the
OpenCV oracle only, a Python 3 environment with
`opencv-contrib-python-headless==5.1.0.*` (dev-only; the production
application has no Python/OpenCV dependency).

## Environment

```bash
git clone https://github.com/ibis01/ibismuh-studio.git
cd ibismuh-studio
git checkout feat/whiteboard-wb02a-canonical-thinning
npm ci
```

## The WB-02A battery (gates)

```bash
node --import tsx scripts/test-whiteboard-wb02a-thinning.mts
```

36 pins: input validation (incl. caller-buffer immutability), the exhaustive
1,024 predicate/table comparisons against the battery's own independently
written scalar predicates, the frozen legacy-discrepancy sets (6
single-decision + 14 converged-image configs, the latter byte-equal to the
M1-C audit's `cv2-arbitration.json` list), the §14 convergence-regression
fixture (legacy characterized at 25 px / canonical 22 px), all §16 property
pins, the fixture-corpus and held-out certified laws (topology + ≥95%
connected arm coverage, frozen thresholds), and the integration pins
(wrapper-default AND wrapper-legacy BYTE-IDENTICAL to production
`traceRasterToStrokes`; canonical selections carry `receipt.thinning`).
Registration note: the battery is deliberately NOT registered in
package.json in this milestone (the shared registration files stay
untouched); adding `test:whiteboard-wb02a-thinning` plus the
`check-chain-local` exclusion row is the recorded one-line follow-up.

## The OpenCV differential oracle (dev-only)

```bash
pip install opencv-contrib-python-headless==5.1.0.* numpy
node --import tsx scripts/wb02a-oracle-diff.mts
```

Runs `scripts/wb02a_cv2_oracle.py` against 512 decision-table cases and all
corpus/held-out fixtures under IDENTICAL one-pixel zero-padding, compares
byte-exact (SHA-256) after border-strip + 0/1 normalization, and writes
`oracle-manifest.json`, `neighborhood-results.json`,
`oracle-fixture-comparisons.json`. Exit code 0 = every comparison byte-equal;
1 = mismatch (recorded, never weakened); 2 = oracle unavailable (BLOCKED
recorded — no output is fabricated).

## The benchmark / evidence generator

```bash
node --import tsx scripts/wb02a-benchmark.mts
```

Regenerates `fixture-manifest.json`, `topology-results.json`,
`performance-results.json`, `variant-summary.json`,
`variant-overlays/*.svg` (§19.3 intermediate geometry evidence).

## The pre-existing batteries (compatibility proof)

```bash
npm run test:whiteboard-trace            # 31/31 — the production battery (trace.ts untouched)
npm run test:ci-registration             # 130 registered, 0 unexplained
npm run test:whiteboard-reconstruction-fixtures
npm run test:whiteboard-reconstruction-pipeline
npm run test:compiled-stroke-ir
npm run test:drawable-ir
npx tsc --noEmit
```

## The evidence artifacts (digests + regeneration)

`artifacts-ledger.json` records the SHA-256 of every evidence artifact at
execution time. `topology-results.json`, `performance-results.json`,
`variant-summary.json`, `variant-overlays/*.svg` and the fixture manifests
regenerate byte-identically via the benchmark command above (pure
TypeScript, deterministic); `oracle-manifest.json`,
`neighborhood-results.json` and `oracle-fixture-comparisons.json` regenerate
via the oracle command (needs the pinned cv2). The compact
`neighborhood-results-summary.json` carries the 512-config equality bits for
review without re-running cv2.

## The reconciliation commands (ancestry verification)

```bash
git fetch origin --prune
git rev-parse origin/main
git merge-base --is-ancestor 19faa6fa584d304c67fe38dca53561df49c63491 origin/main && echo "PR #103 head IS an ancestor of main"
git merge-base --is-ancestor 822b5a8492867271ef6ed0b4b129ef664370c49c origin/main && echo "PR #106 head IS an ancestor" || echo "PR #106 head is NOT an ancestor of main"
```

## Experimental usage (opt-in only — never a production default)

```typescript
import { traceRasterToStrokes } from "@/lib/ibismuh/whiteboard/trace";
import { traceRasterToStrokesExperimental } from "@/lib/ibismuh/whiteboard/trace-experimental";

// production (unchanged — trace.ts is byte-untouched on this branch):
await traceRasterToStrokes(bytes);

// experimental canonical routes through the ISOLATED entry point (spec §9):
await traceRasterToStrokesExperimental(bytes); // legacy Stage 3 — byte-identical to production
await traceRasterToStrokesExperimental(bytes, { thinningAlgorithm: "zhang-suen" });
await traceRasterToStrokesExperimental(bytes, { thinningAlgorithm: "guo-hall" });
```

Direct module use:

```typescript
import { zhangSuenThinning, guoHallThinning } from "@/lib/ibismuh/whiteboard/canonical-thinning";
import { describeTopology } from "@/lib/ibismuh/whiteboard/topology-evaluation";

const result = zhangSuenThinning(mask, w, h, 4096); // converged / cycles / diagnostics
const topology = describeTopology(result.skeleton, w, h);
```

Licensing note (spec §5.4): the algorithms were implemented from the
published definitions — Zhang & Suen, CACM 27(3):236-239, 1984; Guo & Hall,
"Parallel thinning of binary digital images", CVGIP 49(3):245-270, 1989 (the
subiteration order follows the OpenCV ximgproc implementation the oracle
pins). Reference repositories consulted for VERIFICATION only:
opencv/opencv_contrib @ 5.1.0 (`modules/ximgproc/src/thinning.cpp`),
gnipbao/whiteboard-video-engine, scikit-image. No third-party code was
reused; the lookup tables are generated at module load from this repository's
own predicates. OpenCV is licensed Apache-2.0 and is used exclusively as an
offline development oracle.
