# SL02J6 one-operation activation — separate unmerged source checkpoint

Exact accepted source base: main 570471fb1272b9b5fbb58360966b39bff1501b55, merged #204 with tree 4bd5b323f64977a92eb102901cbf00c6defaeba7 (identical to the verified J6 stack base). Includes accepted #202 camera source. J6 adds no migration or dependency lock change.

## Actual scope and gate

New signed live-owner authorization domain and version 2 immutable job binding with live authorization digest. Legacy J3/J5 grants cannot transform into real authority even with configured trust keys. Real runtime resolves only verified signed operation for current owner; exact fixed public EDU-03 8×8s source/wire, original model/schema/validator unchanged. Native operator review is authenticated owner-only, exact signed evidence inspection before explicit typed confirmation; issuing grants never enqueues or sends. Separate user click requests one durable job. Same transactional reserve, one claim, consume commit, one exact revision decrypt, signed membership/lease/source/retention recheck, fixed official SDK no retry/fallback/redirect, 60s deadline. Actual configured external result is distinct, weight digest unknown, charge uncertain until signed independent evidence. Hermetic test fixture always explicitly reports no actual dispatch. Production has no enable flag alone; trust config does not issue authority. No actual provider calls, account review, key access, owner data or real issuance were done.

## Future operator setup (instructions only, not executed)
Only after exact J6 hosted green and separately approved owner one-shot test, provision distinct Ed25519 operator reviewer and server signing keys privately. Reviewer alone retains reviewer private PEM. The server trust configuration takes:
- IBISMUH_STUDIO_GROQ_REVIEW_PUBLIC_KEY_B64: base64 DER SPKI reviewer public key.
- IBISMUH_STUDIO_GROQ_SERVER_SIGNING_KEY_B64: base64 DER PKCS8 server signing key, server-private.
- IBISMUH_STUDIO_GROQ_IDENTITY_KEY_HEX: independent 32-byte hex identity key, server-private.
- Existing normal Studio encryption key and user-saved exact active Groq chat credential; do not paste the key into chat or sign review JSON containing it.

All server secrets must stay in the protected deployment environment, not GitHub source or review JSON. No automatic key generation/setup in this milestone. These are future setup commands, not executed; the reviewer and server must be independently controlled, and the owner must separately approve setup before using them:

On the independent reviewer machine (only public DER base64 is transferred):
```sh
umask 077
openssl genpkey -algorithm ED25519 -out reviewer-private.pem
openssl pkey -in reviewer-private.pem -pubout -outform DER | base64 -w0 > reviewer-public.b64
```
On the owner-controlled local server, in a new private directory:
```sh
umask 077
mkdir -p "$HOME/.local/share/ibismuh-qualification"
chmod 700 "$HOME/.local/share/ibismuh-qualification"
cd "$HOME/.local/share/ibismuh-qualification"
openssl genpkey -algorithm ED25519 -out server-private.pem
openssl pkcs8 -topk8 -nocrypt -in server-private.pem -outform DER | base64 -w0 > server-signing.b64
openssl rand -hex 32 > identity.hex
# Copy only reviewer-public.b64 into this private directory.
export IBISMUH_STUDIO_GROQ_REVIEW_PUBLIC_KEY_B64="$(cat reviewer-public.b64)"
export IBISMUH_STUDIO_GROQ_SERVER_SIGNING_KEY_B64="$(cat server-signing.b64)"
export IBISMUH_STUDIO_GROQ_IDENTITY_KEY_HEX="$(cat identity.hex)"
# Start the approved local Studio and its existing worker in this same protected
# environment; do not print values, commit them or replace the previous .env.
```
The server never needs the reviewer private key. Do not use this configuration for a shared public deployment. No existing source data, DB or asset catalog is to be modified to satisfy qualification guards. Operator verifies actual console Free/no billing/no payment/no overage, exact account/project/model and exclusive remaining capacity (unknown quota is provider-enforced), current signed review context/credential revision and prior historical spend. Do NOT invent evidence, do not treat local accounting as provider invoice, do not sign ambiguous or stale review. Use the native review panel's exact sanitized context and fixed public synthetic brief. Existing strict J5 gate requires empty approved stock catalog; never delete existing assets or modify user data to meet it. If not compatible, refuse and use separately approved isolated test workspace only.

The review body contains the exact context fields specified in GroqOperatorReview, sanitized account/project reference digests, independently recorded console/review/prompt-bound evidence digests, explicit Free flags and conservative prompt ceiling, operator timestamps within five minutes. After independently checking evidence, reviewer signs offline (these commands are examples for the later approved operation, not executed):
```
node --import tsx scripts/groq-one-operation-sign-reviewed.mts review review.json /private/reviewer.pem signed-review.json I_INDEPENDENTLY_REVIEWED_THE_EXACT_EVIDENCE
```
Use mode-0600 key and output files; never share private key. Paste only signed review JSON into owner panel, Inspect, review exact model/wire/limits, then type AUTHORIZE_ONE_LIVE_GROQ_REQUEST and explicitly authorize the single operation. Separate approved send button is required. No automatic dispatch upon consent or issue. No retry even for HTTP errors, late/cancelled/unknown result. For actual independent billing evidence use the same offline tool with `billing` and signed billing body (operation ID, grant digest, exact account/project refs, evidence receipt digest, actualRequests=1, actualMicroUsd, verifiedAtMs) then owner imports signed billing review. Indeterminate charge remains uncertain; lack of evidence must not be represented as zero. Revocation before consume is available.

## Actual measured local stack evidence (not hosted or live verified)

- All ten fresh SQLite authenticated signed live-contract/queue scenarios: success, source-invalid, HTTP429 and running-cancel one intercepted SDK hook; rotation, revoke, other active job, old J3 grant and simulated lost post-commit process-local proof zero hooks. In-flight credential rotation receives one intercepted response but refuses stale success and retains observed usage/unknown charge. Fake signed evidence, wrong/expired review, foreign/editor, wrong typed consent, absent production trust and invalid production test fixture refuse. Actual synthetic independent billing signature validation and settlement passed. No genuine billing claim or provider dispatch.
- Fresh migrated PostgreSQL exact same schema/empty drift: signed live-contract queue success and independent synthetic billing proof passed.
- Actual Chromium 158 native UI: source/purpose input, signed review of the public synthetic source, wrong consent disabled, exact typed consent, zero Job/hold/SDK hook at consent, separate native request → one real durable worker and SDK hermetic hook. Same authenticated route handler bridge in the isolated worker process (no production fixture route), all 8 source rows unchanged, no Apply, 1440/390/320 viewport checks, charge displayed unverified. No actual calls. Final exact same-tree Chromium proof rerun includes the backend-only post-response exact revision guard.
- Existing J5 native fixture success, official SDK fast test and frozen C source passed; existing exact frozen SL02E 12 tuning / 100 scene projection reproduces original historical receipt fingerprint f4d64edd7ec5c173d45b29eed29c6f0cd1abb2e37c624f51ab214db667aa9695, zero network and no held-out generation, schema + dependency lock hashes unchanged.
- Offline operator signer test uses fictional Ed25519 keys, validates review/billing domain separation, wrong/expired/extra/existing output refusal and 0600 file. No real signing operation.
- Final exact repaired-stack whole TypeScript check, scoped lint, route guard 16/16 and CI registration passed. Genuine hosted pinned E2E, PostgreSQL, security and full exact CI still required after J5 accepted. No real keys, evidence, account access, actual issue or provider calls. This remains a private source checkpoint, not a PR or live capability.
