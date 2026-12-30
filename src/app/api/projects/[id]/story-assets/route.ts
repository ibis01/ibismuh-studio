import { adviceDigest, measuredAdviceClock, readOnlyStoryReviewState } from "@/lib/ibismuh/kb-native-visual-advice";
import { inspectSourceGroundedVisuals } from "@/lib/ibismuh/kb-source-grounded-advice";
import { inspectStorySequence, STORY_SEQUENCE_REVIEW_LIMITS, type SequenceScene } from "@/lib/ibismuh/kb-story-sequence-review";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser, orgId } from "@/lib/ibismuh/tenant";
import { ACTIVE_JOB_STATES, HttpError, errorResponse } from "@/lib/ibismuh/dto-mappers";
import { getProjectState } from "@/lib/ibismuh/repo";
import { directVisualStory } from "@/lib/ibismuh/visual-director";
import { isLocalClassicVisualProject, verifiedClassicStill, readVerifiedClassicStill, classicContentPolicy } from "@/lib/ibismuh/classic-local-assets";
import { lockStudioAdmission } from "@/lib/ibismuh/studio-render-queue";
import { storyBoundaryClock } from "@/lib/ibismuh/story-boundary";
import { approveStoryAsset, buildSceneStoryAssetReview, declineStoryAsset, replaceStoryAsset, selectStoryAsset, type AssetSelection, type StoryAssetRecord, matchStoryAsset, verifiedStoryVideo } from "@/lib/ibismuh/story-asset-catalog";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const RIGHTS = new Set(["approved", "provider-licensed", "attribution-required"]);
const policy = (value: string | null | undefined): boolean => value === "islamic-history";

function asAsset(row: Parameters<typeof verifiedStoryVideo>[0] & { id: string; contentHash: string | null; sourcePageUrl: string | null; licenseLabel: string; licenseUrl: string | null; rightsStatus: string; sourceKind: string; storageKey: string | null; width: number | null; height: number | null; requestJson: string | null }): StoryAssetRecord | null {
  if (!row.storageKey || !row.width || !row.height || !row.contentHash || !RIGHTS.has(row.rightsStatus)) return null;
  // Authored-only uploads have a distinct explicit rights/approval contract.
  // Existing stock and prior uploader paths remain exactly as before.
  if(row.sourceKind==="uploaded"&&row.storageKey.startsWith("authored-slide-assets/"))return null;
  if (row.kind !== "image" && !verifiedStoryVideo(row)) return null;
  let meta: Record<string, unknown> = {};
  try { meta = row.requestJson ? JSON.parse(row.requestJson) as Record<string, unknown> : {}; } catch { return null; }
  const list = (key: string): string[] => Array.isArray(meta[key]) ? meta[key].filter((v): v is string => typeof v === "string") : [];
  return { id: row.id, ...(row.kind === "video" ? { kind: "video" as const, durationMs: row.durationMs ?? undefined, mutedVideoVerified: true } : { kind: "image" as const }), checksum: row.contentHash, sourceUrl: row.sourcePageUrl ?? "", license: { spdx: row.licenseLabel, sourceUrl: row.licenseUrl ?? row.sourcePageUrl ?? undefined, approved: true }, width: row.width, height: row.height, aspectRatio: Number((row.width / row.height).toFixed(6)), subject: list("subject"), action: list("action"), location: typeof meta.location === "string" ? meta.location : undefined, era: typeof meta.era === "string" ? meta.era : undefined, style: typeof meta.style === "string" ? meta.style : undefined, palette: list("palette"), focalRegion: typeof meta.focalRegion === "string" ? meta.focalRegion as StoryAssetRecord["focalRegion"] : undefined, safetyFlags: list("safetyFlags"), previewKey: typeof meta.thumbnailKey === "string" ? meta.thumbnailKey : row.storageKey, storageKey: row.storageKey, provenance: row.sourceKind === "stock" ? "stock" : row.sourceKind === "uploaded" ? "upload" : "generated", rightsStatus: row.rightsStatus as StoryAssetRecord["rightsStatus"], faceStatus: meta.faceStatus === "none" || meta.faceStatus === "non-prominent" || meta.faceStatus === "prominent" ? meta.faceStatus : "unknown" };
}

async function load(id: string, readOnlyAdvice=false) {
  const state = readOnlyAdvice ? await readOnlyStoryReviewState(id) : await getProjectState(id);
  const project = await db.studioProject.findFirst({ where: { id, organizationId: orgId() } });
  if (!project) throw new Error("project not found");
  const classic=isLocalClassicVisualProject(project);
  if(project.lane!=="story"&&!classic)throw new HttpError(400,"Asset review requires Scene Story or local Classic");
  if(classic&&(state.planRevision?.id??null)!==project.currentPlanRevisionId)throw new HttpError(409,"Classic project changed; reload");
  const projectPolicy=classic?classicContentPolicy(project):(JSON.parse(project.briefJson) as { contentPolicy?: string }).contentPolicy;
  const rows = await db.mediaAsset.findMany({ where: { organizationId: orgId(), kind: { in: classic?["image"]:["image", "video"] }, OR: [{ videoId: null }, { videoId: id }] }, orderBy: { createdAt: "asc" } });
  const assets = rows.filter(r=>!classic||verifiedClassicStill(r,policy(projectPolicy))).map(asAsset).filter((v): v is StoryAssetRecord => Boolean(v));
  const briefs = directVisualStory((state.planRevision?.laneScenes ?? []).map((s, index) => ({ id: s.id, index, narration: s.narration, visualIntent: s.visualIntent ?? "" })), { topic: state.brief.topic, tone: state.brief.tone });
  const eventRows = await db.studioEvent.findMany({ where: { projectId: id, organizationId: orgId(), stage: "story-asset-decision" }, orderBy: [{createdAt:"asc"},{id:"asc"}] });
  const decisions = eventRows.map((row) => { try { return JSON.parse(row.message) as { sceneId: string; assetId: string | null; status: string; reason: string; planRevisionId?: string; planRevision?: number; planFingerprint?: string; contentPolicy?: string }; } catch { return null; } }).filter((d): d is { sceneId: string; assetId: string | null; status: string; reason: string; planRevisionId?: string; planRevision?: number; planFingerprint?: string; contentPolicy?: string } => Boolean(d));
  const currentRevision = state.planRevision;
  const validDecision = (d: typeof decisions[number]) =>
    (!d.planRevisionId || d.planRevisionId === currentRevision?.id) &&
    (!d.planRevision || d.planRevision === currentRevision?.revision) &&
    (!d.planFingerprint || d.planFingerprint === currentRevision?.fingerprint) &&
    (!d.contentPolicy || d.contentPolicy === (projectPolicy ?? "standard"));
  // Local Classic uses only the latest event and exact revision; never
  // surface an older approval behind a newer decline/stale revision.
  const mostRecent=new Map<string,typeof decisions[number]|null>();
  for(const row of eventRows){
    if(!row.sceneRef)continue;
    let d:typeof decisions[number]|null=null;
    try{const parsed=JSON.parse(row.message) as typeof decisions[number];if(parsed.sceneId===row.sceneRef)d=parsed;}catch{/* malformed newest decision must not revive older approval */}
    mostRecent.set(row.sceneRef,d);
  }
  const latest = classic?new Map([...mostRecent].flatMap(([scene,d])=>d&&d.planRevisionId===currentRevision?.id&&d.planRevision===currentRevision?.revision&&d.planFingerprint===currentRevision?.fingerprint&&d.contentPolicy===projectPolicy?[[scene,d] as const]:[])):
    new Map(decisions.filter(validDecision).map((d) => [d.sceneId, d]));
  const prior = [...latest.values()].filter((d) => d.status !== "declined" && d.assetId).map((d) => d.assetId as string);
  const versioned = !classic && currentRevision && !currentRevision.laneScenes.some(s=>s.storyBoundary?.version===1)
    ? storyBoundaryClock(currentRevision.laneScenes,currentRevision.plan.beats,currentRevision.plan.audioReceipt?.durationMs??null,currentRevision.plan.fps)
    : null; // old v1 must be explicitly replaced; review can still approve its existing assets
  const minimumDurationMs = (sceneId: string) => {
    const i=currentRevision?.laneScenes.findIndex(s=>s.id===sceneId)??-1;
    if(versioned&&i>=0)return Math.ceil(versioned.clock.scenes[i].sourceFrameCount*1000/versioned.clock.fps);
    const window = state.planRevision?.plan.beats.find((beat) => beat.sceneRef === sceneId)?.narrationWindow;
    return window ? window.endMs - window.startMs : 0;
  };
  const reviews = briefs.shots.flatMap((shot) => buildSceneStoryAssetReview([shot], assets, { priorAssetIds: classic ? prior : [...latest.entries()].filter(([scene,d])=>scene!==shot.sceneId&&d.status!=="declined"&&d.assetId).map(([,d])=>d.assetId as string), islamicHistory: policy(projectPolicy), minimumDurationMs: minimumDurationMs(shot.sceneId), preferFreshStory: !classic }));
  for (const review of reviews) {
    const saved = latest.get(review.sceneId);
    if (saved) review.selection = { sceneId: review.sceneId, narration: review.narration, assetId: saved.assetId, status: saved.status as AssetSelection["status"], reason: saved.reason ?? "restored from project decision" };
    review.match.candidates = review.match.candidates.map((candidate) => ({ ...candidate, previewUrl: `/api/media-assets/${candidate.asset.id}${classic?"?classic=1":""}` }));
  }
  return { state, project, projectPolicy, classic, briefs, assets, reviews, minimumDurationMs, decisions: [...latest.values()], rows };
}
async function bindReview(loaded:Awaited<ReturnType<typeof load>>) {
  const {project,state,rows,reviews,decisions,classic}=loaded;
  const rev=state.planRevision;
  if(classic||!rev||rev.id!==project.currentPlanRevisionId||rev.fingerprint!==rev.plan.fingerprint||
    adviceDigest(state.brief)!==rev.briefHash)return null;
  const active=await db.renderJob.findFirst({where:{projectId:project.id,organizationId:orgId(),state:{in:ACTIVE_JOB_STATES}},select:{id:true,state:true}});
  const fingerprint=adviceDigest({version:1,org:orgId(),project:project.id,updated:project.updatedAt.toISOString(),
    brief:project.briefJson,voice:project.voice,revision:rev,assets:state.assets,audioReceipt:state.audioReceipt,
    narrationAssetId:state.narrationAssetId,active,rows:rows.slice().sort((a,b)=>a.id.localeCompare(b.id)).map(r=>JSON.parse(JSON.stringify(r))),reviews,decisions});
  return {fingerprint,active:!!active};
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req); if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status }); auth.enter();
  try {
    const id=(await ctx.params).id, q=req.nextUrl.searchParams;
    if(q.has("sequenceReview")) {
      if(!["owner","admin","editor"].includes(auth.ctx.role))throw new HttpError(403,"Editor permission required");
      const keys=["sequenceReview","expectedPlanRevisionId","expectedPlanFingerprint","expectedReviewFingerprint"];
      if([...q.keys()].length!==keys.length||keys.some(k=>q.getAll(k).length!==1||!q.get(k)||(q.get(k)?.length??0)>256)||
        q.get("sequenceReview")!=="1")throw new HttpError(400,"Invalid sequence review request");
      const loaded=await load(id,true),binding=await bindReview(loaded),rev=loaded.state.planRevision;
      if(!binding||!rev||rev.id!==q.get("expectedPlanRevisionId")||rev.fingerprint!==q.get("expectedPlanFingerprint")||
        binding.fingerprint!==q.get("expectedReviewFingerprint"))throw new HttpError(409,"Visual review changed; refresh the library review");
      if(binding.active)throw new HttpError(409,"Finish the active render before sequence review");
      if(!rev.laneScenes.length||rev.laneScenes.length>STORY_SEQUENCE_REVIEW_LIMITS.maxScenes)
        throw new HttpError(400,"Sequence review supports at most 64 scenes");
      const captionOps=rev.plan.timeline.ops.filter(o=>o.op==="caption");
      if(captionOps.length>STORY_SEQUENCE_REVIEW_LIMITS.maxCues)throw new HttpError(400,"Sequence review supports at most 512 caption cues");
      const sceneIds=new Set(rev.laneScenes.map(scene=>scene.id));
      const measured=captionOps.every(op=>!!op.sceneRef&&sceneIds.has(op.sceneRef))&&
        !!measuredAdviceClock(loaded.state,rev.laneScenes[0].id,new Set<string>());
      const scenes:SequenceScene[]=rev.laneScenes.map((scene,index)=>{
        const beat=rev.plan.beats[index];
        const selection=loaded.reviews.find(r=>r.sceneId===scene.id)?.selection;
        const event=loaded.decisions.find(d=>d.sceneId===scene.id);
        const chosen=loaded.assets.find(a=>a.id===selection?.assetId);
        const row=loaded.rows.find(r=>r.id===chosen?.id);
        const shot=loaded.briefs.shots.find(s=>s.sceneId===scene.id);
        // Only current exact revision decisions and currently eligible catalog
        // metadata qualify. Do not read bytes or infer rendered asset identity.
        const eligible=event&&selection&&["selected","approved"].includes(selection.status)&&event.assetId===selection.assetId&&
          event.status===selection.status&&event.planRevisionId===rev.id&&event.planRevision===rev.revision&&
          event.planFingerprint===rev.fingerprint&&event.contentPolicy===(loaded.projectPolicy??"standard")&&chosen&&row&&
          row.verificationStatus==="pass"&&row.contentHash===chosen.checksum&&shot&&
          matchStoryAsset(shot,[chosen],{islamicHistory:policy(loaded.projectPolicy),minimumDurationMs:loaded.minimumDurationMs(scene.id)}).status==="matched";
        return {sceneRef:scene.id,narration:scene.narration,
          startMs:beat?.sceneRef===scene.id?beat.narrationWindow.startMs:NaN,
          endMs:beat?.sceneRef===scene.id?beat.narrationWindow.endMs:NaN,
          selectedChecksum:eligible&&chosen?chosen.checksum:null,
          cues:captionOps.filter(op=>op.sceneRef===scene.id).map(op=>({
            text:typeof op.params?.text==="string"?op.params.text:"",
            startMs:op.startMs,endMs:op.endMs,timingSource:typeof op.params?.timingSource==="string"?op.params.timingSource:""
          }))
        };
      });
      const sequenceReview=inspectStorySequence(scenes,measured);
      const fresh=await bindReview(await load(id,true));
      if(fresh?.fingerprint!==binding.fingerprint)throw new HttpError(409,"Visual review changed; refresh the library review");
      return NextResponse.json({sequenceReview,planRevisionId:rev.id,planFingerprint:rev.fingerprint,reviewFingerprint:binding.fingerprint,validForMs:60000},{headers:{"Cache-Control":"private, no-store"}});
    }
    if(q.has("advice")) {
      if(!["owner","admin","editor"].includes(auth.ctx.role))throw new HttpError(403,"Editor permission required");
      const keys=["advice","sceneRef","expectedPlanRevisionId","expectedPlanFingerprint","expectedReviewFingerprint"];
      if([...q.keys()].length!==keys.length||keys.some(k=>q.getAll(k).length!==1||!q.get(k)||(q.get(k)?.length??0)>256)||
        q.get("advice")!=="1")throw new HttpError(400,"Invalid visual advice request");
      const loaded=await load(id,true), binding=await bindReview(loaded), rev=loaded.state.planRevision;
      if(!binding||!rev||rev.id!==q.get("expectedPlanRevisionId")||rev.fingerprint!==q.get("expectedPlanFingerprint")||
        binding.fingerprint!==q.get("expectedReviewFingerprint"))throw new HttpError(409,"Visual review changed; refresh the library review");
      const scene=rev.laneScenes.find(s=>s.id===q.get("sceneRef")), shot=loaded.briefs.shots.find(s=>s.sceneId===scene?.id),
        review=loaded.reviews.find(r=>r.sceneId===scene?.id);
      if(!scene||!shot||!review)throw new HttpError(404,"Unknown scene");
      const peers=new Set(loaded.state.assets.filter(a=>a.kind==="video"&&a.sceneRef).flatMap(a=>a.sceneRef?[a.sceneRef]:[]));
      for(const r of loaded.reviews)if(["selected","approved"].includes(r.selection.status)&&loaded.assets.some(a=>a.id===r.selection.assetId&&a.kind==="video"))peers.add(r.sceneId);
      const clock=measuredAdviceClock(loaded.state,scene.id,peers);
      let advice=inspectSourceGroundedVisuals(scene,shot,review,{renderingActive:binding.active,
        choiceLocked:loaded.state.assets.some(a=>a.sceneRef===scene.id&&(a.kind==="image"||a.kind==="video")),creatorMotion:!!scene.storyMotion},clock);
      if(advice.status==="observed"&&review.match.candidates.some(c=>{
        const row=loaded.rows.find(r=>r.id===c.asset.id);
        if(!row||row.verificationStatus!=="pass"||!row.contentHash||!(/^[0-9a-f]{64}$/).test(row.contentHash))return true;
        try {const m=JSON.parse(row.requestJson??"{}");return ["subject","action"].some(k=>!Array.isArray(m[k])||m[k].some((v:unknown)=>typeof v!=="string"));}catch{return true;}
      }))advice={version:1,status:"review-only",reason:"candidate-catalog-evidence-unverified",candidates:[]};
      const fresh=await bindReview(await load(id,true));
      if(fresh?.fingerprint!==binding.fingerprint)throw new HttpError(409,"Visual review changed; refresh the library review");
      return NextResponse.json({advice,sceneRef:scene.id,planRevisionId:rev.id,planFingerprint:rev.fingerprint,reviewFingerprint:binding.fingerprint,validForMs:60000},{headers:{"Cache-Control":"private, no-store"}});
    }
    const loaded=await load(id), {reviews,projectPolicy,classic}=loaded, binding=await bindReview(loaded);
    return NextResponse.json({scenes:reviews,contentPolicy:projectPolicy??"standard",workflow:classic?"studio-classic-editor":"studio-story-editor",sharedCatalog:true,preservesNarration:true,reviewFingerprint:binding?.fingerprint??null},{headers:{"Cache-Control":"private, no-store"}});
  }catch(e){return errorResponse(e);}
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req); if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status }); auth.enter();
  try {
    const id = (await ctx.params).id; const body = await req.json().catch(() => null) as { sceneId?: unknown; assetId?: unknown; action?: unknown; reason?: unknown } | null;
    const loaded = await load(id); if(loaded.classic&&!["owner","admin","editor"].includes(auth.ctx.role))throw new HttpError(403,"Editor permission required"); const sceneId = typeof body?.sceneId === "string" ? body.sceneId : ""; const action = body?.action === "replace" || body?.action === "approve" || body?.action === "decline" ? body.action : "select";
    const shot = loaded.briefs.shots.find((s) => s.sceneId === sceneId); if (!shot) return NextResponse.json({ error: "unknown sceneId" }, { status: 404 });
    const current = loaded.reviews.find((r) => r.sceneId === sceneId)?.selection ?? { sceneId, narration: shot.narration, assetId: null, status: "candidate", reason: "" };
    const assetId = typeof body?.assetId === "string" ? body.assetId : null; const opts = { islamicHistory: policy(loaded.projectPolicy), minimumDurationMs: loaded.minimumDurationMs(sceneId) }; let selection: AssetSelection;
    if (action === "decline") selection = declineStoryAsset(current, typeof body?.reason === "string" ? body.reason : undefined);
    else { if (!assetId) throw new Error("assetId is required"); if (action === "replace") selection = replaceStoryAsset(current, assetId, typeof body?.reason === "string" ? body.reason : "editor replacement", shot, loaded.assets, opts); else if (action === "approve") selection = approveStoryAsset({ ...current, assetId }, shot, loaded.assets, opts); else selection = selectStoryAsset(current, assetId, shot, loaded.assets, opts); }
    const chosen = loaded.assets.find((asset) => asset.id === selection.assetId);
    const motion=loaded.state.planRevision?.laneScenes.find(s=>s.id===sceneId)?.storyMotion;
    if(motion&&(action==="decline"||!chosen||chosen.kind==="video"||chosen.id!==motion.assetId||chosen.checksum!==motion.assetChecksum))
      throw new HttpError(409,"Reset Story motion before replacing or declining its bound still");
    if(chosen?.kind==="video"){
      const scenes=loaded.state.planRevision?.laneScenes??[];
      const peers=new Set(scenes.flatMap(s=>{const b=s.storyBoundary;return b?.version===2&&b.style!=="cut"?(b.fromSceneRef===sceneId?[s.id]:s.id===sceneId?[b.fromSceneRef]:[]):[];}));
      if(loaded.state.assets.some(a=>a.sceneRef&&peers.has(a.sceneRef)&&a.kind==="video"))
        throw new HttpError(409,"Story stock-to-stock fade is not supported; choose a still or explicitly change the boundary to Cut");
    }
    await db.$transaction(async tx=>{
      if(loaded.classic)await lockStudioAdmission(tx,orgId());
      // Same project CAS as render admission. A visual choice cannot race
      // an already-admitted immutable Story render or publication.
      const guard=await tx.studioProject.updateMany({where:{id,organizationId:orgId(),updatedAt:loaded.project.updatedAt,currentPlanRevisionId:loaded.project.currentPlanRevisionId},data:{updatedAt:new Date()}});
      if(guard.count!==1)throw new HttpError(409,"project changed during asset review; reload");
      const active=await tx.renderJob.findFirst({where:{projectId:id,organizationId:orgId(),state:{in:ACTIVE_JOB_STATES}},select:{id:true}});
      if(active)throw new HttpError(409,"cannot change a Story visual approval while rendering");
      if(loaded.classic&&action!=="decline"){
        const actual=await tx.mediaAsset.findFirst({where:{id:selection.assetId??"",organizationId:orgId(),kind:"image",OR:[{videoId:null},{videoId:id}]}});
        if(!actual||!chosen||chosen.kind!=="image"||actual.contentHash!==chosen.checksum)
          throw new HttpError(409,"Classic still changed during review");
        await readVerifiedClassicStill(actual,policy(loaded.projectPolicy));
      }
      await tx.studioEvent.create({ data: { projectId: id, organizationId: orgId(), stage: "story-asset-decision", sceneRef: sceneId, level: "info", message: JSON.stringify({ sceneId, assetId: selection.assetId, status: selection.status, reason: selection.reason, actor: auth.ctx.userId, planRevisionId: loaded.state.planRevision?.id ?? null, planRevision: loaded.state.planRevision?.revision ?? null, planFingerprint: loaded.state.planRevision?.fingerprint ?? null, contentPolicy: loaded.projectPolicy ?? "standard", ...(chosen?.kind === "video" ? { approvedContentHash: chosen.checksum, mediaKind: "video" } : loaded.classic&&chosen?.kind==="image"?{approvedContentHash:chosen.checksum,mediaKind:"image"}:{}) }) } });
    },loaded.classic?{timeout:60_000}:undefined);
    return NextResponse.json({ sceneId, selection, narration: shot.narration, reused: selection.status === "approved" });
  } catch (e) { return errorResponse(e); }
}
