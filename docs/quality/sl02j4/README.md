# SL02J4 — isolated official SDK transport checkpoint

Base: accepted 6245bb6719293bf1b921c5ed9756905d1c52b900.
This is not a production route, grant, real credential accessor, native job,
live provider dispatch, or claim of creative quality. The only executable
entry point explicitly requires NODE_ENV=test and the existing in-memory
net-guard fixture transport; credential is the exact fictional string.
There are no production enrollment toggles or external provider fallback.

## Real SDK, simulated provider

Installed official `groq-sdk@1.6.0` through normal pinned npm install in
an isolated scratch package, no lifecycle scripts, no dependencies. Official
release: https://github.com/groq/groq-typescript/releases/tag/v1.6.0
npm: https://www.npmjs.com/package/groq-sdk/v/1.6.0

Registry and isolated package lock integrity:
sha512-ggMgo6n84aZdNObgkSbSxWrdAq4wABsViIRb5e4N15bMUtDLZVhqlgZOI7X4TeqdBMdaVUOuUdZxAZIp06u0vw==

The actual SDK generates the request headers and body; observed genuine SDK
User-Agent unchanged, one attempt with retries zero, logLevel off, explicit
baseURL, no custom headers or environment base/log overrides. The custom
one-call fetch closure checks exact target POST, fictional authorization,
JSON content type, retry count zero and the original canonical 6,127-byte
serialized request, SHA256
8249306c7ed4b2a41f2b86f7dc7395b3612b0e8bf1c6e1033129279331bda8f0.
It refuses a second invocation synchronously. It forwards SDK headers rather
than inventing a User-Agent. Existing safeFetch is used with maximum zero
redirects, no private hosts, 64KiB response limit and 60-second deadline.
No alternate host/proxy/UA or request substitution.

An independent outer hard deadline and abortable fetch race prevent a
non-cooperative response from validating or publishing late. HTTP refusals
400/403/429/302, malformed/oversize response, incorrect model/finish,
semantic failure, duplicate invocation, and cancellation use fixed redacted
failure data. Valid numeric usage is observed before editorial validation
and preserved even if it exceeds the approved envelope. Raw SDK exceptions,
response content, headers and credentials are not output; the mock-only
semantic fixture uses the existing strict source validator. This does not
mint a model draft or claim actual hosted model weights. Future external
provenance is separately typed with unknown weights digest and charge
uncertain; current output is explicitly official-SDK hermetic transport,
actualDispatch:false and charge:not-dispatched.

## Authority seam and remaining production work

The adapter itself calls the trusted authority service consume(id) before
any credential read; it does not accept a caller-provided consumed bearer
object. Requires matching committed id/revision and consumed phase,
independently rechecked exact revision at credential accessor. Mock port
tests prove ordering, duplicate-consume refusal and wrong revision refusal.
Actual J3 DB consume and atomic credential selection are separate, currently
unconnected. Future integration must derive operation and expected revision
from verified immutable server authority (not HTTP caller fields); retain
only same server invocation after durable consume, deny any restart/retry,
revalidate active tenant/actor/secret revision before the one send, and never
use generic selected-provider fallback. This test closure remains disabled
in production and there is no production credential reader. Production
external model identity must be distinct from configured-local or hermetic
model identities. No user project, real model call, or cost inference.
Charge only after independent reviewed authoritative evidence.

## Offline checks

`scripts/test-sl02j4-groq-sdk-transport.mts` actual installed SDK and existing
net-guard mock seam, exact frozen source fixture and shared semantic
validation. No actual provider calls. Fast final fixture: 15 hermetic hooks,
18 mock consume attempts, 15 fictional key reads, two semantic checks,
zero global external fetches. The hard-deadline fixture additionally ran a
single actual 60-second synthetic non-cooperative hook (16 hooks total on
that run, 19 consumes, 16 reads). Cancellation and a late response were
also separately tested. Scoped lint passed. Initial whole-project typecheck
does not establish integrated readiness because the retained Prisma client
predates accepted main; no schema regeneration or workaround attempted.
Native authenticated browser/queue, actual durable J3 authority and exact
current schema integration, package lock integration, and hosted CI remain
mandatory before any production path. No automatic live dispatch.
