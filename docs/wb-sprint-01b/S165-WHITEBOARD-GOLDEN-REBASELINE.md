# S165 whiteboard golden re-baseline — WB-SPRINT-01B WP1 (the deliberate act)

**Date:** 2026-12-16 · **Tree:** `integration/wb-complete-engine` @ `d3cccbe9` (tree `fddb2003`) · **Battery:** `scripts/s87-acceptance-battery.mts` Part D

## The deliberate visual change being re-baselined

The integrated tree renders the **WB-03B-R photographic hand**
(`photo-hand-raster.ts` — a genuinely photographic cutout, fist ~270px on a
1080 frame at the calibrated photo scale 1.8) on the rule-table scaffold —
the production degradation floor. The committed S165 whiteboard golden
(`scripts/golden/s165/whiteboard-golden.mp4`, blob `939f399d`, sha-256
`939f399d…dbe51509a`, 315,489 bytes) was rendered by the **G3 traced
hand** (`photo-hand-art.ts` k-means posterized marching-squares contours,
fist ~450px) and predates the WB-03B-R art replacement.

Part D therefore measured a real, expected pixel divergence on the fresh
render: **45/72 frames below the 30 dB PSNR floor (mean 30.20 dB)** — the
hand pixels differ on every frame where the hand is on screen. Frame
counts (72 ≡ 72), duration (3s ≡ 3s), and audio correlation (r=1.0000)
all matched: the clock plane is intact; only the hand's pixels moved.

## The sanctioned path (the harness's own law)

Per `golden-metadata.json`: "A DELIBERATE visual change re-baselines on
purpose: `node --import tsx scripts/s87-acceptance-battery.mts --only=D
--write-golden` — that commit IS the review moment this harness exists to
force." Executed on this exact tree:

- **graphics / scene3d / character:** re-rendered **byte-identical** to
  their committed baselines (the cross-machine determinism proof rides the
  same pass — no re-baseline needed, `git status` shows only the
  whiteboard MP4 modified).
- **whiteboard:** baseline rewritten; Part D re-run **46/46 ALL GREEN,
  twice** (fresh-vs-baseline PSNR `inf`, 0/72 frames below floor).

## The new baseline (PENDING BINARY TRANSPORT)

| Artifact | Value |
|---|---|
| New `whiteboard-golden.mp4` | 288,073 bytes |
| SHA-256 | `e985fdb435da9b6cef45fb6718fd835742e4e089fb329938467ddcc2e26f6edd` |
| Replaced | `939f399d23bd30c189266a76fc9ef64926225fe39dbe520ad6b9147dbe51509a` (315,489 bytes) |
| Verification verdicts | `part-d-verdict.json` (battery-report, 46/46 ×2) + `golden-psnr-stats.txt` |
| Delivery channel | out-of-band (binary cannot ride the contents API) — `wb-sprint-01b/golden-rebaseline/` |

**No threshold was weakened** — `golden-metadata.json` is untouched
(minPsnr 30, maxFrameFailures 2, minAudioCorrelation 0.95 for the
whiteboard engine, exactly as committed).

## Honest CI status

The S87 gate on GitHub CI stays **red on the golden whiteboard PSNR pin
until this binary lands in the repo** — the connector transport cannot
carry MP4 bytes, and no substitute or tolerance change was fabricated.
The one-command apply from any credentialed checkout:

```bash
# place the delivered file (sha-256 e985fdb4…e26f6edd) at:
#   scripts/golden/s165/whiteboard-golden.mp4
git add scripts/golden/s165/whiteboard-golden.mp4
git commit -m "rebaseline(s165): the whiteboard golden rides the WB-03B-R photographic hand (WP1)"
git push origin integration/wb-complete-engine
# expected: S87 Part D 46/46 on CI (locally proven twice on this tree)
```

Until then, every other E2E step (the Playwright suite, the smoke render,
the slides/advertisement/podcast batteries, K1, E12) is expected green,
and the non-E2E jobs (Typecheck·Lint·Unit, build, postgres, gitleaks,
release-gate, money-path, clean-clone) carry the WP2 state.
