// A standalone historical deck lazily becomes revision 1 when first revised.
import type { Video } from "@prisma/client";
import type { AuthoredSlideLineage } from "./authored-slides-contract";
import { refuse } from "./authored-slides-source";
export type AuthoredSlideLineageRow=Pick<Video,"id"|"authoredSlideRootId"|"authoredSlideParentId"|"authoredSlideRevision"|"authoredSlideCurrentRootId">;
const validId=(v:unknown):v is string=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
export const AUTHORED_MAX_REVISIONS=50;
export function authoredSlideLineage(row:AuthoredSlideLineageRow):AuthoredSlideLineage{
 const root=row.authoredSlideRootId,parent=row.authoredSlideParentId,revision=row.authoredSlideRevision,currentRoot=row.authoredSlideCurrentRootId;
 if(root===null&&parent===null&&revision===null&&currentRoot===null)return {rootId:row.id,parentId:null,revision:1,current:true};
 if(!validId(root)||typeof revision!=="number"||!Number.isSafeInteger(revision)||revision<1||revision>AUTHORED_MAX_REVISIONS||
    (revision===1?(root!==row.id||parent!==null):(root===row.id||!validId(parent)||parent===row.id))||
    (currentRoot!==null&&currentRoot!==root))return refuse("Authored deck revision lineage is corrupt",409);
 return {rootId:root,parentId:parent,revision,current:currentRoot===root};
}
export function requireCurrentAuthoredSlide(row:AuthoredSlideLineageRow):AuthoredSlideLineage{
 const info=authoredSlideLineage(row);
 if(!info.current)return refuse("This is a historical authored version; open the current version to revise or render",409);
 return info;
}
export function hasAuthoredRevisionLineage(row:AuthoredSlideLineageRow):boolean{
 return row.authoredSlideRootId!==null||row.authoredSlideParentId!==null||row.authoredSlideRevision!==null||row.authoredSlideCurrentRootId!==null;
}
