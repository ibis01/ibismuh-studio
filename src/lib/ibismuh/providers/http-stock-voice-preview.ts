// Preview-only HTTP contract. Does not select a production narrator, prove
// installed weights, infer a mounted Piper voice, or authorize spending.
import {matchesPrivateDestination,parsePrivateDestinations,safeFetch} from "../net-guard";

export class HttpStockPreviewError extends Error {
  constructor(message:string,readonly status:400|409|429|502){super(message);this.name="HttpStockPreviewError";}
}
type PreviewConfig={provider:string;model:string;baseUrl?:string;apiKey?:string};
type PreviewInput={provider:string;voiceId:string;text:string;speed:number};
type LocalPolicy={enabled:boolean;destinations:readonly string[]};
export type PreviewAuthority=Readonly<{provider:string;model:string;baseUrl:string|undefined;keyless:boolean;savedRaw:string|null;policyEnabled:boolean;destinations:readonly string[]}>;
export function captureHttpPreviewAuthority(config:PreviewConfig,savedRaw:string|null,policy:LocalPolicy):PreviewAuthority{
  return Object.freeze({provider:config.provider,model:config.model,baseUrl:config.baseUrl,keyless:!config.apiKey?.trim(),savedRaw,policyEnabled:policy.enabled,destinations:Object.freeze([...policy.destinations])});
}
type BoundPreview=Readonly<{url:string;body:string;destinations:readonly string[]}>;
const boundOnce=new WeakSet<BoundPreview>();
export const KOKORO_HTTP_STOCK_IDS=Object.freeze(["af_heart","af_bella","af_nicole","af_sky","af_sarah","am_adam","am_michael","am_echo","am_eric","bf_emma","bf_isabella","bm_george","bm_lewis"]);

export function isHttpStockPreviewProvider(provider:string){return provider==="kokoro"||provider==="piper";}
function refuse(message:string,status:400|409|429|502=400):never{throw new HttpStockPreviewError(message,status);}

/** Exact, explicit current selection only. No fallback to registry defaults,
 * legacy settings or credential-only model. Active provider match is necessary
 * for the existing aiCall meter; this is not independent billing evidence. */
export function bindHttpStockPreview(config:PreviewConfig,saved:unknown,input:PreviewInput,policy:LocalPolicy):BoundPreview{
  if(!saved||typeof saved!=="object"||Array.isArray(saved))return refuse("Save an explicit active HTTP voice provider, model and loopback URL first",409);
  const selection=saved as Record<string,unknown>;
  if(config.provider!==input.provider||selection.provider!==config.provider||
     selection.model!==config.model||selection.baseUrl!==config.baseUrl)
    return refuse("Select and save this exact voiceover provider, model and URL before auditioning",409);
  if(input.provider==="piper")return refuse("Piper HTTP has no verified mounted voice catalog. Choose an installed direct voice or qualify your server catalog first",409);
  if(input.provider!=="kokoro"||config.model!=="kokoro"||typeof config.baseUrl!=="string"||!config.baseUrl||config.apiKey?.trim())
    return refuse("This preview supports only the explicitly saved keyless local Kokoro model",409);
  if(!KOKORO_HTTP_STOCK_IDS.includes(input.voiceId))return refuse("Choose an exact supported Kokoro stock voice ID");
  if(typeof input.text!=="string"||!input.text.trim()||input.text.length>300||!Number.isFinite(input.speed)||input.speed<.5||input.speed>2)
    return refuse("Choose preview text and pace within the supported bounds");
  let url:URL;
  try{url=new URL(config.baseUrl);}catch{return refuse("Configure the exact literal loopback Kokoro URL, for example http://127.0.0.1:8880/v1 if installed there",409);}
  if(!["http:","https:"].includes(url.protocol)||!["127.0.0.1","[::1]"].includes(url.hostname)||
     !url.port||url.username||url.password||url.search||url.hash||!["/v1","/v1/"].includes(url.pathname)||
     config.baseUrl!==url.origin+url.pathname)
    return refuse("Configure the exact literal loopback Kokoro URL (for example http://127.0.0.1:8880/v1 if your server is installed there), with explicit port and no credentials",409);
  const ips=[url.hostname.replace(/^\[|\]$/g,"")];
  const destinations=[...policy.destinations];
  if(!policy.enabled||!matchesPrivateDestination(parsePrivateDestinations(destinations),url.hostname,ips))
    return refuse("This local voice endpoint is not on the operator's private-provider allowlist",409);
  const bound=Object.freeze({url:url.origin+"/v1/audio/speech",destinations:Object.freeze(ips),body:JSON.stringify({model:"kokoro",voice:input.voiceId,input:input.text,speed:input.speed,response_format:"wav"})});
  boundOnce.add(bound);return bound;
}

/** Validate complete little-endian RIFF PCM-16, not merely a 44-byte header. */
export function requirePreviewPcmWav(buffer:Buffer):Buffer{
  const bad=()=>refuse("Local voice returned invalid or empty PCM WAV",502);
  if(buffer.length<46||buffer.toString("ascii",0,4)!=="RIFF"||buffer.toString("ascii",8,12)!=="WAVE"||buffer.readUInt32LE(4)!==buffer.length-8)return bad();
  let alignment=0,data=0,offset=12;
  for(;offset+8<=buffer.length;){
    const id=buffer.toString("ascii",offset,offset+4),size=buffer.readUInt32LE(offset+4),start=offset+8,end=start+size;
    if(end+(size%2)>buffer.length)return bad();
    if(id==="fmt "){
      if(alignment||size<16)return bad();
      const format=buffer.readUInt16LE(start),channels=buffer.readUInt16LE(start+2),rate=buffer.readUInt32LE(start+4),byteRate=buffer.readUInt32LE(start+8),align=buffer.readUInt16LE(start+12),bits=buffer.readUInt16LE(start+14);
      if(format!==1||![1,2].includes(channels)||rate<8000||rate>48000||bits!==16||align!==channels*2||byteRate!==rate*align)return bad();
      alignment=align;
    }else if(id==="data"){
      if(data||!alignment||size===0)return bad();data=size;
    }
    offset=end+(size%2);
  }
  if(offset!==buffer.length||!alignment||!data||data%alignment)return bad();
  return buffer;
}

/** One guarded POST, no retry, redirect, fallback, key or cache. */
export async function auditionBoundHttpStockPreview(bound:BoundPreview,signal?:AbortSignal):Promise<Buffer>{
  if(!boundOnce.delete(bound))return refuse("Preview request is not current; select and audition again",409);
  try{
    const response=await safeFetch(bound.url,{method:"POST",headers:{"Content-Type":"application/json"},body:bound.body,
      timeoutMs:60000,maxBytes:8*1024*1024,maxRedirects:0,privateDestinations:[...bound.destinations],signal});
    if(response.status!==200){void response.body?.cancel().catch(()=>{});if(response.status===429)return refuse("Local voice server returned 429; try again manually",429);return refuse("Local voice server refused this exact audition",502);}
    const type=response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if(!type||!["audio/wav","audio/x-wav","audio/wave","application/octet-stream"].includes(type)){void response.body?.cancel().catch(()=>{});return refuse("Local voice server did not return WAV audio",502);}
    return requirePreviewPcmWav(Buffer.from(await response.arrayBuffer()));
  }catch(error){if(error instanceof HttpStockPreviewError)throw error;return refuse("Local voice audition unavailable or blocked; check the explicit server configuration",502);}
}

/** Re-read authority after the existing budget/queue wait. A changed value
 * consumes the in-memory bound request without dispatch; never replaces it.
 * This is a last check, not a transactional lock on concurrent settings or
 * a guarantee about the existing meter's later provider read. */
export async function auditionRecheckedHttpStockPreview(bound:BoundPreview,expected:PreviewAuthority,readCurrent:()=>Promise<PreviewAuthority>,signal?:AbortSignal):Promise<Buffer>{
  let current:PreviewAuthority;
  try{current=await readCurrent();}catch{boundOnce.delete(bound);return refuse("Voice provider settings could not be rechecked; review and audition again",409);}
  if(!expected.keyless||!current.keyless||JSON.stringify(current)!==JSON.stringify(expected)){
    boundOnce.delete(bound);return refuse("Voice provider settings changed while the audition was waiting; review and audition again",409);
  }
  return auditionBoundHttpStockPreview(bound,signal);
}
