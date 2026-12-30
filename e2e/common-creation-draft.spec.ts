import {expect,test} from "@playwright/test";
import {randomUUID,randomBytes} from "node:crypto";
const lanes=[['classic','Classic narration'],['story','Scene story'],['whiteboard','Whiteboard explainer'],['graphics2d','Motion graphics (2D)'],['character','Character animation'],['slides','Keynote slides'],['advertisement','Advertisement'],['podcast','Podcast']] as const;
test("Every canonical and native creation lane recovers private draft inputs",async({page})=>{
 test.setTimeout(420000);
 const email="common-draft-"+randomUUID()+"@fixture.test",password=randomBytes(24).toString("hex");
 const registered=await page.request.post("/api/auth/register",{data:{name:"Fictional common draft fixture",email,password}});expect(registered.status()).toBe(201);const r=await registered.json();if(r.verification?.url)await page.request.get(r.verification.url,{maxRedirects:0});
 let writes=0;page.on("request",r=>{const p=new URL(r.url()).pathname;if(r.method()==="POST"&&(/^\/api\/videos(?:\/batch)?$/.test(p)||p==="/api/projects"||p.includes("/direction/model")))writes++;});
 try{
  await page.goto("/#/create");
  await page.evaluate(()=>localStorage.setItem("ibismuh:create-draft",JSON.stringify({topic:"Legacy foreign browser value never restore",pickedType:"classic"})));
  await page.reload();
  const common=page.getByLabel("Private common creation draft");await expect(common).toContainText("Ready",{timeout:60000});
  for(const [id,title] of lanes){
   const next=page.getByRole("button",{name:"Next: Concept"});if(!await next.isVisible())await page.getByRole("button",{name:/Video type.*What are you making/}).click();
   await page.locator("button[aria-pressed]").filter({hasText:title}).click();await next.click();
   if(id==="classic")await expect(page.getByLabel("Video topic")).not.toHaveValue("Legacy foreign browser value never restore");
   await page.getByLabel("Video topic").fill(`Fictional ${id} common private topic`);
   await page.getByRole("navigation",{name:"Main navigation"}).getByText("Settings",{exact:true}).click();await page.getByRole("navigation",{name:"Main navigation"}).getByText("New Project",{exact:true}).click();
   await expect(page.getByLabel("Video topic")).toHaveValue(`Fictional ${id} common private topic`);await expect(common).toContainText("Saved to your account");
   const reply=await page.request.get("/api/videos/creation-draft");expect(reply.ok()).toBe(true);expect((await reply.json()).draft.pickedType).toBe(id);
  }
  await page.reload();await expect(page.getByLabel("Video topic")).toHaveValue("Fictional podcast common private topic");
  await page.goto("/studio");
  const open=()=>page.getByRole("button",{name:"New project",exact:true}).first().click();
  for(const [id,title] of lanes){
   await open();const dialog=page.getByRole("dialog"),status=dialog.getByLabel("Private Studio creation draft");
   await expect(dialog.getByRole("radiogroup",{name:"Video lane"})).toBeVisible({timeout:60000});
   await dialog.getByRole("radio",{name:title,exact:false}).click();await dialog.getByLabel("Title",{exact:true}).fill(`Fictional ${id} native private title`);await dialog.getByLabel("Topic — required").fill(`Fictional ${id} native private topic`);await dialog.getByLabel("Script — optional").fill(`Fictional ${id} unsaved native script`);
   await dialog.getByRole("button",{name:"Cancel",exact:true}).click();await open();
   await expect(dialog.getByLabel("Title",{exact:true})).toHaveValue(`Fictional ${id} native private title`);await expect(dialog.getByLabel("Topic — required")).toHaveValue(`Fictional ${id} native private topic`);await expect(dialog.getByLabel("Script — optional")).toHaveValue(`Fictional ${id} unsaved native script`);await expect(status).toContainText("Saved to your account");
   const reply=await page.request.get("/api/projects/creation-draft");expect(reply.ok()).toBe(true);expect((await reply.json()).draft.lane).toBe(id);
   await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
  }
  await page.reload();await open();await expect(page.getByRole("dialog").getByLabel("Title",{exact:true})).toHaveValue("Fictional podcast native private title");expect(writes).toBe(0);
 }finally{await page.request.post("/api/account/delete",{data:{confirm:"DELETE"}});}
});
