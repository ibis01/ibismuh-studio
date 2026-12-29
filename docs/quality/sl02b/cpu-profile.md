# SL02B local model qualification / CPU deadline profile

The Director remains an explicitly enabled, pinned loopback-only Ollama
prototype. There is no external provider, automatic model selection, fallback,
retry, image/music/voice generation or rendering. Creator review is required.
The default remains a 120-second inference deadline, with the same historical
selection shape and request fingerprint. An operator may opt into exactly
300 seconds for a slower local CPU, not an arbitrary timeout.

On an existing authorized, loopback-only development machine with installed
local model weights (no cloud models, no download required), first stop any
active Studio jobs normally; confirm Ollama is local-only (cloud disabled at
the Ollama server), not remotely exposed, and the exact model and full
64-character digest are pinned from the installed model inventory. Set the
following in the process environment of both web and any dedicated worker:

- `IBISMUH_STUDIO_SLIDE_DIRECTOR_ENABLE=1`
- `IBISMUH_STUDIO_SLIDE_DIRECTOR_LOCAL_ENDPOINT=http://127.0.0.1:11434`
- `IBISMUH_STUDIO_SLIDE_DIRECTOR_LOCAL_MODEL=<exact installed model tag>`
- `IBISMUH_STUDIO_SLIDE_DIRECTOR_MODEL_DIGEST=<full installed digest>`
- `IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS=1`
- `IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST=127.0.0.1`
- `IBISMUH_STUDIO_SLIDE_DIRECTOR_DEADLINE_PROFILE=cpu-extended`

Omit the last variable (or use `standard`) for 120 seconds. Any other value
refuses model direction. The longer profile is part of the explicit selection,
request binding and private idempotency identity. Existing completed drafts can
be restored only with their exact original configuration; do not rewrite
historical jobs.

Use Settings → AI Providers → Chat with the exact installed Ollama model and
base URL `http://127.0.0.1:11434/v1`, then the normal Slides Director rule-based
draft and one explicitly approved model draft. The job displays queue time,
worker elapsed time and its inference deadline. Failed jobs display only fixed
diagnostic categories and an HTTP status when available, never raw provider
messages, model output, or stack traces. Worker elapsed is not claimed to be
exact inference time; successful receipts separately report measured inference.

The longer deadline does not guarantee quality or latency on any CPU.
No automatic retry: after a failed attempt, inspect the classification and
review the next bounded action. Keep narration, scene order and source fidelity
unchanged. The frozen tuning/held-out benchmark remains separate; model quality
is not established by successful transport or schema validation.

Verification: the existing SL02B tests exercise the explicit profile boundary,
independent hard deadline and late response refusal, source/schema refusal,
HTTP status redaction, profile-change invalidation, actor-private idempotency,
real short-TTL queue heartbeat and late cancellation fencing under a hermetic
transport. These are not actual model inference or production capacity tests.
