import type { WhiteboardAsset } from "./assets";
import { applyHandTextMode, measureHandWidth } from "./text-draw";
import { processSteps } from "../process-steps";

export const FLOW_PREFIX = "wb-flow-";

export function buildProcessAssets(input: {
  videoId: string;
  scenes: { index: number; narration: string }[];
  portrait?: boolean;
}): WhiteboardAsset[] {
  const assets: WhiteboardAsset[] = [];
  for (const [i, scene] of input.scenes.entries()) {
    if (input.scenes.length > 1 && (i === 0 || i === input.scenes.length - 1)) continue;
    const steps = processSteps(scene.narration);
    if (!steps) continue;
    const vertical = input.portrait || steps.length > 3;
    const w = vertical ? 630 : 1320,
      h = vertical ? 168 * steps.length : 330;
    const paths: string[] = [];
    const ink = "#193554",
      teal = "#097c80",
      coral = "#c75232";
    function draw(d: string, color: string, sw = 5) {
      paths.push(
        `<path id="p${paths.length}" d="${d}" stroke="${color}" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
    for (const [j, label] of steps.entries()) {
      const x = vertical ? 75 : 220 + 440 * j,
        y = vertical ? 84 + j * 168 : 121;
      const color = j === steps.length - 1 ? coral : teal;
      if (j > 0) {
        if (vertical) {
          draw(`M ${x} ${y - 111} V ${y - 62}`, ink);
          draw(`M ${x - 13} ${y - 76} L ${x} ${y - 62} L ${x + 13} ${y - 76}`, ink);
        } else {
          draw(`M ${x - 363} ${y} Q ${x - 221} ${y - 17} ${x - 76} ${y}`, ink);
          draw(`M ${x - 100} ${y - 17} L ${x - 76} ${y} L ${x - 102} ${y + 15}`, ink);
        }
      }
      draw(`M ${x - 47} ${y} a 47 47 0 1 0 94 0 a 47 47 0 1 0 -94 0`, color, 7);
      const size = Math.min(53, Math.floor((vertical ? 441 : 380) / measureHandWidth(label, 1)));
      const left = vertical ? 154 : Math.round(x - measureHandWidth(label, size) / 2);
      paths.push(
        `<text id="num${j}" x="${x}" y="${y + 18}" text-anchor="middle" font-size="49" fill="${color}">${j + 1}</text>`,
      );
      paths.push(
        `<text id="label${j}" x="${left}" y="${vertical ? y + 16 : 248}" font-size="${size}" fill="${ink}">${label}</text>`,
      );
    }
    // Persist the actual pen paths. Upload storage does not round-trip
    // text-mode metadata for ordinary generated assets.
    const { svg } = applyHandTextMode(paths.join(""));
    assets.push({
      id: FLOW_PREFIX + input.videoId + "-" + scene.index,
      viewBox: { w, h },
      tags: ["process"],
      svg,
    });
  }
  return assets;
}
