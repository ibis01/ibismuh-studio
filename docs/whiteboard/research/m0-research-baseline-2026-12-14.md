# M0 — Research & Baseline (whiteboard): the consolidation of record

- **Date:** 2026-12-14 · **Milestone:** M0 (research and baseline — docs-only, per the operator directive "Whiteboard Engine Research, Independent Implementation & Production Excellence")
- **Scope law:** no production renderer code, no CI, no schemas, no dependencies are modified in M0. Every claim below is either `SOURCE_VERIFIED` (checked against remote source in this session) or a pointer to the artifact that verified it.
- **Baseline head:** `main` @ `7788394b6e28795274024a92396b259c8e0173c2`.

## 1. Directive traceability — the ten M0 deliverables

| # | Deliverable (directive) | Where it lives | Status |
| --- | --- | --- | --- |
| 1 | Remote architecture audit | [`../m0-production-quality-audit-2026-12-14.md`](../m0-production-quality-audit-2026-12-14.md) §1–§3 (on main via PR #100); state re-verified: this document §2 | COMPLETE |
| 2 | Reference-repository source-level research | audit §5 (live inspection of all five repos, 2026-12-14) + provenance registry §4 | COMPLETE |
| 3 | Licensing & provenance assessment | [`third-party-provenance.md`](third-party-provenance.md) (the registry of record) | COMPLETE |
| 4 | Technical comparison matrix | [`technique-adoption-matrix.md`](technique-adoption-matrix.md) §1 | COMPLETE |
| 5 | Independent TypeScript implementation proposals | [`independent-implementation-proposal.md`](independent-implementation-proposal.md) | COMPLETE |
| 6 | Current rendered-quality baseline | audit §4/§7 (+ this document §4, the carry-over law) | COMPLETE |
| 7 | Prioritized engineering roadmap | this document §5 (the mission-ladder mapping) | COMPLETE |
| 8 | Workspace UX specification (eight pages) | [`whiteboard-workspace-ux-spec.md`](whiteboard-workspace-ux-spec.md) | COMPLETE (spec only — nothing built in M0) |
| 9 | Measurable acceptance criteria | this document §6 | COMPLETE |
| 10 | Implementation risks & dependencies | this document §7 | COMPLETE |

## 2. Verified repository state (this session, 2026-12-14)

- **HEAD:** `7788394b…` (merge of PR #100). **Merge chain since `de44cc3e`:** #94 → #96 → #98 → #99 → #100, all verified through the GitHub PR and commits APIs (`SOURCE_VERIFIED`; the full record is `../../quality/reconciliation-2026-12-14.md`, landed by PR #101).
- **Branch census at M0 close:** `main` @ `7788394b`; `docs/reconcile-pr100-2026-12-14` @ `2885ffe6` (PR #101, open); `docs/whiteboard-m0-research-2026-12-14` (this package). The audit-time branch `feat/whiteboard-workflow-integrity` no longer exists.
- **Closed-unmerged PRs:** #95 (M0 governance reconciliation) and #97 (whiteboard workflow vertical slice). Their content is **not** on main — in particular the "workflow vertical slice" is *not* a baseline capability; the eight-page workspace exists only as the UX specification in this package.
- **Docs-only tail:** no production renderer code has merged after `c3194e4b` (the audited head of the quality audit) — every later commit (`3f646f55`, `5040b437`, `b43d0a6e`, `f7a16050`, `7788394b`) is docs-only, verified from the commit log. The audit's rendered evidence therefore carries over to `7788394b` unchanged.
- **License of record:** proprietary, all rights reserved (Ibismuh Studio / Ismail Ibrahim) — the fact that makes the AGPL exclusion zone absolute and MIT adoption notice-dependent.

## 3. Architecture baseline (what the remote actually is)

Condensed from audit §1 (all `SOURCE_VERIFIED` there):

- **Pipeline:** authored/AI doc → compiled stroke IR (fingerprinted) → choreography planner (ORDER only) → deterministic plan → scheduler adapter → `timing.ts` (WHEN — the single clock) → renderer (`composeScene` + one `APPLY_FRAME_FN`) → ffmpeg MP4.
- **Contract pinned by tests:** plans carry no timing; both plan arms ride identical clocks (P2B receipt: claim keys, first-start, span-end and durations IDENTICAL); preview and export share one applier.
- **Modules of record** (`src/lib/ibismuh/whiteboard/`): `compiled-stroke-ir.ts` (755 ln), `stroke-choreography.ts` (1,427), `timing.ts` (2,026), `beat-plan.ts` (1,034), `assets.ts` (987), `render.ts` (1,163), `wb-page.ts` (528), `whiteboard-planner.ts` (1,713); plus the reconstruction/QA pipeline (12 modules), the workflow coordinator (the honest guided/automatic split), and the benchmark/CI surface.
- **Drift surface:** `whiteboard/e2/` is a complete second engine, imported only by three scripts and not wired into any production route (audit R6 decides: archive or boundary-test).
- **Workflow honesty:** Guided mode completes brief → script → storyboard → visuals → audio with per-stage approvals; Automatic runs the safe subset and honestly stops at the async render/QC stages (`awaiting render`).

## 4. Rendered-quality baseline (the honest state)

From audit §4/§7 (`RENDER_VERIFIED` + `HUMAN_REVIEWED`; five fixed WB-G projects p1–p5 rendered at the audited SHA):

- **12-metric discipline:** M1 progressive authenticity PASS (share = 1.0), M2 stroke order PASS (0 violations), M3 pen-tip lockstep PASS, M5 handwriting PASS (ASCII-only wall), M6 narration sync PASS, M7 fills PASS, M9 determinism/parity PASS, M10 QC honesty PASS with caveats, M11 throughput PASS (2.7–3.1× realtime), M12 workflow honesty PASS. **M4 hand scale & occlusion — FAIL (critical gate: ≈55–65% of frame height against a ≤ ~22% gate). M8 camera title crop — FAIL (critical gate: the title's first line clipped in 4/6 inspected frames).**
- **Defect queue:** D1 hand occlusion scale (HIGH, every render), D2 title top-crop (HIGH), D3 posterization crackle (MEDIUM), D4 mid-word ink occlusion (MEDIUM), D5 synthetic-voice tail-fade fail (LOW, audio-side, documented in the receipt).
- **Carry-over law:** because everything after `c3194e4b` is docs-only, this baseline remains valid at `7788394b`. Fresh re-renders are **not** an M0 activity; each mission's exit re-renders its fixtures and re-runs the gates.

## 5. Prioritized roadmap (the operative order)

The operator's mission ladder governs order; the audit's R1–R7 name the defects; the governance ladder (`docs/quality/`) enforces evidence. Single reconciliation (consistent with `../../quality/reconciliation-2026-12-14.md` and the roadmap's 2026-12-14 addendum):

| Mission | Scope | Carries | Acceptance instrument |
| --- | --- | --- | --- |
| M0 research & baseline | docs-only | this package | operator review of this PR |
| M1 drawing authenticity | traced-stroke quality (proposal P1) | R5, R6 (parallel-safe process items) | trace battery + rendered fixtures |
| M2 hand & pen choreography | hand law + poses (proposals P2, P3) | **R1 (single target)**, R3 | ≤22% footprint gate + occlusion lens + Appendix B re-check |
| M3 composition & camera | title/crop guard (proposal P4) | R2 | camera suites + title-in-frame checkpoints |
| M4 typography & illustration | text beyond ASCII (proposal P5) | R4 | equation fixture renders + legibility |
| M5 production workflow | workspace UX, scrub, bounds (proposals P6, P7) | the UX spec | BROWSER_VERIFIED + parity assertions |
| M6 audio & export | narration/export on existing jobs | — | QC receipts on export paths |
| M7 professional acceptance | blind review across the ladder | — | blind vote (≥3 judges, α ≥ 0.667) + all critical gates green |

Two critical gates (M4, M8) are **uncompensable**: no amount of green elsewhere offsets them (audit §7.7).

## 6. Measurable acceptance criteria

1. **M0 closure (this PR):** all ten deliverables present; the provenance registry complete with license verdicts; docs-only diff (no `src/`, no `ci.yml`, no schemas); INDEX registered.
2. **Per-mission exits:** each proposal's own acceptance block (implementation proposal §2) + rendered evidence at the mission's fixtures + no timing-kernel diff + goldens re-baselined only through `--write-golden`.
3. **Visual claims:** never accepted without extracted-frame human inspection recorded (Appendix B items per fixture).
4. **Statistical human gates:** blind re-scores with ≥3 judges and Krippendorff α ≥ 0.667 before any "professional quality" claim (M7).
5. **Evidence labels:** every claim in every mission PR carries a class (`SOURCE_VERIFIED` / `TEST_VERIFIED` / `RENDER_VERIFIED` / `BROWSER_VERIFIED` / `HUMAN_REVIEWED` / `NOT_VERIFIED` / `BLOCKED`); unmeasured things say so.

## 7. Risks & dependencies

| Risk | Class | Mitigation |
| --- | --- | --- |
| AGPL contamination (OpenDoodler) via a "small borrow" | license, absolute | hard exclusion zone; registry-before-merge law; the proprietary license makes any AGPL breach fatal |
| Remotion dependency hazard via the HandDraw-Skill chain | license | REJECT recorded (matrix T14); nothing from that chain |
| Bundled-asset license traps (weights/fonts/artwork inside MIT repos) | license | asset-level verification rule (provenance §1 rule 4, §6) |
| Golden-hash churn when hand/camera laws land | engineering | sanctioned `--write-golden` path only (G3 precedent); additive-absent profile laws for rollback |
| QC lens false positives (occlusion lens on dense boards) | engineering | ship `unmeasured` until calibrated on p1; measure hand-vs-ink only at the draw point |
| Scope creep beyond the single target per mission | process | audit §10 discipline carried into the mission mapping (M2 = R1 only, etc.) |
| Single-auditor dependency for HUMAN_REVIEWED labels | process | the blind-review harness already supports ≥3 judges; M7 institutionalizes it |
| "Vertical slice" temptation (PR #97 content re-landing early) | process | the workflow UX is specified, not built; M5 owns it; no second workflow engine |
| Docs-first erosion (code before acceptance criteria) | process | this package IS the criteria; mission PRs must cite the criterion they satisfy |

## 8. What M0 did NOT do (honest register)

- No production code, CI, schema, or dependency change (docs-only).
- No fresh renders; the baseline carries over by the docs-only-tail law (§2).
- No new HUMAN_REVIEWED labels: none of these documents constitutes a human frame review (the audit's frame reviews are its own recorded sessions).
- No implementation started: P1–P8 are proposals, each gated on its mission opening.
