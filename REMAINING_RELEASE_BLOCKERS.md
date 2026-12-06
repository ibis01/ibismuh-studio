# REMAINING RELEASE BLOCKERS

Status after the 2026-12-06 controlled implementation pass (baseline `2133409c…` → engineering HEAD `8cb0859…` plus the report commits).

Legend: **BLOCKER** (must close before a production-readiness claim) · **GATE** (required for the specific claim it is attached to) · **PENDING-OWNER** (human/operator action this pass cannot perform).

---

## 1. BLOCKER — Real-provider voice, end-to-end (Phase D)
One authorized real TTS job through final video rendering, with provider/model receipt, artifact hashes, AV-sync/caption checks and loudness readings. This pass exercised the real path and recorded the failure stage honestly (no provider credentials provisioned in the execution environment — see AUDIO_VALIDATION_REPORT.md). The pipeline itself is verified end-to-end with receipted SYNTHETIC narration slots; the real-voice run is the close-out.
**Owner action:** provision one authorized TTS provider credential (any adapter the registry already supports), then re-run `scripts/wb-m7-final-proof.mts` WITHOUT `--synthetic-vo` (it is idempotent per scene and cost-aware).

## 2. BLOCKER — Human blind review (the repo's own release gate)
The whiteboard blind-vote runbook (`docs/runbooks/whiteboard-blind-vote.md`) defines the release gate: independent judges, the documented rubric, a completed aggregate receipt. No votes exist. **PENDING-OWNER** (reviewers are humans; the kits and procedure already exist in-repo).

## 3. GATE — Competitor comparison before any superiority claim
No VideoScribe/Doodly comparison has been recorded. Until a controlled comparison exists (same briefs/narration, randomized blinded clips, one rubric, editor-efficiency separated from craft quality), the repo makes NO parity or superiority claim — and neither do these reports.

## 4. GATE — Hosted CI on the exact release SHA
Every local gate passed (see IMPLEMENTATION_REPORT.md §8), but the audit's standard is the hosted CI run at the exact release SHA. **Owner action:** push the engineering branch/commits and record the Actions run URL + result against the release SHA. (Local environment holds a valid PAT; the push + observation step was not part of this execution pass.)

## 5. BLOCKER — Staging deployment + operational drills
All of these remain unproven (the audit's P6): artifact storage/delivery, worker recovery/cancellation, queue idempotency under real failure, database migration/rollback, backup restore, alerting. In-memory rate limiter must be replaced/coordinate before horizontal scaling (documented caveat in the repo).
**Owner action:** provision staging (Fly/Neon/R2 or equivalent) and run the drills on the exact deployed build.

## 6. GATE — Ingress body-limit verification (the Phase A second layer)
The handler-level cap is tested (SECURITY_FIX_REPORT.md); the deployed host's own request-size ceiling must be confirmed in staging (send an over-limit body through the real ingress; expect the ingress to refuse at or below its documented limit, and the handler wall to hold underneath it).

## 7. GATE — Phase E quality work
Deliberately deferred this pass. The harness receipts (progressive-draw ink-coverage series, black-frame runs, silent-tail runs, preview/final parity pair, per-lane render metrics) are the evidence input; the improvements must be chosen from measured weaknesses with before/after renders and blind re-scores (the audit's P7 discipline).

## 8. GATE — Full hosted-browser battery at the release SHA
This pass ran the new e2e suite (5/5) and the full unit/check chain locally; the complete Playwright battery across all spec files should be run at the exact release SHA and recorded with the CI run.

## 9. PENDING-OWNER — the clean-clone law
The clean-clone verifier (`npm run verify:clone`) is part of CI; after the release push, re-verify a fresh clone boots (the sandbox contract the repo pins).

## 10. Housekeeping carried from the audit (unchanged)
- `uploads/vid/final.mp4`-style orphan cleanup policy (raised in earlier audits) — unchanged, not a release blocker by itself.
- Deployment topology (Fly/Neon/R2 readiness record) — unprovisioned; operator-gated.

---

## What is NOT a blocker (verified this pass)
- The webhook body-size wall (handler layer) — implemented and tested.
- The `/studio` failure states + keyboard loop — implemented and Playwright-tested.
- The repo's full local check chain at every engineering commit — exit 0 each time.
- The render-evidence harness + receipts — produced and retained.

## Honest release-status summary
**PARTIAL / NOT VERIFIED as production-ready** — unchanged from the audit's verdict, with the two named source-level defects now CLOSED and the evidence harness in place. The path to a defensible "ready" claim runs through blockers 1→2 (audio + human review), gate 4 (hosted CI at the SHA) and blocker 5 (staging drills).
