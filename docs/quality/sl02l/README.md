# Source-literal short headline review (pure advisory checkpoint)

Exact source reference: 58d32dd74bb8fe704c6e37793053d4e80b7d3308. This is an
isolated local checkpoint, not a published or integrated change.

The existing signed rule draft and historic Groq fixture remain unchanged.
This pure helper emits up to three optional literal topic cues (2–5 lexical
words, ≤40 UTF-16 characters), exact half-open lexical/character offsets
and adjacent context from the same immutable narration. It refuses sensitive,
qualified/numeric/conditional/comparative, unsupported, and ambiguous clipped
boundary cases conservatively. It is a lexical heuristic, not a syntactic,
semantic, factual or quality evaluator. Some unsafe meanings cannot be
recognized lexically; therefore advice must remain creator-reviewed, never
auto-applied or treated as independent factual evidence.

Synthetic tests check determinism, no mutation, exact source substrings,
contiguous token offsets, context, length, negation/qualifiers/numbers/URLs,
and concrete old clipped headline. The measurement uses only the preregistered
12 public tuning briefs, no held-outs or actual model/asset/media/DB work.
The 100-row input projection is obtained from exact source slices of
groupDirectionScript, headline, atomizeNarration, estimateNarrationMs, and their
pure direct helpers on accepted main, using a local throw-only refusal stub.
It is not an authenticated production-route replay. The public tuning source
and existing signed route/fixture remain unchanged. Projection SHA256
50fa92c3015dd5fc802273595dc245621987a25e3fad861076239137da40e9b0.
Existing metric reproduced: 100/100 baseline headlines exceed five words,
91/100 exceed 40 characters. This deliberately abstaining implementation
offers 40 exact short cues on 19/100 rows; 79 qualified-source refusals and
2 no-safe-excerpt refusals. Coverage is not a quality score and is not a target
to game. No human review, rendered readability, or model/held-out benchmark.

Future authenticated editor integration (not implemented): verify current
signed draft + actor/tenant/catalog before advice; separately keyed unsaved
override (draftFingerprint, sceneRef). Show source+flanks and Keep/Use. On
explicit Use/apply, revalidate exact current draft/candidate and preserve
narration, timing, assets, every non-target row and immutable HMAC; apply only
the unsaved editable headline, not a signed draft. Clear overrides on
source/catalog/model/alternate/lock change. Refuse busy/stale or invalid
choice. No automatic persistence/job/provider/media. Existing silent renderer
preview after creator applies; verify actual mobile/desktop and old golden
route. Do not change default V1/V2/model/Groq fixture/receipt. Do not add this
branch to CI until exact integration and independent safety review.

## Server-only signed review protocol (stacked checkpoint 2)

Reference merged main 2ce196914fda75fd6370ed59286c273801ffc5e1; pure helper retains exact output on all prior synthetic and tuning tests;
explicit non-empty token endpoint guards replace lint-forbidden non-null
assertions. Public tuning projection bytes from checkpoint 1 unchanged. Existing
`/api/videos/authored-slides/direction/editorial-review` receives two explicitly
new actions; the old inspect/compare contract stays byte-for-byte unchanged
except dispatching these new actions. Both use the established auth/role,
actor+tenant draft HMAC, current admitted catalog, shared 20/org/min rate
bucket, 256KiB body and private/no-store response. No provider, job, render,
image fetch, draft signing/rewriting, persisted selection or business mutation
(the existing protective rate counter remains). The route reads the same
request body only once.

* `headline-inspect`: draft, expectedFingerprint, sceneRef. Returns the
  exact verified scene and source-literal advice. Sensitive/qualified/etc
  abstentions have no cues.
* `headline-confirm`: draft, expectedFingerprint, choices array 1–10 of exact
  `{sceneRef,start,end,text}`. Distinct scene refs only. Recompute every cue
  from the fresh verified draft and reject the whole batch if any candidate
  no longer matches. No partial or mutable acceptance and no signature issued.
  Returns only canonical exact choices, tagged by original draft fingerprint.

Pure contract tests execute request/response and stale/duplicate/unknown,
forged span/text, sensitive, whole-batch refusal and unchanged source. Exact
API fixture source prepared in `scripts/test-sl02l-headline-review-route.mts`;
it requires a matching generated SQLite client and fresh temporary fixture.
It checks real actor+tenant/role, catalog revoke, malformed and rate/body
refusals, deterministic spans and zero videos/jobs/usage/reservations, then
deletes only its own fictional DB. **Not yet executed here**; cloud scratch
recycled and no exact generated client/dependencies available. No registration
in CI yet, no claim of actual authenticated route certification. Later
registered hosted check must pass. Defer shared workspace editor/Keep/Use
wiring until all-lane autosave integration is accepted, avoiding clashes.
The confirmed advice is not a saved grant, not semantic validation, and must
never be used to bypass normal editable draft/asset/revision/render approval.

## Integrated candidate (post-#208)

Reference parent 5d6e3fd63835a7ccabf7c9cf12579f7185ca9b35. SL02L now adds the explicit creator UI: Review headline excerpt, Keep original or Use this headline, then Apply to editable slides. Selections are local ephemeral state and never change the signed draft or autosave its provisional choice. Apply uses exact fresh server confirmation, verifies all choices as one batch, and only then changes the unsaved editable rows. The parent synchronously increments a monotonic edit epoch on every form mutation (including async image changes) or Create attempt; a delayed confirmation refuses if newer creator text, row count, or other form fields changed. Scope/actor/context epochs and render-time state checks refuse stale responses; unsuccessful Apply retains creator edits and cues. This is not a provider request, quality score, render or approval. The existing model storyboard and ordinary form workflow retain their prior behavior.

New mandatory CI batteries run the pure tuning/contract/response tests and actual isolated authenticated SQLite route. The ordinary Playwright suite includes e2e/sl02l-headline-review.spec.ts with actual held server confirmation, manual edit/Add slide, deliberate fresh reapply, Settings navigation, explicit fictional Create/revision edit, private actor switch. Scoped lint and pure tests pass locally; matching exact runtime/browser DB is not available here, so actual hosted CI is required. No live inference, media generation, deployment or held-out evaluation.
