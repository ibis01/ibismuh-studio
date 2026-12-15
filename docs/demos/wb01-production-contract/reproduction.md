# WB-01 — reproduction guide

Every number and artifact in `manifest.json` is reproducible from a clean checkout of
`feat/whiteboard-wb01-production-contract` with **no provider keys** (the benchmark is
fully local: chromium + ffmpeg + espeak-ng only).

## 0. Environment

- Node ≥ 22 (`.nvmrc`), npm install (`npm install`)
- ffmpeg + ffprobe on PATH (the render pre-flight refuses without them)
- Playwright's chromium (`npx playwright install chromium`)
- `espeak-ng` (only for re-synthesizing the narration; the committed `narration.wav`
  is frozen — the renders reuse it verbatim)

## 1. The acceptance batteries

```bash
npm run test:whiteboard-wb01-production-contract   # groups A–E — 113 checks, pure (no DB/DOM/network)
npm run test                                        # the full unit battery — 1150 checks
npm run test:whiteboard-profiles                    # artistic-profile battery — 27 checks
npm run test:whiteboard-quality-profile             # quality-profile battery — 53 checks
npm run test:whiteboard-smoke-render                # chromium frame tripwire — 7 checks
```

Expected: all green (results recorded in `manifest.json` → `tests`).

## 2. The three rendered variants

```bash
node --import tsx scripts/wb01-benchmark.mts
```

Rebuilds the machine outputs of `docs/demos/wb01-production-contract/` in place
(the hand-authored `comparison.md` / `reproduction.md` are preserved), synthesizes
`narration.wav` (espeak-ng en-us+f3), builds variants A/B/C from ONE authored
project, validates each against the live merged library, renders each through the
PRODUCTION `renderWhiteboard` (chromium capture + ffmpeg mux + the mix contract),
and writes receipts, metrics, contact sheets and `manifest.json`.

**Determinism pin:** the production hashes in `manifest.json` are stable across runs.
Recorded hashes (2026-12-15, this tree):

| Variant | productionHash | final.mp4 SHA-256 |
|---|---|---|
| A | `df2b410988775709…` | `7ae9079fc7f5d1d0…` |
| B | `6a4f90c6677b8e82…` | `4c1d47a27b3a3646…` |
| C | `23da872ad9730ccf…` | `4c1d47a27b3a3646…` (byte-identical to B — the recorded finding) |

A re-run (even on the SAME machine) produces different MP4 CONTAINER bytes —
the mp4 muxer stamps creation-time metadata; the frame CONTENT is deterministic
(the production hashes are stable across runs). The production hash binds the INPUTS (project, resolved config,
asset content, renderer identity, output shape), which must match. Container-level
comparisons should use the receipts' `metrics.json` numbers, not byte equality
across machines.

## 3. Verifying a receipt by hand

```bash
python3 - <<'EOF'
import json
r = json.load(open("docs/demos/wb01-production-contract/variant-b/receipt.json"))
print(r["configSummary"])
print(r["productionHash"])
for e in r["capabilityEvidence"]:
    print(f"{e['capabilityId']:22s} configured={e['configured']} {e['applicability']} count={e['executionCount']}")
EOF
```

The receipt binds: the resolved configuration (the admission's own resolution), the
capability accounting, the identity (project content hash, resolved-configuration
hash, full-path asset content hash, renderer identity, output shape), and the
composite production hash the artifact cites.

## 4. The editor surface

Scaffold a whiteboard project in the Studio with an explicit professional intent:

```
POST /api/videos/<id>/whiteboard/scaffold   body: { "productionIntent": "professional" }
```

The Studio shows the resolved configuration in the strip above the canvas
(`Production config  intent=professional quality=whiteboard-premium-v1 …`). Omitting
the field builds the byte-identical legacy scaffold (the default; never a silent
upgrade).

## 5. What NOT to expect

- No global default changed: a project without production fields renders exactly as
  before (battery D pins the byte-identical legacy shape).
- No provider key is read by the benchmark (ASR anchors ride the documented
  estimator fallback — identically across the variants).
- Variant C is byte-identical to B on this workload — see `comparison.md` §4 for the
  recorded finding and the WB-02 recommendation.
