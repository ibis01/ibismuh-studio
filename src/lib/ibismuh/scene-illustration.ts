import { GRAPHICS_ICON_LIBRARY } from "./graphics/icons";
import type { GraphicsElement, GraphicsScene } from "./graphics/types";
import type { WhiteboardScene } from "./whiteboard/storyboard";

// Only subjects with a native drawing in both engines.
export const SUBJECTS = (
  "graduation-cap microscope flask atom calculator gear thermometer target pie-chart bicycle airplane " +
  "rocket warning-triangle clock lightbulb snowflake rainbow umbrella apple soccer-ball music-note " +
  "drum guitar credit-card money-bag"
)
  .split(" ")
  .sort();

function layout(width: number, height: number, subjects: string[]) {
  if (
    subjects.length < 1 ||
    subjects.length > 2 ||
    new Set(subjects).size !== subjects.length ||
    subjects.some((id) => !SUBJECTS.includes(id))
  ) {
    throw new Error("Choose one or two distinct subjects.");
  }
  const vertical = height > width;
  const pair = subjects.length === 2;
  const size = Math.min(Math.min(width, height) * 0.68, Math.max(width, height) * (pair ? 0.36 : 0.68));
  return subjects.map((id, i) => {
    const pos = pair ? 0.26 + i * 0.48 : 0.5;
    return { id, x: width * (vertical ? 0.5 : pos), y: height * (vertical ? pos : 0.5), size };
  });
}

export function rebuildBoard(
  scene: WhiteboardScene,
  width: number,
  height: number,
  library: readonly { id: string; w: number; h: number }[],
  subjects: string[],
  next?: WhiteboardScene,
): WhiteboardScene {
  if (scene.groupLocks?.length || scene.timelineLocks?.length)
    throw new Error("Unlock the drawing and timeline before rebuilding.");
  if (scene.board?.mode === "continuous" || next?.board?.mode === "continuous")
    throw new Error("This board shares ink with another scene. Edit its drawings individually.");

  const items = layout(width, height, subjects);
  if (items.length === 2) {
    items.splice(1, 0, {
      id: "arrow-curve",
      x: width / 2,
      y: height / 2,
      size: Math.max(width, height) * 0.16,
    });
  }
  const placements = items.map(({ id, x, y, size }, order) => {
    const asset = library.find((a) => a.id === id);
    if (!asset) throw new Error("Missing drawing: " + id);
    const scale = size / Math.max(asset.w, asset.h);
    const rotateDeg = id === "arrow-curve" ? (height > width ? 135 : 45) : 0;
    // The board rotates about the placement origin, not the viewBox center.
    const angle = (rotateDeg * Math.PI) / 180;
    const dx = (scale * (asset.w * Math.cos(angle) - asset.h * Math.sin(angle))) / 2;
    const dy = (scale * (asset.w * Math.sin(angle) + asset.h * Math.cos(angle))) / 2;
    return {
      assetId: id,
      order,
      placement: { x: x - dx, y: y - dy, scale, rotateDeg },
    };
  });
  const {
    id,
    narration,
    durationMs,
    voFile,
    holdMs,
    pauseBeforeNextMs,
    background,
    accent,
    surface,
    board,
    strokeChoreography,
  } = scene;
  return {
    id,
    narration,
    durationMs,
    voFile,
    holdMs,
    pauseBeforeNextMs,
    background,
    accent,
    surface,
    board,
    strokeChoreography,
    placements,
    animations: [],
    camera: [],
  };
}

export function rebuildGraphics(
  scene: GraphicsScene,
  width: number,
  height: number,
  subjects: string[],
  clock: number,
): GraphicsScene {
  const items = layout(width, height, subjects);
  const elements: GraphicsElement[] = [];
  const time = (fraction: number) => Math.round(Math.min(5000, clock) * fraction);
  const at = (x: number, y: number) => ({ x, y, scale: 1, rotateDeg: 0 });
  if (items.length === 2) {
    const points = items.map(({ x, y }) => ({ x, y }));
    elements.push({
      id: "link",
      kind: "shape",
      at: at(0, 0),
      shape: { kind: "polyline", points, stroke: "#8faebb", strokeWidth: 5 },
      enter: { kind: "draw", delayMs: time(0.28), durationMs: time(0.29), ease: "linear" },
    });
  }
  items.forEach(({ x, y, size, id }, i) => {
    const delayMs = time(i * 0.46);
    const color = i ? "#69e4ce" : "#ffce75";
    elements.push({
      id: "disc-" + i,
      kind: "shape",
      at: at(x, y),
      shape: { kind: "circle", r: size / 2, fill: "#193e5a", stroke: color, strokeWidth: 3 },
      enter: { kind: "fade", delayMs, durationMs: time(0.09), ease: "linear" },
    });
    const side = size * 0.62;
    elements.push({
      id: "subject-" + id,
      kind: "icon",
      at: at(x - side / 2, y - side / 2),
      icon: { sizePx: side, paths: [...GRAPHICS_ICON_LIBRARY[id].paths], color, strokeWidth: 1.3 },
      enter: {
        kind: "draw",
        delayMs: delayMs + time(0.04),
        durationMs: time(items.length === 1 ? 0.62 : 0.32),
        ease: "measured-out",
      },
    });
  });
  const { id, narration, durationMs } = scene;
  return { id, narration, durationMs, background: "#102c43", elements };
}
