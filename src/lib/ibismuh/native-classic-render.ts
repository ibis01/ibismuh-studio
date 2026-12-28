// MUS04A binding authority for the opted local Classic narration lane only.
// No legacy cloud voice or unmeasured/provider-fallback audio enters this path.
import type { PlanRevision, StudioProject } from "@prisma/client";
import { lstat, readFile } from "node:fs/promises";
import { audioReceiptHash, parseAudioReceipt } from "./audio-receipt";
import { sha256HexBytes } from "./canonical";
import { HttpError, safeAssetPath } from "./dto-mappers";
import { localNarrationIdentity, narrationReceiptMatchesVoice } from "./providers/story-local-tts";
import { isNativeClassicLocal } from "./studio-catalogs";
import type { PlannerOutput } from "./planner-types";
import type { VideoPlanEnvelope } from "./plan-envelope";
import type { StudioRenderTx } from "./studio-render-queue";
import { assertClassicMeasuredWindows, classicLocalSentences, collapseClassic } from "./native-classic-contract";

export async function validateClassicLocalNarration(tx:StudioRenderTx,project:StudioProject,revision:PlanRevision,doc:PlannerOutput,plan:VideoPlanEnvelope,verifyBytes:boolean){
  if(!isNativeClassicLocal(project.lane,project.voice)||doc.lane!=="classic"||project.currentPlanRevisionId!==revision.id||
    project.organizationId!==revision.organizationId||revision.projectId!==project.id||plan.fingerprint!==revision.fingerprint)
    throw new HttpError(409,"Classic local plan identity changed");
  if(project.musicSelectionJson)throw new HttpError(409,"Classic music mixing is not enabled in this foundation");
  const local=localNarrationIdentity(project.voice);
  const row=await tx.audioReceiptRecord.findFirst({where:{projectId:project.id,organizationId:project.organizationId},orderBy:[{createdAt:"desc"},{id:"desc"}]});
  if(!local||!row?.narrationAssetId||!plan.audioReceipt||plan.narration.source==="estimate")throw new HttpError(409,"Classic requires measured local narration and a current plan");
  const receipt=parseAudioReceipt(row.receiptJson);
  const script=doc.scenes.map(s=>s.narration).join("\n\n");
  if(audioReceiptHash(receipt)!==audioReceiptHash(plan.audioReceipt)||
    !narrationReceiptMatchesVoice(receipt,project.voice,script)||collapseClassic(plan.narration.text??"")!==collapseClassic(script)||
    receipt.channels!==1||receipt.sampleRate!==local.sampleRate||receipt.durationMs!==row.durationMs||receipt.sourceHash!==row.sourceHash)
    throw new HttpError(409,"Classic measured narration is stale; regenerate and recompile");
  const asset=await tx.assetRecord.findFirst({where:{id:row.narrationAssetId,projectId:project.id,organizationId:project.organizationId,kind:"audio",assetId:"narration-audio"}});
  if(!asset||asset.contentHash!==receipt.sourceHash||asset.storageKey!==project.id+"/narration-"+receipt.sourceHash+".wav"||
    asset.provider!==local.provider||asset.durationMs!==receipt.durationMs||!Number.isSafeInteger(asset.bytes)||asset.bytes<=44||asset.bytes>64*1024*1024)
    throw new HttpError(409,"Classic local narration asset binding changed");
  try{
    const spans=receipt.sentenceSpans;
    assertClassicMeasuredWindows(spans,receipt.durationMs,1);
    if(plan.beats.length!==doc.scenes.length)throw Error("Classic measured scene count mismatch");
    let cursor=0;
    const windows=doc.scenes.map((s,i)=>{
      const count=classicLocalSentences(s.narration).length;
      if(count<1||cursor+count>spans.length)throw Error("Classic measured sentence coverage mismatch");
      const first=spans[cursor];cursor+=count;
      const last=spans[cursor-1],beat=plan.beats[i];
      if((beat.sceneRef??beat.id)!==s.id||beat.narrationWindow.startMs!==first.startMs||beat.narrationWindow.endMs!==last.endMs)throw Error("Classic measured beat differs from sentence clock");
      return beat.narrationWindow;
    });
    if(cursor!==spans.length)throw Error("Classic measured sentence coverage incomplete");
    assertClassicMeasuredWindows(windows,receipt.durationMs);
  }catch{throw new HttpError(409,"Classic measured narration clock is invalid");}
  if(verifyBytes){
    const file=safeAssetPath(asset.storageKey),info=await lstat(/*turbopackIgnore: true*/file).catch(()=>null);
    if(!info?.isFile()||info.size!==asset.bytes||sha256HexBytes(await readFile(/*turbopackIgnore: true*/file))!==asset.contentHash)
      throw new HttpError(409,"Classic measured narration audio bytes changed or are missing");
  }
  return {receipt,asset};
}
