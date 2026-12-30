import {expect,test,type APIRequestContext} from "@playwright/test";
import {randomBytes,randomUUID} from "node:crypto";
import {blankCommonCreation,type CommonCreationInput} from "../src/lib/ibismuh/common-creation-draft-contract";
import {LANE_CONTRACTS} from "../src/lib/ibismuh/lane-contracts";
import {resolveDatabaseUrl} from "../src/lib/ibismuh/datasource-url.mjs";
const path="/api/videos/creation-draft";
async function register(request:APIRequestContext){const email="draft-r3-"+randomUUID()+"@fixture.test",password=randomBytes(24).toString("hex"),r=await request.post("/api/auth/register",{data:{email,password,name:"Fictional draft account"}});expect(r.status()).toBe(201);const body=await r.json();if(body.verification?.url)await request.get(body.verification.url,{maxRedirects:0});return {email,password};}
async function saved(request:APIRequestContext){const r=await request.get(path);expect(r.ok()).toBe(true);return r.json();}
async function seed(request:APIRequestContext,draft:CommonCreationInput){const old=await saved(request),r=await request.put(path,{data:{action:"save",scopeToken:old.scopeToken,expectedRevision:old.revision,draft}});expect(r.ok(),await r.text()).toBe(true);return r.json();}
const classic=(topic:string,step=4):CommonCreationInput=>({...blankCommonCreation(),topic,pickedType:"classic",format:LANE_CONTRACTS.classic.format,renderMode:LANE_CONTRACTS.classic.renderMode,step});
const deferred=()=>{let release:()=>void=()=>{};const promise=new Promise<void>(resolve=>{release=resolve;});return {promise,release};};
test("Delayed old creation callback cannot write a new account's private draft",async({page,browser,baseURL})=>{
 test.setTimeout(180000);await register(page.request);const aCookies=await page.context().cookies();
 const separate=await browser.newContext({baseURL});await register(separate.request);const bCookie=(await separate.cookies()).filter(c=>c.name==="ibismuh_session");expect(bCookie).toHaveLength(1);
 const original="Fictional A private script topic";await seed(page.request,classic(original));
 const started=deferred(),release=deferred();let simulated=0,unauthorizedDraftWrites=0,switched=false;
 await page.route("**/api/videos",async route=>{if(route.request().method()!=="POST")return route.continue();simulated++;started.release();await release.promise;await route.fulfill({status:201,json:{video:{id:"fixture-only-no-project",status:"scripted"}}});});
 await page.route("**/api/videos/creation-draft",async route=>{if(switched&&route.request().method()==="PUT")unauthorizedDraftWrites++;await route.continue();});
 try{
  await page.goto("/#/create");const status=page.getByLabel("Private common creation draft");await expect(status).toContainText("Saved to your account",{timeout:60000});
  await page.getByRole("button",{name:"Script Only"}).click();await started.promise;
  // Change the real session cookie in the SAME browser while A's simulated
  // create response is held. No actual video API call or provider dispatch.
  await page.context().addCookies(bCookie);switched=true;await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await expect(status).toContainText("Ready",{timeout:60000});expect((await saved(page.request)).revision).toBeNull();
  const returned=page.waitForResponse(r=>r.url().endsWith("/api/videos")&&r.request().method()==="POST");release.release();await returned;
  // Bounded negative observation past the 400ms autosave debounce: no old
  // callback may enqueue a write after B's new authority was established.
  await page.waitForTimeout(1200);expect(unauthorizedDraftWrites).toBe(0);const b=await saved(page.request);expect(b.revision).toBeNull();expect(b.draft).toBeNull();expect(simulated).toBe(1);
  const old=await browser.newContext({baseURL});try{await old.addCookies(aCookies.filter(c=>c.name==="ibismuh_session"));const a=await saved(old.request);expect(a.draft.topic).toBe(original);expect(a.draft.created).toBe(false);}finally{await old.close();}
 }finally{release.release();const cleanup=await browser.newContext({baseURL});try{await cleanup.addCookies(aCookies.filter(c=>c.name==="ibismuh_session"));await cleanup.request.post("/api/account/delete",{data:{confirm:"DELETE"}});}finally{await cleanup.close();await separate.request.post("/api/account/delete",{data:{confirm:"DELETE"}});await separate.close();}}
});
test("Revoked soundtrack receipt clears live fields without losing newer creator text and blocks stale production",async({page})=>{
 test.setTimeout(180000);const actor=await register(page.request);const databaseUrl=resolveDatabaseUrl();if(!databaseUrl.startsWith("file:")||process.env.NODE_ENV==="production")throw Error("disposable SQLite browser fixture required");process.env.DATABASE_URL=databaseUrl;
 const {db}=await import("../src/lib/db"),user=await db.user.findUniqueOrThrow({where:{email:actor.email},include:{memberships:true}}),organizationId=user.memberships[0].organizationId;
 // Metadata-only fictional library fixture; no audio file or generation.
 const track=()=>db.musicTrack.create({data:{organizationId,name:"Fictional metadata-only track",filePath:"fixture-only/never-render.wav",fileSizeBytes:100,durationSec:60,licenseCategory:"org_owned_verified",licenseType:"Fictional fixture rights",licenseEvidence:"Fictional metadata only",commercialUse:true,isActive:true}});
 let production=0;await page.route("**/api/videos",async route=>{if(route.request().method()!=="POST")return route.continue();production++;await route.fulfill({status:409,json:{error:"Fixture refuses production"}});});
 const hold=deferred(),received=deferred();let intercepted=false;
 try{
  const first=await track(),firstDraft=classic("Initial private topic",1);firstDraft.music={...firstDraft.music,enabled:true,trackId:first.id};await seed(page.request,firstDraft);
  await page.goto("/#/create");const status=page.getByLabel("Private common creation draft"),topic=page.getByLabel("Video topic");await expect(topic).toHaveValue("Initial private topic");await expect(status).toContainText("Saved to your account");
  await db.musicTrack.update({where:{id:first.id},data:{isActive:false}});
  await page.route("**/api/videos/creation-draft",async route=>{if(route.request().method()!=="PUT"||intercepted)return route.continue();intercepted=true;const response=await route.fetch();const body=await response.json();expect(response.ok()).toBe(true);expect(body.draft.music.trackId).toBeNull();expect(body.draft.music.enabled).toBe(false);received.release();await hold.promise;await route.fulfill({response});});
  await topic.fill("First edit sent before acknowledgement");await received.promise;await topic.fill("Newer private text survives cleanup");hold.release();
  await expect(status).toContainText("Saved to your account");await expect(topic).toHaveValue("Newer private text survives cleanup");const cleaned=await saved(page.request);expect(cleaned.draft.topic).toBe("Newer private text survives cleanup");expect(cleaned.draft.music.trackId).toBeNull();expect(cleaned.draft.music.enabled).toBe(false);await expect(page.getByRole("button",{name:"Use these reviewed choices"})).toBeVisible();await page.getByRole("button",{name:"Use these reviewed choices"}).click();
  await page.unroute("**/api/videos/creation-draft");
  // Independent pre-submit case: a newly selected, valid saved track is
  // revoked AFTER hydration, with no newer draft edit. The click must recheck
  // actual server metadata and refuse the production POST, not silently fall back.
  const second=await track(),next=classic("Preflight private topic");next.music={...next.music,enabled:true,trackId:second.id};await seed(page.request,next);await page.reload();await expect(status).toContainText("Saved to your account");
  await db.musicTrack.update({where:{id:second.id},data:{isActive:false}});await page.getByRole("button",{name:"Script Only"}).click();await expect(status).toContainText("Current references changed");expect(production).toBe(0);
  await status.getByRole("button",{name:"Review and save cleared choices"}).click();await expect(status).toContainText("Saved to your account");await expect(page.getByRole("button",{name:"Script Only"})).toBeDisabled();await page.getByRole("button",{name:"Use these reviewed choices"}).click();const final=await saved(page.request);expect(final.draft.music.trackId).toBeNull();expect(final.draft.music.enabled).toBe(false);expect(production).toBe(0);
  // Revoke BEFORE hydration: the read returns cleaned input but the old row
  // is not silently rewritten. Explicit durable review/save then acknowledgement.
  const third=await track(),beforeReload=classic("Reloaded revoked source");
  beforeReload.music={...beforeReload.music,enabled:true,trackId:third.id};const previous=await seed(page.request,beforeReload);
  await db.musicTrack.update({where:{id:third.id},data:{isActive:false}});await page.reload();
  await expect(status).toContainText("Current references changed");await expect(page.getByRole("button",{name:"Script Only"})).toBeDisabled();
  expect((await saved(page.request)).revision).toBe(previous.revision);
  await status.getByRole("button",{name:"Review and save cleared choices"}).click();
  await expect(status).toContainText("Saved to your account");const durable=await saved(page.request);
  expect(durable.revision).not.toBe(previous.revision);expect(durable.warning).toBeNull();expect(durable.draft.music.trackId).toBeNull();expect(durable.draft.music.enabled).toBe(false);
  await expect(page.getByRole("button",{name:"Script Only"})).toBeDisabled();
  await page.getByRole("button",{name:"Use these reviewed choices"}).click();
  await expect(page.getByRole("button",{name:"Script Only"})).toBeEnabled();
  await page.unroute("**/api/videos");
  // Simulated provider-bearing production: verify actual clean revision proof
  // rather than dispatch; real server admission independently covered in DB test.
  await page.route("**/api/videos",async route=>{if(route.request().method()!=="POST")return route.continue();production++;expect(route.request().headers()["x-ibismuh-draft-revision"]).toBe(durable.revision);expect(route.request().headers()["x-ibismuh-draft-scope"]).toMatch(/^[a-f0-9]{64}$/);expect(route.request().postDataJSON().musicTrackId).toBeNull();expect(route.request().postDataJSON().musicEnabled).toBe(false);await route.fulfill({status:409,json:{error:"Fixture refuses production"}});});
  await page.getByRole("button",{name:"Script Only"}).click();await expect.poll(()=>production).toBe(1);
 }finally{hold.release();await page.request.post("/api/account/delete",{data:{confirm:"DELETE"}});}
});
