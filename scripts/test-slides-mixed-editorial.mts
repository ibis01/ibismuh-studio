import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import {NextRequest} from "next/server";
const mark="mixedslides"+randomBytes(5).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),mark)),secret=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {createSignedToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const {POST:source}=await import("../src/app/api/videos/authored-slide-assets/commons/route");
const ids:{org:string;user:string}[]=[];
async function session(org:string,user:string){
 const row=await db.session.create({data:{userId:user,organizationId:org,expiresAt:new Date(Date.now()+3600000)}});
 return {id:row.id,token:await createSignedToken("session",3600,secret,{uid:user,jti:row.id})};
}
async function actor(role:string,suffix:string){
 const org=await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}}),user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fixture",passwordHash:"fixture"}});
 ids.push({org:org.id,user:user.id});await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 return {org:org.id,user:user.id,...await session(org.id,user.id)};
}
// Default fixture is generated locally. An optional pre-downloaded, pinned
// real CC0 original exercises the same route without external network.
const realPath=process.env.IBISMUH_MIXED_CC0_ORIGINAL;
const actual=realPath!==undefined;
const pinned=actual?JSON.parse(await fs.readFile("docs/quality/shared-media/commons-cc0-public-probe.json","utf8")):null;
const bytes=actual?await fs.readFile(realPath):await sharp({create:{width:800,height:500,channels:3,background:"#204769"}}).jpeg().toBuffer();
const sha1=createHash("sha1").update(bytes).digest("hex");
if(actual){
 assert.equal(sha1,pinned.verifiedSourceBytes.sourceSha1);
 assert.equal(createHash("sha256").update(bytes).digest("hex"),pinned.verifiedSourceBytes.contentHash);
 assert.equal(bytes.length,pinned.verifiedSourceBytes.bytes);
}
const filename="Fictional_heat_pipe.jpg",md5=createHash("md5").update(filename).digest("hex"),c=pinned?.sourceCandidate;
const page={pageid:c?.pageId??42,ns:6,title:c?.title??"File:Fictional heat pipe.jpg",imagerepository:"local",imageinfo:[{timestamp:c?.sourceTimestamp??"2026-01-01T00:00:00Z",size:bytes.length,width:c?.width??800,height:c?.height??500,url:c?.originalUrl??`https://upload.wikimedia.org/wikipedia/commons/${md5[0]}/${md5.slice(0,2)}/${filename}`,descriptionurl:c?.sourcePageUrl??`https://commons.wikimedia.org/wiki/File:${filename}`,sha1,mime:"image/jpeg",extmetadata:Object.fromEntries(Object.entries({LicenseShortName:"CC0",LicenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",AttributionRequired:"false",Restrictions:"",Artist:c?.creator??"Fixture",Credit:"Own work",ImageDescription:c?.description??"Fictional heat pipe",Copyrighted:"True"}).map(([k,value])=>[k,{source:"commons-desc-page",value}]))}]};
const owner=await actor("owner","a"),foreign=await actor("owner","b");
let network=0;
__installTestTransport(async url=>{network++;const u=new URL(String(url));if(u.hostname==="commons.wikimedia.org")return Response.json({query:{pages:[page]}});assert.equal(u.href,page.imageinfo[0].url);return new Response(new Uint8Array(bytes));});
const sourceRequest=(token:string,body?:unknown,url="/api/videos/authored-slide-assets/commons")=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{cookie:SESSION_COOKIE+"="+token,"content-type":"application/json"},...(body!==undefined?{body:JSON.stringify(body)}:{})});
const search={action:"search",publicQuery:"laptop heat pipe",confirmedPublicQuery:true};
// Cross-feature acceptance: source admission, an editorial photo and a
// measured process in ONE ordinary authored Slides deck. Hermetic media
// and PCM are test fixtures, not publishable documentary imagery/narration.
const {POST:create}=await import("../src/app/api/videos/authored-slides/route");
const {POST:action}=await import("../src/app/api/videos/[id]/authored-slides/narration/route");
const {POST:preview}=await import("../src/app/api/videos/[id]/authored-slides/route");
const {POST:render}=await import("../src/app/api/videos/[id]/render/route");
const {POST:cancel}=await import("../src/app/api/videos/[id]/cancel/route");
const {readAuthoredSlidesDeck}=await import("../src/lib/ibismuh/authored-slides-source");
const {verifyAuthoredDeckImages}=await import("../src/lib/ibismuh/authored-slide-assets");
const {assembleAuthoredNarration,getApprovedAuthoredNarration}=await import("../src/lib/ibismuh/authored-slide-narration");
const {compileGuidedDeckPlans}=await import("../src/lib/ibismuh/authored-guided-flow-deck");
const {suggestExplicitGuidedSteps}=await import("../src/lib/ibismuh/authored-guided-flow-plan");
const {classicLocalSentences}=await import("../src/lib/ibismuh/native-classic-contract");
const {canonicalStringify}=await import("../src/lib/ibismuh/canonical");
const {pcmToWav}=await import("../src/lib/ibismuh/wav");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {claimJob}=await import("../src/lib/ibismuh/queue");
const {photoEditorialEligible}=await import("../src/lib/ibismuh/authored-slides-contract");
const scope=(id:string)=>({params:Promise.resolve({id})}),base=(id:string)=>"/api/videos/"+id,sha=(v:string|Buffer)=>createHash("sha256").update(v).digest("hex");
const api=(url:string,token:string,body:unknown)=>sourceRequest(token,body,url);
const ctx={userId:owner.user,organizationId:owner.org,role:"owner"};
const beforeFetch=globalThis.fetch;let external=0;globalThis.fetch=async()=>{external++;throw Error("External network forbidden in mixed acceptance");};
const pcm=(ms:number)=>{const rate=22050,samples=Math.round(rate*ms/1000),out=Buffer.alloc(samples*2);for(let n=0;n<samples;n++)out.writeInt16LE(n%2?500:-500,n*2);return {wav:pcmToWav(out,rate,1,16),sampleRate:rate,channels:1,durationMs:ms};};
try{
 const result=await source(sourceRequest(owner.token,search));assert.equal(result.status,200,await result.clone().text());
 const found=(await result.json()).candidates;assert.equal(found.length,1);
 const viewed=await source(sourceRequest(owner.token,{action:"preview",candidate:found[0]}));assert.equal(viewed.status,200,await viewed.clone().text());
 const receipt=await viewed.json();assert.equal(receipt.contentHash,sha(bytes));
 assert.equal(await db.mediaAsset.count({where:{organizationId:owner.org}}),0);
 const approvedSource=await source(sourceRequest(owner.token,{action:"import",reviewToken:receipt.reviewToken,confirmedRightsAndVisual:true,confirmedNoRestrictedContent:true,subject:["heat pipe"],observedAction:["cooling"],faceStatus:"unknown"}));
 assert.equal(approvedSource.status,201,await approvedSource.clone().text());const {asset}=await approvedSource.json();assert.equal(network,5);
 const narration="First, the chip gets hot. Next, the plate carries heat. Finally, the fan moves air.";
 const steps=suggestExplicitGuidedSteps(narration,8000);assert.deepEqual(steps,["the chip gets hot","the plate carries heat","the fan moves air"]);
 const photo={layout:"photo",headline:"The heat pipe carries heat",durationMs:8000,narration:"This cut-open laptop heat pipe shows its metal wall and hollow interior.",image:{assetId:asset.assetId,fit:"contain"},presentation:"landscape-detail-v1"};
 assert.ok(photoEditorialEligible("landscape-detail-v1",{aspect:"16:9",narrated:true,captions:true,music:false,layout:"photo",headline:photo.headline,fit:"contain",image:asset}));
 const statement=(headline:string,narration:string)=>({layout:"statement",headline,narration,durationMs:8000});
 const rows=[
  statement("Why does your laptop get warm?","When you use a laptop, tiny electronic parts release heat. Where does that heat go?"),
  photo,
  {layout:"steps",headline:"Heat follows a path",durationMs:8000,narration,steps,presentation:"guided-flow-v1"},
  statement("Air must be able to move","Air flows through the cooling system and takes heat away from the metal."),
  statement("Keep the vents clear","A blanket or soft surface can block the vents and make cooling harder."),
  statement("Think about the heat path","Remember the chip, the metal parts, and the moving air work together."),
  statement("What happens if airflow stops?","Pause and think about why a blocked vent makes a laptop warmer."),
  statement("Clear airflow helps cooling","Use a firm surface, keep the vents clear, and tell an adult if the laptop becomes too hot.")
 ];
 const body={topic:"How a laptop sheds heat",aspect:"16:9",voice:"piper:en_US-joe-medium",captions:true,captionProfile:"balanced-readable-v1",rows};
 // Foreign tenant cannot place the admitted photo in its deck.
 const denied=await create(api("/api/videos/authored-slides",foreign.token,body));assert.ok([404,409].includes(denied.status),await denied.clone().text());
 const made=await create(api("/api/videos/authored-slides",owner.token,body));assert.equal(made.status,201,await made.clone().text());
 const id=String((await made.json()).video.id),video=await db.video.findUniqueOrThrow({where:{id}}),deck=readAuthoredSlidesDeck(video.authoredSlideDeckJson??"");
 assert.equal(deck.version,10);if(deck.version!==10)throw Error("Expected mixed V10");
 assert.equal(deck.captionProfile,"balanced-readable-v1");assert.equal(deck.rows[1].presentation,"landscape-detail-v1");assert.equal(deck.rows[2].presentation,"guided-flow-v1");
 assert.deepEqual(deck.rows.map(r=>r.narration),rows.map(r=>r.narration));assert.equal(deck.rows.reduce((n,r)=>n+r.durationMs,0),64000);
 assert.equal(deck.rows[1].image?.contentHash,sha(bytes));assert.equal(deck.rows[1].image?.sourcePageUrl,page.imageinfo[0].descriptionurl);
 const mediaScratch=await fs.mkdtemp(path.join(root,"media-"));const verified=await withCtx(ctx,()=>verifyAuthoredDeckImages(deck,true,db,mediaScratch));assert.equal(verified.size,1);const verifiedPhoto=verified.get("s2");assert.ok(verifiedPhoto);assert.equal(verifiedPhoto.sha256,sha(bytes));assert.deepEqual(await fs.readFile(verifiedPhoto.path),bytes);
 assert.equal((await action(api(base(id)+"/authored-slides/narration",owner.token,{action:"generate",expectedFingerprint:deck.fingerprint}),scope(id))).status,202);
 const job=await db.job.findFirstOrThrow({where:{entityId:id,kind:"voiceover",status:"pending"}}),lease=await claimJob(job.id,"mixed-fixture");assert.equal(lease.claimed,true);
 const scratch=await fs.mkdtemp(path.join(root,"measure-")),parts=rows.flatMap(row=>classicLocalSentences(row.narration).map(sentence=>pcm(Math.max(1700,sentence.split(/\s+/).length*360))));
 const measured=await assembleAuthoredNarration(deck,parts,scratch,async()=>{});
 const key=`${id}/authored/${deck.fingerprint}/narration-${job.id}-${lease.leaseToken}.wav`,binding={version:1,deckFingerprint:deck.fingerprint,voice:deck.voice,sourceSampleRate:measured.sourceSampleRate,rows:measured.rows,receipt:measured.receipt,key,bytes:measured.wav.length,jobId:job.id,leaseToken:lease.leaseToken};
 const fingerprint=sha(canonicalStringify(binding));await fs.mkdir(path.dirname(path.join(root,key)),{recursive:true});await fs.writeFile(path.join(root,key),measured.wav);
 await db.video.update({where:{id},data:{authoredSlideNarrationJson:JSON.stringify({...binding,fingerprint,approval:null}),hasVoiceover:true}});await db.job.update({where:{id:job.id},data:{status:"done",endedAt:new Date()}});
 const approve=await action(api(base(id)+"/authored-slides/narration",owner.token,{action:"approve",expectedFingerprint:deck.fingerprint,expectedNarrationFingerprint:fingerprint}),scope(id));assert.equal(approve.status,200,await approve.clone().text());
 const approved=await withCtx(ctx,()=>db.video.findUniqueOrThrow({where:{id}}).then(getApprovedAuthoredNarration));assert.ok(approved.captions);
 const plan=compileGuidedDeckPlans(deck,["s3"],{...approved,deckFingerprint:deck.fingerprint,captions:approved.captions});assert.ok(plan.ok,JSON.stringify(plan));assert.deepEqual(Object.keys(plan.plans),["s3"]);
 // Caption copy and source narration must be identical apart from safe wrapping.
 const normalize=(s:string)=>s.replace(/\s+/g," ").trim();
 assert.equal(normalize(approved.captions.cues.map(c=>c.text).join(" ")),normalize(rows.map(r=>r.narration).join(" ")));
 const sealed={fingerprint:deck.fingerprint,narrationFingerprint:fingerprint,captionFingerprint:approved.captions.fingerprint,guidedFlowFingerprint:plan.fingerprint};
 for(const sceneRef of ["s2","s3","s4"]){
  const requested=await preview(api(base(id)+"/authored-slides",owner.token,{action:"preview",sceneRef,expectedFingerprint:deck.fingerprint}),scope(id));
  assert.equal(requested.status,202,await requested.clone().text());
  const pending=await db.job.findFirstOrThrow({where:{entityId:id,kind:"render",status:"pending"}});
  assert.deepEqual(JSON.parse(pending.payload??"").authoredSlides,{...sealed,sceneRef});
  assert.equal((await cancel(api(base(id)+"/cancel",owner.token,{}),scope(id))).status,200);
 }
 // Exact source rights change blocks the SAME already approved deck.
 await db.mediaAsset.update({where:{id:asset.assetId},data:{rightsStatus:"restricted"}});
 const blocked=await render(api(base(id)+"/render",owner.token,{mode:"slides",expectedFingerprint:deck.fingerprint,music:false,subtitles:true}),scope(id));
 assert.equal(blocked.status,409,await blocked.clone().text());
 await db.mediaAsset.update({where:{id:asset.assetId},data:{rightsStatus:"approved"}});
 const requested=await render(api(base(id)+"/render",owner.token,{mode:"slides",expectedFingerprint:deck.fingerprint,music:false,subtitles:true}),scope(id));
 assert.equal(requested.status,202,await requested.clone().text());
 const pending=await db.job.findFirstOrThrow({where:{entityId:id,kind:"render",status:"pending"}});assert.deepEqual(JSON.parse(pending.payload??"").authoredSlides,{...sealed,sceneRef:null});
 assert.equal((await cancel(api(base(id)+"/cancel",owner.token,{}),scope(id))).status,200);
 assert.equal(network,5);assert.equal(external,0);
 console.log("PASS mixed 64s deck: reviewed source bytes, photo editorial + guided process + statements, exact source narration and captions, three preview/final queue seals, rights revocation and tenant refusal. Hermetic transport and synthetic PCM, no native video or provider calls. Photo bytes: "+(actual?"pinned real CC0 original":"fictional fixture")+".");
}finally{
 globalThis.fetch=beforeFetch;__installTestTransport(null);
 for(const {org,user} of ids){await db.organization.delete({where:{id:org}});await db.user.delete({where:{id:user}});}
 await db.$disconnect();await fs.rm(root,{recursive:true,force:true});
}
