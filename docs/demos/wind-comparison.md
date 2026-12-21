# Wind lesson in Whiteboard R10 and Graphics GFX-09

These authored examples run through the two production renderers. The scripts
use local synthetic speech. They do not exercise script generation, the editor
or a hosted voice service.

## Reproduce

Use the repository development setup with Node 24, a generated Prisma client,
a configured development DATABASE_URL, Playwright Chromium, ffprobe and FFmpeg
with the flite filter. Choose new output directories for each render.

```bash
node --import tsx scripts/wb-r6-productions.mts --profile wind --voice flite --out validation/wind-board
node --import tsx scripts/wb-r7-check-export.mts wind validation/wind-board
node --import tsx scripts/gfx07-film.mts validation/wind-graphics --wind
node --import tsx scripts/gfx09-check-export.mts validation/wind-graphics
```

Open final.mp4 in each output directory. The diagram of power delivery is a
simplified energy path. It omits transformers and the electrical return path.

## Review

- Whiteboard should draw each blade from its root, keep the nib on the active
  stroke and ease the wrist into the next stroke before contact. The pen
  should leave the finished board during the final hold.
- In the graphics film, the two rotors should turn around stationary hubs.
  The second landscape shows the energy pulse reaching the house before
  the windows brighten. The turbine illustration accepts a placement,
  scale, initial angle, duration and number of turns.
- Run `npm run test:whiteboard-visual-gates`, `npm run test:whiteboard-wb03b-drawing-performance`
  and `npm run test:gfx-motion` to exercise regression coverage.
