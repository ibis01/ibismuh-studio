// Provider/model lifecycle is independent from configured credentials, quality
// and billing. This pure policy preserves historical ids; new dispatch must
// satisfy the actual adapter route. No automatic replacement is authorized.
import type { CapabilityId } from "./registry";
import { isCommercialSafe,licenseGateRefusal } from "./model-license-policy";
export type ProviderTask=CapabilityId|"vision";
export interface ProviderSelection {provider:string;model:string;visionModel?:string;baseUrl?:string}
export interface ProviderLifecycle {state:"wired-unverified"|"retiring"|"unavailable";reason:string;evidence?:string;}
const groqRetired=new Set(["deepseek-r1-distill-llama-70b","meta-llama/llama-4-maverick-17b-128e-instruct","qwen/qwen3-32b","meta-llama/llama-4-scout-17b-16e-instruct"]);
const speechRetired=new Set(["tts-1","tts-1-hd","gpt-4o-mini-tts"]);
const visionRoutes=new Set(["openai","anthropic","gemini","nvidia","zai"]);
const OPENAI_DEPRECATIONS="https://developers.openai.com/api/docs/deprecations";
const TTS_SHUTDOWN=Date.UTC(2027,0,6);
const blocked=(reason:string,evidence?:string):ProviderLifecycle=>({state:"unavailable",reason,...(evidence?{evidence}:{})});
export function selectionLifecycle(task:ProviderTask,selection:ProviderSelection,now=Date.now()):ProviderLifecycle{
 const p=selection.provider,m=(task==="vision"?(selection.visionModel?.trim()||selection.model):selection.model).trim().toLowerCase();
 if(!p)return blocked("Choose a provider explicitly.");
 if(task==="vision"&&!visionRoutes.has(p))return blocked("This provider has no Studio vision adapter. Select a compatible vision provider explicitly; no Z.ai fallback.");
 if((task==="chat"||task==="vision")&&p==="groq"&&groqRetired.has(m))return blocked("This Groq model was retired for ordinary API use. Verified committed-spend enterprise exceptions are not supported by Studio; choose an available model explicitly.","https://console.groq.com/docs/deprecations");
 if(task==="image"){
   if(p==="openai"&&(!m||m==="dall-e-3"||m==="dall-e-2"))return blocked("DALL-E was removed on May 12, 2026. A blank model would resolve to a retired model; select a supported image model explicitly.",OPENAI_DEPRECATIONS);
   if(p==="together"&&(!m||m==="black-forest-labs/flux.1-schnell-free"))return blocked("The Together FLUX free model was retired. Choose an available model explicitly; no automatic paid replacement.","https://docs.together.ai/docs/deprecations");
   if(p==="pollinations")return blocked("Studio’s old anonymous Pollinations image endpoint is retired. The authenticated replacement requires a separately verified integration.","https://github.com/pollinations/pollinations/blob/main/gen.pollinations.ai/src/docs/image-generation.md");
 }
 if(task==="tts"){
   if(p==="openai"){
     if(!m)return blocked("Choose an explicit OpenAI speech model; the old default is retiring.",OPENAI_DEPRECATIONS);
     if(speechRetired.has(m)||m.startsWith("gpt-4o-mini-tts-")){
       if(now>=TTS_SHUTDOWN)return blocked("OpenAI speech model retired January 6, 2027. Studio has no Realtime speech adapter; choose another voice provider explicitly.",OPENAI_DEPRECATIONS);
       return {state:"retiring",reason:"OpenAI speech model retires January 6, 2027; no automatic Realtime migration.",evidence:OPENAI_DEPRECATIONS};
     }
     // Realtime uses a different protocol. Do not route arbitrary model ids
     // over /audio/speech as if they were compatible.
     return blocked("No verified OpenAI /audio/speech adapter for this model; Realtime is not implemented.");
   }
   if(p==="voicestudio"&&!isCommercialSafe(m||"voxcpm2"))return blocked(licenseGateRefusal(m||"voxcpm2"),"https://huggingface.co/k2-fsa/OmniVoice");
   if(p==="edge")return {state:"wired-unverified",reason:"Unofficial Read-Aloud endpoint; account terms, availability and commercial use not verified."};
 }
 if(task==="asr"&&p==="voicestudio"&&!isCommercialSafe(m||"whisperx"))return blocked(licenseGateRefusal(m||"whisperx"));
 if(task==="video"&&p==="nvidia"){
   if(m!=="stabilityai/stable-video-diffusion")return blocked("Choose the explicit supported self-hosted SVD image-to-video model. Wan Animate needs a driving video, which Studio does not send.","https://build.nvidia.com/wan-ai/wan2.2-animate-2-14b");
   if(selection.baseUrl){
     try{const u=new URL(selection.baseUrl);if(/(^|\.)nvidia\.com$/i.test(u.hostname))return blocked("NVIDIA hosted catalog has no supported Studio image-to-video route; configure an operator-approved self-hosted container.");}
     catch{return blocked("Invalid NVIDIA container URL.");}
   }
 }
 return {state:"wired-unverified",reason:"Adapter is wired; account availability, output quality and current cost are not established by saved credentials."};
}
export function assertSelectionLifecycle(task:ProviderTask,selection:ProviderSelection,now=Date.now()):void{
 const verdict=selectionLifecycle(task,selection,now);
 if(verdict.state==="unavailable")throw new Error(verdict.reason);
}
export function providerRouteAvailable(task:ProviderTask,provider:string):boolean{
 // Model-specific availability is handled above; the old Pollinations/Edge
 // integration is wholly blocked until a reviewed endpoint/rights migration.
 if(task==="vision")return visionRoutes.has(provider);
 return !(task==="image"&&provider==="pollinations");
}
