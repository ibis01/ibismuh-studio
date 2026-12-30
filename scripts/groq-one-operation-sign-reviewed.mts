// Offline operator tool. Does not inspect console/credentials, issue a grant,
// send a request, create keys or assert that supplied evidence is true.
// A separately trusted reviewer must already have independently checked it.
import assert from "node:assert/strict";
import {createPrivateKey,sign} from "node:crypto";
import {lstat,readFile,writeFile} from "node:fs/promises";
import {canonicalStringify} from "../src/lib/ibismuh/canonical";
import {GROQ_OFFLINE_POLICY as p} from "../src/lib/ibismuh/authored-slide-groq-offline";
const [mode,input,keyPath,output,confirmation]=process.argv.slice(2);
assert.ok((mode==="review"||mode==="billing")&&input&&keyPath&&output&&confirmation==="I_INDEPENDENTLY_REVIEWED_THE_EXACT_EVIDENCE","Usage: node --import tsx scripts/groq-one-operation-sign-reviewed.mts review|billing REVIEW_JSON OPERATOR_PRIVATE_PEM SIGNED_OUTPUT I_INDEPENDENTLY_REVIEWED_THE_EXACT_EVIDENCE");
const keyStat=await lstat(keyPath);assert.ok(keyStat.isFile()&&!keyStat.isSymbolicLink()&&(keyStat.mode&0o077)===0&&keyStat.size<=8192,"Private reviewer key must be a mode-0600 regular file");
const bodyStat=await lstat(input);assert.ok(bodyStat.isFile()&&!bodyStat.isSymbolicLink()&&bodyStat.size>0&&bodyStat.size<=16384);
const body=JSON.parse(await readFile(input,"utf8")),hash=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v),now=Date.now();
assert.ok(body&&typeof body==="object"&&!Array.isArray(body));
const version="sl02j3-one-free-operation-v1";
if(mode==="review"){
 const fields=["policy","accountRef","projectRef","actorRef","tenantRef","credentialRevisionRef","historyDigest","fixtureDigest","wireDigest","model","endpoint","plan","billingEnabled","paymentMethodPresent","overageEnabled","modelEnabled","providerQuota","reviewReceiptDigest","consoleEvidenceDigest","promptBoundEvidenceDigest","promptTokenCeiling","reviewedAtMs","expiresAtMs"];
 assert.deepEqual(Object.keys(body).sort(),fields.sort());assert.ok(body.policy===version&&body.model===p.model&&body.endpoint==="https://api.groq.com/openai/v1/chat/completions"&&body.fixtureDigest===p.fixtureSha256&&body.wireDigest===p.canonicalSha256);
 assert.ok(body.plan==="free"&&body.billingEnabled===false&&body.paymentMethodPresent===false&&body.overageEnabled===false&&body.modelEnabled===true&&body.providerQuota==="UNKNOWN_PROVIDER_ENFORCED");
 assert.ok([body.accountRef,body.projectRef,body.actorRef,body.tenantRef,body.credentialRevisionRef,body.historyDigest,body.reviewReceiptDigest,body.consoleEvidenceDigest,body.promptBoundEvidenceDigest].every(hash));
 assert.ok(Number.isSafeInteger(body.promptTokenCeiling)&&body.promptTokenCeiling>=1&&body.promptTokenCeiling<=6144&&Number.isSafeInteger(body.reviewedAtMs)&&Number.isSafeInteger(body.expiresAtMs)&&body.reviewedAtMs<=now&&body.expiresAtMs>now&&body.expiresAtMs-body.reviewedAtMs<=300000);
}else{
 assert.deepEqual(Object.keys(body).sort(),["operationId","grantDigest","accountRef","projectRef","receiptDigest","verifiedAtMs","actualRequests","actualMicroUsd"].sort());
 assert.ok(typeof body.operationId==="string"&&/^prov02b:[a-f0-9]{64}$/.test(body.operationId)&&[body.grantDigest,body.accountRef,body.projectRef,body.receiptDigest].every(hash)&&body.actualRequests===1&&Number.isSafeInteger(body.actualMicroUsd)&&body.actualMicroUsd>=0&&body.actualMicroUsd<=1_000_000_000&&Number.isSafeInteger(body.verifiedAtMs)&&body.verifiedAtMs<=now);
}
const key=createPrivateKey(await readFile(keyPath));assert.equal(key.asymmetricKeyType,"ed25519");
const signature=sign(null,Buffer.from(canonicalStringify([version,mode==="review"?"operator-console-review":"independent-billing-review",body])),key).toString("hex");
await writeFile(output,JSON.stringify({body,signature})+"\n",{flag:"wx",mode:0o600});console.log("Private signed review saved; no grant issued, no provider request, no billing claim verified by this tool.");
