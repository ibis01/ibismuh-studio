/**
 * photo-hand-smoke.mts — the G3 library gate: the traced photoreal hand
 * must load through the SAME registration path (sanitize -> W3 validator)
 * with zero warnings, resolve through both selectors (and through every
 * pose under the single-hand law), and the scaffold must emit the photo
 * style.
 */
import { loadLibrary, handAssetIdFor, poseHandAssetIdFor, HAND_TIPS, HAND_TIP } from "../src/lib/ibismuh/whiteboard/assets";
import { scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";

const lib = loadLibrary();
const ids = ["hand-photo-marker", "hand-photo-marker-l"];
let fail = 0;
for (const id of ids) {
  if (!lib.assets.has(id)) { console.error("MISSING:", id); fail++; }
}
if (lib.warnings.length !== 0) {
  console.error("WARNINGS:", JSON.stringify(lib.warnings.slice(0, 4), null, 2)); fail++;
}
console.log("library assets:", lib.assets.size, "warnings:", lib.warnings.length);

for (const [id, tip] of Object.entries(HAND_TIPS)) {
  if (tip.x !== HAND_TIP.x || tip.y !== HAND_TIP.y) { console.error("TIP DRIFT:", id, tip); fail++; }
}

if (handAssetIdFor("photo") !== "hand-photo-marker") { console.error("selector photo"); fail++; }
if (handAssetIdFor("photo", "left") !== "hand-photo-marker-l") { console.error("selector photo-l"); fail++; }
// the single-hand law: every pose resolves to the traced write hand
for (const pose of ["point", "rest", "erase"] as const) {
  if (poseHandAssetIdFor(pose, "photo") !== "hand-photo-marker") { console.error("single-hand law:", pose); fail++; }
}
if (poseHandAssetIdFor("point", "marker") !== "hand-point") { console.error("pose marker"); fail++; }
if (poseHandAssetIdFor("erase", "chalk") !== "hand-eraser") { console.error("pose chalk"); fail++; }

const p = scaffoldWhiteboardProject({
  topic: "How a photo hand writes",
  scenes: [
    { index: 1, title: "One line", narration: "The hand writes the line on the board." },
    { index: 2, title: "Two lines", narration: "The hand writes the second line and rests." },
  ],
});
if (!p || p.hand.style !== "photo") { console.error("scaffold style:", p?.hand.style); fail++; }
console.log("scaffold hand:", p?.hand.style, "scale:", p?.hand.scale);

const totalPaths = ids.reduce((n, id) => n + (lib.extracted.get(id)?.paths.length ?? 0), 0);
console.log("photo hand paths total:", totalPaths);
if (fail > 0) { console.error("FAILURES:", fail); process.exit(1); }
console.log("PHOTO HAND LIBRARY GATE: PASS");
