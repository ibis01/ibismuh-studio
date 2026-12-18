#!/usr/bin/env node
/* Operator-facing validation harness (docs/design): console output IS the
   interface — the same harness class eslint.config.mjs carves out for
   scripts/ + e2e/. CommonJS require() keeps the documented
   `node validation/store-lifecycle-proof.js` invocation working. */
/* eslint-disable no-console, @typescript-eslint/no-require-imports */
/* ==========================================================================
   UX-02-FI-R3 (WP2) — persistent production-store lifecycle proof
   ==========================================================================
   Loads the prototype's real js/ux-02-state.js in a browser-less harness
   (the same pattern as identity-proof.js) and EXECUTES the WP2 acceptance
   semantics against the authoritative store:

     S1  create two independent drafts in different lanes — distinct
         UUID-backed identities;
     S2  persistence across refresh/navigation: a second module boot over the
         SAME storage keeps both projects, both lanes and both identities
         (canonical + bare + draft: forms all resolve); unknown ids stay
         explicit nulls (never a silent fallback);
     S3  renaming A does not affect B;
     S4  editing A's per-production state (scenes) does not mutate B;
     S5  duplicate / archive / restore round-trips with identity + state
         copies and new canonical ids;
     S6  deletion follows dependency rules (unknown → refusal, fixture →
         read-only refusal, no dangling production-state entries) without
         damaging the sibling projects;
     S7  an ACTIVE render job blocks deletion; force-cancel deletes and
         cancels the job;
     S8  v1 → v2 deterministic migration: the legacy single pending-draft
         slot becomes the first user project (identity/lane/title/meaning
         preserved) and the persisted payload is upgraded to schema v2;
     S9  malformed localStorage is survived non-destructively (the pending
         draft still imports) and duplicate/invalid persisted records are
         dropped individually while healthy records survive.

   Run:  node validation/store-lifecycle-proof.js
   Exit 0 = every check holds; exit 1 otherwise.
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const PROTOTYPE_ROOT = path.join(__dirname, '..');
const STATE_KEY = 'ibismuh-ux02-state-v1';

function makeHarness(localStorageStub) {
  const windowObj = {};
  const documentStub = {
    documentElement: { setAttribute() {} },
    readyState: 'loading',
    querySelectorAll: () => [],
    addEventListener() {},
    dispatchEvent() {},
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, querySelectorAll: () => [] })
  };
  function CustomEvent(type, opts) { this.type = type; this.detail = opts && opts.detail; }
  const source = fs.readFileSync(path.join(PROTOTYPE_ROOT, 'js', 'ux-02-state.js'), 'utf8');
  const run = new Function('window', 'document', 'localStorage', 'CustomEvent', 'globalThis', source);
  run(windowObj, documentStub, localStorageStub, CustomEvent, {});
  return windowObj.UxState;
}

function makeStorage(initial) {
  const store = new Map(Object.entries(initial || {}));
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    _raw: store
  };
}

const failures = [];
let checks = 0;
function check(cond, label) {
  checks++;
  if (!cond) failures.push(label);
  return cond;
}

/* ---- S1 — two independent drafts in different lanes ---- */
const storage = makeStorage();
let S = makeHarness(storage);
const a = S.createProject({ lane: 'whiteboard', title: 'Alpha Lesson — Photosynthesis' });
const b = S.createProject({ lane: 'classic', title: 'Beta Essay — Compound Interest' });
check(a.ok === true, 'S1 create A ok');
check(b.ok === true, 'S1 create B ok');
check(a.canonicalId !== b.canonicalId, 'S1 distinct canonical identities');
check(a.project.id !== b.project.id, 'S1 distinct UUID-backed ids');
check(String(a.project.id).indexOf('p_') === 0, 'S1 UUID-shaped id (p_…)');

/* ---- S2 — persistence across refresh/navigation ---- */
S = makeHarness(storage); // module boots again over the SAME localStorage
const listAfterReload = S.listProjects();
check(listAfterReload.length === 2, 'S2 both projects survive the reload');
const aRow = listAfterReload.find((p) => p.canonicalId === a.canonicalId);
const bRow = listAfterReload.find((p) => p.canonicalId === b.canonicalId);
check(!!aRow && aRow.laneId === 'whiteboard', 'S2 A keeps its lane after reload');
check(!!bRow && bRow.laneId === 'classic', 'S2 B keeps its lane after reload');
const ra = S.resolveProjectIdentity(a.canonicalId);
check(ra.exists && ra.family === 'user' && ra.name === 'Alpha Lesson — Photosynthesis', 'S2 canonical user: form resolves (A)');
check(S.resolveProjectIdentity(b.canonicalId).family === 'user', 'S2 canonical user: form resolves (B)');
check(S.resolveProjectIdentity(a.project.id).exists, 'S2 bare p_* form resolves');
check(S.resolveProjectIdentity('draft:' + a.project.id).exists, 'S2 legacy draft: form resolves through the store');
const g = S.getProject(a.canonicalId);
check(g && g.isUserProject === true && g.laneId === 'whiteboard', 'S2 getProject returns the normalized user record');
check(S.getProject('user:does-not-exist') === null, 'S2 unknown project → explicit null, never a fallback');
check((S.productionStateFor(a.canonicalId).scenes || []).length === 1, 'S2 A whiteboard starter scene present');

/* ---- S3 — renaming A does not affect B ---- */
const renameRes = S.renameProject(a.canonicalId, 'Alpha Lesson — Renamed');
check(renameRes.ok === true, 'S3 rename A ok');
check(S.getProject(a.canonicalId).name === 'Alpha Lesson — Renamed', 'S3 A carries the new name');
check(S.getProject(b.canonicalId).name === 'Beta Essay — Compound Interest', 'S3 B unchanged by A rename');

/* ---- S4 — editing A's production state does not mutate B ---- */
const editRes = S.mutateProductionState(a.canonicalId, function (st) {
  st.scenes = (st.scenes || []).concat({ id: 'scene-2', title: 'Added by proof', durationMs: 5000, bg: '#0B0D12', accent: '#7568F5', objects: [], narration: '' });
  st.stageStates.brief = 'approved';
});
check(editRes !== null, 'S4 mutate A ok');
check((S.productionStateFor(a.canonicalId).scenes || []).length === 2, 'S4 A scene edit persisted');
check(S.productionStateFor(a.canonicalId).stageStates.brief === 'approved', 'S4 A stage state persisted');
check((S.productionStateFor(b.canonicalId).scenes || []).length === 0, 'S4 B production state untouched');

/* ---- S5 — duplicate / archive / restore ---- */
const dup = S.duplicateProject(a.canonicalId);
check(dup.ok === true && dup.canonicalId !== a.canonicalId, 'S5 duplicate mints a NEW canonical identity');
check(String(S.getProject(dup.canonicalId).name).endsWith(' (Copy)'), 'S5 duplicate title convention');
check((S.productionStateFor(dup.canonicalId).scenes || []).length === 2, 'S5 duplicate copies the per-production state');
check(S.archiveProject(b.canonicalId).ok === true, 'S5 archive B ok');
check(S.getProject(b.canonicalId).status === 'archived', 'S5 B archived');
check(S.restoreProject(b.canonicalId).ok === true, 'S5 restore B ok');
check(S.getProject(b.canonicalId).status === 'active', 'S5 B restored');

/* ---- S6 — deletion dependency rules without damaging siblings ---- */
const del = S.deleteProject(a.canonicalId);
check(del.ok === true, 'S6 delete A (no active jobs) ok');
check(S.getProject(a.canonicalId) === null, 'S6 A gone');
check(S.productionStateFor(a.canonicalId) === null, 'S6 A production-state entry removed (no dangling reference)');
check(S.getProject(b.canonicalId) !== null, 'S6 B intact after A deletion');
check(S.getProject(dup.canonicalId) !== null, 'S6 duplicate intact after A deletion');
check(S.deleteProject('user:ghost').ok === false, 'S6 unknown → explicit unknown-project refusal');
check(S.deleteProject('library:p01').error === 'fixture-project', 'S6 fixture → read-only refusal');

/* ---- S7 — active render job blocks deletion until force ---- */
const c = S.createProject({ lane: 'graphics2d', title: 'Gamma Motion Pack' });
const payload = JSON.parse(storage._raw.get(STATE_KEY));
payload.renderJobs.push({ id: 'rT1', projectId: c.canonicalId, revision: 'v1', resolution: '1920×1080', aspect: '16:9', fps: 30, format: 'mp4', state: 'queued', progress: 0, stage: 'Waiting for render slot', startedAt: '—', eta: 'queued', size: '—' });
storage._raw.set(STATE_KEY, JSON.stringify(payload));
S = makeHarness(storage);
const blocked = S.deleteProject(c.canonicalId);
check(blocked.ok === false && blocked.error === 'active-render-jobs', 'S7 active job blocks deletion');
const forced = S.deleteProject(c.canonicalId, { force: true });
check(forced.ok === true && forced.cancelledJobs === 1, 'S7 forced delete cancels the job and removes the project');
check(S.renderJob('rT1').state === 'cancelled', 'S7 the job reads back cancelled');
check(S.getProject(b.canonicalId) !== null, 'S7 B still intact after the forced deletion');

/* ---- S8 — v1 → v2 deterministic migration (pending slot → first user project) ---- */
const storageV1 = makeStorage();
storageV1.setItem('ibismuh-ux02-pending-draft', JSON.stringify({ lane: 'story', project: 'p_legacy01', title: 'Legacy Pending Story', createdAt: '2026-12-01T09:00:00.000Z' }));
storageV1.setItem(STATE_KEY, JSON.stringify({ renderJobs: [{ id: 'rM', projectId: 'shared:p1', revision: 'v9', resolution: '1920×1080', aspect: '16:9', fps: 24, format: 'mp4', state: 'completed', progress: 1, stage: 'Finalized', startedAt: '—', eta: 'done', size: '1 MB' }], notifications: [], settings: {} }));
S = makeHarness(storageV1);
const migrated = S.listProjects();
check(migrated.length === 1 && migrated[0].id === 'p_legacy01' && migrated[0].laneId === 'story' && migrated[0].title === 'Legacy Pending Story', 'S8 v1 pending slot migrates deterministically (identity/lane/title preserved)');
check(S.resolveProjectIdentity('draft:p_legacy01').exists === true, 'S8 legacy draft: canonical form resolves through the store');
check(S.resolveProjectIdentity('p_legacy01').exists === true, 'S8 legacy bare p_* form resolves through the store');
const persistedV2 = JSON.parse(storageV1.getItem(STATE_KEY));
check(persistedV2.schemaVersion === 2 && Array.isArray(persistedV2.userProjects) && persistedV2.userProjects.length === 1, 'S8 persisted payload upgraded to schema v2');
check(persistedV2.renderJobs.length === 1 && persistedV2.renderJobs[0].id === 'rM', 'S8 healthy v1 collections carried over unchanged');

/* ---- S9 — malformed storage + duplicate/invalid records ---- */
const storageBad = makeStorage();
storageBad.setItem(STATE_KEY, '{not json');
storageBad.setItem('ibismuh-ux02-pending-draft', JSON.stringify({ lane: 'podcast', project: 'p_bad01', title: 'Recovered Draft', createdAt: '2026-12-02T09:00:00.000Z' }));
S = makeHarness(storageBad);
const recovered = S.listProjects();
check(recovered.length === 1 && recovered[0].title === 'Recovered Draft', 'S9 malformed blob → in-memory only; the pending draft still imports (non-destructive)');
const storageDupe = makeStorage();
storageDupe.setItem(STATE_KEY, JSON.stringify({
  schemaVersion: 2, renderJobs: [], notifications: [], settings: {},
  userProjects: [
    { id: 'p_dup1', lane: 'whiteboard', title: 'Dup One', createdAt: '2026-12-03T09:00:00.000Z' },
    { id: 'p_dup1', lane: 'classic', title: 'Dup Impostor', createdAt: '2026-12-03T09:05:00.000Z' },
    { id: 'p_bad', lane: 'not-a-lane', title: 'Bad Lane', createdAt: '2026-12-03T09:06:00.000Z' }
  ],
  productionStates: {}
}));
S = makeHarness(storageDupe);
const deduped = S.listProjects();
check(deduped.length === 1 && deduped[0].title === 'Dup One', 'S9 duplicate identity dropped, invalid-lane record dropped, healthy record kept');
check(S.createProject({ lane: 'nope', title: 'X' }).ok === false, 'S9 createProject refuses an invalid lane');

console.log('UX-02-FI-R3 WP2 — persistent production-store lifecycle proof');
console.log('checks: ' + checks + ' | failures: ' + failures.length);
if (failures.length) {
  failures.forEach((f) => console.log('  FAIL: ' + f));
  process.exit(1);
}
console.log('ALL STORE LIFECYCLE CHECKS HOLD');
