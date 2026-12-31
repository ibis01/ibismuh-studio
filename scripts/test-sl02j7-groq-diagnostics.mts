// Real authenticated route, signed explicit live-contract consent, durable
// worker and official SDK intercepted with fictional transport ONLY.
import assert from "node:assert/strict";
import {generateKeyPairSync,randomBytes,sign} from "node:crypto";
import {readFile} from "node:fs/promises";
import {NextRequest} from "next/server";
import {canonicalStringify,sha256Hex} from "../src/lib/ibismuh/canonical";
import type {GroqOperatorReview} from "../src/lib/ibismuh/providers/groq-director-operator-authority";

Object.assign(process.env,{NODE_ENV:"test",IBISMUH_STUDIO_AUTH_SECRET:randomBytes(32).toString("hex"),IBISMUH_STUDIO_ENCRYPTION_KEY:randomBytes(32).toString("hex"),IBISMUH_STUDIO_ENQUEUE_ONLY:"1",IBISMUH_STUDIO_LEASE_TTL_MS:"15000"});
const {nativeGroqFixtureDatasourceAllowed}=await import("../src/lib/ibismuh/authored-slide-groq-native-fixture");assert.ok(nativeGroqFixtureDatasourceAllowed());
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma(),{withCtx}=await import("../src/lib/ibismuh/tenant"),{upsertProviderCredential}=await import("../src/lib/ibismuh/settings");
const {createGroqDirectorOperatorAuthority}=await import("../src/lib/ibismuh/providers/groq-director-operator-authority");
const {configuredGroqLiveRuntime,__installGroqLiveContractFixture}=await import("../src/lib/ibismuh/providers/groq-director-live-runtime");
const {buildGroqOfflineFixture}=await import("../src/lib/ibismuh/authored-slide-groq-offline"),{__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const {signToken}=await import("../src/lib/ibismuh/auth-token"),{POST:direct}=await import("../src/app/api/videos/authored-slides/direction/route"),{GET:reviewGet,POST:reviewPost}=await import("../src/app/api/videos/authored-slides/direction/groq-qualification/route");
assert.equal(await db.user.count(),0);assert.equal(await db.providerSpendRetention.count(),0);assert.equal(await db.groqDirectorGrant.count(),0);assert.equal(await db.job.count(),0);
const fixture=await readFile("validation/sl02c/edu-03-fixture.json","utf8"),wire=buildGroqOfflineFixture(fixture),hash=(x:unknown)=>sha256Hex(canonicalStringify(x)),operator=generateKeyPairSync("ed25519"),server=generateKeyPairSync("ed25519"),version="sl02j3-one-free-operation-v1",keys={reviewPublicKey:operator.publicKey,serverSigningKey:server.privateKey,identityKey:randomBytes(32)};
const service=createGroqDirectorOperatorAuthority(keys,fixture,"live-fixture");
assert.equal(configuredGroqLiveRuntime(),null);assert.throws(()=>createGroqDirectorOperatorAuthority(keys,fixture,"live"),/cannot use a test transport/);
// Explicitly model a production process without trust config. Never read
// deployment values or any real credential. Environment is this test only.
delete process.env.IBISMUH_STUDIO_GROQ_REVIEW_PUBLIC_KEY_B64;delete process.env.IBISMUH_STUDIO_GROQ_SERVER_SIGNING_KEY_B64;delete process.env.IBISMUH_STUDIO_GROQ_IDENTITY_KEY_HEX;
process.env.NODE_ENV="production";try{assert.equal(configuredGroqLiveRuntime(),null);assert.throws(()=>__installGroqLiveContractFixture({mode:"live-fixture",authority:service,fixtureText:fixture}),/Isolated/);}finally{process.env.NODE_ENV="test";}
const org=await db.organization.create({data:{name:"Fictional",slug:"sl02j7-diagnostics"}});
async function actor(name:string,organizationId:string,role:string){
 const user=await db.user.create({data:{name:"Fictional",email:name+"@sl02j5.fixture.test",passwordHash:"fixture"}});await db.membership.create({data:{organizationId,userId:user.id,role}});
 const row=await db.apiToken.create({data:{userId:user.id,organizationId,jti:"fixture-"+name,name:"Fixture only",expiresAt:new Date(Date.now()+3600000)}}),secret=process.env.IBISMUH_STUDIO_AUTH_SECRET;assert.ok(secret);const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:row.jti,uid:user.id},secret);
 return {user,token,req:(url:string,body?:unknown)=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})})};
}
const owner=await actor("owner",org.id,"owner"),editor=await actor("editor",org.id,"editor"),foreignOrg=await db.organization.create({data:{name:"Fictional other",slug:"sl02j7-other"}}),foreign=await actor("foreign",foreignOrg.id,"owner");
const scope=<T,>(f:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:owner.user.id,role:"owner"},f);
await upsertProviderCredential(owner.user.id,"chat","groq",{apiKey:"fictional-groq-sdk-fixture",baseUrl:"https://api.groq.com/openai/v1"});
const reviewPath="/api/videos/authored-slides/direction/groq-qualification";
const {diagnoseGroqFixtureFields,checkGroqFixtureWithDiagnostics,GroqPublicFixtureMismatch}=await import("../src/lib/ibismuh/groq-qualification-diagnostics"),{buildModelPlanningRequest}=await import("../src/lib/ibismuh/authored-slide-model-planning");
const saved=globalThis.fetch;let external=0,mockCalls=0;globalThis.fetch=async()=>{external++;throw Error("Forbidden real fetch");};__installTestTransport(async()=>{mockCalls++;throw Error("Diagnostic must never invoke transport");});
try{
 __installGroqLiveContractFixture({mode:"live-fixture",authority:service,fixtureText:fixture});
 const {rows,...source}=wire.request.input,brief={action:"direct",...source,script:rows.map(r=>r.narration).join(" ")};
 const actual=await direct(owner.req("/api/videos/authored-slides/direction",brief));assert.equal(actual.status,200,await actual.clone().text());const {draft}=await actual.json();
 const {draft:wrong}=await(await direct(owner.req("/api/videos/authored-slides/direction",{...brief,topic:"Unrelated fictional title"}))).json();
 const pure=(mutate:(d:typeof draft)=>void,code:string,expected:RegExp|typeof GroqPublicFixtureMismatch=GroqPublicFixtureMismatch)=>{const d=structuredClone(draft);mutate(d);assert.ok(diagnoseGroqFixtureFields(fixture,d).includes(code as never),code);assert.throws(()=>checkGroqFixtureWithDiagnostics(fixture,d,buildModelPlanningRequest(draft)),expected);};
 assert.deepEqual(diagnoseGroqFixtureFields(fixture,draft),[]);checkGroqFixtureWithDiagnostics(fixture,draft,buildModelPlanningRequest(draft));
 pure(d=>d.topic="wrong","title");pure(d=>d.aspect="16:9","aspect");pure(d=>d.audience="wrong","audience");pure(d=>d.purpose="wrong","purpose");pure(d=>d.contentPolicy="sensitive","content-policy");pure(d=>d.script+=" wrong","script",/Model direction refused: base source coverage changed/);pure(d=>d.rows.pop(),"row-count");pure(d=>d.rows[0].durationMs=9000,"clock");pure(d=>d.rows[0].estimatedSpeechMs+=1,"clock");pure(d=>d.rows[0].candidates=[{asset:{assetId:"fictional-only"},matchReason:"fixture"}],"candidates");pure(d=>d.rows[0].variant=1,"variant");pure(d=>d.rows[0].role="closing","scene-role",/Model direction refused: base scene identity changed/);pure(d=>d.rows[0].headline="wrong","headline");pure(d=>d.rows[0].steps=["wrong"],"steps");
 const preflight=(d:typeof draft)=>({action:"preflight",baseDraft:d,expectedFingerprint:d.draftFingerprint});
 assert.equal((await reviewPost(editor.req(reviewPath,preflight(draft)))).status,403);
 assert.equal((await reviewPost(foreign.req(reviewPath,preflight(draft)))).status,409);
 const wrongResponse=await reviewPost(owner.req(reviewPath,preflight(wrong)));assert.equal(wrongResponse.status,409);const mismatch=await wrongResponse.json();assert.equal(mismatch.code,"fixture-mismatch");assert.ok(mismatch.fields.includes("title"));assert.ok(!JSON.stringify(mismatch).includes("Unrelated fictional title"));
 const purposeDraft=await direct(owner.req("/api/videos/authored-slides/direction",{...brief,purpose:"Unrelated fictional purpose"}));assert.equal(purposeDraft.status,200);const purposeResponse=await reviewPost(owner.req(reviewPath,preflight((await purposeDraft.json()).draft)));assert.equal(purposeResponse.status,409);const purposeMismatch=await purposeResponse.json();assert.equal(purposeMismatch.code,"fixture-mismatch");assert.ok(purposeMismatch.fields.includes("purpose"));assert.ok(!JSON.stringify(purposeMismatch).includes("Unrelated fictional purpose"));
 const valid=await reviewPost(owner.req(reviewPath,preflight(draft)));assert.equal(valid.status,200);assert.deepEqual(await valid.json(),{ok:true,code:"preflight-ready",actualDispatch:false,grantIssued:false});
 const ctx=await scope(()=>service.reviewContext()),now=Date.now(),body:GroqOperatorReview={policy:version,accountRef:hash("fictional account"),projectRef:hash("fictional project"),actorRef:ctx.actorRef,tenantRef:ctx.tenantRef,credentialRevisionRef:ctx.credentialRevisionRef,historyDigest:ctx.historyDigest,fixtureDigest:ctx.fixtureDigest,wireDigest:ctx.wireDigest,model:ctx.model,endpoint:ctx.endpoint,plan:"free",billingEnabled:false,paymentMethodPresent:false,overageEnabled:false,modelEnabled:true,providerQuota:"UNKNOWN_PROVIDER_ENFORCED",reviewReceiptDigest:hash("fixture review"),consoleEvidenceDigest:hash("fixture console"),promptBoundEvidenceDigest:hash("fixture bound"),promptTokenCeiling:4096,reviewedAtMs:now,expiresAtMs:now+240000};
 const signed=(b:unknown)=>({body:b,signature:sign(null,Buffer.from(canonicalStringify([version,"operator-console-review",b])),operator.privateKey).toString("hex")});
 const inspect=(review:unknown)=>reviewPost(owner.req(reviewPath,{action:"inspect",review,baseDraft:draft,expectedFingerprint:draft.draftFingerprint}));
 for(const [review,code] of [[signed({...body,plan:"paid"}),"review-claims"],[{...signed(body),signature:"0".repeat(128)},"review-signature"],[signed({...body,expiresAtMs:now-1}),"review-time"],[signed({...body,credentialRevisionRef:"0".repeat(64)}),"credential-binding"],[signed({...body,historyDigest:"0".repeat(64)}),"history-binding"]] as const){
   const r=await inspect(review);assert.equal(r.status,409);const out=await r.json();assert.equal(out.code,code);assert.deepEqual(Object.keys(out).sort(),["code","error"]);assert.ok(!JSON.stringify(out).includes(ctx.credentialRevisionRef));
 }
 assert.equal((await inspect(signed(body))).status,200);
 assert.equal(await db.groqDirectorGrant.count(),0);assert.equal(await db.job.count(),0);assert.equal(await db.providerSpendRetention.count(),0);assert.equal(await db.spendReservation.count(),0);assert.equal(await db.usageRecord.count(),0);assert.equal(mockCalls,0);assert.equal(external,0);assert.equal((await reviewGet(owner.req(reviewPath))).status,200);
 console.log("SL02J7 authenticated owner preflight and value-free diagnostics PASS; exact fixture, 14 mismatch fields, signed categories, no grant/job/spend/transport");
}finally{__installGroqLiveContractFixture(null);__installTestTransport(null);globalThis.fetch=saved;await db.$disconnect();}
