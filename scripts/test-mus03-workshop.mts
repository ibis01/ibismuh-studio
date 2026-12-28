// Actual local V1/V2/V3 durable compatibility. Pinned parent fb679fef recipe
// digests (computed before V3 code changes), not derived from the new renderer.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {writeFile} from "node:fs/promises";
import {resolveDatabaseUrl} from "../src/lib/ibismuh/datasource-url.mjs";
const url=resolveDatabaseUrl();
if(!url.startsWith("file:")||process.env.NODE_ENV==="production"||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("Disposable local SQLite required");
process.env.DATABASE_URL=url;process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const {db}=await import("../src/lib/db"),{withCtx}=await import("../src/lib/ibismuh/tenant");
const {requestOriginalMusic,cancelOriginalMusic,approveOriginalMusic,listOriginalMusic,runOriginalMusicJob,readOriginalMusicBytes,assertApprovedOriginalMusicTrack}=await import("../src/lib/ibismuh/studio-original-music");
const {claimJob,runWithJobLease,renewLease,LEASE_RENEW_MS}=await import("../src/lib/ibismuh/queue");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");
const {resolveMusicForVideo,autoPickTrack,backfillTrackRights}=await import("../src/lib/ibismuh/music");
const {materialize,remove}=await import("../src/lib/ibismuh/storage");
const {ORIGINAL_MUSIC_PROVIDER,ORIGINAL_MUSIC_PROVIDER_V2,ORIGINAL_MUSIC_PROVIDER_V3,ORIGINAL_MUSIC_VERSION_V2,ORIGINAL_MUSIC_VERSION_V3}=await import("../src/lib/ibismuh/original-music-recipe");
const org=await db.organization.create({data:{name:"MUS03 fixture",slug:"mus03-"+randomUUID()}});
const other=await db.organization.create({data:{name:"MUS03 foreign fixture",slug:"mus03-"+randomUUID()}});
const user=await db.user.create({data:{email:"mus03-"+randomUUID()+"@ibismuh.test",passwordHash:randomUUID(),emailVerifiedAt:new Date()}});
const scope=<T>(fn:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:user.id,role:"owner"},fn);
const foreign=<T>(fn:()=>Promise<T>)=>withCtx({organizationId:other.id,userId:user.id,role:"owner"},fn);
const v1={mood:"documentary",energy:"low",seed:4018,durationSec:15};
const v2={...v1,version:ORIGINAL_MUSIC_VERSION_V2},v3={...v1,version:ORIGINAL_MUSIC_VERSION_V3};
const keys:string[]=[];
try{
  registerDefaultHandlers();
  async function generate(raw:unknown){
    const r=await scope(()=>requestOriginalMusic(raw));
    const j=await db.job.findUniqueOrThrow({where:{id:r.jobId}});
    const lease=await claimJob(j.id,"fixture:music");assert(lease.claimed);assert(j.payload);
    const timer=setInterval(()=>{void renewLease(j.id,lease.leaseToken).catch(()=>undefined);},LEASE_RENEW_MS);
    try{await scope(()=>runWithJobLease(j.id,lease.leaseToken,()=>runOriginalMusicJob(j.entityId,JSON.parse(j.payload as string))));}
    finally{clearInterval(timer);}
    const t=await db.musicTrack.findUniqueOrThrow({where:{id:j.entityId}});keys.push(t.filePath);
    assert.equal(t.isActive,false);
    await assert.rejects(()=>scope(()=>cancelOriginalMusic(j.id)),/already published/);
    assert.equal((await db.job.updateMany({where:{id:j.id,status:"running",leaseToken:lease.leaseToken,cancelRequested:false},data:{status:"done",endedAt:new Date()}})).count,1);
    return {r,j,t};
  }
  const one=await generate(v1);
  assert.equal(one.r.recipeFingerprint,"38101b366669b684549a827fa01d84937cdf65db51fa620f137cfffe1fdeb0ee");
  assert.equal(one.t.sourceProvider,ORIGINAL_MUSIC_PROVIDER);
  assert(!("version" in JSON.parse(one.j.payload as string).controls));
  const oneBytes=await scope(()=>readOriginalMusicBytes(one.t));
  await scope(()=>approveOriginalMusic(one.j.id));
  const beforeOne=await db.musicTrack.findUniqueOrThrow({where:{id:one.t.id}});

  const two=await generate(v2);
  assert.equal(two.r.recipeFingerprint,"8b319d161e72e1560359ecb66991f372ea3d2b232dbdda328e16cd8c5aa77b35");
  assert.equal(two.t.sourceProvider,ORIGINAL_MUSIC_PROVIDER_V2);
  assert.equal(JSON.parse(two.j.payload as string).controls.version,ORIGINAL_MUSIC_VERSION_V2);
  const twoBytes=await scope(()=>readOriginalMusicBytes(two.t));
  await scope(()=>approveOriginalMusic(two.j.id));
  const beforeTwo=await db.musicTrack.findUniqueOrThrow({where:{id:two.t.id}});
  await scope(()=>assertApprovedOriginalMusicTrack(beforeOne));
  await scope(()=>assertApprovedOriginalMusicTrack(beforeTwo));
  await assert.rejects(()=>scope(()=>requestOriginalMusic({...v1,version:"studio-original-v4"})),/Invalid/);

  const three=await generate(v3);
  assert.equal(new Set([one.r.recipeFingerprint,two.r.recipeFingerprint,three.r.recipeFingerprint]).size,3);
  assert.equal(new Set([one.t.id,two.t.id,three.t.id]).size,3);
  assert.equal(new Set([one.t.storageFingerprint,two.t.storageFingerprint,three.t.storageFingerprint]).size,3);
  assert.equal(three.t.sourceProvider,ORIGINAL_MUSIC_PROVIDER_V3);
  assert.equal(JSON.parse(three.t.provenanceJson as string).recipe.version,ORIGINAL_MUSIC_VERSION_V3);
  assert.equal((await scope(()=>requestOriginalMusic(v3))).jobId,three.j.id);
  assert.equal((await scope(listOriginalMusic)).find(r=>r.jobId===three.j.id)?.status,"ready");
  await assert.rejects(()=>scope(()=>assertApprovedOriginalMusicTrack(three.t)),/not approved/);
  await assert.rejects(()=>foreign(()=>readOriginalMusicBytes(three.t)),/not ready/);
  await assert.rejects(()=>foreign(()=>approveOriginalMusic(three.j.id)),/not found/);
  const richBytes=await scope(()=>readOriginalMusicBytes(three.t));
  const file=await scope(()=>materialize(three.t.filePath));
  await writeFile(file,Buffer.from("tampered"));await assert.rejects(()=>scope(()=>approveOriginalMusic(three.j.id)),/missing or changed/);
  await writeFile(file,richBytes);
  await db.musicTrack.update({where:{id:three.t.id},data:{sourceProvider:ORIGINAL_MUSIC_PROVIDER_V2}});
  await assert.rejects(()=>scope(()=>approveOriginalMusic(three.j.id)),/evidence is invalid/);
  await db.musicTrack.update({where:{id:three.t.id},data:{sourceProvider:ORIGINAL_MUSIC_PROVIDER_V3}});
  assert.equal((await scope(()=>approveOriginalMusic(three.j.id))).status,"approved");
  const threeApproved=await db.musicTrack.findUniqueOrThrow({where:{id:three.t.id}});
  await scope(()=>assertApprovedOriginalMusicTrack(threeApproved));
  await scope(()=>backfillTrackRights(three.t.id));assert.deepEqual(await db.musicTrack.findUniqueOrThrow({where:{id:three.t.id}}),threeApproved);
  const video={musicEnabled:true,musicTrackId:three.t.id,musicVolume:null,musicFadeIn:null,musicFadeOut:null,musicDucking:null,musicDuckingIntensity:null,musicMood:null,niche:"documentary",audioDuration:15};
  assert.equal((await scope(()=>resolveMusicForVideo(video)))?.track.id,three.t.id);
  assert.equal(await scope(()=>autoPickTrack("documentary",15)),null);
  await writeFile(file,Buffer.from("tampered"));await assert.rejects(()=>scope(()=>resolveMusicForVideo(video)),/bytes missing or changed/);
  await writeFile(file,richBytes);
  for(const [raw,old,oldBytes,before] of [[v1,one,oneBytes,beforeOne],[v2,two,twoBytes,beforeTwo]] as const){
    assert.equal((await scope(()=>requestOriginalMusic(raw))).jobId,old.j.id);
    assert.deepEqual(await scope(()=>readOriginalMusicBytes(before)),oldBytes);
    await scope(()=>approveOriginalMusic(old.j.id));
    assert.deepEqual(await db.musicTrack.findUniqueOrThrow({where:{id:old.t.id}}),before);
    assert.equal((await db.job.findUniqueOrThrow({where:{id:old.j.id}})).payload,old.j.payload);
    assert.equal((await scope(()=>resolveMusicForVideo({...video,musicTrackId:old.t.id})))?.track.id,old.t.id);
  }
  const queued=await scope(()=>requestOriginalMusic({...v3,seed:4019}));
  assert.equal((await scope(()=>cancelOriginalMusic(queued.jobId))).status,"cancelled");
  assert.equal((await scope(()=>requestOriginalMusic({...v3,seed:4019}))).status,"cancelled");
  const running=await scope(()=>requestOriginalMusic({...v3,seed:4020}));
  const cj=await db.job.findUniqueOrThrow({where:{id:running.jobId}});
  const cl=await claimJob(cj.id,"fixture:cancel-v3");assert(cl.claimed);assert(cj.payload);
  await scope(()=>cancelOriginalMusic(cj.id));
  await assert.rejects(()=>scope(()=>runWithJobLease(cj.id,cl.leaseToken,()=>runOriginalMusicJob(cj.entityId,JSON.parse(cj.payload as string)))),/cancelled/i);
  assert.equal(await db.musicTrack.count({where:{organizationId:org.id}}),3);
  assert.equal(await db.studioProject.count({where:{organizationId:org.id}}),0);
  console.log("MUS03 SQLite PASS: pre-upgrade V1/V2 recipe/payload/approval/bytes unchanged; distinct V3 version/provider/hash; explicit approval; tamper/provider mismatch/tenant/cancel refusals");
}finally{
  for(const key of keys)await scope(()=>remove(key)).catch(()=>undefined);
  await db.organization.deleteMany({where:{id:{in:[org.id,other.id]}}});await db.user.deleteMany({where:{id:user.id}});await db.$disconnect();
}
