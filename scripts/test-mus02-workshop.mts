// Actual SQLite + finite local original tracks. V1 protection is pinned to
// the exact parent 2c86375 recipe fingerprint, independent of V2 implementation.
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
const {ORIGINAL_MUSIC_PROVIDER,ORIGINAL_MUSIC_PROVIDER_V2,ORIGINAL_MUSIC_VERSION_V2}=await import("../src/lib/ibismuh/original-music-recipe");
const org=await db.organization.create({data:{name:"MUS02 fixture",slug:"mus02-"+randomUUID()}});
const other=await db.organization.create({data:{name:"MUS02 foreign fixture",slug:"mus02-"+randomUUID()}});
const user=await db.user.create({data:{email:"mus02-"+randomUUID()+"@ibismuh.test",passwordHash:randomUUID(),emailVerifiedAt:new Date()}});
const scope=<T>(fn:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:user.id,role:"owner"},fn);
const foreign=<T>(fn:()=>Promise<T>)=>withCtx({organizationId:other.id,userId:user.id,role:"owner"},fn);
const v1={mood:"documentary",energy:"low",seed:4018,durationSec:15};
const v2={...v1,version:ORIGINAL_MUSIC_VERSION_V2};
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
  const old=await generate(v1);
  assert.equal(old.r.recipeFingerprint,"38101b366669b684549a827fa01d84937cdf65db51fa620f137cfffe1fdeb0ee");
  assert.equal(old.t.sourceProvider,ORIGINAL_MUSIC_PROVIDER);assert(!("version" in JSON.parse(old.j.payload as string).controls));
  const oldBytes=await scope(()=>readOriginalMusicBytes(old.t));
  await scope(()=>approveOriginalMusic(old.j.id));
  const before=await db.musicTrack.findUniqueOrThrow({where:{id:old.t.id}});
  const oldPayload=(await db.job.findUniqueOrThrow({where:{id:old.j.id}})).payload;
  await scope(()=>assertApprovedOriginalMusicTrack(before));
  await assert.rejects(()=>scope(()=>requestOriginalMusic({...v1,version:"studio-original-v3"})),/Invalid/);

  const rich=await generate(v2);
  assert.notEqual(rich.r.recipeFingerprint,old.r.recipeFingerprint);assert.notEqual(rich.t.id,old.t.id);assert.notEqual(rich.t.storageFingerprint,old.t.storageFingerprint);
  assert.equal(rich.t.sourceProvider,ORIGINAL_MUSIC_PROVIDER_V2);
  assert.equal(JSON.parse(rich.t.provenanceJson as string).recipe.version,ORIGINAL_MUSIC_VERSION_V2);
  assert.equal((await scope(()=>requestOriginalMusic(v2))).jobId,rich.j.id);
  assert.equal((await scope(listOriginalMusic)).find(r=>r.jobId===rich.j.id)?.status,"ready");
  await assert.rejects(()=>scope(()=>assertApprovedOriginalMusicTrack(rich.t)),/not approved/);
  await assert.rejects(()=>foreign(()=>readOriginalMusicBytes(rich.t)),/not ready/);
  await assert.rejects(()=>foreign(()=>approveOriginalMusic(rich.j.id)),/not found/);
  const richBytes=await scope(()=>readOriginalMusicBytes(rich.t));
  const file=await scope(()=>materialize(rich.t.filePath));
  await writeFile(file,Buffer.from("tampered"));await assert.rejects(()=>scope(()=>approveOriginalMusic(rich.j.id)),/missing or changed/);
  await writeFile(file,richBytes);

  // A correct FLAC cannot be relabelled to a different recipe/provider version.
  await db.musicTrack.update({where:{id:rich.t.id},data:{sourceProvider:ORIGINAL_MUSIC_PROVIDER}});
  await assert.rejects(()=>scope(()=>approveOriginalMusic(rich.j.id)),/evidence is invalid/);
  await db.musicTrack.update({where:{id:rich.t.id},data:{sourceProvider:ORIGINAL_MUSIC_PROVIDER_V2}});
  const approved=await scope(()=>approveOriginalMusic(rich.j.id));assert.equal(approved.status,"approved");
  const richApproved=await db.musicTrack.findUniqueOrThrow({where:{id:rich.t.id}});
  await scope(()=>assertApprovedOriginalMusicTrack(richApproved));
  const video={musicEnabled:true,musicTrackId:rich.t.id,musicVolume:null,musicFadeIn:null,musicFadeOut:null,musicDucking:null,musicDuckingIntensity:null,musicMood:null,niche:"documentary",audioDuration:15};
  assert.equal((await scope(()=>resolveMusicForVideo(video)))?.track.id,rich.t.id);
  assert.equal(await scope(()=>autoPickTrack("documentary",15)),null);
  await scope(()=>backfillTrackRights(rich.t.id));assert.deepEqual(await db.musicTrack.findUniqueOrThrow({where:{id:rich.t.id}}),richApproved);
  await writeFile(file,Buffer.from("tampered"));await assert.rejects(()=>scope(()=>resolveMusicForVideo(video)),/bytes missing or changed/);
  await writeFile(file,richBytes);
  // V1 identity, bytes, original approval evidence and durable Job payload
  // remain exactly the same after V2, including legacy explicit reuse.
  assert.equal((await scope(()=>requestOriginalMusic(v1))).jobId,old.j.id);
  assert.deepEqual(await scope(()=>readOriginalMusicBytes(before)),oldBytes);
  await scope(()=>approveOriginalMusic(old.j.id));
  assert.deepEqual(await db.musicTrack.findUniqueOrThrow({where:{id:old.t.id}}),before);
  assert.equal((await db.job.findUniqueOrThrow({where:{id:old.j.id}})).payload,oldPayload);
  assert.equal((await scope(()=>resolveMusicForVideo({...video,musicTrackId:old.t.id})))?.track.id,old.t.id);

  const queued=await scope(()=>requestOriginalMusic({...v2,seed:4019}));
  assert.equal((await scope(()=>cancelOriginalMusic(queued.jobId))).status,"cancelled");
  assert.equal((await scope(()=>requestOriginalMusic({...v2,seed:4019}))).status,"cancelled");
  assert.equal(await db.musicTrack.count({where:{organizationId:org.id}}),2);
  assert.equal(await db.studioProject.count({where:{organizationId:org.id}}),0);
  console.log("MUS02 SQLite PASS: pre-upgrade V1 recipe/payload/approval/bytes unchanged; distinct V2 version/provider/hash; explicit approval; tamper/provider mismatch/tenant/cancel refusals");
}finally{
  for(const key of keys)await scope(()=>remove(key)).catch(()=>undefined);
  await db.organization.deleteMany({where:{id:{in:[org.id,other.id]}}});await db.user.deleteMany({where:{id:user.id}});await db.$disconnect();
}
