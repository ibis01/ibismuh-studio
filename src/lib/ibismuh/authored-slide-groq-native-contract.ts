// Separate fixed synthetic native qualification contract. Not a normal
// creator model draft, local/compact profile, or permission bearer.
import {canonicalStringify,sha256Hex} from "./canonical";
import {GROQ_OFFLINE_POLICY} from "./authored-slide-groq-offline";
import type {AuthoredSlideDirectionDraft} from "./authored-slide-direction-contract";
import type {ModelPlanningRequest,ModelDirectionRow} from "./authored-slide-model-contract";
export const GROQ_NATIVE_JOB_POLICY="sl02j5-groq-native-qualification-v1" as const;
export const GROQ_NATIVE_PROFILE="groq-native-sdk-qualification-v1" as const;
export const GROQ_NATIVE_LIVE_PROFILE="groq-native-live-qualification-v1" as const;
export const nativeGroqJobId=(id:string,grantDigest:string)=>"asd-groq-native-"+sha256Hex(canonicalStringify([GROQ_NATIVE_JOB_POLICY,id,grantDigest]));
export const nativeGroqPayloadDigest=(payload:string)=>sha256Hex(payload);
export interface NativeGroqBinding {
 version:1|2;policy:typeof GROQ_NATIVE_JOB_POLICY;jobId:string;grantId:string;grantDigest:string;credentialRevisionRef:string;organizationId:string;userId:string;expiresAt:number;promptTokenCeiling:number;
 liveAuthorizationDigest?:string; base:AuthoredSlideDirectionDraft;request:ModelPlanningRequest;revision:null|{videoId:string;expectedFingerprint:string};wireDigest:string;
}
const hash=/^[a-f0-9]{64}$/;
const keys=["version","policy","jobId","grantId","grantDigest","credentialRevisionRef","organizationId","userId","expiresAt","promptTokenCeiling","base","request","revision","wireDigest"].sort().join(",");
export function parseNativeGroqBinding(raw:string):NativeGroqBinding {
 if(Buffer.byteLength(raw)>192*1024)throw Error("Native Groq payload bounds");
 const b=JSON.parse(raw) as NativeGroqBinding;
 if(!b||Object.keys(b).sort().join(",")!==(b.version===2?[...keys.split(","),"liveAuthorizationDigest"].sort().join(","):keys)||!(b.version===1||b.version===2)||b.version===2&&!hash.test(b.liveAuthorizationDigest??"")||b.policy!==GROQ_NATIVE_JOB_POLICY||typeof b.grantId!=="string"||!b.grantId.startsWith("prov02b:")||!hash.test(b.grantDigest)||!hash.test(b.credentialRevisionRef)||b.jobId!==nativeGroqJobId(b.grantId,b.grantDigest)||typeof b.organizationId!=="string"||typeof b.userId!=="string"||!Number.isSafeInteger(b.expiresAt)||!Number.isSafeInteger(b.promptTokenCeiling)||b.promptTokenCeiling<1||b.promptTokenCeiling>6144||b.wireDigest!==GROQ_OFFLINE_POLICY.canonicalSha256||!b.base||!b.request||b.request.scope!=="full"||b.revision!==null&&(!b.revision||Object.keys(b.revision).sort().join(",")!=="expectedFingerprint,videoId"||typeof b.revision.videoId!=="string"||!hash.test(b.revision.expectedFingerprint))||canonicalStringify(b)!==raw)throw Error("Native Groq payload mismatch");
 return b;
}
export type NativeGroqEditorialRow=Omit<ModelDirectionRow,"provenance">;
export type NativeGroqResultIdentity={execution:"configured-external-sdk";actualDispatch:true;charge:"uncertain";modelWeightsDigest:null}|{execution:"official-sdk-hermetic-transport";actualDispatch:false;charge:"not-dispatched";modelWeightsDigest:null};
export interface NativeGroqValidatedResult {
 version:1;identity:NativeGroqResultIdentity;provider:"groq";model:"openai/gpt-oss-120b";sdkVersion:"1.6.0";wireDigest:string;
 usage:{promptTokens:number;completionTokens:number;totalTokens:number};resultFingerprint:string;rows:NativeGroqEditorialRow[];reviewStatus:"unreviewed";
}
