import {expect,test,type Page,type APIRequestContext} from "@playwright/test";
import {randomBytes,randomUUID} from "node:crypto";
const editorial="/api/videos/authored-slides/direction/editorial-review";
const direction="/api/videos/authored-slides/direction";
const script=[
 "A classroom model shows a battery connected to a small lamp through a simple circuit.",
 "A ceramic bowl rests beside a wooden shelf with a paper card and a metal spoon.",
 "The small lamp does not emit light in the disconnected fictional example.",
 "A fictional notebook layout presents a narrow question column beside a large writing space.",
 "A classroom diagram displays a green square beside a blue triangle on a paper card.",
 "A wooden display stand supports a miniature model with a transparent body and a removable screw lid.",
 "A fictional workshop scene features a small wooden bench with a supplied design.",
 "A fictional community garden contains a rectangular plot beside a narrow garden path."
].join(" ");
const deferred=()=>{let release:()=>void=()=>{};const promise=new Promise<void>(resolve=>{release=resolve;});return {promise,release};};
async function register(request:APIRequestContext){
 const email="headline-"+randomUUID()+"@fixture.test",password=randomBytes(24).toString("hex");
 const r=await request.post("/api/auth/register",{data:{name:"Fictional headline fixture",email,password}});
 expect(r.status()).toBe(201);const b=await r.json();if(b.verification?.url)await request.get(b.verification.url,{maxRedirects:0});
}
async function openDraft(page:Page){
 await page.goto("/#/create");
 await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();
 await expect(page.getByLabel("Private authored creation draft")).toContainText("Ready",{timeout:60000});
 await page.getByLabel("Open Creative Director").click();
 await page.getByLabel("Authored deck title").fill("Fictional classroom model");
 await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");
 await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
 await page.getByLabel("Director audience").fill("Students");
 await page.getByLabel("Director source script").fill(script);
 const pending=page.waitForResponse(r=>r.url().endsWith(direction)&&r.request().method()==="POST");
 await page.getByLabel("Draft storyboard direction").click();
 const response=await pending;expect(response.ok()).toBe(true);return (await response.json()).draft;
}
async function review(page:Page,n:number,keep=false){
 const region=page.getByLabel("Headline advice for scene "+n,{exact:true});
 const response=page.waitForResponse(r=>r.url().endsWith(editorial)&&r.request().postDataJSON()?.action==="headline-inspect");
 await region.getByRole("button",{name:"Review headline excerpt"}).click();const r=await response;expect(r.ok()).toBe(true);
 const b=(await r.json()).review;expect(b.review.status).toBe("advisory");const cue=b.review.cues[0];
 if(keep){await region.getByRole("button",{name:"Keep original headline"}).click();await expect(region.getByText("Chosen for Apply:")).toHaveCount(0);}
 else{await region.getByRole("button",{name:"Use this headline"}).first().click();await expect(region).toContainText("Chosen for Apply:");}
 return cue.text as string;
}
async function holdConfirmation(page:Page){
 const started=deferred(),release=deferred(),completed=deferred();let requestBody:unknown,entered=false;
 const handler=async(route:Parameters<Parameters<Page["route"]>[1]>[0])=>{
  const body=route.request().postDataJSON();if(body?.action!=="headline-confirm")return route.continue();
  entered=true;
  try{requestBody=body;const response=await route.fetch();expect(response.ok()).toBe(true);started.release();await release.promise;await route.fulfill({response});}finally{completed.release();}
 };
 await page.route("**"+editorial,handler);
 return {started,release,completed,body:()=>requestBody,clear:async()=>{release.release();if(entered)await completed.promise;await page.unroute("**"+editorial,handler);}};
}
test("Source headline review is opt-in, atomically confirmed, and cannot overwrite newer form edits",async({page})=>{
 test.setTimeout(240000);await register(page.request);
 let forbidden=0,projects=0;
 page.on("request",r=>{const path=new URL(r.url()).pathname;if(r.method()==="POST"&&(path.includes("/direction/model")||path.includes("/groq-qualification")||path.includes("/render")||path.includes("/narration")||path.includes("/music")||path==="/api/videos/authored-slides"))forbidden++;if(r.method()==="POST"&&path==="/api/videos")projects++;});
 let held:Awaited<ReturnType<typeof holdConfirmation>>|undefined;
 try{
  const base=await openDraft(page);expect(base.rows).toHaveLength(8);
  const original=await page.getByLabel("Slide 1 headline").inputValue();
  await review(page,1,true);expect(await page.getByLabel("Slide 1 headline").inputValue()).toBe(original);
  await review(page,1);await page.getByLabel("Lock director scene 1").click();await expect(page.getByLabel("Headline advice for scene 1")).not.toContainText("Chosen for Apply:");
  await page.getByLabel("Lock director scene 1").click();
  const chosen1=await review(page,1),chosen2=await review(page,2);
  await expect(page.getByLabel("Slide 1 headline")).toHaveValue(original);
  const confirm=()=>page.waitForResponse(r=>r.url().endsWith(editorial)&&r.request().postDataJSON()?.action==="headline-confirm");
  // Actual valid server response, held at the browser boundary. New unsaved
  // row input is committed while awaiting confirmation (not mocked server data).
  held=await holdConfirmation(page);
  const returned=confirm();await page.getByLabel("Apply director storyboard").click();await held.started.promise;
  const body=held.body() as {draft:{draftFingerprint:string};choices:unknown[]};expect(body.draft.draftFingerprint).toBe(base.draftFingerprint);expect(body.choices).toHaveLength(2);
  await page.getByLabel("Slide 1 headline").fill("Newer creator text wins");
  await page.getByLabel("Add authored slide").click();
  held.release.release();expect((await returned).ok()).toBe(true);
  await expect(page.getByLabel("Slides Creative Director").getByRole("alert")).toContainText("Editable slides changed");
  await expect(page.getByLabel("Slide 1 headline")).toHaveValue("Newer creator text wins");
  await expect(page.getByLabel("Slide 9 headline")).toBeVisible();
  await expect(page.getByLabel("Headline advice for scene 1")).toContainText("Chosen for Apply:");
  await held.clear();held=undefined;
  // Deliberate second Apply uses a fresh exact confirmation, after the
  // creator sees the refusal and explicitly decides to replace the fields.
  const accepted=confirm();await page.getByLabel("Apply director storyboard").click();expect((await accepted).ok()).toBe(true);
  await expect(page.getByLabel("Slide 1 headline")).toHaveValue(chosen1);await expect(page.getByLabel("Slide 2 headline")).toHaveValue(chosen2);
  for(let i=0;i<base.rows.length;i++){await expect(page.getByLabel("Slide "+(i+1)+" narration")).toHaveValue(base.rows[i].narration);await expect(page.getByLabel("Slide "+(i+1)+" duration seconds")).toHaveValue(String(base.rows[i].durationMs/1000));if(i>1)await expect(page.getByLabel("Slide "+(i+1)+" headline")).toHaveValue(base.rows[i].headline);}
  const critique=page.getByLabel("Director post-edit critique");
  const checks=page.getByLabel("Slide 1 draft checks");
  await expect(critique).toContainText("Warnings: 0");
  const editedNarration=base.rows[0].narration+" A correction.";
  await page.getByLabel("Slide 1 narration").fill(editedNarration);
  await expect(critique).toContainText("Warnings: 1");
  await expect(checks).toContainText("Spoken text differs");
  await checks.getByText("Compare wording",{exact:true}).click();
  await expect(checks).toContainText(editedNarration);
  await checks.getByRole("button",{name:"Review narration"}).click();
  await expect(page.getByLabel("Slide 1 narration")).toBeFocused();
  await expect(page.getByLabel("Slide 2 narration")).toHaveValue(base.rows[1].narration);
  await expect(page.getByLabel("Slide 1 headline")).toHaveValue(chosen1);
  await page.getByLabel("Slide 1 narration").fill(base.rows[0].narration);
  await expect(critique).toContainText("Warnings: 0");
  await expect(page.getByLabel("Private authored creation draft")).toContainText("Saved to your account");
  await page.getByRole("navigation",{name:"Main navigation"}).getByText("Settings",{exact:true}).click();
  await page.getByRole("navigation",{name:"Main navigation"}).getByText("New Project",{exact:true}).click();
  const resume=page.getByRole("button",{name:"Resume authored Slides draft"}),title=page.getByLabel("Authored deck title");await expect(resume.or(title).first()).toBeVisible({timeout:60000});if(await resume.isVisible())await resume.click();
  await expect(page.getByLabel("Slide 1 headline")).toHaveValue(chosen1);await expect(page.getByLabel("Slide 2 headline")).toHaveValue(chosen2);
  await expect(page.getByLabel("Director post-edit critique")).toContainText("No narration reference for this session");
  expect(forbidden).toBe(0);expect(projects).toBe(0);
  // Explicit creator save only. This is a fictional isolated draft record,
  // no generated narration/render or published media. Verify revision editing
  // uses the same parent epoch even without private creation autosave.
  const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");
  await page.getByLabel("Create authored narrated deck").click();const created=await creating;expect(created.ok()).toBe(true);
  const createdBody=await created.json(),videoId=createdBody.video?.id??createdBody.id;expect(typeof videoId).toBe("string");
  await page.getByLabel("Edit current deck").click();
  await expect(page.getByLabel("Director post-edit critique")).toContainText("Comparing current narration");
  if(!await page.getByLabel("Director audience").isVisible())await page.getByLabel("Direct my video",{exact:true}).click();
  await page.getByLabel("Director audience").fill("Students");
  const redraft=page.waitForResponse(r=>r.url().endsWith(direction)&&r.request().method()==="POST");
  await page.getByLabel("Draft storyboard direction").click();expect((await redraft).ok()).toBe(true);
  await review(page,1);
  held=await holdConfirmation(page);const returnedEdit=confirm();await page.getByLabel("Apply director storyboard").click();await held.started.promise;
  await page.getByLabel("Slide 1 headline").fill("Revision edit wins");
  held.release.release();expect((await returnedEdit).ok()).toBe(true);
  await expect(page.getByLabel("Slides Creative Director").getByRole("alert")).toContainText("Editable slides changed");
  await expect(page.getByLabel("Slide 1 headline")).toHaveValue("Revision edit wins");
  await held.clear();held=undefined;
  await page.getByRole("button",{name:"Discard draft",exact:true}).click();
  expect(forbidden).toBe(1);expect(projects).toBe(0);
 }finally{if(held){held.release.release();await held.clear();}await page.request.post("/api/account/delete",{data:{confirm:"DELETE"}});}
});
test("Deferred valid headline confirmation cannot cross a real private account switch",async({page,browser,baseURL})=>{
 test.setTimeout(240000);await register(page.request);const oldCookies=(await page.context().cookies()).filter(c=>c.name==="ibismuh_session");expect(oldCookies).toHaveLength(1);
 const separate=await browser.newContext({baseURL});await register(separate.request);const nextCookies=(await separate.cookies()).filter(c=>c.name==="ibismuh_session");expect(nextCookies).toHaveLength(1);
 let held:Awaited<ReturnType<typeof holdConfirmation>>|undefined,switched=false,authoredWrites=0,contaminatedCommonWrites=0,contaminatedAuthoredWrites=0;
 const authoredPath="/api/videos/authored-slides/creation-draft";
 page.on("request",r=>{
  if(!switched||r.method()!=="PUT")return;
  const path=new URL(r.url()).pathname;
  if(path===authoredPath){authoredWrites++;if(r.postData()?.includes("Fictional classroom model")||r.postData()?.includes("A classroom model shows a battery")||r.postData()?.includes("Actor A private correction"))contaminatedAuthoredWrites++;}
  if(path==="/api/videos/creation-draft"&&(r.postData()?.includes("Fictional classroom model")||r.postData()?.includes("A classroom model shows a battery")))contaminatedCommonWrites++;
 });
 async function privateReceipt(request:APIRequestContext){const r=await request.get(authoredPath);expect(r.ok()).toBe(true);return r.json();}
 try{
  const initial=await openDraft(page);await review(page,1);
  const accepted=page.waitForResponse(r=>r.url().endsWith(editorial)&&r.request().postDataJSON()?.action==="headline-confirm");
  await page.getByLabel("Apply director storyboard").click();expect((await accepted).ok()).toBe(true);
  await expect(page.getByLabel("Director post-edit critique")).toContainText("Comparing current narration");
  await page.getByLabel("Slide 1 narration").fill(initial.rows[0].narration+" Actor A private correction.");
  await expect(page.getByLabel("Director post-edit critique")).toContainText("Warnings: 1");
  await page.getByLabel("Direct my video",{exact:true}).click();
  const fresh=page.waitForResponse(r=>r.url().endsWith(direction)&&r.request().method()==="POST");
  await page.getByLabel("Draft storyboard direction").click();expect((await fresh).ok()).toBe(true);
  await review(page,1);await expect(page.getByLabel("Private authored creation draft")).toContainText("Saved to your account");
  const oldReceipt=await privateReceipt(page.request);expect(oldReceipt.scopeToken).toMatch(/^[a-f0-9]{64}$/);expect(oldReceipt.revision).not.toBeNull();
  held=await holdConfirmation(page);await page.getByLabel("Apply director storyboard").click();await held.started.promise;
  await page.context().addCookies(nextCookies);switched=true;await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  const nextReceipt=await privateReceipt(page.request);
  expect(nextReceipt.scopeToken).toMatch(/^[a-f0-9]{64}$/);expect(nextReceipt.scopeToken).not.toBe(oldReceipt.scopeToken);expect(nextReceipt.draft).toBeNull();expect(nextReceipt.revision).toBeNull();
  // CreateViewBody is keyed by the common controller generation. A real
  // actor change remounts it with the new actor's blank common lane picker.
  await expect(page.getByLabel("Director storyboard review")).toHaveCount(0,{timeout:60000});
  const status=page.getByLabel("Private authored creation draft"),keynote=page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"});
  await expect(status.or(keynote).first()).toBeVisible({timeout:60000});if(!await status.isVisible())await keynote.click();
  await expect(status).toContainText("Ready",{timeout:60000});
  await expect(page.getByLabel("Open Creative Director")).toBeVisible();
  // B explicitly opens the editor and chooses narration; these are B's own
  // legitimate draft edits. No A baseline, wording or warning may carry over.
  await expect(page.getByLabel("Director post-edit critique")).toHaveCount(0);
  await page.getByLabel("Open Creative Director").click();
  await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
  const bCritique=page.getByLabel("Director post-edit critique");
  await expect(bCritique).toContainText("No narration reference for this session");
  await expect(bCritique).toContainText("Warnings: 0");
  await expect(page.getByLabel("Authored deck title")).toHaveValue("");
  await expect(page.getByLabel("Slide 1 narration")).toHaveValue("");
  await expect(page.getByLabel("Draft slide sequence")).not.toContainText("Actor A private correction");
  await expect(page.getByLabel("Private authored creation draft")).toContainText("Saved to your account");
  const bReceipt=await privateReceipt(page.request);
  expect(bReceipt.scopeToken).toBe(nextReceipt.scopeToken);expect(bReceipt.draft).not.toBeNull();
  expect(JSON.stringify(bReceipt.draft)).not.toContain("Actor A private correction");
  authoredWrites=0;held.release.release();await held.completed.promise;
  // After B's own save, no old callback can alter it or add its source.
  await page.waitForTimeout(1200);
  const data=await privateReceipt(page.request);expect(data.scopeToken).toBe(nextReceipt.scopeToken);expect(data.draft).toEqual(bReceipt.draft);expect(data.revision).toBe(bReceipt.revision);expect(authoredWrites).toBe(0);expect(contaminatedAuthoredWrites).toBe(0);expect(contaminatedCommonWrites).toBe(0);
  const old=await browser.newContext({baseURL});try{await old.addCookies(oldCookies);const after=await privateReceipt(old.request);expect(after.revision).toBe(oldReceipt.revision);expect(after.draft).toEqual(oldReceipt.draft);}finally{await old.close();}
 }finally{if(held){held.release.release();await held.clear();}const old=await browser.newContext({baseURL});try{await old.addCookies(oldCookies);await old.request.post("/api/account/delete",{data:{confirm:"DELETE"}});}finally{await old.close();await separate.request.post("/api/account/delete",{data:{confirm:"DELETE"}});await separate.close();}}
});
