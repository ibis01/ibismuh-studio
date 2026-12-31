// Display-only sequence context for the existing fresh authenticated visual
// adviser. No new advice authority, layout mutation, asset choice or rendering.
// The caller owns the signed draft, expiry, and current catalog validity.
type Row={sceneRef:string;layout:"statement"|"steps";candidates:readonly {asset:{assetId:string}}[]};
type Draft={draftFingerprint:string;contentPolicy:"standard"|"sensitive";rows:readonly Row[]};
type Advice={version:1;method:"metadata-only";draftFingerprint:string;validForMs:60000;rows:readonly {sceneRef:string;recommendation:"statement"|"ordered-steps"|"review-photo"}[]};
export function adjacentSolePhotoReviewHints(draft:Draft|null,advice:Advice|null,locked:readonly string[],chosen:readonly string[]):ReadonlySet<string>{
  const hints=new Set<string>();
  if(!draft||!advice||draft.contentPolicy!=="standard"||advice.version!==1||advice.method!=="metadata-only"||
    advice.validForMs!==60000||!draft.draftFingerprint||draft.draftFingerprint!==advice.draftFingerprint||
    draft.rows.length<8||draft.rows.length>10||advice.rows.length!==draft.rows.length)return hints;
  if(draft.rows.some((r,i)=>r.sceneRef!=="s"+(i+1)||advice.rows[i].sceneRef!==r.sceneRef))return hints;
  for(let i=1;i<draft.rows.length;i++){
    const before=draft.rows[i-1],row=draft.rows[i];
    if(locked.includes(row.sceneRef)||chosen.includes(row.sceneRef)||before.layout!=="statement"||row.layout!=="statement"||
      advice.rows[i-1].recommendation!=="review-photo"||advice.rows[i].recommendation!=="review-photo"||
      before.candidates.length!==1||row.candidates.length!==1)continue;
    const a=before.candidates[0]?.asset.assetId,b=row.candidates[0]?.asset.assetId;
    if(typeof a==="string"&&a.length>0&&a===b)hints.add(row.sceneRef);
  }
  return hints;
}
