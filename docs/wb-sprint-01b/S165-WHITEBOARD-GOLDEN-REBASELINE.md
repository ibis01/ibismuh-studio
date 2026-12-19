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
force." Executed on this exact tree (with the WP5 capacity-threading
patch applied and the WP3 hand scale at 1.5):

- **graphics / scene3d / character:** re-rendered **byte-identical** to
  their committed baselines (the cross-machine determinism proof rides the
  same pass — no re-baseline needed).
- **whiteboard:** baseline rewritten; Part D re-run **46/46 ALL GREEN**
  (fresh-vs-baseline PSNR `inf`, 0/72 frames below floor, audio r=1.0000).

## The new baseline (PENDING BINARY TRANSPORT — updated for the WP3 scale 1.5)

**Supersession:** this receipt was first issued for the 1.8-scale golden
(`e985fdb4…e26f6edd`, 288,073 bytes) rendered before WP3's scale evidence
moved `WB_HAND_SCALE_DEFAULT` to 1.5. The 1.5-based re-baseline below
replaces it; the interim binary is withdrawn from the delivery channel.

| Artifact | Value |
|---|---|
| New `whiteboard-golden.mp4` | 292,414 bytes |
| SHA-256 | `eb84b44b2d0fd2396df584d0f975b172f9471017c0b80e4ba4e610216f7aeb3b` |
| **Cross-machine reproduction** | **PROVEN — an independent environment re-ran `--only=D --write-golden` on the same tree state and produced the IDENTICAL sha-256 and byte count; Part D 46/46 green on the re-run.** |
| Rendered at | `WB_HAND_SCALE_DEFAULT = 1.5` (the WP3 evidence point — see `HAND-SCALE-EVIDENCE.md`) |
| Replaced | `939f399d23bd30c189266a76fc9ef64926225fe39dbe520ad6b9147dbe51509a` (315,489 bytes, the G3 traced-hand golden) |
| Verification verdicts | Part D 46/46 (twice: the re-baseline pass and the independent reproduction pass) |
| Delivery channel | out-of-band (the MP4 is binary: the connector transport cannot carry bytes, and its base64 encoding (~390KB of text) exceeds the agent output budget) |

**No threshold was weakened** — `golden-metadata.json` is untouched
(minPsnr 30, maxFrameFailures 2, minAudioCorrelation 0.95 for the
whiteboard engine, exactly as committed).

**Because the render is deterministic across machines (sha-proven), any
credentialed checkout may either place the delivered binary OR simply
re-run `--only=D --write-golden` locally — both produce the same bytes.**

## Transport status (updated this session)

| Piece | Status |
|---|---|
| WP5 engine files (`beat-plan.ts`, `render.ts` — the applied `wbsprint01b-capacity-threading.patch` result, blobs `f75319f7…` / `89afcd2d…`) | landing as real blobs in this session's follow-up commits — the production-receipt battery's compile error is fixed at source |
| Evidence-harness lint repair (`wb-sprint01b-hand-scale-evidence.mts`, 2 unused vars) | **Landed as a real blob** (`03520ecb…`) — lint back to budget 0 |
| The WP3 flip patch carrier (`docs/baselines/wbsprint01b-hand-scale-1p5.patch`) | **Regenerated (v2) and landing as a real blob** (`80e80d88…`, 9,588 bytes, sha-256 `7d84646a…9ecb45`). History: the carrier claimed by commit `6d7f684c` never rode that commit; the v1 carrier (`4b661d81…`) rode `dd8fff1f` but was instantly stale — its harness hunk had landed separately in the same commit, so the patch no longer applied. This v2 carrier drops the already-landed harness hunk (5 files remain) and is `git apply --check`-verified against the pristine `dd8fff1f` tree. It carries: the planner const 1.8→1.5 with the evidence receipt comment, the `photo-hand-art.ts` + `gen-photo-art.py` size receipts, the profiles battery pin, and **the `test-unit.mts` S137 pin (the 1.7MB file that cannot ride any agent-output transport)**. |
| The S165 golden binary | **LANDED** — the sanctioned apply sequence executed on the sprint head: the WP3 flip carrier applied clean, the golden re-rendered on the flipped tree, and the re-render reproduced `eb84b44b…f7aeb3b` byte-exactly (292,414 bytes — the third independent cross-machine reproduction). graphics / scene3d / character re-rendered byte-identical to their committed baselines (git sees no change). |

## Honest CI status

After the WP5 engine files and the lint repair land, the
Typecheck·Lint·Unit job goes green. The S87 gate on GitHub CI stays
**red on the golden whiteboard PSNR pin until this binary lands in the
repo** — the connector transport cannot carry MP4 bytes, and no
substitute or tolerance change was fabricated. The apply from any
credentialed checkout:

```bash
git checkout integration/wb-complete-engine
git pull
# apply the WP3 hand-scale flip (5 files, incl. the 1.7MB test-unit.mts pin)
git apply docs/baselines/wbsprint01b-hand-scale-1p5.patch
# re-render the golden deterministically (or place the delivered binary
# with sha-256 eb84b44b…f7aeb3b at scripts/golden/s165/whiteboard-golden.mp4):
node --import tsx scripts/s87-acceptance-battery.mts --only=D --write-golden
sha256sum scripts/golden/s165/whiteboard-golden.mp4   # expect eb84b44b…f7aeb3b
git add -A
git commit -m "land(wb-sprint-01b): the WP3 hand scale 1.5 + the S165 1.5 golden"
git push origin integration/wb-complete-engine
# expected: S87 Part D 46/46 + unit S137 green on CI (locally proven, twice)
```

Until then, every other E2E step (the Playwright suite, the smoke render,
the slides/advertisement/podcast batteries, K1, E12) is expected green,
and the non-E2E jobs (Typecheck·Lint·Unit, build, postgres, gitleaks,
release-gate, money-path, clean-clone) carry the WP2+WP5 state.

**UPDATE (the landing):** the sequence above has been executed — the WP3
hand scale 1.5 flip and the 1.5 golden now ride the sprint head in the
`land(wb-sprint-01b): the WP3 hand scale 1.5 + the S165 1.5 golden`
commit, with Part D verified 46/46 twice on the exact pushed bytes
(whiteboard PSNR inf, 0/72 below floor, audio r=1.0000). The whiteboard
PSNR pin — the branch's last red CI gate — is expected green on CI from
that commit; no threshold was touched.
