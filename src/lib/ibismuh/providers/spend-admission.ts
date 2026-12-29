// PROV02: no provider name, credential, Settings confirmation, or legacy
// pricing override establishes a paid/free production account grant.
// There are deliberately NO external grants in this release. A verified
// quote/account/operation/credential binding and a durable reservation must
// be integrated before opening any external generation route.
import {matchesPrivateDestination,parsePrivateDestinations} from "../net-guard";

export class ProviderSpendAdmissionError extends Error {
  constructor() {
    super("External provider dispatch paused: explicit verified account pricing, quota and durable budget admission are required. Select a configured local engine or use approved stored assets.");
    this.name="ProviderSpendAdmissionError";
  }
}

export function isOperatorLocalTarget(raw:string):boolean{
  if(process.env.IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS!=="1")return false;
  try{
    // WHATWG URL normalizes octal, hex and shortened IPv4. Require the
    // literal operator-visible authority before parsing/normalization.
    if(!/^https?:\/\/(127\.0\.0\.1|\[::1\])(?::[1-9][0-9]{0,4})?(?:\/|$)/.test(raw))return false;
    const url=new URL(raw);
    // Literal loopback only, not arbitrary private IP, alias or DNS lookup.
    if(!["127.0.0.1","[::1]"].includes(url.hostname)||!["http:","https:"].includes(url.protocol)||url.username||url.password||url.hash)return false;
    const ip=url.hostname.replace(/^\[|\]$/g,"");
    const rawList=process.env.IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST??"";
    return matchesPrivateDestination(parsePrivateDestinations(rawList.split(",").map(v=>v.trim()).filter(Boolean)),url.hostname,[ip]);
  }catch{return false;}
}
export function assertOperatorLocalTarget(raw:string):void{
  if(!isOperatorLocalTarget(raw))throw new ProviderSpendAdmissionError();
}
export function assertExternalProviderPaused():never{throw new ProviderSpendAdmissionError();}
