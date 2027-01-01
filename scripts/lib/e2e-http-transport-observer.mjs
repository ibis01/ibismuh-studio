// E2E-only diagnostics: observe premature HTTP closure without reading bodies,
// attaching error listeners, changing server behavior or classifying failures.
// The strict server-log gate is unchanged. Only source-defined route templates,
// HTTP method, terminal flags and timestamps are retained; no URLs or IDs.
import { subscribe } from "node:diagnostics_channel";
import { appendFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const output=process.env.E2E_HTTP_TRANSPORT_LOG;
if(output){
  const routes=[];
  const collect=(dir,parts)=>{
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      if(entry.isDirectory())collect(resolve(dir,entry.name),[...parts,entry.name]);
      else if(entry.name==="route.ts")routes.push(parts);
    }
  };
  collect(resolve("src/app/api"),[]);
  routes.sort((a,b)=>b.filter(x=>!x.startsWith("[")).length-a.filter(x=>!x.startsWith("[")).length);
  function routeTemplate(raw){
    const pathname=String(raw??"").split(/[?#]/,1)[0];
    if(!pathname.startsWith("/api/"))return pathname==="/"?"/":pathname==="/studio"?"/studio":"<non-api>";
    const parts=pathname.slice(5).split("/");
    const match=routes.find(r=>r.length===parts.length&&r.every((x,i)=>x.startsWith("[")||x===parts[i]));
    return match?"/api/"+match.join("/"):"<unknown-api>";
  }
  const log=record=>appendFileSync(output,JSON.stringify({at:Date.now(),pid:process.pid,...record})+"\n");
  log({event:"observer-ready"});
  let seq=0,recorded=0;
  const observed=new WeakSet();
  subscribe("http.server.request.start",({request,response})=>{
    if(observed.has(request))return;
    observed.add(request);
    const id=++seq,started=Date.now(),route=routeTemplate(request.url);
    const method=["GET","HEAD","POST","PUT","PATCH","DELETE","OPTIONS"].includes(request.method)?request.method:"OTHER";
    let reported=false;
    const report=event=>{
      if(reported||recorded>=200)return;
      reported=true;recorded++;
      log({event,id,route,method,elapsedMs:Date.now()-started,requestComplete:request.complete,responseFinished:response.writableFinished,headersSent:response.headersSent});
    };
    request.once("close",()=>{if(!request.complete)report("request-incomplete");});
    response.once("close",()=>{if(!response.writableFinished)report("response-incomplete");});
  });
}
