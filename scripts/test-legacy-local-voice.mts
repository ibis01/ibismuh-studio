// Hermetic authenticated legacy API + durable queue proof. Fictional PCM only.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
const mark="legacyvoice"+randomBytes(4).toString("hex"),secret=randomBytes(32).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),"legacy-voice-fixture-"));
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
delete process.env.IBISMUH_LOCAL_TTS_PYTHON;delete process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;delete process.env.IBISMUH_PIPER_EXTRA_MODEL_DIR;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token"),{withCtx,createSessionRecord,createSessionToken}=await import("../src/lib/ibismuh/tenant");
const {DIRECT_VOICES,extraPiperVoice}=await import("../src/lib/ibismuh/providers/direct-voice-contract");
const extraRoot=path.join(root,"extra-piper-root"),extras=DIRECT_VOICES.filter(v=>extraPiperVoice(v.voiceId)!==null);
const proofs=Object.fromEntries(extras.map(v=>{const p=extraPiperVoice(v.voiceId);assert.ok(p);return [v.voiceId,{model:p.model,revision:p.revision,sha256:p.sha256}];}));
const {GET:catalog}=await import("../src/app/api/settings/voices/route");
const {POST:preview}=await import("../src/app/api/settings/voices/preview/route");
const {GET:settings,PUT:saveSettings}=await import("../src/app/api/settings/route");
const {GET:getVideo,PATCH:patch}=await import("../src/app/api/videos/[id]/route");
const {POST:generate}=await import("../src/app/api/videos/[id]/voiceover/route");
const {POST:swap}=await import("../src/app/api/videos/[id]/studio/voice/route");
const {assembleTimeline,serializeTimeline}=await import("../src/lib/ibismuh/timeline");
const {wavDurationSec}=await import("../src/lib/ibismuh/wav");
const {ttsSynthesize}=await import("../src/lib/ibismuh/providers/tts");
const {POST:upperAudition}=await import("../src/app/api/voices/library/audition/route");
const {POST:create}=await import("../src/app/api/videos/route");
const storage=await import("../src/lib/ibismuh/storage");
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const {setUserSetting}=await import("../src/lib/ibismuh/settings");
let orgId="",userId="",foreignId="",foreignOrg="",viewerId="",calls=0;
const oldFetch=globalThis.fetch,refuse=()=>{calls++;throw Error("Network forbidden in legacy voice fixture");};globalThis.fetch=async()=>refuse();__installTestTransport(refuse);
const worker=path.join(root,"synthetic-voice-worker");
try {
 await fs.writeFile(worker,`#!/usr/bin/python3
import sys,json,wave,struct
from pathlib import Path
req=json.loads(Path(sys.argv[sys.argv.index('--request')+1]).read_text());out=Path(sys.argv[sys.argv.index('--out')+1])
proof=json.loads(${JSON.stringify(JSON.stringify(proofs))}).get(req['voice'])
rate=24000 if req['voice'].startswith('kokoro:') else 22050
frames=rate if req['voice'].startswith('kokoro:') else rate*2
parts=[]
for i,text in enumerate(req['texts']):
 with wave.open(str(out/f'{i:03d}.wav'),'wb') as f:
  f.setparams((1,2,rate,0,'NONE','not compressed'));f.writeframes(struct.pack('<h',700)*frames)
 parts.append({'frames':frames,'sampleRate':rate,'wallMs':1})
(out/'receipt.json').write_text(json.dumps({'voice':req['voice'],'purpose':req.get('purpose'),'parts':parts,'modelLoadMs':1,'maxRssKiB':1,**({'extraModel':proof} if proof else {})}))
`,{mode:0o700});
 orgId=(await db.organization.create({data:{name:mark,slug:mark}})).id;
 userId=(await db.user.create({data:{email:mark+"@fixture.test",name:"Fictional",passwordHash:"fixture"}})).id;
 await db.membership.create({data:{organizationId:orgId,userId,role:"owner"}});
 foreignOrg=(await db.organization.create({data:{name:mark+"foreign",slug:mark+"foreign"}})).id;
 foreignId=(await db.user.create({data:{email:mark+"foreign@fixture.test",name:"Foreign",passwordHash:"fixture"}})).id;
 await db.membership.create({data:{organizationId:foreignOrg,userId:foreignId,role:"owner"}});
 viewerId=(await db.user.create({data:{email:mark+"viewer@fixture.test",name:"Viewer",passwordHash:"fixture"}})).id;
 await db.membership.create({data:{organizationId:orgId,userId:viewerId,role:"viewer"}});
 async function token(uid:string,organizationId:string,jti:string){await db.apiToken.create({data:{userId:uid,organizationId,jti,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});return signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti,uid},secret);}
 const auth=await token(userId,orgId,mark),foreign=await token(foreignId,foreignOrg,mark+"foreign"),viewer=await token(viewerId,orgId,mark+"viewer");
 const ctx={organizationId:orgId,userId,role:"owner"},scoped=<T>(f:()=>Promise<T>)=>withCtx(ctx,f);
 const req=(url:string,body?:unknown,method=body===undefined?"GET":"POST",bearer=auth)=>new NextRequest("http://localhost"+url,{method,headers:{authorization:"Bearer "+bearer,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const heart="kokoro:af_heart",joe="piper:en_US-joe-medium";
 assert.equal((await preview(req("/api/settings/voices/preview",{voice:heart}))).status,503);
 const scenes=[{index:1,title:"Bridge",narration:"A fictional bridge. Final phrase",visual:"Manual visual",camera:"pan",mood:"calm",caption:"Manual caption",captionUser:true,hostInScene:false,rehook:false,sfx:"none"},{index:2,title:"Inspection",narration:"Inspect carefully.",visual:"Manual second visual",camera:"still",mood:"calm",caption:"Second caption",hostInScene:false,rehook:false,sfx:"none"}];
 const video=await db.video.create({data:{organizationId:orgId,topic:"Fictional bridge",niche:"education",format:"story",renderMode:"kenburns",lane:"story",script:scenes.map(s=>s.narration).join(" "),scenes:JSON.stringify(scenes),voice:"af_heart",status:"scripted"}});
 const id=video.id,base="/api/videos/"+id,scope={params:Promise.resolve({id})};
 assert.equal((await patch(req(base,{voice:heart},"PATCH"),scope)).status,409);
 assert.equal((await db.video.findUniqueOrThrow({where:{id}})).voice,"af_heart");
 const arabic=extras.find(v=>v.voiceId==="piper:ar_JO-clartts-medium");assert.ok(arabic);
 for(const v of DIRECT_VOICES.filter(v=>!extraPiperVoice(v.voiceId)))for(const file of v.files)await fs.writeFile(path.join(root,file),"synthetic fixture model presence");
 for(const file of arabic.files){const name=path.join(extraRoot,file);await fs.mkdir(path.dirname(name),{recursive:true});await fs.writeFile(name,"synthetic fixture model presence");}
 process.env.IBISMUH_PIPER_EXTRA_MODEL_DIR=extraRoot;
 process.env.IBISMUH_LOCAL_TTS_PYTHON=worker;process.env.IBISMUH_LOCAL_TTS_MODEL_DIR=root;
 // Scope the fake actor to a keyless HTTP Kokoro selection, not real provider configuration.
 await scoped(()=>setUserSetting("ai.tts",JSON.stringify({provider:"kokoro",model:"kokoro"})));
 const cat=await catalog(req("/api/settings/voices?local=story"));assert.equal(cat.status,200);
 const c=await cat.json();assert.equal(c.provider,"kokoro");assert.ok(c.voices.some((v:{id:string;disabled?:boolean})=>v.id==="af_heart"&&v.disabled));
 // V-HTTP1: an explicitly selected HTTP provider without a saved endpoint
 // is a configuration refusal (409), not an unknown voice/request (400).
 const missingHttp=await preview(req("/api/settings/voices/preview",{voice:"af_heart"}));
 assert.equal(missingHttp.status,409);assert.match((await missingHttp.json()).error,/Select and save this exact voiceover provider, model and URL/);assert.equal(calls,0);
 assert.equal(c.voices.filter((v:{local?:boolean})=>v.local).length,DIRECT_VOICES.length);
 assert.ok(c.voices.some((v:{id:string;disabled?:boolean})=>v.id===arabic.voiceId&&!v.disabled));
 assert.ok(c.voices.some((v:{id:string;disabled?:boolean})=>v.id==="piper:en_US-mike-medium"&&v.disabled));
 const arabicAudition=await preview(req("/api/settings/voices/preview",{voice:arabic.voiceId}));assert.equal(arabicAudition.status,200);assert.equal(arabicAudition.headers.get("X-Studio-Voice-Transport"),"local-direct");
 assert.equal(Buffer.from(await arabicAudition.arrayBuffer()).readUInt32LE(24),22050);
 assert.equal((await saveSettings(req("/api/settings",{defaultStoryVoice:arabic.voiceId},"PUT"))).status,200);
 assert.equal((await (await settings(req("/api/settings"))).json()).settings.defaultStoryVoice,arabic.voiceId);
 assert.equal((await patch(req(base,{voice:arabic.voiceId},"PATCH"),scope)).status,409);
 const classic=await (await catalog(req("/api/settings/voices?local=script"))).json();assert.equal(classic.voices.filter((v:{local?:boolean})=>v.local).length,2);
 const aud=await preview(req("/api/settings/voices/preview",{voice:heart}));assert.equal(aud.status,200);assert.equal(aud.headers.get("X-Studio-Voice-Transport"),"local-direct");assert.equal(wavDurationSec(Buffer.from(await aud.arrayBuffer())),1);
 assert.equal((await preview(req("/api/settings/voices/preview",{voice:heart,speed:1.2}))).status,400);
 assert.equal((await preview(req("/api/settings/voices/preview",{voice:"kokoro:unknown"}))).status,400);
 const defaults=await saveSettings(req("/api/settings",{defaultStoryVoice:heart},"PUT"));assert.equal(defaults.status,200,await defaults.clone().text());
 const prefs=(await (await settings(req("/api/settings"))).json()).settings;assert.equal(prefs.defaultStoryVoice,heart);assert.equal(prefs.defaultVoice,"jam");
 assert.equal((await saveSettings(req("/api/settings",{defaultVoice:heart},"PUT"))).status,400);
 for(const disguised of [" "+heart,"\t"+heart,"KoKoRo:af_heart"," PIPER:en_US-joe-medium"]){
   assert.equal((await preview(req("/api/settings/voices/preview",{voice:disguised}))).status,400);
   assert.equal((await saveSettings(req("/api/settings",{defaultStoryVoice:disguised},"PUT"))).status,400);
   assert.equal((await saveSettings(req("/api/settings",{defaultVoice:disguised},"PUT"))).status,400);
   assert.equal((await patch(req(base,{voice:disguised},"PATCH"),scope)).status,409);
   assert.equal((await create(req("/api/videos",{topic:"Disguised local voice",voice:disguised,format:"story",renderMode:"kenburns"}))).status,409);
   await assert.rejects(scoped(()=>ttsSynthesize({voice:disguised,input:"synthetic refusal",speed:1})),/Installed local voice requires/);
 }
 assert.equal((await patch(req(base,{voice:heart},"PATCH",foreign),scope)).status,404);
 assert.equal((await patch(req(base,{voice:heart},"PATCH",viewer),scope)).status,403);
 assert.equal((await saveSettings(req("/api/settings",{defaultStoryVoice:joe},"PUT",viewer))).status,403);
 assert.equal((await swap(req(base+"/studio/voice",{voice:heart},"POST",viewer),scope)).status,403);
 assert.equal((await create(req("/api/videos",{topic:"Fictional local legacy video",voice:heart,format:"story",renderMode:"kenburns"}))).status,409);
 const old=Buffer.from(await (await preview(req("/api/settings/voices/preview",{voice:joe}))).arrayBuffer());
 const doc=assembleTimeline(scenes,{renderMode:"kenburns",wavDurations:{1:2,2:1}}),serialized=serializeTimeline(doc);
 await db.video.update({where:{id},data:{timeline:serialized,hasVoiceover:true,audioDuration:2,hasVideo:true,hasShort:true,openingVoiceApprovedAt:new Date()}});
 await scoped(()=>storage.put(id+"/voiceover.wav",old));
 await scoped(()=>storage.put(id+"/scene-01.wav",old));
 await scoped(()=>storage.put(id+"/final.mp4",Buffer.from("fictional-old-render")));
 const before=await db.video.findUniqueOrThrow({where:{id}});
 assert.equal((await swap(req(base+"/studio/voice",{voice:joe}),scope)).status,409);
 assert.equal((await patch(req(base,{voice:joe},"PATCH"),scope)).status,409);
 assert.deepEqual(await scoped(()=>storage.get(id+"/voiceover.wav")),old);
 assert.deepEqual(await scoped(()=>storage.get(id+"/scene-01.wav")),old);
 assert.equal((await scoped(()=>storage.get(id+"/final.mp4"))).toString(),"fictional-old-render");
 assert.deepEqual(await db.video.findUniqueOrThrow({where:{id}}),before);
 // A historical row already carrying an explicit installed namespace must
 // also refuse regeneration before clearing flags or creating a job.
 await db.video.update({where:{id},data:{voice:heart}});
 const preGeneration=await db.video.findUniqueOrThrow({where:{id}});
 assert.equal((await generate(req(base+"/voiceover",{mode:"tts"}),scope)).status,409);
 assert.equal((await generate(req(base+"/voiceover",{mode:"tts"},"POST",viewer),scope)).status,403);
 assert.deepEqual(await db.video.findUniqueOrThrow({where:{id}}),preGeneration);
 assert.equal(await db.job.count({where:{entityId:id}}),0);
 await db.video.update({where:{id},data:{voice:"af_heart"}});
 // Viewer may audition, never alter selection/default. The legacy and upper
 // library audition surfaces share the same durable per-user allowance.
 const viewerPreview=await preview(req("/api/settings/voices/preview",{voice:heart},"POST",viewer));assert.equal(viewerPreview.status,200);
 for(let i=0;i<19;i++)assert.equal((await preview(req("/api/settings/voices/preview",{voice:"kokoro:unknown"},"POST",viewer))).status,400);
 assert.equal((await upperAudition(req("/api/voices/library/audition",{provider:"kokoro",voiceId:heart,transport:"local-direct"},"POST",viewer))).status,429);
 assert.equal((await preview(req("/api/settings/voices/preview",{voice:heart},"POST",viewer))).status,429);
 assert.equal(await db.usageRecord.count({where:{organizationId:orgId}}),0);
 assert.equal(await db.spendReservation.count({where:{organizationId:orgId}}),0);assert.equal(calls,0);
 if(process.argv.includes("browser")){
   // The private-draft provider mounts at the authenticated app shell. Use
   // the real revocable fixture Session cookie for browser requests; retain
   // the separate synthetic API bearer for direct intercepted handler tests.
   const session=await createSessionRecord({userId,organizationId:orgId,userAgent:"Fictional legacy local voice browser"});
   const sessionToken=await createSessionToken(userId,session.id);assert.ok(sessionToken);
   const {spawn}=await import("node:child_process"),{createServer}=await import("node:net"),{request}=await import("node:http"),{chromium}=await import("playwright"),{createWriteStream}=await import("node:fs");
   const port=await new Promise<number>(resolve=>{const s=createServer();s.listen(0,"127.0.0.1",()=>{const a=s.address();assert.ok(typeof a==="object"&&a);s.close(()=>resolve(a.port));});});
   const base="http://127.0.0.1:"+port,log=createWriteStream("/tmp/legacy-local-ui-"+port+".log",{flags:"wx",mode:0o600});
   const server=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port",String(port)],{env:{...process.env,NODE_ENV:"development",NEXT_TELEMETRY_DISABLED:"1",IBISMUH_STUDIO_ENQUEUE_ONLY:"1",IBISMUH_STUDIO_EMAIL_MODE:"console"},stdio:["ignore","pipe","pipe"]});
   server.stdout.pipe(log,{end:false});server.stderr.pipe(log,{end:false});server.once("exit",()=>log.end());
   let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
   try{
     const until=Date.now()+240000;
     for(const target of ["/","/api/auth/status"]){
       let ready=false;
       while(Date.now()<until&&!ready){
         if(server.exitCode!==null)throw Error("Isolated UI server exited");
         ready=await new Promise<boolean>(resolve=>{const r=request(base+target,{headers:{cookie:SESSION_COOKIE+"="+sessionToken}},res=>{res.resume();res.on("end",()=>resolve(res.statusCode===200));});r.on("error",()=>resolve(false));r.setTimeout(120000,()=>r.destroy());r.end();});
         if(!ready)await new Promise(r=>setTimeout(r,500));
       }assert.ok(ready,"Isolated browser server not ready: "+target);
     }
     browser=await chromium.launch({executablePath:process.env.LEGACY_VOICE_CHROMIUM??chromium.executablePath(),headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
     const page=await browser.newPage({viewport:{width:1440,height:920}});
     await page.context().addCookies([{name:SESSION_COOKIE,value:sessionToken,url:base,httpOnly:true,sameSite:"Lax"}]);
     for(const endpoint of ["/api/videos/creation-draft","/api/videos/authored-slides/creation-draft"]){
       const draftScope=await page.request.get(base+endpoint+"?scope=1");
       assert.ok(draftScope.ok(),"Actual legacy browser session must hydrate private creation scope");
       assert.match((await draftScope.json()).scopeToken,/^[a-f0-9]{64}$/);
     }
     await page.route("**/*",async r=>{
       const u=new URL(r.request().url());if(u.origin!==new URL(base).origin)return r.abort();
       const method=r.request().method(),body=r.request().postData(),request=new NextRequest("http://localhost"+u.pathname+u.search,{method,headers:{authorization:"Bearer "+auth,"content-type":"application/json"},...(body===null?{}:{body})});
       let result:Response|undefined;
       if(u.pathname==="/api/settings/voices")result=await catalog(request);
       else if(u.pathname==="/api/settings/voices/preview")result=await preview(request);
       else if(u.pathname==="/api/settings")result=method==="PUT"?await saveSettings(request):await settings(request);
       else if(u.pathname==="/api/videos/"+id)result=method==="PATCH"?await patch(request,scope):await getVideo(request,scope);
       else if(u.pathname==="/api/videos/"+id+"/studio/voice")result=await swap(request,scope);
       if(result)return r.fulfill({status:result.status,headers:Object.fromEntries(result.headers.entries()),body:Buffer.from(await result.arrayBuffer())});
       if(u.pathname==="/api/music")return r.fulfill({status:200,contentType:"application/json",body:JSON.stringify({tracks:[]})});
       return r.continue();
     });
     await page.goto(base+"/#/voice",{timeout:120000});
     const lowerHeading=page.getByText("Narration voices",{exact:true});
     await lowerHeading.waitFor({timeout:120000});
     // Scope to the lower catalog's heading parent: the upper Voice Library
     // also exposes Joe, and its enclosing card can contain the exact label.
     const lowerCatalog=lowerHeading.locator("..");
     const card=lowerCatalog.locator('[data-slot="card"]').filter({has:page.getByText("Joe — local Piper (male)",{exact:true})});
     await card.waitFor();assert.equal(await card.count(),1);
     await card.getByText("Installed local · audition here",{exact:true}).waitFor();
     const audition=page.waitForResponse(r=>r.url().endsWith("/api/settings/voices/preview")&&r.request().method()==="POST");
     await card.getByRole("button",{name:"Audition",exact:true}).click();const audio=await audition;assert.equal(audio.status(),200);assert.equal(audio.headers()["x-studio-voice-transport"],"local-direct");
     await card.getByRole("button",{name:"Save Story preference"}).click();
     await card.getByText("Story preference",{exact:true}).waitFor();
     await page.reload({timeout:120000});await card.getByText("Story preference",{exact:true}).waitFor({timeout:30000});
     await page.goto(base+"/#/inspector/"+id,{timeout:120000});
     await page.getByRole("button",{name:/Change the voice/}).click();
     const panel=page.locator("div").filter({has:page.getByRole("button",{name:"Regenerate with this voice"})}).last();
     await page.getByRole("combobox").filter({hasText:/Heart/}).click();
     await page.getByRole("option",{name:/Joe — local Piper/}).click();
     assert.equal(await panel.getByRole("button",{name:"Regenerate with this voice"}).isDisabled(),true);
     await page.getByText(/legacy narration\/voice replacement workflow is not yet supported/).waitFor();
     assert.equal((await db.video.findUniqueOrThrow({where:{id}})).voice,"af_heart");
     assert.equal((await db.video.findUniqueOrThrow({where:{id}})).audioDuration,2);
     console.log(JSON.stringify({nativeBrowser:true,lowerVoiceStudio:true,storyPreferenceReload:true,inspectorReplacementRefused:true,syntheticPCM:true}));
   }finally{await browser?.close();server.kill("SIGTERM");}
 }
 console.log(JSON.stringify({ok:true,installedPreview:true,legacyGenerationRefused:true,existingAudioPreserved:true,viewerMutationRefused:true,sharedAuditionLimit:20,networkAttempts:calls,usage:0,spend:0}));
}finally{__installTestTransport(null);globalThis.fetch=oldFetch;for(const organizationId of [orgId,foreignOrg])if(organizationId)await db.organization.deleteMany({where:{id:organizationId}});for(const id of [userId,foreignId,viewerId])if(id)await db.user.deleteMany({where:{id}});await db.$disconnect();await fs.rm(root,{recursive:true,force:true});}
