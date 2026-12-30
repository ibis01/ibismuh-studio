# SL02K: LM Studio compact Director compatibility (unmerged checkpoint)

Exact base 4211ddff5460aaa240756e726101bd02444eba47. This is **hermetic only**. LM Studio is already in the generic chat provider registry; native Director had been limited to Ollama-specific endpoint, payload and token counts. Reuse the existing compact-v2 full source plan, exact source validator, authenticated durable Job, one attempt, cancellation, lease, idempotency and review controls; no new provider SDK, model, download, paid action or automatic fallback. Existing Ollama V1/V2 config hashing and Groq policies are unchanged.

Official sources:
- https://lmstudio.ai/docs/developer/openai-compat/structured-output — JSON schema in chat completions, text inside assistant content.
- https://lmstudio.ai/docs/developer/rest/list — native model metadata including loaded instance ID and actual configured context length.
- https://lmstudio.ai/docs/developer/core/headless — JIT can make downloaded, unloaded models visible; a list alone is not proof of readiness.
- https://lmstudio.ai/docs/developer/core/lmlink — localhost may route to remote devices, so loopback is NOT proof of physical local inference.
- https://lmstudio.ai/docs/developer/core/server/settings — operator configuration for local-only serving, MCP and JIT.

Explicit model key/instance and declared digest pin, loopback only, context 8192, same compact 1024 output token cap. One bounded metadata GET followed by at most one bounded chat POST (one common deadline, no retry or redirect, no tools or credentials). Refuse unknown/mismatched/missing model or context, explicit remote indicators, wrong completion identity/finish/usage, cancellation/late reply. The API does not provide a cryptographic weight digest or attest LM Link disabled; do not mistake declared metadata/operator attestation for verified physical location or weight bytes. Even a matching env configuration refuses outside the existing process-private hermetic test seam; production always refuses. No production test flag or account change. Actual local activation needs separate reviewed operator evidence for installed model weights, offline/no-Link/no-MCP/no-JIT configuration and one separately approved native inference qualification. Do not activate merely because a loopback HTTP endpoint exists.

Tests: synthetic transport fixture plus isolated native authenticated queue fixture; exact tests/CI and actual local inference remain separate acceptance. No new schema/dependency lock changes.
