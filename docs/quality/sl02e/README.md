# SL02E — Evidence-grounded visual treatment adviser (offline candidate)

This is an experimental, **test-only** policy, not a Director feature or
new composition. Production route, actual planner, creator UI and frozen
SL02D baseline are byte-for-byte unchanged. The adviser never assigns
an image, creates a layout, alters text or timing, asserts suitability,
calls a provider or creates/approves a deck.

## Decision policy

The caller must supply an existing validated row, exact ordered source
index/reference and policy, its actual layout and variant, literal
ordered fragments from the existing `explicitDirectionSteps` parser,
and matching admitted catalog metadata. The adviser refuses malformed
source, unknown/duplicate/missing or foreign-scope evidence, non-image,
unapproved/revoked/unverified metadata, restricted safety flags, unknown
face state, invalid step layout/identity or a sensitive row with candidates.
It checks the existing candidate ID set; it is **not** an asset
authorization, license or real-image verification mechanism.

1. Preserve an existing literal ordered-steps layout when the original
   parser yields 2–4 short ordered fragments, variant zero and index > 0.
2. Keep sensitive rows text-only unless already valid ordered steps.
3. No candidate, lexical negation (`no`, `not`, `never`, `without`,
   `neither`, `nor`, straight-apostrophe `n't`), or fewer than two
   distinct meaningful exact source/metadata overlaps means statement advice.
4. For standard content only, two or more distinct, non-generic literal
   overlaps in **one** admitted candidate permit optional **review-photo**
   advice (creator reviews the actual asset later). Generic contextual
   words such as “fictional”, “source” and “design” do not count; duplicates,
   substrings and terms split across images cannot inflate the threshold.
   This uses raw metadata terms, not the human-readable matchReason.
   No bar/chart layout is inferred from numeric prose.

This deliberately conservative lexical rule is a hypothesis, **not**
semantic or negation analysis, and has never been graded for premium output.

## Objective tuning-only receipt

[SL02D's accepted baseline](../sl02d/tuning-baseline-receipt.json) is pinned
by exact SHA-256 `6d8df67daae8cb3c7ab70e63224547bb18f65d026bc3f1933872b424cae1689a`,
its own canonical receipt fingerprint, original frozen manifest fingerprint,
and each recorded source file hash. The source partitions are reconstructed
only from the same normalized tuning scripts and their recorded scene word
counts. All 100 original candidate counts must match using the original
one-literal-term metadata vocabulary; the new advice is a separate projection.
The original baseline is not rewritten and the actual route is **not**
re-executed. The shared existing parser is called from an isolated fresh
SQLite context (startup only and zero application rows), with all network
fetch attempts refused. Synthetic catalog metadata is not a real rights or
image receipt.

| Observation | Actual frozen layout | Proposed advisory treatment |
|---|---:|---:|
| Statement | 99 | 77 |
| Ordered steps | 1 | 1 |
| Optional photo review | 0 | 22 |

12 tuning briefs, 100 source rows; all 100 candidate counts equal baseline,
53 candidate-bearing rows preserved; 47 no candidate, 25 weak overlap,
5 lexical negation, 1 existing steps, 22 stronger overlap. Actual layout,
source, timing and asset changes **0**; no newly selected asset. Estimated
program clock remains 833,000 ms total slots and 633,380 ms total estimated
speech, not measured audio. The committed receipt records source/row
digests, original layouts, candidate counts and each advisory decision,
including exact per-case counts. Reproduce byte-for-byte:

```sh
npm run test:sl02e-visual-treatment
```

The first script runs 12 focused adversarial batteries; the second verifies
the frozen receipt and reproduces [SL02E's candidate receipt](tuning-advisor-receipt.json).
No held-out generation or scoring (0/12), no human evaluation, model
evaluation, model calls, rendering, or provider spend. More review
recommendations do **not** prove greater variety, factual correctness,
semantic relevance, visual quality, or a better finished video.
A separately approved future integration must preserve all production
authority, obtain real asset/media quality and creator evidence, and
qualify on the untouched held-out gate before claiming improvement.
