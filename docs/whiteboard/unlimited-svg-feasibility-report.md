# Unlimited-SVG feasibility report — Phase 1 (2026-12-08)

**Phase 1 is a hard gate.** This report gives the per-asset-class verdict the
plan's §5.4 demands, and it separates the two evidence classes the plan's
§5.2 law distinguishes: **real model inference** and **fixture-based
validation**. No fabrication is present anywhere in this report: where
evidence could not be produced, the verdict is **NOT TESTED**, with the
blocker named.

- **Companion:** `docs/whiteboard/unlimited-svg-reconnaissance.md` (Phase 0 —
  repository + model reconnaissance, verified sources).
- **Battery:** `scripts/test-whiteboard-reconstruction-fixtures.mts`
  (`npm run test:whiteboard-reconstruction-fixtures`; wired into
  `npm run check` beside `test:whiteboard-trace`).
- **Receipt:** `validation/wb-reconstruction-fixture-receipt.json`
  (gitignored per the 535c90e law; regenerated on every battery run).
- **Baseline:** `main` @ `7ff522f78008ff03bf36e178b21bac1f659664f1`, clean tree.

---

## 1. Execution environment (verified)

| Requirement (published) | This environment | Result |
| --- | --- | --- |
| BF16-capable NVIDIA GPU + driver | `nvidia-smi`: command not found — no GPU | real inference **impossible** |
| x86-64 Linux + `uv` + Python | Linux x86-64, Python 3.12.16 | present |
| Model weights (`baidu/Unlimited-SVG`, MIT) | downloadable, but undecodable without GPU | not loaded |
| Node/TS toolchain for the admission wall | Node 24.23, tsx, 840 packages installed | present |

**No inference was run. No inference result is claimed.** The battery
receipt carries `modelInferenceRun: false` as a machine-checkable statement
of that fact.

## 2. The fixed feasibility dataset (§5.1 — complete and hash-recorded)

The plan's 8-reference corpus exists as deterministic source (SVG) rasterized
to PNG at battery time; every input is sha256-recorded in the receipt. These
are the exact inputs a real-inference run consumes when a GPU is available.

| Reference | Class | Dimensions | PNG sha256 (first 12) |
| --- | --- | --- | --- |
| `ref-educational-diagram` | educational diagram (line art + labels) | 900×700 | `8920ea090a55` |
| `ref-infrastructure` | engineering/infrastructure (bridge schematic) | 1100×800 | `c96eb50ed6c7` |
| `ref-labelled-process` | labelled process (INPUT→PROCESS→OUTPUT) | 900×600 | `35244f19b83e` |
| `ref-character-prop` | character/prop (robot mascot, fill+stroke) | 700×900 | `56db29ffb219` |
| `ref-dense-infographic` | dense infographic (2×2 stat panels) | 1000×1000 | `68b5aebd2f06` |
| `ref-portrait` | portrait aspect | 800×1200 | `fbe2312067e8` |
| `ref-square` | square aspect | 1024×1024 | `07f57db7da0b` |
| `ref-landscape` | landscape aspect | 1280×720 | `6a9f048af8e1` |

The corpus is line-art/diagram-weighted per the plan ("Include line-art and
diagram-style references, not only photographs"); the character/prop and
infographic panels deliberately mix fills and dense detail — the classes the
plan expects to stress grouping, compound geometry, and text fidelity.

## 3. Real model inference (§5.2) — NOT TESTED

Every receipt field the plan's §5.2 requires for real runs (model revision,
sampling settings, preprocessing parameters, raw output hash, token count,
inference latency, peak VRAM, XML completeness, element/path/group/text
counts, sanitizer/validator verdicts, render preview, visual fidelity,
animation suitability) is **unfilled and marked NOT TESTED** for all eight
classes. Filling those rows requires a BF16 GPU environment; the reconnaissance
doc (§6, §10) records that neither published source states peak VRAM,
latency, cold-start, or concurrency numbers, so nothing can be inferred from
documentation either.

## 4. Fixture-based validation (§5.2 fallback — performed, honestly labeled)

What WAS proven this session: model-shaped candidates pushed through the
REAL production admission wall (`validateUploadedSvg`: transport → sniff →
sanitize → budgets → the W3 `validateAsset` geometry law). Nine fixtures, all
results machine-recorded. **These prove the WALL's behavior, not the
MODEL's quality** — the two must never be conflated (the plan's own law).

### 4.1 Results

| Candidate fixture | Emulates | Wall verdict | Evidence |
| --- | --- | --- | --- |
| `wb-recon-happy` | a well-formed reconstruction (3 single-subpath strokes, 1 fill, 1 label) | **ADMITTED** — 3 paths, 1 text, 13 commands, 564 B | the happy path is real; the fill-after-outline law held at admission |
| `wb-recon-hostile` | XSS payload: `<script>`, `onclick`, `foreignObject`, `javascript:` href, `<image>`, SMIL `<animate>` | **ADMITTED-NEUTRALIZED** — stored fragment contains zero executable residue (script/foreignObject/image/animate/on\*=/javascript: all absent) | the pipeline's documented design: neutralize, not punish; the census named every unsupported feature BEFORE sanitization |
| `wb-recon-compound` | typical model output: one path, two `M` subpaths | **REFUSED** — "draws 2 separate strokes (a mid-path M/m teleports the hand) — split it into one path per stroke" | the teleport law fires on exactly the pathology the plan predicts |
| `wb-recon-path-overflow` | dense geometry: 600 commands in one path | **REFUSED** — "exceeds the 512-command per-path budget" | per-path wall fail-closed |
| `wb-recon-total-overflow` | dense asset: 5 paths × 450 = 2,250 commands | **REFUSED** — "2250 total path commands exceed the 2048-command per-asset budget" | the TOTAL wall fires even when every path is individually legal |
| `wb-recon-transport-overflow` | a 256 KB+ SVG (30k-token outputs can reach this) | **REFUSED** — "the SVG is 256 KB — the upload cap is 256 KB" | the transport wall fires before any parse |
| `wb-recon-degenerate-viewbox` | viewBox 8×8 | **REFUSED** — "below the 16px minimum" | the sniff's placement walls |
| `wb-recon-unclosed` | truncated model stream (missing `</svg>`) | **REFUSED** — "the `<svg>` root is never closed" | malformed/incomplete documents are refused, not repaired |
| `wb-recon-nonfinite` | `d="M 100 100 L NaN 150 L 200 200"` | **ADMITTED — RECORDED GAP** (see §5) | non-finite input silently degrades instead of failing |

Determinism: the admission report is byte-identical on double-run
(the repo's determinism law, pinned for the reconstruction lane's inputs).

### 4.2 The honesty accounting cannot be inflated (verified)

`drawingGenuineness` (timing.ts:1464) was pinned directly: a reveal-only
event list (wipes + fades) reports `progressiveShare: 0` — the no-false-success
law; a mixed list reports the exact share (3/5 → 0.6); glyph contours are
counted as handwriting. **Consequence for this plan:** even if a future
reconstruction lane admitted every path of a model output, the rendered
genuineness receipt CANNOT credit compound/fill content as drawing — the
accounting reads the schedule, not asset claims. The plan's §10.6 gate is
already enforced by existing code.

## 5. New findings this session (evidence-based, actionable)

1. **THE RECORDED GAP — non-finite coordinates degrade silently.**
   `parsePathData("M 100 100 L NaN 150 L 200 200")` yields 4 commands: the
   `N` is skipped, `a` is misread as an arc command with a stray argument,
   the flattened point list SHRINKS to [(100,100), (200,200)], every gate
   passes, and the candidate is ADMITTED with wrong geometry
   (`wb-recon-nonfinite`: admitted, 4 commands). The master prompt §7.1
   explicitly requires "Non-finite numeric values" rejection. **The
   reconstruction normalizer (Phase 3) must add a fail-closed finiteness
   gate BEFORE parse.** The battery pins today's behavior as the deliberate
   tripwire; flipping its assertion is the recorded way to close the gap.
2. **`<filter>` (and by extension clipPath/mask/pattern/gradients) pass the
   sanitizer.** The blocked list (svg.ts:33-45) covers the hostile classes,
   not the unsupported-decorative ones; `wb-recon-hostile`'s `<filter>`
   survives into the stored fragment. Inert in the stroke grammar, but
   UNSUPPORTED — the census-before-sanitize pattern demonstrated in the
   battery is the required shape for the normalizer's unsupported-feature
   accounting (§7.3: "A candidate that exceeds a budget must be rejected or
   explicitly marked unsupported. Do not silently truncate").
3. **The 256 KB transport wall vs. 30,000-token outputs is a REAL budget
   conflict.** Rough arithmetic (labeled estimate, not measurement): 30k
   tokens of SVG text can approach or exceed 256 KB of markup; dense
   classes (infographic, portrait photo-style) are the likely casualties.
   The honest per-class consequence is budget classification or candidate
   splitting — never wall-loosening (the master prompt's constraint 15 and
   §7.3 agree with the repo's own fail-closed law).
4. **The compound-path wall is the single biggest structural filter.** Every
   multi-subpath path a model emits is refused at admission today. A
   reconstruction lane MUST split compound paths into single-subpath paths
   (or route them to author review) BEFORE `validateAsset` — the plan's
   `compound-review` status, made concrete by an existing, pinned check.
   This is now verified evidence, not assumption.

## 6. Per-asset-class Phase 1 decision (§5.4)

| Asset class | Real-inference verdict | Fixture pre-check |
| --- | --- | --- |
| Educational diagram | **NOT TESTED** | wall behavior verified |
| Engineering/infrastructure illustration | **NOT TESTED** | wall behavior verified |
| Labelled process diagram | **NOT TESTED** | wall behavior verified |
| Character/prop illustration | **NOT TESTED** | wall behavior verified |
| Dense infographic | **NOT TESTED** | wall behavior verified; budget collision predicted (§5.3) |
| Portrait reference | **NOT TESTED** | wall behavior verified |
| Square reference | **NOT TESTED** | wall behavior verified |
| Landscape reference | **NOT TESTED** | wall behavior verified |

**A successful SVG parse is not a GO decision** — and no parse evidence
exists at all here. No class earns GO, LIMITED-GO, or NO-GO from this
session; every real-quality verdict stays **NOT TESTED** until the §7
experiment runs on GPU hardware.

## 7. The Phase 1 completion experiment (what a GPU run must do)

The battery, the corpus, and the receipt schema are ready and committed. The
completion experiment is deliberately minimal (full schema in the
reconnaissance doc §11):

1. Pin the model revision (commit hash) and record it in every row.
2. Run the 8 references, greedy, 2048 preprocessing, alpha→white; record
   hashes/bytes/latency/peak VRAM per the §5.2 field list.
3. Push each raw output through `validateUploadedSvg` AS-IS (no leniency),
   then through the census; record path/group/text counts, unsupported
   features, validator findings.
4. Render admitted candidates through the production path and score the
   §5.3 suitability questions honestly.
5. Update §6 of this file with per-class GO / LIMITED-GO / NO-GO and
   reference the raw artifacts.

## 8. Phase 1 decision and gate state

**PHASE 1: NOT COMPLETE — real-inference evidence unavailable in this
environment (no GPU). Fixture-based validation: COMPLETE and PASSING.**

Consequences, per the plan's own gate law:

- **Phase 2 (provider-neutral reconstruction contract) is NOT AUTHORIZED.**
  No production module, no routes, no queue kinds, no new dependencies were
  built — the gate said stop, and the work stopped.
- What IS committed: this report, the reconnaissance doc, the fixture
  battery (14 tests, wired into `npm run check`), and zero changes to any
  existing module's behavior (the only production-file edit is the
  additive `package.json` script + check-chain entry).
- The next session that obtains GPU access can complete Phase 1 without
  writing new production code: the corpus, the battery, the receipt schema,
  and the decision framework are all in place.

## 9. Test commands and results (this session)

| Command | Result |
| --- | --- |
| `node --import tsx scripts/test-whiteboard-reconstruction-fixtures.mts` | **14/14 pass** (8 references hash-recorded; 9 candidates through the real wall; 1 recorded gap) |
| `npx tsc --noEmit` | **exit 0** |
| `eslint scripts/test-whiteboard-reconstruction-fixtures.mts` | **clean** |
| `npm run test:whiteboard-trace` | **25/25 pass** (existing battery, no regression) |
| `npm run test:upload-limits` | **PASS** (existing battery, no regression) |

## 10. Re-verification — second session, 2026-12-08

The branch was rebased onto the current main (`208dc163356b42484af903142ad3df23f64a183d`;
three whiteboard commits since the `7ff522f` baseline, none touching the
admission wall, the asset contract, or the queue boundaries) and every claim
of this report was re-checked mechanically at the new base:

| Command | Result at `208dc16` |
| --- | --- |
| `npm run test:whiteboard-reconstruction-fixtures` | **14/14 pass** — 8/8 references hash-recorded; 9 candidates through the real wall (3 admitted, 6 refused); the non-finite-coordinates gap still recorded; receipt `modelInferenceRun: false` |
| `npx tsc --noEmit` | exit 0 |
| `npx eslint scripts/test-whiteboard-reconstruction-fixtures.mts` | exit 0 |
| `npm run test:whiteboard-trace` | **25/25 pass** (frozen W1 untouched) |
| `npm run test:upload-limits` | **PASS** |

No GPU is available in this environment either — §1's environment table
carries over unchanged. §3's NOT TESTED verdicts and §8's gate state carry
over verbatim: **real inference NOT TESTED, fixture validation COMPLETE and
PASSING, Phase 2 NOT AUTHORIZED.**

**Session addendum (same day):** under the user's explicit continuation
directive, Phases 2–6 + the Phase 7 provider seam were then implemented as
fixture-validated code (`src/lib/ibismuh/whiteboard/reconstruction/` +
routes + the pipeline battery). That implementation changes NOTHING in this
report's evidence law: the per-class verdicts above remain NOT TESTED, no
inference result is claimed anywhere, and production enablement stays
blocked until the §7 GPU experiment runs. The lane ships DARK (the
provider is unconfigured by default; approved-asset rendering is
independent of it by construction). The implementation record and the
final engineering report live in
`docs/whiteboard/unlimited-svg-implementation-report.md`.

---

*Honesty statement: this report contains no fabricated inference results, no
invented similarity scores, no claimed VRAM/latency numbers, and no claimed
human reviews. All wall verdicts above are reproducible from the committed
battery. Unlimited-SVG's published facts are cited in the reconnaissance
document; its output QUALITY remains unmeasured until the GPU experiment runs.*

---

## M1 addendum (2026-12-10) — the experiment instrument exists; the experiment itself remains BLOCKED

The whiteboard-intelligence master prompt's MILESTONE 1 asked for first-hand
per-class evidence from a real Unlimited-SVG inference run. The instrument
for that run now exists and is committed:

- **Runner:** `scripts/wb-recon-provider-experiment.mts` — drives the SAME
  8-reference corpus the fixture battery pins (extracted verbatim into
  `scripts/lib/wb-recon-corpus.mts`, the one-corpus law) through the lane's
  real preprocess → real external worker → real pipeline (census →
  normalize → THE WALL → classify → compile), and records every receipt +
  raw output under `validation/wb-recon-provider-experiment/<run>/`.
- **This session's run:** BLOCKED — no BF16 GPU worker endpoint is
  configured in this environment. The runner wrote
  `validation/wb-recon-provider-experiment/2026-12-09T18-44-27-132Z/RESULT.json`
  with `status: "blocked-no-endpoint"` and `modelInferenceRun: false`. That
  file is the honest record; **no inference result, latency, VRAM figure,
  or quality claim is made.** The §5 per-class verdicts above remain
  NOT TESTED.
- **Operator recipe (the moment a worker exists):**
  1. Stand up a BF16 GPU worker serving `POST {endpoint}/v1/reconstruct`
     with the Phase-7 contract (reconnaissance doc §7: warm load, bounded
     concurrency, worker-side cache keyed on
     {sourceHash, modelRevision, inference settings, preprocessing version,
     normalizerVersion}).
  2. `IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT=https://<worker> \
     node --import tsx scripts/wb-recon-provider-experiment.mts`
     (optional: `--token …`, `--temperature 0`).
  3. Commit the produced folder verbatim; mirror the per-class facts into
     §5 of this report; only then does the lane leave dark launch.
- **What the runner deliberately does NOT do:** it never scores output
  quality. Admissibility and latency facts are Phase 1's scope; visual
  quality belongs to the blind-review benchmark (M9) over RENDERED output.
