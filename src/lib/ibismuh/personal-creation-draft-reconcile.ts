// Pure accepted-scope and three-way acknowledgement semantics. The caller
// owns the epoch and must never reuse an old callback with new authority.
export function draftScopeAlive(captured:number,current:number,mounted:boolean):boolean{return mounted&&captured===current;}
export const sameDraft=(a:unknown,b:unknown):boolean=>JSON.stringify(a)===JSON.stringify(b);
function record(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==="object"&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);}
function merge(sent:unknown,latest:unknown,ack:unknown):unknown{
 if(sameDraft(sent,latest))return ack;
 if(!record(sent)||!record(latest)||!record(ack))return latest;
 // A new track selection must not inherit the old track's sanitized mute;
 // an unchanged revoked track must always be removed and explicitly muted.
 if("trackId" in sent&&"trackId" in latest&&"trackId" in ack&&"enabled" in sent){
  if(latest.trackId!==sent.trackId)return latest;
  if(sent.trackId!==null&&ack.trackId===null)return {...latest,trackId:null,enabled:false};
 }
 const out:Record<string,unknown>={};for(const key of Object.keys(latest))out[key]=key in sent&&key in ack?merge(sent[key],latest[key],ack[key]):latest[key];return out;
}
/** Accept server-cleaned fields only if the creator has not changed them
 * since the acknowledged save. Changed arrays stay intact for the next full
 * server revalidation (row order or scene identities may have changed). */
export function reconcileDraftAcknowledgement<T>(sent:T,latest:T,ack:T):T{return merge(sent,latest,ack) as T;}
