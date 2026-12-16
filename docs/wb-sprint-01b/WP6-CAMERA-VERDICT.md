# WP6 — the camera director: implemented, wired, pinned, measured (the delivery verdict)

**Tree:** `integration/wb-complete-engine` @ the WB-SPRINT-01B head · **Modules:** `camera-director.ts` (689 lines), `timing.ts` (the hold/exit laws), `wb-page.ts` (the applier) · **Battery pins:** `test-whiteboard-quality-profile.mts` §11, `test-whiteboard-wb01-production-contract.mts` E9, `test-whiteboard-camera-groups.mts`, `test-stroke-choreography.mts` (24 pins)

## The contract's arc — where each stage lives

| Stage | Implementation | Where it is pinned |
|---|---|---|
| 定场 (establish) | Every scene opens on the full board (scale 1, the board fills the frame) — the camera's identity frame. Cameraless scenes keep the load-bearing Lissajous drift (the QC frozen-frame/static-shot lens) byte-for-byte; keyed scenes ride keys with NO drift (the demotion law). | `camera-director.ts` header + `directCamera`; the W1 baseline pin (cameraless byte-identity) |
| 聚焦 (focus) | Per-beat focus rects derived from the BEAT PLAN (one planner, two consumers — W2's `planBeats` drives the camera), framing before each beat's first stroke, eased travel derived from distance + zoom (`CAMERA_TRAVEL_BASE_MS 520 + 420/1000-units + 900/zoom`, clamped 420–1400ms), and the **arrival hold**: the camera settles ≥ `CAMERA_POST_ARRIVAL_MS` (300ms) before the pen lands. | `directCamera` + the §11 pins ("every premium travel respects the min-travel floor and the 1400 cap", "a premium arrival completes a hold before the pen lands" — `held === checked`) |
| 回归均衡终构图 (return to a balanced final composition) | The tail settle: over the scene's remaining tail the camera eases OUT to a slightly wider frame (a slow, bounded settle — the zoom-speed wall `0.4/s` is the real bound) so the finished artwork reads as the balanced final composition. | `camera-director.ts` tail-settle block + the §11 pin's `isTailSettle` carve-out (the settle intentionally spans the whole tail) |
| 完成后保持成品 2–3 秒 (hold the finished artwork 2–3 s) | `WB03B_PRESENTATION_HOLD_MS = 2800` (`timing.ts:2076`): on the tiers carrying `handExit`, the presentation hold extends the delivered clock and the hand EXITS (the §11 exit target glide) — the finished board holds ~2.8 s before the cut. The final-frame comparison receipts (WB-03B-R/WB-03B-S deliveries) measured the exit + hold on delivered pixels. | the hold constant + `final-frame-comparison.json` / `final-frame-arm-{c,d}.png` in the benchmark evidence |

## The wiring (the Phase-0 finding's fix)

The WB-01 seam passes the resolved laws to the director at BOTH production call sites (the render loop and the editor preview — `effectiveCameraKeys(scene, w, h, ms, geometry, events, { assetTags, carryRect, laws })`), so `cameraArrivalHold`/`cameraDistanceTravel` EXECUTE in production instead of staying configured-but-dead. The WB-01 battery's E9 pins hold the wiring: premium keys ≠ legacy keys (the laws change the directed keys), authored keys stay senior, and the receipt's camera evidence counts the travel gates the director actually ran.

## What the "camera static" report was

The user-reported static camera (~16s progressive house render, illustrated hand) predates the integration — its renderer identity is not on this tree (the same provenance finding as WP4's ink-visibility verdict). On the integrated tree the camera motion is: (a) implemented as the arc above, (b) wired through the WB-01 law seam, (c) pinned by four batteries, and (d) measured on delivered pixels in the benchmark evidence (arms B/C/D carry directed camera keys; the receipt rows count the real gate invocations). No engine change is warranted by the report; a deliberate re-tune (longer arrivals, stronger focus punch-ins) would ride a fresh rendered A/B — the WP8 benchmark's arm-A/B pair is the comparison substrate.

## Verdict

**No engine change required.** The camera director's arc (establish → focus per beat with arrival holds → tail settle to the balanced final) is implemented, wired through the production seam, and pinned. The presentation hold (2.8 s) rides the handExit tiers and is measured in the benchmark evidence. WP6 closes with this receipt; the WP8 benchmarks carry the delivered-pixel proof.
