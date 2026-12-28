// Explicit LOCAL-only proof using a supplied previously owner-authorized
// original bed. No music generation, third-party audio, provider calls or
// render execution. Do not register this optional local test in hosted CI.
import assert from "node:assert/strict";
import { randomUUID,createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolveDatabaseUrl } from "../src/lib/ibismuh/datasource-url.mjs";
const url=resolveDatabaseUrl(), original=process.env.TR01_APPROVED_BED;
if(!url.startsWith("file:")||process.env.NODE_ENV==="production"||!original||
  process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("explicit disposable SQLite/local approved bed fixture required");
process.env.DATABASE_URL=url;process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";process.env.IBISMUH_STUDIO_TTS_PROVIDER="flite";
const {db}=await import("../src/lib/db"),{withCtx}=await import("../src/lib/ibismuh/tenant");
const {createProject}=await import("../src/lib/ibismuh/repo");
const {compilePlan,generateNarrationReceipt,repairProject,startRender,resumeRender,cancelActiveRender}=await import("../src/lib/ibismuh/pipeline");
const {approveStudioMusic,parseApprovedMusic,getStudioMusic}=await import("../src/lib/ibismuh/studio-music");
const storage=await import("../src/lib/ibismuh/storage"),hash=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
assert.equal(await db.providerCredential.count(),0);
const bytes=await readFile(original),checksum=hash(bytes);
assert.equal(checksum,"b7c1770e1a302195b12868e012b6872ecc966146b76ac753f4a531bedf84c234","previously authorized original warm bed only");
const nonce=randomUUID(),org=await db.organization.create({data:{name:"TR01 AU02 local fixture",slug:"tr01-au02-"+nonce}});
const user=await db.user.create({data:{email:`tr01-au02-${nonce}@ibismuh.test`,passwordHash:"fixture-no-login",emailVerifiedAt:new Date()}});
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
const scoped=<T>(f:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:user.id,role:"owner"},f);
const key=`tr01-au02/${nonce}/original-bed.wav`;
try{
  await storage.put(key,bytes,{system:true});
  const track=await db.musicTrack.create({data:{organizationId:org.id,name:"Previous original test bed",moods:"calm",durationSec:34,filePath:key,fileSizeBytes:bytes.length,licenseType:"Original owner-authorized test score",licenseEvidence:"Previous original warm bed authorized by owner for local Studio sound comparisons; exact checksum",licenseCategory:"org_owned_verified",commercialUse:true,attributionRequired:false,territory:"*",fingerprint:checksum,storageFingerprint:checksum,sourceProvider:"upload",rightsVerifiedAt:new Date()}});
  const shots=[{narration:"The tea kettle heats fresh water.",visualIntent:"A tea kettle on a stove"},{narration:"The cup is ready for freshly brewed tea.",visualIntent:"Fresh tea cup"}];
  const p=await scoped(()=>createProject({lane:"story",topic:"Preparing tea",voice:"tongtong",script:shots.map(s=>s.narration).join("\n\n"),scenes:shots})),id=p.project.id;
  await scoped(()=>compilePlan(id));
  const measured=await scoped(()=>generateNarrationReceipt(id));
  assert.equal(measured.audioReceipt.provider,"flite");
  const base=measured.planRevision;
  const controls={mode:"cues",cues:[{firstBeatId:base.laneScenes[0].id,trackId:track.id,volume:0.5,mood:"calm",energy:"low"},{firstBeatId:base.laneScenes[1].id,trackId:track.id,volume:0.5,mood:"warm",energy:"low"}],fadeInSec:0.5,fadeOutSec:0.5,duckIntensity:"standard"};
  const approved=await scoped(()=>approveStudioMusic(id,controls));assert.equal(approved.stale,false);
  const old=await db.studioProject.findUniqueOrThrow({where:{id}});const oldApproval=parseApprovedMusic(old.musicSelectionJson);assert.equal(oldApproval?.version,2);assert.equal(oldApproval?.planRevisionId,base.id);
  // Keep a real cancelled job to also exercise the normal Resume entry point.
  const initialJob=await scoped(()=>startRender(id));assert.equal(initialJob.state,"queued");
  await scoped(()=>cancelActiveRender(id));
  const cut=(await scoped(()=>repairProject(id,{op:"scene-transition",sceneRef:base.laneScenes[1].id,expectedPlanRevisionId:base.id,expectedPlanFingerprint:base.fingerprint,transition:{style:"cut",durationMs:0}}))).planRevision;
  assert.equal((await db.studioProject.findUniqueOrThrow({where:{id}})).musicSelectionJson,old.musicSelectionJson);
  assert.equal((await scoped(()=>getStudioMusic(id))).stale,true);
  await assert.rejects(()=>scoped(()=>startRender(id)),/music approval is stale/);
  await assert.rejects(()=>scoped(()=>resumeRender(id)),/music approval is stale/);
  assert.equal(await db.renderJob.count({where:{projectId:id}}),1,"stale Start/Resume allocate nothing");
  const valid=await scoped(()=>approveStudioMusic(id,controls));assert.equal(valid.stale,false);
  const updated=parseApprovedMusic((await db.studioProject.findUniqueOrThrow({where:{id}})).musicSelectionJson);
  assert.equal(updated?.version,2);assert.equal(updated?.planRevisionId,cut.id);assert.equal(updated?.planFingerprint,cut.fingerprint);
  assert.notEqual(updated?.fingerprint,oldApproval?.fingerprint);
  assert.equal(updated?.narrationHash,oldApproval?.narrationHash);
  const job=await scoped(()=>startRender(id));assert.equal(job.state,"queued");
  await scoped(()=>cancelActiveRender(id));
  assert.equal(await db.usageRecord.count({where:{organizationId:org.id}}),0);
  console.log("TR01 real AU02 V2 reapproval PASS: original bed SHA "+checksum+" measured local Flite, stale Start/Resume refusal before allocation, explicit exact reapproval and enqueue+cancel only");
}finally{await storage.remove(key).catch(()=>{});await db.organization.delete({where:{id:org.id}});await db.user.delete({where:{id:user.id}});await db.$disconnect();}
