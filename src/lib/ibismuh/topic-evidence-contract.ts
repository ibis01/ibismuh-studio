// Shared pre-render evidence review contract. A signed review attests who
// reviewed what, not truth/semantic entailment or an export citation.
export interface TopicEvidenceSource {
 id:string; pageId:number; revisionId:number; observedRevisionAt:string; title:string;
 permalink:string; licenseUrl:string; excerpt:string; excerptSha256:string;
}
export interface TopicEvidenceSnapshot {
 version:1; kind:"retrieved-encyclopedia-excerpt"; topic:string; retrievedAt:string;
 sources:TopicEvidenceSource[]; responseSha256:string; signature:string;
}
export interface TopicEvidenceClaimInput {sourceId:string;start:number;end:number;text:string;}
export interface TopicEvidenceClaim extends TopicEvidenceClaimInput {id:string;wordStart:number;wordEnd:number;}
export interface ReviewedTopicEvidence {
 version:1; kind:"creator-reviewed-claims-not-fact-verified";
 snapshot:TopicEvidenceSnapshot; claims:TopicEvidenceClaim[]; script:string; signature:string;
}
export const normalizeEvidenceText=(s:string)=>s.trim().replace(/\s+/gu," ");
export const EVIDENCE_WORDS_MIN=80,EVIDENCE_WORDS_MAX=220;
export const evidenceWords=(s:string)=>normalizeEvidenceText(s).split(" ").filter(Boolean);
/** Conservative client-side shape/cap. Server signature is authoritative. */
export function parseReviewedEvidenceShape(raw:unknown):ReviewedTopicEvidence{
 const r=raw as ReviewedTopicEvidence;
 if(!r||typeof r!=="object"||Array.isArray(r)||r.version!==1||r.kind!=="creator-reviewed-claims-not-fact-verified"||typeof r.signature!=="string"||!/^[a-f0-9]{64}$/.test(r.signature)||typeof r.script!=="string"||r.script.length>3000||!r.snapshot||typeof r.snapshot.topic!=="string"||!Array.isArray(r.snapshot.sources)||r.snapshot.sources.length<1||r.snapshot.sources.length>2||!Array.isArray(r.claims)||r.claims.length<3||r.claims.length>16||JSON.stringify(raw).length>18_000)throw Error("Invalid reviewed evidence receipt");
 return r;
}
export function claimSceneMap(review:ReviewedTopicEvidence,rows:readonly {sceneRef:string;narration:string}[]){
 if(normalizeEvidenceText(rows.map(r=>r.narration).join(" "))!==review.script)throw Error("Storyboard narration differs from reviewed evidence");
 let start=0;
 return rows.map(row=>{const end=start+evidenceWords(row.narration).length;const claimIds=review.claims.filter(c=>c.wordStart<end&&c.wordEnd>start).map(c=>c.id);start=end;return {sceneRef:row.sceneRef,claimIds};});
}
/** Conservative completed excerpts, never trailing truncated source text. */
export function completedEvidenceSpans(excerpt:string){
 return [...excerpt.matchAll(/[^.!?\n]+[.!?](?=\s|$)/gu)].flatMap(m=>{const start=m.index,end=start+m[0].length;return m[0].trim().length>=24?[{start,end,text:m[0].trim()}]:[];});
}
