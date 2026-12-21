# GFX-05B — the "How sunlight becomes electricity" flagship demo

The 28-second / 672-frame flagship rendered through the visual authoring
compiler (`compileVisualProduction(plan, style, registry)` → GraphicsDoc →	he native render lane). Plan: `src/lib/ibismuh/graphics/authoring/benchmarks/solar-energy/plan.ts`
(the eight-shot storyboard); style: the Phase-5 art direction; registry:
`src/lib/ibismuh/graphics/authoring/assets/index.ts`.

## Layout

```text
docs/demos/gfx-05b/how-sunlight-becomes-electricity/
  final.mp4          # the reviewed demonstration render (h264 1920×1080 silent)
  receipt.json       # compile/QA/determinism receipt for the committed render
  frames/            # the eight per-shot keyframes extracted from final.mp4
  contact-sheet.png  # 56-frame contact sheet (one frame every 0.5 s)
```

## Reproduce

```bash
npm ci
npm run test:gfx05-authoring && npm run test:gfx05-assets && npm run test:gfx05-planning
npm run test:gfx05-water-cycle && npm run test:gfx05-negative-controls
node --import tsx scripts/gfx05-render.mts   # renders + QA-sweeps + double-renders for determinism
```

The render lane refuses on ANY visual-QA finding (the per-frame geometry
laws, the caption-collision law, the leader-crossing law, the text-contrast
law), so the committed MP4 is the render that passed with **0 findings** and
byte-identical double-render checksums.
