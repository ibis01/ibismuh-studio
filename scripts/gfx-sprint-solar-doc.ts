// GFX-SPRINT-01 — the solar benchmark GraphicsDoc builder (v2).
//
// Uses the sprint's engine additions (all additive grammar):
//   icon.sizePx normalization (GFX-A01), CounterPayload.sizePx (A08),
//   polyline shapes (A05 — the AC waveform + DC bus), chart craft
//   showValues/axis/palette (A03), nativeTransitions (WP7 continuity),
//   the scene camera (WP7 push-in), and a tween directive (WP2
//   motion-path electron flow). Content remains ORIGINAL — geometric
//   shapes + this repo's own icon paths; no third-party assets.
//
// Run via scripts/gfx-sprint-render.mts (the driver owns fs/ffmpeg/chromium).
import type { GraphicsDoc } from "../src/lib/ibismuh/graphics/types";
import { GRAPHICS_ICON_LIBRARY } from "../src/lib/ibismuh/graphics/icons";