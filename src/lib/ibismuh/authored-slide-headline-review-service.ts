// Authenticated editorial advice only. Existing signed draft/catalog authority
// is the gate; do not persist, rewrite the draft, approve assets, call a model,
// or start a render here.
import {verifyAuthoredDirectionDraft} from "./authored-slide-direction";
import {refuse} from "./authored-slides-source";
import {HeadlineReviewRefusal,parseHeadlineReview,reviewVerifiedHeadlineDraft,type HeadlineReviewResponse} from "./authored-slide-headline-contract";
export async function reviewAuthoredHeadlines(raw:unknown):Promise<HeadlineReviewResponse>{
  try{
    const request=parseHeadlineReview(raw);
    const draft=await verifyAuthoredDirectionDraft(request.draft,request.expectedFingerprint);
    return reviewVerifiedHeadlineDraft(request,draft);
  }catch(error){
    if(error instanceof HeadlineReviewRefusal)return refuse(error.message,error.status);
    throw error;
  }
}
