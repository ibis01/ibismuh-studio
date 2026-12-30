import {personalDraftHandlers} from "@/lib/ibismuh/personal-creation-draft-http";
import {readPersonalCreation,savePersonalCreation} from "@/lib/ibismuh/personal-creation-draft";
import {PERSONAL_CREATION_KIND} from "@/lib/ibismuh/personal-creation-draft-kinds";
export const dynamic="force-dynamic";
export const {GET,PUT}=personalDraftHandlers(PERSONAL_CREATION_KIND,readPersonalCreation,savePersonalCreation);
