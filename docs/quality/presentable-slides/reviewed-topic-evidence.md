# Reviewed topic evidence bridge (Slides-first, reusable by Whiteboard)

The existing Topic Radar matches search titles/snippets to generated ideas, then stores URL/name/host only. Those URLs do not supply factual evidence. A script LLM prompt is not a fact-checker.

## Research
[NIST AI 600-1](https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.600-1.pdf) describes confabulation even with apparently authoritative citations. [OWASP RAG security](https://cheatsheetseries.owasp.org/cheatsheets/RAG_Security_Cheat_Sheet.html) treats retrieved content as untrusted. [MediaWiki Action search](https://www.mediawiki.org/wiki/API:Search), [revision properties](https://www.mediawiki.org/wiki/API:Revisions), [TextExtracts](https://www.mediawiki.org/wiki/Extension:TextExtracts/en) and [Wikimedia app guidance](https://foundation.wikimedia.org/wiki/Legal:Wikimedia_Developer_App_Guidelines) document the source API and attribution requirements.

The excerpt is recorded with the **observed** revision and actual response/excerpt hashes; that is not proof that the generated lead is permanently identical to its revision. The linked revision must be checked. Wikipedia is not a primary authority. Retrieved text is attributed to Wikipedia contributors under CC BY-SA 4.0; narration must be original factual paraphrase, not copied text. The copier guard is conservative, not a legal originality determination.

## Normal creator flow
For a new standard narrated Slides project, enter the topic and open Creative Director. Confirm this is public before the fixed two-result encyclopedic search. Inspect the excerpts and revision links. Select completed excerpts and review original factual claim sentences against them, corroborating important claims with authoritative sources. Compile 80–220 words of claims into the source script, then draft the normal storyboard. No unverified model prose is admitted automatically.

Signed receipt binds actual excerpt/hash, observed revision, creator/workspace, excerpt offsets, reviewed sentences and claim word offsets. The normal storyboard response maps claim IDs to scenes. Actor, source/script or scope changes refuse the reviewed path. Private creation autosave retains the bounded review; stale edits remove it with a warning. Historical drafts and manual authoring remain compatible. This is **pre-render review only**: citation binding to final saved video revisions and export is a follow-on. Whiteboard should consume the same compiler once source-led script and scene mapping are properly integrated.

Retrieval uses existing SSRF-guarded transport, fixed HTTPS origin/path, no redirects/retries, 15s/40KB cap, two leads, explicit public-topic consent and workspace limits. No source HTML is rendered or evaluated. No private script, credentials, paid search, model or rendering requests.

## Acceptance
Three unrelated authenticated fixture topics; actual source-response and Director routes, exact reviewed narration and claim-to-scene mappings; refusal for missing consent, wrong role/actor/topic, edited source/script, unreviewed model proposal, unknown source, altered span, duplicates; bounded source failure/redirect refusal. Existing draft tests remain green, plus signed review roundtrip and stale invalidation. Zero model/provider/video/job/usage/spend in fixtures. CI runs the test through the existing studio-artifact suite.

This is not a finished-video proof. Topic-only professional output still needs bounded primary-source research/review, optional validated model claim suggestions, final saved revision/export provenance, verified visual selection and real export quality tests on unrelated briefs.

Live transport receipt: the documented official Action query returned real public evidence through normal curl egress during discovery. The actual authenticated unmocked Studio route attempted one different generic topic and safely returned HTTP 503 without a retry; DNS lookup independently returned EAI_AGAIN for en.wikipedia.org inside this cloud execution namespace. The product guard was not weakened or bypassed; genuine end-to-end public retrieval remains pending a network-capable runtime. No model/provider/job/video/usage/spend occurred.
