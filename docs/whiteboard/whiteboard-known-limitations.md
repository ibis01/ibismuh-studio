# Whiteboard Intelligence — Known Limitations

The honest register. Every item names what cannot be claimed today, why, and what would close it. Vocabulary: **NOT VERIFIED** (no evidence possible here), **BLOCKED** (infrastructure), **bounded** (works, with named limits).

---

## 1. Model output quality — NOT VERIFIED (BLOCKED on a BF16 worker)

The highest-priority limitation, inherited from the M0 audit and unchanged by M1–M9: **no real Unlimited-SVG inference has ever run.** Every candidate the batteries exercise is a labeled fixture. What this means concretely:

- Real outputs may lean on fill-carrying compounds and non-translate transforms — both RETIRE elements deliberately (never silently). A real candidate could arrive visually hollow; only the Phase-1 experiment measures how much survives.
- The §7 quality thresholds (coverage floors, fidelity bands) were calibrated on fixture geometry, not model output. They are honest starting bands; the M1 run's receipts should re-validate them before dark-launch ends.
- The blind-review 11-dimension gate (mean ≥4/5, no class <3/5) has **no renders to review**. It is the target gate, not an achieved one.
- Closer: **no comparative VideoScribe/Doodly claims exist** — the comparative analysis document is analysis; no comparative renders were produced and none are claimed.

**Closes when:** `IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT` points at a BF16 worker and `scripts/wb-recon-provider-experiment.mts` runs the 8-class corpus (operator recipe in the feasibility report's M1 addendum).

## 2. The reconstruction lane ships dark (bounded, deliberate)

No provider ships configured; the Studio panel's entry is the only trigger, and it refuses readably (503 with the fix) when unconfigured. Ordinary uploads never touch the GPU lane. Consequence: in a default deployment, the panel shows the readable refusal — the feature is discoverable but not usable until the operator configures a worker. This is the master prompt's own deployment law (worker-only inference), not an accident.

## 3. Quality assessment bounds (bounded, measured)

- The raster comparison is content-normalized (each side's ink bbox fills the 256² canvas): scale/translation-invariant, deliberately tolerant to content-box drift (DILATE_RADIUS 8 ≈ 3% of the frame). It is a SHAPE comparison, not a pixel-diff SSIM; color/texture differences below the ink/chroma floor are invisible to it.
- Stroke-consistency reads stroke-width from `stroke-width` attributes only (defaulted pens read as uniform).
- Duplicate-geometry detection uses measured command/point signatures — a cheap deterministic proxy, not a geometric hash.
- The thresholds are first-hand calibrated on fixtures; the M1 run should re-validate (see §1).

## 4. Sequencing bounds (bounded, deterministic)

- The chain is GREEDY nearest-endpoint with total tie-breaks — a strong deterministic heuristic, not a global TSP optimum. Pathological layouts can still zig-zag; the draw-map editor is the author's correction surface.
- Grouping's gap threshold scales with stroke size (union-find over bbox proximity); interleaved multi-object art (a grid of 30 tiny glyphs) may over- or under-group — the review manifest shows every grouping with evidence, and the draw map edits it.
- The sequence's direction rides the initial draw map at approval; editing direction AFTER approval happens through the existing draw-map editor (by design — one editing vocabulary).

## 5. Revision workflow bounds (bounded)

- The revision vocabulary is hide/show + direction flip (the master prompt's §11 minimum); per-element stroke restyling (color/width) and re-grouping remain the APPROVED asset's draw-map/behaviour editors, not candidate revisions.
- A revision is one object per candidate (last write wins); there is no revision HISTORY — the activity log records each edit's author/time, and the pristine candidate bytes are never modified.

## 6. Performance/reliability bounds (bounded, measured in this environment)

- The benchmark's latency receipts (p50 322 ms / p95 406 ms) cover the LAN's own stages with a fixture provider; a real worker's latency/VRAM/queue behavior is unmeasured until M1's worker exists.
- Reconstruction rides the per-video job lane: a slow worker delays that video's other jobs (caps/backoff exist; a loaded-worker drill is future work).
- The route batteries run against the SQLite mirror; the PostgreSQL CI lane runs the standard repo batteries (the reconstruction lane uses the same tenant-db seam — no second DB vocabulary).

## 7. Process notes

- The GitHub PAT pasted into the prompting chat must be **revoked/rotated** (process, not code — the tree carries no secrets; gitleaks runs in CI).
- The four standing reports (this file, the audit, the implementation report, the benchmark report) are the master prompt's required record; each milestone's commit message carries the per-milestone receipt chain.
