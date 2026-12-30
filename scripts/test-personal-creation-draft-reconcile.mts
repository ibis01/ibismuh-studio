import assert from "node:assert/strict";
import {draftScopeAlive,reconcileDraftAcknowledgement} from "../src/lib/ibismuh/personal-creation-draft-reconcile.ts";
let epoch=1,mounted=true,slot={topic:"A only"},writes=0;
function callback(captured:number,mutate:(v:typeof slot)=>typeof slot){return()=>{if(!draftScopeAlive(captured,epoch,mounted))return;slot=mutate(slot);writes++;};}
const delayed=callback(epoch,()=>({topic:"A old private text"}));epoch=2;slot={topic:"B only"};delayed();assert.equal(writes,0);assert.equal(slot.topic,"B only");
callback(epoch,v=>({...v,topic:"B new edit"}))();assert.equal(writes,1);assert.equal(slot.topic,"B new edit");
const afterDiscard=callback(epoch,()=>({topic:"B old"}));epoch=3;slot={topic:""};afterDiscard();assert.equal(writes,1);assert.equal(slot.topic,"");
const afterUnmount=callback(epoch,()=>({topic:"leak"}));mounted=false;afterUnmount();assert.equal(writes,1);
const sent={topic:"Old",channelId:"revoked-channel",characterId:"revoked-cast",music:{trackId:"revoked-track",enabled:true,gain:.15},rows:[{text:"A"}]};
const ack={...sent,channelId:"none",characterId:"none",music:{...sent.music,trackId:null,enabled:false}};
assert.deepEqual(reconcileDraftAcknowledgement(sent,sent,ack),ack);
const typed={...sent,topic:"New typing",characterId:"new-cast",music:{...sent.music,gain:.2},rows:[{text:"A plus B"}]};
assert.deepEqual(reconcileDraftAcknowledgement(sent,typed,ack),{...typed,channelId:"none",music:{...typed.music,trackId:null,enabled:false}});
const replacement={...sent,music:{trackId:"new-track",enabled:true,gain:.4}};assert.deepEqual(reconcileDraftAcknowledgement(sent,replacement,ack),{...ack,music:replacement.music});
const later={...sent,channelId:"new-channel",topic:"Keep newest"};assert.deepEqual(reconcileDraftAcknowledgement(sent,later,ack),{...ack,channelId:"new-channel",topic:"Keep newest"});
console.log("AUTOSAVE R3 deterministic accepted epoch: stale session/discard/unmount callbacks refused; 4 three-way receipt/newer edit/track cases PASS");
