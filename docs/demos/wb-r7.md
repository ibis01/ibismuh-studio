# Whiteboard R7 review build

Based on PR #128 at 0abbb02a5d44979dfc4e0d6e4637aa45dbff8a33. The shared engine and handwriting changes from the archived R6 patch are integrated here. Do not reapply that patch. Existing project hand choices and the default photo option are preserved.

## Test on Ubuntu

From a fresh checkout use Node 24, FFmpeg with ffprobe and the espeak-ng executable. Use a fresh database with local development settings. Run the following from the repository root.

```bash
npm ci
npx playwright install chromium
npm run dev
```

Open http://localhost:3000 and choose the Whiteboard workspace. Pick **Pen only** in the hand selector to reproduce the drawing style of the three R7 examples. **Ink only** hides the tool. Save and reload to check that the selection persists. The photo option still uses the legacy asset.

## Reproduce the examples

Use new output directories. These commands exercise the production renderer with authored examples. They do not demonstrate automatic generation of an entire lesson from prose.

```bash
node --import tsx scripts/wb-r6-productions.mts --profile circuit --out validation/r7-circuit
node --import tsx scripts/wb-r6-productions.mts --profile water --out validation/r7-water
node --import tsx scripts/wb-r6-solar-benchmark.mts --out validation/r7-solar
for topic in circuit water solar
do
  node --import tsx scripts/wb-r7-check-export.mts "$topic" "validation/r7-$topic"
done
```

The export checker inspects the actual streams, decoded frames, duration, per-scene audio activity and visible ink. It cannot judge illustration quality or whether narration explains each stroke at the right time. The scripts now pass WAV files directly to the renderer by scene ID. Whiteboard uses lossless ALAC intermediate audio for voiced scenes, then AAC in the final MP4. Allow extra temporary disk space for that intermediate audio.

## Tests

```bash
npm run test:whiteboard-visual-gates
npm run test:whiteboard-smoke-render
npm run test:whiteboard-wb04a-centerline-handwriting
npm run test:whiteboard-wb03c-s1-adaptive-threshold
npm run test:whiteboard-wb01-production-contract
npm run test:ci-registration
```

The historical R6 photo check in scripts/wb-r6-visual-quality-gates.mts expects the regenerated blue sleeve. This build deliberately keeps the earlier photo file unchanged and does not meet that assertion. Its pen-only presentation is a separate selectable tool. The new planner rules cover specific terms and switch states, not general circuit simulation.
