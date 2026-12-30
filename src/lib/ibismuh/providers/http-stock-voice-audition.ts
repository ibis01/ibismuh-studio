// Shared server-only application entry for upper/lower HTTP preview. The
// caller must already be authenticated and rate-limited. No production use.
import {getUserSettings} from "../settings";
import {aiCall} from "../budget";
import {allowPrivateProviderHosts,privateProviderAllowlist} from "./http";
import {getCapability,type CapabilityConfig} from "./settings";
import {auditionRecheckedHttpStockPreview,bindHttpStockPreview,captureHttpPreviewAuthority} from "./http-stock-voice-preview";

export async function auditionConfiguredHttpStockVoice(config:CapabilityConfig,input:{provider:string;voiceId:string;text:string;speed:number},signal?:AbortSignal){
  // Resolve the active config once in the route and independently insist on
  // its exact persisted non-secret selection. No provider/model defaults.
  const raw=(await getUserSettings(["ai.tts"])).get("ai.tts")??null;let saved:unknown=null;
  try{saved=raw?JSON.parse(raw):null;}catch{/* refusal below */}
  const policy=()=>({enabled:allowPrivateProviderHosts(),destinations:privateProviderAllowlist()});
  const initialPolicy=policy(),expected=captureHttpPreviewAuthority(config,raw,initialPolicy);
  const bound=bindHttpStockPreview(config,saved,input,initialPolicy);
  return aiCall("tts","exact-local-http-stock-audition",()=>auditionRecheckedHttpStockPreview(bound,expected,async()=>{
    const current=await getCapability("tts");
    const currentRaw=(await getUserSettings(["ai.tts"])).get("ai.tts")??null;
    return captureHttpPreviewAuthority(current,currentRaw,policy());
  },signal),{attempts:1});
}
