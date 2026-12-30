// SND01-authority-preview-v1: INACTIVE, pure metadata contract only.
// No DB/storage/renderer/worker/preview/queue API. A future server adapter must
// derive this snapshot from authenticated actor & tenant rows, current plan,
// measured narration/clock, verified source bytes & rights and visual decision.
// Calling this module is not authorization, publication, or proof of audio.
import {canonicalStringify,sha256Hex} from "./canonical";
import {STUDIO_SOUND_RATE,STUDIO_SOUND_SOURCE_SAMPLES,STUDIO_SOUND_MAX_GAIN,isStudioSoundKind,type StudioSoundCue,type StudioSoundKind,type BoundStudioSoundCue} from "./studio-sound-contract";

const MAX_CUES=60,MAX_TOTAL_SAMPLES=600*STUDIO_SOUND_RATE,MAX_SOURCE_BYTES=12*1024*1024,MAX_SELECTION_BYTES=200_000;
const RECIPE="story-original-ambience-v1",PROVIDER="local-original-ambience";
const SOURCE_URL="https://github.com/ibis01/ibismuh-studio/blob/ea1680043545550ac6b0f2b7f3666f6b38e142e9/src/lib/ibismuh/ambience.ts";
const LICENSE="Ibismuh Studio original procedural ambience — platform-owned";
const hashPattern=/^[a-f0-9]{64}$/;
type Region={sceneRef:string;startSample:number;endSample:number;approved:boolean};
type Source={kind:StudioSoundKind;assetId:string;organizationId:string;hash:string;bytes:number;sampleRate:number;channels:number;sourceSamples:number;provider:string;recipe:string;sourcePageUrl:string;licenseLabel:string;rightsStatus:string;verificationStatus:string;rightsFingerprint:string};
type Visual={sceneRef:string;assetId:string;catalogId:string;organizationId:string;projectId:string;planRevisionId:string;planFingerprint:string;hash:string;rightsFingerprint:string;contentPolicy:string;approval:string;rightsStatus:string;verificationStatus:string;licenseLabel:string;licenseUrl:string;sourcePageUrl:string;attributionRequired:boolean;attributionText:string|null};
export type TrustedStorySoundSnapshot={
 projectId:string;organizationId:string;actorId:string;role:string;lane:string;policy:string;mutationToken:string;activeRenderJobs:number;activeEditorIds:string[];
 planRevisionId:string;planFingerprint:string;voiceId:string;receiptHash:string;narrationHash:string;narrationSource:string;
 sampleRate:number;totalSamples:number;regions:Region[];sources:Source[];visuals:Visual[];selectionJson:string|null;
};
type ChangeScope={expectedProjectId:string;expectedOrganizationId:string;expectedMutationToken:string;expectedSelectionJson:string|null};
export type StorySoundOffChange=ChangeScope&{mode:"off";cues:[]};
export type StorySoundOnChange=ChangeScope&{mode:"scenes";expectedPlanRevisionId:string;expectedPlanFingerprint:string;cues:StudioSoundCue[]};
export type StorySoundChange=StorySoundOffChange|StorySoundOnChange;
export type TrustedStorySoundOffScope=Pick<TrustedStorySoundSnapshot,"projectId"|"organizationId"|"actorId"|"role"|"lane"|"mutationToken"|"activeRenderJobs"|"selectionJson">;
export type StorySoundApproval={
 version:"SND01-authority-preview-v1";mode:"scenes";projectId:string;organizationId:string;approvedBy:string;policy:"standard";
 planRevisionId:string;planFingerprint:string;voiceId:string;receiptHash:string;narrationHash:string;sampleRate:number;totalSamples:number;sampleClockHash:string;
 cues:StudioSoundCue[];compiledCues:BoundStudioSoundCue[];sources:Source[];visuals:Visual[];fingerprint:string;
};
type Prepared={version:"SND01-authority-preview-v1";change:StorySoundChange;expectedSelectionJson:string|null;expectedMutationToken:string;evidenceFingerprint:string;nextSelectionJson:string|null};

const refuse=(message:string):never=>{throw Error("Story ambience authority refused: "+message);};
function record(raw:unknown,fields:string[],name:string):Record<string,unknown>{
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.getPrototypeOf(raw)!==Object.prototype)refuse("invalid "+name);
 const row=raw as Record<string,unknown>;
 if(Object.keys(row).length!==fields.length||fields.some(k=>!Object.hasOwn(row,k)))refuse("unknown or missing "+name+" fields");
 return row;
}
const bounded=(v:unknown,max=128):v is string=>typeof v==="string"&&v.length>0&&v.length<=max&&v.trim()===v;
const digest=(v:unknown):v is string=>typeof v==="string"&&hashPattern.test(v);
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max;
function url(v:unknown):v is string{
 if(!bounded(v,2048))return false;
 try{const u=new URL(v);return u.protocol==="https:"&&!!u.hostname&&!u.username&&!u.password;}catch{return false;}
}
function exactSelectionBytes(raw:unknown){
 if(raw!==null&&(typeof raw!=="string"||Buffer.byteLength(raw,"utf8")>MAX_SELECTION_BYTES||!raw.length))refuse("selection bytes missing or oversized");
}
function exactCue(raw:unknown):StudioSoundCue{
 const c=record(raw,["sceneRef","kind","gain"],"cue");
 if(!bounded(c.sceneRef)||!isStudioSoundKind(c.kind)||typeof c.gain!=="number"||!Number.isFinite(c.gain)||c.gain<=0||c.gain>STUDIO_SOUND_MAX_GAIN||Number(c.gain.toFixed(6))!==c.gain)return refuse("cue scene/kind/gain invalid");
 return {sceneRef:c.sceneRef,kind:c.kind,gain:c.gain};
}
function exactChange(raw:unknown):StorySoundChange{
 const mode=raw&&typeof raw==="object"&&Object.hasOwn(raw,"mode")?(raw as {mode:unknown}).mode:undefined;
 const common=["mode","expectedProjectId","expectedOrganizationId","expectedMutationToken","expectedSelectionJson","cues"];
 const c=record(raw,mode==="off"?common:[...common,"expectedPlanRevisionId","expectedPlanFingerprint"],"change");
 exactSelectionBytes(c.expectedSelectionJson);
 if((c.mode!=="off"&&c.mode!=="scenes")||!bounded(c.expectedProjectId)||!bounded(c.expectedOrganizationId)||!bounded(c.expectedMutationToken)||!Array.isArray(c.cues)||c.cues.length>MAX_CUES)return refuse("change identity or cue count invalid");
 if(c.mode==="off"){
  if(c.cues.length)return refuse("off must be empty");
  return {mode:"off",expectedProjectId:c.expectedProjectId,expectedOrganizationId:c.expectedOrganizationId,expectedMutationToken:c.expectedMutationToken,expectedSelectionJson:c.expectedSelectionJson as string|null,cues:[]};
 }
 if(!bounded(c.expectedPlanRevisionId)||!digest(c.expectedPlanFingerprint)||!c.cues.length)return refuse("explicit current plan identity and scene cues required");
 const cues=c.cues.map(exactCue);
 if(new Set(cues.map(v=>v.sceneRef)).size!==cues.length)return refuse("duplicate scene cues");
 return {...c,cues} as StorySoundOnChange;
}
/** Off must stay reachable with stale or revoked audio/visual rights, absent
 * narration or a different authorized editor. Only current trusted row
 * identity, actor/edit permission, no in-flight render, exact row version and
 * prior bytes are needed. No plan or prior approval is parsed. */
function validateOffScope(raw:unknown):TrustedStorySoundOffScope{
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.getPrototypeOf(raw)!==Object.prototype)return refuse("invalid trusted off scope");
 const row=raw as Record<string,unknown>;
 const fields=["projectId","organizationId","actorId","role","lane","mutationToken","activeRenderJobs","selectionJson"];
 if(fields.some(k=>!Object.hasOwn(row,k)))return refuse("missing current off scope");
 const s=Object.fromEntries(fields.map(k=>[k,row[k]]));
 exactSelectionBytes(s.selectionJson);
 if(![s.projectId,s.organizationId,s.actorId,s.mutationToken].every(v=>bounded(v))||typeof s.role!=="string"||!["owner","admin","editor"].includes(s.role)||s.lane!=="story"||s.activeRenderJobs!==0)return refuse("off actor, tenant, project, lane or active render unavailable");
 return s as TrustedStorySoundOffScope;
}
function offEvidence(s:TrustedStorySoundOffScope){
 const {selectionJson:_,mutationToken:__,...bound}=s;void _;void __;
 return sha256Hex(canonicalStringify(bound));
}
function checkCurrent(c:StorySoundChange,s:TrustedStorySoundOffScope){
 if(c.expectedProjectId!==s.projectId||c.expectedOrganizationId!==s.organizationId||c.expectedMutationToken!==s.mutationToken||c.expectedSelectionJson!==s.selectionJson)return refuse("stale or foreign expected project, tenant, mutation or selection");
}
function validateSnapshot(raw:unknown):TrustedStorySoundSnapshot{
 const s=record(raw,["projectId","organizationId","actorId","role","lane","policy","mutationToken","activeRenderJobs","activeEditorIds","planRevisionId","planFingerprint","voiceId","receiptHash","narrationHash","narrationSource","sampleRate","totalSamples","regions","sources","visuals","selectionJson"],"trusted snapshot");
 exactSelectionBytes(s.selectionJson);
 if(![s.projectId,s.organizationId,s.actorId,s.mutationToken,s.planRevisionId,s.voiceId].every(v=>bounded(v))||![s.planFingerprint,s.receiptHash,s.narrationHash].every(digest)||typeof s.role!=="string"||!["owner","admin","editor"].includes(s.role)||s.lane!=="story"||s.policy!=="standard"||s.activeRenderJobs!==0||s.narrationSource!=="measured"||s.sampleRate!==STUDIO_SOUND_RATE||!integer(s.totalSamples,9600,MAX_TOTAL_SAMPLES))return refuse("scope, actor, policy, render, receipt or measured sample clock unavailable");
 if(!Array.isArray(s.activeEditorIds)||!s.activeEditorIds.length||s.activeEditorIds.length>1000||!s.activeEditorIds.every(v=>bounded(v))||new Set(s.activeEditorIds).size!==s.activeEditorIds.length||!bounded(s.actorId)||!s.activeEditorIds.includes(s.actorId))return refuse("current trusted editor membership unavailable");
 if(!Array.isArray(s.regions)||!s.regions.length||s.regions.length>MAX_CUES||!Array.isArray(s.sources)||s.sources.length>2||!Array.isArray(s.visuals)||s.visuals.length>MAX_CUES)return refuse("invalid bounded snapshot collections");
 let cursor=0;const regionIds=new Set<string>();
 for(const r0 of s.regions){
  const r=record(r0,["sceneRef","startSample","endSample","approved"],"region");
  if(!bounded(r.sceneRef)||regionIds.has(r.sceneRef)||!integer(r.startSample,0,MAX_TOTAL_SAMPLES)||!integer(r.endSample,1,MAX_TOTAL_SAMPLES)||r.startSample!==cursor||r.endSample<=cursor||r.endSample-cursor>STUDIO_SOUND_SOURCE_SAMPLES||typeof r.approved!=="boolean")return refuse("sample regions must uniquely and contiguously cover bounded clock");
  cursor=r.endSample;regionIds.add(r.sceneRef);
 }
 if(cursor!==s.totalSamples)return refuse("sample regions do not cover measured clock");
 const kinds=new Set<string>(),assets=new Set<string>();
 for(const r0 of s.sources){
  const r=record(r0,["kind","assetId","organizationId","hash","bytes","sampleRate","channels","sourceSamples","provider","recipe","sourcePageUrl","licenseLabel","rightsStatus","verificationStatus","rightsFingerprint"],"source receipt");
  if(!isStudioSoundKind(r.kind)||kinds.has(r.kind)||!bounded(r.assetId)||assets.has(r.assetId)||r.organizationId!==s.organizationId||!digest(r.hash)||!digest(r.rightsFingerprint)||!integer(r.bytes,STUDIO_SOUND_SOURCE_SAMPLES*4+44,MAX_SOURCE_BYTES)||r.sampleRate!==STUDIO_SOUND_RATE||r.channels!==2||r.sourceSamples!==STUDIO_SOUND_SOURCE_SAMPLES||r.provider!==PROVIDER||r.recipe!==RECIPE||r.sourcePageUrl!==SOURCE_URL||r.licenseLabel!==LICENSE||r.rightsStatus!=="approved"||r.verificationStatus!=="pass")return refuse("original source identity, rights, finite format or tenant not verified");
  kinds.add(r.kind);assets.add(r.assetId);
 }
 const visuals=new Set<string>();
 for(const r0 of s.visuals){
  const r=record(r0,["sceneRef","assetId","catalogId","organizationId","projectId","planRevisionId","planFingerprint","hash","rightsFingerprint","contentPolicy","approval","rightsStatus","verificationStatus","licenseLabel","licenseUrl","sourcePageUrl","attributionRequired","attributionText"],"visual receipt");
  if(!bounded(r.sceneRef)||!regionIds.has(r.sceneRef)||visuals.has(r.sceneRef)||!bounded(r.assetId)||!bounded(r.catalogId)||r.organizationId!==s.organizationId||r.projectId!==s.projectId||r.planRevisionId!==s.planRevisionId||r.planFingerprint!==s.planFingerprint||!digest(r.hash)||!digest(r.rightsFingerprint)||r.contentPolicy!=="standard"||r.approval!=="approved"||typeof r.rightsStatus!=="string"||!["approved","provider-licensed","attribution-required"].includes(r.rightsStatus)||r.verificationStatus!=="pass"||!bounded(r.licenseLabel,256)||!url(r.licenseUrl)||!url(r.sourcePageUrl)||typeof r.attributionRequired!=="boolean"||(r.attributionText!==null&&!bounded(r.attributionText,2048))||((r.attributionRequired||r.rightsStatus==="attribution-required")&&!r.attributionText))return refuse("visual rights, policy, exact approval or tenant unavailable");
  visuals.add(r.sceneRef);
 }
 // Clone after structural and range validation; future evidence fingerprint must not reference mutable caller objects.
 return JSON.parse(canonicalStringify(s)) as TrustedStorySoundSnapshot;
}
function evidence(s:TrustedStorySoundSnapshot){
 const {selectionJson:_,mutationToken:__,...bound}=s;void _;void __;
 return sha256Hex(canonicalStringify(bound));
}
function buildApproval(s:TrustedStorySoundSnapshot,cues:StudioSoundCue[],approvedBy=s.actorId):StorySoundApproval{
 if(!s.activeEditorIds.includes(approvedBy))return refuse("original approver is no longer authorized");
 const wanted=new Map(cues.map(c=>[c.sceneRef,c]));
 const compiledCues:BoundStudioSoundCue[]=[],sources:Source[]=[],visuals:Visual[]=[],ordered:StudioSoundCue[]=[];
 for(const r of s.regions){
  const c=wanted.get(r.sceneRef);if(!c)continue;
  const source=s.sources.find(x=>x.kind===c.kind),visual=s.visuals.find(x=>x.sceneRef===r.sceneRef);
  if(!r.approved||!source||!visual)return refuse("selected scene lacks approved visual/source rights");
  const half=Math.floor((r.endSample-r.startSample)/2),fade=Math.min(12000,half);
  ordered.push(c);compiledCues.push({...c,startSample:r.startSample,endSample:r.endSample,sourceStartSample:0,sourceSamples:STUDIO_SOUND_SOURCE_SAMPLES,fadeInSamples:fade,fadeOutSamples:fade});
  if(!sources.some(x=>x.kind===source.kind))sources.push(source);visuals.push(visual);
 }
 if(compiledCues.length!==cues.length||!ordered.length)return refuse("unknown or empty selected scene");
 const body:Omit<StorySoundApproval,"fingerprint">={version:"SND01-authority-preview-v1",mode:"scenes",projectId:s.projectId,organizationId:s.organizationId,approvedBy,policy:"standard",planRevisionId:s.planRevisionId,planFingerprint:s.planFingerprint,voiceId:s.voiceId,receiptHash:s.receiptHash,narrationHash:s.narrationHash,sampleRate:s.sampleRate,totalSamples:s.totalSamples,sampleClockHash:sha256Hex(canonicalStringify({sampleRate:s.sampleRate,totalSamples:s.totalSamples,regions:s.regions})),cues:ordered,compiledCues,sources,visuals};
 return {...body,fingerprint:sha256Hex(canonicalStringify(body))};
}
function stored(raw:string,s:TrustedStorySoundSnapshot):StorySoundApproval{
 let p:unknown;try{p=JSON.parse(raw);}catch{return refuse("stored approval parse failed");}
 const row=record(p,["version","mode","projectId","organizationId","approvedBy","policy","planRevisionId","planFingerprint","voiceId","receiptHash","narrationHash","sampleRate","totalSamples","sampleClockHash","cues","compiledCues","sources","visuals","fingerprint"],"stored approval");
 if(!Array.isArray(row.cues)||!row.cues.length||row.cues.length>MAX_CUES)return refuse("stored cue count");
 const cues=row.cues.map(exactCue);
 if(new Set(cues.map(v=>v.sceneRef)).size!==cues.length)return refuse("duplicate stored cue");
 if(!bounded(row.approvedBy))return refuse("stored approver missing");
 const expected=buildApproval(s,cues,row.approvedBy);
 if(canonicalStringify(expected)!==raw)return refuse("stored approval stale, tampered, noncanonical or incompatible");
 return expected;
}
/** Historical NULL is sound-off, unchanged. Unknown non-null never means off. */
export function readStorySoundAuthority(raw:unknown,snapshot?:unknown):StorySoundApproval|null{
 exactSelectionBytes(raw);if(raw===null){
  if(snapshot!==undefined&&(!snapshot||typeof snapshot!=="object"||!Object.hasOwn(snapshot,"selectionJson")||(snapshot as {selectionJson:unknown}).selectionJson!==null))return refuse("null readback differs from supplied snapshot");
  return null;
 }
 const s=validateSnapshot(snapshot);
 if(s.selectionJson!==raw)return refuse("stored bytes differ from trusted snapshot");
 return stored(raw as string,s);
}
export function prepareStorySoundChange(raw:unknown,snapshot:unknown):Prepared{
 const c=exactChange(raw);
 if(c.mode==="off"){
  const s=validateOffScope(snapshot);checkCurrent(c,s);
  return {version:"SND01-authority-preview-v1",change:c,expectedSelectionJson:s.selectionJson,expectedMutationToken:s.mutationToken,evidenceFingerprint:offEvidence(s),nextSelectionJson:null};
 }
 const s=validateSnapshot(snapshot);checkCurrent(c,s);
 if(c.expectedPlanRevisionId!==s.planRevisionId||c.expectedPlanFingerprint!==s.planFingerprint)return refuse("stale expected plan");
 if(s.selectionJson!==null)stored(s.selectionJson,s);
 return {version:"SND01-authority-preview-v1",change:c,expectedSelectionJson:s.selectionJson,expectedMutationToken:s.mutationToken,evidenceFingerprint:evidence(s),nextSelectionJson:canonicalStringify(buildApproval(s,c.cues))};
}
/** Pure comparison before future transactional updateMany; does not perform CAS. */
export function assertStorySoundCAS(prepared:Prepared,fresh:unknown):Prepared{
 const again=prepareStorySoundChange(prepared.change,fresh);
 if(canonicalStringify(again)!==canonicalStringify(prepared))return refuse("fresh authority differs before CAS");
 return again;
}
/** Exact readback after future CAS must be checked under the same evidence
 * binding. The row mutation token itself is expected to advance; the
 * snapshot carries the actual persisted selection and refreshed authority. */
export function assertStorySoundReadback(prepared:Prepared,observed:unknown):StorySoundApproval|null{
 if(prepared.change.mode==="off"){
  const s=validateOffScope(observed);
  if(s.selectionJson!==null||prepared.nextSelectionJson!==null||offEvidence(s)!==prepared.evidenceFingerprint||prepared.expectedSelectionJson!==null&&s.mutationToken===prepared.expectedMutationToken)return refuse("Off CAS readback bytes, revision or authority mismatch");
  assertStorySoundCAS(prepared,{...s,mutationToken:prepared.expectedMutationToken,selectionJson:prepared.expectedSelectionJson});
  return null;
 }
 const s=validateSnapshot(observed);
 if(s.selectionJson!==prepared.nextSelectionJson||evidence(s)!==prepared.evidenceFingerprint||prepared.nextSelectionJson!==prepared.expectedSelectionJson&&s.mutationToken===prepared.expectedMutationToken)return refuse("CAS readback bytes, revision or authority mismatch");
 assertStorySoundCAS(prepared,{...s,mutationToken:prepared.expectedMutationToken,selectionJson:prepared.expectedSelectionJson});
 return s.selectionJson===null?null:stored(s.selectionJson,s);
}
