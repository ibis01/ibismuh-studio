import assert from "node:assert/strict";
import {decideDirectionTreatment,directionMetadataTerms,VisualTreatmentRefused,type VisualMetadataEvidence,type VisualTreatmentInput} from "./lib/sl02e-visual-treatment";
let checks=0;
const check=(name:string,fn:()=>void)=>{fn();checks++;console.log("✓ "+name);};
const row=(patch:Partial<VisualTreatmentInput>={}):VisualTreatmentInput=>({scope:"fixture-tenant",sourceIndex:2,totalRows:8,sceneRef:"s3",
 narration:"A copper conductor connects the battery circuit.",policy:"standard",variant:0,actualLayout:"statement",explicitSteps:undefined,actualSteps:undefined,candidateIds:["asset-a"],...patch});
const candidate=(metadata:string,patch:Partial<VisualMetadataEvidence>={}):VisualMetadataEvidence=>({scope:"fixture-tenant",assetId:"asset-a",kind:"image",sourceKind:"stock",
 rightsStatus:"approved",verificationStatus:"pass",faceStatus:"none",safetyFlags:[],terms:directionMetadataTerms(metadata),...patch});
const decide=(r=row(),e=[candidate("Copper conductor")])=>decideDirectionTreatment(r,e);
const rejects=(r:VisualTreatmentInput,e:readonly VisualMetadataEvidence[],code:string)=>assert.throws(()=>decideDirectionTreatment(r,e),err=>err instanceof VisualTreatmentRefused&&err.code===code);
check("two exact meaningful terms in one admitted candidate request optional photo review",()=>{
 const r=Object.freeze(row({candidateIds:Object.freeze(["asset-a"])})),e=Object.freeze([Object.freeze(candidate("Copper conductor"))]);
 const before=JSON.stringify([r,e]);assert.deepEqual(decideDirectionTreatment(r,e),{recommendation:"review-photo",reason:"two-or-more-meaningful-terms",maxDistinctMeaningfulOverlap:2});
 assert.equal(JSON.stringify([r,e]),before);assert.equal(r.actualLayout,"statement");
 assert.deepEqual(Object.keys(decideDirectionTreatment(r,e)).sort(),["maxDistinctMeaningfulOverlap","reason","recommendation"]);
});
check("one term or repeated same token is weak; no fabricated variety",()=>{
 assert.equal(decide(row(),[candidate("Copper")]).reason,"weak-overlap");
 assert.equal(decide(row(),[candidate("Copper",{terms:["copper","copper"]})]).maxDistinctMeaningfulOverlap,1);
 assert.equal(decide(row({narration:"Copper source shows the design."}),[candidate("Copper source design shows")]).reason,"weak-overlap");
});
check("distinct terms cannot be combined across different images",()=>{
 const r=row({candidateIds:["asset-a","asset-b"]});
 assert.equal(decide(r,[candidate("copper"),candidate("conductor",{assetId:"asset-b"})]).reason,"weak-overlap");
});
check("exact token boundary, not substring or plural invented matching",()=>{
 rejects(row(),[candidate("copperhead conductivity")],"candidate-unmatched");
 rejects(row(),[candidate("conductors")],"candidate-unmatched");
 assert.equal(decide(row(),[candidate("COPPER conductor")]).recommendation,"review-photo");
});
check("conservative lexical negation blocks a photo despite two matches",()=>{
 for(const n of ["No copper conductor is shown.","A copper conductor is not shown.","Never show the copper conductor.","Without a copper conductor.","Neither copper conductor is shown.","A copper conductor nor battery.","Don't show the copper conductor."]){
   assert.equal(decide(row({narration:n}),[candidate("Copper conductor")]).reason,"lexical-negation");
 }
 assert.equal(decide(row({narration:"Normal copper conductor connects a circuit."}),[candidate("Copper conductor")]).recommendation,"review-photo");
});
check("no-candidate and sensitive policies retain text",()=>{
 assert.equal(decide(row({candidateIds:[]}),[]).reason,"no-candidate");
 assert.equal(decide(row({policy:"sensitive",candidateIds:[]}),[]).reason,"sensitive-text");
 rejects(row({policy:"sensitive"}),[candidate("Copper conductor")],"sensitive-candidate");
});
const literal=["First connect copper","then check conductor"];
const step=row({narration:literal.join("; "),actualLayout:"steps",actualSteps:literal,explicitSteps:literal});
check("existing literal ordered steps win over photo and negation",()=>{
 assert.equal(decide(step).recommendation,"ordered-steps");
 const neg=["First do not connect copper","then check conductor"];
 assert.equal(decide(row({narration:neg.join("; "),actualLayout:"steps",actualSteps:neg,explicitSteps:neg})).recommendation,"ordered-steps");
 assert.equal(decide({...step,policy:"sensitive",candidateIds:[]},[]).recommendation,"ordered-steps");
});
check("no first-slide or alternate-variant steps, no invented markers or mismatched fragments",()=>{
 rejects({...step,sourceIndex:0,sceneRef:"s1"},[candidate("Copper conductor")],"step-source");
 rejects({...step,variant:1},[candidate("Copper conductor")],"step-source");
 rejects({...step,actualSteps:["First fake","then fake"]},[candidate("Copper conductor")],"step-source");
 rejects({...step,explicitSteps:undefined},[candidate("Copper conductor")],"step-source");
 const invented=["Copper is bright","conductor is long"];
 rejects({...step,narration:invented.join("; "),explicitSteps:invented,actualSteps:invented},[candidate("Copper conductor")],"step-source");
 const bad=["First connect copper","step 4 check conductor"];
 rejects({...step,narration:bad.join("; "),explicitSteps:bad,actualSteps:bad},[candidate("Copper conductor")],"step-source");
 assert.equal(decide(row({sourceIndex:0,sceneRef:"s1",narration:literal.join("; "),explicitSteps:literal})).recommendation,"review-photo");
 assert.equal(decide(row({variant:1,narration:literal.join("; "),explicitSteps:literal})).recommendation,"review-photo");
});
check("unknown, duplicate, missing, foreign and more-than-three candidate identities refused",()=>{
 rejects(row(),[candidate("Copper conductor",{assetId:"other"})],"candidate-identity");
 rejects(row({candidateIds:["asset-a","asset-a"]}),[candidate("Copper conductor"),candidate("Copper conductor")],"candidate-identity");
 rejects(row(),[],"candidate-identity");
 rejects(row(),[candidate("Copper conductor",{scope:"other-tenant"})],"candidate-identity");
 rejects(row({candidateIds:["a","b","c","d"]}),[],"candidate-identity");
 rejects(row({candidateIds:["asset-a","asset-b"]}),[candidate("Copper conductor"),candidate("Copper conductor")],"candidate-identity");
});
check("unapproved rights, wrong source kind, unverified data and restricted/unknown face never qualify",()=>{
 for(const invalid of [{rightsStatus:"pending"},{rightsStatus:"revoked"},{verificationStatus:"fail"},{faceStatus:"unknown"},{faceStatus:"present"},
 {kind:"video"},{sourceKind:"generated"},{safetyFlags:["religious-prominent"]},{safetyFlags:["NSFW"]}]){
   rejects(row(),[candidate("Copper conductor",invalid as Partial<VisualMetadataEvidence>)],"candidate-admission");
 }
});
check("malformed metadata token or fabricated text is refused",()=>{
 rejects(row(),[candidate("Copper conductor",{terms:[]})],"candidate-terms");
 rejects(row(),[candidate("Copper conductor",{terms:["copper conductor"]})],"candidate-terms");
 rejects(row(),[candidate("Copper conductor",{terms:["COPPER"]})],"candidate-terms");
});
check("malformed source identity, unsupported actual bars or policy, invalid bounds are refused",()=>{
 for(const invalid of [{sourceIndex:10},{sceneRef:"s4"},{totalRows:7},{variant:2},{actualLayout:"bars"},{policy:"unknown"},{narration:""},{narration:"a".repeat(251)}]){
  rejects(row(invalid as Partial<VisualTreatmentInput>),[candidate("Copper conductor")],"source-shape");
 }
});
console.log(`PASS SL02E advisor: ${checks} focused batteries, no layout mutation, no asset assignment, no provider or model calls.`);
