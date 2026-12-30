# KB-DIR02 — Scene Story native visual evidence review

Scope: the existing /studio Scene Story workspace and authenticated Story asset review.
The KB-DIR01 pure evaluator remains unchanged. No new retrieval/ranking, model,
catalog ingestion, byte verification, rendering, job, approval, schema or spend path.

- The existing library review returns a private no-store opaque snapshot digest.
- A creator explicitly requests scene evidence. The server re-derives the current
  tenant-scoped plan, catalog, decisions, receipt and render state, checks the
  exact revision/fingerprint, and rechecks the snapshot before responding. Invalid
  requests, stale revisions, changed/deleted/revoked candidates and foreign projects
  refuse. No private fingerprint ingredients are added to the advice response.
- A positive clock requires the exact text-bound measured receipt, bound audio
  metadata and sentence-to-beat alignment. Explicit overlaps use native boundary
  allocation and timeline verification; legacy cuts require the same rounded,
  continuous native clock. Unknown timing or a stock-overlap conflict is manual review.
- The existing candidate list and creator actions remain authoritative; selected,
  approved, declined, bound visual or Smart Motion and active render are preserved.
  The advice does not verify actual pixels, motion, media bytes, semantics or license.
  No clip is fetched to compute advice. Existing preview cards are unchanged.
- UI resets on selected scene/revision/decision/draft change. Explicit advice is
  displayed for at most 60 seconds; refresh and repeat after catalog change.

## Reproducible acceptance

Run existing `npm run test:kb02-visual-director` and Chromium
`e2e/kb-dir02-visual-advice.spec.ts` via the normal Playwright harness. The latter
uses a fictional organization, synthetic measured clock/catalog metadata only
(no actual WAV or MP4), real authenticated compiler and editor, an intercepted
synthetic preview URL, and desktop 1440/mobile 390 layouts. Verifies exact
4s source-window and 5s catalog duration, literal independent kettle/boiling
evidence, unrelated inventory narration review-only despite retrieval score,
foreign/stale/unknown guards, revocation and refreshed no-match, no mutation,
and existing explicit approval preservation. No production media quality claim.
