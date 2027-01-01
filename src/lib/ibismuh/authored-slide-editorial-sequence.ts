import {CINEMATIC_CAPTION_APPEARANCE,photoEditorialEligible,isAuthoredPhotoEditorialRole,isPhotoFeatureRole,type AuthoredPhotoEditorialRole} from "./authored-slides-contract";
import type {BookendContext,BookendRow} from "./authored-slide-bookends";

/** Apply the approved reference's visual rhythm to already-reviewed photos.
 * This is a composition proposal, not image selection or rendering authority.
 * Existing layouts, image choices, narration, clock and reviewed cues remain
 * intact. The normal authenticated authoring route still binds every asset. */
const features=["portrait-feature-v2","landscape-feature-v2"] as const;
const details=["portrait-detail-v1","landscape-detail-v1"] as const;
export function composeReviewedPhotoSequence<T extends BookendRow>(rows:readonly T[],context:BookendContext):{rows:T[];changed:number;captionAppearance:typeof CINEMATIC_CAPTION_APPEARANCE}|null {
 if(context.aspect!=="16:9"||!context.narrated||!context.captions||context.music||rows.length<8||rows.length>10||
    rows.some(r=>r.imageBusy||r.pendingImage||r.presentation==="diagram-focus-v1")||new Set(rows.map(r=>r.key)).size!==rows.length)return null;
 let previous:AuthoredPhotoEditorialRole|undefined,changed=0;
 const next=rows.map((row,index)=>{
   if(row.presentation||row.photoSignal){previous=isAuthoredPhotoEditorialRole(row.presentation)?row.presentation:undefined;return row;}
   if(row.layout!=="photo"||!row.image){previous=undefined;return row;}
   const image=row.image;
   if(!/^[a-f0-9]{64}$/.test(image.contentHash)||!image.assetId||image.previewUrl!==`/api/media-assets/${encodeURIComponent(image.assetId)}?authored=1`||
      !Number.isSafeInteger(image.width)||!Number.isSafeInteger(image.height)||image.width<=0||image.height<=0){previous=undefined;return row;}
   // Strong feature for the opening, closing and after a non-photo scene.
   // For consecutive photos, contrast a feature with the detail composition
   // when eligible, without cropping or forcing an incompatible headline.
   const featureFirst=index===0||index===rows.length-1||!previous||!isPhotoFeatureRole(previous);
   const ordered=featureFirst?[...features,...details]:[...details,...features];
   const role=ordered.find(candidate=>photoEditorialEligible(candidate,{...context,layout:row.layout,headline:row.headline,fit:row.fit,image}));
   previous=role;
   if(!role)return row;
   changed++;return {...row,presentation:role};
 });
 if(!changed)return null;
 return {rows:next,changed,captionAppearance:CINEMATIC_CAPTION_APPEARANCE};
}
