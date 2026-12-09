# Whiteboard Intelligence — Implementation Report (M1–M9)

Standing report for the whiteboard-intelligence engineering milestone run that began from the M0 baseline audit (`whiteboard-intelligence-audit.md`, branch `whiteboard-intelligence/m0-audit`, commit `6b0cbeeb`). Every claim below carries its commit hash, its battery, and its honest status. **No model inference was run and no model-quality claim is made anywhere** — the BF16 Phase-1 experiment (M1) remains BLOCKED on infrastructure and its instrument is committed.

Environment: Node v24.23.0, the repo's own documented SQLite battery setup (`DATABASE_URL` → `prisma/schema.sqlite.prisma` + `prisma db push` + `migrate-stage2`).

---

## 1. Milestone ledger (M1–M8 landed; M9 = this report + the benchmark)

| Milestone | Status | Commit | The one-line deliverable |
| --- | --- | --- | --- |
| M0 — baseline audit | **PASS** (prior session) | `6b0cbeeb` | the read-only baseline audit + the implementation plan (exact paths, dependencies) |
| M1 — real provider validation | **PARTIAL (instrument PASS, run BLOCKED)** | `853ae1ff` | `scripts/wb-recon-provider-experiment.mts` + the one-corpus extraction (`scripts/lib/wb-recon-corpus.mts`); this session's run honestly records `blocked-no-endpoint` under `validation/wb-recon-provider-experiment/` |
| M2 — Studio UI + candidate lifecycle | **PASS** | `0d252cc2` | the reconstruction panel (explicit entry, polled lifecycle, wall-preview review, approve/reject), the list route, the candidate index, WebP end-to-end, 37-pin route battery |
| M3 — asset integration + place in scene | **PASS** | `3ff1df4b` | the compiled draw order lands as the asset's initial draw map, compiled fields persist via the row's provenance block, safe-area-fit placement through the studio's own mutation, 42-pin battery incl. validated PUT + engine scheduling |
| M4 — quality assessment | **PASS** | `d3326b4c` | `reconstruction/quality.ts` (8 measured metrics over a content-normalized 256² raster comparison) + the six-outcome taxonomy; 17-pin battery |
| M5 — stroke grouping + sequencing | **PASS** | `18a3f296` | `reconstruction/sequencing.ts` (union-find grouping, nearest-endpoint chain, direction preservation; fixture travel 794→418 = −47%); 19-pin battery incl. the one-derivation engine path |
| M6 — hand coordination | **PASS** | `f815a974` | the real-hand gate's `recon-reversed` case: the full pixel-evidence lockstep proof over reversed reconstruction geometry; **13/13 gate cases green, no threshold changes** |
| M7 — editable reconstruction | **PASS** | `34773c17` | the candidate revision law (hidden/reversed edits as a separate revision.json), PATCH/DELETE routes, revision-aware preview, approval compiles the edited revision, provenance chain; 51-pin battery |
| M8 — fallback intelligence | **PASS** | `cc98e3d2` | `reconstruction/fallback.ts`: the explicit A–F outcome ladder derived from manifest + quality; the panel renders the plan; 19-pin battery |
| M9 — benchmark + hardening | **PASS (instrument)** | this commit | `scripts/wb-recon-quality-benchmark.mts` (24/24 admitted, 24/24 deterministic, p50 322 ms / p95 406 ms, travel −11%) + the four reports + the final sweep |

Status vocabulary is the master prompt's: **PASS** (first-hand evidence), **PARTIAL** (real, bounded gaps named), **NOT VERIFIED** (no evidence possible in this environment), **BLOCKED** (infrastructure).

## 2. What was verified first-hand (the verification sweep at M9)

| Command | Result |
| --- | --- |
| `npm run test:whiteboard-reconstruction-fixtures` | 14/14 pass |
| `npm run test:whiteboard-reconstruction-pipeline` | 10/10 pass |
| `npm run test:whiteboard-reconstruction-route` | 51/51 pass (real handlers, real SQLite, real queue, local worker fixture) |
| `npm run test:whiteboard-quality-assessment` | 17/17 pass |
| `npm run test:whiteboard-reconstruction-sequencing` | 19/19 pass |
| `npm run test:whiteboard-reconstruction-fallback` | 19/19 pass |
| `scripts/wb-real-hand-gate.mts --stage cases` | 13/13 (incl. `recon-reversed`) |
| `node --import tsx scripts/test-unit.mts` | 1150/1150 pass |
| `npm run test:whiteboard-draw-map-route` | 26/26 pass |
| `npm run test:whiteboard-placement` | 27/27 pass |
| `npm run typecheck` / `npm run lint` | exit 0 |
| `scripts/wb-recon-quality-benchmark.mts` | 24/24 admitted · 24/24 deterministic · p50 322 ms · p95 406 ms |

## 3. Architecture decisions (and the seams that were NOT touched)

1. **One vocabulary everywhere.** The sequence, the revision, and the fallback plan all land in EXISTING contract fields: `drawOrder`/`penGroups` (compile), the initial **draw map** (the ONE draw-order authority for uploads — reorder/reverse/split/hide editors operate natively), and the receipt/provenance blocks. No second renderer, compositor, hand, clock, admission wall, or asset library was introduced; `timing.ts`/`wb-page.ts` were not modified at all (M6's proof needed zero engine changes).
2. **The wall outranks everything.** Quality (M4) runs only on wall-admitted bytes and is advisory; the review surface renders the wall-admitted fragment (`previewSvg` re-run at read time — the preview ≡ approved one-derivation law), never the raw stored document (the pre-sanitization audit bytes).
3. **The author decides.** Approval is single-shot; the candidate revision (M7) is a separate creative object (the draw-map store's source law); the fallback plan (M8) presents the labelled-raster ceiling (E) as an author choice, never a silent swap.
4. **The engine rides derivations.** Sequenced order + direction reach the schedule through the map-derived fragment (`applyDrawMap` → `buildGeometry` → `scheduleScene`), pinned end-to-end in the sequencing battery and the route battery's placement pins.

## 4. Deliberate scope notes

- The reconstruction feature remains **dark by default**: no provider endpoint ships configured, and ordinary uploads never trigger GPU work (the panel's entry is explicit and labeled).
- The benchmark's provider is the labeled fixture; **model quality remains unmeasured** (`modelInferenceRun: false` everywhere). The blind-review 11-dimension gate is the M1-completion experiment's job.
- Route-level DB batteries now exist for the reconstruction lane (the M0 audit's named hardening gap).
