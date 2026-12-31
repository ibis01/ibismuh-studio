// Authenticated tenant binding regression in the already isolated LNT-A migration harness.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {NextRequest} from "next/server";
const dir=process.env.LNT_A_FIXTURE_DIR??"",url=process.env.DATABASE_URL??"";
assert.match(dir,/^\/tmp\/lnt-a-[A-Za-z0-9]+$/);
assert.ok(process.env.NODE_ENV!=="production"&&!process.env.VERCEL&&!process.env.FLY_MACHINE_ID&&!process.env.FLY_ALLOC_ID);
if(url.startsWith("postgres://")){
 const u=new URL(url);assert.equal(u.hostname,"127.0.0.1");assert.ok(Number(u.port)>=1024);assert.equal(u.username,"lnt_fixture");assert.match(u.password,/^[a-f0-9]{32}$/);assert.match(u.pathname,/^\/lnt_fixture_[a-f0-9]{12}$/);
 assert.equal((await readFile(join(dir,"fixture-db"),"utf8")).trim(),u.pathname.slice(1));assert.equal(u.search,"");assert.equal(u.hash,"");
}else assert.equal(url,"file:"+join(dir,"fixture.sqlite"));
const secret=randomBytes(32).toString("hex");process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),raw=createPrisma();
const {db}=await import("../src/lib/ibismuh/tenant-db");
const {createSessionRecord,createSessionToken,requireUser,requireRole,withCtx,resolveRequestUser,createApiToken}=await import("../src/lib/ibismuh/tenant");
const {signToken,SESSION_COOKIE,verifyToken}=await import("../src/lib/ibismuh/auth-token");
const {GET:status}=await import("../src/app/api/auth/status/route");
const {GET:list,POST:mint,DELETE:revoke}=await import("../src/app/api/auth/token/route");
const before=Date.now(),past=new Date(before-100000),later=new Date(before-50000),expiresAt=new Date(before+3600000);
let attempts=0;const priorFetch=globalThis.fetch;globalThis.fetch=async()=>{attempts++;throw Error("No provider/network in auth fixture");};
const synthetic="auth-binding-"+randomBytes(5).toString("hex");
function req(token:string,api=false,method="GET",body?:unknown,path="/api/auth/status"){
 return new NextRequest("http://localhost"+path,{method,headers:{...(api?{authorization:"Bearer "+token}:{cookie:SESSION_COOKIE+"="+token}),...(body===undefined?{}:{"content-type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
async function assertIdentity(token:string,api:boolean,userId:string,organizationId:string,role:string){
 const r=req(token,api),d=await(await status(r)).json();
 assert.equal(d.authenticated,true);assert.equal(d.user.id,userId);assert.equal(d.organization.id,organizationId);assert.equal(d.organization.role,role);
 const auth=await requireUser(r);assert.ok(auth.ok);assert.deepEqual(auth.ctx,{userId,organizationId,role});
}
async function assertDenied(token:string,api:boolean){
 const r=req(token,api),d=await(await status(r)).json();assert.equal(d.authenticated,false);assert.equal(d.user,null);assert.equal(d.organization,null);
 const auth=await requireUser(r);assert.ok(!auth.ok);assert.equal(auth.status,401);
}
async function issueSession(userId:string,organizationId:string){
 const s=await createSessionRecord({userId,organizationId}),t=await createSessionToken(userId,s.id);assert.ok(t);return {s,t};
}
async function issueApi(session:string,name:string,organizationId:string){
 const res=await mint(req(session,false,"POST",{name,organizationId:"forged-other-org"},"/api/auth/token"));assert.equal(res.status,201);
 const d=await res.json();assert.equal(d.scope.organizationId,organizationId);assert.equal(typeof d.token,"string");const payload=await verifyToken(d.token,secret);assert.ok(payload);
 const row=await raw.apiToken.findUniqueOrThrow({where:{jti:payload.jti}});assert.equal(row.organizationId,organizationId);return {row,t:d.token as string};
}
async function signedApi(userId:string,jti:string){const t=await signToken({s:"api",uid:userId,jti,exp:Math.floor(Date.now()/1000)+3600},secret);assert.ok(t);return t;}
try{
 const A=await raw.organization.create({data:{name:synthetic+"A",slug:synthetic+"a"}}),B=await raw.organization.create({data:{name:synthetic+"B",slug:synthetic+"b"}}),C=await raw.organization.create({data:{name:synthetic+"C",slug:synthetic+"c"}});
 const user=await raw.user.create({data:{email:synthetic+"@fixture.test",passwordHash:"fictional"}}),other=await raw.user.create({data:{email:synthetic+"other@fixture.test",passwordHash:"fictional"}});
 const a=await raw.membership.create({data:{userId:user.id,organizationId:A.id,role:"owner",createdAt:past}}),b=await raw.membership.create({data:{userId:user.id,organizationId:B.id,role:"viewer",createdAt:later}});
 await raw.membership.create({data:{userId:other.id,organizationId:C.id,role:"owner",createdAt:past}});
 const sa=await issueSession(user.id,A.id),sb=await issueSession(user.id,B.id);
 assert.equal((await raw.session.findUniqueOrThrow({where:{id:sb.s.id}})).membershipId,b.id);
 await assertIdentity(sa.t,false,user.id,A.id,"owner");await assertIdentity(sb.t,false,user.id,B.id,"viewer");
 const blocked=await requireRole(req(sb.t),"editor");assert.ok(!blocked.ok);assert.equal(blocked.status,403);
 assert.ok((await requireRole(req(sa.t),"owner")).ok);
 await assert.rejects(createSessionRecord({userId:user.id,organizationId:C.id}),/No active membership/);
 assert.equal(await createApiToken(user.id,C.id,"forbidden"),null);
 const foreignSid=await raw.session.create({data:{userId:user.id,organizationId:C.id,expiresAt}}),ft=await createSessionToken(user.id,foreignSid.id);assert.ok(ft);await assertDenied(ft,false);
 const mismatch=await createSessionToken(other.id,sb.s.id);assert.ok(mismatch);await assertDenied(mismatch,false);
 const missingUid=await signToken({s:"session",jti:sb.s.id,exp:Math.floor(Date.now()/1000)+3600},secret);assert.ok(missingUid);await assertDenied(missingUid,false);
 const ta=await issueApi(sa.t,"A key",A.id),tb=await issueApi(sb.t,"B key",B.id);
 await assertIdentity(ta.t,true,user.id,A.id,"owner");await assertIdentity(tb.t,true,user.id,B.id,"viewer");
 const deniedApi=await requireRole(req(tb.t,true),"editor");assert.ok(!deniedApi.ok);assert.equal(deniedApi.status,403);
 assert.equal((await list(req(tb.t,true,"GET",undefined,"/api/auth/token"))).status,403);
 assert.equal((await mint(req(tb.t,true,"POST",{name:"no"},"/api/auth/token"))).status,403);
 assert.equal((await revoke(req(tb.t,true,"DELETE",{id:ta.row.id},"/api/auth/token"))).status,403);
 const legacy=await raw.apiToken.create({data:{userId:user.id,jti:synthetic+"legacy",name:"old",expiresAt}}),legacySingle=await raw.apiToken.create({data:{userId:other.id,jti:synthetic+"single",expiresAt}});
 await assertDenied(await signedApi(user.id,legacy.jti),true);await assertDenied(await signedApi(other.id,legacySingle.jti),true);
 assert.equal((await raw.apiToken.findUniqueOrThrow({where:{id:legacy.id}})).lastUsedAt,null);
 const listed=await (await list(req(sb.t,false,"GET",undefined,"/api/auth/token"))).json();
 assert.deepEqual(new Set(listed.tokens.map((x:{id:string})=>x.id)),new Set([tb.row.id,legacy.id]));
 assert.ok(listed.tokens.every((x:Record<string,unknown>)=>!("jti" in x)&&!("token" in x)));
 assert.equal(listed.tokens.find((x:{id:string})=>x.id===legacy.id).organizationId,null);
 assert.equal((await revoke(req(sb.t,false,"DELETE",{id:ta.row.id},"/api/auth/token"))).status,404);
 await assertIdentity(ta.t,true,user.id,A.id,"owner");
 // Explicit scope is independent of first membership ordering.
 await raw.membership.update({where:{id:a.id},data:{createdAt:new Date(before-1000),role:"editor"}});
 await assertIdentity(ta.t,true,user.id,A.id,"editor");
 const downgraded=await requireRole(req(sa.t),"owner");assert.ok(!downgraded.ok);assert.equal(downgraded.status,403);
 await assertIdentity(tb.t,true,user.id,B.id,"viewer");
 // A legacy pre-binding session with known issuance time still uses its stored org.
 const legacySession=await raw.session.create({data:{userId:user.id,organizationId:B.id,createdAt:new Date(before-1000),expiresAt}});
 const legacyCookie=await createSessionToken(user.id,legacySession.id);assert.ok(legacyCookie);await assertIdentity(legacyCookie,false,user.id,B.id,"viewer");
 await assert.rejects(raw.apiToken.create({data:{userId:user.id,organizationId:C.id,jti:synthetic+"bad",expiresAt}}));
 for(const read of [()=>db.apiToken.findMany(),()=>db.user.findUnique({where:{id:user.id},include:{apiTokens:true}}),()=>db.membership.findUnique({where:{id:b.id},include:{_count:true}})])
  await assert.rejects(withCtx({userId:user.id,organizationId:A.id,role:"owner"},async()=>{await read();}),/auth-bootstrap only/);
 await raw.membership.delete({where:{id:b.id}});
 await assertDenied(sb.t,false);await assertDenied(legacyCookie,false);await assertDenied(tb.t,true);
 assert.equal(await raw.apiToken.findUnique({where:{id:tb.row.id}}),null);assert.ok(await raw.apiToken.findUnique({where:{id:legacy.id}}));
 // A replacement membership cannot resurrect existing new sessions or bearer keys.
 const rejoined=await raw.membership.create({data:{userId:user.id,organizationId:B.id,role:"editor",createdAt:b.createdAt}});
 assert.notEqual(rejoined.id,b.id);await assertDenied(sb.t,false);await assertDenied(tb.t,true);
 // Historical NULL identity can only prove membership was not created after issuance.
 await raw.membership.update({where:{id:rejoined.id},data:{createdAt:new Date(before+2000)}});
 await assertDenied(legacyCookie,false);
 await assertIdentity(ta.t,true,user.id,A.id,"editor");
 // Revoked and expired rows deny independently of correct org and member.
 await raw.session.update({where:{id:sa.s.id},data:{revokedAt:new Date()}});
 await assertDenied(sa.t,false);
 const sa2=await issueSession(user.id,A.id);
 const t2=await issueApi(sa2.t,"replacement",A.id);
 assert.equal((await revoke(req(sa2.t,false,"DELETE",{id:t2.row.id},"/api/auth/token"))).status,200);await assertDenied(t2.t,true);
 await raw.apiToken.update({where:{id:ta.row.id},data:{expiresAt:past}});await assertDenied(ta.t,true);
 await raw.session.update({where:{id:sa2.s.id},data:{expiresAt:past}});await assertDenied(sa2.t,false);
 await assertIdentity((await issueSession(other.id,C.id)).t,false,other.id,C.id,"owner");
 assert.equal(await resolveRequestUser(req(await signedApi(other.id,legacy.jti),true)),null);
 assert.equal(attempts,0);
 console.log(JSON.stringify({ok:true,kind:"auth-membership-binding",dialect:url.startsWith("postgres:")?"pg":"sqlite",networkAttempts:attempts}));
}finally{globalThis.fetch=priorFetch;await raw.$disconnect();}
