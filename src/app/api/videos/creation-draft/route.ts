import {personalDraftHandlers} from "@/lib/ibismuh/personal-creation-draft-http";
import {COMMON_CREATION_KIND} from "@/lib/ibismuh/personal-creation-draft-kinds";
import {commonCreation} from "@/lib/ibismuh/common-creation-draft";
export const dynamic="force-dynamic";
export const {GET,PUT}=personalDraftHandlers(COMMON_CREATION_KIND,commonCreation.read,commonCreation.save);
