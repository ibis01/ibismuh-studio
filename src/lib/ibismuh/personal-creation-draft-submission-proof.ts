// Optional creation binding for new autosaved callers; never authentication.
export const DRAFT_SCOPE_HEADER="x-ibismuh-draft-scope";
export const DRAFT_REVISION_HEADER="x-ibismuh-draft-revision";
export type DraftSubmissionProof={scopeToken:string;revision:string};
export function draftSubmissionHeaders(proof?:DraftSubmissionProof|null):Record<string,string>{
 return proof?{[DRAFT_SCOPE_HEADER]:proof.scopeToken,[DRAFT_REVISION_HEADER]:proof.revision}:{};
}
export function parseDraftSubmissionHeaders(headers:Pick<Headers,"get">):DraftSubmissionProof|null{
 const scopeToken=headers.get(DRAFT_SCOPE_HEADER),revision=headers.get(DRAFT_REVISION_HEADER);
 if(scopeToken===null&&revision===null)return null;
 if(!scopeToken||!/^[a-f0-9]{64}$/.test(scopeToken)||!revision||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(revision))throw Error("Invalid draft binding");
 return{scopeToken,revision};
}
