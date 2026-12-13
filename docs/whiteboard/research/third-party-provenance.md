# Third-Party Provenance Registry — whiteboard research (M0)

- **Status:** ACTIVE — the registry of record for every third-party repository, library, asset set, or model surface studied for the whiteboard lane.
- **Date:** 2026-12-14 · **Milestone:** M0 (research and baseline — docs-only)
- **Mandate:** the operator's directive "Whiteboard Engine Research, Independent Implementation & Production Excellence" (2026-12-14) names this exact path (`docs/whiteboard/research/third-party-provenance.md`) as the provenance registry.
- **Companion documents:** [`technique-adoption-matrix.md`](technique-adoption-matrix.md) (which concepts we adopt and where they land), [`independent-implementation-proposal.md`](independent-implementation-proposal.md) (how each adoption is built independently), [`m0-research-baseline-2026-12-14.md`](m0-research-baseline-2026-12-14.md) (the M0 consolidation), [`whiteboard-workspace-ux-spec.md`](whiteboard-workspace-ux-spec.md) (the UX consequences).

## 1. Governing rules (from the directive — restated as registry law)

1. **Independent TypeScript implementation is the default.** We study third-party work to understand techniques and pitfalls, then implement from first principles in this repository's own architecture.
2. **No verbatim copying. No mechanical translation. No disguised plagiarism.** "Translating" a foreign implementation file-by-file into TypeScript is forbidden even when the license would technically allow it. Ideas are studied; expression is our own.
3. **License uncertainty ⇒ do not incorporate.** An uncertain or unverified license is treated as "no".
4. **A repository's license does not cover its bundled assets.** Artwork, fonts, model weights, sample media and prompt catalogs inside an MIT repository may carry their own (or no) license. Each asset class needs its own verification before any use.
5. **Observation is not incorporation.** Reading and describing behavior is always allowed for study; merging bytes is not.
6. **Registry-before-merge.** Any future third-party touch (code, asset, dependency, model) must be appended to this registry, with a license verdict, in the same PR that introduces it.

## 2. Verification method

All five reference repositories were inspected live on 2026-12-14 over the GitHub API, authenticated as `ibis01`:

- LICENSE files read in full — `SOURCE_VERIFIED` for every license verdict below;
- repository roots inventoried for bundled asset classes (directories, manifests, notices files);
- implementation reality checked against README claims (stacks, dependencies, monorepo layouts);
- `THIRD_PARTY_NOTICES.md` of gnipbao/whiteboard-video-engine read in full; `packages/renderer/package.json` of ToBeWin/HandDraw-Skill read in full;
- findings cross-checked against the M0 production-quality audit §5–§6 ([`../m0-production-quality-audit-2026-12-14.md`](../m0-production-quality-audit-2026-12-14.md)), which inspected the same five repositories the same day.

Evidence classes used here follow the programme contract: `SOURCE_VERIFIED`, `NOT_VERIFIED`, `BLOCKED` (definitions in the audit header).

## 3. Registry summary

| # | Repository | License (code surface) | Bundled-asset risk | Posture for this project | Source reuse | Asset reuse | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | gnipbao/whiteboard-video-engine | MIT © 2026 contributors | **HIGH** — its own `THIRD_PARTY_NOTICES.md` states artwork / fonts / model weights / renderer code of the style-catalog sources are outside the MIT surface | Concept study + pattern observation only | NONE | NONE (zero bytes) | Observations recorded; independent TS implementation only |
| 2 | masihsultani/whiteboard-animator | MIT © 2026 Masih Sultani | **MEDIUM** — ships a bundled 83 MB ONNX CRAFT text-detector (own provenance, unverified) | Concept study only | NONE | NONE | Its headline concepts are already at parity in our core (audit §5 delta 3) |
| 3 | penwell-app/draw-on | MIT © 2026 Pratik Tomar | LOW — demo media are the author's; no code-surface caveats found in the root inventory | UX/interaction concept study (seek/scrub) | NONE | NONE | Interaction patterns inform the workspace UX spec only |
| 4 | ToBeWin/HandDraw-Skill | MIT © 2026 ToBeWin (repo surface) | **HIGH** — `packages/renderer` depends on **Remotion 4** (commercial license regime) | Plan-DSL concept study; dependency adoption BLOCKED | NONE | NONE | Remotion dependency recorded as an adoption hazard |
| 5 | Rsverma/OpenDoodler | **AGPL-3.0** | N/A — strong copyleft applies to code and derivatives | **Observation-only, behavior level** | NONE — hard exclusion | NONE — hard exclusion | No code / deps / assets / prompts, ever, without operator + legal approval |

## 4. Per-repository entries

### 4.1 gnipbao/whiteboard-video-engine — MIT (code surface)

- **What was studied:** pipeline organization of a Python whiteboard-video engine: image preprocessing → (optional neural) line-art extraction (Informative Drawings / Anime2Sketch per its docs) → skeleton tracing → smoothing + short-stroke merge → path decomposition → "large outline → details" ordering → contour-aware fills → narration-timestamp scheduling (Doubao Seed-TTS word timestamps + SRT) → MP4 assembly; 4 fixed-angle built-in hands + procedural hands; no scrubbing.
- **License verdict:** MIT on the code surface (`SOURCE_VERIFIED`, 2026-12-14). The repository's own `THIRD_PARTY_NOTICES.md` (read in full, 2026-12-14) declares that style-prompt recipes were adapted from the MIT-licensed `hand-drawn-styles` (© liulei) via the MIT-licensed `story-to-handdrawn-video` (© gnipbao) catalogs, and that **no sample artwork, brush files, fonts, model weights, or renderer code from those repositories is included** — i.e., the visual/asset surface is explicitly carved out of the MIT grant. This is the exact "repo license ≠ bundled asset license" case the directive warns about.
- **Must never happen:** treating the repository's artwork, fonts, or model weights as MIT-reusable; translating its Python modules into TypeScript file-by-file; adopting its neural model weights without a separate license verification.
- **What we take:** none of its bytes. Concepts (the preprocessing→skeleton→merge shape of a tracing pipeline, outline-before-details ordering, narration-timestamp scheduling shape) inform our own design in [`technique-adoption-matrix.md`](technique-adoption-matrix.md) rows T05/T06/T08/T12.

### 4.2 masihsultani/whiteboard-animator — MIT (code surface)

- **What was studied:** raster→animation approach (skeleton-driven drawing of a static illustration, hand sprite following the pen position); CRAFT-based text-vs-shape discrimination; endpoint-first stroke semantics ("a V starts at a tip, not the apex"); junction decomposition into sequential pen paths (a grid never grows from the middle); containers-before-contents ordering; word-level handwriting; estimated (not speech-aligned) pacing; README explicitly lists "a hand or marker sprite that follows the pen position" as wanted help.
- **License verdict:** MIT (`SOURCE_VERIFIED`, 2026-12-14). The bundled ONNX model (83 MB) has its own provenance — unverified, therefore unusable by us (rules 3 + 4).
- **Must never happen:** shipping that ONNX artifact or any derivative; copying its preprocessing scripts; treating "MIT repo" as covering the model.
- **What we take:** none. The audit (§5 delta 3) records that our own tracing core is already at reference parity on endpoint/junction semantics — nothing here needs adoption.

### 4.3 penwell-app/draw-on — MIT

- **What was studied:** TypeScript canvas/SVG progressive-drawing interactions: draw-order attributes (`data-draw-order`), five draw modes incl. stagger and constant pen speed, fill/label fade modes (`end`/`stroke`/`none`), `seek(fraction)` scrubbing with scroll scrub, in-browser WebM/PNG export; zero-dependency library design (optional React peer).
- **License verdict:** MIT (`SOURCE_VERIFIED`, 2026-12-14); zero runtime deps; no asset caveats found in the root inventory (demo GIF/WebM/MP4 media are the author's and are not reused).
- **Must never happen:** pasting its interaction code into the editor; reusing demo media.
- **What we take:** interaction concepts only, folded into [`whiteboard-workspace-ux-spec.md`](whiteboard-workspace-ux-spec.md) (seek/scrub of an in-flight draw) and the adoption matrix (T10). The audit notes our editor already has the model (`draw-timeline-model.ts`) but interactive scrub is `NOT_VERIFIED` — draw-on is ahead there.

### 4.4 ToBeWin/HandDraw-Skill — MIT (repo surface) with a Remotion dependency hazard

- **What was studied:** agent-authored deterministic animation plans (a constrained DSL, ≤8 objects/scene), plan-then-render separation; monorepo layout (`packages/core`, `packages/renderer`, `packages/audio`, `packages/cli`); renderer sources are React/Remotion components.
- **License verdict:** root LICENSE is MIT (`SOURCE_VERIFIED`, 2026-12-14). **But** `packages/renderer` depends on Remotion 4 (`SOURCE_VERIFIED` — renderer sources and package manifest match Remotion APIs; the audit records the stack as "TS + Remotion + ffmpeg"). Remotion is not an ordinary OSS license for commercial use; adopting anything from that chain would import a commercial rendering framework's licensing regime into a proprietary pipeline.
- **Must never happen:** adopting `packages/renderer` or the Remotion toolchain; treating the MIT root as if it blessed the dependency chain.
- **What we take:** the plan-DSL *idea* (bounded objects per scene, deterministic plan fingerprints) — which our engine already implements in its own way (fingerprinted `StrokeChoreographyPlan`, refusal plans); recorded in the matrix (T13) for traceability.

### 4.5 Rsverma/OpenDoodler — AGPL-3.0

- **What was studied:** behavior-level product observation only (editor layout, layers, timeline, camera movement, voiceover/music tracks, export flow) — the strongest available reference for what a *product* (not a library) exposes to users.
- **License verdict:** AGPL-3.0 (`SOURCE_VERIFIED`, 2026-12-14). Strong copyleft: incorporating any of its code — or a derivative of it — into this proprietary service would force AGPL obligations onto the whole offering.
- **Must never happen (hard exclusion zone):** copying or "translating" code; adopting artwork or prompt assets; reimplementing its algorithms after reading its source in implementation detail. Study stays at the behavior level and is recorded as observations, not algorithms.
- **What we take:** product-level interaction patterns for the workspace UX spec, attributed as "observed behavior, no source reuse".

## 5. This project's own third-party surface (unchanged by M0)

| Item | License | Status |
| --- | --- | --- |
| Caveat handwriting glyph table (committed, sha-pinned) | OFL font family; generated table committed with provenance | SOURCE_VERIFIED (audit §2); unchanged in M0. ASCII 0x20–0x7E only |
| Runtime deps: `sharp`, `playwright`, `polygon-clipping`, Prisma/queue, ffmpeg (system binary) | their own licenses, already in `package-lock.json` | pre-existing; no changes in M0; no ML runtime anywhere in production (CPU-renderable end-to-end) |
| Hand/pen art families (marker/pencil/chalk/photo) | in-house art, provenance under `docs/whiteboard/photo-hand-provenance/` | SOURCE_VERIFIED; unchanged |
| Root `THIRD_PARTY_NOTICES.md` | — | does not exist yet (audit §6). Will be created by the first PR that adopts any notice-bearing third-party material. None is warranted today: M0 adopts nothing. |

## 6. Future-candidate intake procedure (for mission M1+)

1. Open a registry entry in this file **in the same PR** as the first touch: repository/asset URL, license verdict + verification date, what is taken, why the independent-implementation rule is (or is not) triggered.
2. Assets: verify the asset's own license (not the repo's). Model weights: verify the model's license AND the training-data posture if stated.
3. Dependencies (npm): record exact version, license, maintenance status, and the reason a first-party implementation is insufficient.
4. Anything uncertain: do not incorporate; record the uncertainty and the open question instead.
5. Attribution: land required notices in root `THIRD_PARTY_NOTICES.md` in the same PR.

## 7. Attestation (M0)

As of 2026-12-14: **no third-party source code, no third-party assets, no new dependencies, and no model weights have been merged** for the whiteboard effort. M0 is docs-only; every M0 artifact is an original document. The five reference repositories remain exactly that — references.
