// Disabled qualification proposal; exact source revision reviewed separately.
// No materialized snapshot/signature. Only normal retrieval can authorize.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
export const topic="Camera obscura";
export const source={title:"Camera obscura",pageId:48193,revisionId:1394501109,excerptSha256:"cbfe6b092b190040ccdec91bcab20ac9629c7d92a9e88ec628b11fa4748efe3a",permalink:"https://en.wikipedia.org/w/index.php?oldid=1394501109",licenseUrl:"https://creativecommons.org/licenses/by-sa/4.0/"};
export const primary=["https://www.exploratorium.edu/bob-miller/light-walk/make-a-pinhole-viewer","https://blog.scienceandmediamuseum.org.uk/introduction-camera-obscura/"];
// Each marker is a unique part of a COMPLETE evidence span, never a
// substring fabricated by the proof. Claim 1 only is the visual request.
export const claims=[
 ["light passing through the small hole","A pinhole in a dark box projects an inverted image of the outside scene on the far wall."],
 ["light passing through the small hole","Light entering the small opening also produces a view with left and right reversed."],
 ["analogous constructions such as","A camera obscura can be built as a darkened room, a tent or a small enclosed box."],
 ["analogous constructions such as","A translucent screen can show an image projected from a scene outside the dark enclosure."],
 ["second half of the 16th century","Devices with a lens at the opening became established during the later sixteenth century."],
 ["second half of the 16th century","Artists used camera obscuras with lenses to help them make drawings and paintings."],
 ["first half of the 19th century","During the early nineteenth century, camera obscura boxes helped lead to photographic cameras."],
 ["first half of the 19th century","Light-sensitive materials placed inside the camera box could record the projected view."],
];
export const sha=s=>createHash("sha256").update(s).digest("hex");
export function creatorReviewInput(snapshot,completedEvidenceSpans){
 assert.equal(snapshot.topic,topic);
 const selected=snapshot.sources.filter(s=>s.title===source.title);
 assert.equal(selected.length,1,"Exact reviewed source unavailable; no substitution");
 const s=selected[0];
 for(const [k,v] of Object.entries(source))assert.equal(s[k],v,"Source revision or excerpt drift: "+k);
 assert.equal(sha(s.excerpt),source.excerptSha256);
 const spans=completedEvidenceSpans(s.excerpt);
 const compiled=claims.map(([marker,text])=>{
  const hits=spans.filter(p=>p.text.includes(marker));assert.equal(hits.length,1,"Missing unique completed source span");
  return {sourceId:s.id,start:hits[0].start,end:hits[0].end,text};
 });
 return {action:"review",topic,snapshot,reviewed:true,claims:compiled};
}
assert.ok(claims.every(c=>c[1].length<=110&&c[1].split(" ").length>=5&&/[.]$/.test(c[1])));
assert.ok(claims.map(c=>c[1]).join(" ").split(" ").length>=80&&claims.map(c=>c[1]).join(" ").split(" ").length<=220);
