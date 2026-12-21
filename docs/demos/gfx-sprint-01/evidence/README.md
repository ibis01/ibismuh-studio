# GFX-SPRINT-01 — Production Evidence (WP14)

**Topic:** "How Solar Energy Becomes Electricity" · original content ·
native Ibismuh graphics engine (graphics2d lane) · no third-party assets.

## What is committed vs what is referenced

Per the repository's receipts law (binaries are referenced by SHA-256,
never committed — the `/validation/` and P2B-artifact precedents), each
artifact directory below carries `graphics-doc.json` + `receipt.json` +
`SHA256SUMS.txt`; the MP4s / frames / contact sheets are NOT in git.

| Directory | Contents | Flagship media |
|-----------|----------|----------------|
| `baseline/` | the UNMODIFIED engine at main `00b19bb6` — the "before" | 72.00s, 1728f, silent |
| `flagship/` | the sprint engine — the "after" | 72.00s, 1728f, silent |
| `editorial/` | STYLE A demo (scenes 2+6, 19s) | 19.00s |
| `cinematic-tech/` | STYLE B demo (scenes 4+6, 19s) | 19.00s |
| `illustrated/` | STYLE C demo (scenes 2+5, 18s) | 18.00s |
| `evidence/` | this README, `findings.md`, `visual-acceptance.md` | — |

The actual MP4 files were delivered to the owner alongside this branch
(sandbox artifact transfer) and every byte is verified by the committed
`SHA256SUMS.txt` in its directory. Re-rendering from the committed doc
reproduces the picture deterministically (the applier is set-only and
frame-quantized; the QC battery pins exact final states).

## Reproduction (any checkout of this branch)

```bash
npm ci                        # or reuse an existing node_modules
npm run typecheck && npm run lint
npm run test                  # unit net
npm run test:gfx-production-quality            # WP11 gates (source-level)
npm run test:gfx-production-quality --with-render # + a real fixture render

# the flagship film (72s, 1920x1080@24 — production lane, ~1 min on 2 vCPU)
node --import tsx scripts/gfx-sprint-render.mts --out docs/demos/gfx-sprint-01/flagship
# style demos (19s each)
node --import tsx scripts/gfx-sprint-render.mts --style cinematic-tech --scenes scene-4,scene-6 --out docs/demos/gfx-sprint-01/cinematic-tech
```

## Verify the delivered bytes

```bash
cd docs/demos/gfx-sprint-01/flagship && sha256sum -c SHA256SUMS.txt
```

## Toolchain (recorded at render time)

- node v24.23.0 · npm 11.21.3 · ffmpeg 7.1.5 (system)
- playwright-core chromium (launch args: the kernel's WB_CHROMIUM_LAUNCH_ARGS)
- 2 vCPU / 3 GB RAM sandbox; flagship wall ≈ 53 s (static-frame dedup: 18
  chromium rasters + 783 reused frames per run)

## Source revision

Rendered receipts carry `sourceRevision.commit` from the driver env
(`GFX_SOURCE_COMMIT`); the implementation tip of this sprint is the
`feat(gfx)` commit below the evidence commit. Base: main `00b19bb6`.
