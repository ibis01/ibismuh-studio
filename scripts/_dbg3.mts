import { buildGeneratedCards, scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
const VIDEO = "cmwi2xgbm0007qaga69fp6zzh";
const cards = buildGeneratedCards({ videoId: VIDEO, topic: "Growth", lastNarration: "Start with one check." });
for (const n of ["The team is explaining the whole rollout plan.", "The team ships the product every week."]) {
  const p = scaffoldWhiteboardProject({
    scenes: [
      { index: 1, title: "Beat 1", narration: "Growth follows the trend." },
      { index: 2, title: "Beat 2", narration: n },
      { index: 3, title: "Beat 3", narration: "The close stands." },
    ],
    topic: "Growth",
    generatedAssets: cards,
  });
  console.log(n, "=>", p.scenes[1].placements.map((x) => x.assetId).join(", "));
}
