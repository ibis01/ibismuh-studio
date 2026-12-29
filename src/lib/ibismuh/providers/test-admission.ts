// Settings tests are deliberately narrower than ordinary adapter capabilities.
// A configure/health response is not a quality benchmark or a free quota.
import { providerMeta, type CapabilityId } from "./registry";
import { assertSelectionLifecycle,type ProviderSelection } from "./lifecycle";
import { allowPrivateProviderHosts,privateProviderAllowlist } from "./http";
import { matchesPrivateDestination,parsePrivateDestinations } from "../net-guard";

export function isExplicitLocalTest(cap:CapabilityId,selection:ProviderSelection):boolean{
  const local=cap==="chat"?["ollama","lmstudio"]:cap==="tts"?["selfhost","kokoro","piper","voicestudio"]:[];
  if(!local.includes(selection.provider)||!allowPrivateProviderHosts())return false;
  try{
    const target=new URL(selection.baseUrl?.trim()||providerMeta(cap,selection.provider)?.defaultBaseUrl||"");
    if(!["localhost","127.0.0.1","[::1]"].includes(target.hostname)||target.username||target.password||!["http:","https:"].includes(target.protocol))return false;
    const ips=target.hostname==="localhost"?["127.0.0.1","::1"]:[target.hostname.replace(/^\[|\]$/g,"")];
    return matchesPrivateDestination(parsePrivateDestinations(privateProviderAllowlist()),target.hostname,ips);
  }catch{return false;}
}
export function assertProviderSettingsTest(task:CapabilityId|"vision"|"imageEdit",selection:ProviderSelection,health:boolean):void{
  const cap=task==="vision"?"chat":task==="imageEdit"?"image":task;
  assertSelectionLifecycle(task==="vision"?"vision":cap,selection);
  if(cap==="asr"||cap==="tts"&&selection.provider==="selfhost"&&health||cap==="video"&&["nvidia","magichour"].includes(selection.provider))return;
  if(isExplicitLocalTest(cap,selection))return;
  throw new Error("External generation connection tests are paused until provider/account pricing and budget admission are verified. Confirmation alone does not establish cost.");
}
