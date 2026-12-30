// Non-production-only fixture datasource guard. The established isolated
// PG marker technique binds an explicit local disposable database. Neither
// this nor any environment value installs a native driver or live sender.
import {lstatSync,readFileSync} from "node:fs";
export function nativeGroqFixtureDatasourceAllowed():boolean{
 if(process.env.NODE_ENV!=="test"||process.env.FLY_APP_NAME||process.env.VERCEL)return false;
 const url=process.env.DATABASE_URL??"";
 if(/^file:\/tmp\/sl02j5-[a-zA-Z0-9._-]+\.sqlite$/.test(url))return true;
 try{
  const u=new URL(url),dir=process.env.IBISMUH_STUDIO_SL02J5_PG_DIR??"";
  if(!/^\/tmp\/sl02j5-pg-[A-Za-z0-9]+$/.test(dir)||u.protocol!=="postgres:"||u.hostname!=="127.0.0.1"||Number(u.port)<1024||u.username!=="sl02j5_fixture"||! /^[a-f0-9]{32}$/.test(u.password)||!/^\/sl02j5_fixture_[a-f0-9]{12}$/.test(u.pathname)||u.search||u.hash)return false;
  const d=lstatSync(dir),m=lstatSync(dir+"/fixture-db");
  if(!d.isDirectory()||d.isSymbolicLink()||!m.isFile()||m.isSymbolicLink()||m.size>128||(m.mode&0o777)!==0o600)return false;
  return readFileSync(dir+"/fixture-db","utf8").trim()===u.pathname.slice(1);
 }catch{return false;}
}
