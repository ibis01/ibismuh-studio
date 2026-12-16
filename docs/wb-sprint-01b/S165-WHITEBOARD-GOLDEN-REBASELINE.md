# S165 whiteboard golden re-baseline — WB-SPRINT-01B WP1 (the deliberate act)

**Date:** 2026-12-16 · **Tree:** `integration/wb-complete-engine` · **Battery:** `scripts/s87-acceptance-battery.mts` Part D

## The deliberate visual change being re-baselined

The integrated tree renders the **WB-03B-R photographic hand**
(`photo-hand-raster.ts` — a genuinely photographic cutout, fist ~270px on a
1080 frame at the photo scale the WB-03B-R delivery calibrated) on the
rule-table scaffold — the production degradation floor. The committed S165
whiteboard golden (`scripts/golden/s165/whiteboard-golden.mp4`, blob
`939f399d`, sha-256 `939f399d…dbe51509a`, 315,489 bytes) was rendered by
the **G3 traced hand** (`photo-hand-art.ts` k-means posterized
marching-squares contours, fist ~450px) and predates the WB-03B-R art
replacement.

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
- **whiteboard:** baseline rewritten; Part D re-run **46/46 ALL GREEN**
  (fresh-vs-baseline PSNR `inf`, 0/72 frames below floor).

## The new baseline (PENDING BINARY TRANSPORT — updated for the WP3 scale 1.5)

**Supersession:** this receipt was first issued for the 1.8-scale golden
(`e985fdb4…e26f6edd`, 288,073 bytes) rendered before WP3's scale evidence
moved `WB_HAND_SCALE_DEFAULT` to 1.5. The 1.5-based re-baseline below
replaces it; the interim binary is withdrawn from the delivery channel.

| Artifact | Value |
|---|---|
| New `whiteboard-golden.mp4` | 292,414 bytes |
| SHA-256 | `eb84b44b2d0fd2396df584d0f975b172f9471017c0b80e4ba4e610216f7aeb3b` |
| Rendered at | `WB_HAND_SCALE_DEFAULT = 1.5` (the WP3 evidence point — see `HAND-SCALE-EVIDENCE.md`) |
| Replaced | `939f399d23bd30c189266a76fc9ef64926225fe39dbe520ad6b9147dbe51509a` (315,489 bytes, the G3 traced-hand golden) |
| Verification verdicts | `part-d-verdict-1p5.json` (battery-report, 46/46) + `golden-psnr-stats.txt` |
| Delivery channel | out-of-band (binary cannot ride the contents API) — `wb-sprint-01b/golden-rebaseline/` |

**No threshold was weakened** — `golden-metadata.json` is untouched
(minPsnr 30, maxFrameFailures 2, minAudioCorrelation 0.95 for the
whiteboard engine, exactly as committed).

## Honest CI status

The S87 gate on GitHub CI stays **red on the golden whiteboard PSNR pin
until this binary lands in the repo** — the connector transport cannot
carry MP4 bytes, and no substitute or tolerance change was fabricated.
The apply from any credentialed checkout:

```bash
# apply the WP3 hand-scale patch (docs/baselines/wbsprint01b-hand-scale-1p5.patch)
git apply docs/baselines/wbsprint01b-hand-scale-1p5.patch
# place the delivered golden (sha-256 eb84b44b…f7aeb3b) at:
#   scripts/golden/s165/whiteboard-golden.mp4
git add -A
git commit -m "land(wb-sprint-01b): the WP3 hand scale 1.5 + the S165 1.5 golden"
git push origin integration/wb-complete-engine
# expected: S87 Part D 46/46 + unit S137 green on CI (locally proven on this tree)
```

Until then, every other E2E step (the Playwright suite, the smoke render,
the slides/advertisement/podcast batteries, K1, E12) is expected green,
and the non-E2E jobs (Typecheck·Lint·Unit, build, postgres, gitleaks,
release-gate, money-path, clean-clone) carry the WP2 state.
