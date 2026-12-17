#!/usr/bin/env node
/* Operator-facing validation harness (docs/design): console output IS the
   interface — the same harness class eslint.config.mjs carves out for
   scripts/ + e2e/. CommonJS require() keeps the documented
   `node validation/identity-proof.js` invocation working without flipping
   the package module type. */
/* eslint-disable no-console, @typescript-eslint/no-require-imports */
/* ==========================================================================
   UX-02-FI-A-R2 (WP1) — canonical project-identity proof
   ==========================================================================
   Loads the prototype's real js/ux-02-state.js in a browser-less harness
   and EXECUTES the resolver against every static project record. It proves:

     P1  every static record (shared p1..p14 + library p01..p14) resolves
         through its globally unique canonical id to exactly that record;
     P2  no two distinct project records share a canonical id (the mapping
         is injective: canonicalId → record);
     P3  the five bare legacy ids that exist in BOTH families (p10..p14)
         resolve to an explicit ambiguous result with both candidates and
         are never silently resolved to a first match;
     P4  unambiguous legacy links keep working (p1..p9 → shared, p01..p09 →
         library; no leading-zero stripping: 'p1' ≠ 'p01', families are
         never normalized into each other);
     P5  every render job, notification and usage-event project reference
         carries a canonical id that resolves to an existing record;
     P6  the solar benchmark demo content is bound to exactly one identity
         (library:p01 — "How a Solar Power System Works").

   Outputs:
     - validation/identity-mapping.json (with --write)

   Run:  node validation/identity-proof.js [--write]
   Exit 0 = all proofs hold; exit 1 = at least one proof failed.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const PROTOTYPE_ROOT = path.join(__dirname, '..');

function makeHarness() {
  const store = new Map();
  const windowObj = {};
  const documentStub = {
    documentElement: { setAttribute() {} },
    readyState: 'loading',
    querySelectorAll: () => [],
    addEventListener() {},
    dispatchEvent() {},
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, querySelectorAll: () => [] })
  };
  const localStorageStub = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  function CustomEvent(type, opts) { this.type = type; this.detail = opts && opts.detail; }
  const source = fs.readFileSync(path.join(PROTOTYPE_ROOT, 'js', 'ux-02-state.js'), 'utf8');
  const run = new Function('window', 'document', 'localStorage', 'CustomEvent', 'globalThis', source);
  run(windowObj, documentStub, localStorageStub, CustomEvent, {});
  return { UxState: windowObj.UxState, store: store };
}

const { UxState } = makeHarness();
const failures = [];
function check(cond, label) {
  if (!cond) failures.push(label);
  return cond;
}

const index = UxState.projectIdentityIndex();
const shared = index.filter(r => r.family === 'shared');
const library = index.filter(r => r.family === 'library');

// P1 — every canonical id resolves back to its own record
let p1ok = true;
for (const row of index) {
  const r = UxState.resolveProjectIdentity(row.canonicalId);
  const ok = r.exists && r.canonicalId === row.canonicalId && r.name === row.name && r.lane && r.lane.id === row.laneId;
  if (!ok) { p1ok = false; failures.push('P1 round-trip failed for ' + row.canonicalId); }
}
check(p1ok, 'P1 canonical round-trip');
check(shared.length === 14, 'P1 14 shared records (got ' + shared.length + ')');
check(library.length === 14, 'P1 14 library records (got ' + library.length + ')');

// P2 — canonical id uniqueness (injective mapping)
const byCanonical = new Map();
let p2ok = true;
for (const row of index) {
  if (byCanonical.has(row.canonicalId)) { p2ok = false; failures.push('P2 duplicate canonical id ' + row.canonicalId); }
  byCanonical.set(row.canonicalId, row);
}
check(p2ok, 'P2 canonical ids globally unique');
check(byCanonical.size === 28, 'P2 mapping covers exactly 28 records');

// P3 — ambiguous bare ids never resolve to a first match
const AMBIGUOUS = ['p10', 'p11', 'p12', 'p13', 'p14'];
let p3ok = true;
for (const bare of AMBIGUOUS) {
  const r = UxState.resolveProjectIdentity(bare);
  const ok = (!r.exists) && r.ambiguous === true && Array.isArray(r.candidates) && r.candidates.length === 2
    && r.candidates[0].canonicalId === ('shared:' + bare) && r.candidates[1].canonicalId === ('library:' + bare);
  if (!ok) { p3ok = false; failures.push('P3 ambiguous contract failed for ' + bare); }
}
check(p3ok, 'P3 ambiguous legacy ids produce explicit ambiguity (no first-match)');

// P4 — unambiguous legacy compatibility, no zero stripping
let p4ok = true;
for (let i = 1; i <= 9; i++) {
  const r = UxState.resolveProjectIdentity('p' + i);
  if (!(r.exists && r.family === 'shared')) { p4ok = false; failures.push('P4 legacy p' + i + ' must resolve to shared'); }
}
for (let i = 1; i <= 9; i++) {
  const id = 'p0' + i;
  const r = UxState.resolveProjectIdentity(id);
  if (!(r.exists && r.family === 'library')) { p4ok = false; failures.push('P4 legacy ' + id + ' must resolve to library'); }
}
check(p4ok, 'P4 unambiguous legacy ids keep working across both spellings');
check(UxState.resolveProjectIdentity('shared:p01').exists === false, 'P4 families never normalized (shared:p01 does not exist)');
check(UxState.resolveProjectIdentity('library:p1').exists === false, 'P4 families never normalized (library:p1 does not exist)');

// P5 — every internal reference resolves
let p5ok = true;
for (const job of UxState.renderJobs()) {
  const r = UxState.resolveProjectIdentity(job.projectId);
  if (!(r.exists && r.family === 'shared')) { p5ok = false; failures.push('P5 render job ' + job.id + ' references unresolvable ' + job.projectId); }
}
for (const n of UxState.notifications()) {
  if (n.projectId == null) continue;
  const r = UxState.resolveProjectIdentity(n.projectId);
  if (!(r.exists && r.family === 'shared')) { p5ok = false; failures.push('P5 notification ' + n.id + ' references unresolvable ' + n.projectId); }
}
for (const ev of UxState.usage().recent) {
  const r = UxState.resolveProjectIdentity(ev.project);
  if (!(r.exists && r.family === 'shared')) { p5ok = false; failures.push('P5 usage event at ' + ev.ts + ' references unresolvable ' + ev.project); }
}
check(p5ok, 'P5 render jobs, notifications and usage events all carry canonical ids');

// P6 — solar benchmark bound to exactly one identity
const demoRows = index.filter(r => r.isBenchmarkDemo);
check(demoRows.length === 1 && demoRows[0].canonicalId === 'library:p01' && demoRows[0].name === 'How a Solar Power System Works', 'P6 solar demo bound to exactly library:p01');
check(UxState.resolveProjectIdentity('library:p01').isBenchmarkDemo === true, 'P6 resolver marks library:p01 as the benchmark demo');
const otherWhiteboards = index.filter(r => r.isWhiteboard && r.canonicalId !== 'library:p01');
check(otherWhiteboards.every(r => UxState.resolveProjectIdentity(r.canonicalId).isBenchmarkDemo === false), 'P6 no other whiteboard identity is marked as the demo');

// Publish the mapping
const mapping = {
  generatedBy: 'validation/identity-proof.js',
  scheme: 'canonical id = <family>:<family-local-id>',
  families: {
    shared: { namespace: 'shared', localIds: 'p1..p14', source: 'UxState.PROJECTS' },
    library: { namespace: 'library', localIds: 'p01..p14', source: 'LIBRARY_PROJECT_IDENTITY' },
    draft: { namespace: 'draft', localIds: 'p_* minted at creation (dynamic, at most one)', source: 'pending-draft slot' }
  },
  ambiguousLegacyIds: AMBIGUOUS,
  solarBenchmarkDemo: 'library:p01',
  records: index,
  proofs: {
    P1_canonicalRoundTrip: !failures.some(f => f.startsWith('P1')),
    P2_globallyUnique: !failures.some(f => f.startsWith('P2')),
    P3_ambiguousNeverFirstMatch: !failures.some(f => f.startsWith('P3')),
    P4_unambiguousLegacyCompatible: !failures.some(f => f.startsWith('P4')),
    P5_allReferencesCanonical: !failures.some(f => f.startsWith('P5')),
    P6_solarDemoSingleIdentity: !failures.some(f => f.startsWith('P6'))
  },
  allProofsHold: failures.length === 0
};

const write = process.argv.includes('--write');
if (write) {
  fs.writeFileSync(path.join(PROTOTYPE_ROOT, 'validation', 'identity-mapping.json'), JSON.stringify(mapping, null, 2) + '\n');
}

console.log('UX-02-FI-A-R2 — canonical identity proof');
console.log('records: ' + index.length + ' (shared ' + shared.length + ' + library ' + library.length + ')');
for (const row of index) {
  console.log('  ' + row.canonicalId.padEnd(14) + ' <- legacy ' + String(row.legacyId).padEnd(4) + ' | ' + row.laneId.padEnd(12) + ' | ' + row.name + (row.isBenchmarkDemo ? '  [SOLAR BENCHMARK DEMO]' : ''));
}
console.log('ambiguous legacy ids (explicit safe state): ' + AMBIGUOUS.join(', '));
if (failures.length) {
  console.log('PROOF FAILED:');
  failures.forEach(f => console.log('  - ' + f));
  process.exit(1);
}
console.log('ALL PROOFS HOLD (P1..P6)' + (write ? ' — mapping written to validation/identity-mapping.json' : ''));
