# Anchor Reconciliation — 2026-12-14 (post-M0-audit regeneration, docs-only)

- **Purpose:** the regeneration law of `reconciliation-2026-12-13.md` fires
  when "a milestone in `engineering-roadmap.md` closes" or a merge touches a
  lane's renderer or art. Both triggers fired on 2026-12-13: PR #96 closed
  the M1 evidence-closure milestone (exit gate MET) and PR #98 merged the G3
  photoreal-hand lane change (S165 whiteboard golden re-baselined
  `5700ee8b → 939f399d` through the sanctioned path). This ledger re-binds
  every `docs/quality/` claim to the current remote HEAD.
- **Current remote HEAD** (verified 2026-12-14 through the GitHub commits
  and PR APIs): `7788394b6e28795274024a92396b259c8e0173c2` — main, merge of
  PR #100 (docs-only: `docs/whiteboard/m0-production-quality-audit-2026-12-14.md`,
  +410/−1).
- **Merge chain since the prior anchor `de44cc3e`** (verified from the PR
  API, 2026-12-14):
  `de44cc3e` → PR #94 (K0 Ken Burns audit, docs-only, merged
  2026-12-13T11:39:45Z) → PR #96 (M1 evidence closure, merged
  2026-12-13T12:16:09Z; merge commit `20b8b06f`; exit gate MET per its title
  record) → PR #98 (G3 photoreal hand, merged 2026-12-13T13:26:39Z,
  `c3194e4b`) → PR #99 (repository-wide documentation audit, merged
  2026-12-13T19:36:32Z, `f7a16050`; created `docs/INDEX.md`) → PR #100 (M0
  production-quality audit, merged 2026-12-13T19:37:24Z, `7788394b`).
  PR #95 (M0 governance reconciliation) and PR #97 (whiteboard workflow
  vertical slice) closed **unmerged** — their content is not on main except
  where a merged PR carried it.
- **Historical baselines that still govern:** `5659982` remains the
  historical baseline for the P2B battery numbers; `c3194e4b` is the audited
  head of the M0 production-quality audit. **No production renderer code has
  merged after `c3194e4b`** — every later commit (`3f646f55`, `5040b437`,
  `b43d0a6e`, `f7a16050`, `7788394b`) is docs-only (verified from the commit
  log), so the audit's rendered evidence carries over to `7788394b`
  unchanged.

## Claims re-checked at `7788394b` (2026-12-14)

| Claim | Re-check method | Result |
| --- | --- | --- |
| The M0 production-quality audit lives on main | file read at HEAD | **holds** (`docs/whiteboard/m0-production-quality-audit-2026-12-14.md`, 44,953 bytes; §7.7 gates and §10 R1–R7 present) |
| `docs/INDEX.md` claimed the audit sat on the unmerged branch `docs/whiteboard-m0-audit-2026-12-14` | INDEX read at HEAD + PR API | **stale as written** — PR #100 merged that branch 52 s after the INDEX landed; corrected in this branch |
| `docs/whiteboard/m0-stroke-architecture-audit-2026-12-11.md` (the working title cited by code comments) is absent | path probe at HEAD | **holds** — still absent under that name; INDEX now records it as a historical alias, not a missing document |
| Roadmap M1 row "IN FLIGHT / exit gate pending" | roadmap read + PR API | **stale as written** — PR #96 merged with the title-recorded verdict "CI GREEN … exit gate MET"; status corrected in this branch (history preserved verbatim) |
| Two competing "next milestone" descriptions (governance ladder vs audit R-ladder) | both documents read | **confirmed** — and a third exists: the operator's mission ladder of 2026-12-14. Resolved in this branch by naming the mission ladder the operative order (R1 → mission M2, R2 → mission M3) and the governance M2 human gate the acceptance instrument |
| External reference licences: whiteboard-video-engine / whiteboard-animator / draw-on / HandDraw-Skill MIT; OpenDoodler AGPL-3.0 | LICENSE files read live on 2026-12-14 | **holds** — matches audit §5; OpenDoodler stays UX-study-only; bundled-asset licensing handled in `docs/whiteboard/research/third-party-provenance.md` (the M0 research package) |
| Drift-repair D-3/D-5 statuses ("scheduled M1") | roadmap §4 read + PR #96 merged record (item 4/5, `d5fa5655`) | **stale as written** — the edits landed with PR #96; statuses corrected in this branch; the merged commit is the receipt (files not re-diffed in this docs-only pass — honest `NOT_REEXECUTED`) |
| Battery/CI numbers of PR #96 (drift assertion 125 registered / 77 in CI / 0 unexplained) | PR #96 merge record | **carried by the merged record**; not re-executed in this docs-only pass (honest `NOT_REEXECUTED`) |

## What this branch changes (docs-only)

1. `docs/INDEX.md` — the stale unmerged-branch bullet is corrected (the
   audit is on main via PR #100); the subject table gains the whiteboard
   verdict/next-fix row.
2. `docs/quality/engineering-roadmap.md` — M1 marked CLOSED with the merged
   record; the three-ladder reconciliation is added to §2; §3's P2B row and
   §4's D-3/D-4/D-5 statuses updated. Historical text preserved verbatim
   except those status corrections.
3. This ledger.

## The next milestone (restated to end drift)

The operator's directive of 2026-12-14 ("Whiteboard Engine Research,
Independent Implementation & Production Excellence") sets the operative
order: **mission M0 — research and baseline, docs-only, no production-code
changes**. The audit's R1 (hand visual-mass law + occlusion QC lens) lands
in mission M2 (hand and pen choreography); R2 (title-crop guard) in mission
M3 (composition and camera); the governance ladder's human gate stays the
acceptance instrument for every re-render. No redesign, no rewrite, no
renderer replacement.

## Regeneration law

Same trigger set as `reconciliation-2026-12-13.md`: regenerate whenever main
advances by a merge that touches a lane's renderer, battery, or CI workflow
— or when a milestone in `engineering-roadmap.md` closes.
