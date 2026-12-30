// Pure offline fictional Ed25519 keys and review shape only. Never a real
// account or provider key, never a dispatched or genuine billing operation.
import assert from "node:assert/strict";
import {generateKeyPairSync,verify} from "node:crypto";
import {mkdtemp,writeFile,readFile,lstat,rm} from "node:fs/promises";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {canonicalStringify,sha256Hex} from "../src/lib/ibismuh/canonical";
import {GROQ_OFFLINE_POLICY as p} from "../src/lib/ibismuh/authored-slide-groq-offline";
const run=promisify(execFile),dir=await mkdtemp("/tmp/sl02j6-sign-fictional-"),{privateKey,publicKey}=generateKeyPairSync("ed25519"),key=dir+"/fictional.pem",input=dir+"/review.json",out=dir+"/signed.json",now=Date.now(),version="sl02j3-one-free-operation-v1";
const h=(label:string)=>sha256Hex("fictional:"+label),body={policy:version,accountRef:h("account"),projectRef:h("project"),actorRef:h("actor"),tenantRef:h("tenant"),credentialRevisionRef:h("revision"),historyDigest:h("history"),fixtureDigest:p.fixtureSha256,wireDigest:p.canonicalSha256,model:p.model,endpoint:"https://api.groq.com/openai/v1/chat/completions",plan:"free",billingEnabled:false,paymentMethodPresent:false,overageEnabled:false,modelEnabled:true,providerQuota:"UNKNOWN_PROVIDER_ENFORCED",reviewReceiptDigest:h("review"),consoleEvidenceDigest:h("console"),promptBoundEvidenceDigest:h("bound"),promptTokenCeiling:4096,reviewedAtMs:now,expiresAtMs:now+180000};
const invoke=(mode:string,output:string,confirm="I_INDEPENDENTLY_REVIEWED_THE_EXACT_EVIDENCE")=>run(process.execPath,["--import","tsx","scripts/groq-one-operation-sign-reviewed.mts",mode,input,key,output,confirm],{timeout:20000});
try{
 await writeFile(key,privateKey.export({format:"pem",type:"pkcs8"}),{mode:0o600});await writeFile(input,JSON.stringify(body),{mode:0o600});
 await assert.rejects(invoke("review",out,"wrong"));await invoke("review",out);
 const signed=JSON.parse(await readFile(out,"utf8"));assert.deepEqual(signed.body,body);assert.equal((await lstat(out)).mode&0o777,0o600);assert.ok(verify(null,Buffer.from(canonicalStringify([version,"operator-console-review",body])),publicKey,Buffer.from(signed.signature,"hex")));
 await assert.rejects(invoke("review",out));
 for(const [i,bad] of [{...body,plan:"paid"},{...body,expiresAtMs:now-1},{...body,endpoint:"https://example.invalid"},{...body,unknown:"secret"}].entries()){await writeFile(input,JSON.stringify(bad),{mode:0o600});await assert.rejects(invoke("review",dir+"/refused-"+i));}
 const bill={operationId:"prov02b:"+h("operation"),grantDigest:h("grant"),accountRef:body.accountRef,projectRef:body.projectRef,receiptDigest:h("fictional bill"),verifiedAtMs:now,actualRequests:1,actualMicroUsd:0};await writeFile(input,JSON.stringify(bill),{mode:0o600});
 const billOut=dir+"/signed-bill.json";await invoke("billing",billOut);const signedBill=JSON.parse(await readFile(billOut,"utf8"));assert.ok(verify(null,Buffer.from(canonicalStringify([version,"independent-billing-review",bill])),publicKey,Buffer.from(signedBill.signature,"hex")));
 console.log("J6 offline operator signer fictional contract PASS; review and billing domain separated, wrong/expired/extra/existing-output refused, no network or real keys.");
}finally{await rm(dir,{recursive:true,force:true});}
