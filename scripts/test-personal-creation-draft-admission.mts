// Synthetic, authenticated route regression. Invalid bindings must terminate
// before any provider, production job, asset or project mutation.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {NextRequest} from "next/server";
import {blankCommonCreation,blankStudioBrief} from "../src/lib/ibismuh/common-creation-draft-contract";
import {blankPersonalCreation} from "../src/lib/ibismuh/personal-creation-draft-contract";
import {draftSubmissionHeaders} from "../src/lib/ibismuh/personal-creation-draft-submission-proof";
import {compatibleLane,generationLane} from "../src/lib/ibismuh/generation-flow";
import {LANE_REGISTRY,LANE_UI_META} from "../src/lib/ibismuh/studio-lanes";
const marker="draft-admission-"+randomBytes(5).toString("hex"),secret=randomBytes(32).toString("hex");process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {createSignedToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const common=await import("../src/app/api/videos/creation-draft/route"),studio=await import("../src/app/api/projects/creation-draft/route"),slides=await import("../src/app/api/videos/authored-slides/creation-draft/route");
const videoPost=(await import("../src/app/api/videos/route")).POST,batchPost=(await import("../src/app/api/videos/batch/route")).POST,studioPost=(await import("../src/app/api/projects/route")).POST,slidesPost=(await import("../src/app/api/videos/authored-slides/route")).POST;
const {draftCreationRefusal}=await import("../src/lib/ibismuh/personal-creation-draft-submission");
const orgs:string[]=[],users:string[]=[];
async function session(userId:string,organizationId:string){const s=await db.session.create({data:{userId,organizationId,expiresAt:new Date(Date.now()+3600000)}});return createSignedToken("session",3600,secret,{uid:userId,jti:s.id});}
async function actor(suffix:string){const organizationId=(await db.organization.create({data:{name:marker+suffix,slug:marker+suffix}})).id;orgs.push(organizationId);const user=await db.user.create({data:{email:marker+suffix+"@fixture.test",name:"Fictional",passwordHash:"fixture",emailVerifiedAt:new Date()}});users.push(user.id);await db.membership.create({data:{organizationId,userId:user.id,role:"owner"}});return{organizationId,userId:user.id,cookie:await session(user.id,organizationId)};}
function req(path:string,cookie:string,method="GET",body?:unknown,headers:Record<string,string>={}){return new NextRequest("http://localhost/api/"+path,{method,headers:{cookie:SESSION_COOKIE+"="+cookie,"content-type":"application/json",...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
async function good(r:Response){assert.equal(r.status,200,await r.clone().text());return r.json();}
const where=()=>({organizationId:{in:orgs}});
try{
 const a=await actor("a"),b=await actor("b"),a2=await session(a.userId,a.organizationId);
 const draft={...blankCommonCreation(),topic:"Fictional source",pickedType:"story" as const};
 const native={...blankStudioBrief(),topic:"Fictional native",voice:"jam"};
 const authored=blankPersonalCreation();authored.form.topic="Fictional deck";authored.form.rows=[1,2,3].map(key=>({...authored.form.rows[0],key,layout:"statement" as const,headline:"Slide "+key}));
 async function save(route:typeof common,path:string,data:unknown,expectedRevision:string|null=null){const current=await good(await route.GET(req(path,a.cookie)));return good(await route.PUT(req(path,a.cookie,"PUT",{action:"save",scopeToken:current.scopeToken,expectedRevision,draft:data})));}
 const c=await save(common,"videos/creation-draft",draft),s=await save(studio,"projects/creation-draft",native),v=await save(slides,"videos/authored-slides/creation-draft",authored);
 const body={topic:draft.topic,niche:draft.niche,tone:draft.tone,length:draft.length,voice:draft.voice,ttsSpeed:draft.speed,thumbStyle:draft.thumbStyle,channelId:null,characterId:null,format:draft.format,renderMode:draft.renderMode,lane:compatibleLane(generationLane(draft.pickedType,draft.format,draft.renderMode,false),draft.format,draft.renderMode)};
 const nativeBody={lane:native.lane,title:LANE_UI_META[native.lane].title+": "+native.topic,topic:native.topic,tone:native.tone,aspect:LANE_REGISTRY[native.lane].supportedAspects.includes(native.aspect)?native.aspect:LANE_REGISTRY[native.lane].supportedAspects[0],voice:native.voice};
 const authoredBody={topic:authored.form.topic,rows:authored.form.rows.map(r=>({layout:r.layout,headline:r.headline,durationMs:r.durationMs}))};
 const cases=[["videos","video",videoPost,body,c],["videos/batch","batch",batchPost,{...body,count:draft.batchCount},c],["projects","studio",studioPost,nativeBody,s],["videos/authored-slides","authored",slidesPost,authoredBody,v]] as const;
 for(const [path,op,post,payload,receipt] of cases){
  const headers=draftSubmissionHeaders(receipt);
  assert.equal(await draftCreationRefusal(req(path,a.cookie,"POST",payload,headers),op,payload),null);
  assert.equal(await draftCreationRefusal(req(path,a.cookie,"POST",payload),op,payload),null);
  for(const switched of [b.cookie,a2])assert.equal((await post(req(path,switched,"POST",payload,headers))).status,409);
  assert.equal((await post(req(path,a.cookie,"POST",{...payload,topic:"Stale other form"},headers))).status,409);
 }
 const newer=await save(common,"videos/creation-draft",{...draft,topic:"New immutable revision"},c.revision);assert.notEqual(newer.revision,c.revision);
 assert.equal((await videoPost(req("videos",a.cookie,"POST",body,draftSubmissionHeaders(c)))).status,409);
 // Actual revoked-before-reload read returns cleaned data but does not
 // update the CAS slot. Admission stays blocked even for the cleaned body
 // until the creator explicitly saves it under a newer exact revision.
 const track=await db.musicTrack.create({data:{organizationId:a.organizationId,name:"Fictional metadata-only track",filePath:"fixture-only/never-render.wav",fileSizeBytes:100,durationSec:60,licenseCategory:"org_owned_verified",licenseType:"Fictional fixture rights",licenseEvidence:"Fictional metadata only",commercialUse:true,isActive:true}});
 const withTrack={...draft,music:{...draft.music,enabled:true,trackId:track.id}};
 const trackSaved=await save(common,"videos/creation-draft",withTrack,newer.revision);
 assert.equal(trackSaved.draft.music.trackId,track.id);
 await db.musicTrack.update({where:{id:track.id},data:{isActive:false}});
 const cleaned=await good(await common.GET(req("videos/creation-draft",a.cookie)));
 assert.equal(cleaned.revision,trackSaved.revision);assert.ok(cleaned.warning);
 assert.equal(cleaned.draft.music.trackId,null);assert.equal(cleaned.draft.music.enabled,false);
 const cleanBody={...body,musicEnabled:false,musicTrackId:null};
 assert.equal((await videoPost(req("videos",a.cookie,"POST",cleanBody,draftSubmissionHeaders(cleaned)))).status,409);
 const explicit=await save(common,"videos/creation-draft",cleaned.draft,cleaned.revision);
 assert.notEqual(explicit.revision,cleaned.revision);assert.equal(explicit.warning,null);
 assert.equal(await draftCreationRefusal(req("videos",a.cookie,"POST",cleanBody,draftSubmissionHeaders(explicit)),"video",cleanBody),null);
 for(const [path] of [["videos/creation-draft"],["projects/creation-draft"],["videos/authored-slides/creation-draft"]]){const route=path==="videos/creation-draft"?common:path==="projects/creation-draft"?studio:slides;assert.equal((await good(await route.GET(req(path,b.cookie)))).revision,null);}
 assert.equal(await db.video.count({where:where()}),0);assert.equal(await db.studioProject.count({where:where()}),0);assert.equal(await db.job.count({where:where()}),0);assert.equal(await db.usageRecord.count({where:where()}),0);assert.equal(await db.spendReservation.count({where:where()}),0);
 // Same-session valid creation through the provider-free silent authored entry.
 const created=await slidesPost(req("videos/authored-slides",a.cookie,"POST",authoredBody,draftSubmissionHeaders(v)));
 assert.equal(created.status,201,await created.clone().text());
 assert.equal(await db.video.count({where:{organizationId:a.organizationId}}),1);
 assert.equal(await db.video.count({where:{organizationId:b.organizationId}}),0);
 assert.equal(await db.job.count({where:where()}),0);assert.equal(await db.usageRecord.count({where:where()}),0);assert.equal(await db.spendReservation.count({where:where()}),0);
 console.log("Actual four creation routes refuse switched cookies, stale inputs/revision; same-session and legacy guards; valid silent authored creation; zero other-account/project/job/spend side effects");
}finally{await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();}
