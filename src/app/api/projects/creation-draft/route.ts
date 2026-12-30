import {personalDraftHandlers} from "@/lib/ibismuh/personal-creation-draft-http";
import {STUDIO_BRIEF_KIND} from "@/lib/ibismuh/personal-creation-draft-kinds";
import {studioBrief} from "@/lib/ibismuh/common-creation-draft";
export const dynamic="force-dynamic";
export const {GET,PUT}=personalDraftHandlers(STUDIO_BRIEF_KIND,studioBrief.read,studioBrief.save);
