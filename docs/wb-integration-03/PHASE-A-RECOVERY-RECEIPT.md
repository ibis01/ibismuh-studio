# WB-RECOVERY-01 — Phase A receipt: the integration commit is unrecoverable (documented, not fabricated)

Target: `61be1b9e967694e8756db106557e6dd694eaf08c` — the WB-03A integration
merge (parents `5142d54f` + `2d2db237`, expected tree `0b982d1d1697c0f78a969313deed4beb9a2687b6`)
on `integration/wb03a-bench-2026-12-16`.

Findings (exhaustive):

1. NOT on GitHub: `GET /repos/ibis01/ibismuh-studio/commits/61be1b9e…` → 404;
   the tree object is likewise absent (git SHA-fetch: "not our ref").
2. NOT in any surviving local artifact: all five delivery bundles
   (wb01, wb03a, wb03b, wb03br, wb03bs) were imported into one object
   database and searched — the commit and its tree are absent from every one.
3. No receipt, script or tool-result on disk references either hash.
4. A tree-oracle hunt was run: the merge conflicts in exactly two files
   (`package.json` check line; `scripts/check-ci-registration.mts` region);
   130 battery-consistent resolutions (chain insertion anchors x exclusion-row
   permutations x strategy forms) were built at the tree level and hashed —
   none produced `0b982d1d`. The original resolution bytes are not derivable.
5. Exact-SHA delivery is additionally blocked: the sandbox has no git push
   transport (no gh CLI, no credential helper, no token env, no SSH key);
   the connector's API commits cannot preserve arbitrary commit SHAs.

Per the recovery policy (unrecoverable objects are documented, never
reconstructed silently), the branch `integration/wb03a-bench-2026-12-16`
remains at `5142d54f` — no substitute commit was fabricated.

REQUIRED CAPABILITY for full Phase A closure: a git credential (fine-grained
PAT with contents:read/write, or a GitHub App installation token) reachable by
local `git push`, PLUS the original commit object from any machine that
survived the original session (owner-side check recommended). If the object
surfaces, the recovery is a single push; the branch name is already reserved
on the remote.

The consolidation mission (WB-INTEGRATION-03) is NOT blocked: the lost
commit's content (bench corrections ⊕ WB-03A) is a strict subset of the
complete-engine merge delivered here, whose ancestry contains both `5142d54f`
and `2d2db237`.
