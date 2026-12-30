// Server-private, fail-closed configuration for exactly one reviewed synthetic
// operation. Configuring trust keys does not issue a grant or dispatch.
import {createPrivateKey,createPublicKey} from "node:crypto";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {createGroqDirectorOperatorAuthority} from "./groq-director-operator-authority";
import {nativeGroqFixtureDatasourceAllowed} from "../authored-slide-groq-native-fixture";
import {isHermeticNetGuardTransport} from "../net-guard";
import {GROQ_OFFLINE_POLICY} from "../authored-slide-groq-offline";
import {sha256Hex} from "../canonical";
type Authority=ReturnType<typeof createGroqDirectorOperatorAuthority>;
export type LiveGroqRuntime={mode:"live"|"live-fixture";authority:Authority;fixtureText:string};
let runtime:LiveGroqRuntime|null|undefined;
const local=globalThis as typeof globalThis&{__ibismuhGroqLiveContractFixture?:LiveGroqRuntime|null};
export function __installGroqLiveContractFixture(next:LiveGroqRuntime|null){
 if(next&&(next.mode!=="live-fixture"||!nativeGroqFixtureDatasourceAllowed()||!isHermeticNetGuardTransport()||sha256Hex(next.fixtureText)!==GROQ_OFFLINE_POLICY.fixtureSha256))throw Error("Isolated live-contract fixture required");
 local.__ibismuhGroqLiveContractFixture=next;
}
export function configuredGroqLiveRuntime():LiveGroqRuntime|null{
 if(process.env.NODE_ENV==="test")return nativeGroqFixtureDatasourceAllowed()&&isHermeticNetGuardTransport()?local.__ibismuhGroqLiveContractFixture??null:null;
 if(isHermeticNetGuardTransport())return null;
 if(runtime!==undefined)return runtime;
 runtime=null;
 // Require distinct server/reviewer trust keys and a deployment-specific
 // identity secret. No implicit provider key or spend configuration.
 const reviewer=process.env.IBISMUH_STUDIO_GROQ_REVIEW_PUBLIC_KEY_B64,server=process.env.IBISMUH_STUDIO_GROQ_SERVER_SIGNING_KEY_B64,identity=process.env.IBISMUH_STUDIO_GROQ_IDENTITY_KEY_HEX;
 if(!reviewer||!server||!identity||reviewer.length>4096||server.length>4096||!/^[a-f0-9]{64}$/.test(identity))return null;
 try{
  const fixtureText=readFileSync(join(process.cwd(),"validation/sl02c/edu-03-fixture.json"),"utf8");
  if(sha256Hex(fixtureText)!==GROQ_OFFLINE_POLICY.fixtureSha256)return null;
  const authority=createGroqDirectorOperatorAuthority({reviewPublicKey:createPublicKey({key:Buffer.from(reviewer,"base64"),type:"spki",format:"der"}),serverSigningKey:createPrivateKey({key:Buffer.from(server,"base64"),type:"pkcs8",format:"der"}),identityKey:Buffer.from(identity,"hex")},fixtureText,"live");
  runtime=Object.freeze({mode:"live",authority,fixtureText});return runtime;
 }catch{return null;}
}
