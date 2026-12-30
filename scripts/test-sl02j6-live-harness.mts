// Disposable real database harness derived from the accepted SL02J PG isolation.
// No provider/account access. Each child installs its own fictional SDK seam.
import {mkdtemp,writeFile,rm,appendFile,copyFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
const run=promisify(execFile),baseEnv={...process.env,CHECKPOINT_DISABLE:'1',PRISMA_TELEMETRY_INFORMATION:'none'};
const cli=(args:string[],env:NodeJS.ProcessEnv,timeout=60000)=>run(process.execPath,['node_modules/prisma/build/index.js',...args],{env,timeout,maxBuffer:8*1024*1024});
const modes=process.argv[2]==='browser'?['browser']:['success','source','rotate','revoked','other-active','429','cancel-running','old-grant','lost-consume-proof','inflight-rotate'];
async function check(mode:string,env:NodeJS.ProcessEnv){
 const r=await run(process.execPath,['--import','tsx','scripts/test-sl02j6-live-qualification.mts',mode],{env,timeout:mode==='browser'?600000:120000,maxBuffer:8*1024*1024});
 const receipt=r.stdout.split('\n').filter(l=>l.startsWith(mode==='browser'?'{"ok":true,"nativeBrowser"':'{"ok":true,"mode"')).at(-1);
 if(!receipt)throw Error('Native fixture receipt missing');console.log(receipt);
}
if(process.argv[2]==='pg'){
 const dir=await mkdtemp('/tmp/sl02j5-pg-');
 const port=await new Promise<number>(resolve=>{const server=createServer();server.listen(0,'127.0.0.1',()=>{const a=server.address();if(typeof a!=='object'||!a)throw Error('fixture port unavailable');server.close(()=>resolve(a.port));});});
 const database='sl02j5_fixture_'+randomBytes(6).toString('hex'),password=randomBytes(16).toString('hex');
 const pg=new EmbeddedPostgres({databaseDir:dir+'/data',port,user:'sl02j5_fixture',password,authMethod:'scram-sha-256',persistent:true,autoRehydrateSymlinks:true,onLog:()=>{},onError:()=>{}});
 const env={...baseEnv,DATABASE_URL:'postgres://sl02j5_fixture:'+password+'@127.0.0.1:'+port+'/'+database,IBISMUH_STUDIO_SL02J5_PG_DIR:dir};
 let started=false;
 try{
  await pg.initialise();await appendFile(dir+'/data/postgresql.conf',"\nunix_socket_directories = ''\nlisten_addresses = '127.0.0.1'\n");await pg.start();started=true;await pg.createDatabase(database);await writeFile(dir+'/fixture-db',database,{mode:0o600});
  await cli(['generate','--schema','prisma/schema.prisma'],env);
  await run(process.execPath,['scripts/migrate-release.mjs'],{env,timeout:180000,maxBuffer:8*1024*1024});
  const drift=await cli(['migrate','diff','--from-config-datasource','--to-schema','prisma/schema.prisma','--exit-code'],env);console.log(drift.stdout);
  await check('success',env);
 }finally{if(started)await pg.stop();await rm(dir,{recursive:true,force:true});await cli(['generate','--schema','prisma/schema.sqlite.prisma'],{...baseEnv,DATABASE_URL:'file:/tmp/sl02j5-generate.sqlite'});}
}else{
 if(process.argv[2]!=='browser'){const signed=await run(process.execPath,['--import','tsx','scripts/test-sl02j6-operator-signer.mts'],{env:baseEnv,timeout:60000});console.log(signed.stdout.trim());}
 const tag=randomBytes(8).toString('hex'),template='/tmp/sl02j5-'+tag+'-template.sqlite';
 const files=[template];
 try{
  await cli(['db','push','--schema','prisma/schema.sqlite.prisma'],{...baseEnv,DATABASE_URL:'file:'+template});
  for(const mode of modes){const file='/tmp/sl02j5-'+tag+'-'+mode+'.sqlite';files.push(file);await copyFile(template,file);await check(mode,{...baseEnv,DATABASE_URL:'file:'+file});}
 }finally{for(const f of files)for(const suffix of ['','-wal','-shm'])await rm(f+suffix,{force:true});}
}
