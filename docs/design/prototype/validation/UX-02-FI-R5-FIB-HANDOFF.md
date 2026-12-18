# UX-02-FI-R5 — FI-B Production Handoff Specification (prepared, not implemented)

**Status: specification only.** Nothing in this document has been implemented; it defines the recommended scope, entry criteria and evidence law for the next engagement ("FI-B" — the follow-on functional-integrity arc), so the owner can authorize it with a clear boundary.

## 1. Recommendation: Whiteboard as the first FI-B vertical slice

The Whiteboard lane is the only lane with a complete, contract-backed production chain already proven end-to-end: the WB-01 canonical production-config contract (resolver shared by editor surface, preview and render admission), the WB-01 contract battery (113/113 locally at `96fe7f79`), the editor's schedule laws (explicit-event seniority, fill law, ink-floor warnings with honest completion reporting), and the reconstruction→placement seam. FI-B should deepen THIS slice to production grade before spreading horizontally to the other lanes.

## 2. Scope-in (proposed)

1. **WB-01 contract hardening** — property tests for `resolveWhiteboardProductionConfig` on adversarial docs (legacy, degraded, malformed profiles), locking the diagnostics vocabulary the editor already surfaces.
2. **Render admission parity** — the editor's production-config strip must resolve identically to the render admission path for every battery doc (currently proven by shared code; FI-B pins it with cross-surface assertions).
3. **Draw-schedule determinism** — byte-stable schedule receipts for fixed docs (the fill law + precedence law), so render regressions become bisectable.
4. **Editor↔engine contract battery registration** — see §4: the unregistered `test:whiteboard-wb01-production-contract` is the template case for FI-B's first law: *a battery that exists is a battery that runs*.
5. **Reconstruction seam** — approve→place handoff and safe-area fit as first-class journeys (currently covered indirectly via studio journeys).

## 3. Scope-out (proposed)

- No new lanes; no engine rewrites; no scheduler redesign; no UI beyond the Whiteboard surface; no CI architecture changes beyond the registrations §4 requires.

## 4. Entry criteria (blocking)

1. **M1 registration drift resolved** (owner authorization pending — one ci.yml step; battery already 113/113 at `96fe7f79`). FI-B cannot open with a red registration gate.
2. E2E (Playwright) observed green at least once on a `pull_request`-event run (currently queued behind M1 via `needs: check`).
3. PR #129 disposition decided by the owner (merge or explicit hold).

## 5. Evidence law (carries forward unchanged)

- Frozen-runner regression triads with identical runner bytes; receipts bound to revisions and verified by `receipt-integrity-check.py` (acceptance + regression modes) at the run site AND at a fresh checkout.
- Governed `acceptance-manifest.json` pinning; no receipt defines its own requirements.
- Adversarial verifier battery extended for any new receipt shape; transport-fidelity disclosure rule (any byte drift between executed artifact and pushed artifact is disclosed and corrected, never silently kept).
- Screenshot artifacts revision-bound with manifest hashes when UI changes.

## 6. Boundary rules (carries forward)

- Prototype/engine separation preserved; CI changes limited to battery registration (never masking); no test deletion or weakening; no force-push; PRs stay open until owner disposition; credentials never requested, persisted or logged.

## 7. Ready-state inventory at handoff

- `96fe7f79` — typography-corrected implementation (blob `d1b759f5…`, converged with PR #128).
- Evidence: tip receipt `915cfdd0…` + fresh-checkout receipt `fdad3302…`, both verifier-clean; R4 chain intact.
- Merge posture: PR #129 ↔ PR #128 conflict-free (§4 of the acceptance report); combined tree typography-clean.
- Known-open: M1 registration drift (inherited from `main@00b19bb6`), E2E pending its first real run, Docker smoke remains opt-in by design.
