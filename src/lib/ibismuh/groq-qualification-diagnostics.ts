// Diagnostic categories are closed, value-free and never carry raw provider,
// credential, review, source, HMAC, exception or database details.
import {canonicalStringify} from "./canonical";
import {buildGroqOfflineFixture} from "./authored-slide-groq-offline";
import {qualifyGroqSyntheticBase,GroqHermeticFailure} from "./authored-slide-groq-hermetic";
import type {AuthoredSlideDirectionDraft} from "./authored-slide-direction-contract";
import type {ModelPlanningRequest} from "./authored-slide-model-contract";
export type FixtureMismatchField="title"|"aspect"|"audience"|"purpose"|"content-policy"|"script"|"row-count"|"clock"|"candidates"|"variant"|"scene-role"|"headline"|"steps"|"model-request";
export class GroqPublicFixtureMismatch extends Error{
 constructor(readonly fields:readonly FixtureMismatchField[]){super("Public qualification fixture mismatch");this.name="GroqPublicFixtureMismatch";}
}
export function diagnoseGroqFixtureFields(fixtureText:string,base:AuthoredSlideDirectionDraft):FixtureMismatchField[]{
 const expected=buildGroqOfflineFixture(fixtureText).request.input,fields:FixtureMismatchField[]=[];
 if(base.topic!==expected.topic)fields.push("title");
 if(base.aspect!==expected.aspect)fields.push("aspect");
 if(base.audience!==expected.audience)fields.push("audience");
 if(base.purpose!==expected.purpose)fields.push("purpose");
 if(base.contentPolicy!==expected.contentPolicy)fields.push("content-policy");
 if(base.script!==expected.rows.map(r=>r.narration).join(" ")||base.rows.some((r,i)=>expected.rows[i]&&r.narration!==expected.rows[i].narration))fields.push("script");
 if(base.rows.length!==expected.rows.length)fields.push("row-count");
 if(base.rows.some((r,i)=>expected.rows[i]&&(r.durationMs!==expected.rows[i].durationMs||r.estimatedSpeechMs!==expected.rows[i].estimatedSpeechMs)))fields.push("clock");
 if(base.rows.some(r=>r.candidates.length!==0))fields.push("candidates");
 if(base.rows.some(r=>r.variant!==0))fields.push("variant");
 if(base.rows.some((r,i)=>expected.rows[i]&&(r.sceneRef!==expected.rows[i].sceneRef||r.role!==expected.rows[i].role)))fields.push("scene-role");
 if(base.rows.some((r,i)=>expected.rows[i]&&r.headline!==expected.rows[i].headline&&!r.headline.startsWith(expected.rows[i].headline+" ")))fields.push("headline");
 if(base.rows.some((r,i)=>expected.rows[i]&&canonicalStringify(r.steps??null)!==canonicalStringify(expected.rows[i].steps??null)))fields.push("steps");
 return fields;
}
/** Never substitutes a new fixture or modifies the authenticated base. Only
 * the original exact qualifier authorizes success; diagnostics are advisory. */
export function checkGroqFixtureWithDiagnostics(fixtureText:string,base:AuthoredSlideDirectionDraft,request:ModelPlanningRequest){
 try{return qualifyGroqSyntheticBase(fixtureText,base,request);}
 catch(e){if(!(e instanceof GroqHermeticFailure)||e.code!=="fixture-mismatch")throw e;const fields=diagnoseGroqFixtureFields(fixtureText,base);throw new GroqPublicFixtureMismatch(fields.length?fields:["model-request"]);}
}
