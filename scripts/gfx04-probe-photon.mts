// GFX-04 probe — the photon's frame state through its exit window.
import { buildProofDoc } from "./gfx04-proof";
import { frameAt, graphicsSceneDurationsMs } from "../src/lib/ibismuh/graphics/frame";

const doc = buildProofDoc();
const durs = graphicsSceneDurationsMs(doc);
for (const t of [2700, 3000, 3400, 3800, 4600, 6000]) {
  const st = frameAt(doc, durs[0] + durs[1] + t);
  const ph = st.elements.find((e) => e.id === "photon");
  console.log(`p4+${t}ms photon:`, JSON.stringify(ph));
}
