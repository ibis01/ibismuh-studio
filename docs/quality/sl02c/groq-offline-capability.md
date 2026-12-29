# SL02C: offline Groq Director capability contract

**Status: synthetic capability evidence only; external production dispatch is disabled.** This module is a pure offline compatibility foundation, not a provider enrolment, spend permit, live route, SDK installation, or runtime fallback. Existing configured-local Ollama Director and its explicit 120s/300s deadline profiles are unchanged.

## Owner-run synthetic capability receipt (one bounded attempt)

The owner reported a successful official Groq SDK 1.7.0 / httpx 0.29.0 one-shot run on the frozen, invented, non-private `edu-03` benchmark fixture (114 words, 8 scenes, 64 seconds), after an earlier SDK request identified the unsupported `uniqueItems` keyword and a later schema-corrected attempt failed the independent headline and arc checks. The final attempt kept the same GPT-OSS 120B model, strict response shape, exact source, 2048 completion-token cap and local semantic validator. It changed only the system prompt: short source-literal headlines (2–5 words, target ≤40 characters, original hard maximum 80), an exact-token example and explicit role-compatible options per scene. The model returned content that passed the probe validator.

| Field | Owner-reported value |
|---|---|
| Model | `openai/gpt-oss-120b` |
| Status | passed, HTTP 200 |
| Requests attempted | 1 |
| Elapsed | 2,884 ms |
| Tokens | prompt 1,386 / completion 1,506 / total 2,892 |
| Frozen fixture SHA256 | `c3ba0c8a2b3c5ec7f116a2933ba5bf874bb35d8c46a95aed4136e6431b250bf4` |
| Local schema SHA256 | `b9d70023549ff94de9d39f6231d32a97928c797dd93fbb7f7b9b459a6e1788df` |
| Projected schema SHA256 | `9e8758ccb6f5931e6b1d05525c32ce0745b62cf3226e5e0fc43af20687f49ec9` |
| Revised prompt SHA256 | `0b0ca7898755d7f1904736710d0d0d629ab47215954dfc1cdd5d13045dee45d7` |
| Canonical request SHA256 (6,127 bytes) | `8249306c7ed4b2a41f2b86f7dc7395b3612b0e8bf1c6e1033129279331bda8f0` |
| Actual SDK wire SHA256 | `117539707261647bc4f39b3f50b0fc57fdce3e39d128882d5f2dda0a184a7db8` |
| Validated output SHA256 | `391799ffa1964893029a13c2b11261f770cc310a82609db69972d55fb7402e87` |
| Actual charge | not independently verified; no production spending permission |

Output hash is an integrity reference, not recoverable content. No original output text or reasoning was retained in the success receipt, so we **cannot** inspect or score editorial creativity, headline quality, or source coverage independently from the owner-run validation result. No IP, request correlation identifiers, secrets, private account data, raw provider responses or generated content are stored here. The observed latency is one sample, not a throughput or reliability benchmark. No production endpoint is enabled by this receipt.

## Offline contract

`authored-slide-groq-offline.ts` admits only the exact synthetic fixture, has no provider transport, SDK dependency, endpoint, credentials or settings lookup, and never produces a production execution identity. The provider JSON schema is derived from the existing local planning schema with exactly one proven keyword deletion (`candidateAssetIds.uniqueItems`), pinned digest and reverse equality proof; no other projection is allowed. The original shared local semantic validator still refuses duplicate/unapproved assets, incompatible arcs, nonliteral evidence/headlines, unsupported numerals, source/clock edits and wrong ordering. Exact request/prompt digests prevent accidentally generalizing this fixture to real customer inputs. The mock envelope check exercises only the existing pure planner, returns summary metadata (not a reusable approved draft), labels the execution `hermetic-mock`, and refuses wrong model, non-stop responses, tools and inconsistent token counts. Future live untrusted-response parsing and duplicate-key handling must be independently qualified; this is not a production response transport.

Run `node --import tsx scripts/test-sl02c-groq-offline.mts`; CI runs the test with the existing Director battery. The positive fixture is invented mock content, not the prior live response. Tests include the observed overlength/incompatible-arc patterns and zero network invocation.

## Remaining gates before external runtime or creative claims

1. Independently verify exact account/model capability, price/free quota, billing and permitted data destination. Use existing verified spend/admission boundary; this receipt is not an entitlement or dispatch grant. Explicit user/provider selection, no hidden retries, no fallback or unbounded API calls. No changes to local model execution.
2. Separate approved owner-only hermetic adapter integration and review for credentials/redaction, request/response limits, input privacy, strict decoding, cancellation/deadline, exact job lease/fencing, idempotency, tenant isolation, model/settings fingerprint, cache invalidation, receipt and budget accounting. Only then consider bounded real dispatch after explicit permission.
3. Run the frozen 24-brief quality study (12 held-out) with independent source/rights gates and blinded rubric on actual model proposals, with explicit output retention/consent and a cost ceiling. One synthetic validator pass is not a quality benchmark or a release gate. Real creator preview, edit/reject and regeneration remain explicit; never create media or render automatically.
