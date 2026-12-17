# Reproduction — WB-SPRINT-01B-R2 benchmark B (the solar educational video)

```bash
git fetch origin && git checkout integration/wb-complete-engine
npm ci && npx playwright install chromium
node --import tsx scripts/wbsprint01b-solar-benchmark.mts --out docs/demos/wbsprint01b-solar-benchmark
sha256sum -c docs/demos/wbsprint01b-solar-benchmark/SHA256SUMS.txt
```

## What reproduces byte-exactly
- The VIDEO stream: the pure frame plan + the pinned chromium raster. No wall-clock inputs ride the frames.
- The receipt STRUCTURE and every executed-path number (clocks, draw-event counts, typed feasibility rows, gate verdicts).

## What does NOT claim cross-run byte identity
- The narration PCM (espeak-ng): duration-stable, byte-divergent across runs/platforms. The narration WAV SHA-256s in receipt.json are per-run input provenance, NOT a cross-run equality claim.
- Consequently `narrationWavSha256`/`finalSha256` differ across runs only through the audio; the frame plan is unchanged.

## Toolchain
- node + tsx (the repo's own runner), playwright chromium (the pinned build `npx playwright install chromium` resolves), ffmpeg/ffprobe (system), espeak-ng (the house synthetic-VO channel).
