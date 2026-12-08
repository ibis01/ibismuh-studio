# Ibismuh Studio — the studio explainer (the whiteboard demo)

A whiteboard video that explains how Ibismuh Studio works, rendered BY the
engine it explains — through the SAME production chain the product rides
(scaffold → recipe → real TTS → word anchors → chromium → ffmpeg → QC).

**Deliverable:** `final.mp4` — 1920×1080, 24 fps, h264 + aac, 70.5 s,
1692 frames, 20.3 MB, SHA-256 `3faab85259c88bd0eea942dc18dee7e185c7d5629e03b98683e43450a1228494`.

## The script (five scenes, fixed narrations — the determinism law)

| Scene | Board content | Narration (the real TTS voice, "jam") |
| --- | --- | --- |
| 1 | The generated title card "How Ibismuh Studio Works" written by the hand | "This is Ibismuh Studio: an AI video production workspace that turns one prompt into a finished video." |
| 2 | The process-lane recipe (flow, arrows, clock, camera) + the keyword chip | "It works in stages: prompt, storyboard, drawing, voice, camera, and export. Each stage hands its work to the next." |
| 3 | The hand/character scene + its chip | "On the board, a real hand draws every line while the narration speaks, stroke by stroke, in a natural order." |
| 4 | The camera scene + its chip | "The camera frames each drawing group and moves with the story, and the board keeps its marks between scenes." |
| 5 | The generated close card | "From prompt to video. That is Ibismuh Studio." |

## What the render proves (all receipted in `receipt.json`)

- **The S137 rich path** — the per-video generated cards (title + close +
  5 keyword chips) synthesized from THIS video's topic, not the built-in
  benchmark deck.
- **Real TTS** through the house budget seam (provider `zai`, voice `jam`);
  the measured voice drove the clocks — the MEASURED-VOICE CLOCK LAW
  (`receipt.measuredVoiceClockRefit`): every scene clock rises to
  max(authored, measured vo, ink floor), so no sentence is cut mid-word
  (audio 70.60 s ≥ video 70.50 s).
- **Progressive drawing share 1.0** on the recipe scene; the measured
  word-anchor alignment recorded honestly, INCLUDING the documented
  dense-board finding (the process-lane's ink floor exceeds the spoken
  beat by 1827 ms — the known WB scheduling limitation, remedies named in
  the receipt, never a silent pass).
- **QC container lenses pass** (aspect / fps / frames / black / scene
  cuts); the ASR anchor rung degraded to the estimator on the throttled
  pool (honest degradation, receipted).

## Reproduce

```bash
node --import tsx scripts/wb-studio-explainer.mts
```

(Add `--synthetic-vo` for the receipted synthetic-slot pass; the real-TTS
run needs the configured TTS provider.) The scratch renders land in
`validation/wb-studio-explainer/` (the W convention, gitignored); this
directory carries the committed deliverable.

## Files

- `final.mp4` — the demo video
- `receipt.json` — the full render receipt (clocks, VO, anchors, alignment, QC, hashes)
- `ffprobe.json` — the measured container record
- `frames/` — eight proof frames across the five scenes
