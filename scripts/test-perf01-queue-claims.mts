// PERF01A: real independent queue workers on a synthetic local SQLite or PG
// test database. No provider calls, renderer, production load or credentials.
import assert from "node:assert/strict";
import { fork, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolveDatabaseUrl } from "../src/lib/ibismuh/datasource-url.mjs";
const url = resolveDatabaseUrl();
const postgres = /^postgres(?:ql)?:\/\//.test(url);
if (process.env.NODE_ENV === "production" || (!url.startsWith("file:") &&
    (!postgres || !["127.0.0.1","localhost","postgres","db"].includes(new URL(url).hostname))))
  throw new Error("PERF01 queue fixture requires a local disposable database");
process.env.IBISMUH_STUDIO_MAX_RENDER_CONCURRENCY = "2";
process.env.DATABASE_URL = url;
const worker = process.argv[2] === "--claim-worker";
const queue = await import("../src/lib/ibismuh/queue");
const { db } = await import("../src/lib/db");
if (worker) {
  const jobId = process.argv[3];
  process.send?.({ ready: true });
  process.once("message", async (message) => {
    try {
      assert.equal(message, "claim");
      const claim = await queue.claimJob(jobId, `fixture-worker:${process.pid}:0`);
      process.send?.({ claim }, () => { void db.$disconnect().finally(() => process.disconnect?.()); });
    } catch (error) {
      process.send?.({ error: error instanceof Error ? `${(error as {code?:string}).code ?? "unknown"}: ${error.message}` : String(error) }, () => { void db.$disconnect().finally(() => process.disconnect?.()); });
      process.exitCode = 1;
    }
  });
} else {
  const { claimJob, reapExpiredLeases, renewLease, writeOutcomeIfLeased, reenqueueIfHandlerKind, createPendingJob } = queue;
  const run = randomUUID();
  const orgA = await db.organization.create({data:{name:"PERF01 synthetic A",slug:`perf01-a-${run}`}});
  const orgB = await db.organization.create({data:{name:"PERF01 synthetic B",slug:`perf01-b-${run}`}});
  const children: ChildProcess[] = [];
  const fixture = async (organizationId:string,kind:string,data:Record<string,unknown>={}) =>
    db.job.create({data:{organizationId,kind,entityId:`perf01-${randomUUID()}`,...data}});
  async function concurrently(ids:string[]) {
    const results: Promise<{claimed:boolean;leaseToken:number}>[] = [];
    const ready: Promise<void>[] = [];
    const group = ids.map(id => {
      const child = fork(fileURLToPath(import.meta.url),["--claim-worker",id],{execArgv:["--import","tsx"],env:{...process.env},stdio:["ignore","ignore","inherit","ipc"]});
      children.push(child);
      ready.push(new Promise((resolve,reject) => {
        child.once("error",reject);
        child.once("exit",code=>reject(Error(`worker exited before ready: ${code}`)));
        child.once("message",message=>{assert.deepEqual(message,{ready:true});resolve();});
      }));
      results.push(new Promise((resolve,reject) => {
        child.once("error",reject);
        child.once("exit",code=>reject(Error(`worker exited before outcome: ${code}`)));
        child.on("message",(message:unknown)=>{
          if (message && typeof message==="object"&&"claim" in message) resolve((message as {claim:{claimed:boolean;leaseToken:number}}).claim);
          else if (message && typeof message==="object"&&"error" in message) reject(Error(String(message.error)));
        });
      }));
      return child;
    });
    let timeout: NodeJS.Timeout|undefined;
    const limit = new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(Error("worker claim barrier timeout")),30000);});
    try {
      await Promise.race([Promise.all(ready),limit]);
      for (const child of group) child.send("claim");
      return await Promise.race([Promise.all(results),limit]);
    } finally { if(timeout)clearTimeout(timeout); }
  }
  try {
    // Four independent contenders for two slots, mixed legacy and Studio.
    const rows = await Promise.all(["render","studio-render","graphics","whiteboard"].map(kind=>fixture(orgA.id,kind)));
    const other = await fixture(orgB.id,"studio-render");
    const claims = await concurrently([...rows.map(r=>r.id),other.id]);
    let active=await db.job.findMany({where:{organizationId:orgA.id,status:"running"}});
    assert.ok(active.length<=2, `heavy cap oversubscribed: ${active.length}`);
    assert.equal(active.length,claims.slice(0,4).filter(c=>c.claimed).length,"claim replies agree with durable rows");
    // SQLite may conservatively refuse a writer conflict. Two short fresh
    // claim passes must fill slots; no process may exceed cap in either pass.
    for(let pass=0;pass<2&&active.length<2;pass++){
      for(const row of rows) await claimJob(row.id,`fixture-fill-${pass}`);
      active=await db.job.findMany({where:{organizationId:orgA.id,status:"running"}});
      assert.ok(active.length<=2);
    }
    assert.equal(active.length,2,"durable claim cap filled");
    const otherRow=await db.job.findUniqueOrThrow({where:{id:other.id}});
    if(otherRow.status!=="running") assert.equal((await claimJob(other.id,"fixture-other")).claimed,true);
    assert.equal((await db.job.findUniqueOrThrow({where:{id:other.id}})).status,"running","other tenant can claim while A is full");
    const pending=await db.job.findMany({where:{organizationId:orgA.id,status:"pending"}});
    assert.equal(pending.length,2);assert.ok(pending.every(j=>j.attempts===0));
    await Promise.all(pending.map(j=>claimJob(j.id,"fixture-over-cap")));
    assert.equal(await db.job.count({where:{organizationId:orgA.id,status:"running"}}),2);
    assert.ok(await writeOutcomeIfLeased(active[0].id,active[0].leaseToken,{status:"done",endedAt:new Date()}));
    assert.equal((await claimJob(pending[0].id,"fixture-slot-freed")).claimed,true,"freed slot admits next job");
    assert.equal(await db.job.count({where:{organizationId:orgA.id,status:"running"}}),2);
    const light = await fixture(orgA.id,"stock");
    assert.ok((await claimJob(light.id,"fixture-light")).claimed,"heavy limit does not block light jobs");
    await db.job.updateMany({where:{organizationId:{in:[orgA.id,orgB.id]},status:"running"},data:{status:"done",endedAt:new Date()}});
    const future=await fixture(orgA.id,"render",{nextRunAt:new Date(Date.now()+60000)});
    assert.equal((await claimJob(future.id,"fixture-future")).claimed,false);
    assert.equal((await db.job.findUniqueOrThrow({where:{id:future.id}})).attempts,0);
    const canceled=await fixture(orgA.id,"studio-render",{cancelRequested:true});
    assert.equal((await claimJob(canceled.id,"fixture-cancel")).claimed,false);
    assert.equal((await db.job.findUniqueOrThrow({where:{id:canceled.id}})).status,"cancelled");
    const spent=await fixture(orgA.id,"render",{attempts:2,maxAttempts:2});
    assert.equal((await claimJob(spent.id,"fixture-exhausted")).claimed,false);
    assert.equal((await db.job.findUniqueOrThrow({where:{id:spent.id}})).status,"failed");

    queue.registerJobHandler("render",async()=>{});
    queue.registerJobHandler("studio-render" as Parameters<typeof queue.registerJobHandler>[0],async()=>{});
    const crash=await fixture(orgA.id,"studio-render",{maxAttempts:2});
    const a=await claimJob(crash.id,"fixture-crash-a");assert.ok(a.claimed);
    await db.job.update({where:{id:crash.id},data:{leaseExpiresAt:new Date(Date.now()-1000)}});
    assert.equal(await renewLease(crash.id,a.leaseToken),false,"expired worker cannot resurrect its lease");
    assert.equal(await writeOutcomeIfLeased(crash.id,a.leaseToken,{status:"done"}),false,"expired worker cannot finish before reap");
    await reapExpiredLeases();
    const b=await claimJob(crash.id,"fixture-crash-b");assert.ok(b.claimed&&b.leaseToken>a.leaseToken);
    assert.equal(await writeOutcomeIfLeased(crash.id,a.leaseToken,{status:"done"}),false);
    // Older boot snapshot cannot reset this current claim.
    assert.equal(await reenqueueIfHandlerKind(crash.id,"studio-render",a.leaseToken),true);
    assert.equal((await db.job.findUniqueOrThrow({where:{id:crash.id}})).leaseToken,b.leaseToken);
    await db.job.update({where:{id:crash.id},data:{leaseExpiresAt:new Date(Date.now()-1000)}});
    await reapExpiredLeases();
    const terminal=await db.job.findUniqueOrThrow({where:{id:crash.id}});
    assert.equal(terminal.status,"failed");assert.equal(terminal.attempts,2);
    assert.ok(terminal.leaseToken>b.leaseToken);
    assert.equal((await claimJob(crash.id,"fixture-third-attempt")).claimed,false);
    const cancelCrash=await fixture(orgA.id,"render",{maxAttempts:2});
    const cc=await claimJob(cancelCrash.id,"fixture-cancel-crash");assert.ok(cc.claimed);
    await db.job.update({where:{id:cancelCrash.id},data:{cancelRequested:true,leaseExpiresAt:new Date(Date.now()-1000)}});
    await reapExpiredLeases();assert.equal((await db.job.findUniqueOrThrow({where:{id:cancelCrash.id}})).status,"cancelled");
    const key=`perf01-key-${run}`;
    const keyed=await fixture(orgA.id,"render",{idempotencyKey:key,status:"failed",attempts:2,maxAttempts:2});
    const replay=await createPendingJob({organizationId:orgA.id,userId:null,kind:"render",entityId:keyed.entityId,idempotencyKey:key});
    assert.deepEqual(replay,{jobId:keyed.id,duplicate:true});
    assert.equal((await db.job.findUniqueOrThrow({where:{id:keyed.id}})).status,"failed");
    console.log(`PERF01 queue contract PASS (${postgres?"PostgreSQL":"SQLite"}; independent worker processes, cap=2, tenant independence, bounded lease/reap, cancelled/exhausted/future and stale boot refusal)`);
  } finally {
    for(const child of children) if(child.exitCode===null&&!child.killed)child.kill();
    await db.organization.deleteMany({where:{id:{in:[orgA.id,orgB.id]}}});
    await db.$disconnect();
  }
}
