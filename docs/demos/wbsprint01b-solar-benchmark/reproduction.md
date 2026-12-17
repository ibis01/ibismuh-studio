# Reproduction — WB-SPRINT-01B-R benchmark B

```bash
git checkout integration/wb-complete-engine
git am docs/wb-sprint-01b/WB-SPRINT-01B-R-engine.patch   # the engine repairs (preflight + evidence channel + loudness contract)
npm ci && npx playwright install chromium
node --import tsx scripts/wbsprint01b-solar-benchmark.mts --out docs/demos/wbsprint01b-solar-benchmark
# the benchmark itself runs the visual gates BEFORE publishing; then, from the REPOSITORY ROOT:
sha256sum -c docs/demos/wbsprint01b-solar-benchmark/SHA256SUMS.txt
```

NOTE: the two benchmark SOURCE scripts (wbsprint01b-solar-benchmark.mts + wb-sprint01b-hand-scale-evidence.mts) ride the session download channel (the contents-API session budget could not carry them as branch files); both were locally validated THREE times across sandbox sessions with identical results.

## Toolchain recorded at generation

- source revision: 644230af932122852db2d996dccb0c2428cd26dd (the local tree = the branch head + the applied engine patch)
- node: v24.23.0
- ffmpeg: the distro build (the render lane's assembly)
- narration synth: eSpeak NG text-to-speech: 1.52.0
- chromium: the Playwright-managed build the repo pins (launchRenderBrowser, Chromium 160.0.8195.19 / headless-shell v1259)

## Checksum law

SHA256SUMS.txt is generated LAST over a CLEAN output directory, excludes itself, uses repository-relative paths, and verifies from the repository root. Deterministic content identities are receipt fields; wall-clock measurements are NOT identity claims. Cross-run audio byte identity is NOT claimed (espeak-ng is duration-identical but PCM-divergent across runs); the video stream IS byte-deterministic (stream MD5 6d2352f0… stable across sessions).
