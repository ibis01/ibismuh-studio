# Audio pacing — the delivered MP4 (measured, not assumed)

Delivery profile: `web-1080p` — targets: integrated **−16 LUFS**, true peak ≤ **−1.0 dBTP** (the profile's own numbers; no new tolerances invented).

| Metric | Measured | Target/limit | Within profile |
|---|---|---|---|
| Integrated loudness | -16 LUFS | −16 LUFS (profile window −19.5..−13.0) | yes |
| True peak | -3.7 dBTP | ≤ −1.0 dBTP | yes |
| Loudness range | 8.4 LU | — | — |
| Speech duration | 36.78 s | — | — |
| Delivered duration | 78.019 s | — | — |
| A/V duration delta | 0 s | — | — |

## Silence intervals (−45 dB / ≥ 0.4 s)

| start s | end s | duration s | classification |
|---|---|---|---|
| 6.764 | 13.008 | 6.244 | unexpected (overlaps expected speech) |
| 19.954 | 28.751 | 8.798 | unexpected (overlaps expected speech) |
| 35.364 | 41.708 | 6.344 | unexpected (overlaps expected speech) |
| 47.471 | 53.842 | 6.371 | unexpected (overlaps expected speech) |
| 58.839 | 65.870 | 7.031 | drawing-only tail (expected) |
| 71.585 | 78.037 | 6.452 | drawing-only tail (expected) |

## Narration alignment (corrected expectation model)

The delivery is a hard per-scene concat: each scene's VO slot starts AT the scene's delivered start. Expected onset = scene start; actual onset measured from the delivered audio.

| scene | start s | expected onset s | actual onset s | Δ onset s | expected completion s | actual completion s | drawing-only tail s | unexpected silence |
|---|---|---|---|---|---|---|---|---|
| solar-budget | 0.000 | 0.000 | 0.000 | 0.000 | 6.988 | 6.764 | 6.224 | 1 |
| panel-structure | 12.988 | 12.988 | 13.008 | 0.020 | 20.251 | 19.954 | 8.727 | 1 |
| pv-principle | 28.681 | 28.681 | 28.751 | 0.070 | 35.618 | 35.364 | 6.254 | 1 |
| inverter | 41.618 | 41.618 | 41.708 | 0.090 | 47.705 | 47.471 | 6.234 | 1 |
| grid-load | 53.705 | 53.705 | 53.842 | 0.137 | 59.005 | 58.839 | 6.866 | 0 |
| summary | 65.705 | 65.705 | 65.870 | 0.165 | 71.648 | 71.585 | 6.296 | 0 |

Silence classification is evidence-based: a silence is 'unexpected' only when it overlaps a window's expected speech span (onset → expected completion). Drawing-only tails (the VO is shorter than the scene clock) are the narrated-only contract working as designed.
