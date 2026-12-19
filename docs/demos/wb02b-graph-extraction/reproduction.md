# WB-02B — reproduction

Every number in the evidence artifacts regenerates from the repository at
the implementation branch's HEAD with Node ≥ 24 (`.nvmrc`: 24). The WB-02A
oracle steps additionally need Python 3 with
`opencv-contrib-python-headless==5.1.0.*` (dev-only).

## Environment

```bash
git clone https://github.com/ibis01/ibismuh-studio.git
cd ibismuh-studio
git checkout feat/whiteboard-wb02b-graph-extraction-rebased
npm ci
npx playwright install chromium   # the r1259 build Playwright 1.66 pins
```

## The WB-02B battery (registered — this is the gate)

```bash
npm run test:whiteboard-wb02b-graph-extraction
# or, equivalently:
node --import tsx scripts/test-whiteboard-wb02b-graph-extraction.mts
```

25 pins: graph construction (degree classification, deterministic edge
identities, the diagonal-suppression law incl. the honest 2px-band ladder),
junction contraction (plus → 1 region/4 ports, thick-junction
consolidation), the §9 accounting law (ZERO unaccounted edges corpus-wide +
held-out, both algorithms; chain edges + region-internal edges == graph
edges), loop detection + isolated dots preserved, junction continuation
(X → two crossing strokes with the four-arm law; T → crossbar only; plus →
two crossing strokes; Y → three separate; ring-with-branch → closed ring +
branch), protected anchors (classification + exact survival), refinement
guardrails (recorded rejections; the merge endpoint-multiset law), the §4
attribution experiment (house + circuit: every certified arm ≥ 95% at
EVERY stage), the corpus certified sweep, double-run determinism, variant-D
endpoint displacement, the M1-C regressions (inline synthetic X with the
four-arm law + thin diagonal), the held-out sweep, and the §18 adapter.

## The WB-02A prerequisite batteries (compatibility proof)

```bash
npm run test:whiteboard-wb02a-thinning    # 36/36 — incl. the 1,024/1,024 scalar-vs-LUT gate
npm run test:whiteboard-trace             # 31/31 — the production battery (trace.ts untouched)
npm run test:ci-registration              # registration drift: 0 unexplained, 0 dead steps
npx tsc --noEmit
```

## The OpenCV differential oracle (dev-only, WB-02A evidence preserved)

```bash
pip install "opencv-contrib-python-headless==5.1.0.*" numpy
node --import tsx scripts/wb02a-oracle-diff.mts     # 512/512 + 94/94 byte-equal
```

## The benchmark / evidence generator

```bash
node --import tsx scripts/wb02b-benchmark.mts
```

Regenerates `performance-results.json` (staged 256/512/1024 sparse+dense
incl. the M1-C safeguard reference), `variant-comparison.json` (variants
A–D, frozen Chebyshev-2 arm law), `overlays/*.svg` (junction graphs +
extracted paths per variant), and the stage receipts + endpoint
before/after under `stage-receipts/`.

## The four rendered comparison videos

```bash
node --import tsx scripts/wb02b-render-videos.mts
# → validation/wb02b-videos/variant-{A,B,C,D}/final.mp4 + render-summary.json

# contact sheets (deterministic ffmpeg tiling, labels burned in)
node --import tsx scripts/contact-sheet.mts validation/wb02b-videos/variant-A/final.mp4 --out validation/wb02b-videos/contact-sheet-A.png --per-video 8 --cols 4
# …and B, C, D; the combined sheet takes all four MP4s with --per-video 4
```

The render is geometry-gated: every variant's paths are parsed back
against the `overlays/<fixture>-variant-<V>-extracted-paths.svg` the
benchmark writes (M/L/Q exact, scale law inverted) and any mismatch aborts
before the first frame. Run the benchmark section FIRST so the overlays
exist. Frozen conditions: 1920×1080 @ 24 fps, marker hand, identical
narration/placements, **explicit equal durations (12 s per scene)** across
all variants (spec §16's primary-comparison law; WB-02A's renders used
derived per-variant durations — the difference is deliberate and recorded
in comparison.md §9).

## Module usage (opt-in — never a production default)

```typescript
import { extractJunctionAware, guidesToAssetFragment } from "@/lib/ibismuh/whiteboard/skeleton-graph";

const result = extractJunctionAware(mask, w, h, {
  thinning: "zhang-suen",          // or "guo-hall"; or pass providedSkeleton
  refinement: "protected-anchor",  // variant D; "none" = variant C
  arms,                            // optional ArmAnnotation[] for the §13/§14 receipts
});
result.guides;   // DrawingGuide[] — §18 contract (stable ids, anchors, provenance)
result.receipts; // the six §13 stage receipts A–F
result.traversal.unvisitedEdgeIds.length === 0; // the §9 accounting law
```

`trace.ts` stays byte-untouched (blob `ee5bd5d8`); the production route and
every stored artifact are unchanged.

## Provenance notes

- `scripts/wb02b-m1c-safeguard.reference.mts` is a verbatim copy of
  `skeleton-safeguard.ts` from `fix/m1c-skeleton-safeguard-2026-12-14`
  (PR #106) with a provenance header — measurement-only, never imported
  from src/, never registered.
- The fixture corpus reuses WB-02A's generators verbatim (generator
  `wb02a-fixtures-1.0.0`); the six new WB-02B fixtures and their two
  recorded annotation corrections are documented in
  `scripts/wb02b-fixtures.mts` and comparison.md §6.
