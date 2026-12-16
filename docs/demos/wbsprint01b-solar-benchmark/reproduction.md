# Reproduction — WP8 benchmark B (the solar educational video)

```bash
git checkout integration/wb-complete-engine
npm ci && npx playwright install chromium
node --import tsx scripts/wbsprint01b-solar-benchmark.mts --out docs/demos/wbsprint01b-solar-benchmark
sha256sum -c docs/demos/wbsprint01b-solar-benchmark/SHA256SUMS.txt
```

Deterministic: espeak-ng synth + the pure frame plan → the same receipt bytes on any machine with the pinned chromium build (the S165 cross-machine determinism precedent).
