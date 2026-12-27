import { request } from "playwright";
import { db } from "@/lib/db";
import { createSessionRecord, createSessionToken } from "@/lib/ibismuh/tenant";

const base = process.env.KB02_BASE_URL ?? "http://127.0.0.1:3000";
const ownerToken = process.env.KB02_OWNER_TOKEN;
const teaProject = process.env.KB02_TEA_PROJECT ?? "cmy4byv8r000502plxqxosvqx";
const tradeProject = process.env.KB02_TRADE_PROJECT ?? "cmy4byv83000302plpbautt0r";
if (!ownerToken) throw new Error("KB02_OWNER_TOKEN is required");

const context = await request.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${ownerToken}` } });
const evidence: Record<string, unknown> = { startedAt: new Date().toISOString(), base, workflow: "Studio Story editor via Playwright request context" };

async function api(path: string, init: Parameters<typeof context.fetch>[1] = {}) {
  const response = await context.fetch(`${base}${path}`, init);
  let body: unknown = null;
  try { body = await response.json(); } catch { body = await response.text(); }
  return { status: response.status(), body };
}
function candidates(body: any, scene: string) { return body.scenes.find((s: any) => s.sceneId === scene)?.candidates ?? []; }

const plan = await api(`/api/projects/${teaProject}/plan`, { method: "POST", data: {} });
const assets = await api(`/api/projects/${teaProject}/story-assets`);
if (plan.status >= 300 || assets.status >= 300) throw new Error(`plan/assets failed: ${plan.status}/${assets.status}`);
const scenes = (assets.body as any).scenes as any[];
evidence.plan = { status: plan.status, revision: (plan.body as any).planRevision?.revision, durationMs: (plan.body as any).planRevision?.plan?.narration?.estimatedDurationMs, sceneCount: scenes.length };
evidence.previewChecks = scenes.map((s) => ({ sceneId: s.sceneId, previewUrls: (s.candidates ?? []).map((c: any) => c.previewUrl), reasons: (s.candidates ?? []).map((c: any) => c.reasons) }));

const first = candidates(assets.body, "s1");
const second = candidates(assets.body, "s2");
if (first.length < 2 || second.length < 1) throw new Error("pilot catalog did not return enough candidates");
const select = await api(`/api/projects/${teaProject}/story-assets`, { method: "POST", data: { sceneId: "s1", assetId: first[0].asset.id, action: "select" } });
const replace = await api(`/api/projects/${teaProject}/story-assets`, { method: "POST", data: { sceneId: "s1", assetId: first[1].asset.id, action: "replace", reason: "detail shot" } });
const decline = await api(`/api/projects/${teaProject}/story-assets`, { method: "POST", data: { sceneId: "s2", action: "decline", reason: "no suitable close detail" } });
const approve = await api(`/api/projects/${teaProject}/story-assets`, { method: "POST", data: { sceneId: "s1", assetId: first[1].asset.id, action: "approve" } });
const reloaded = await api(`/api/projects/${teaProject}/story-assets`);
const restored = (reloaded.body as any).scenes?.find((s: any) => s.sceneId === "s1")?.selection;
evidence.decisions = { select: select.status, replace: replace.status, decline: decline.status, approve: approve.status, restoredAfterReload: restored?.status === "approved" && restored?.assetId === first[1].asset.id, restored };

const reuse = await api(`/api/projects/${tradeProject}/story-assets`);
const tradeScene = (reuse.body as any).scenes?.[0];
const sharedCandidate = tradeScene?.candidates?.find((c: any) => c.asset.id === first[1].asset.id) ?? tradeScene?.candidates?.[0];
const reuseDecision = sharedCandidate ? await api(`/api/projects/${tradeProject}/story-assets`, { method: "POST", data: { sceneId: tradeScene.sceneId, assetId: sharedCandidate.asset.id, action: "approve" } }) : { status: 404, body: null };
evidence.crossProjectReuse = { listStatus: reuse.status, approvalStatus: reuseDecision.status, assetId: sharedCandidate?.asset.id ?? null };

const missing = await api(`/api/projects/${teaProject}/story-assets`, { method: "POST", data: { sceneId: "s3", assetId: "missing-asset", action: "approve" } });
evidence.missingAssetRefused = missing.status >= 400;

const stalePatch = await api(`/api/projects/${teaProject}`, { method: "PATCH", data: { brief: { topic: "making tea revision" } } });
const stale = await api(`/api/projects/${teaProject}/story-assets`, { method: "POST", data: { sceneId: "s1", assetId: first[1].asset.id, action: "approve" } });
evidence.staleApproval = { editStatus: stalePatch.status, decisionStatus: stale.status, refused: stale.status >= 400 };

const otherOrg = await db.organization.upsert({ where: { slug: "kb02-other-tenant" }, update: {}, create: { name: "KB02 Other Tenant", slug: "kb02-other-tenant" } });
const otherUser = await db.user.upsert({ where: { email: "kb02-other-tenant@local.test" }, update: {}, create: { email: "kb02-other-tenant@local.test", passwordHash: "fixture-only", name: "Other Tenant" } });
await db.membership.upsert({ where: { userId_organizationId: { userId: otherUser.id, organizationId: otherOrg.id } }, update: {}, create: { userId: otherUser.id, organizationId: otherOrg.id, role: "owner" } });
const otherSession = await createSessionRecord({ userId: otherUser.id, organizationId: otherOrg.id, userAgent: "kb02-playwright" });
const otherToken = await createSessionToken(otherUser.id, otherSession.id);
const otherContext = await request.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${otherToken}` } });
const foreign = await otherContext.get(`${base}/api/projects/${teaProject}/story-assets`);
evidence.crossTenant = { status: foreign.status(), refused: foreign.status() >= 400 };
await otherContext.dispose();

evidence.browserPage = { transport: "Playwright APIRequestContext", route: "/api/projects/:id/story-assets", uiChromiumUnavailable: true };
evidence.finishedAt = new Date().toISOString();
console.log(JSON.stringify(evidence, null, 2));
await context.dispose();
