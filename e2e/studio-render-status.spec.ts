import { expect, test, request as apiRequest, type APIRequestContext } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

// PERF01B — real browser and authenticated routes, synthetic local render
// state only. No render/worker/provider dispatch. The account is deleted at
// the end and the fixture refuses a deployed/non-SQLite data source.
const run = randomUUID().slice(0, 8);
const password = "perf01b-fixture-123";
const title = `PERF01B status probe ${run}`;
const cookies: string[] = [];

async function register(request: APIRequestContext, suffix: string): Promise<string> {
  const response = await request.post("/api/auth/register", { data: { name: "Status fixture", email: `perf01b-${suffix}-${run}@ibismuh.test`, password } });
  expect(response.status()).toBe(201);
  const cookie = (response.headers()["set-cookie"] ?? "").split(";")[0];
  expect(cookie).toMatch(/^ibismuh_session=/);
  cookies.push(cookie);
  const body = await response.json();
  if (body.verification?.url) {
    const verify = new URL(body.verification.url, "http://localhost");
    await request.get(verify.pathname + verify.search, { maxRedirects: 0 });
  }
  return cookie;
}

async function localDb(baseURL: string | undefined) {
  if (!baseURL || !["127.0.0.1", "localhost"].includes(new URL(baseURL).hostname)) throw new Error("PERF01B proof requires local isolated server");
  const env = await readFile(".env", "utf8").catch(() => "");
  const sqlite = env.match(/^DATABASE_URL\s*=\s*"?([^"\r\n]+)"?$/m)?.[1];
  if (!process.env.DATABASE_URL && sqlite) process.env.DATABASE_URL = sqlite;
  if (!process.env.DATABASE_URL?.startsWith("file:")) throw new Error("PERF01B proof refuses non-local database");
  return (await import("../src/lib/db")).db;
}

test.afterAll(async ({ request }) => {
  for (const cookie of cookies) await request.post("/api/account/delete", { headers: { cookie }, data: { confirm: "DELETE" } });
});

test("lean authenticated route is bounded and tenant-scoped without a browser", async ({ request, baseURL }) => {
  const db = await localDb(baseURL);
  const other = await apiRequest.newContext({ baseURL });
  try {
    const owner = await register(request, "route-owner");
    const created = await request.post("/api/projects", { headers: { cookie: owner }, data: { lane: "story", title: `${title} route`, topic: "Local route fixture" } });
    expect(created.status()).toBe(201);
    const id = (await created.json()).project.id as string;
    const path = `/api/projects/${id}/render-status`;
    expect((await other.get(path)).status()).toBe(401);
    const foreign = await register(other, "route-neighbor");
    const forbidden = await other.get(path, { headers: { cookie: foreign } });
    expect(forbidden.status()).toBe(404);
    expect(forbidden.headers()["cache-control"]).toContain("no-store");
    const empty = await request.get(path, { headers: { cookie: owner } });
    expect(empty.status()).toBe(200);
    expect((await empty.json()).job).toBeNull();
    const project = await db.studioProject.findUniqueOrThrow({ where: { id } });
    const job = await db.renderJob.create({ data: { projectId: id, organizationId: project.organizationId, kind: "render", state: "running", stage: "scene-render", progress: 0.5, label: "Fixture", startedAt: new Date(), stagesJson: "[{}]", eventsJson: "[{}]" } });
    const status = await request.get(path, { headers: { cookie: owner } });
    expect(status.status()).toBe(200);
    expect(status.headers()["cache-control"]).toContain("private");
    expect(status.headers()["cache-control"]).toContain("no-store");
    const body = await status.json();
    expect(body.job.id).toBe(job.id);
    expect(body.job.progress).toBe(0.5);
    expect(Object.keys(body).sort()).toEqual(["job", "projectId", "projectUpdatedAt", "revisionId"]);
    expect(Object.keys(body.job).sort()).toEqual(["cancelRequested", "createdAt", "endedAt", "failureClass", "failureDetail", "id", "label", "progress", "retryCount", "stage", "startedAt", "state", "updatedAt"].sort());
    expect(JSON.stringify(body).length).toBeLessThan(2000);
    await db.renderJob.update({ where: { id: job.id }, data: { state: "cancelled", endedAt: new Date() } });
    const terminal = await request.get(path, { headers: { cookie: owner } });
    expect((await terminal.json()).job.state).toBe("cancelled");
    console.log(`PERF01B route evidence own/anon/foreign 200/401/404; lean ${Buffer.byteLength(JSON.stringify(body))} bytes; exact fields, no-store, terminal read.`);
  } finally { await other.dispose(); }
});

test("Story active reads are lean, tenant-scoped, backed off, and stop only after terminal canonical refresh", async ({ page, request, baseURL }) => {
  const db = await localDb(baseURL);
  const owner = await register(page.request, "owner");
  const made = await page.request.post("/api/projects", { headers: { cookie: owner }, data: { lane: "story", title, topic: "A synthetic local status probe" } });
  expect(made.status()).toBe(201);
  const id = (await made.json()).project.id as string;
  const url = `/api/projects/${id}`;
  const statusUrl = `${url}/render-status`;
  const anonymous = await request.get(statusUrl);
  expect(anonymous.status()).toBe(401);
  const other = await register(request, "neighbor");
  const foreign = await request.get(statusUrl, { headers: { cookie: other } });
  expect(foreign.status()).toBe(404);
  expect(foreign.headers()["cache-control"]).toContain("no-store");
  const idle = await page.request.get(statusUrl, { headers: { cookie: owner } });
  expect(idle.status()).toBe(200);
  expect((await idle.json()).job).toBeNull();
  // Only local route-generated IDs are used. This job is a status fixture,
  // not another render implementation and will never invoke a provider.
  const project = await db.studioProject.findUniqueOrThrow({ where: { id } });
  const job = await db.renderJob.create({ data: { projectId: id, organizationId: project.organizationId, kind: "render", state: "running", stage: "scene-render", progress: 0.1, label: "Fixture started", startedAt: new Date() } });
  const lean = await page.request.get(statusUrl, { headers: { cookie: owner } });
  expect(lean.status()).toBe(200);
  expect(lean.headers()["cache-control"]).toContain("private");
  expect(lean.headers()["cache-control"]).toContain("no-store");
  const leanBody = await lean.json();
  expect(Object.keys(leanBody).sort()).toEqual(["job", "projectId", "projectUpdatedAt", "revisionId"]);
  expect(Object.keys(leanBody.job).sort()).toEqual(["cancelRequested", "createdAt", "endedAt", "failureClass", "failureDetail", "id", "label", "progress", "retryCount", "stage", "startedAt", "state", "updatedAt"].sort());
  expect(JSON.stringify(leanBody).length).toBeLessThan(2000);
  const full = await page.request.get(url, { headers: { cookie: owner } });
  expect((await full.json()).job.id).toBe(job.id);
  let fullReads = 0;
  let leanReads = 0;
  const statusTimes: number[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") return;
    const p = new URL(r.url()).pathname;
    if (p === url) fullReads++;
    if (p === statusUrl) { leanReads++; statusTimes.push(Date.now()); }
  });
  // One local simulated limiter response verifies the client's Retry-After
  // behavior without weakening or hammering the server's actual limiter.
  let limited = false;
  await page.route(`**${statusUrl}`, async (route) => {
    if (!limited) { limited = true; await route.fulfill({ status: 429, contentType: "application/json", headers: { "Retry-After": "2" }, body: JSON.stringify({ error: "fixture rate limit" }) }); }
    else await route.continue();
  });
  await page.goto("/studio");
  await expect(page.getByLabel(`Open project ${title}`)).toBeVisible({ timeout: 60_000 });
  await page.getByLabel(`Open project ${title}`).click();
  await page.getByRole("tab", { name: "Pipeline" }).click();
  await expect(page.getByText("10%", { exact: true })).toBeVisible();
  await expect.poll(() => leanReads, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  expect(statusTimes[1] - statusTimes[0]).toBeGreaterThanOrEqual(1900);
  const beforeProgress = fullReads;
  const firstLeanCount = leanReads;
  await db.renderJob.update({ where: { id: job.id }, data: { progress: 0.55, label: "Fixture progress" } });
  await expect(page.getByText("55%", { exact: true })).toBeVisible();
  await expect.poll(() => leanReads, { timeout: 10_000 }).toBeGreaterThanOrEqual(firstLeanCount + 2);
  expect(fullReads, "same-stage progress must not poll full project").toBe(beforeProgress);
  await db.renderJob.update({ where: { id: job.id }, data: { stage: "audio-mix", progress: 0.7, label: "Fixture stage change" } });
  await expect.poll(() => fullReads).toBeGreaterThan(beforeProgress);
  await expect(page.getByText("70%", { exact: true })).toBeVisible();
  const beforeTerminal = fullReads;
  await db.renderJob.update({ where: { id: job.id }, data: { state: "cancelled", failureClass: "user-cancelled", label: "Fixture cancelled", endedAt: new Date() } });
  await expect(page.getByLabel("Job state machine").getByText("cancelled", { exact: false })).toBeVisible();
  expect(fullReads).toBeGreaterThan(beforeTerminal);
  const idleLeanReads = leanReads;
  const idleFullReads = fullReads;
  await page.waitForTimeout(3500);
  expect(leanReads, "canonical terminal state stops lean polling").toBe(idleLeanReads);
  expect(fullReads, "idle project does not resume full polling").toBe(idleFullReads);
  console.log(`PERF01B status evidence: ${fullReads} browser full-state reads (initial + transitions), ${leanReads} lean reads; 429 gap ${statusTimes[1] - statusTimes[0]}ms; idle 3500ms no polls; own/anon/foreign 200/401/404`);
});
