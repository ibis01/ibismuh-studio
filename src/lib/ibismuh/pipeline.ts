// pipeline.ts — the compile + asset + narration + render pipeline (server-only).
//
// One place owns the expensive truth: compiling plan revisions (the plan-
// revision law: a new render must point to a NEW revision), generating scene
// art and measured narration, and the render job state machine over the ten
// declared stages with fingerprint-scoped caching.
//
// THE LAWS:
//   * compile fail-closed — a plan that cannot be verified is never persisted;
//   * providers may be absent — every degradation is DECLARED via fallback,
//     warnings, and skipped stages (never silent, never a fake success);
//   * render does not silently generate assets — missing art is a
//     retryable-failure that names the repair;
//   * cancellation preserves completed stages; QC failure is needs-repair,
//     NEVER a blind retry.

import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { db } from "@/lib/ibismuh/tenant-db";
import { assertCtx, orgId } from "./tenant";
import { canonicalStringify, sha256Hex, sha256HexBytes } from "./canonical";
import { resolveLane, type VideoType } from "./studio-lanes";
import { studioGeometryForLane, isVoiceId, isNativeClassicLocal, usesDurableStudioRender, supportsLocalNarrationVoiceForLane, isClassicLocalNarrationVoice } from "./studio-catalogs";
import {
  STAGE_ORDER,
  computeStageFingerprint,
  invalidationSet,
  type StageFingerprint,
  type StageId,
} from "./studio-stages";
import {
  FAILURE_POLICIES,
  IllegalTransitionError,
  assertTransition,
  classifyFailure,
  idempotencyKey,
  isRestState,
  isFailureClass,
  type FailureClass,
  type JobState,
  type RenderEvent,
} from "./job-status";
import {
  compilePlanEnvelope,
  parsePlanEnvelope,
  serializePlanEnvelope,
  type AssetManifestEntry,
  type FallbackDecision,
  type NarrationPlan,
  type VideoPlanEnvelope,
} from "./plan-envelope";
import { compileTimeline, type TimelineOpInput } from "./timeline-ops";
import { audioReceiptHash, buildAudioReceipt, serializeAudioReceipt, type AudioReceipt, type SentenceSpan } from "./audio-receipt";
import { RENDERER_VERSION, type LaneScene, type PlannerOutput } from "./planner-types";
import { validateClassicLocalNarration } from "./native-classic-render";
import { classicLocalScript, classicLocalSentences } from "./native-classic-contract";
import { planLane } from "./planners";
// Slice B — the lane payload admission law (the gate above).
import { LanePayloadRefusal, validateLaneScenes } from "./lane-payload";
import { currentLaneContractStamp } from "./lane-contracts";
import { cameraForResolvedStoryAsset } from "./kenburns-quality";
import { verifiedStoryVideo, storyVideoAllowedForPolicy } from "./story-asset-catalog";
import { resolveClassicApprovedStills } from "./classic-local-assets";
import { assembleLane } from "./assemble";
import { storyBoundaryClock, assertStoryBoundaryTimeline, isStoryTransitionStyle } from "./story-boundary";
import { assertStoryMotionClock, assertStoryMotionTimeline } from "./story-motion-contract";
import { buildStoryMotionBindings, rebindStoryMotionFrames, validateStoryMotionSettings, type StoryFocalRegion, type StoryMotionSceneInput } from "./story-motion-binding";
import type { MotionSettings } from "./motion";
import { generateImage } from "./providers/zai-image";
import { synthesizeWav } from "./providers/zai-tts";
import { LocalNarrationError, localNarrationIdentity, localNarrationTextHash, narrationReceiptMatchesVoice, synthesizeLocalNarrationParts } from "./providers/story-local-tts";
import {
  ACTIVE_JOB_STATES,
  HttpError,
  asAspect,
  asJobState,
  errorMessage,
  loadProjectRow,
  mapAsset,
  mapJob,
  mapPlanRevision,
  parseBriefRow,
  parseLaneDoc,
  requireCurrentRevisionRow,
  safeAssetPath,
  tryParseAudioReceipt,
  writeStudioEvent,
} from "./dto-mappers";
import { runQcForProject } from "./qc-engine";
import { ffprobeJson } from "./qc";
import { materialize as materializeStorage, putFromPath, remove as storageRemove, stat as storageStat } from "./storage";
import {
  COMPOSE_LIMITS,
  finalizeStudioArtifact,
  mixStudioAudio,
  prepareCompose,
  renderStudioScenes,
  type ComposeContext,
  type ComposeResult,
  type ComposeSceneInput,
} from "./studio-compositor";
import { evaluateQcGate } from "./render-eligibility";
import { classicCaptionQcMustRecheck, validateClassicMeasuredCaptionCues } from "./classic-measured-captions";
import { validatedStoryCaptionCues } from "./story-caption-style";
import { parseApprovedMusic, validatedStudioMusic, type ApprovedMusic } from "./studio-music";
import { renderStudioMusicMix } from "./studio-audio-mix";
import { measureLoudness } from "./audiomix";
import { kickQueue, LeaseLostError } from "./queue";
import { JobCancelledError } from "./cancel";
import { PermanentJobError } from "./permanent-failure";
import { gateTierRequest } from "./tier-limits";
import { STUDIO_RENDER_KIND, enqueueStudioRenderInTx, lockStudioAdmission, lockStoryPublicationInputs, parseStudioRenderPayload,
  reconcileStudioRenderForProject, storyRenderSnapshot, studioRenderExecution, studioRenderWrite,
  validateStudioRenderBinding, verifyStudioLease, withStudioRenderExecution } from "./studio-render-queue";
import type { AssetDTO, JobDTO, PlanRevisionDTO, StageRunDTO } from "./api-dto";
import type { AssetRecord, PlanRevision, RenderJob, StudioProject } from "@prisma/client";

// ---------- helpers ----------

interface TtsResult {
  wav: Uint8Array;
  durationMs: number;
  sampleRate: number;
  channels: number;
}

/** Image lanes: classic/story always; character's storyboard-fallback scenes. */
function laneNeedsImages(lane: VideoType): boolean {
  return lane === "classic" || lane === "story" || lane === "character";
}

/** Character scenes without rig info default to storyboard art (declared in
 *  the registry's fallback policy — never assumed native). */
function sceneNeedsImage(lane: VideoType, scene: LaneScene): boolean {
  if (!laneNeedsImages(lane)) return false;
  if (lane === "character") {
    const mode = scene.mode ?? scene.pose?.rigMode;
    return mode ? mode === "storyboard-fallback" : true;
  }
  return true;
}

async function writeAssetFile(storageKey: string, bytes: Uint8Array): Promise<void> {
  const filePath = safeAssetPath(storageKey);
  await mkdir(filePath.substring(0, filePath.lastIndexOf("/")), { recursive: true });
  await writeFile(filePath, bytes);
}

/** Reused library bytes live in the configured storage adapter; generated
 * legacy scene bytes remain under db/assets. Resolve either without changing
 * the renderer contract. */
async function materializeAssetPath(storageKey: string): Promise<string> {
  const legacy = safeAssetPath(storageKey);
  if (existsSync(legacy)) return legacy;
  return materializeStorage(storageKey);
}

async function refuseActiveStoryRender(project:StudioProject):Promise<void>{
  if(!usesDurableStudioRender(project.lane,project.voice))return;
  const active=await db.renderJob.findFirst({where:{projectId:project.id,organizationId:orgId(),state:{in:ACTIVE_JOB_STATES}},select:{id:true}});
  if(active)throw new HttpError(409,project.lane==="story"?"cannot modify Story render inputs while a render is active":"cannot modify Classic render inputs while a render is active");
}

// MOT01: the asset decision, current manifest, catalog rights and focal
// metadata must agree. Existing approved legacy camera remains untouched.
function motionFocal(requestJson:string|null):StoryFocalRegion {
  let region:unknown;
  try { region=JSON.parse(requestJson??"{}").focalRegion; } catch { /* reject below */ }
  const aliases:Record<string,StoryFocalRegion>={upper:"top",lower:"bottom","top-left":"upper-left","top-right":"upper-right","bottom-left":"lower-left","bottom-right":"lower-right"};
  if(typeof region!=="string")throw new HttpError(409,"Story motion requires a verified focal region");
  const normalized=aliases[region]??region;
  if(!["left","center","right","top","bottom","upper-left","upper-right","lower-left","lower-right"].includes(normalized))throw new HttpError(409,"Story motion requires a verified focal region");
  return normalized as StoryFocalRegion;
}
async function motionSource(tx:RenderTxClient,project:StudioProject,revision:PlanRevision,plan:VideoPlanEnvelope,scene:LaneScene) {
  const asset=await tx.assetRecord.findFirst({where:{projectId:project.id,organizationId:orgId(),assetId:`img-${scene.id}`,sceneRef:scene.id,kind:"image",sourceKind:"reused"}});
  const manifest=plan.assets.find(a=>a.assetId===asset?.assetId);
  if(!asset||!asset.width||!asset.height||!asset.bytes||!manifest||manifest.mediaKind==="video"||
    canonicalStringify(toManifestEntry(asset,project.organizationId))!==canonicalStringify(manifest))throw new HttpError(409,"Story motion requires a current plan-bound verified still image");
  const policy=JSON.parse(project.briefJson).contentPolicy==="islamic-history"?"islamic-history":"standard";
  const event=await tx.studioEvent.findFirst({where:{projectId:project.id,organizationId:orgId(),stage:"story-asset-decision",sceneRef:scene.id},orderBy:[{createdAt:"desc"},{id:"desc"}]});
  let decision:{status?:string;assetId?:string;planRevisionId?:string;planFingerprint?:string;contentPolicy?:string;approvedContentHash?:string};
  try{decision=JSON.parse(event?.message??"{}");}catch{throw new HttpError(409,"Story motion visual approval is invalid");}
  if(decision.status!=="approved"||!decision.assetId||decision.planRevisionId!==revision.id||decision.planFingerprint!==revision.fingerprint||decision.contentPolicy!==policy||
    (decision.approvedContentHash!==undefined&&decision.approvedContentHash!==asset.contentHash))throw new HttpError(409,"Story motion requires current visual approval; approve the bound still again");
  const library=await tx.mediaAsset.findFirst({where:{id:decision.assetId,organizationId:orgId(),kind:"image",storageKey:asset.storageKey,OR:[{videoId:null},{videoId:project.id}]}});
  if(!library||library.contentHash!==asset.contentHash||library.width!==asset.width||library.height!==asset.height||library.bytes!==asset.bytes||
    library.verificationStatus!=="pass"||!library.sourcePageUrl||!library.licenseLabel||!library.licenseUrl||
    !["approved","provider-licensed","attribution-required"].includes(library.rightsStatus)||(library.attributionRequired&&!library.attributionText)||
    !storyVideoAllowedForPolicy(library,policy==="islamic-history"))throw new HttpError(409,"Story motion requires verified rights-cleared policy-safe still image");
  return {asset,library,focalRegion:motionFocal(library.requestJson)};
}
async function verifyMotionStillBytes(asset:AssetRecord):Promise<void>{
  const info=await storageStat(asset.storageKey);
  if(!info||info.size!==asset.bytes||info.size<=0||info.size>100*1024*1024)throw new HttpError(409,"Story motion source bytes missing or outside still-image budget");
  const file=await materializeStorage(asset.storageKey);
  const h=createHash("sha256");let bytes=0;
  for await(const chunk of createReadStream(/*turbopackIgnore: true*/file)){bytes+=(chunk as Buffer).length;if(bytes>info.size)throw new HttpError(409,"Story motion source bytes changed");h.update(chunk as Buffer);}
  if(bytes!==asset.bytes||h.digest("hex")!==asset.contentHash)throw new HttpError(409,"Story motion source bytes changed");
  // Confirm a real single still, not a video renamed to an image or an
  // animated picture; metadata is bounded by the already-verified file size.
  const image=await sharp(/*turbopackIgnore: true*/file,{limitInputPixels:64_000_000,animated:true}).metadata();
  if(!["jpeg","png","webp","tiff","heif"].includes(image.format??"")||(image.pages??1)!==1||image.width!==asset.width||image.height!==asset.height)
    throw new HttpError(409,"Story motion requires an actual non-animated still with verified dimensions");
  const probe=await ffprobeJson(file);const videos=probe.streams?.filter(s=>s.codec_type==="video")??[];
  if(videos.length!==1||videos[0].width!==asset.width||videos[0].height!==asset.height||probe.streams?.some(s=>s.codec_type==="audio"))throw new HttpError(409,"Story motion source dimensions or still media changed");
}
async function verifyStoryMotionFiles(project:StudioProject,revision:PlanRevision,plan:VideoPlanEnvelope,doc:PlannerOutput):Promise<void>{
  for(const scene of doc.scenes){
    if(!scene.storyMotion)continue;
    const {asset}=await motionSource(db,project,revision,plan,scene);
    await verifyMotionStillBytes(asset);
  }
}

/** Validate the persisted explicit boundary and exact still/stock bindings.
 * Editing requires both fade endpoints to be current verified approved media; no stock/stock fade. Rendering
 * requires refreshed approvals of every reused visual; an old revision has no
 * authority to approve a new timeline or music mix. Bytes are hashed by the
 * normal durable render copy path, not regenerated here. */
export async function validateStoryBoundaryMedia(tx: RenderTxClient, project: StudioProject, approvalRevision: PlanRevision, doc: PlannerOutput, plan: VideoPlanEnvelope, rendering: boolean): Promise<void> {
  if (!doc.scenes.some(s=>s.storyBoundary!==undefined||s.storyMotion!==undefined)) {
    if(plan.timeline.ops.some(o=>o.params?.contract==="story-motion-v1"))throw new HttpError(409,"Story motion camera binding is missing");
    return;
  }
  let contract: ReturnType<typeof storyBoundaryClock>;
  try { contract=storyBoundaryClock(doc.scenes,plan.beats,plan.audioReceipt?.durationMs??null,plan.fps); }
  catch(err){throw new HttpError(400,errorMessage(err));}
  if(!contract||plan.narration.source==="estimate"||!plan.audioReceipt)throw new HttpError(409,"Story boundary requires measured narration");
  const approvalPlan=parsePlanEnvelope(approvalRevision.planJson);
  if(!approvalPlan.audioReceipt||audioReceiptHash(approvalPlan.audioReceipt)!==audioReceiptHash(plan.audioReceipt))
    throw new HttpError(409,"Story narration changed since approved revision; recompile and review");
  try{
    assertStoryBoundaryTimeline(doc.scenes,plan.timeline.ops,contract);
    assertStoryMotionClock(doc.scenes,contract,audioReceiptHash(plan.audioReceipt),plan.width,plan.height);
    assertStoryMotionTimeline(doc.scenes,plan.timeline.ops,contract);
  }catch(err){throw new HttpError(409,errorMessage(err));}
  for(const scene of doc.scenes)if(scene.storyMotion){
    const motion=scene.storyMotion;
    const {asset,library,focalRegion}=await motionSource(tx,project,approvalRevision,approvalPlan,scene);
    const currentManifest=plan.assets.find(a=>a.assetId===asset.assetId);
    if(!currentManifest||canonicalStringify(currentManifest)!==canonicalStringify(toManifestEntry(asset,project.organizationId))||
      motion.assetId!==library.id||motion.assetChecksum!==asset.contentHash||motion.sourceSize.width!==asset.width||motion.sourceSize.height!==asset.height||motion.focalRegion!==focalRegion)
      throw new HttpError(409,"Story motion source binding changed; reset or explicitly reauthor movement");
  }
  const receipt=await tx.audioReceiptRecord.findFirst({where:{projectId:project.id,organizationId:orgId()},orderBy:[{createdAt:"desc"},{id:"desc"}]});
  const parsedReceipt=receipt?tryParseAudioReceipt(receipt.receiptJson):null;
  if(!receipt?.narrationAssetId||!parsedReceipt||receipt.sourceHash!==plan.audioReceipt.sourceHash||audioReceiptHash(parsedReceipt)!==audioReceiptHash(plan.audioReceipt))
    throw new HttpError(409,"Story narration changed; recompile and review");
  const narrationAsset=await tx.assetRecord.findFirst({where:{id:receipt.narrationAssetId,projectId:project.id,organizationId:orgId(),kind:"audio"}});
  if(!narrationAsset||narrationAsset.contentHash!==parsedReceipt.sourceHash)throw new HttpError(409,"Story measured narration asset is unavailable");
  const fadeRefs=new Set(doc.scenes.flatMap(s=>s.storyBoundary&&s.storyBoundary.style!=="cut"?[s.storyBoundary.fromSceneRef,s.id]:[]));
  const rows=await tx.assetRecord.findMany({where:{projectId:project.id,organizationId:orgId(),assetId:{in:doc.scenes.map(s=>`img-${s.id}`)}}});
  const byScene=new Map(rows.map(a=>[a.sceneRef,a]));
  for(const s of doc.scenes){
    const b=s.storyBoundary;
    if(b&&b.style!=="cut"&&byScene.get(b.fromSceneRef)?.kind==="video"&&byScene.get(s.id)?.kind==="video")throw new HttpError(409,"Story stock-to-stock fade is not supported");
  }
  const policy=JSON.parse(project.briefJson).contentPolicy==="islamic-history"?"islamic-history":"standard";
  for(const [i,scene] of doc.scenes.entries()){
    const asset=byScene.get(scene.id);
    if(!fadeRefs.has(scene.id)&&(!rendering||asset?.sourceKind!=="reused"))continue;
    if(!asset||asset.sceneRef!==scene.id||asset.assetId!==`img-${scene.id}`||!["image","video"].includes(asset.kind)||asset.sourceKind!=="reused")
      throw new HttpError(409,"Story fade requires two approved bound visual assets");
    const m=plan.assets.find(a=>a.assetId===asset.assetId);
    const approvedManifest=approvalPlan.assets.find(a=>a.assetId===asset.assetId);
    if(!m||!approvedManifest||canonicalStringify(approvedManifest)!==canonicalStringify(m)||m.contentHash!==asset.contentHash||m.storageKey!==asset.storageKey||
      (asset.kind==="video"&&(m.mediaKind!=="video"||m.durationMs!==asset.durationMs)))
      throw new HttpError(409,"Story asset binding changed; recompile and review");
    const e=await tx.studioEvent.findFirst({where:{projectId:project.id,organizationId:orgId(),stage:"story-asset-decision",sceneRef:scene.id},orderBy:[{createdAt:"desc"},{id:"desc"}]});
    let d:{status?:string;assetId?:string;planRevisionId?:string;planFingerprint?:string;contentPolicy?:string;approvedContentHash?:string};
    try{d=JSON.parse(e?.message??"{}");}catch{throw new HttpError(409,"Story visual approval invalid; review again");}
    if(!d.assetId||d.status!=="approved"||d.planRevisionId!==approvalRevision.id||d.planFingerprint!==approvalRevision.fingerprint||d.contentPolicy!==policy)
      throw new HttpError(409,"Story boundary visual approvals are stale; approve existing assets for current revision");
    const library=await tx.mediaAsset.findFirst({where:{id:d.assetId,organizationId:orgId(),kind:asset.kind,storageKey:asset.storageKey,OR:[{videoId:null},{videoId:project.id}]}});
    if(!library||library.verificationStatus!=="pass"||library.contentHash!==asset.contentHash||
      !library.width||!library.height||library.width!==asset.width||library.height!==asset.height||
      !library.sourcePageUrl||!library.licenseUrl||!library.licenseLabel||!["approved","provider-licensed","attribution-required"].includes(library.rightsStatus)||
      !storyVideoAllowedForPolicy(library,policy==="islamic-history")||
      (library.attributionRequired&&!library.attributionText)||
      (asset.kind==="video"&&(!verifiedStoryVideo(library)||d.approvedContentHash!==asset.contentHash||library.durationMs!==asset.durationMs)))
      throw new HttpError(409,"Story transition requires verified rights-cleared current media");
    const sourceMs=Math.ceil(contract.clock.scenes[i].sourceFrameCount*1000/contract.clock.fps);
    if(asset.kind==="video"&&(!asset.durationMs||asset.durationMs<sourceMs))
      throw new HttpError(409,`Story stock clip ${scene.id} too short: requires ${sourceMs}ms including authored outgoing post-roll; choose longer source or shorter fade`);
  }
}

async function listAssets(projectId: string): Promise<AssetDTO[]> {
  const rows = await db.assetRecord.findMany({
    where: { projectId, organizationId: orgId() },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(mapAsset);
}

function toManifestEntry(row: AssetRecord, tenantId: string): AssetManifestEntry {
  const kinds = ["generated", "uploaded", "stock", "builtin", "reused"];
  if (!kinds.includes(row.sourceKind) || !row.license || !/^[0-9a-f]{64}$/.test(row.contentHash) || !row.storageKey) {
    throw new HttpError(500, `asset "${row.assetId}" is missing provenance — cannot seat it in the manifest`);
  }
  return {
    assetId: row.assetId,
    sourceKind: row.sourceKind as AssetManifestEntry["sourceKind"],
    ...(row.provider ? { sourceRef: row.provider } : {}),
    license: row.license,
    contentHash: row.contentHash,
    ...(row.width ? { width: row.width } : {}),
    ...(row.height ? { height: row.height } : {}),
    ...(row.durationMs ? { durationMs: row.durationMs } : {}),
    ...(row.kind === "video" ? { mediaKind: "video" as const } : {}),
    storageKey: row.storageKey,
    tenantId,
  };
}

function ttsUnavailable(): HttpError {
  return new HttpError(
    502,
    "voice provider unavailable — measured audio requires the TTS provider; estimated timing remains declared",
    `failure-class: provider-auth — ${FAILURE_POLICIES["provider-auth"].detail}`,
  );
}

// ---------- WAV merge (canonical 44-byte PCM headers) ----------

function readWavHeader(bytes: Uint8Array): { sampleRate: number; channels: number; bitsPerSample: number } | null {
  if (bytes.length < 44) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRate = dv.getUint32(24, true);
  const channels = dv.getUint16(22, true);
  const bitsPerSample = dv.getUint16(34, true);
  if (!sampleRate || !channels || !bitsPerSample) return null;
  return { sampleRate, channels, bitsPerSample };
}

function wavDataPayload(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 44) return new Uint8Array();
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 12; offset + 8 <= bytes.length; ) {
    const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const size = dv.getUint32(offset + 4, true);
    if (id === "data") return bytes.subarray(offset + 8, Math.min(bytes.length, offset + 8 + size));
    offset += 8 + size + (size % 2);
  }
  return bytes.subarray(44);
}

function buildWavHeader(dataLen: number, sampleRate: number, channels: number, bits: number): Uint8Array {
  const blockAlign = channels * (bits >> 3);
  const byteRate = sampleRate * blockAlign;
  const out = new Uint8Array(44);
  const dv = new DataView(out.buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) dv.setUint8(offset + i, text.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  dv.setUint32(4, 36 + dataLen, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, channels, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, byteRate, true);
  dv.setUint16(32, blockAlign, true);
  dv.setUint16(34, bits, true);
  writeAscii(36, "data");
  dv.setUint32(40, dataLen, true);
  return out;
}

function mergeWavs(parts: TtsResult[]): TtsResult {
  const first = parts[0];
  const meta = readWavHeader(first.wav) ?? { sampleRate: first.sampleRate, channels: first.channels, bitsPerSample: 16 };
  const payloads: Uint8Array[] = [];
  let total = 0;
  for (const p of parts) {
    const payload = wavDataPayload(p.wav);
    payloads.push(payload);
    total += payload.length;
  }
  const merged = new Uint8Array(44 + total);
  merged.set(buildWavHeader(total, meta.sampleRate, meta.channels, meta.bitsPerSample), 0);
  let offset = 44;
  for (const payload of payloads) {
    merged.set(payload, offset);
    offset += payload.length;
  }
  const bytesPerSample = (meta.bitsPerSample >> 3) * meta.channels;
  const durationMs = bytesPerSample > 0 ? Math.round((total / (meta.sampleRate * bytesPerSample)) * 1000) : 0;
  return { wav: merged, durationMs: Math.max(1, durationMs), sampleRate: meta.sampleRate, channels: meta.channels };
}

// ---------- sentence spans (declared estimate at sentence granularity) ----------

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function proportionalSentenceSpans(sentences: string[], durationMs: number): SentenceSpan[] {
  if (sentences.length === 0 || durationMs <= 0) return [];
  const weights = sentences.map((s) => Math.max(1, s.split(/\s+/).filter(Boolean).length));
  const total = weights.reduce((a, b) => a + b, 0);
  const starts: number[] = [];
  let acc = 0;
  for (let i = 0; i < sentences.length; i++) {
    starts.push(Math.floor((acc / total) * durationMs));
    acc += weights[i];
  }
  const spans: SentenceSpan[] = sentences.map((_, i) => ({
    id: `sent-${i + 1}`,
    startMs: starts[i],
    endMs: i === sentences.length - 1 ? durationMs : Math.max(starts[i + 1], starts[i] + 1),
  }));
  // Enforce the receipt law: ordered spans, none overlapping, none past the audio.
  let prevEnd = 0;
  for (const s of spans) {
    s.startMs = Math.max(s.startMs, prevEnd);
    s.endMs = Math.min(Math.max(s.endMs, s.startMs), durationMs);
    prevEnd = s.endMs;
  }
  return spans;
}

// ---------- compilePlan ----------

/**
 * Compile a NEW plan revision for the project's current brief + measured
 * audio + assets. Fail-closed: a plan that cannot be verified is never
 * persisted, and the previous revision is only superseded AFTER the new one
 * exists.
 */
/** Reject corrupt persisted local selections before provider-capable work. */
function assertProjectStockVoice(lane:string,voice:string):void {
  if (!/^(?:kokoro|piper):/i.test(voice)) return;
  if (!isVoiceId(voice)) throw new HttpError(400, "unknown local stock voice; choose an exact supported identity");
  if (!supportsLocalNarrationVoiceForLane(lane,voice)) throw new HttpError(400, "local narration voices are supported only in Story and Classic; Classic supports Michael and Joe only");
}

export async function compilePlan(
  projectId: string,
  options?: { reuseLaneDoc?: PlannerOutput; transitionBase?: { id:string; fingerprint:string; updatedAt:Date; edit?:"motion-set"|"motion-reset" } },
): Promise<PlanRevisionDTO> {
  const project = await loadProjectRow(projectId);
  assertProjectStockVoice(project.lane,project.voice);
  await refuseActiveStoryRender(project);
  const lane = resolveLane(project.lane);
  const aspect = asAspect(project.aspect);
  const brief = parseBriefRow(project.briefJson);
  const briefHash = sha256Hex(canonicalStringify(brief));
  if (briefHash !== project.briefHash) {
    throw new HttpError(409, "brief hash mismatch — the stored brief does not match its hash; re-save the project before compiling");
  }

  // Stage fingerprint BEFORE work: the declared inputs the compile run used.
  const briefValidate = computeStageFingerprint("brief-validate", lane.type, { briefHash, voiceId: project.voice });
  await writeStudioEvent(projectId, "brief-validate", `brief-validate fingerprint declared (${briefValidate.fingerprint.slice(0, 12)})`);

  // content-plan — a repair passes its MUTATED lane doc (reuseLaneDoc): the
  // repair law is that an amendment recompiles from the edited document,
  // never a fresh LLM draft that would silently overwrite the edit.
  let plannerOutput: PlannerOutput;
  const nativeClassic=isNativeClassicLocal(lane.type,project.voice);
  if(nativeClassic){try{classicLocalScript(brief);}catch(err){throw new HttpError(400,errorMessage(err));}}
  // Recompiling the same opted document preserves deliberate scene edits.
  const existing = (lane.type === "story"||nativeClassic) && project.currentPlanRevisionId
    ? await db.planRevision.findFirst({ where:{id:project.currentPlanRevisionId,projectId,organizationId:orgId(),briefHash} }) : null;
  const existingDoc = existing ? parseLaneDoc(existing.laneDocJson) : null;
  if (options?.transitionBase && (project.currentPlanRevisionId !== options.transitionBase.id || existing?.fingerprint !== options.transitionBase.fingerprint || project.updatedAt.getTime() !== options.transitionBase.updatedAt.getTime()))
    throw new HttpError(409,"Story transition plan changed; reload");
  if (options?.reuseLaneDoc) {
    plannerOutput = options.reuseLaneDoc;
  } else if (existingDoc && (nativeClassic||existingDoc.scenes.some(s => s.storyBoundary !== undefined || s.storyMotion !== undefined))) {
    plannerOutput = existingDoc;
  } else {
    try {
      plannerOutput = await planLane(lane.type, {
        brief,
        aspect,
        fps: project.fps,
        voice: project.voice,
        tone: project.tone || undefined,
      });
    } catch (err) {
      if (err instanceof LanePayloadRefusal) {
        // Slice C — the TYPED PERSISTED REFUSAL branch: the planner failed
        // closed (the lane-valid fallback could not be emitted). The
        // refusal is PERSISTED as a studio event (lane, contract version,
        // failure class, refusal status, the violated laws) BEFORE the
        // typed error propagates — render admission is prevented and the
        // receipt outlives the throw.
        await writeStudioEvent(
          projectId,
          "content-plan",
          `LANE PAYLOAD REFUSED — lane ${err.lane}, contract v${currentLaneContractStamp().version}, failure-class planner-refusal, fallbackStatus refused: ${err.rejections.map((r) => `${r.sceneId}: ${r.code}`).join("; ")}`,
          "error",
        );
        throw new HttpError(
          422,
          `content planner refused: ${errorMessage(err)}`,
          `failure-class: invalid-input — ${FAILURE_POLICIES["invalid-input"].detail}`,
        );
      }
      throw new HttpError(
        500,
        `content planner failed: ${errorMessage(err)}`,
        `failure-class: invalid-input — ${FAILURE_POLICIES["invalid-input"].detail}`,
      );
    }
  }
  if (plannerOutput.lane !== lane.type) {
    throw new HttpError(
      500,
      `planner returned lane "${plannerOutput.lane}" but the project lane is "${lane.type}"`,
      `failure-class: invalid-input — ${FAILURE_POLICIES["invalid-input"].detail}`,
    );
  }
  if (!Array.isArray(plannerOutput.scenes) || plannerOutput.scenes.length === 0) {
    throw new HttpError(500, "planner produced no scenes", `failure-class: invalid-input — ${FAILURE_POLICIES["invalid-input"].detail}`);
  }

  // Slice B — THE LANE PAYLOAD ADMISSION GATE: the envelope's optional lane
  // fields alone cannot protect the lane's meaning (a structurally valid
  // plan could carry zero lane payloads). Before the plan persists and the
  // queue can ever admit it, every scene must satisfy the DECLARED lane's
  // payload law; the refusal is TYPED (LanePayloadRefusal) and names the
  // scene + the violated law — a plan that would render an empty whiteboard
  // or an unsourced ad counter is refused here, at the cheapest seam.
  const payloadVerdict = validateLaneScenes(lane.type, plannerOutput.scenes);
  if (!payloadVerdict.ok) {
    throw new LanePayloadRefusal(payloadVerdict.lane, payloadVerdict.rejections);
  }

  // audio-measure (latest receipt, if any)
  const receiptRow = await db.audioReceiptRecord.findFirst({
    where: { projectId, organizationId: orgId() },
    orderBy: nativeClassic?[{createdAt:"desc"},{id:"desc"}]:{createdAt:"desc"},
  });
  const candidateReceipt = receiptRow ? tryParseAudioReceipt(receiptRow.receiptJson) : null;
  const audioReceipt = narrationReceiptMatchesVoice(candidateReceipt, project.voice, plannerOutput.scenes.map(s => s.narration).join("\n\n")) ? candidateReceipt : null;

  // Story is the first full-HD production lane. Other lanes keep their existing dimensions.
  const geometry = studioGeometryForLane(lane.type, aspect);
  // Resolve approved image cameras BEFORE compiling timeline ops. The committed
  // camera is now shared by preview and render rather than re-planned on export.
  const assetRows = await db.assetRecord.findMany({
    where: { projectId, organizationId: orgId(), kind: lane.type === "story" ? { in: ["image", "video"] } : "image" },
    orderBy: { createdAt: "asc" },
  });
  if (lane.type === "story" && !options?.transitionBase) {
    const keys = assetRows.map((a) => a.storageKey).filter((key): key is string => Boolean(key));
    const library = keys.length ? await db.mediaAsset.findMany({ where: { organizationId: orgId(), kind: "image", storageKey: { in: keys } } }) : [];
    for (const scene of plannerOutput.scenes) {
      if(scene.storyMotion)continue;
      const bound = assetRows.find((a) => a.assetId === `img-${scene.id}`);
      if (bound?.kind === "video") { delete scene.camera; continue; }
      const source = library.find((row) => row.storageKey === bound?.storageKey);
      if (!source?.width || !source.height) continue;
      let meta: Record<string, unknown> = {};
      try { meta = source.requestJson ? JSON.parse(source.requestJson) as Record<string, unknown> : {}; } catch { /* absent focal metadata */ }
      if (typeof meta.focalRegion !== "string") continue;
      const camera = cameraForResolvedStoryAsset({ existingCamera: scene.camera, sceneIndex: scene.index, shotBrief: `${scene.visualIntent} ${scene.narration}`, focalRegion: meta.focalRegion, sourceWidth: source.width, sourceHeight: source.height, outputAspect: geometry.width / geometry.height });
      if (camera) scene.camera = camera;
    }
  }
  // An explicit transition edit changes only derived outgoing post-roll.
  // Preserve original Smart Motion settings, source crop and authored shots.
  if(options?.transitionBase&&!options.transitionBase.edit&&plannerOutput.scenes.some(s=>s.storyMotion)){
    const prior=existing?parsePlanEnvelope(existing.planJson):null;
    if(!prior?.audioReceipt||!audioReceipt||audioReceiptHash(prior.audioReceipt)!==audioReceiptHash(audioReceipt))throw new HttpError(409,"Story motion measured receipt changed; reset movement first");
    const clock=storyBoundaryClock(plannerOutput.scenes,prior.beats,audioReceipt.durationMs,project.fps);
    if(!clock)throw new HttpError(409,"Story motion clock missing");
    for(const [i,s] of plannerOutput.scenes.entries())if(s.storyMotion){
      if(s.storyMotion.programFrameCount!==clock.clock.scenes[i].frameCount)throw new HttpError(409,"Story motion program frames changed; reset movement first");
      if(s.storyMotion.sourceFrameCount!==clock.clock.scenes[i].sourceFrameCount)s.storyMotion=rebindStoryMotionFrames(s.storyMotion,clock.clock.scenes[i].sourceFrameCount);
    }
  }
  // lane-timeline
  let assembled: ReturnType<typeof assembleLane>;
  try {
    assembled = assembleLane({ lane:lane.type, plannerOutput, audioReceipt, width:geometry.width, height:geometry.height, fps:project.fps });
  } catch (err) { throw new HttpError(400,`Story transition compile failed: ${errorMessage(err)}`); }

  // The narration plan states its declared timing source.
  const fullNarration = plannerOutput.scenes.map((s) => s.narration).join("\n\n");
  const source: NarrationPlan["source"] =
    audioReceipt && assembled.timingSource === "sentence-timestamps" ? "sentence-timestamps" : "estimate";
  const narration: NarrationPlan = { source, text: fullNarration, voiceId: project.voice };
  if (source === "estimate") narration.estimatedDurationMs = assembled.totalDurationMs;

  // Asset manifest — honest: empty at plan time is legal (recompile after assets land).
  const assets: AssetManifestEntry[] = assetRows.map((a) => toManifestEntry(a, project.organizationId));

  const fallback: FallbackDecision = {
    mode: plannerOutput.fallback.mode,
    reason: plannerOutput.fallback.reason,
    declared: true,
    perScene: plannerOutput.fallback.perScene,
  };

  const agg = await db.planRevision.aggregate({
    where: { projectId, organizationId: orgId() },
    _max: { revision: true },
  });
  const revision = (agg._max.revision ?? 0) + 1;
  const currentRow = project.currentPlanRevisionId
    ? await db.planRevision.findFirst({ where: { id: project.currentPlanRevisionId, organizationId: orgId() } })
    : null;
  const parentRevision = currentRow ? currentRow.revision : undefined;

  const planId = `plan-${projectId}`;
  let plan: VideoPlanEnvelope;
  try {
    const timeline = compileTimeline(planId, assembled.timeline as TimelineOpInput[]);
    plan = compilePlanEnvelope({
      planId,
      revision,
      ...(parentRevision !== undefined ? { parentRevision } : {}),
      videoType: lane.type,
      briefHash,
      aspect,
      width: geometry.width,
      height: geometry.height,
      fps: project.fps,
      narration,
      ...(audioReceipt ? { audioReceipt } : {}),
      beats: assembled.beats,
      assets,
      timeline,
      fallback,
      rendererVersion: RENDERER_VERSION,
    });
  } catch (err) {
    throw new HttpError(400, `plan compile failed: ${errorMessage(err)}`);
  }

  const persist = async (tx: RenderTxClient) => {
    const revRow = await tx.planRevision.create({
    data: {
      projectId,
      organizationId: orgId(),
      revision,
      parentRevision: parentRevision ?? null,
      status: "draft",
      lane: lane.type,
      schemaVersion: 1,
      fingerprint: plan.fingerprint,
      briefHash,
      planJson: serializePlanEnvelope(plan),
      laneDocJson: canonicalStringify(plannerOutput),
    },
  });

  await tx.planRevision.updateMany({
    where: { projectId, organizationId: orgId(), id: { not: revRow.id }, status: { not: "superseded" } },
    data: { status: "superseded" },
  });
  await tx.studioProject.update({
    where: { id: projectId },
    data: { currentPlanRevisionId: revRow.id, status: "planned" },
  });
  return revRow;
  };
  // Versioned Story edit/recompile coordinates with the durable render admission
  // lock and the same exact project CAS as review. Old revisions are never
  // superseded unless the whole new transaction succeeds.
  const versioned = nativeClassic || lane.type === "story" && (Boolean(options?.transitionBase)||plannerOutput.scenes.some(s=>s.storyBoundary!==undefined||s.storyMotion!==undefined));
  const revRow = versioned ? await db.$transaction(async tx=>{
    await lockStudioAdmission(tx,orgId());
    const guard=await tx.studioProject.updateMany({where:{id:projectId,organizationId:orgId(),updatedAt:project.updatedAt,currentPlanRevisionId:project.currentPlanRevisionId},data:{updatedAt:new Date()}});
    if(guard.count!==1)throw new HttpError(409,nativeClassic?"Classic changed during compilation; reload":"Story changed during transition compilation; reload");
    if(await tx.renderJob.findFirst({where:{projectId,organizationId:orgId(),state:{in:ACTIVE_JOB_STATES}},select:{id:true}}))
      throw new HttpError(409,nativeClassic?"cannot change Classic plan while rendering":"cannot change Story boundary while rendering");
    if(options?.transitionBase) {
      if(!currentRow||currentRow.id!==options.transitionBase.id||currentRow.fingerprint!==options.transitionBase.fingerprint)throw new HttpError(409,"Story transition plan changed");
      // Explicit reset is a safe removal, including when source rights have
      // been revoked. It does not admit render; start/resume/retry still
      // require all remaining authored bindings and current approvals.
      if(options.transitionBase.edit!=="motion-reset")await validateStoryBoundaryMedia(tx,project,currentRow,plannerOutput,plan,false);
    }
    if(!options?.transitionBase&&plannerOutput.scenes.some(s=>s.storyMotion)){
      if(!currentRow)throw new HttpError(409,"Story motion requires existing verified revision");
      await validateStoryBoundaryMedia(tx,project,currentRow,plannerOutput,plan,false);
    }
    return persist(tx);
  }) : await persist(db);
  await writeStudioEvent(projectId, "content-plan", `plan revision ${revision} compiled (fingerprint ${plan.fingerprint.slice(0, 12)})`);

  return mapPlanRevision(revRow);
}

// ---------- assets ----------

/**
 * Generate scene art for every image-needing scene, then RECOMPILE so the
 * manifest seats the new assets and the fingerprint moves (plan-revision law).
 */
export async function generateAssetsForPlan(projectId: string): Promise<AssetDTO[]> {
  const project = await loadProjectRow(projectId);
  await refuseActiveStoryRender(project);
  const lane = resolveLane(project.lane);
  const revRow = await requireCurrentRevisionRow(project);
  const laneDoc = parseLaneDoc(revRow.laneDocJson);
  if(isNativeClassicLocal(project.lane,project.voice)){
    // Verify all approved source bytes before binding any. Serialize the
    // same project/active-render gate as durable admission. Legacy lanes
    // continue through their unchanged provider path below.
    await db.$transaction(async tx=>{
      await lockStudioAdmission(tx,orgId());
      const guard=await tx.studioProject.updateMany({where:{id:projectId,organizationId:orgId(),updatedAt:project.updatedAt,currentPlanRevisionId:revRow.id},data:{updatedAt:new Date()}});
      if(guard.count!==1)throw new HttpError(409,"Classic project changed; reload");
      if(await tx.renderJob.findFirst({where:{projectId,organizationId:orgId(),state:{in:ACTIVE_JOB_STATES}},select:{id:true}}))
        throw new HttpError(409,"cannot bind Classic stills while rendering");
      const approvals=await resolveClassicApprovedStills(tx,project,revRow,laneDoc,true);
      const ids=approvals.map(a=>`img-${a.sceneRef}`);
      await tx.assetRecord.deleteMany({where:{projectId,organizationId:orgId(),kind:{in:["image","video"]},assetId:{notIn:ids}}});
      for(const {sceneRef,library} of approvals){
        if(!library.storageKey||!library.contentHash)throw new HttpError(409,"Classic source missing");
        const assetId=`img-${sceneRef}`;
        const data={kind:"image",sourceKind:"reused",provider:library.provider,storageKey:library.storageKey,contentHash:library.contentHash,width:library.width,height:library.height,durationMs:null,license:library.licenseLabel,sceneRef,bytes:library.bytes};
        await tx.assetRecord.upsert({where:{projectId_assetId:{projectId,assetId}},create:{projectId,organizationId:orgId(),assetId,...data},update:data});
      }
    },{timeout:60_000});
    // A new revision is required; the human explicitly reapproves it.
    await compilePlan(projectId);
    await writeStudioEvent(projectId,"asset-generate","Classic approved stills reused; reapprove against the compiled revision");
    return listAssets(projectId);
  }
  const aspect = asAspect(project.aspect);
  if(lane.type==="story"&&laneDoc.scenes.some(s=>s.storyMotion)){
    const plan=parsePlanEnvelope(revRow.planJson);
    await validateStoryBoundaryMedia(db,project,revRow,laneDoc,plan,true);
    await verifyStoryMotionFiles(project,revRow,plan,laneDoc);
  }
  if (!laneNeedsImages(lane.type)) {
    await writeStudioEvent(projectId, "asset-generate", "lane is image-free, asset stage skipped");
    return listAssets(projectId);
  }

  for (const scene of laneDoc.scenes) {
    if (!sceneNeedsImage(lane.type, scene)) continue;
    const assetId = `img-${scene.id}`;
    const existing = await db.assetRecord.findUnique({
      where: { projectId_assetId: { projectId, assetId } },
    });

    // KB-02: an approved reusable-library image is a hard cache hit. Reuse
    // the exact storage key and provenance; never call a provider again for a
    // creator-approved scene.
    const decisionEvents = await db.studioEvent.findMany({ where: { projectId, organizationId: orgId(), stage: "story-asset-decision", sceneRef: scene.id }, orderBy: { createdAt: "desc" }, take: 1 });
    let approvedAssetId: string | null = null;
    type ApprovedDecision = { status?: string; assetId?: string | null; mediaKind?: string; approvedContentHash?: string; planRevisionId?: string; planFingerprint?: string; contentPolicy?: string };
    let approvedDecision: ApprovedDecision | null = null;
    try { approvedDecision = decisionEvents[0]?.message ? JSON.parse(decisionEvents[0].message) as ApprovedDecision : null; } catch { approvedDecision = null; }
    const briefPolicy = (() => { try { const value = (JSON.parse(project.briefJson) as { contentPolicy?: unknown }).contentPolicy; return value === "islamic-history" ? "islamic-history" : "standard"; } catch { return "standard"; } })();
    if (lane.type === "story" && approvedDecision?.status === "approved") {
      if (!approvedDecision.assetId) throw new Error(`approved story asset for ${scene.id} has no asset ID; refusing generation`);
      if (approvedDecision.planRevisionId !== revRow.id || approvedDecision.planFingerprint !== revRow.fingerprint || approvedDecision.contentPolicy !== briefPolicy) {
        throw new Error(`approved story asset for ${scene.id} is stale for the current plan revision or content policy; review it again`);
      }
      approvedAssetId = approvedDecision.assetId;
    }
    if (approvedAssetId) {
      const library = await db.mediaAsset.findFirst({
        where: { id: approvedAssetId, organizationId: orgId(), kind: { in: ["image", "video"] }, OR: [{ videoId: null }, { videoId: projectId }], rightsStatus: { in: ["approved", "provider-licensed", "attribution-required"] }, storageKey: { not: null } },
      });
      if (!library?.storageKey || !library.contentHash || !library.width || !library.height) throw new Error(`approved story asset ${approvedAssetId} for ${scene.id} is unavailable or has invalid rights/storage; refusing paid fallback`);
      if(scene.storyMotion&&(library.id!==scene.storyMotion.assetId||library.contentHash!==scene.storyMotion.assetChecksum||library.kind!=="image"))
        throw new HttpError(409,"Reset Story motion before replacing its bound still");
      const isVideo = library.kind === "video";
      if (isVideo) {
        const beat = parsePlanEnvelope(revRow.planJson).beats.find((value) => value.sceneRef === scene.id);
        const plan=parsePlanEnvelope(revRow.planJson);
        const boundary=storyBoundaryClock(laneDoc.scenes,plan.beats,plan.audioReceipt?.durationMs??null,plan.fps);
        const neededMs = boundary ? Math.ceil(boundary.clock.scenes[laneDoc.scenes.indexOf(scene)].sourceFrameCount*1000/plan.fps) : beat ? beat.narrationWindow.endMs - beat.narrationWindow.startMs : scene.estimatedDurationMs;
        if (!verifiedStoryVideo(library) || !storyVideoAllowedForPolicy(library, briefPolicy === "islamic-history") || approvedDecision?.mediaKind !== "video" || approvedDecision.approvedContentHash !== library.contentHash || !library.durationMs || library.durationMs < neededMs) {
          throw new Error(`approved stock video ${approvedAssetId} cannot cover ${scene.id} with verified silent rights-cleared bytes; review it again`);
        }
      }
      if (existing?.kind === library.kind && existing.storageKey === library.storageKey && existing.contentHash === library.contentHash) continue;
      await db.assetRecord.upsert({
        where: { projectId_assetId: { projectId, assetId } },
        create: { projectId, organizationId: orgId(), assetId, kind: library.kind, sourceKind: "reused", provider: library.provider, storageKey: library.storageKey, contentHash: library.contentHash, width: library.width, height: library.height, durationMs: isVideo ? library.durationMs : null, license: library.licenseLabel, sceneRef: scene.id, bytes: library.bytes },
        update: { kind: library.kind, sourceKind: "reused", provider: library.provider, storageKey: library.storageKey, contentHash: library.contentHash, width: library.width, height: library.height, durationMs: isVideo ? library.durationMs : null, license: library.licenseLabel, sceneRef: scene.id, bytes: library.bytes },
      });
      await writeStudioEvent(projectId, "asset-generate", `scene ${scene.id} reused approved library ${library.kind} ${library.id}`, "info", scene.id);
      continue;
    }

    if(scene.storyMotion)throw new HttpError(409,"Reapprove the bound still or reset Story motion; generation refused");
    if (existing) continue;

    const prompt = `${scene.visualIntent}, ${project.tone} tone, editorial style, high quality, detailed`;
    const { image, error } = await generateImage(prompt, aspect);
    if (!image) {
      // Declared fallback: gradient boards carry the scene — with the REAL
      // provider failure surfaced (never a silent unavailable).
      await writeStudioEvent(
        projectId,
        "asset-generate",
        `image provider failed for scene ${scene.id} — gradient board fallback declared (${error ?? "unknown"})`,
        "warn",
        scene.id,
      );
      continue;
    }

    const storageKey = `${projectId}/${assetId}.${image.ext}`;
    await writeAssetFile(storageKey, image.png);
    const contentHash = sha256HexBytes(image.png);
    await db.assetRecord.create({
      data: {
        projectId,
        organizationId: orgId(),
        assetId,
        kind: "image",
        sourceKind: "generated",
        provider: "zai-images",
        storageKey,
        contentHash,
        width: image.width,
        height: image.height,
        license: "Generated by Ibismuh Studio — creator owned",
        sceneRef: scene.id,
        bytes: image.png.length,
      },
    });
    await writeStudioEvent(projectId, "asset-generate", `scene ${scene.id} art generated (${image.width}x${image.height})`, "info", scene.id);
  }

  // The plan-revision law: a new render must point to a new revision.
  await compilePlan(projectId);
  return listAssets(projectId);
}

// ---------- repair ----------

/**
 * How a closed repair op maps onto the lane document. Ops that do not map
 * to a deterministic document edit here are DECLARED-not-implemented: the
 * registry lists them, this sandbox answers honestly instead of pretending.
 */
const REPAIR_TEXT_TARGETS: Record<string, "visualIntent" | "narration" | "caption" | "slide-title" | "headline"> = {
  "beat-visual": "visualIntent",
  "scene-art": "visualIntent",
  "beat-caption": "caption",
  "scene-narration": "narration",
  "beat-timing": "narration",
  "slide-content": "slide-title",
  "component-doc": "headline",
};

export interface RepairInput {
  op: string;
  sceneRef?: string;
  instruction?: string;
  expectedPlanRevisionId?: string;
  expectedPlanFingerprint?: string;
  transition?: {style:import("./transitions").TransitionStyle;durationMs:number};
  resetLegacyBoundaries?: boolean;
}

export interface RepairResult {
  planRevision: PlanRevisionDTO;
  changedScene: string | null;
  affectedAssets: string[];
  invalidatedStages: StageId[];
}

export type StoryMotionEditInput =
  | {sceneRef:string;expectedPlanRevisionId:string;expectedPlanFingerprint:string;action:"set";settings:MotionSettings}
  | {sceneRef:string;expectedPlanRevisionId:string;expectedPlanFingerprint:string;action:"reset"};

/** Dedicated Story-only typed edit. No global repair vocabulary bump:
 * previously compiled plans and every other lane retain their existing stamp. */
export async function setStoryMotion(projectId:string,input:StoryMotionEditInput):Promise<RepairResult>{
  const project=await loadProjectRow(projectId);
  if(project.lane!=="story")throw new HttpError(400,"Smart Motion edit is only available for Story");
  await refuseActiveStoryRender(project);
  const revision=await requireCurrentRevisionRow(project);
  if(input.expectedPlanRevisionId!==revision.id||input.expectedPlanFingerprint!==revision.fingerprint)throw new HttpError(409,"Story motion revision changed; reload");
  const doc=parseLaneDoc(revision.laneDocJson);
  const scene=doc.scenes.find(s=>s.id===input.sceneRef);
  if(!scene)throw new HttpError(404,"Story motion scene not found");
  if(input.action==="reset"){
    if(!scene.storyMotion)throw new HttpError(400,"No authored Story motion to reset");
    delete scene.storyMotion; // preserve prior native camera; never regenerate art
  }else if(input.action==="set"){
    try{validateStoryMotionSettings(input.settings);}catch(err){throw new HttpError(400,errorMessage(err));}
    const plan=parsePlanEnvelope(revision.planJson);
    const receipt=plan.audioReceipt;
    if(!receipt||plan.narration.source==="estimate")throw new HttpError(409,"Story motion requires measured narration");
    const clock=storyBoundaryClock(doc.scenes,plan.beats,receipt.durationMs,plan.fps,true);
    if(!clock)throw new HttpError(409,"Story motion clock unavailable");
    const inputs:StoryMotionSceneInput[]=[];
    for(const [i,s] of doc.scenes.entries()){
      try{
        const {asset,library,focalRegion}=await motionSource(db,project,revision,plan,s);
        if(s.id===scene.id)await verifyMotionStillBytes(asset);
        const frame=clock.clock.scenes[i];
        const candidate:StoryMotionSceneInput={sceneRef:s.id,assetId:library.id,assetChecksum:asset.contentHash,receiptHash:audioReceiptHash(receipt),sourceSize:{width:asset.width??0,height:asset.height??0},focalRegion,
          title:s.visualIntent,visual:s.visualIntent,narration:s.narration,camera:"",mood:project.tone,caption:s.caption,programFrameCount:frame.frameCount,sourceFrameCount:frame.sourceFrameCount};
        // Skip other ineligible stills; their existing plans are never rewritten.
        buildStoryMotionBindings({scenes:[candidate],fps:plan.fps,aspect:plan.aspect,settings:input.settings});
        inputs.push(candidate);
      }catch(err){if(s.id===scene.id)throw err;}
    }
    const motion=buildStoryMotionBindings({scenes:inputs,fps:plan.fps,aspect:plan.aspect,settings:input.settings}).find(m=>m.sceneRef===scene.id);
    if(!motion)throw new HttpError(409,"Story motion requires approved measured still");
    scene.storyMotion=motion;
  }else throw new HttpError(400,"Unknown Story motion action");
  const newRev=await compilePlan(projectId,{reuseLaneDoc:doc,transitionBase:{id:revision.id,fingerprint:revision.fingerprint,updatedAt:project.updatedAt,edit:input.action==="set"?"motion-set":"motion-reset"}});
  await writeStudioEvent(projectId,"content-plan",`Story motion ${input.action} on ${scene.id}; new revision ${newRev.revision}; review media and music approvals again`,"info",scene.id);
  return {planRevision:newRev,changedScene:scene.id,affectedAssets:[],invalidatedStages:invalidationSet("scene-render")};
}

/**
 * A scoped repair (master plan Workstream B): ONE declared op bound to ONE
 * scene, never silently destructive — the previous revision stays in
 * history, the new revision links to it via parentRevision, and the event
 * log states exactly what changed and which stages must rerun.
 */
export async function repairProject(projectId: string, input: RepairInput): Promise<RepairResult> {
  const project = await loadProjectRow(projectId);
  await refuseActiveStoryRender(project);
  const lane = resolveLane(project.lane);
  if (!(lane.repairOperations as readonly string[]).includes(input.op)) {
    throw new HttpError(
      400,
      `repair op "${input.op}" is not declared for lane "${lane.type}" (declared: ${lane.repairOperations.join(", ")})`,
    );
  }
  if (input.op !== "scene-transition" && (typeof input.instruction !== "string" || input.instruction.trim().length === 0)) {
    throw new HttpError(400, "a repair requires a non-empty instruction");
  }
  const revRow = await requireCurrentRevisionRow(project);
  const laneDoc = parseLaneDoc(revRow.laneDocJson);
  const instruction = input.instruction?.trim() ?? "";

  // Locate the scoped scene — repairs are scene-scoped by definition.
  const scene = laneDoc.scenes.find((s) => s.id === input.sceneRef) ?? null;
  if (input.sceneRef && !scene) {
    throw new HttpError(404, `scene "${input.sceneRef}" is not part of the current plan`);
  }

  let changedScene: string | null = null;
  const affectedAssets: string[] = [];

  if (input.op === "scene-transition") {
    const t=input.transition;
    if(lane.type!=="story"||!scene||!t||!isStoryTransitionStyle(t.style)||!Number.isSafeInteger(t.durationMs))
      throw new HttpError(400,"Story transition requires a scene and typed catalog transition and duration");
    if(input.expectedPlanRevisionId!==revRow.id||input.expectedPlanFingerprint!==revRow.fingerprint)
      throw new HttpError(409,"Story transition revision changed; reload");
    const i=laneDoc.scenes.indexOf(scene);
    if(i<1)throw new HttpError(400,"first Story scene has no incoming boundary");
    const legacy=laneDoc.scenes.filter(s=>s.storyBoundary?.version===1);
    if(legacy.length&&!input.resetLegacyBoundaries)throw new HttpError(409,"Obsolete Story v1 transitions require explicit replacement; confirm reset of old choices");
    if(input.resetLegacyBoundaries&&!legacy.length)throw new HttpError(400,"Legacy boundary reset requires existing v1 choices");
    if(input.resetLegacyBoundaries)for(const s of legacy)delete s.storyBoundary;
    scene.storyBoundary={version:2,style:t.style,requestedMs:t.durationMs,fromSceneRef:laneDoc.scenes[i-1].id,toSceneRef:scene.id};
    const newRev=await compilePlan(projectId,{reuseLaneDoc:laneDoc,transitionBase:{id:revRow.id,fingerprint:revRow.fingerprint,updatedAt:project.updatedAt}});
    await writeStudioEvent(projectId,"content-plan",`Story boundary ${t.style} ${t.durationMs}ms on ${scene.id}; new revision ${newRev.revision}; review existing media and music approvals again`,"info",scene.id);
    return {planRevision:newRev,changedScene:scene.id,affectedAssets:[],invalidatedStages:invalidationSet("scene-render")};
  }
  if (input.op === "rig-assignment") {
    throw new HttpError(
      400,
      "repair op rig-assignment is declared but no rig library is attached in this sandbox (capability: native-rig unavailable — storyboard fallback is declared per scene)",
    );
  }

  if(scene?.storyMotion&&(input.op==="scene-art"||input.op==="scene-narration"||input.op==="scene-timing"))
    throw new HttpError(409,"Reset Story motion before altering its source or narration");
  if(laneDoc.scenes.some(s=>s.storyMotion)&&(input.op==="scene-narration"||input.op==="scene-timing"))
    throw new HttpError(409,"Reset authored Story motion before changing measured narration");
  const target = REPAIR_TEXT_TARGETS[input.op];
  if (!target) {
    throw new HttpError(400, `repair op "${input.op}" is declared for this lane but not implemented in this sandbox`);
  }
  if (!scene) {
    throw new HttpError(400, `repair op "${input.op}" requires a sceneRef — repairs are scoped to one scene`);
  }

  const before = { visualIntent: scene.visualIntent, narration: scene.narration, caption: scene.caption };
  switch (target) {
    case "visualIntent":
      scene.visualIntent = instruction;
      changedScene = scene.id;
      break;
    case "narration":
      scene.narration = instruction;
      changedScene = scene.id;
      break;
    case "caption":
      scene.caption = instruction.slice(0, 90);
      changedScene = scene.id;
      break;
    case "slide-title":
      if (!scene.slide) throw new HttpError(400, `scene ${scene.id} carries no slide beat to edit`);
      scene.slide = { ...scene.slide, title: instruction.slice(0, 48) };
      changedScene = scene.id;
      break;
    case "headline":
      if (!scene.components?.length) throw new HttpError(400, `scene ${scene.id} carries no components to edit`);
      const headline = scene.components.find((c) => c.kind === "headline");
      if (!headline) throw new HttpError(400, `scene ${scene.id} has no headline component`);
      scene.components = scene.components.map((c) => (c.id === headline.id ? { ...c, props: { ...c.props, text: instruction.slice(0, 80) } } : c));
      changedScene = scene.id;
      break;
  }

  // Scene-art repairs regenerate THIS scene's art only — unrelated scenes
  // keep their assets byte-identical (the stage-fingerprint law).
  const laneNeedsArt = laneNeedsImages(lane.type) && sceneNeedsImage(lane.type, scene);
  if (laneNeedsArt && sceneNeedsImage(lane.type, scene) && (input.op === "scene-art" || input.op === "beat-visual")) {
    const assetId = `img-${scene.id}`;
    const prior = await db.assetRecord.findUnique({ where: { projectId_assetId: { projectId, assetId } } });
    if (prior) {
      // Additive history: supersede by delete-and-recreate of the SAME
      // assetId slot, with the old content hash preserved in the event log.
      await db.assetRecord.delete({ where: { id: prior.id } });
      await writeStudioEvent(
        projectId,
        "asset-generate",
        `repair superseded asset ${assetId} (prior hash ${prior.contentHash.slice(0, 12)})`,
        "info",
        scene.id,
      );
    }
    const aspect = asAspect(project.aspect);
    const prompt = `${scene.visualIntent}, ${project.tone} tone, editorial style, high quality, detailed`;
    const { image, error } = await generateImage(prompt, aspect);
    if (image) {
      const storageKey = `${projectId}/${assetId}.${image.ext}`;
      await writeAssetFile(storageKey, image.png);
      await db.assetRecord.create({
        data: {
          projectId,
          organizationId: orgId(),
          assetId,
          kind: "image",
          sourceKind: "generated",
          provider: "zai-images",
          storageKey,
          contentHash: sha256HexBytes(image.png),
          width: image.width,
          height: image.height,
          license: "Generated by Ibismuh Studio — creator owned",
          sceneRef: scene.id,
          bytes: image.png.length,
        },
      });
      affectedAssets.push(assetId);
      await writeStudioEvent(projectId, "asset-generate", `repair regenerated art for scene ${scene.id} (${image.width}x${image.height})`, "info", scene.id);
    } else {
      // Declared fallback: the gradient board carries the repaired scene.
      await writeStudioEvent(
        projectId,
        "asset-generate",
        `repair could not regenerate art for scene ${scene.id} — gradient board fallback declared (${error ?? "unknown"})`,
        "warn",
        scene.id,
      );
    }
  }

  // Recompile → the new revision links to the amended one via parentRevision.
  // reuseLaneDoc: the mutated document IS the new plan truth — a fresh LLM
  // draft would silently overwrite the repair (never silently destructive).
  const newRev = await compilePlan(projectId, { reuseLaneDoc: laneDoc });

  await writeStudioEvent(
    projectId,
    "content-plan",
    `repair ${input.op} on scene ${scene.id}: ${describeRepairChange(target, before, scene)} — new revision ${newRev.revision}`,
    "info",
    scene.id,
  );

  const invalidated = invalidationSet("scene-render");
  return { planRevision: newRev, changedScene, affectedAssets, invalidatedStages: invalidated };
}

function describeRepairChange(
  target: string,
  before: { visualIntent: string; narration: string; caption?: string },
  scene: LaneScene,
): string {
  const after =
    target === "narration"
      ? scene.narration
      : target === "caption"
        ? (scene.caption ?? "")
        : target === "slide-title"
          ? (scene.slide?.title ?? "")
          : target === "headline"
            ? String(scene.components?.find((c) => c.kind === "headline")?.props.text ?? "")
            : scene.visualIntent;
  const beforeText =
    target === "narration" ? before.narration : target === "caption" ? (before.caption ?? "") : before.visualIntent;
  return `changed ${target}: "${truncate(beforeText, 40)}" → "${truncate(after, 40)}"`;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

// ---------- narration ----------

/**
 * Synthesize + measure the full narration, persist the AudioReceipt, then
 * RECOMPILE so beats ride the measured windows and narration.source upgrades.
 */
export async function generateNarrationReceipt(
  projectId: string,
): Promise<{ audioReceipt: AudioReceipt; planRevision: PlanRevisionDTO; narrationAssetId: string }> {
  const project = await loadProjectRow(projectId);
  await refuseActiveStoryRender(project);
  const revRow = await requireCurrentRevisionRow(project);
  const laneDoc = parseLaneDoc(revRow.laneDocJson);
  if(laneDoc.scenes.some(s=>s.storyMotion))throw new HttpError(409,"Reset authored Story motion before regenerating measured narration");
  assertProjectStockVoice(project.lane,project.voice);
  const voiceId = isVoiceId(project.voice) ? project.voice : "tongtong";

  const fullNarration = laneDoc.scenes
    .map((s) => s.narration.trim())
    .filter(Boolean)
    .join("\n\n");
  if (!fullNarration) throw new HttpError(400, "the lane document carries no narration to measure");

  let result: TtsResult;
  let storySceneParts: TtsResult[] | null = null;
  let measuredSentenceSpans: SentenceSpan[] | null = null;
  const localIdentity = localNarrationIdentity(voiceId);
  if (localIdentity) {
    if (!supportsLocalNarrationVoiceForLane(laneDoc.lane,voiceId)) throw new HttpError(400, "local narration voices are supported only in Story and Classic; Classic supports Michael and Joe only");
    // One local model load for the complete narration, one WAV per sentence.
    // Derive sentence windows from cumulative exact PCM sample counts (avoid rounding drift).
    const sentences = laneDoc.scenes.flatMap(scene => isNativeClassicLocal(project.lane,project.voice)?classicLocalSentences(scene.narration):splitSentences(scene.narration));
    try {
      const batch = await synthesizeLocalNarrationParts(sentences, voiceId);
      result = mergeWavs(batch.parts);
      let cumulativeSamples = 0;
      measuredSentenceSpans = batch.parts.map((part, i) => {
        const startMs = Math.round(cumulativeSamples * 1000 / result.sampleRate);
        cumulativeSamples += (part.wav.length - 44) / 2;
        const endMs = Math.round(cumulativeSamples * 1000 / result.sampleRate);
        return { id: `sent-${i + 1}`, startMs, endMs };
      });
      await writeStudioEvent(projectId, "audio-measure", `local ${localIdentity.model}: ${batch.parts.length} measured sentences, model load ${batch.modelLoadMs}ms, max RSS ${batch.maxRssKiB}KiB`);
    } catch (err) {
      if (err instanceof LocalNarrationError) throw new HttpError(err.status, err.message);
      throw err;
    }
  } else if (fullNarration.length <= 950 && laneDoc.lane !== "story") {
    const single = await synthesizeWav(fullNarration, voiceId);
    if (!single) throw ttsUnavailable();
    result = single;
  } else {
    // Long narration: synthesize per scene and merge the WAV payloads.
    const parts: TtsResult[] = [];
    for (const scene of laneDoc.scenes) {
      const text = scene.narration.trim();
      if (!text) continue;
      const part = await synthesizeWav(text, voiceId);
      if (!part) throw ttsUnavailable();
      parts.push(part);
    }
    if (parts.length === 0) throw ttsUnavailable();
    result = mergeWavs(parts);
    if (laneDoc.lane === "story" && parts.length === laneDoc.scenes.length) storySceneParts = parts;
  }
  if (result.durationMs <= 0 || result.sampleRate <= 0 || result.channels <= 0) {
    throw new HttpError(502, "voice provider returned invalid audio metadata", ttsUnavailable().detail);
  }

  // New Story stock voices use immutable PCM and the existing admission/CAS
  // boundary; legacy Michael/Joe Story storage behavior stays unchanged.
  const stockStory = project.lane === "story" && !!localIdentity && !isClassicLocalNarrationVoice(voiceId);
  if(isNativeClassicLocal(project.lane,project.voice)||stockStory){
    if(!localIdentity||!measuredSentenceSpans?.length)throw new HttpError(409,stockStory?"Story local measured narration receipt required":"Classic local measured narration receipt required");
    const contentHash=sha256HexBytes(result.wav);
    const storageKey=`${projectId}/narration-${contentHash}.wav`;
    const filePath=safeAssetPath(storageKey);
    await mkdir(path.dirname(filePath),{recursive:true});
    try{await writeFile(/*turbopackIgnore: true*/filePath,result.wav,{flag:"wx"});}
    catch(err){if((err as NodeJS.ErrnoException).code!=="EEXIST"||sha256HexBytes(await readFile(/*turbopackIgnore: true*/filePath))!==contentHash)throw new HttpError(409,stockStory?"Story immutable narration storage refused":"Classic immutable narration storage refused");}
    const receipt=buildAudioReceipt({sourceHash:contentHash,narrationTextHash:localNarrationTextHash(fullNarration),durationMs:result.durationMs,sampleRate:result.sampleRate,channels:result.channels,silenceSpans:[],sentenceSpans:measuredSentenceSpans,normalization:{applied:false},provider:localIdentity.provider,model:localIdentity.model});
    // Publish only under the same admission lock and exact initial project
    // identity. The immutable hash file is never overwritten by another take.
    const publishedAt=new Date();
    const asset=await db.$transaction(async tx=>{
      await lockStudioAdmission(tx,orgId());
      if(await tx.renderJob.findFirst({where:{projectId,organizationId:orgId(),state:{in:ACTIVE_JOB_STATES}}}))throw new HttpError(409,stockStory?"cannot change Story narration while rendering":"cannot change Classic narration while rendering");
      const guard=await tx.studioProject.updateMany({where:{id:projectId,organizationId:orgId(),updatedAt:project.updatedAt,currentPlanRevisionId:revRow.id,voice:project.voice},data:{updatedAt:publishedAt}});
      if(guard.count!==1)throw new HttpError(409,stockStory?"Story changed during narration generation; reload":"Classic changed during narration generation; reload");
      const data={storageKey,contentHash,durationMs:result.durationMs,provider:localIdentity.provider,bytes:result.wav.length};
      const a=await tx.assetRecord.upsert({where:{projectId_assetId:{projectId,assetId:"narration-audio"}},create:{projectId,organizationId:orgId(),assetId:"narration-audio",kind:"audio",sourceKind:"generated",license:"Generated — creator owned",...data},update:data});
      await tx.audioReceiptRecord.create({data:{projectId,organizationId:orgId(),sourceHash:contentHash,durationMs:result.durationMs,sampleRate:result.sampleRate,channels:result.channels,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:a.id}});
      return a;
    });
    await writeStudioEvent(projectId,"audio-measure",`${stockStory?"Story":"Classic"} local measured narration: ${result.durationMs}ms @ ${result.sampleRate}Hz`);
    const planRevision=await compilePlan(projectId,{reuseLaneDoc:laneDoc,...(stockStory?{transitionBase:{id:revRow.id,fingerprint:revRow.fingerprint,updatedAt:publishedAt}}:{})});
    return {audioReceipt:receipt,planRevision,narrationAssetId:asset.id};
  }

  const storageKey = `${projectId}/narration.wav`;
  await writeAssetFile(storageKey, result.wav);
  const contentHash = sha256HexBytes(result.wav);
  const narrationProvider = localIdentity?.provider ?? (process.env.IBISMUH_STUDIO_TTS_PROVIDER === "flite" ? "flite" : "zai-tts");
  const narrationModel = localIdentity?.model ?? (process.env.IBISMUH_STUDIO_TTS_PROVIDER === "flite" ? "ffmpeg-flite" : "cogtts");
  const asset = await db.assetRecord.upsert({
    where: { projectId_assetId: { projectId, assetId: "narration-audio" } },
    create: {
      projectId,
      organizationId: orgId(),
      assetId: "narration-audio",
      kind: "audio",
      sourceKind: "generated",
      provider: narrationProvider,
      storageKey,
      contentHash,
      durationMs: result.durationMs,
      license: "Generated — creator owned",
      bytes: result.wav.length,
    },
    update: {
      storageKey,
      contentHash,
      durationMs: result.durationMs,
      provider: narrationProvider,
      bytes: result.wav.length,
    },
  });

  const sentences = splitSentences(fullNarration);
  const sentenceSpans = measuredSentenceSpans ?? (storySceneParts ? (() => {
    let offset = 0;
    const spans: SentenceSpan[] = [];
    for (let i = 0; i < storySceneParts.length; i++) {
      const end = i === storySceneParts.length - 1 ? result.durationMs : Math.min(result.durationMs, offset + storySceneParts[i].durationMs);
      for (const span of proportionalSentenceSpans(splitSentences(laneDoc.scenes[i].narration), end - offset)) {
        spans.push({ id: `sent-${spans.length + 1}`, startMs: offset + span.startMs, endMs: offset + span.endMs });
      }
      offset = end;
    }
    return spans;
  })() : proportionalSentenceSpans(sentences, result.durationMs));
  const receipt = buildAudioReceipt({
    sourceHash: contentHash,
    ...(localIdentity ? { narrationTextHash: localNarrationTextHash(fullNarration) } : {}),
    durationMs: result.durationMs,
    sampleRate: result.sampleRate,
    channels: result.channels,
    silenceSpans: [],
    sentenceSpans,
    normalization: { applied: false },
    provider: narrationProvider,
    model: narrationModel,
  });

  await db.audioReceiptRecord.create({
    data: {
      projectId,
      organizationId: orgId(),
      sourceHash: contentHash,
      durationMs: result.durationMs,
      sampleRate: result.sampleRate,
      channels: result.channels,
      receiptJson: serializeAudioReceipt(receipt),
      narrationAssetId: asset.id,
    },
  });

  await writeStudioEvent(
    projectId,
    "audio-measure",
    `measured audio receipt: ${result.durationMs}ms @ ${result.sampleRate}Hz (${sentenceSpans.length} sentence spans)`,
  );
  const planRevision = await compilePlan(projectId);
  return { audioReceipt: receipt, planRevision, narrationAssetId: asset.id };
}

// ---------- render job state machine ----------

class RenderStageError extends Error {
  constructor(
    public failureClass: FailureClass,
    message: string,
  ) {
    super(message);
    this.name = "RenderStageError";
  }
}

class RenderCancelledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RenderCancelledError";
  }
}

/** Compute all ten declared stage fingerprints from the render's inputs. */
function computeRenderStageFingerprints(args: {
  lane: VideoType;
  captionMode: "clean" | "burned";
  musicMixFingerprint?: string;
  voice: string;
  briefHash: string;
  plan: VideoPlanEnvelope;
  receipt: AudioReceipt | null;
  assetRows: AssetRecord[];
  laneDoc: PlannerOutput;
  imageLane: boolean;
}): Record<StageId, StageFingerprint> {
  const { lane, plan, receipt, assetRows, laneDoc, imageLane } = args;
  const planFingerprint = plan.fingerprint;
  const assetHashes = sha256Hex(assetRows.map((a) => a.contentHash).sort().join("|"));
  const receiptHash = receipt ? audioReceiptHash(receipt) : args.briefHash;
  const geometry = `${plan.width}x${plan.height}@${plan.fps}`;
  const mixKey = args.musicMixFingerprint ? {musicMixFingerprint:args.musicMixFingerprint} : {};

  const sceneFingerprints: Record<string, string> = {};
  for (const scene of laneDoc.scenes) {
    const assetHash = assetRows.find((a) => a.sceneRef === scene.id)?.contentHash ?? "";
    const core: Record<string, unknown> = { id: scene.id, narration: scene.narration, visualIntent: scene.visualIntent };
    if (scene.camera) core.camera = scene.camera;
    if(scene.storyMotion)core.storyMotion=scene.storyMotion;
    if (scene.paths) core.paths = scene.paths;
    if (scene.components) core.components = scene.components;
    if (scene.slide) core.slide = scene.slide;
    if (scene.pose) core.pose = scene.pose;
    if (scene.mode) core.mode = scene.mode;
    sceneFingerprints[scene.id] = sha256Hex(canonicalStringify(core) + assetHash);
  }

  return {
    "brief-validate": computeStageFingerprint("brief-validate", lane, { briefHash: args.briefHash, voiceId: args.voice }),
    "content-plan": computeStageFingerprint("content-plan", lane, { briefHash: args.briefHash, planFingerprint }),
    "asset-generate": imageLane
      ? computeStageFingerprint("asset-generate", lane, { planFingerprint, assetHashes })
      : computeStageFingerprint("asset-generate", lane, { planFingerprint }),
    "asset-normalize": imageLane
      ? computeStageFingerprint("asset-normalize", lane, { assetHashes })
      : computeStageFingerprint("asset-normalize", lane, {}),
    "audio-measure": computeStageFingerprint("audio-measure", lane, { audioReceiptHash: receiptHash }),
    "lane-timeline": computeStageFingerprint("lane-timeline", lane, { planFingerprint, audioReceiptHash: receiptHash }),
    "scene-render": computeStageFingerprint("scene-render", lane, {
      planFingerprint,
      sceneFingerprints: canonicalStringify(sceneFingerprints),
    }),
    "audio-mix": computeStageFingerprint("audio-mix", lane, { audioReceiptHash: receiptHash, ...mixKey }),
    "final-compose": computeStageFingerprint("final-compose", lane, { planFingerprint, geometry, ...mixKey, ...(args.captionMode === "burned" ? { captionMode: "burned" } : {}) }),
    "qc-report": computeStageFingerprint("qc-report", lane, { planFingerprint, qcProfile: plan.qcProfile, ...mixKey }),
  };
}

interface StageContext {
  jobId: string;
  i: number;
  run: StageRunDTO;
  project: StudioProject;
  plan: VideoPlanEnvelope;
  laneDoc: PlannerOutput;
  receipt: AudioReceipt | null;
  assetRows: AssetRecord[];
  imageLane: boolean;
  lane: VideoType;
  captionMode: "clean" | "burned";
  approvedMusic: ApprovedMusic | null;
  /** ADR 0002 — the attempt-local compose state (real media stages). */
  compose: ComposeRunState | null;
  pushEvent: (e: Omit<RenderEvent, "at">) => void;
  onSceneProgress: (done: number, total: number, sceneRef: string) => Promise<void>;
}

/** Attempt-local compose state shared by the three media stages. The scratch
 *  dir is owned by runRenderJob (created by scene-render, removed in its
 *  finally — success, failure, and cancel alike). */
interface ComposeRunState {
  scenes: ComposeSceneInput[];
  narrationPath: string | null;
  ctx: ComposeContext | null;
  scratch: string | null;
  dims: { width: number; height: number } | null;
  fps: number;
  totalMs: number;
  audioPath: string | null;
  result: ComposeResult | null;
}

/**
 * ADR 0002 — per-scene composition durations. Measured receipt wins: the
 * declared estimates are scaled proportionally so the composed video spans
 * exactly the measured narration. Without a receipt the declared estimates
 * stand (an estimate is legal when DECLARED — never silent).
 */
function computeSceneDurationsMs(scenes: LaneScene[], receipt: AudioReceipt | null): Map<string, number> {
  const est = scenes.map((s) => Math.max(500, Math.round(s.estimatedDurationMs || 2000)));
  const sum = est.reduce((a, b) => a + b, 0);
  const out = new Map<string, number>();
  if (receipt && receipt.durationMs > 0 && sum > 0 && scenes.length > 0) {
    let allocated = 0;
    scenes.forEach((s, i) => {
      const isLast = i === scenes.length - 1;
      const d = isLast
        ? Math.max(500, receipt.durationMs - allocated) // absorb the rounding remainder
        : Math.max(500, Math.round((est[i] / sum) * receipt.durationMs));
      allocated += d;
      out.set(s.id, Math.min(d, COMPOSE_LIMITS.maxSceneMs));
    });
  } else {
    scenes.forEach((s, i) => out.set(s.id, Math.min(est[i], COMPOSE_LIMITS.maxSceneMs)));
  }
  return out;
}

async function assertNotCancelled(jobId: string): Promise<void> {
  const fresh = await db.renderJob.findUnique({ where: { id: jobId }, select: { cancelRequested: true } });
  if (fresh?.cancelRequested || await verifyStudioLease()) throw new RenderCancelledError("cancel requested");
}

async function executeStage(stageId: StageId, ctx: StageContext): Promise<void> {
  const { run } = ctx;
  switch (stageId) {
    case "brief-validate": {
      // Real verification: the plan must have been compiled from the brief
      // the project currently carries (legacy rows without a hash are
      // declared unverifiable, not silently trusted).
      if (ctx.project.briefHash && ctx.plan.briefHash && ctx.project.briefHash !== ctx.plan.briefHash) {
        throw new RenderStageError(
          "invalid-input",
          `brief hash mismatch — the plan was compiled from brief ${ctx.plan.briefHash.slice(0, 12)} but the project carries ${ctx.project.briefHash.slice(0, 12)}`,
        );
      }
      run.status = "done";
      run.detail = `brief hash verified (${(ctx.plan.briefHash || "legacy-row").slice(0, 12)})`;
      return;
    }
    case "content-plan": {
      // Real: the envelope fingerprint was verified at parse — this stage
      // records the binding, it does not simulate one.
      run.status = "done";
      run.detail = `plan ${ctx.plan.fingerprint.slice(0, 12)} bound (envelope verified at parse)`;
      return;
    }
    case "asset-generate": {
      if (!ctx.imageLane) {
        run.status = "skipped";
        run.detail = "lane is image-free";
        return;
      }
      const missing = ctx.laneDoc.scenes.filter(
        (s) => sceneNeedsImage(ctx.lane, s) && !ctx.assetRows.some((a) => a.assetId === `img-${s.id}`),
      );
      if (missing.length > 0) {
        // The honest gate: render does not silently generate images.
        throw new RenderStageError("provider-stale-asset", "missing assets — generate assets first");
      }
      run.status = "done";
      run.detail = `${ctx.assetRows.length} scene asset(s) verified`;
      return;
    }
    case "asset-normalize": {
      if (!ctx.imageLane) {
        run.status = "skipped";
        run.detail = "no raster assets to normalize";
        return;
      }
      // Real verification: every raster asset's bytes on disk must still
      // hash to the recorded contentHash — a drifted asset is a stale asset.
      for (const a of ctx.assetRows) {
        let actual: string | null = null;
        try {
          actual = sha256HexBytes(await readFile(await materializeAssetPath(a.storageKey)));
        } catch {
          actual = null;
        }
        if (actual !== a.contentHash) {
          throw new RenderStageError(
            "provider-stale-asset",
            `asset ${a.assetId} bytes no longer match the recorded hash (${actual ? actual.slice(0, 12) : "unreadable"} ≠ ${a.contentHash.slice(0, 12)}) — regenerate the asset`,
          );
        }
      }
      run.status = "done";
      run.detail = `${ctx.assetRows.length} scene media asset(s) hash-verified`;
      return;
    }
    case "audio-measure": {
      if (!ctx.receipt) {
        // An estimate is legal when DECLARED — not a failure.
        run.status = "skipped";
        run.detail = "estimated timing declared (no measured receipt)";
        return;
      }
      // Real probe: the narration file must exist and agree with the receipt
      // (drift is DECLARED in the stage detail — the receipt stands, the
      // compose durations follow it).
      const narration = ctx.compose?.narrationPath ?? null;
      if (narration) {
        try {
          const probe = await ffprobeJson(narration);
          const probeMs = Math.round(Number(probe.format?.duration ?? NaN) * 1000);
          if (Number.isFinite(probeMs) && probeMs > 0 && Math.abs(probeMs - ctx.receipt.durationMs) > 500) {
            run.detail = `measured receipt ${ctx.receipt.durationMs}ms @ ${ctx.receipt.sampleRate}Hz — narration file probes ${probeMs}ms (drift declared, receipt stands)`;
          } else {
            run.detail = `measured receipt ${ctx.receipt.durationMs}ms @ ${ctx.receipt.sampleRate}Hz (file probe agrees)`;
          }
        } catch (err) {
          run.detail = `measured receipt ${ctx.receipt.durationMs}ms @ ${ctx.receipt.sampleRate}Hz (file probe unavailable: ${errorMessage(err).slice(0, 80)})`;
        }
      } else {
        run.detail = `measured receipt ${ctx.receipt.durationMs}ms @ ${ctx.receipt.sampleRate}Hz (narration file not attached)`;
      }
      run.status = "done";
      return;
    }
    case "lane-timeline": {
      // Real structural check: every op that names a scene must name a scene
      // the lane doc actually declares.
      const sceneIds = new Set(ctx.laneDoc.scenes.map((s) => s.id));
      const dangling = ctx.plan.timeline.ops.filter((op) => op.sceneRef && !sceneIds.has(op.sceneRef));
      if (dangling.length > 0) {
        throw new RenderStageError("invalid-input", `timeline references ${dangling.length} unknown scene(s): ${dangling.slice(0, 3).map((op) => op.sceneRef).join(", ")}`);
      }
      run.status = "done";
      run.detail = `${ctx.plan.timeline.ops.length} timeline ops over ${ctx.laneDoc.scenes.length} scene(s)`;
      return;
    }
    case "scene-render": {
      // ADR 0002 — REAL per-scene composition: one ffmpeg segment per scene,
      // cancel-checked before each, progress reported per scene.
      const state = ctx.compose;
      if (!state) throw new RenderStageError("worker-crash", "compose state missing");
      const composeCtx: ComposeContext = {
        jobId: ctx.jobId,
        width: ctx.plan.width,
        height: ctx.plan.height,
        fps: ctx.plan.fps,
        scenes: state.scenes,
        narrationPath: state.narrationPath,
        normalizeStoryNarration: ctx.lane === "story" || isNativeClassicLocal(ctx.project.lane,ctx.project.voice),
        ...(ctx.lane === "story" && ctx.laneDoc.scenes.some(s=>s.storyBoundary!==undefined||s.storyMotion!==undefined) ? {storyTransitions:true} : {}),
        ...(ctx.captionMode === "burned" ? (isNativeClassicLocal(ctx.project.lane,ctx.project.voice)
          ? {classicMeasuredCaptions:validateClassicMeasuredCaptionCues(ctx.plan.timeline.ops,ctx.laneDoc.scenes,ctx.plan.beats,ctx.receipt,ctx.plan.fps)}
          : {storyCaptions:validatedStoryCaptionCues(ctx.plan.timeline.ops,ctx.laneDoc.scenes.map(s=>s.narration).join(" "),ctx.receipt?.durationMs??0)}) : {}),
        checkCancelled: async () => {
          await assertNotCancelled(ctx.jobId);
        },
        onSceneDone: async (done, total) => {
          const sceneRef = state.scenes[Math.min(done, total) - 1]?.sceneRef ?? String(done);
          await ctx.onSceneProgress(done, total, sceneRef);
        },
      };
      state.ctx = composeCtx;
      const prepared = prepareCompose(composeCtx);
      state.scratch = prepared.scratch;
      state.dims = prepared.dims;
      state.fps = prepared.fps;
      state.totalMs = prepared.totalMs;
      await renderStudioScenes(composeCtx, prepared.scratch, prepared.dims, prepared.fps);
      run.status = "done";
      run.detail = `${state.scenes.length} scene segment(s) encoded (ffmpeg)`;
      return;
    }
    case "audio-mix": {
      // ADR 0002 — REAL audio: narration resampled to 48 kHz stereo AAC, or
      // the declared silent mix at the composed total duration.
      const state = ctx.compose;
      if (!state || !state.ctx || !state.scratch) {
        throw new RenderStageError("worker-crash", "compose state missing — scene-render must run first");
      }
      if (ctx.approvedMusic) {
        const inputs = await validatedStudioMusic(ctx.project,ctx.approvedMusic,state.scratch);
        if(!inputs||inputs.totalMs!==state.totalMs)throw new RenderStageError("invalid-input","approved sound mix no longer matches composed timeline");
        const mix = await renderStudioMusicMix({...inputs,scratch:state.scratch,checkCancelled:state.ctx.checkCancelled});
        state.audioPath=mix.audioPath;
        run.status="done";
        run.detail=`Approved background music ${ctx.approvedMusic.trackName}; mix ${ctx.approvedMusic.fingerprint.slice(0,12)} · ${mix.measurement.integratedLUFS} LUFS · ${mix.measurement.truePeakDBTP} dBTP${mix.speechFirst?` · ${mix.speechFirst.recipe} voice ${mix.speechFirst.leveledVoice.integratedLUFS} LUFS`:""}`;
        return;
      }
      state.audioPath = await mixStudioAudio(state.ctx, state.scratch, state.totalMs);
      run.status = "done";
      run.detail = ctx.receipt
        ? ctx.lane === "story"
          ? "Story narration normalized toward −16 LUFS in 48 kHz stereo AAC against the measured receipt"
          : "narration mixed to 48 kHz stereo AAC against the measured receipt"
        : "silent mix declared (no measured narration)";
      return;
    }
    case "final-compose": {
      // ADR 0002 — REAL composition: concat + mux + faststart, then ffprobe
      // validation. A failed validation is a failed compose.
      const state = ctx.compose;
      if (!state || !state.ctx || !state.scratch || !state.dims || !state.audioPath) {
        throw new RenderStageError("worker-crash", "compose state missing — scene-render/audio-mix must run first");
      }
      state.result = await finalizeStudioArtifact(state.ctx, state.scratch, state.dims, state.fps, state.totalMs, state.audioPath);
      if(ctx.approvedMusic){
        const m=await measureLoudness(state.result.finalPath);
        if(!m||!Number.isFinite(m.integratedLUFS)||!Number.isFinite(m.truePeakDBTP)||Math.abs(m.integratedLUFS+16)>2||m.truePeakDBTP>-1)throw new RenderStageError("qc-failure","final delivered music mix failed decoded loudness/true peak validation");
        const credits=ctx.approvedMusic.mode==="cues"?ctx.approvedMusic.trackReceipts.map(t=>`${t.trackName}: ${t.licenseType} · ${t.attributionText??"no attribution required"}`).join("; "):`${ctx.approvedMusic.licenseType} · ${ctx.approvedMusic.attributionText??"no attribution required"}`;
        state.result.validation.checks.push({id:"approved-music-mix",pass:true,detail:`${ctx.approvedMusic.fingerprint} · ${m.integratedLUFS} LUFS · ${m.truePeakDBTP} dBTP · ${credits}`});
      }
      run.status = "done";
      const passed = state.result.validation.checks.filter((c) => c.pass).length;
      run.detail = `${state.result.width}x${state.result.height}@${state.result.fps} composed — ${state.result.bytes} bytes, validation ${passed}/${state.result.validation.checks.length} pass${ctx.captionMode === "burned" ? ` · ${state.ctx.storyCaptions?.length ?? 0} visible caption cues` : ""}`;
      return;
    }
    case "qc-report": {
      const qc = await runQcForProject(ctx.project.id);
      if (qc.overall === "fail") {
        const failing = qc.checks.filter((c) => !c.pass && c.severity === "fail");
        run.status = "failed";
        run.detail = `QC gate failed — ${failing.length} failing check(s)`;
        throw new RenderStageError("qc-failure", `QC gate failed — ${failing.map((c) => c.id).join(", ")}`);
      }
      run.status = "done";
      if (qc.overall === "warn") {
        const warns = qc.checks.filter((c) => !c.pass).length;
        run.detail = `QC completed with ${warns} warning(s)`;
        ctx.pushEvent({ stage: stageId, status: "done", detail: `QC warn: ${qc.checks.find((c) => !c.pass)?.message ?? "quality warnings declared"}` });
      } else {
        run.detail = "QC passed";
      }
      return;
    }
  }
}

// A durable Story worker may only change rows under its exact generic lease.
function renderJobUpdate(args:{where:{id:string};data:Record<string,unknown>}):Promise<RenderJob>{
  if(!studioRenderExecution())return db.renderJob.update(args);
  return studioRenderWrite(tx=>tx.renderJob.update(args));
}
async function cancelLegacyJobRow(
  jobId: string,
  completed: number,
  total: number,
  events: RenderEvent[],
  stageRuns: StageRunDTO[] | null,
): Promise<void> {
  const job = await db.renderJob.findUnique({ where: { id: jobId } });
  if (!job) return;
  try {
    assertTransition(asJobState(job.state), "cancelled");
  } catch {
    return; // already settled
  }
  events.push({ at: Date.now(), stage: "cancel", status: "failed", failureClass: "user-cancelled", detail: "cancelled by user" });
  await db.renderJob.update({
    where: { id: jobId },
    data: {
      state: "cancelled",
      failureClass: "user-cancelled",
      failureDetail: `completed stages preserved (${completed}/${total})`,
      label: "Cancelled",
      endedAt: new Date(),
      cancelRequested: true,
      ...(stageRuns ? { stagesJson: canonicalStringify(stageRuns) } : {}),
      eventsJson: canonicalStringify(events),
    },
  });
  await db.studioProject.update({ where: { id: job.projectId }, data: { status: "planned" } });
}

async function handleLegacyRenderFailure(
  jobId: string,
  projectId: string,
  err: unknown,
  stageRuns: StageRunDTO[],
  events: RenderEvent[],
  completedStages: number,
): Promise<void> {
  try {
    const job = await db.renderJob.findUnique({ where: { id: jobId } });
    if (!job) return;
    const activeRun = stageRuns.find((r) => r.status === "running");

    if (err instanceof RenderCancelledError) {
      if (activeRun) {
        activeRun.status = "skipped";
        activeRun.detail = "interrupted by user — completed scenes preserved";
      }
      await cancelLegacyJobRow(jobId, completedStages, STAGE_ORDER.length, events, stageRuns);
      return;
    }

    const cls =
      err instanceof RenderStageError
        ? classifyFailure(err.failureClass)
        : classifyFailure(errorMessage(err));
    const policy = FAILURE_POLICIES[cls];
    const message = errorMessage(err);
    if (activeRun && activeRun.status === "running") activeRun.status = "failed";
    events.push({ at: Date.now(), stage: activeRun?.stage ?? "render", status: "failed", failureClass: cls, detail: message.slice(0, 300) });

    const persistFailure = (data: Record<string, unknown>) =>
      db.renderJob.update({
        where: { id: jobId },
        data: { ...data, stagesJson: canonicalStringify(stageRuns), eventsJson: canonicalStringify(events) },
      });

    if (cls === "qc-failure") {
      try {
        assertTransition(asJobState(job.state), "quality-failure");
        await persistFailure({ state: "quality-failure", failureClass: cls, failureDetail: message.slice(0, 300), label: policy.label, endedAt: new Date() });
        assertTransition("quality-failure", "needs-repair");
        await db.renderJob.update({ where: { id: jobId }, data: { state: "needs-repair", label: "Needs repair" } });
        await db.studioProject.update({ where: { id: projectId }, data: { status: "needs-repair" } });
        await writeStudioEvent(projectId, "qc-report", `render needs repair — ${message.slice(0, 200)}`, "warn");
      } catch (transitionErr) {
        if (transitionErr instanceof IllegalTransitionError) {
          await db.renderJob.update({ where: { id: jobId }, data: { eventsJson: canonicalStringify(events) } });
          return;
        }
        throw transitionErr;
      }
      return;
    }

    const nextRetry = job.retryCount + 1;
    const toState: JobState = policy.maxRetries > 0 && nextRetry <= policy.maxRetries ? "retryable-failure" : "failed";
    try {
      assertTransition(asJobState(job.state), toState);
    } catch (transitionErr) {
      if (transitionErr instanceof IllegalTransitionError) {
        // The job moved under us (e.g. user cancelled) — leave its truth alone.
        await db.renderJob.update({ where: { id: jobId }, data: { eventsJson: canonicalStringify(events) } });
        return;
      }
      throw transitionErr;
    }
    await persistFailure({
      state: toState,
      failureClass: cls,
      failureDetail: `${message.slice(0, 200)} — ${policy.detail}`,
      label: (message || policy.label).slice(0, 120),
      retryCount: nextRetry,
      endedAt: new Date(),
    });
    await db.studioProject.update({ where: { id: projectId }, data: { status: "failed" } });
    await writeStudioEvent(projectId, "render", `render failed (${policy.label}): ${message.slice(0, 200)}`, "error");
  } catch {
    // Failure handling must never throw — the row keeps its last persisted truth.
  }
}

async function cancelJobRow(
  jobId: string,
  completed: number,
  total: number,
  events: RenderEvent[],
  stageRuns: StageRunDTO[] | null,
): Promise<void> {
  if(!studioRenderExecution())return cancelLegacyJobRow(jobId,completed,total,events,stageRuns);
  const job = await db.renderJob.findUnique({ where: { id: jobId } });
  if (!job) return;
  try {
    assertTransition(asJobState(job.state), "cancelled");
  } catch {
    return; // already settled
  }
  events.push({ at: Date.now(), stage: "cancel", status: "failed", failureClass: "user-cancelled", detail: "cancelled by user" });
  await studioRenderWrite(async tx=>{
  await tx.renderJob.update({
    where: { id: jobId },
    data: {
      state: "cancelled",
      failureClass: "user-cancelled",
      failureDetail: `completed stages preserved (${completed}/${total})`,
      label: "Cancelled",
      endedAt: new Date(),
      cancelRequested: true,
      ...(stageRuns ? { stagesJson: canonicalStringify(stageRuns) } : {}),
      eventsJson: canonicalStringify(events),
    },
  });
  await tx.studioProject.update({ where: { id: job.projectId }, data: { status: "planned" } });
  },true);
}

async function handleRenderFailure(
  jobId: string,
  projectId: string,
  err: unknown,
  stageRuns: StageRunDTO[],
  events: RenderEvent[],
  completedStages: number,
): Promise<void> {
  if(!studioRenderExecution())return handleLegacyRenderFailure(jobId,projectId,err,stageRuns,events,completedStages);
  try {
    const job=await db.renderJob.findUnique({where:{id:jobId}});
    if(!job)return;
    const activeRun=stageRuns.find(r=>r.status==="running");
    if(err instanceof RenderCancelledError){
      if(activeRun){activeRun.status="skipped";activeRun.detail="interrupted by user — completed stages recorded";}
      await cancelJobRow(jobId,completedStages,STAGE_ORDER.length,events,stageRuns);return;
    }
    const cls=err instanceof RenderStageError?classifyFailure(err.failureClass):classifyFailure(errorMessage(err));
    const policy=FAILURE_POLICIES[cls],message=errorMessage(err);
    if(activeRun)activeRun.status="failed";
    events.push({at:Date.now(),stage:activeRun?.stage??"render",status:"failed",failureClass:cls,detail:message.slice(0,300)});
    const retry=job.retryCount+1;
    const toState:JobState=cls==="qc-failure"?"needs-repair":policy.maxRetries>0&&retry<=policy.maxRetries?"retryable-failure":"failed";
    if(cls==="qc-failure"){assertTransition(asJobState(job.state),"quality-failure");assertTransition("quality-failure","needs-repair");}
    else assertTransition(asJobState(job.state),toState);
    await studioRenderWrite(async tx=>{
      await tx.renderJob.update({where:{id:jobId},data:{state:toState,failureClass:cls,failureDetail:message.slice(0,300),
        label:cls==="qc-failure"?"Needs repair":policy.label,retryCount:cls==="qc-failure"?job.retryCount:retry,
        endedAt:new Date(),stagesJson:canonicalStringify(stageRuns),eventsJson:canonicalStringify(events)}});
      await tx.studioProject.update({where:{id:projectId},data:{status:cls==="qc-failure"?"needs-repair":"failed"}});
      await tx.studioEvent.create({data:{organizationId:orgId(),projectId,stage:cls==="qc-failure"?"qc-report":"render",
        level:cls==="qc-failure"?"warn":"error",message:`render failed (${policy.label}): ${message.slice(0,200)}`}});
    });
  }catch(failure){
    if(studioRenderExecution())throw failure;
    // Legacy direct failure handling retains the last persisted truth.
  }
}

async function runRenderJob(jobId: string): Promise<void> {
  let job = await db.renderJob.findUnique({ where: { id: jobId } });
  if (!job) return;
  const project = await db.studioProject.findFirst({ where: { id: job.projectId, organizationId: orgId() } });
  if (!project) return;

  const stageRuns: StageRunDTO[] = STAGE_ORDER.map((stage) => ({ stage, status: "pending", fingerprint: "", inputs: {} }));
  const events: RenderEvent[] = [];
  let completedStages = 0;
  let compose: ComposeRunState | null = null;
  let inputScratch: string|null=null;
  let ownArtifact: string|null=null;

  const persist = async (data: Record<string, unknown> = {}): Promise<RenderJob> => {
    job = await renderJobUpdate({
      where: { id: jobId },
      data: { ...data, stagesJson: canonicalStringify(stageRuns), eventsJson: canonicalStringify(events) },
    });
    return job;
  };
  const pushEvent = (e: Omit<RenderEvent, "at">) => events.push({ ...e, at: Date.now() });

  try {
    assertProjectStockVoice(project.lane,project.voice);
    const execution=studioRenderExecution();
    if(usesDurableStudioRender(project.lane,project.voice)&&!execution)throw new LeaseLostError("Studio native render requires durable worker lease");
    if (job.cancelRequested || await verifyStudioLease()) {
      await cancelJobRow(jobId, 0, STAGE_ORDER.length, events, stageRuns);
      return;
    }

    if(execution&&job.state!=="queued"){
      if(!["leased","running","validating"].includes(job.state))throw new PermanentJobError("Story render is already settled");
      job=await renderJobUpdate({where:{id:jobId},data:{state:"queued",stage:null,progress:0,label:"Reclaimed — re-rendering from verified inputs",stagesJson:"[]",eventsJson:"[]"}});
    }
    assertTransition(asJobState(job.state), "leased");
    await renderJobUpdate({ where: { id: jobId }, data: { state: "leased", startedAt: new Date(), label: "Leased" } });
    assertTransition("leased", "running");
    job = await renderJobUpdate({ where: { id: jobId }, data: { state: "running", label: "Running" } });

    if(execution)await validateStudioRenderBinding(execution.payload);
    // Load the render context.
    const lane = resolveLane(project.lane);
    const imageLane = laneNeedsImages(lane.type);
    const revRow = project.currentPlanRevisionId
      ? await db.planRevision.findFirst({ where: { id: project.currentPlanRevisionId, organizationId: orgId() } })
      : null;
    if (!revRow) throw new RenderStageError("invalid-input", "the current plan revision vanished — recompile");
    let plan: VideoPlanEnvelope;
    try {
      plan = parsePlanEnvelope(revRow.planJson);
    } catch (err) {
      throw new RenderStageError("plan-fingerprint-mismatch", `stored plan failed verification: ${errorMessage(err)}`);
    }
    if(execution&&(revRow.id!==execution.payload.revisionId||plan.fingerprint!==job.planFingerprint||plan.fingerprint!==execution.payload.planFingerprint))throw new RenderStageError("plan-fingerprint-mismatch","admitted Story plan changed");
    const laneDoc = parseLaneDoc(revRow.laneDocJson);
    const nativeClassic=isNativeClassicLocal(lane.type,project.voice);
    if(nativeClassic)await validateNativeClassicInputs(db,project,revRow,plan,true);
    const receiptRow = await db.audioReceiptRecord.findFirst({
      where: { projectId: project.id, organizationId: orgId() },
      orderBy: [{createdAt:"desc"},{id:"desc"}],
    });
    const candidateReceipt = receiptRow ? tryParseAudioReceipt(receiptRow.receiptJson) : null;
    const receipt = narrationReceiptMatchesVoice(candidateReceipt, project.voice, plan.narration.text) ? candidateReceipt : null;
    if (localNarrationIdentity(project.voice) && !receipt) {
      throw new RenderStageError("provider-auth", "selected local Story voice has no matching measured narration; generate narration before rendering");
    }
    const assetRows = await db.assetRecord.findMany({
      where: { projectId: project.id, organizationId: orgId(), kind: lane.type === "story" ? { in: ["image", "video"] } : "image" },
      orderBy: { createdAt: "asc" },
    });
    const libraryStorageKeys = assetRows.map((row) => row.storageKey).filter((key): key is string => Boolean(key));
    const libraryRows = libraryStorageKeys.length > 0
      ? await db.mediaAsset.findMany({ where: { organizationId: orgId(), kind: { in: ["image", "video"] }, storageKey: { in: libraryStorageKeys }, OR: [{ videoId: null }, { videoId: project.id }] } })
      : [];
    const libraryByStorage = new Map(libraryRows.map((row) => [row.storageKey, row]));

    // ADR 0002 — resolve the measured narration file (if a receipt attached
    // one) and build the attempt's compose inputs.
    const narrationRow = receipt && receiptRow?.narrationAssetId
      ? await db.assetRecord.findFirst({ where: { id: receiptRow.narrationAssetId, organizationId: orgId(), kind: "audio" } })
      : null;
    if(execution)inputScratch=await mkdtemp(path.join(tmpdir(),"studio-render-input-"));
    const copyBound = async (a:AssetRecord):Promise<string>=>{
      const file=await materializeAssetPath(a.storageKey);
      if(!inputScratch)return file;
      const name=path.join(/*turbopackIgnore: true*/ inputScratch,sha256Hex(a.id)+(a.kind==="video"?".mp4":a.kind==="audio"?".wav":path.extname(a.storageKey)||".png"));
      // Runtime-only materialized bytes are created after admission; never trace them into a build.
      await copyFile(/*turbopackIgnore: true*/ file,/*turbopackIgnore: true*/ name);
      const h=createHash("sha256");for await(const chunk of createReadStream(/*turbopackIgnore: true*/ name))h.update(chunk as Buffer);
      if(h.digest("hex")!==a.contentHash)throw new RenderStageError("provider-stale-asset","Story source bytes differ from admitted hash");
      return name;
    };
    const narrationPath = narrationRow ? await copyBound(narrationRow) : null;
    if (localNarrationIdentity(project.voice) && (!narrationRow || !narrationPath || narrationRow.contentHash !== receipt?.sourceHash)) {
      throw new RenderStageError("provider-auth", "selected local Story voice narration asset is missing or stale; generate narration again");
    }
    const boundary = lane.type === "story" ? storyBoundaryClock(laneDoc.scenes,plan.beats,receipt?.durationMs??null,plan.fps) : null;
    if(boundary) {
      try { assertStoryBoundaryTimeline(laneDoc.scenes,plan.timeline.ops,boundary); }
      catch (err) { throw new RenderStageError("invalid-input",errorMessage(err)); }
      await validateStoryBoundaryMedia(db,project,revRow,laneDoc,plan,true);
      await verifyStoryMotionFiles(project,revRow,plan,laneDoc);
    }
    const durations = boundary ? new Map(laneDoc.scenes.map((scene,i)=>[scene.id,boundary.durations[i]])) :
      (lane.type === "story" || nativeClassic) && receipt
      ? new Map(plan.beats.map((beat) => [beat.sceneRef ?? beat.id, beat.narrationWindow.endMs - beat.narrationWindow.startMs]))
      : computeSceneDurationsMs(laneDoc.scenes, receipt);
    compose = {
      scenes: await Promise.all(laneDoc.scenes.map(async (s) => {
        const asset = assetRows.find((a) => a.assetId === `img-${s.id}`);
        const library = asset?.storageKey ? libraryByStorage.get(asset.storageKey) : undefined;
        const durationMs = durations.get(s.id) ?? 2000;
        if (asset?.kind === "video") {
          const manifest = plan.assets.find((entry) => entry.assetId === asset.assetId);
          const islamicHistory = (() => { try { return JSON.parse(project.briefJson).contentPolicy === "islamic-history"; } catch { return true; } })();
          if (lane.type !== "story" || !library || !verifiedStoryVideo(library) || !storyVideoAllowedForPolicy(library, islamicHistory) || library.contentHash !== asset.contentHash || !manifest || manifest.mediaKind !== "video" || manifest.contentHash !== asset.contentHash || manifest.storageKey !== asset.storageKey || !asset.durationMs || asset.durationMs < (boundary ? Math.ceil(boundary.clock.scenes[laneDoc.scenes.indexOf(s)].sourceFrameCount*1000/plan.fps) : durationMs) || library.durationMs !== asset.durationMs) {
            throw new RenderStageError("provider-stale-asset", `stock video ${asset.assetId} is no longer verified, licensed, policy-safe, plan-bound, or long enough — review this scene`);
          }
          return { sceneRef: s.id, durationMs, imagePath: null, videoPath: await copyBound(asset), camera: null, ...(s.storyBoundary?{transition:{kind:s.storyBoundary.style,durationMs:s.storyBoundary.requestedMs}}:{}) };
        }
        const camera = s.camera ?? null;
        return {
          sceneRef: s.id,
          durationMs,
          ...(s.storyBoundary?{transition:{kind:s.storyBoundary.style,durationMs:s.storyBoundary.requestedMs}}:{}),
          imagePath: asset ? await copyBound(asset) : null,
          camera,
          ...(s.storyMotion?{storyMotion:s.storyMotion}:{}),
          ...(lane.type === "story" && library?.width && library.height ? { storySourceSize: { width: library.width, height: library.height } } : {}),
        };
      })),
      narrationPath,
      ctx: null,
      scratch: null,
      dims: null,
      fps: plan.fps,
      totalMs: 0,
      audioPath: null,
      result: null,
    };

    const captionMode = job.captionMode === "burned" ? "burned" : "clean";
    const approvedMusic=parseApprovedMusic(job.musicMixJson);
    if((approvedMusic?.fingerprint??null)!==job.musicMixFingerprint||approvedMusic&&lane.type!=="story"&&!nativeClassic)throw new RenderStageError("invalid-input","stored sound mix job binding is invalid");
    if(nativeClassic&&(approvedMusic?.fingerprint??null)!==(parseApprovedMusic(project.musicSelectionJson)?.fingerprint??null))throw new RenderStageError("invalid-input","Classic sound approval differs from current immutable render binding");
    if(approvedMusic)await validatedStudioMusic(project,approvedMusic);
    if (captionMode === "burned" && ((lane.type !== "story"&&!nativeClassic) || !receipt)) throw new RenderStageError("invalid-input", "visible captions require a measured Story or opted local Classic narration receipt");
    if(nativeClassic&&captionMode==="burned"){
      try{validateClassicMeasuredCaptionCues(plan.timeline.ops,laneDoc.scenes,plan.beats,receipt,plan.fps);}
      catch(err){throw new RenderStageError("invalid-input",errorMessage(err));}
    }
    const fingerprints = computeRenderStageFingerprints({
      lane: lane.type,
      captionMode,
      musicMixFingerprint:approvedMusic?.fingerprint,
      voice: project.voice,
      briefHash: project.briefHash,
      plan,
      receipt,
      assetRows,
      laneDoc,
      imageLane,
    });

    // Stage cache: only within the SAME plan fingerprint, from the latest ready job.
    const priorMap = new Map<string, string>();
    const prior = await db.renderJob.findFirst({
      where: { projectId: project.id, organizationId: orgId(), planFingerprint: plan.fingerprint, state: "ready", id: { not: jobId } },
      orderBy: { createdAt: "desc" },
    });
    if (prior) {
      try {
        const parsed = JSON.parse(prior.stagesJson) as unknown;
        if (Array.isArray(parsed)) {
          for (const raw of parsed) {
            if (typeof raw !== "object" || raw === null) continue;
            const s = raw as Record<string, unknown>;
            if (typeof s.stage === "string" && typeof s.fingerprint === "string" && s.fingerprint) {
              priorMap.set(s.stage, s.fingerprint);
            }
          }
        }
      } catch {
        // no usable cache
      }
    }
    // ADR 0002 — the media stages produce attempt-local scratch files, so a
    // prior job's stage outputs are never "resumable" here: scene-render /
    // audio-mix / final-compose re-execute every attempt. The prior ready
    // artifact's stored object stays untouched until this attempt's own put.
    for (const mediaStage of ["scene-render", "audio-mix", "final-compose"] as const) {
      priorMap.delete(mediaStage);
    }
    // A new Story delivery mode changes actual pixels. Never reuse QC from a prior export.
    // Classic burned mode likewise must run fresh QC; a clean export following
    // a burned one cannot reuse its report. Preserve historical clean→clean cache.
    if(lane.type==="story"||nativeClassic&&classicCaptionQcMustRecheck(captionMode,prior?.captionMode))priorMap.delete("qc-report");

    for (let i = 0; i < STAGE_ORDER.length; i++) {
      const stageId = STAGE_ORDER[i];

      // Cancellation checkpoint before EVERY stage.
      const fresh = await db.renderJob.findUnique({ where: { id: jobId }, select: { cancelRequested: true } });
      if (fresh?.cancelRequested || await verifyStudioLease()) {
        await cancelJobRow(jobId, completedStages, STAGE_ORDER.length, events, stageRuns);
        return;
      }

      const fp = fingerprints[stageId];
      const run = stageRuns[i];
      run.fingerprint = fp.fingerprint;
      run.inputs = { ...fp.inputs } as Record<string, string>;
      await persist({ stage: stageId });

      if (priorMap.get(stageId) === fp.fingerprint) {
        run.status = "cache-hit";
        run.detail = "stage inputs unchanged — resumed from cache";
        pushEvent({ stage: stageId, status: "cache-hit", detail: `stage ${stageId} cache hit` });
        completedStages++;
        await persist({ progress: completedStages / STAGE_ORDER.length });
        continue;
      }

      run.status = "running";
      await persist({ label: `Stage ${i + 1}/${STAGE_ORDER.length}: ${stageId}` });

      await executeStage(stageId, {
        jobId,
        i,
        run,
        project,
        plan,
        laneDoc,
        receipt,
        assetRows,
        imageLane,
        lane: lane.type,
        captionMode,
        approvedMusic,
        compose,
        pushEvent,
        onSceneProgress: async (done, total, sceneRef) => {
          pushEvent({ stage: stageId, sceneRef, status: "done", detail: "scene rendered" });
          await persist({
            progress: (i + done / Math.max(1, total)) / STAGE_ORDER.length,
            label: `Rendering scene ${done}/${total}`,
          });
        },
      });

      completedStages++;
      await persist({ progress: completedStages / STAGE_ORDER.length });
    }

    // Success: running -> validating -> ready. ADR 0002: validating is REAL —
    // the composed artifact is durably stored (private, quota-admitted),
    // size-verified, and its metadata is persisted in the SAME transaction as
    // the ready transition. No artifact, no ready.
    const result = compose.result;
    if (!result || !compose.scratch) {
      throw new RenderStageError("worker-crash", "no composed artifact — the media stages did not produce one");
    }
    assertTransition("running", "validating");
    await renderJobUpdate({ where: { id: jobId }, data: { state: "validating", label: "Validating" } });

    await assertNotCancelled(jobId);
    if(nativeClassic)await validateNativeClassicInputs(db,project,revRow,plan,true);
    if(execution){await validateStudioRenderBinding(execution.payload);if(approvedMusic)await validatedStudioMusic(project,approvedMusic);}
    const artifactKey = execution ? `studio/${project.id}/${jobId}/${execution.jobId}-lease-${execution.leaseToken}.mp4` : `studio/${project.id}/${jobId}/final.mp4`;
    if(execution)ownArtifact=artifactKey;
    try {
      await putFromPath(artifactKey, result.finalPath);
      const stored = await storageStat(artifactKey);
      if (!stored || stored.size !== result.bytes) {
        throw new RenderStageError(
          "storage",
          `stored artifact verification failed (${stored ? `${stored.size} bytes stored` : "object missing"} ≠ ${result.bytes} composed)`,
        );
      }
    } catch (err) {
      // A failed admission never leaves a partial or orphan object behind.
      await storageRemove(artifactKey).catch(() => undefined);
      if (err instanceof RenderStageError) throw err;
      throw new RenderStageError("storage", `artifact storage failed: ${errorMessage(err)}`);
    }

    assertTransition("validating", "ready");
    pushEvent({ stage: "final-compose", status: "done", detail: `artifact stored — ${result.bytes} bytes, sha256 ${result.sha256.slice(0, 12)}` });
    await studioRenderWrite(async (tx) => {
      if(execution){
        await lockStoryPublicationInputs(tx,project);
        const fresh=await tx.studioProject.findFirst({where:{id:project.id,organizationId:orgId()}});
        if(!fresh||await storyRenderSnapshot(tx,fresh)!==execution.payload.snapshot)throw new RenderStageError("invalid-input","Story inputs changed before publication");
      }
      await tx.renderJob.update({
        where: { id: jobId },
        data: {
          state: "ready",
          progress: 1,
          label: "Render ready",
          endedAt: new Date(),
          stagesJson: canonicalStringify(stageRuns),
          eventsJson: canonicalStringify(events),
          outputKey: artifactKey,
          outputBytes: result.bytes,
          outputSha256: result.sha256,
          outputContainer: result.container,
          outputVideoCodec: result.videoCodec,
          outputAudioCodec: result.audioCodec,
          outputWidth: result.width,
          outputHeight: result.height,
          outputFps: result.fps,
          outputDurationMs: result.durationMs,
          validatedAt: new Date(),
          validationJson: canonicalStringify(result.validation),
          rendererVersion: result.rendererVersion,
        },
      });
      await tx.studioProject.update({ where: { id: project.id }, data: { status: "ready" } });
    });
  } catch (err) {
    if(err instanceof LeaseLostError)throw err;
    await handleRenderFailure(jobId, project.id, err, stageRuns, events, completedStages);
  } finally {
    // ADR 0002 — one owner per attempt: the scratch dir dies with the run
    // (success, failure, and cancel alike). No partial output survives.
    if(ownArtifact){
      // If persistence is ambiguous (DB outage) leave orphan for operator cleanup;
      // never delete a possible authoritative pointer.
      try{const row=await db.renderJob.findUnique({where:{id:jobId},select:{outputKey:true}});if(row&&row.outputKey!==ownArtifact)await storageRemove(ownArtifact).catch(()=>undefined);}catch{/* uncertain */}
    }
    if(inputScratch)await rm(inputScratch,{recursive:true,force:true}).catch(()=>undefined);
    if (compose?.scratch) {
      await rm(compose.scratch, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

/** Only the registered queue handler may execute Story renders. */
export async function runStudioRenderJob(renderId:string,raw:unknown):Promise<void>{
  const payload=parseStudioRenderPayload(raw,renderId);
  await withStudioRenderExecution(payload,async()=>{
    const row=await db.renderJob.findFirst({where:{id:renderId,organizationId:orgId(),projectId:payload.projectId,kind:STUDIO_RENDER_KIND}});
    if(!row)throw new PermanentJobError("Story render no longer exists");
    // Crash after the ready transaction: preserve pointer; finish generic Job.
    if(row.state==="ready")return;
    if(row.state==="cancelled")throw new JobCancelledError();
    if(!ACTIVE_JOB_STATES.includes(row.state as never)||row.retryCount!==payload.generation)
      throw new PermanentJobError("Story render attempt already settled");
    await runRenderJob(renderId);
    const outcome=await db.renderJob.findUnique({where:{id:renderId},select:{state:true,failureDetail:true}});
    if(outcome?.state==="ready")return;
    if(outcome?.state==="cancelled")throw new JobCancelledError();
    // Explicit domain retry remains the user's RenderJob action; generic
    // attempts recover crashes/lease loss, not another expensive domain retry.
    throw new PermanentJobError(outcome?.failureDetail??"Story render failed");
  });
}

// ---------- job actions ----------

/** The interactive-transaction client type (the gate and the allocation
 *  share one tx — ADR 0002 D4's TOCTOU close-out). */
type RenderTxClient = Parameters<Parameters<typeof db.$transaction>[0]>[0];

async function allocateJobInTx(
  tx: RenderTxClient,
  project: StudioProject,
  kind: string,
  planFingerprint: string,
  action: "render" | "resume",
  captionMode: "clean" | "burned" = "clean",
  approvedMusic:ApprovedMusic|null=null,
): Promise<RenderJob> {
  const priorCount = await tx.renderJob.count({
    where: { projectId: project.id, organizationId: orgId(), planFingerprint, captionMode, musicMixFingerprint:approvedMusic?.fingerprint??null },
  });
  for (let attempt = priorCount; attempt < priorCount + 8; attempt++) {
    const key = idempotencyKey({ projectId: project.id, action, planFingerprint, attempt, ...(captionMode === "burned" ? { captionMode } : {}), ...(approvedMusic?{musicMixFingerprint:approvedMusic.fingerprint}:{}) });
    const existing = await tx.renderJob.findUnique({ where: { idempotencyKey: key } });
    if (existing) continue; // key burned by an earlier attempt — allocate the next one
    try {
      return await tx.renderJob.create({
        data: {
          projectId: project.id,
          organizationId: orgId(),
          kind,
          state: "queued",
          captionMode,
          planFingerprint,
          musicMixJson:approvedMusic?canonicalStringify(approvedMusic):null,
          musicMixFingerprint:approvedMusic?.fingerprint??null,
          idempotencyKey: key,
          label: "Queued",
          stagesJson: "[]",
          eventsJson: "[]",
        },
      });
    } catch {
      // unique-key race — fall through to the next attempt
    }
  }
  throw new HttpError(500, "could not allocate an idempotency key for the render job");
}

async function loadRenderPlan(project: StudioProject): Promise<{ revRow: PlanRevision; plan: VideoPlanEnvelope }> {
  const revRow = await requireCurrentRevisionRow(project);
  const plan = parsePlanEnvelope(revRow.planJson);
  return { revRow, plan };
}

async function validateNativeClassicInputs(tx:RenderTxClient,project:StudioProject,rev:PlanRevision,plan:VideoPlanEnvelope,verifyBytes:boolean){
  const doc=parseLaneDoc(rev.laneDocJson);
  await validateClassicLocalNarration(tx,project,rev,doc,plan,verifyBytes);
  await (await import("./classic-local-assets")).validateClassicApprovedAssets(tx,project,rev,doc,plan,verifyBytes);
}

function validateNativeClassicBurnedPlan(rev:PlanRevision,plan:VideoPlanEnvelope){
  try{validateClassicMeasuredCaptionCues(plan.timeline.ops,parseLaneDoc(rev.laneDocJson).scenes,plan.beats,plan.audioReceipt,plan.fps);}
  catch(err){throw new HttpError(409,errorMessage(err));}
}
async function storyAdmissionTier():Promise<string>{
  const c=assertCtx("Story render admission");
  const gate=await gateTierRequest({organizationId:c.organizationId,userId:c.userId,role:c.role,scope:"render"});
  if(!gate.ok)throw new HttpError(gate.status,String(gate.body.error),String(gate.body.code));
  return gate.tier;
}

export async function startRender(projectId: string, captionMode: "clean" | "burned" = "clean"): Promise<JobDTO> {
  await reconcileStudioRenderForProject(projectId);
  const project = await loadProjectRow(projectId);
  assertProjectStockVoice(project.lane,project.voice);
  const lane = resolveLane(project.lane);
  const { revRow, plan } = await loadRenderPlan(project); // 409 "compile a plan first" when absent
  const nativeClassic=isNativeClassicLocal(lane.type,project.voice),durable=usesDurableStudioRender(lane.type,project.voice);
  if(nativeClassic)await validateNativeClassicInputs(db,project,revRow,plan,true);
  if(lane.type==="story"){
    const doc=parseLaneDoc(revRow.laneDocJson);
    await validateStoryBoundaryMedia(db,project,revRow,doc,plan,true);
    await verifyStoryMotionFiles(project,revRow,plan,doc);
  }
  if (captionMode !== "clean" && (captionMode !== "burned" || lane.type !== "story"&&!nativeClassic)) throw new HttpError(400, "visible captions render option is supported only for Story and opted local Classic");
  if(nativeClassic&&captionMode==="burned")validateNativeClassicBurnedPlan(revRow,plan);
  const approvedMusic=lane.type==="story"||nativeClassic?parseApprovedMusic(project.musicSelectionJson):null;
  if(nativeClassic&&project.musicSelectionJson!==null&&!approvedMusic)throw new HttpError(409,"invalid Classic music approval");
  if(approvedMusic)await validatedStudioMusic(project,approvedMusic);

  const active = await db.renderJob.findFirst({
    where: { projectId, organizationId: orgId(), state: { in: ACTIVE_JOB_STATES } },
  });
  if (active) throw new HttpError(409, `a render job is already ${active.state} for this project`);

  // Idempotency: a retry of the SAME request resolves to the standing ready row.
  const key0 = idempotencyKey({ projectId, action: "render", planFingerprint: plan.fingerprint, attempt: 0, ...(captionMode === "burned" ? { captionMode } : {}), ...(approvedMusic?{musicMixFingerprint:approvedMusic.fingerprint}:{}) });
  const standing = await db.renderJob.findUnique({ where: { idempotencyKey: key0 } });
  if (standing && standing.state === "ready") {
    // A Story delivery mode toggle must never return the old alternate-mode
    // artifact as though it were the current export.
    const latest = await db.renderJob.findFirst({ where: { projectId, organizationId: orgId() }, orderBy: { createdAt:"desc" } });
    if (!durable) return mapJob(standing);
    if (latest?.state === "ready" && latest.captionMode === captionMode && latest.planFingerprint === plan.fingerprint && latest.musicMixFingerprint===(approvedMusic?.fingerprint??null)){
      if(latest.kind===STUDIO_RENDER_KIND){
        const q=await db.job.findFirst({where:{entityId:latest.id,organizationId:orgId(),kind:STUDIO_RENDER_KIND},orderBy:{createdAt:"desc"}});
        if(q?.payload){const binding=parseStudioRenderPayload(JSON.parse(q.payload),latest.id);if(binding.snapshot===await storyRenderSnapshot(db,project))return mapJob(latest);}
      }
    }
  }

  // ADR 0002 D4 — the QC gate and the job allocation share ONE transaction,
  // so no render can slip between the gate's reads and its own row creation.
  const tier=durable?await storyAdmissionTier():null;
  const job = await db.$transaction(async (tx) => {
    if(tier!==null)await lockStudioAdmission(tx,orgId());
    const last = await tx.renderJob.findFirst({
      where: { projectId, organizationId: orgId() },
      orderBy: { createdAt: "desc" },
    });
    const qcRow = last?.state === "needs-repair"
      ? await tx.qcReportRecord.findFirst({ where: { projectId, organizationId: orgId() }, orderBy: { ranAt: "desc" } })
      : null;
    const decision = evaluateQcGate({
      lastJob: last ? { state: last.state, endedAt: last.endedAt, createdAt: last.createdAt } : null,
      qc: qcRow ? { ranAt: qcRow.ranAt, overall: qcRow.overall, planFingerprint: qcRow.planFingerprint } : null,
      planFingerprint: plan.fingerprint,
    });
    if (!decision.eligible) throw new HttpError(412, decision.message);
    if(durable){
      const active=await tx.renderJob.findFirst({where:{projectId,organizationId:orgId(),state:{in:ACTIVE_JOB_STATES}}});
      if(active)throw new HttpError(409,"a render is already active");
      const lock=await tx.studioProject.updateMany({where:{id:projectId,organizationId:orgId(),updatedAt:project.updatedAt,musicSelectionJson:project.musicSelectionJson},data:{status:"rendering"}});
      if(lock.count!==1)throw new HttpError(409,"project changed during render admission; reload and retry");
    }
    const allocated=await allocateJobInTx(tx, project, tier!==null?STUDIO_RENDER_KIND:lane.queueJobKind, plan.fingerprint, "render", captionMode,approvedMusic);
    if(tier!==null){
      if(nativeClassic)await validateNativeClassicInputs(tx,project,revRow,plan,false);
      else await validateStoryBoundaryMedia(tx,project,revRow,parseLaneDoc(revRow.laneDocJson),plan,true);
      await enqueueStudioRenderInTx(tx,project,allocated,tier,true);
    }
    return allocated;
  });
  if(tier!==null){kickQueue();return mapJob(job);}
  await db.studioProject.update({ where: { id: projectId }, data: { status: "rendering" } });
  await writeStudioEvent(projectId, "render", `render job queued (plan fingerprint ${plan.fingerprint.slice(0, 12)})`);
  void runRenderJob(job.id).catch(() => undefined);
  return mapJob(job);
}

export async function cancelRender(jobId: string): Promise<JobDTO> {
  const job = await db.renderJob.findUnique({ where: { id: jobId } });
  if (!job || job.organizationId !== orgId()) throw new HttpError(404, "render job not found");
  if (isRestState(asJobState(job.state))) throw new HttpError(409, `render job is in rest state "${job.state}" — nothing to cancel`);
  if(job.kind===STUDIO_RENDER_KIND){
    const cancelled=await db.$transaction(async tx=>{
      const q=await tx.job.findFirst({where:{kind:STUDIO_RENDER_KIND,entityId:job.id,organizationId:orgId()},orderBy:{createdAt:"desc"}});
      if(!q)throw new HttpError(409,"durable render execution is missing");
      // Lock queue row first, same order as worker writes; compare status+lease.
      const lock=await tx.job.updateMany({where:{id:q.id,organizationId:orgId(),status:q.status,leaseToken:q.leaseToken},data:{cancelRequested:true}});
      if(lock.count!==1)throw new HttpError(409,"render changed; reload and retry");
      const now=await tx.renderJob.findUnique({where:{id:job.id}});
      if(!now||isRestState(asJobState(now.state)))throw new HttpError(409,"render already settled");
      const immediate=q.status!=="running"||now.state==="retryable-failure";
      if(q.status==="pending")await tx.job.updateMany({where:{id:q.id,status:"pending",leaseToken:q.leaseToken},data:{status:"cancelled",endedAt:new Date(),error:"Cancelled before starting"}});
      const updated=await tx.renderJob.update({where:{id:job.id},data:{cancelRequested:true,label:immediate?"Cancelled":"Cancelling",
        ...(immediate?{state:"cancelled",failureClass:"user-cancelled",failureDetail:"Cancelled by user",endedAt:new Date()}: {})}});
      if(immediate)await tx.studioProject.update({where:{id:job.projectId},data:{status:"planned"}});
      return updated;
    });
    return mapJob(cancelled);
  }

  if (job.state === "retryable-failure") {
    // No worker is active — cancel directly (retryable-failure -> cancelled is legal).
    assertTransition("retryable-failure", "cancelled");
    const updated = await db.renderJob.update({
      where: { id: jobId },
      data: {
        state: "cancelled",
        failureClass: "user-cancelled",
        failureDetail: "cancelled while awaiting retry",
        label: "Cancelled",
        endedAt: new Date(),
        cancelRequested: true,
      },
    });
    await db.studioProject.update({ where: { id: job.projectId }, data: { status: "planned" } });
    return mapJob(updated);
  }

  // A worker owns the row — it honors the flag at its next checkpoint.
  const updated = await db.renderJob.update({ where: { id: jobId }, data: { cancelRequested: true, label: "Cancelling" } });
  return mapJob(updated);
}

export async function cancelActiveRender(projectId: string): Promise<JobDTO> {
  await loadProjectRow(projectId);
  const job = await db.renderJob.findFirst({
    where: { projectId, organizationId: orgId(), state: { in: ACTIVE_JOB_STATES } },
    orderBy: { createdAt: "desc" },
  });
  if (!job) {
    const retryable = await db.renderJob.findFirst({
      where: { projectId, organizationId: orgId(), state: "retryable-failure" },
      orderBy: { createdAt: "desc" },
    });
    if (!retryable) throw new HttpError(409, "no active render job to cancel");
    return cancelRender(retryable.id);
  }
  return cancelRender(job.id);
}

export async function resumeRender(projectId: string): Promise<JobDTO> {
  await reconcileStudioRenderForProject(projectId);
  const project = await loadProjectRow(projectId);
  const lane = resolveLane(project.lane);
  const { revRow, plan } = await loadRenderPlan(project);
  const nativeClassic=isNativeClassicLocal(lane.type,project.voice),durable=usesDurableStudioRender(lane.type,project.voice);
  if(nativeClassic){await validateNativeClassicInputs(db,project,revRow,plan,true);
    const music=parseApprovedMusic(project.musicSelectionJson);if(music)await validatedStudioMusic(project,music);}
  // An explicit transition revision cannot revive a previous music approval
  // through Resume. Validate the current selection before allocation/charging;
  // the existing transaction still compares the prior fingerprint.
  if(lane.type==="story"&&parseLaneDoc(revRow.laneDocJson).scenes.some(s=>s.storyBoundary!==undefined||s.storyMotion!==undefined)){
    const music=parseApprovedMusic(project.musicSelectionJson);
    if(music)await validatedStudioMusic(project,music);
    const doc=parseLaneDoc(revRow.laneDocJson);
    await validateStoryBoundaryMedia(db,project,revRow,doc,plan,true);
    await verifyStoryMotionFiles(project,revRow,plan,doc);
  }

  // ADR 0002 D4 — resume rides the SAME gate as start, in the same
  // transaction as its own allocation. The historical gap (resume accepted a
  // needs-repair project with no fresh-QC requirement) is closed here.
  const tier=durable?await storyAdmissionTier():null;
  const { job, fromState } = await db.$transaction(async (tx) => {
    if(tier!==null)await lockStudioAdmission(tx,orgId());
    const last = await tx.renderJob.findFirst({
      where: { projectId, organizationId: orgId() },
      orderBy: { createdAt: "desc" },
    });
    const resumable: readonly JobState[] = ["cancelled", "needs-repair", "failed", "retryable-failure"];
    if (!last || !resumable.includes(asJobState(last.state))) {
      throw new HttpError(409, last ? `nothing to resume — last job is "${last.state}"` : "nothing to resume — no prior render");
    }
    const active = await tx.renderJob.findFirst({
      where: { projectId, organizationId: orgId(), state: { in: ACTIVE_JOB_STATES } },
    });
    if (active) throw new HttpError(409, `a render job is already ${active.state} for this project`);

    const qcRow = last.state === "needs-repair"
      ? await tx.qcReportRecord.findFirst({ where: { projectId, organizationId: orgId() }, orderBy: { ranAt: "desc" } })
      : null;
    const decision = evaluateQcGate({
      lastJob: { state: last.state, endedAt: last.endedAt, createdAt: last.createdAt },
      qc: qcRow ? { ranAt: qcRow.ranAt, overall: qcRow.overall, planFingerprint: qcRow.planFingerprint } : null,
      planFingerprint: plan.fingerprint,
    });
    if (!decision.eligible) throw new HttpError(412, decision.message);
    if(nativeClassic){
      if(last.kind!==STUDIO_RENDER_KIND||last.planFingerprint!==plan.fingerprint)throw new HttpError(409,"Classic render inputs changed; start a new render");
      if(last.captionMode==="burned")validateNativeClassicBurnedPlan(revRow,plan);
      const q=await tx.job.findFirst({where:{kind:STUDIO_RENDER_KIND,entityId:last.id,organizationId:orgId()},orderBy:{createdAt:"desc"}});
      if(!q?.payload||parseStudioRenderPayload(JSON.parse(q.payload),last.id).snapshot!==await storyRenderSnapshot(tx,project))throw new HttpError(409,"Classic render inputs changed; start a new render");
    }
    const priorMusic=parseApprovedMusic(last.musicMixJson);
    if(nativeClassic&&(priorMusic?.fingerprint??null)!==last.musicMixFingerprint)throw new HttpError(409,"Classic prior mix receipt is invalid; start a new render");
    if((lane.type==="story"||nativeClassic)&&(priorMusic?.fingerprint??null)!==(parseApprovedMusic(project.musicSelectionJson)?.fingerprint??null))throw new HttpError(409,"sound approval changed; use a new render instead of resuming another mix");
    if(tier!==null){
      const lock=await tx.studioProject.updateMany({where:{id:projectId,organizationId:orgId(),updatedAt:project.updatedAt,musicSelectionJson:project.musicSelectionJson},data:{status:"rendering"}});
      if(lock.count!==1)throw new HttpError(409,"project changed during resume");
    }
    const allocated = await allocateJobInTx(tx, project, tier!==null?STUDIO_RENDER_KIND:lane.queueJobKind, plan.fingerprint, "resume", last.captionMode === "burned" && (lane.type === "story"||nativeClassic) ? "burned" : "clean",priorMusic);
    if(tier!==null){
      if(nativeClassic)await validateNativeClassicInputs(tx,project,revRow,plan,false);
      else await validateStoryBoundaryMedia(tx,project,revRow,parseLaneDoc(revRow.laneDocJson),plan,true);
      await enqueueStudioRenderInTx(tx,project,allocated,tier,true);
    }
    return { job: allocated, fromState: last.state };
  });

  if(tier!==null){kickQueue();return mapJob(job);}
  // A fresh job with the SAME plan fingerprint — stages whose fingerprints
  // match the prior ready run become cache-hits automatically (media stages
  // never do — ADR 0002).
  await db.studioProject.update({ where: { id: projectId }, data: { status: "rendering" } });
  await writeStudioEvent(projectId, "render", `render resumed from "${fromState}" (plan fingerprint ${plan.fingerprint.slice(0, 12)})`);
  void runRenderJob(job.id).catch(() => undefined);
  return mapJob(job);
}

export async function retryRender(projectId: string): Promise<JobDTO> {
  await reconcileStudioRenderForProject(projectId);
  const project = await loadProjectRow(projectId);
  await requireCurrentRevisionRow(project);
  const last = await db.renderJob.findFirst({
    where: { projectId, organizationId: orgId() },
    orderBy: { createdAt: "desc" },
  });
  if (!last || last.state !== "retryable-failure") {
    throw new HttpError(409, last ? `failure class is permanent — job is "${last.state}"` : "nothing to retry — no prior render");
  }
  if((project.lane==="story"||isNativeClassicLocal(project.lane,project.voice))&&(parseApprovedMusic(last.musicMixJson)?.fingerprint??null)!==(parseApprovedMusic(project.musicSelectionJson)?.fingerprint??null))throw new HttpError(409,"sound approval changed; use a new render instead of retrying another mix");
  const policy = FAILURE_POLICIES[last.failureClass && isFailureClass(last.failureClass) ? last.failureClass : "provider-timeout"];
  if (last.retryCount > policy.maxRetries) {
    throw new HttpError(409, "failure class is permanent — retry budget exhausted");
  }

  if(usesDurableStudioRender(project.lane,project.voice)){
    const nativeClassic=isNativeClassicLocal(project.lane,project.voice);
    const currentRevision=await requireCurrentRevisionRow(project),plan=parsePlanEnvelope(currentRevision.planJson),doc=parseLaneDoc(currentRevision.laneDocJson);
    if(nativeClassic){
      if(last.kind!==STUDIO_RENDER_KIND||(parseApprovedMusic(last.musicMixJson)?.fingerprint??null)!==last.musicMixFingerprint)throw new HttpError(409,"Classic render inputs changed; start a new render");
      await validateNativeClassicInputs(db,project,currentRevision,plan,true);
      if(last.captionMode==="burned")validateNativeClassicBurnedPlan(currentRevision,plan);
      const music=parseApprovedMusic(project.musicSelectionJson);if(music)await validatedStudioMusic(project,music);
    }
    if(doc.scenes.some(s=>s.storyMotion)){await validateStoryBoundaryMedia(db,project,currentRevision,doc,plan,true);await verifyStoryMotionFiles(project,currentRevision,plan,doc);}
    const tier=await storyAdmissionTier();
    const job=await db.$transaction(async tx=>{
      await lockStudioAdmission(tx,orgId());
      const current=await tx.renderJob.findFirst({where:{projectId,organizationId:orgId()},orderBy:{createdAt:"desc"}});
      if(!current||current.id!==last.id||current.state!=="retryable-failure"||current.retryCount!==last.retryCount)
        throw new HttpError(409,"render retry changed; reload");
      const q=await tx.job.findFirst({where:{kind:STUDIO_RENDER_KIND,entityId:current.id,organizationId:orgId()},orderBy:{createdAt:"desc"}});
      if(q&&["pending","running"].includes(q.status))throw new HttpError(409,"previous attempt still settling; retry shortly");
      if((nativeClassic&&!q?.payload)||(q?.payload&&parseStudioRenderPayload(JSON.parse(q.payload),current.id).snapshot!==await storyRenderSnapshot(tx,project)))throw new HttpError(409,"render inputs changed; start a new render");
      const lock=await tx.studioProject.updateMany({where:{id:projectId,organizationId:orgId(),updatedAt:project.updatedAt,currentPlanRevisionId:project.currentPlanRevisionId,...(nativeClassic?{musicSelectionJson:project.musicSelectionJson}:{})},data:{status:"rendering"}});
      if(lock.count!==1)throw new HttpError(409,"project changed during retry");
      const planRow=await tx.planRevision.findFirst({where:{id:project.currentPlanRevisionId??"",organizationId:orgId(),projectId}});
      if(!planRow||parsePlanEnvelope(planRow.planJson).fingerprint!==current.planFingerprint)throw new HttpError(409,"plan changed; start a new render");
      const updated=await tx.renderJob.update({where:{id:current.id},data:{kind:STUDIO_RENDER_KIND,state:"queued",cancelRequested:false,endedAt:null,label:"Queued (retry)"}});
      // Same explicitly bounded logical attempt, new durable retry generation.
      if(nativeClassic)await validateNativeClassicInputs(tx,project,planRow,parsePlanEnvelope(planRow.planJson),false);
      else await validateStoryBoundaryMedia(tx,project,planRow,parseLaneDoc(planRow.laneDocJson),parsePlanEnvelope(planRow.planJson),true);
      await enqueueStudioRenderInTx(tx,project,updated,tier,false);
      return updated;
    });
    kickQueue();return mapJob(job);
  }
  try {
    assertTransition("retryable-failure", "retry");
    await db.renderJob.update({ where: { id: last.id }, data: { state: "retry", label: "Retry queued" } });
    assertTransition("retry", "queued");
    const job = await db.renderJob.update({
      where: { id: last.id },
      data: { state: "queued", cancelRequested: false, endedAt: null, label: "Queued (retry)" },
    });
    await db.studioProject.update({ where: { id: projectId }, data: { status: "rendering" } });
    await writeStudioEvent(projectId, "render", `render retry ${job.retryCount}/${policy.maxRetries} queued (${policy.label})`);
    void runRenderJob(job.id).catch(() => undefined);
    return mapJob(job);
  } catch (err) {
    if (err instanceof IllegalTransitionError) throw new HttpError(409, `cannot retry a job in state "${last.state}"`);
    throw err;
  }
}
