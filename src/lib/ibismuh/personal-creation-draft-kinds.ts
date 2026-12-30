// Closed server-side registry of versioned personal creation surfaces.
export const PERSONAL_CREATION_KIND="authored-slides-v1";
export const COMMON_CREATION_KIND="common-create-v1",STUDIO_BRIEF_KIND="studio-brief-v1";
export const PERSONAL_CREATION_KINDS=[PERSONAL_CREATION_KIND,COMMON_CREATION_KIND,STUDIO_BRIEF_KIND] as const;
export type PersonalCreationKind=typeof PERSONAL_CREATION_KINDS[number];
export const PERSONAL_DRAFT_MAX_BYTES=192*1024;
