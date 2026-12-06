import { buildGeneratedCards, scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
const VIDEO = "cmwi2xgbm0007qaga69fp6zzh";
const cards = buildGeneratedCards({ videoId: VIDEO, topic: "Growth", lastNarration: "Start with one check." });
const p = scaffoldWhiteboardProject({
  scenes: [
    { index: 1, title: "Beat 1", narration: "Growth follows the trend." },
    { index: 2, title: "Beat 2", narration: "The team is explaining the dashboard and it reads 1,200 signups." },
    { index: 3, title: "Beat 3", narration: "The close stands." },
  ],
  topic: "Growth",
  generatedAssets: cards,
});
console.log("mid placements:", JSON.stringify(p.scenes[1].placements.map((x) => ({ a: x.assetId, attach: x.attach })), null, 0).slice(0, 900));
