# Documentation audit — repository-wide audit and cleanup (2026-12-13)

**Scope:** every Markdown file in the repository (255 files at start).
**Method:** six parallel full-read review tracks (root + docs root; docs/audits ×2;
docs/design + docs/uiux; docs/whiteboard + docs/quality; runbooks/architecture/
decisions/research/demos/voice-server) + central cross-reference analysis of every
code/CI/script/doc reference to `.md` paths.
**Constraint honored:** no production code, CI behavior, schemas, migrations,
tests, or benchmark assets were modified. Documentation files only.
**Branch:** `docs/repository-wide-audit` (from `main` @ `c3194e4b`).
**Companion documents created:** [`docs/INDEX.md`](../INDEX.md) (the map of
record) and [`docs/archive/ARCHIVE.md`](../archive/ARCHIVE.md) (the archive
index).

---

## 1. The finding

This repository's documentation is **unusually disciplined**: nearly every
Markdown file is a dated evidence receipt, a code-referenced contract, or an
operational runbook — the repo's own "evidence discipline" (every stage
ships receipts, every claim is anchored to a commit/CI-run). Consequently the
audit found:

- **0 deletions warranted.** No empty, abandoned, fabricated, or
  genuinely redundant file survived review. Every "duplicate suspect" family
  (four gap analyses, five "implementation" reports, three roadmaps, nine
  UI/UX docs, the s55–s59 reliability series, the phase-0 audit family)
  resolved into distinct instruments of different programmes at different
  dates — colliding names, not duplicate content. One file
  (`docs/design/UI_UX_DESIGN_SYSTEM.md`) was a true content duplicate of
  `docs/uiux/DESIGN_SYSTEM.md` §1 and was consolidated (§5).
- **The real debt was structural, not redundant:** ten one-time reports
  cluttered the repository root (obscuring the entry documents), three
  superseded plans sat alongside live contracts in `docs/`, several status
  headers were frozen at "PROPOSED" long after their phases landed, and no
  index distinguished authoritative documents from historical evidence.
  Those are what this cleanup fixed.

## 2. Classification summary (all 255 files)

| Classification | Count | Meaning |
|---|---|---|
| KEEP — AUTHORITATIVE | 78 | current instruction/law/contract/reference (incl. all CI- and code-referenced paths) |
| KEEP — HISTORICAL | 173 | dated evidence receipts — kept in place |
| CONSOLIDATE | 1 | merged into an authoritative doc, then removed |
| ARCHIVE | 3 | moved to `docs/archive/` with rationale |
| DELETE | 0 | none found (see §1) |
| RELOCATED (of the historical) | 10 | root one-time reports → `docs/audits/` |

**Path-stability rule applied:** 90 markdown paths are cited from production
code, scripts, e2e, or CI (full list verified by cross-reference analysis).
None of those files was moved or renamed. The ten relocated root reports and
the three archived files have zero code/CI references (verified) — only
Markdown pointers, all updated (§6).

## 3. Root cleanup — ten one-time reports relocated to `docs/audits/`

All are KEEP-HISTORICAL receipts; all had zero code/CI references; each
carries a relocation provenance note and full git rename history.

| File (was at root) | What it is | References updated in |
|---|---|---|
| `FOUNDATION_AUDIT.md` | the Stage-1 audit of record (71 routes, 30 defects) | ROADMAP, MASTER_PLAN, RISK_REGISTER, SECURITY, TASKS, legacy-identity-rename-audit (left as dated history) |
| `IMPLEMENTATION_STATUS.md` | M1–M7 security/production-hardening milestone evidence | docs/hardening/final-report.md, legacy-identity-rename-audit |
| `IMPLEMENTATION_REPORT.md` | creation-to-render journey G1–G8 fix report (2026-12-06) | — (none existed) |
| `REMAINING_RELEASE_BLOCKERS.md` | release-blocker snapshot (2026-12-06) | internal cross-refs (moved together) |
| `DASHBOARD_AUDIT.md` | dashboard Phase 0–3 audit + record (2026-12-11) | — (none existed) |
| `WHITEBOARD_ENGINE_AUDIT.md` | the whiteboard E0 gate record (2026-11-09) | WHITEBOARD_ENGINE_DESIGN (×2), TASKS, docs/whiteboard/excellence-baseline |
| `AUDIO_VALIDATION_REPORT.md` | TTS/loudness/rights validation receipt (2026-12-06) | internal cross-refs (moved together) |
| `RENDER_VALIDATION_REPORT.md` | five-lane render evidence w/ SHA-256 (2026-12-06) | internal cross-refs (moved together) |
| `SECURITY_FIX_REPORT.md` | webhook body-size gate fix receipt (2026-12-06) | internal cross-refs (moved together) |
| `STUDIO_UX_FIX_REPORT.md` | /studio failure-states fix receipt (2026-12-06) | — (none existed) |

The root now holds only entry points, laws, and ledgers: `README.md`,
`SETUP.md`, `ARCHITECTURE.md`, `DEPLOYMENT.md`, `SECURITY.md`,
`WHITEBOARD_ENGINE_DESIGN.md`, `TASKS.md`, `worklog.md`, `ROADMAP.md`
(historical banner added), `MASTER_PLAN.md`, `RISK_REGISTER.md` — all eleven
are consumed by the handbook build and/or cited from code (verified).

## 4. Archive list (3 files → `docs/archive/`)

Rationale and supersession for each live in [`docs/archive/ARCHIVE.md`](../archive/ARCHIVE.md).

| Archived file (from) | Why |
|---|---|
| `docs/audits/s128-integration-playbook.md` | one-time merge playbook for PRs #23/#24 — fully executed (both PRs merged; battery 765 → 1150+ since); no remaining consumer |
| `docs/design/k1-character-engine.md` | pre-implementation K1 slice plan; only slice 1 landed as written — the shipped engine (S125) differs in files, columns, and compose; reading it as the implementation misdirects |
| `docs/design/CINEMATIC_FULL_STUDIO_UPGRADE_PLAN.md` | six-release programme of which only R1/R2 shipped; R3–R6 scope was delivered via B4 + the two UI/UX directives; its "PROPOSED" status no longer describes reality |

References updated in: `worklog.md` (the S128 receipt line — path only, text
preserved), `docs/design/s123-motion-graphics.md`,
`docs/architecture/multi-engine-production-audit.md`, and the four R1/R2
spec+record files.

## 5. Consolidation mapping (1 file)

- **`docs/design/UI_UX_DESIGN_SYSTEM.md` → `docs/uiux/DESIGN_SYSTEM.md` §9.**
  The source was the 2026-12-02 "as-inspected" token snapshot — its token
  tables duplicated `docs/uiux/DESIGN_SYSTEM.md` §1 verbatim. Its unique
  content (the recorded radius/surface inconsistencies, the sibling-rhythm
  spacing law, the `h-16` geometry law, the executable 12px floor with its
  `test:typography-scale` pin, the scroll-pairing law, and the four "laws for
  every new screen") is preserved verbatim as the new §9 with full
  provenance. References updated in `docs/architecture/multi-engine-production-roadmap.md`
  and `docs/design/UI_UX_MASTER_AUDIT.md`.

## 6. Integrity and reference report

**Verified before any move:** (a) no code/CI/script references existed to any
moved file — the 90 code-referenced doc paths were all excluded from the move
set; (b) the handbook build consumes only root docs that stayed; (c) all
Markdown mentions of moved files were updated to the new paths (13 inbound
pointer updates across 14 files — see §3–§5); (d) historical records that
*describe* the old layout (e.g. `legacy-identity-rename-audit.md`'s "root
historical docs" table) were left as dated history, with the current layout
declared in `docs/INDEX.md`.

**Known pre-existing broken reference (documented, not silently fixed):**
`docs/whiteboard/m0-stroke-architecture-audit-2026-12-11.md` is cited by
`src/lib/ibismuh/whiteboard/compiled-stroke-ir.ts`,
`scripts/test-compiled-stroke-ir.mts`, and
`docs/whiteboard/stroke-choreography-design.md` §1 — but the file was never
committed to `main`. The corresponding M0 audit content exists on the
**unmerged branch** `docs/whiteboard-m0-audit-2026-12-14` (as
`m0-production-quality-audit-2026-12-14.md`, a 410-line evidence-based
reassessment at `c3194e4b`). Landing that branch closes the gap; the code
comment cites the audit under its working title. Recorded in
`docs/INDEX.md` § known gaps. (Not fixed here: production-code comment edits
and branch merges are outside this audit's restrictions.)

**Markdown link check:** all relocated files use plain-text mentions rather
than `](…)` links (verified by extraction); no link rewrites were required
beyond the pointer updates above.

## 7. Misleading-claims register (found during review)

Fixed in this cleanup (documentation-only edits, each dated):

1. README "Node.js 20+" prerequisite → corrected to the `engines` floor (24+);
   SETUP's row aligned to the same floor.
2. README "eight jobs" (vs its own "9-job pipeline" line) → nine, with the
   governance gate named.
3. README's two stale descriptions of where the receipt trail ends →
   accurate (worklog Task 36 / 2026-12-08; newest receipts in
   `docs/audits/` + `docs/quality/`).
4. ROADMAP.md read as a current status page → historical banner pointing at
   the current programme docs.
5. `docs/architecture/multi-engine-production-architecture.md` /
   `-roadmap.md` headers ("nothing… implemented" / "no implementation has
   started") contradicting their own landed-phase ledgers → status lines
   corrected with as-of notes.
6. ADR 0005/0006 "PROPOSED (Phase 0)" though implemented and in force →
   as-built notes added.
7. `CINEMATIC_FULL_STUDIO_UPGRADE_PLAN.md` "PROPOSED" header → archived with
   the accurate supersession record.

Found and deliberately left (historical receipts stay verbatim; current
status is the newer documents' job):

- Point-in-time battery counts (960 → 1150+ across the S-series), route
  censuses (`api-validation-audit.md` is regenerable via `npm run audit:api`
  at its pinned path), and "MISSING"-engine verdicts in
  `multi-engine-production-audit.md` (all since landed — inherent to a dated
  snapshot; the roadmap's ledger corrects it).
- `external-six-repo-reception.md`'s title says six repos; its table lists
  seven (the record's own §2.4 says "seven"). Kept verbatim; noted here.
- `s63-motion-vigor-record.md`'s "stage stays OPEN until the measurement
  lands" was closed only implicitly by S74 (whose own record ends OPEN,
  0/8 pairs, gateway-gated) — **no close-out receipt exists for S74 anywhere
  in docs/audits**; flagged in §9.
- `s144-blind-rescore-session.md`'s kit is assembled on a stale head
  (`a159f4b`); a real session must re-assemble on current HEAD.
- `docs/quality/*` anchors (`5659982`/`de44cc3e`) predate PRs #96/#98 — the
  directory's own regeneration law governs refresh (operator action).

## 8. Final documentation structure

```
(root)          entry + laws + ledgers only (11 .md)
docs/
  INDEX.md      NEW — the map of record (authoritative vs historical)
  architecture/  multi-engine programme (architecture, roadmap, 6 ADRs)
  audits/        the receipt trail (S-series, W-series, phases + the 10 relocated root reports)
  archive/       NEW — superseded-but-preserved (3 files + ARCHIVE.md index)
  baselines/     baseline receipts (evidence)
  decisions/     project ADRs 0001–0003
  demos/         demo evidence packages
  design/        specs of record
  handoff/       deploy-fly.yml
  hardening/     hardening close-out
  plans/         journey-map receipt
  quality/       CURRENT programme (M0–M5 ladder, benchmarks, capability map)
  reference/     stock-library reference
  research/      research records
  roadmap/       S162–S185 programme ledger (closed)
  runbooks/      operational procedures
  uiux/          DESIGN_SYSTEM.md (of record, now incl. §9) + receipts
  whiteboard/    whiteboard-lane records (design contracts + phase receipts)
voice-server/    operational READMEs ×3
```

## 9. Unresolved findings preserved (must not be lost in any future cleanup)

These are the open technical findings the reviewed documents carry; none was
removed, and none was fabricated as closed:

1. **No HUMAN REVIEWED status exists anywhere in the repo.** All human
   gates are open by design: the S123/S125 blind re-scores, S162 round-2
   (round 1 = TIE = FAIL-AND-ROUTE-BACK), the whiteboard P5 checklist, the
   release composite (`blind-release-composite.md` does not exist; the
   release gate reads NOT VERIFIED).
2. **S74 has no close-out receipt** — its paired re-measure ended OPEN
   (0/8 pairs, gateway-gated), yet later docs cite "S74-informed" thresholds.
3. **Real-provider TTS end-to-end remains blocked** (429 shared pool) —
   release gap 1; the ASR-anchor ladder's Phase E depends on it.
4. `live-provider-validation.md` **F-1 (TTS/image quota circuit breaker) and
   F-2 (per-attempt progress honesty) are not implemented** (verified absent
   in `budget.ts`).
5. **S162 round-2 re-basing found both arms' bytes drifted** on a supposedly
   frozen legacy path — root-caused only to "environment/toolchain below
   doc/schema level", explicitly unresolved.
6. The reconstruction model's output quality is NOT VERIFIED
   (`modelInferenceRun: false` everywhere; no BF16 worker).
7. P2B choreography is production-default-OFF with visual superiority
   unproven (human-authored sequence still beats the greedy planner
   751.6 vs 826.7).
8. Open operator blockers (only register:
   `docs/audits/current-state-reconciliation.md` §6): R-6 deploy arming,
   R-14 org credits, R-15 ≥3 human reviewers, R-16 no GitHub Release object,
   T41 paid staging.
9. `docs/quality/` anchors predate PRs #96/#98 (regeneration law applies);
   the audit-trail fork at 2026-12-08 (worklog → docs/quality) is recorded
   in `docs/INDEX.md`.

## 10. Action summary

| Action | Count | Detail |
|---|---|---|
| Deleted | 1 | `docs/design/UI_UX_DESIGN_SYSTEM.md` (after consolidation into `docs/uiux/DESIGN_SYSTEM.md` §9) |
| Archived (moved to `docs/archive/`) | 3 | see §4 |
| Relocated (root → `docs/audits/`) | 10 | see §3 |
| Created | 3 | `docs/INDEX.md`, `docs/archive/ARCHIVE.md`, this report |
| Updated (content) | 10 | README (8 fixes), ROADMAP (banner), SETUP (Node row + §7 pointer), multi-engine architecture + roadmap (status corrections), ADR 0005/0006 (as-built notes), `docs/uiux/DESIGN_SYSTEM.md` (§9) |
| Reference pointers updated | 13 | across 14 files (§3–§5) |
| Retained unchanged | ~235 | incl. all 90 code/CI-referenced paths |

Net: 255 → 255 Markdown files minus 1 (consolidated) plus 3 (new) = **257**;
root reduced 21 → 11. The cleanup optimized for role clarity, not file count —
the classification of every file was made discoverable through
`docs/INDEX.md`.
