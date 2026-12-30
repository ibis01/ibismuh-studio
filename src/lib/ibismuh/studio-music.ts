// AU-01 project adapter. No legacy Video fallback, synthesis or vendor calls.
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { stat, lstat, copyFile } from "node:fs/promises";
import path from "node:path";
import type { MusicTrack, StudioProject } from "@prisma/client";
import { db } from "./tenant-db";
import { assertCtx, orgId } from "./tenant";
import { materialize } from "./storage";
import { canonicalStringify, sha256Hex } from "./canonical";
import { audioReceiptHash, parseAudioReceipt } from "./audio-receipt";
import { narrationReceiptMatchesVoice } from "./providers/story-local-tts";
import { parsePlanEnvelope } from "./plan-envelope";
import { HttpError, ACTIVE_JOB_STATES, loadProjectRow, safeAssetPath, parseLaneDoc } from "./dto-mappers";
import { evidenceComplete, isCommercialEligible } from "./music-rights";
import { isNativeClassicLocal, supportsStudioMusicControls } from "./studio-catalogs";
import { validateClassicLocalNarration } from "./native-classic-render";
import type { StudioRenderTx } from "./studio-render-queue";
import { ORIGINAL_MUSIC_PROVIDER_V3, ORIGINAL_MUSIC_VERSION_V3, isOriginalMusicProvider } from "./original-music-recipe";
import { rankCandidates } from "./music-director";
import { runProcess } from "./proc";
import { MUSIC_SLIDER_GAIN } from "./music";
import { CUE_MOODS, CUE_ENERGIES, musicRegions, compileMusicCues, type CompiledMusicCue } from "./studio-music-cues";
import { STUDIO_MUSIC_OFF, SPEECH_FIRST_MIX_RECIPE, type StudioMusicControls, type StudioMusicSelection, type StudioMusicState } from "./studio-music-contract";
const HASH = /^[a-f0-9]{64}$/;
const MAX_BED_BYTES = 100 * 1024 * 1024;
type ApprovedTrack = StudioMusicControls & {
    mode: "track";
    trackId: string;
    fingerprint: string;
    projectId: string;
    organizationId: string;
    planRevisionId: string;
    planFingerprint: string;
    audioReceiptHash: string;
    narrationHash: string;
    durationMs: number;
    trackHash: string;
    rightsFingerprint: string;
    trackName: string;
    licenseType: string;
    licenseUrl: string | null;
    attributionText: string | null;
    version: 1;
    /** New opt-in Classic receipts alone retain the immutable composer version. */
    originalVersion?: typeof ORIGINAL_MUSIC_VERSION_V3;
};
type CueTrackReceipt = { trackId: string; trackHash: string; rightsFingerprint: string; trackName: string; licenseType: string; licenseUrl: string | null; attributionText: string | null };
type ApprovedCue = Omit<ApprovedTrack, "version" | "mode" | "trackId" | "trackHash" | "rightsFingerprint" | "licenseType" | "licenseUrl" | "attributionText"> & {
    version: 2; mode: "cues"; trackId: null; compiledCues: CompiledMusicCue[]; trackReceipts: CueTrackReceipt[];
};
export type ApprovedMusic = ApprovedTrack | ApprovedCue;
function refuse(message: string, status = 409): never { throw new HttpError(status, message); }
function eligiblePolicy(project: StudioProject): boolean { try {
    const p = (JSON.parse(project.briefJson) as {
        contentPolicy?: unknown;
    }).contentPolicy;
    return supportsStudioMusicControls(project.lane,project.voice) && (p === undefined || p === null || p === "standard");
}
catch {
    return false;
} }
function finite(v: unknown, min: number, max: number): number { if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)
    refuse(`music control must be a number between ${min} and ${max}`, 400); return v; }
export function validateMusicControls(raw: unknown): StudioMusicControls {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
        refuse("invalid music controls", 400);
    const v = raw as Record<string, unknown>;
    if(v.mixRecipe!==undefined&&(v.mixRecipe!==SPEECH_FIRST_MIX_RECIPE||v.mode!=="track"||v.duckIntensity==="off"))
        refuse("Speech-first is an explicit Story single-track recipe with ducking enabled",400);
    if (v.mode === "off")
        return { ...STUDIO_MUSIC_OFF };
    if (v.mode === "cues") {
        if (!Array.isArray(v.cues) || v.cues.length < 2 || v.cues.length > 3 || !["off", "subtle", "standard", "strong"].includes(String(v.duckIntensity)))
            refuse("choose two or three music cues and valid ducking", 400);
        const cues = v.cues.map((rawCue: unknown) => {
            if (!rawCue || typeof rawCue !== "object" || Array.isArray(rawCue)) refuse("invalid cue", 400);
            const c = rawCue as Record<string, unknown>;
            if (typeof c.firstBeatId !== "string" || !c.firstBeatId || c.firstBeatId.length > 128 || typeof c.trackId !== "string" || !c.trackId || c.trackId.length > 128 ||
                !CUE_MOODS.some(m => m === c.mood) || !CUE_ENERGIES.some(e => e === c.energy)) refuse("invalid cue identity, mood or energy", 400);
            return { firstBeatId: c.firstBeatId, trackId: c.trackId, volume: finite(c.volume, 0.01, 1), mood: c.mood as string, energy: c.energy as "low" | "medium" | "high" };
        });
        return { mode: "cues", trackId: null, cues, volume: 1, fadeInSec: finite(v.fadeInSec, 0, 10), fadeOutSec: finite(v.fadeOutSec, 0, 10), duckIntensity: v.duckIntensity as StudioMusicControls["duckIntensity"] };
    }
    if (v.mode !== "track" || typeof v.trackId !== "string" || !v.trackId || v.trackId.length > 128)
        refuse("select a verified music track or turn music off", 400);
    if (!["off", "subtle", "standard", "strong"].includes(String(v.duckIntensity)))
        refuse("invalid ducking intensity", 400);
    return { mode: "track", trackId: v.trackId, volume: finite(v.volume, 0.01, 1), fadeInSec: finite(v.fadeInSec, 0, 10), fadeOutSec: finite(v.fadeOutSec, 0, 10), duckIntensity: v.duckIntensity as StudioMusicControls["duckIntensity"], ...(v.mixRecipe===SPEECH_FIRST_MIX_RECIPE?{mixRecipe:SPEECH_FIRST_MIX_RECIPE}:{}) };
}
function storedFingerprint(t: MusicTrack): string | null { return t.storageFingerprint ?? (t.isOriginal && t.sourceProvider === "synthesis" && t.licenseCategory === "platform_owned" ? t.fingerprint : null); }
function trackEligible(t: MusicTrack): boolean { return t.isActive && ["platform_owned", "org_owned_verified", "verified_free_license"].includes(t.licenseCategory) && evidenceComplete(t) && isCommercialEligible(t) && t.territory === "*" && t.commercialUse && !!t.rightsVerifiedAt && !!t.sourceProvider && !!t.fingerprint && HASH.test(t.fingerprint) && HASH.test(storedFingerprint(t) ?? "") && Number.isFinite(t.durationSec) && t.durationSec > 0 && t.fileSizeBytes > 0 && t.fileSizeBytes <= MAX_BED_BYTES; }
export function rightsFingerprint(t: MusicTrack): string { return sha256Hex(canonicalStringify({ id: t.id, organizationId: t.organizationId, name: t.name, licenseType: t.licenseType, licenseCategory: t.licenseCategory, licenseUrl: t.licenseUrl, licenseVersion: t.licenseVersion, licenseEvidence: t.licenseEvidence, sourceUrl: t.sourceUrl, sourceProvider: t.sourceProvider, rightsVerifiedAt: t.rightsVerifiedAt?.toISOString(), commercialUse: t.commercialUse, attributionRequired: t.attributionRequired, attributionText: t.attributionText, territory: t.territory, expiry: t.licenseExpiry?.toISOString() ?? null, fingerprint: t.fingerprint, storageFingerprint: storedFingerprint(t), filePath: t.filePath, fileSizeBytes: t.fileSizeBytes, durationSec: t.durationSec })); }
async function fileHash(file: string, maxBytes: number): Promise<string> { const meta = await lstat(file).catch(() => null); if (!meta?.isFile() || meta.size <= 0 || meta.size > maxBytes)
    refuse("approved audio file missing, non-regular or exceeds the local mix bound"); const h = createHash("sha256"); for await (const chunk of createReadStream(file))
    h.update(chunk as Buffer); return h.digest("hex"); }
async function verifiedTrack(id: string) { const track = await db.musicTrack.findFirst({ where: { id, organizationId: orgId() } }); if (!track || !trackEligible(track))
    refuse("selected music track is unavailable or rights verification failed", 404);
    if(isOriginalMusicProvider(track.sourceProvider)||/^om-[a-f0-9]{64}$/.test(track.id))
        await (await import("./studio-original-music")).assertApprovedOriginalMusicTrack(track);
    const file = await materialize(track.filePath).catch(() => refuse("approved music file is missing")); if ((await stat(file).catch(() => null))?.size !== track.fileSizeBytes || await fileHash(file, MAX_BED_BYTES) !== storedFingerprint(track))
    refuse("approved music bytes changed; reverify the track"); return { track, file }; }
async function currentNarration(project: StudioProject, verifyBytes = false, tx:StudioRenderTx=db) {
    const rev = project.currentPlanRevisionId ? await tx.planRevision.findFirst({ where: { id: project.currentPlanRevisionId, projectId: project.id, organizationId: orgId() } }) : null;
    if (!rev)
        refuse("compile the narration plan first");
    const plan = parsePlanEnvelope(rev.planJson);
    if(isNativeClassicLocal(project.lane,project.voice)){
        const {receipt,asset}=await validateClassicLocalNarration(tx,project,rev,parseLaneDoc(rev.laneDocJson),plan,verifyBytes);
        return {rev,plan,receipt,narrationPath:verifyBytes?safeAssetPath(asset.storageKey):null,durationMs:receipt.durationMs};
    }
    const row = await tx.audioReceiptRecord.findFirst({ where: { projectId: project.id, organizationId: orgId() }, orderBy: { createdAt: "desc" } });
    if (!row || !row.narrationAssetId)
        refuse("generate measured narration first");
    const receipt = parseAudioReceipt(row.receiptJson);
    if (!narrationReceiptMatchesVoice(receipt, project.voice, plan.narration.text))
        refuse("narration is stale; regenerate narration first");
    const a = await tx.assetRecord.findFirst({ where: { id: row.narrationAssetId, projectId: project.id, organizationId: orgId(), kind: "audio" } });
    if (!a || a.contentHash !== receipt.sourceHash)
        refuse("measured narration asset is missing or stale");
    const durationMs = plan.beats.reduce((sum, b) => sum + (b.narrationWindow.endMs - b.narrationWindow.startMs), 0);
    if (!Number.isInteger(durationMs) || durationMs < 200 || durationMs > 600000 || Math.abs(durationMs - receipt.durationMs) > 100)
        refuse("composition clock differs from measured narration");
    const legacyPath = safeAssetPath(a.storageKey);
    const narrationPath = verifyBytes ? (existsSync(legacyPath) ? legacyPath : await materialize(a.storageKey).catch(() => refuse("measured narration file missing"))) : null;
    if (narrationPath && await fileHash(narrationPath, MAX_BED_BYTES) !== receipt.sourceHash)
        refuse("measured narration bytes changed");
    return { rev, plan, receipt, narrationPath, durationMs };
}
export function parseApprovedMusic(value: string | null | undefined): ApprovedMusic | null { if (!value)
    return null; try {
    const v = JSON.parse(value) as ApprovedMusic;
    const { fingerprint, ...body } = v;
    if(v.mixRecipe!==undefined&&v.originalVersion!==undefined)refuse("Speech-first is not a Classic receipt");
    if (!((v.version === 1 && validateMusicControls(v).mode === "track") || (v.version === 2 && validateMusicControls(v).mode === "cues" && Array.isArray(v.compiledCues) && Array.isArray(v.trackReceipts))) || !HASH.test(fingerprint) || sha256Hex(canonicalStringify(body)) !== fingerprint)
        refuse("stored music approval is invalid");
    return v;
}
catch (e) {
    if (e instanceof HttpError)
        throw e;
    return refuse("stored music approval is invalid");
} }
function publicSelection(p: ApprovedMusic | null): StudioMusicSelection { return p ? { mode: p.mode, trackId: p.trackId, ...(p.mode === "cues" ? { cues: p.cues } : {}), volume: p.volume, fadeInSec: p.fadeInSec, fadeOutSec: p.fadeOutSec, duckIntensity: p.duckIntensity, ...(p.mixRecipe?{mixRecipe:p.mixRecipe}:{}), fingerprint: p.fingerprint } : { ...STUDIO_MUSIC_OFF }; }
function compileBoundCues(controls: StudioMusicControls, n: Awaited<ReturnType<typeof currentNarration>>) {
    try { return compileMusicCues(controls.cues ?? [], musicRegions(n.plan.beats), n.durationMs); }
    catch (e) { return refuse(e instanceof Error ? e.message : "invalid cue plan", 400); }
}
function matchBinding(p: ApprovedMusic, project: StudioProject, n: Awaited<ReturnType<typeof currentNarration>>) {
    if(p.mixRecipe!==undefined&&(project.lane!=="story"||p.mode!=="track"||p.mixRecipe!==SPEECH_FIRST_MIX_RECIPE||p.duckIntensity==="off"||
        !n.plan.audioReceipt||audioReceiptHash(n.plan.audioReceipt)!==audioReceiptHash(n.receipt)))
        refuse("Speech-first approval is valid only for current measured Story single-track with ducking");
    if (!eligiblePolicy(project) || p.organizationId !== orgId() || p.projectId !== project.id || p.planRevisionId !== n.rev.id || p.planFingerprint !== n.plan.fingerprint || p.audioReceiptHash !== audioReceiptHash(n.receipt) || p.narrationHash !== n.receipt.sourceHash || p.durationMs !== n.durationMs)
    refuse("music approval is stale for this plan, narration or policy; approve again"); }
function assertClassicTrack(track:MusicTrack,durationMs:number){
    if(track.sourceProvider!==ORIGINAL_MUSIC_PROVIDER_V3)refuse("Classic supports only explicitly approved V3 original music",400);
    if(!Number.isFinite(track.durationSec)||Math.floor(track.durationSec*1000)<durationMs)refuse("Choose a V3 track at least as long as the measured Classic narration",400);
}
export async function verifyClassicTrackAudio(track:MusicTrack,file:string,durationMs:number){
    assertClassicTrack(track,durationMs);
    const {stdout}=await runProcess("ffprobe",["-v","error","-protocol_whitelist","file,pipe","-show_entries","stream=codec_type,codec_name,sample_rate,channels,duration_ts,time_base","-of","json",file],{timeoutMs:30000,label:"Classic original V3 source clock"});
    let streams:unknown;
    try{streams=JSON.parse(stdout).streams;}catch{refuse("Classic V3 track source clock is unreadable");}
    if(!Array.isArray(streams)||streams.length!==1)refuse("Classic V3 track must be a single FLAC audio stream");
    const a=streams[0];
    if(a.codec_type!=="audio"||a.codec_name!=="flac"||Number(a.sample_rate)!==48000||a.channels!==2||a.time_base!=="1/48000"||
       Number(a.duration_ts)!==track.durationSec*48000||Number(a.duration_ts)<durationMs*48)
        refuse("Classic V3 source sample clock differs from its approved receipt or is too short");
}
export async function validateClassicTrackMetadata(track:MusicTrack,durationMs:number,tx:StudioRenderTx=db){
    assertClassicTrack(track,durationMs);
    if(!trackEligible(track))refuse("Classic original music rights are unavailable or stale");
    await (await import("./studio-original-music")).assertApprovedOriginalMusicTrack(track,tx);
}
/** Transaction-safe authority for Classic only; no file I/O and no new
 * approval source. The ordinary mixer verifies immutable bytes separately. */
export async function validateClassicMusicSnapshot(tx:StudioRenderTx,project:StudioProject){
    if(!isNativeClassicLocal(project.lane,project.voice)||project.musicSelectionJson===null)return;
    const p=parseApprovedMusic(project.musicSelectionJson);
    if(!p||p.mode!=="track"||p.originalVersion!==ORIGINAL_MUSIC_VERSION_V3)refuse("Classic requires a single approved V3 track or Off");
    const n=await currentNarration(project,false,tx);
    matchBinding(p,project,n);
    const track=await tx.musicTrack.findFirst({where:{id:p.trackId,organizationId:project.organizationId}});
    if(!track)refuse("Classic approved music track missing");
    await validateClassicTrackMetadata(track,n.durationMs,tx);
    if(storedFingerprint(track)!==p.trackHash||rightsFingerprint(track)!==p.rightsFingerprint)refuse("Classic approved music rights or bytes changed; approve again");
}
export async function getStudioMusic(projectId: string): Promise<StudioMusicState> {
    const project = await loadProjectRow(projectId);
    if (!supportsStudioMusicControls(project.lane,project.voice))
        refuse("music controls are available for Story and opted local Classic only", 400);
    const classic=isNativeClassicLocal(project.lane,project.voice);
    const policyAllowsMusic = eligiblePolicy(project);
    const selected = parseApprovedMusic(project.musicSelectionJson);
    const n = await currentNarration(project).catch(() => null);
    let stale = !!selected && !n;
    if (selected && n)
        try {
            matchBinding(selected, project, n);
            if(classic)await validateClassicMusicSnapshot(db,project);
            const receipts = selected.mode === "cues" ? selected.trackReceipts : [selected];
            if (selected.mode === "cues" && canonicalStringify(compileBoundCues(selected, n)) !== canonicalStringify(selected.compiledCues)) stale = true;
            for (const r of receipts) {
                const t = await db.musicTrack.findFirst({ where: { id: r.trackId, organizationId: orgId() } });
                if (!t || !trackEligible(t) || rightsFingerprint(t) !== r.rightsFingerprint) stale = true;
            }
        }
        catch {
            stale = true;
        }
    // A legacy V1 plan may be valid for a continuous bed but not for scene cues.
    // Keep Off/V1 available instead of failing the entire music panel.
    let regions: StudioMusicState["regions"] = [];
    if (n&&!classic) {
        try { regions = musicRegions(n.plan.beats); } catch { /* cue mode unavailable */ }
    }
    const tracks = policyAllowsMusic ? await db.musicTrack.findMany({ where: { organizationId: orgId(), isActive: true, ...(classic?{sourceProvider:ORIGINAL_MUSIC_PROVIDER_V3}:{}) }, orderBy: { id: "asc" }, take: classic?24:200 }) : [];
    let verified = tracks.filter(trackEligible);
    if(classic){
        const candidates:MusicTrack[]=[];
        for(const track of verified){
            try{await validateClassicTrackMetadata(track,n?.durationMs??0);candidates.push(track);}
            catch{/* unverified, revoked, legacy or too short is not a Classic candidate */}
        }
        verified=candidates;
    }
    const ranked = rankCandidates(verified, { moodId: null, niche: null, audioDurationSec: n ? n.durationMs / 1000 : null, monetized: true, extraMoodTags: [project.tone.toLowerCase()] });
    const byId = new Map(verified.map(t => [t.id, t]));
    return { selection: publicSelection(selected), tracks: ranked.sort((a, b) => b.rankKey - a.rankKey || a.trackId.localeCompare(b.trackId)).map(r => { const t = byId.get(r.trackId); if (!t)
            refuse("ranked music candidate missing"); return { id: t.id, name: t.name, moods: r.moodTags, genre: t.genre, durationSec: t.durationSec, licenseType: t.licenseType, attributionText: t.attributionText, previewUrl: `/api/music/${t.id}/audio`, reasons: r.reasons }; }), narrationReady: !!n, policyAllowsMusic, stale, regions };
}
export async function approveStudioMusic(projectId: string, raw: unknown): Promise<StudioMusicState> {
    const project = await loadProjectRow(projectId);
    if (!supportsStudioMusicControls(project.lane,project.voice))
        refuse("music controls are available for Story and opted local Classic only", 400);
    const classic=isNativeClassicLocal(project.lane,project.voice);
    if(classic&&!["owner","admin","editor"].includes(assertCtx("Classic music approval").role))refuse("Editor permission required",403);
    const controls = validateMusicControls(raw);
    if(controls.mixRecipe!==undefined){
        if(project.lane!=="story")refuse("Speech-first mix is available for Story only",400);
        if(!["owner","admin","editor"].includes(assertCtx("Speech-first music approval").role))refuse("Editor permission required",403);
    }
    if(classic&&controls.mode==="cues")refuse("Classic supports a single V3 track, not music cues",400);
    let picked: ApprovedMusic | null = null;
    if (controls.mode === "track") {
        if (!eligiblePolicy(project))
            refuse("background music is disabled by this project's content policy", 403);
        const n = await currentNarration(project, true);
        if(controls.mixRecipe===SPEECH_FIRST_MIX_RECIPE){
            if(!n.plan.audioReceipt||audioReceiptHash(n.plan.audioReceipt)!==audioReceiptHash(n.receipt))
                refuse("Compile the current measured narration before speech-first approval");
            if(!n.narrationPath)refuse("measured narration missing");
            try{await (await import("./studio-audio-mix")).assertSpeechFirstNarration(n.narrationPath,n.durationMs);}
            catch(e){refuse(e instanceof Error?e.message:"Narration could not be measured for speech-first",400);}
        }
        if (!controls.trackId)
            refuse("select a track", 400);
        const { track,file } = await verifiedTrack(controls.trackId);
        if(classic){await validateClassicTrackMetadata(track,n.durationMs);await verifyClassicTrackAudio(track,file,n.durationMs);}
        const trackHash = storedFingerprint(track);
        if (!trackHash)
            refuse("verified playback checksum missing");
        const body = { ...controls, mode: "track" as const, trackId: track.id, projectId: project.id, organizationId: orgId(), planRevisionId: n.rev.id, planFingerprint: n.plan.fingerprint, audioReceiptHash: audioReceiptHash(n.receipt), narrationHash: n.receipt.sourceHash, durationMs: n.durationMs, trackHash, rightsFingerprint: rightsFingerprint(track), trackName: track.name, licenseType: track.licenseType, licenseUrl: track.licenseUrl, attributionText: track.attributionText, version: 1 as const, ...(classic?({originalVersion:ORIGINAL_MUSIC_VERSION_V3} as const):{}) };
        picked = { ...body, fingerprint: sha256Hex(canonicalStringify(body)) };
    }
    if (controls.mode === "cues") {
        if (!eligiblePolicy(project)) refuse("background music is disabled by this project's content policy", 403);
        const n = await currentNarration(project, true);
        const compiledCues = compileBoundCues(controls, n);
        const trackReceipts: CueTrackReceipt[] = [];
        for (const id of [...new Set(compiledCues.map(c => c.trackId))]) {
            const { track } = await verifiedTrack(id);
            const trackHash = storedFingerprint(track);
            if (!trackHash) refuse("verified playback checksum missing");
            if (compiledCues.some(c => c.trackId === id && c.sourceSamples > Math.floor(track.durationSec * 48000)))
                refuse("cue track is too short; choose a longer verified source", 400);
            trackReceipts.push({trackId: id, trackHash, rightsFingerprint: rightsFingerprint(track), trackName: track.name, licenseType: track.licenseType, licenseUrl: track.licenseUrl, attributionText: track.attributionText});
        }
        const body = { ...controls, mode: "cues" as const, trackId: null, projectId: project.id, organizationId: orgId(), planRevisionId: n.rev.id, planFingerprint: n.plan.fingerprint, audioReceiptHash: audioReceiptHash(n.receipt), narrationHash: n.receipt.sourceHash, durationMs: n.durationMs, compiledCues, trackReceipts, trackName: trackReceipts.map(r => r.trackName).join(" / "), version: 2 as const };
        picked = { ...body, fingerprint: sha256Hex(canonicalStringify(body)) };
    }
    await db.$transaction(async (tx) => { if(classic)await (await import("./studio-render-queue")).lockStudioAdmission(tx,orgId());
        if(classic&&picked)await validateClassicMusicSnapshot(tx,{...project,musicSelectionJson:canonicalStringify(picked)});
        const active = await tx.renderJob.findFirst({ where: { projectId, organizationId: orgId(), state: { in: ACTIVE_JOB_STATES } } }); if (active)
        refuse("cannot change music while a render is active"); const changed = await tx.studioProject.updateMany({ where: { id: projectId, organizationId: orgId(), updatedAt: project.updatedAt, currentPlanRevisionId: project.currentPlanRevisionId }, data: { musicSelectionJson: picked ? canonicalStringify(picked) : null } }); if (changed.count !== 1)
        refuse("project changed while approving music; reload and try again"); });
    return getStudioMusic(projectId);
}
export async function validatedStudioMusic(project: StudioProject, picked: ApprovedMusic | null, scratch?: string) {
    if (!picked)
        return null;
    const classic=isNativeClassicLocal(project.lane,project.voice);
    if(classic){
        if(picked.mode!=="track"||parseApprovedMusic(project.musicSelectionJson)?.fingerprint!==picked.fingerprint)
            refuse("Classic music approval is not current; approve a single V3 track again");
        await validateClassicMusicSnapshot(db,project);
    }
    const n = await currentNarration(project, true);
    matchBinding(picked, project, n);
    if (picked.mode === "cues") {
        const compiled = compileBoundCues(picked, n);
        if (canonicalStringify(compiled) !== canonicalStringify(picked.compiledCues) ||
            canonicalStringify([...new Set(compiled.map(c => c.trackId))]) !== canonicalStringify(picked.trackReceipts.map(r => r.trackId)))
            refuse("approved cue clock or track bindings changed");
        if (!n.narrationPath) refuse("measured narration missing");
        let narrationPath = n.narrationPath;
        if (scratch) {
            narrationPath = path.join(scratch, "approved-cue-narration.wav");
            await copyFile(n.narrationPath, narrationPath);
            if (await fileHash(narrationPath, MAX_BED_BYTES) !== picked.narrationHash) refuse("narration bytes changed");
        }
        const paths = new Map<string,string>();
        for (const [i,r] of picked.trackReceipts.entries()) {
            const { track,file } = await verifiedTrack(r.trackId);
            if (storedFingerprint(track) !== r.trackHash || rightsFingerprint(track) !== r.rightsFingerprint)
                refuse("approved cue track rights or bytes changed; approve again");
            let bedPath = file;
            if (scratch) {
                bedPath = path.join(scratch, "approved-cue-" + i + ".audio");
                await copyFile(file, bedPath);
                if (await fileHash(bedPath, MAX_BED_BYTES) !== r.trackHash) refuse("cue bytes changed while materializing mix");
            }
            paths.set(r.trackId, bedPath);
        }
        const cues = compiled.map(c => {
            const file = paths.get(c.trackId);
            if (!file) refuse("approved cue source binding missing");
            return {...c, path: file, gain: c.volume * MUSIC_SLIDER_GAIN };
        });
        return { bedPath: cues[0].path, cues, narrationPath, totalMs: n.durationMs, mix: { gain: 1, fadeInSec: picked.fadeInSec, fadeOutSec: picked.fadeOutSec, duckIntensity: picked.duckIntensity } };
    }
    const { track, file } = await verifiedTrack(picked.trackId);
    if(classic){await validateClassicTrackMetadata(track,n.durationMs);await verifyClassicTrackAudio(track,file,n.durationMs);}
    if (storedFingerprint(track) !== picked.trackHash || rightsFingerprint(track) !== picked.rightsFingerprint)
        refuse("approved track rights or bytes changed; approve again");
    if (!n.narrationPath)
        refuse("measured narration missing");
    let bedPath = file, narrationPath = n.narrationPath;
    if (scratch) {
        bedPath = path.join(scratch, "approved-bed" + path.extname(file));
        narrationPath = path.join(scratch, "approved-narration.wav");
        await copyFile(file, bedPath);
        await copyFile(n.narrationPath, narrationPath);
        if (await fileHash(bedPath, MAX_BED_BYTES) !== picked.trackHash || await fileHash(narrationPath, MAX_BED_BYTES) !== picked.narrationHash)
            refuse("audio bytes changed while materializing mix");
    }
    return { bedPath, narrationPath, totalMs: n.durationMs, ...(picked.mixRecipe?{mixRecipe:picked.mixRecipe}:{}), mix: { gain: picked.volume * MUSIC_SLIDER_GAIN, fadeInSec: picked.fadeInSec, fadeOutSec: picked.fadeOutSec, duckIntensity: picked.duckIntensity } };
}
