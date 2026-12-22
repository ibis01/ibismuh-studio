# WB-INTEGRATION-03 Phase F — the four measured arms on the consolidated tree

Source: `integration/wb-complete-engine` @ `d428972e983c3f8f07699056d6a449c9ce49038d` (tree `5626721b`, byte-verified on GitHub).

Driver: `scripts/wb03a-benchmark.mts` as committed, plus this exact delivery-tooling patch (per-arm invocation only; no render-path change — the committed driver + this patch = the executed driver):

```diff
--- a/scripts/wb03a-benchmark.mts
+++ b/scripts/wb03a-benchmark.mts
@@ async function main(): Promise<void> {
+  const only = (process.argv[2] ?? "all") as "all" | "a" | "b" | "c" | "d";
   const fx = buildHouseFixtures();
@@ for (const arm of arms) {
+    if (only !== "all" && arm.kind !== only) continue; // WB-INTEGRATION-03 Phase F: per-arm invocation for sandboxed delivery
     const project = projectFor(
```

| Arm | Treatment | Frames | Container | Wall | MP4 sha256 (first 16) |
|---|---|---|---|---|---|
| a | direct stroke (the existing representation) | 720 | 30.02s 1920×1080@24 h264 | 73.9s | a2764c920f3a9c39 |
| b | registered ink, shared reveal domain (V = A·R) | 720 | 30.02s 1920×1080@24 h264 | 82.9s | 6f54ce674ec7243e |
| c | registered ink, object-isolated masks (V = A·O·R) — the canonical arm | 720 | 30.02s 1920×1080@24 h264 | 212.0s | 051cf09d240868dd |
| d | diagnostic: the guide map as the ink (C's schedule) | 720 | 30.02s 1920×1080@24 h264 | 62.4s | 9720b7f38909d39b |

All four MP4s ffprobe-verified: h264, 1920×1080, 24/1 fps, exactly 720 frames. Renderer identity on the consolidated tree: `hand:hand-library-g3-photo-v1` — the G3 photo hand from the WB-03B lineage rides the integration (visible in the identity itself).

**Binary delivery channel:** MP4s and contact sheets cannot ride the GitHub contents API (binary); they are delivered out-of-band (session download channel `wb-integration-03-evidence/`) with the SHA-256 provenance in `SHA256SUMS.txt` (21 files: every MP4, contact sheet and JSON receipt of the delivered package). The JSON receipts here (manifest / SHA256SUMS) are the measured records.

**Honesty notes:** (1) the manifest's per-arm `mp4Sha256` values are cross-checked CONSISTENT against `SHA256SUMS.txt`. (2) The engine's internal production receipts stamp WB-03A-era provenance constants (`sourceSha: 60bc5557…`) — static provenance strings carried inside the engine, NOT measured values of this run; the render executed on the consolidated tree above (`manifest.json.provenance`). (3) The manifest's `knownLimitations` note says CI was not re-executed in the render environment — the battery WAS re-executed for the integration (local: 70/0; GitHub CI on `d428972e`: Typecheck·Lint·Unit SUCCESS), recorded here rather than doctoring the measured manifest.
