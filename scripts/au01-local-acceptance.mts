// Explicit local fixture proof: two real Story editor exports of the same plan.
// Caller owns a dedicated local SQLite server, local approved voice and original bed.
import assert from "node:assert/strict";
import type { MusicTrack } from "@prisma/client";
import { chromium, request } from "playwright";
import { readFile, writeFile, mkdir, appendFile, truncate } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { execFileSync } from "node:child_process";
const base = process.env.AU01_BASE_URL ?? "http://127.0.0.1:3105", out = process.env.AU01_EVIDENCE_DIR, bed = process.env.AU01_ORIGINAL_BED, chrome = process.env.AU01_CHROME;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || !out || !bed || !chrome || process.env.NODE_ENV === "production")
    throw Error("literal loopback, explicit local fixture paths and Chromium required");
for (const line of (await readFile(".env", "utf8")).split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]])
        process.env[m[1]] = m[2].replace(/^"|"$/g, "");
}
if (!process.env.DATABASE_URL?.startsWith("file:") || process.env.IBISMUH_STUDIO_STORAGE_DRIVER && process.env.IBISMUH_STUDIO_STORAGE_DRIVER !== "local")
    throw Error("local SQLite and local storage only");
await mkdir(out, { recursive: true });
const { db } = await import("../src/lib/db");
const storage = await import("../src/lib/ibismuh/storage");
const { measureLoudness } = await import("../src/lib/ibismuh/audiomix");
const hash = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const voice = process.env.AU01_VOICE ?? "piper:en_US-joe-medium";
const evidence: Record<string, unknown> = { startedAt: new Date().toISOString(), scope: "isolated original score + repository-owned visual fixtures; native browser Story workflow; not a publish-ready documentary", providerSpend: 0, voice };
const save = () => writeFile(path.join(out, "acceptance.json"), JSON.stringify(evidence, null, 2));
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--disable-software-rasterizer", "--no-zygote"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, acceptDownloads: true });
const req = page.request;
const other = await request.newContext();
const token = Date.now().toString(36), email = `au01-${token}@ibismuh.test`, otherEmail = `au01-other-${token}@ibismuh.test`, password = randomBytes(20).toString("hex");
async function json(method: string, url: string, data?: unknown, want?: number, r = req) { const res = await r.fetch(base + url, { method, data, timeout: 240000 }); const body = await res.json().catch(() => ({})); if (want !== undefined ? res.status() !== want : !res.ok())
    throw Error(`${method} ${url} ${res.status()} ${JSON.stringify(body).slice(0, 400)}`); return body; }
async function register(addr: string, r = req) { const registered = await json("POST", "/api/auth/register", { name: "AU01 local fixture", email: addr, password }, 201, r); if (registered.verification?.url)
    await r.get(new URL(registered.verification.url, base).href, { maxRedirects: 0 }); return (await db.user.findUnique({ where: { email: addr }, include: { memberships: true } }))?.memberships[0]?.organizationId; }
let title = `AU01 tea audio ${token}`;
const resuming=process.env.AU01_RESUME==="1";
let org:string,trackRow:MusicTrack,trackFile:string,id:string,route:string;
const stories = [{ narration: "A pot of tea begins with fresh water. Heat the kettle until the water reaches the right temperature, then prepare a clean cup.", visualIntent: "tea kettle boiling water" }, { narration: "Add tea leaves to the pot. Pour over the hot water, allow the leaves to steep, then pour the tea into the cup and enjoy.", visualIntent: "tea leaves brewing pouring" }];
try {
    if (resuming) {
      const prior=JSON.parse(await readFile(path.join(out,"acceptance.json"),"utf8"));
      assert.ok(prior.cleanJob?.artifact?.sha256 && prior.projectId && prior.tenantAndPolicyRefusal);
      assert.equal(hash(await readFile(path.join(out,"narration-only.mp4"))),prior.cleanJob.artifact.sha256);
      const fixture=await db.studioProject.findUniqueOrThrow({where:{id:prior.projectId}});
      assert.ok(fixture.title.startsWith("AU01 tea audio ") && fixture.voice===voice);
      org=fixture.organizationId;id=fixture.id;title=fixture.title;route=`/api/projects/${id}`;
      const member=await db.membership.findFirst({where:{organizationId:org},include:{user:true}});
      assert.ok(member?.user.email.startsWith("au01-")&&member.user.email.endsWith("@ibismuh.test"));
      const {hashPassword}=await import("../src/lib/ibismuh/tenant");
      await db.user.update({where:{id:member.user.id},data:{passwordHash:await hashPassword(password)}});
      await json("POST","/api/auth/login",{email:member.user.email,password});
      trackRow=await db.musicTrack.findFirstOrThrow({where:{organizationId:org,name:"AU01 original warm bed"}});
      trackFile=await storage.materialize(trackRow.filePath);
      assert.equal(hash(await readFile(trackFile)),trackRow.storageFingerprint);
      const ready=await json("GET",route);assert.equal(ready.job.id,prior.cleanJob.id);assert.equal(ready.job.artifact.sha256,prior.cleanJob.artifact.sha256);assert.equal(ready.planRevision.plan.fingerprint,prior.before.plan);assert.equal(ready.audioReceipt.sourceHash,prior.before.audio);
      Object.assign(evidence,prior,{resumedAt:new Date().toISOString(),resumeReason:"same fictional clean job after safe narration storage path repair; verified previous bytes/plan/receipt, fresh authenticated session"});delete evidence.failure;
    } else {
    const registeredOrg = await register(email), otherOrg = await register(otherEmail, other);
    assert.ok(registeredOrg && otherOrg && registeredOrg !== otherOrg);org=registeredOrg;
    assert.equal(await db.providerCredential.count(), 0);
    const upload = await req.post(base + "/api/music", { multipart: { file: { name: "au01-original-bed.wav", mimeType: "audio/wav", buffer: await readFile(bed) }, name: "AU01 original warm bed", licenseType: "Original owner-authorized test score", licenseEvidence: "Original score prepared for this owner's Studio sound comparison; no third-party recording or sample. Local fixture only.", commercialUse: "true", attributionRequired: "false", territory: "*", moods: "calm,informative,documentary" }, timeout: 240000 });
    if (!upload.ok())
        throw Error(`original track ingestion failed ${upload.status()} ${await upload.text()}`);
    const track = (await upload.json()).track;
    assert.ok(track.id);
    trackRow = await db.musicTrack.findUniqueOrThrow({ where: { id: track.id } });
    assert.equal(trackRow.organizationId, org);
    assert.ok(trackRow.storageFingerprint);
    trackFile = await storage.materialize(trackRow.filePath);
    assert.equal(hash(await readFile(trackFile)), trackRow.storageFingerprint);
    evidence.musicSource = { sourceSha256: hash(await readFile(bed)), storedSha256: trackRow.storageFingerprint, licenseType: trackRow.licenseType, trackName: track.name, bytes: trackRow.fileSizeBytes };
    // Real stored repository-owned fixtures, not photographic-storytelling claims.
    for (let i = 1; i <= 2; i++) {
        const bytes = await readFile(`scripts/golden/story/thumbs/story-0${i}.png`), checksum = hash(bytes), key = `au01/${token}/scene-${i}.png`;
        await storage.put(key, bytes, { system: true });
        await db.mediaAsset.create({ data: { organizationId: org, videoId: null, kind: "image", sourceKind: "stock", provider: "fixture", providerAssetId: `${token}-${i}`, sourcePageUrl: "https://github.com/ibis01/ibismuh-studio", storageKey: key, contentHash: checksum, bytes: bytes.length, width: 1920, height: 1080, licenseLabel: "CC0-1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", attributionRequired: false, attributionText: "Repository-owned synthetic golden test fixture; no external stock.", rightsStatus: "approved", verificationStatus: "pass", verificationJson: JSON.stringify({ fixture: true, checksum, thumbnailKey: key }), requestJson: JSON.stringify({ subject: ["tea", "kettle", "water", "leaves", "pot", "cup"], action: ["heat", "boiling", "pouring", "brewing", "steep", "pour"], focalRegion: "center", thumbnailKey: key, faceStatus: "none" }) } });
    }
    const created = await json("POST", "/api/projects", { lane: "story", title, topic: "Preparing tea with a kettle, water and tea leaves", contentPolicy: "standard", voice, script: stories.map(s => s.narration).join("\n\n"), scenes: stories });
    id = created.project.id; route = `/api/projects/${id}`;
    console.log("AU01 project", id);
    evidence.projectId = id;
    assert.equal((await json("GET", `${route}/music`)).selection.mode, "off");
    await json("GET", `${route}/music`, undefined, 404, other);
    const sensitive = (await json("POST", "/api/projects", { lane: "story", title: `AU01 sensitive ${token}`, topic: "Historical manuscript", contentPolicy: "islamic-history", voice })).project.id;
    assert.equal((await json("GET", `/api/projects/${sensitive}/music`)).policyAllowsMusic, false);
    const controls = { mode: "track", trackId: track.id, volume: .35, fadeInSec: 1.5, fadeOutSec: 2.5, duckIntensity: "standard" };
    await json("PUT", `/api/projects/${sensitive}/music`, controls, 403);
    evidence.tenantAndPolicyRefusal = true;
    await json("POST", `${route}/plan`, {});
    await json("POST", `${route}/narration`, {});
    const planned = await json("GET", route);
    assert.ok(planned.audioReceipt);
    assert.ok(planned.audioReceipt.durationMs < 100000);
    console.log("AU01 narration", planned.audioReceipt.provider, planned.audioReceipt.durationMs);
    evidence.narration = { provider: planned.audioReceipt.provider, model: planned.audioReceipt.model, sourceHash: planned.audioReceipt.sourceHash, durationMs: planned.audioReceipt.durationMs };
    const reviews = await json("GET", `${route}/story-assets`);
    for (const s of reviews.scenes) {
        const candidate = s.match.candidates[0];
        assert.ok(candidate, `no fixture candidate ${s.sceneId} ${JSON.stringify(s.match).slice(0, 300)}`);
        await json("POST", `${route}/story-assets`, { action: "approve", sceneId: s.sceneId, assetId: candidate.asset.id });
    }
    await json("POST", `${route}/assets`, {});
    const before = await json("GET", route);
    evidence.before = { plan: before.planRevision.plan.fingerprint, assets: before.assets.map((a: {
            contentHash: string;
        }) => a.contentHash), audio: before.audioReceipt.sourceHash };
    }
    await page.goto(base + "/studio", { timeout: 120000 });
    await page.getByLabel(`Open project ${title}`).click({ timeout: 60000 });
    await page.getByRole("tab", { name: "Pipeline" }).click();
    await page.getByLabel("Burn visible captions into MP4").check();
    async function render(name: string) { const submitted=page.waitForResponse(r=>r.url().endsWith(`${route}/render`)&&r.request().method()==="POST");await page.getByLabel("Start render").click();const accepted=await submitted;if(!accepted.ok())throw Error(`native render refused: ${accepted.status()} ${await accepted.text()}`);const jobId=(await accepted.json()).job.id;let ready; for (let i = 0; i < 120; i++) {
        const s = await json("GET", route);
        if (s.job?.id===jobId && s.job.state === "ready" && s.job.artifact) {
            ready = s.job;
            break;
        }
        if (s.job?.id===jobId && ["failed", "quality-failure", "retryable-failure", "needs-repair", "cancelled"].includes(s.job.state))
            throw Error(`render failure ${s.job.failureDetail}`);
        await new Promise(r => setTimeout(r, 2500));
    } assert.ok(ready); const link = page.getByLabel("Download the validated render artifact"); await link.waitFor({ timeout: 60000 }); const dl = page.waitForEvent("download"); await link.click(); await (await dl).saveAs(path.join(out, `${name}.mp4`));assert.equal(hash(await readFile(path.join(out, `${name}.mp4`))),ready.artifact.sha256); const srt = await req.get(base + `${route}/export?part=srt`); assert.ok(srt.ok()); await writeFile(path.join(out, `${name}.srt`), await srt.body()); console.log(`AU01 ${name} rendered`, ready.artifact.sha256); return ready; }
    const clean = resuming ? (evidence.cleanJob as {id:string;musicMixFingerprint:null;artifact:{sha256:string}}) : await render("narration-only");
    assert.equal(clean.musicMixFingerprint, null);
    evidence.cleanJob = clean;
    await save();
    await page.getByLabel("Select music track AU01 original warm bed").check();
    await page.getByLabel("Music volume").fill("0.35");
    const approvalResponse=page.waitForResponse(r=>r.url().endsWith(`${route}/music`)&&r.request().method()==="PUT");
    await page.getByLabel("Save music approval").click();
    const approvedReply=await approvalResponse;if(!approvedReply.ok())throw Error(`native music approval refused ${approvedReply.status()} ${await approvedReply.text()}`);
    await page.locator("[data-sonner-toast]").getByText("Background music approved", { exact: true }).waitFor({ timeout: 60000 });
    const approved = await json("GET", `${route}/music`);
    assert.ok(approved.selection.fingerprint);
    assert.equal(approved.stale, false);
    const fingerprint = approved.selection.fingerprint;
    evidence.approval = approved.selection;
    await page.reload();
    await page.getByLabel(`Open project ${title}`).click({ timeout: 60000 });
    await page.getByRole("tab", { name: "Pipeline" }).click();
    await page.getByLabel("Select music track AU01 original warm bed").waitFor();
    assert.ok(await page.getByLabel("Select music track AU01 original warm bed").isChecked());
    await page.getByLabel("Audition approved narration and background music").click();
    await page.getByLabel("Approved music and narration audition").waitFor({ timeout: 120000 });
    await page.screenshot({ path: path.join(out, "native-music-panel.png"), fullPage: true });
    const sample = await req.get(base + `${route}/music/preview`);
    assert.ok(sample.ok(), `audition failed ${sample.status()}`);
    assert.equal(sample.headers()["x-music-mix-fingerprint"], fingerprint);
    await writeFile(path.join(out, "audition.wav"), await sample.body());
    await page.getByLabel("Burn visible captions into MP4").check();
    const mixed = await render("approved-music");
    assert.notEqual(mixed.id, clean.id);
    assert.equal(mixed.musicMixFingerprint, fingerprint);
    evidence.mixedJob = mixed;
    const after = await json("GET", route);
    assert.deepEqual({ plan: after.planRevision.plan.fingerprint, assets: after.assets.map((a: {
            contentHash: string;
        }) => a.contentHash), audio: after.audioReceipt.sourceHash }, evidence.before);
    const manifest = await json("GET", `${route}/export`);
    assert.equal(manifest.manifest.deliveredMusic.mixFingerprint, fingerprint);
    assert.equal(manifest.manifest.deliveredMusic.trackHash, trackRow.storageFingerprint);
    await writeFile(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
    const a = path.join(out, "narration-only.mp4"), b = path.join(out, "approved-music.mp4");
    const videoHash = (f: string) => execFileSync("ffmpeg", ["-v", "error", "-i", f, "-map", "0:v:0", "-f", "hash", "-hash", "sha256", "-"], { encoding: "utf8" }).trim();
    const aHash = videoHash(a), bHash = videoHash(b);
    assert.equal(aHash, bHash, "decoded visual/caption parity");
    assert.equal(hash(await readFile(path.join(out, "narration-only.srt"))), hash(await readFile(path.join(out, "approved-music.srt"))));
    const m = await measureLoudness(b);
    assert.ok(m && Math.abs(m.integratedLUFS + 16) <= 2 && m.truePeakDBTP <= -1);
    evidence.visualAndCaptionParity = { decodedVideoSha256: aHash, srtSha256: hash(await readFile(path.join(out, "approved-music.srt"))) };
    evidence.deliveryLoudness = m;
    // Compare decoded native audition samples to the delivered audio, accounting for codec determinism tolerance.
    const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", b, "-t", "20", "-f", "s16le", "-ac", "2", "-ar", "48000", "-"], { maxBuffer: 8 * 1024 * 1024 });
    const audition = execFileSync("ffmpeg", ["-v", "error", "-i", path.join(out, "audition.wav"), "-f", "s16le", "-ac", "2", "-ar", "48000", "-"], { maxBuffer: 8 * 1024 * 1024 });
    const n = Math.min(pcm.length, audition.length) / 2;
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < n; i++) {
        const x = pcm.readInt16LE(i * 2), y = audition.readInt16LE(i * 2);
        ab += x * y;
        aa += x * x;
        bb += y * y;
    }
    const corr = ab / Math.sqrt(aa * bb);
    assert.ok(corr > 0.99, `native audition/delivery audio correlation ${corr}`);
    evidence.auditionCorrelation = corr;
    // Altered bytes must fail closed, with original bytes restored immediately.
    const original = await readFile(trackFile);
    try {
        await appendFile(trackFile, Buffer.from([0]));
        const changed = await req.get(base + `${route}/music/preview`);
        assert.equal(changed.status(), 409);
        await json("POST", `${route}/render`, { action: "start", captionMode: "burned" }, 409);
    }
    finally {
        await truncate(trackFile, original.length);
        assert.equal(hash(await readFile(trackFile)), trackRow.storageFingerprint);
    }
    await db.musicTrack.update({ where: { id: trackRow.id }, data: { isActive: false } });
    try {
        await json("POST", `${route}/render`, { action: "start", captionMode: "burned" }, 404);
    }
    finally {
        await db.musicTrack.update({ where: { id: trackRow.id }, data: { isActive: true } });
    }
    // Off persisted, earlier approved artifact remains clearly historical.
    const off = await json("PUT", `${route}/music`, { mode: "off" });
    assert.equal(off.selection.mode, "off");
    assert.equal(off.selection.fingerprint, null);
    evidence.failClosed = { alteredBytes: true, revokedTrack: true, offPersisted: true };
    assert.equal(await db.providerCredential.count(), 0);
    evidence.providerCredentials = 0;
    const usage = await db.usageRecord.findMany({where:{organizationId:org},select:{provider:true,costMicroUsd:true}});assert.ok(usage.every(u=>u.costMicroUsd===0));evidence.usage=usage;
    evidence.passes = true;
    evidence.finishedAt = new Date().toISOString();
    await save();
}
catch (e) {
    evidence.passes = false;
    evidence.failure = String(e);
    await save();
    throw e;
}
finally {
    await other.dispose();
    await browser.close();
    await db.$disconnect();
}
