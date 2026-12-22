// Render the same six ten-second scenes with each engine. Requires FFmpeg with flite.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadLibrary, type WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { renderGraphics } from "../src/lib/ibismuh/graphics/render";
import { scaffoldGraphicsDoc } from "../src/lib/ibismuh/graphics/planner";
import { subjectArt } from "../src/lib/ibismuh/graphics/subject-art";
import { validateGraphicsDoc } from "../src/lib/ibismuh/graphics/types";

const dir = resolve(process.argv[2] ?? "route-lesson");
mkdirSync(dir);
const lesson = [
  [
    "target",
    "Start with the destination",
    "Suppose your class starts at nine. Mark your home and the school on a map. Knowing where you need to arrive gives the journey a clear finish.",
  ],
  [
    "bicycle",
    "Trace the bicycle route",
    "Follow the lower road from home. It bends around the park and reaches the school from the south. Trace each turn before estimating the distance.",
  ],
  [
    "clock",
    "Count the whole journey",
    "Now follow the upper road to the bus stop. The ride may be short, but walking to the stop and waiting for the bus both take time.",
  ],
  [
    "clock",
    "Work backwards from nine",
    "If walking takes ten minutes, waiting takes five, and riding takes fifteen, the whole journey takes thirty minutes. Leaving at eight thirty leaves no spare time.",
  ],
  [
    "money-bag",
    "Compare the total cost",
    "Time is only one part of the choice. Add the return fare as well as the outward fare. Compare that total with the cost of cycling.",
  ],
  [
    "credit-card",
    "Choose and check",
    "Before leaving, check the weather and your arrival time. Choose the route that fits the day. Keep the other route in mind if your plans change.",
  ],
];
const input = {
  width: 1280,
  height: 720,
  fps: 24,
  topic: "Two routes to school",
  scenes: lesson.map(([, title, narration], index) => ({ index, title, narration })),
};
const board = scaffoldWhiteboardProject(input),
  graphics = scaffoldGraphicsDoc(input);
board.qualityProfile = "whiteboard-wb03b-directed-v1";
// A shared 24-unit map keeps the park, streets, house and school in register.
const geometry = [
  ["streets", "M2 12 L6 12 L10 4 H16 L20 12 H22"],
  ["lower", "M6 12 L8 19 H16 L20 12"],
  ["park", "M9 14 L11 8 H15 L17 12 L14 15 Z"],
  ["home", "M1 10 L3 8 L5 10 V12 H1 Z"],
  ["school", "M19 12 V9 H23 V12 Z"],
  ["tower", "M20 9 V7 H22 V9"],
  ["window", "M20 10 H22"],
];
const routes = ["M3 12 H6 L8 19 H16 L20 12 H22", "M3 12 H6 L10 4 H16 L20 12 H22"];
const makeAsset = (id: string, paths: string[][], color: string): WhiteboardAsset => ({
  id,
  tags: ["map"],
  viewBox: { w: 24, h: 24 },
  svg: paths
    .map(
      ([name, path]) =>
        '<path id="' +
        name +
        '" d="' +
        path +
        '" fill="none" stroke="' +
        color +
        '" stroke-width="0.22" stroke-linejoin="round" stroke-linecap="round"/>',
    )
    .join(""),
});
const assets = [
  makeAsset("school-map", geometry, "#53758a"),
  ...routes.map((path, i) => makeAsset("route-" + i, [["route", path]], "#c85c24")),
];
const lib = loadLibrary(assets),
  voFiles = new Map<string, string>();
assert.deepEqual(lib.warnings, []);
for (const [i, [subject, title, narration]] of lesson.entries()) {
  const id = "lesson-" + i;
  writeFileSync(resolve(dir, id + ".txt"), narration);
  const wav = resolve(dir, id + ".wav");
  execFileSync(
    "ffmpeg",
    ["-v", "error", "-f", "lavfi", "-i", "flite=textfile=" + id + ".txt:voice=slt", "-ar", "48000", wav],
    { cwd: dir },
  );
  const spoken = Number(
    execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav]),
  );
  assert.ok(spoken < 10, id + " speech exceeds scene: " + spoken);
  voFiles.set(id, wav);
  const road = i === 1 ? 0 : i === 2 || i === 3 ? 1 : null;
  const placement = (assetId: string, x: number, y: number, scale: number, order: number) => ({
    assetId,
    order,
    placement: { x, y, scale, rotateDeg: 0 },
  });
  const asset = lib.assets.get(subject);
  assert.ok(asset);
  const scale = 340 / Math.max(asset.viewBox.w, asset.viewBox.h);
  board.scenes[i] = {
    id,
    narration,
    durationMs: 10000,
    background: "#ffffff",
    camera: [{ startMs: 0, durationMs: 0, cx: 640, cy: 360, scale: 1 }],
    animations: [],
    placements: [
      ...(i % 2 === 0 ? [placement("school-map", 20, 0, 29, 0)] : []),
      ...(road === null ? [] : [placement("route-" + road, 20, 0, 29, 1)]),
      placement(
        subject,
        979 - (asset.viewBox.w * scale) / 2,
        360 - (asset.viewBox.h * scale) / 2,
        scale,
        2,
      ),
    ],
    ...(i % 2 === 1 ? { board: { mode: "continuous", carryPlacements: ["school-map"] } } : {}),
  };
  const at = (x: number, y: number) => ({ x, y, scale: 1, rotateDeg: 0 });
  const enter = { kind: "fade" as const, delayMs: 0, durationMs: 1, ease: "linear" as const };
  graphics.scenes[i] = {
    id,
    narration,
    durationMs: 10000,
    background: "#102c43",
    elements: [
      ...geometry.map(([name, path]) => ({
        id: name,
        kind: "icon" as const,
        at: at(20, 0),
        icon: {
          paths: [path],
          sizePx: 696,
          strokeWidth: 0.22,
          color: name === "park" ? "#69cba1" : "#afcad3",
        },
        enter,
      })),
      ...(road === null
        ? []
        : [
            {
              id: "active-road",
              kind: "icon" as const,
              at: at(20, 0),
              icon: { paths: [routes[road]], sizePx: 696, strokeWidth: 0.26, color: "#ffbf59" },
              enter: { ...enter, kind: "draw" as const, delayMs: 500, durationMs: 4700 },
            },
          ]),
      ...subjectArt(subject, 979, 345, 282, 500, 3800),
      {
        id: "title",
        kind: "headline",
        at: at(640, 648),
        text: { text: title, sizePx: 46, color: "#fff6df", align: "center" },
        enter,
      },
    ],
  };
}
// Scaffolds fit the requested aspect ratio to the engine's native canvas.
for (const scene of graphics.scenes) {
  const fit = graphics.width / input.width;
  for (const element of scene.elements) {
    element.at.x *= fit;
    element.at.y *= fit;
    element.at.scale *= fit;
  }
}
for (const scene of board.scenes) {
  const fit = board.width / input.width;
  for (const { placement } of scene.placements) {
    placement.x *= fit;
    placement.y *= fit;
    placement.scale *= fit;
  }
  for (const key of scene.camera) {
    key.cx *= fit;
    key.cy *= fit;
  }
}
const wb = validateWhiteboardProject(JSON.parse(JSON.stringify(board)), lib.libraryIndex);
const gfx = validateGraphicsDoc(JSON.parse(JSON.stringify(graphics)));
assert.ok(wb.project, wb.errors.join("; "));
assert.ok(gfx.doc, JSON.stringify(gfx.errors));
assert.deepEqual(gfx.warnings, []);
await renderGraphics(gfx.doc, { outDir: dir + "/graphics", voFiles });
await renderWhiteboard(wb.project, { outDir: dir + "/board", voFiles, uploadedAssets: assets });
