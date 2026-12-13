# Archive index

**Established:** 2026-12-13, by the repository-wide documentation audit
([`docs/audits/documentation-audit-2026-12-13.md`](../audits/documentation-audit-2026-12-13.md)).

These documents are **superseded** — the plans they describe were either
executed through a different route or replaced by a later contract. They are
preserved because they carry engineering value: the reasoning, the rejected
alternatives, and the intermediate commitments that shaped what actually
landed. Read them as history; never as instructions.

| Archived file | Original path | Why archived | Superseded by |
|---|---|---|---|
| [`audits/s128-integration-playbook.md`](audits/s128-integration-playbook.md) | `docs/audits/s128-integration-playbook.md` | A one-time merge playbook for PRs #23/#24 (merge order, expected CI numbers at a 765-test battery). Fully executed — both PRs merged, the battery has since grown past 1150. Its instructions have no remaining consumer. | The merge happened (see `worklog.md` @ S128); the durable findings live in `docs/audits/pr24-security-integration-review.md` and `docs/audits/s128-ext-ci-dispatch-record.md` (both still live). |
| [`design/k1-character-engine.md`](design/k1-character-engine.md) | `docs/design/k1-character-engine.md` | The pre-implementation slice-by-slice execution plan for the K1 character engine. Only slice 1 landed as written; the shipped engine differs materially (files under `src/lib/ibismuh/characters/`, not the planned `src/lib/tubeforge/characters/`; TEXT columns, not Json; a split `rig-compose`). Reading it as the implementation misdirects. | `docs/design/s125-character-rig.md` (the shipped contract) + `docs/audits/s125-character-rig.md` (the landing receipt). |
| [`design/CINEMATIC_FULL_STUDIO_UPGRADE_PLAN.md`](design/CINEMATIC_FULL_STUDIO_UPGRADE_PLAN.md) | `docs/design/CINEMATIC_FULL_STUDIO_UPGRADE_PLAN.md` | The six-release cinematic upgrade programme. Only R1/R2 shipped under it; its R3–R6 scope was delivered instead through the B4 creative-workspace spec and the two 2026-11/12 UI/UX directives. Its "PROPOSED" status header no longer describes reality. | `docs/design/B4_CREATIVE_WORKSPACE_SPEC.md`, `docs/design/UI_UX_REDESIGN_PLAN.md` (Stages B–H), and the R1/R2 specs + release records (all still live). |

## Rules for this directory

1. Nothing here is deleted; every entry stays readable and git-rename-tracked.
2. Nothing here is referenced as a current instruction — live documents that
   pointed at these files were updated to point here (and say "archived")
   during the 2026-12-13 audit.
3. Adding a file here requires a row in the table above: original path, why
   archived, what supersedes it.
