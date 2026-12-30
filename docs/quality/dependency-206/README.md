# Exact dependency lock lineage after merged Dependabot #206 (offline check)

Baseline accepted main 58d32dd74bb8fe704c6e37793053d4e80b7d3308; external
merge 7f0c92c18f492dd86c120c17d68fa81188a22602. Exact reviewed dependency lock
changed from J5 SHA256 7a1226eec7453ae606f7c42a1a064f6644cf7cff1559e4e7af48313512665f18,
blob 13dd918b019734410d20385eaa1a021da4263117 to current SHA256
97e1186365cf3d76ad15767a9a6ae42bd3755e6ba437cfe4190d9dad6e4b825e,
blob 13c8b7e98cc87448519da633ea53a64bd7668f43. Exact original test reproduced
"Unreviewed current dependency lock change" before repair (offline exact
committed files). The isolated scoped repair passes the complete existing
lineage test plus current/new/old/tamper checks and strict targeted TypeScript.
No historical receipt, benchmark source/projection, schema or package/lock
changes. Existing J5 SDK reversal remains exact; only this one raw reviewed
lock is accepted, after reversing its explicit 61 records (per-record current
SHA, prior changed fields and exact removed fields) to J5 SHA and blob.
Unknown future locks still reject. No blanket dependency ignore.

## Dependency audit

#206 changes package.json and lock only: 35 dependency declarations and one
dev-dependency declaration. 981 package keys unchanged in exact order; 61
records changed (root and 60 dependencies). No added/removed package keys or
license metadata changes. Changed package tarball URLs remain HTTPS npm
registry and all carry integrity fields. These are lock metadata checks, not
an independent tarball/license-file verification. Only changed peer range is
optional @hookform/resolvers ata-validator compatibility broadening. Offline
semver resolution (nearest admissible package location) counted 2307 checks
new vs 2296 old, no new mismatched dependency/peer ranges, 11 inherited
mismatches in both (overrides/optional/conflicting tooling ranges), 32
optional absent and one non-semver reference in each. Actual npm ci, build,
PG, governance, money path, secret scan, WB and Docker gates completed green
on postmerge run 52746302994 at checkpoint time. Full unit/benchmark/browser
were pending then; no application compatibility claim until exact rerun.

Security spot-check only, not all-dependency vulnerability clearance.
ws@8.23.3 -> 8.23.4 fixes two published high-severity upstream advisories:
https://github.com/websockets/ws/security/advisories/GHSA-25qv-j4h4-x525
and https://github.com/websockets/ws/security/advisories/GHSA-8862-65x6-997w .
Recent unreviewed GitHub advisory reports model-loader pollution fixed in
three@0.188.0:
https://github.com/advisories/GHSA-f945-p6qp-w95f .
three/@types-three were bumped together; upstream r187->r188 includes actual
API removals (https://github.com/mrdoob/three.js/wiki/Migration-Guide#187--188).
The 0.12->0.21 rapier3d-compat jump is transitive through @types/three, not a
new direct runtime package; no source import located by exact Git grep.
All remaining runtime compatibility requires full CI; no actual live
provider, new dependency install, or vulnerability-registry-wide audit run.

Scope: scripts/lib/sl02e-dependency-lineage-206.ts (new), existing
scripts/lib/sl02e-frozen-schema-lineage.ts (prior blob
6f015d453e8985432da93d6e1e7f509ed4aec60d) and
scripts/test-sl02e-schema-lineage.mts (prior blob
566340a1bf39b68a352881ac61e1438373f75957), and this note only.
