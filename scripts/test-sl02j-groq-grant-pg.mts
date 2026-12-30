// Fresh embedded PG fixture only; no existing database or account access.
import {mkdtemp,writeFile,rm,appendFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
const run=promisify(execFile),dir=await mkdtemp('/tmp/sl02j-pg-');
const port=await new Promise<number>(resolve=>{const server=createServer();server.listen(0,'127.0.0.1',()=>{const a=server.address();if(typeof a!=='object'||!a)throw Error('fixture port unavailable');server.close(()=>resolve(a.port));});});
const database='sl02j_fixture_'+randomBytes(6).toString('hex'),password=randomBytes(16).toString('hex');
const pg=new EmbeddedPostgres({databaseDir:dir+'/data',port,user:'sl02j_fixture',password,authMethod:'scram-sha-256',persistent:true,autoRehydrateSymlinks:true,onLog:()=>{},onError:()=>{}});
const env={...process.env,DATABASE_URL:'postgres://sl02j_fixture:'+password+'@127.0.0.1:'+port+'/'+database,IBISMUH_STUDIO_SL02J_PG_DIR:dir};
let started=false;
try{
 await pg.initialise();await appendFile(dir+'/data/postgresql.conf',"\nunix_socket_directories = ''\nlisten_addresses = '127.0.0.1'\n");await pg.start();started=true;await pg.createDatabase(database);await writeFile(dir+'/fixture-db',database,{mode:0o600});
 await run(process.execPath,['node_modules/prisma/build/index.js','generate','--schema','prisma/schema.prisma'],{env,timeout:60000});
 await run(process.execPath,['scripts/migrate-release.mjs'],{env,timeout:180000,maxBuffer:4*1024*1024});
 const drift=await run(process.execPath,['node_modules/prisma/build/index.js','migrate','diff','--from-config-datasource','--to-schema','prisma/schema.prisma','--exit-code'],{env,timeout:60000});console.log(drift.stdout);
 const native=process.argv[2]==='sl02j3';
 const r=await run(process.execPath,['--import','tsx',native?'scripts/test-sl02j3-groq-authority.mts':'scripts/test-sl02j-groq-grant.mts',native?'zero':'fixture'],{env,timeout:180000,maxBuffer:4*1024*1024});console.log(r.stdout.split('\n').filter(l=>l.includes('SL02J')).join('\n'));
}finally{if(started)await pg.stop();await rm(dir,{recursive:true,force:true});await run(process.execPath,['node_modules/prisma/build/index.js','generate','--schema','prisma/schema.sqlite.prisma'],{env:{...process.env,DATABASE_URL:'file:/tmp/sl02j-fixture-generate/db.sqlite'},timeout:60000});}
