// Offline narration fixture. Requires FFmpeg with the flite source enabled.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import {
  rebuildBoard,
  rebuildGraphics,
  type IllustrationDirection,
} from "../src/lib/ibismuh/scene-illustration";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { scaffoldGraphicsDoc } from "../src/lib/ibismuh/graphics/planner";
import { validateGraphicsDoc, writeGraphicsDoc } from "../src/lib/ibismuh/graphics/types";
import { renderGraphics } from "../src/lib/ibismuh/graphics/render";

const dir = resolve(process.argv[2] ?? "direction-demo");
mkdirSync(dir);
const beats: { narration: string; subjects: string[]; direction: IllustrationDirection }[] = [
  {
    narration:
      "A bicycle can take you across town without buying fuel. For a journey across the ocean, a plane can cover thousands of miles in hours.",
    subjects: ["bicycle", "airplane"],
    direction: "compare",
  },
  {
    narration:
      "How do you choose the best route? Mark your destination on a map. Then check the clock and work backwards from your arrival time.",
    subjects: ["target", "clock"],
    direction: "sequence",
  },
  {
    narration:
      "Finally, compare the full cost. Add the fare, luggage and airport transfers before you pay. A cheaper ticket can still mean a more expensive trip.",
    subjects: ["money-bag", "credit-card"],
    direction: "sequence",
  },
];
const width = 1920,
  height = 1080;
const input = {
  width,
  height,
  fps: 24,
  topic: "Choosing a route",
  scenes: beats.map(({ narration }, index) => ({ index, title: "Choosing a route", narration })),
};
const board = scaffoldWhiteboardProject(input);
const graphics = scaffoldGraphicsDoc(input);
const lib = loadLibrary();
const library = Array.from(lib.assets, ([id, asset]) => ({ id, ...asset.viewBox }));
const voFiles = new Map<string, string>();
board.qualityProfile = "whiteboard-wb03b-directed-v1";
for (const [i, { subjects, direction, narration }] of beats.entries()) {
  const name = "voice-" + i;
  writeFileSync(resolve(dir, name + ".txt"), narration);
  execFileSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "flite=textfile=" + name + ".txt:voice=slt",
      "-ar",
      "48000",
      name + ".wav",
    ],
    { cwd: dir },
  );
  const file = resolve(dir, name + ".wav");
  const seconds = Number(
    execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]),
  );
  const durationMs = Math.ceil(seconds * 1000) + 500;
  const id = "trip-" + i;
  voFiles.set(id, file);
  board.scenes[i] = rebuildBoard(
    { ...board.scenes[i], id, narration, durationMs },
    width,
    height,
    library,
    subjects,
    undefined,
    direction,
  );
  graphics.scenes[i] = rebuildGraphics(
    { ...graphics.scenes[i], id, narration, durationMs },
    width,
    height,
    subjects,
    durationMs,
    direction,
  );
}
const wb = validateWhiteboardProject(JSON.parse(JSON.stringify(board)), lib.libraryIndex);
const gfx = validateGraphicsDoc(JSON.parse(writeGraphicsDoc(graphics)));
assert.ok(wb.project, wb.errors.join("; "));
assert.ok(gfx.doc, JSON.stringify(gfx.errors));
assert.deepEqual(gfx.warnings, []);
await renderGraphics(gfx.doc, { outDir: dir + "/graphics", voFiles });
await renderWhiteboard(wb.project, { outDir: dir + "/board", voFiles });
