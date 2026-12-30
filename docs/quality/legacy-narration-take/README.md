# LNT-A: immutable legacy narration metadata (inactive)

Legacy Story/Classic narration still uses fixed scene WAV and merged filenames. Direct replacement stays disabled because rewriting these files before a winning revision commit can corrupt an accepted prior take. This stage introduces only the additive relational metadata, strict manifest and source binding, and a tenant-bound metadata resolver. It does **not** activate a writer, change existing audio readers/rendering, migrate old audio, or synthesize anything.

- A nullable current pointer on Video references an immutable take with the same video and organization. Parent take and owner relations are compound, job ID is unique. The existing video lifecycle owns deletion; tenant-scoped take writes (including creation, explicit pointer clearing to NULL, and nested Video pointer writes through an owning model) are refused in Stage A. Existing creates may omit the pointer. A take query without tenant context refuses rather than exposing metadata.
- Canonical v1 manifest binds exact supported local voice/model/rate, source digest, take, video, organization, job and actor; stable ordered scene references/indices, nonoverlapping gap-free sample and sentence windows, exact PCM byte counts, bounded request scope and hash-derived private keys. The source binding includes explicit revision and narration/scene/timeline/director digests plus parent manifest, exact lane/voice and literal-local-text policy. Stage A only checks declared metadata, not stored audio bytes. A future worker must derive source snapshot server-side from authorized row/revision and verify every actual stored byte before committing.
- Missing pointer means historic fixed-key path; present-but-missing/stale/tampered pointer never falls back. Resolver is not called by any existing production path. No guessed historical receipt backfill. No external provider request or real voices.

## Follow-up gates (not enabled)

1. LNT-B: durable immutable staging, safe create-if-absent content storage, actual PCM/manifest readback; same-transaction exact current lease/cancel, source/revision and render interlock, append ready take and CAS pointer with measured retiming/scene revisions. Never delete previous audio/render. Competing edit, failed storage, cancellation/crash, lost lease and duplicate operation must leave the previous committed receipt/bytes unchanged.
2. LNT-C: render/preview/caption/export scene readers must resolve the same immutable take or explicitly refuse; render queue pins take hash and uses per-take/per-job scratch. Maintain old unversioned path when pointer absent, never fall back when stale. Split/pace/custom/unsupported lanes must refuse until separately compatible.
3. LNT-D: actual authenticated production-shaped browser journey with synthetic PCM and complete CI; only then enable direct first generation and revoice.
4. Separately, native Story historical Michael/Joe should join newer hashed narration with independent revision/render CAS; audit immutable asset rows as well as files (do not repoint old receipt IDs).

## Verification

The fixture targets a freshly named disposable local SQLite or embedded PostgreSQL DB only. It pins the exact accepted predecessor schema, seeds old project/audio flags, applies additive change, introspects actual DB and checks no schema drift, then exercises strict manifest and source binding, tenant denial, compound owner/parent/current pointer FK refusals, historical row preservation, append-only guard and stale pointer refusal. No real owner database, provider or render. Frozen SL02D/SL02E schema lineage still reverses exactly to prior J5 and original frozen hashes, not a rewritten receipt.

New relation declarations use the generated Prisma field-argument formatting exactly so the existing local startup shape comparison remains strict. No startup check or historical schema fingerprint is weakened.
