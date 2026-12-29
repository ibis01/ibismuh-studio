// Explicit isolated proof recovery only. This is NOT a production import API,
// original Job reconstruction, or claimed newly synthesized speech.
import assert from "node:assert/strict";
import { createHash,randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { AuthoredSlidesDeckV4,AuthoredSlidesNarrationState } from "../src/lib/ibismuh/authored-slides-contract";
const {DATABASE_URL,IBISMUH_STUDIO_UPLOAD_ROOT,IBISMUH_STUDIO_STORAGE_DRIVER,SL01E2_FIXTURE_VIDEO_ID,SL01E2_RETAINED_RECEIPT,SL01E2_RETAINED_WAV,SL01E2_RETAINED_MP4}=process.env;
if(process.env.NODE_ENV==="production"||process.env.SL01E2_FIXTURE_RESTORE!=="1"||!DATABASE_URL?.startsWith("file:/tmp/")||!IBISMUH_STUDIO_UPLOAD_ROOT?.startsWith("/tmp/")||IBISMUH_STUDIO_STORAGE_DRIVER!=="local"||!SL01E2_FIXTURE_VIDEO_ID||!SL01E2_RETAINED_RECEIPT||!SL01E2_RETAINED_WAV||!SL01E2_RETAINED_MP4)throw Error("Explicit disposable local fixture restore only");
const sha=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
const retained=JSON.parse(await fs.readFile(SL01E2_RETAINED_RECEIPT,"utf8")) as {deck:AuthoredSlidesDeckV4;narration:NonNullable<AuthoredSlidesNarrationState["narration"]>;passes:boolean;final:{fingerprint:string;sha256:string;bytes:number;version:number;frames:number;audioStreams:number;blackFrames:number;narrationFingerprint:string;narrationQc:{sourceSha256:string;sourceSamples:number;audioSamples:number}};download:{authenticatedNormalUI:boolean;sha:string}};
const bytes=await fs.readFile(SL01E2_RETAINED_WAV);
assert.equal(retained.deck.fingerprint,"4f321e78da5fffe21602105151add44e458033829632a65d7398d15d73ca7bf0");assert.equal(sha(bytes),"6127944c0f7062cc08e34b30742d254ec066d0c4bf2f7e275ca116b3971f2ff2");assert.equal(retained.narration.receipt.sourceHash,sha(bytes));
// The retained audition DTO was captured BEFORE approval. The later actual
// final worker receipt and authenticated download prove the approved binding;
// do not edit the retained DTO or claim it records the historical approval.
const mp4=await fs.readFile(SL01E2_RETAINED_MP4);
assert.equal(sha(mp4),"ceee252869b0b8a834527a5b2f5be65b666daca6f204c66444f8be662ed4b772");
assert.equal(retained.passes,true);assert.equal(retained.final.fingerprint,retained.deck.fingerprint);assert.equal(retained.final.version,4);assert.equal(retained.final.frames,1800);assert.equal(retained.final.audioStreams,1);assert.equal(retained.final.blackFrames,0);assert.equal(retained.final.bytes,mp4.length);assert.equal(retained.final.sha256,sha(mp4));assert.equal(retained.final.narrationFingerprint,retained.narration.fingerprint);assert.equal(retained.final.narrationQc.sourceSha256,sha(bytes));assert.equal(retained.final.narrationQc.sourceSamples,2880000);assert.equal(retained.final.narrationQc.audioSamples,2880000);assert.equal(retained.narration.receipt.durationMs,60000);assert.equal(retained.download.authenticatedNormalUI,true);assert.equal(retained.download.sha,sha(mp4));
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {readAuthoredSlidesDeck}=await import("../src/lib/ibismuh/authored-slides-source");
const {readAuthoredNarrationReceipt,getAuthoredNarrationBytes}=await import("../src/lib/ibismuh/authored-slide-narration");
const {canonicalStringify}=await import("../src/lib/ibismuh/canonical");const {withCtx}=await import("../src/lib/ibismuh/tenant");
try{
 assert.equal(await db.providerCredential.count(),1,"Only the isolated native fixture provider sentinel is expected");
 const video=await db.video.findUniqueOrThrow({where:{id:SL01E2_FIXTURE_VIDEO_ID}});assert.equal(await db.video.count(),1);assert.equal(await db.job.count(),0);assert.equal(video.authoredSlideNarrationJson,null);assert.equal(video.hasVoiceover,false);assert.equal(video.hasVideo,false);
 const deck=readAuthoredSlidesDeck(video.authoredSlideDeckJson??"");assert.equal(deck.version,4);if(deck.version!==4)throw Error("V4 fixture required");
 assert.equal(deck.voice,retained.deck.voice);assert.equal(deck.aspect,retained.deck.aspect);
 assert.deepEqual(deck.rows.map(r=>({sceneRef:r.sceneRef,durationMs:r.durationMs,narration:r.narration,spec:r.spec})),retained.deck.rows.map(r=>({sceneRef:r.sceneRef,durationMs:r.durationMs,narration:r.narration,spec:r.spec})));
 // A fresh fixture upload may have a different DB assetId/rights fingerprint;
 // pin actual source content hash and fit if present, not an invented prior id.
 assert.deepEqual(deck.rows.map(r=>r.image?{hash:r.image.contentHash,fit:r.image.fit}:null),retained.deck.rows.map(r=>r.image?{hash:r.image.contentHash,fit:r.image.fit}:null));
 const actor=await db.membership.findFirstOrThrow({where:{organizationId:video.organizationId,role:"owner"},include:{user:true}});assert.ok(actor.user.email.endsWith("@ibismuh.test"));
 const jobId="sl01e2-restored-fixture-"+randomUUID(),leaseToken=1,key=`${video.id}/authored/${deck.fingerprint}/narration-${jobId}-${leaseToken}.wav`;
 const binding={version:1,deckFingerprint:deck.fingerprint,voice:deck.voice,sourceSampleRate:22050,rows:retained.narration.rows,receipt:retained.narration.receipt,key,bytes:bytes.length,jobId,leaseToken};
 const candidate={...binding,fingerprint:sha(canonicalStringify(binding)),approval:null},json=JSON.stringify(candidate);
 // Validate the actual production source receipt against the new deck before
 // writing any fixture bytes. Deliberately no original Job/approval re-created.
 assert.equal(readAuthoredNarrationReceipt({...video,hasVoiceover:true,authoredSlideNarrationJson:json},deck)?.receipt.sourceHash,sha(bytes));
 const target=path.join(IBISMUH_STUDIO_UPLOAD_ROOT,key);await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,bytes,{flag:"wx",mode:0o600});
 try{const changed=await db.video.updateMany({where:{id:video.id,authoredSlideNarrationJson:null,hasVoiceover:false,hasVideo:false},data:{authoredSlideNarrationJson:json,hasVoiceover:true}});assert.equal(changed.count,1);const fresh=await db.video.findUniqueOrThrow({where:{id:video.id}});await withCtx({organizationId:video.organizationId,userId:actor.userId,role:"owner"},async()=>assert.equal(sha(await getAuthoredNarrationBytes(fresh)),sha(bytes)));}catch(e){await db.video.updateMany({where:{id:video.id,authoredSlideNarrationJson:json},data:{authoredSlideNarrationJson:null,hasVoiceover:false}});await fs.rm(target,{force:true});throw e;}
 console.log(JSON.stringify({scope:"Isolated new test fixture only, exact retained E1 PCM/AudioReceipt, no original history/job or approval reconstructed",videoId:video.id,deckFingerprint:deck.fingerprint,sourceHash:sha(bytes),newFixtureFingerprint:candidate.fingerprint,approved:false,originalJobRecreated:false,newSpeech:false}));
}finally{await db.$disconnect();}
