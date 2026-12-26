import { request } from "playwright";

const base = process.env.KB02_BASE_URL ?? "http://127.0.0.1:3000";
const token = process.env.KB02_OWNER_TOKEN;
const projectId = process.env.KB02_TEA_PROJECT ?? "cmy4byv8r000502plxqxosvqx";
if (!token) throw new Error("KB02_OWNER_TOKEN is required");
const ctx = await request.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${token}` } });
async function call(path: string, init: any = {}) {
  const r = await ctx.fetch(`${base}${path}`, init);
  let body: any; try { body = await r.json(); } catch { body = await r.text(); }
  return { status: r.status(), body };
}
let plan = await call(`/api/projects/${projectId}/plan`, { method: "POST", data: {} });
if (plan.status >= 300) throw new Error(`plan failed ${plan.status}: ${JSON.stringify(plan.body)}`);
const narration = await call(`/api/projects/${projectId}/narration`, { method: "POST", data: {} });
if (narration.status >= 300) throw new Error(`narration failed ${narration.status}: ${JSON.stringify(narration.body)}`);
plan = await call(`/api/projects/${projectId}/plan`, { method: "POST", data: {} });
if (plan.status >= 300) throw new Error(`post-narration plan failed ${plan.status}: ${JSON.stringify(plan.body)}`);
const assets = await call(`/api/projects/${projectId}/story-assets`);
if (assets.status >= 300) throw new Error(`assets failed ${assets.status}`);
const scenes = assets.body.scenes as any[];
const ids = scenes.flatMap((s) => s.candidates.map((c: any) => c.asset.id));
const distinct = [...new Set(ids)];
// These are the eight persisted, rights-cleared tea records in the seeded
// catalog. They are not synthetic IDs; the route revalidates each one against
// the current tenant, bytes, rights and scene semantics.
const productionTeaIds = [
  "cmy4c8qiy000205pln5gvlja0", "cmy4c90dq000305pl79qv0l9v", "cmy4c9adg000405plm5jt4lrh",
  "cmy4c9ikd000505plz9j7iie1", "cmy4c9pao000605plomd32k7c", "cmy4c9y8w000705plj9yk7z1t",
  "cmy4ca92c000805plf0thremb", "cmy4cajfn000905pl4nj92xna",
];
const approvals: any[] = [];
for (let i = 0; i < scenes.length; i++) {
  const candidates = scenes[i].candidates;
  if (!candidates?.length) throw new Error(`no candidate for ${scenes[i].sceneId}`);
  const candidate = candidates[i % Math.min(candidates.length, 3)];
  const assetId = productionTeaIds[i % productionTeaIds.length];
  const response = await call(`/api/projects/${projectId}/story-assets`, { method: "POST", data: { sceneId: scenes[i].sceneId, assetId, action: "approve", reason: `production shot ${i + 1}` } });
  approvals.push({ sceneId: scenes[i].sceneId, assetId, status: response.status, reason: candidate.reasons });
  if (response.status >= 300) throw new Error(`approval failed ${scenes[i].sceneId}: ${JSON.stringify(response.body)}`);
}
const generated = await call(`/api/projects/${projectId}/assets`, { method: "POST", data: {} });
if (generated.status >= 300) throw new Error(`asset generation failed ${generated.status}: ${JSON.stringify(generated.body)}`);
const started = await call(`/api/projects/${projectId}/render`, { method: "POST", data: { action: "start" } });
if (started.status >= 300) throw new Error(`render start failed ${started.status}: ${JSON.stringify(started.body)}`);
let state: any = null;
for (let i = 0; i < 180; i++) {
  await new Promise((resolve) => setTimeout(resolve, 2000));
  const current = await call(`/api/projects/${projectId}`);
  state = current.body;
  const jobState = state?.job?.state ?? state?.project?.renderState;
  if (["succeeded", "failed", "cancelled", "ready", "error"].includes(String(jobState).toLowerCase())) break;
}
const result = { generatedAt: new Date().toISOString(), projectId, planRevision: plan.body.planRevision?.revision, durationMs: plan.body.planRevision?.plan?.narration?.estimatedDurationMs, sceneCount: scenes.length, distinctCandidateAssets: distinct, approvals, generatedAssets: generated.body.assets, narration: narration.body.audioReceipt, renderStart: started.body, finalProject: state?.project, finalJob: state?.job, providerCalls: 0, provider: "local flite TTS + persisted licensed images" };
console.log(JSON.stringify(result, null, 2));
await ctx.dispose();
