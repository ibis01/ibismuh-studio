import { subjectArt } from "./graphics/subject-art";
import { GRAPHICS_ICON_LIBRARY } from "./graphics/icons";
import type { GraphicsElement, GraphicsScene } from "./graphics/types";
import type { WhiteboardScene } from "./whiteboard/storyboard";

export type IllustrationDirection = "sequence" | "compare";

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
  direction: IllustrationDirection = "sequence",
): WhiteboardScene {
  if (scene.groupLocks?.length || scene.timelineLocks?.length)
    throw new Error("Unlock the drawing and timeline before rebuilding.");
  if (scene.board?.mode === "continuous" || next?.board?.mode === "continuous")
    throw new Error("This board shares ink with another scene. Edit its drawings individually.");

  const items = layout(width, height, subjects);
  if (items.length === 2) {
    items.splice(1, 0, {
      id: direction === "compare" ? "ground-line" : "arrow-curve",
      x: width / 2,
      y: height / 2,
      size: direction === "compare" ? Math.min(width, height) * 0.62 : Math.max(width, height) * 0.16,
    });
  }
  // Add context only when there is time for the extra strokes. Short
  // scenes and custom libraries without these assets keep the simple layout.
  const context: Record<string, string> = {
    bicycle: "home-house",
    airplane: "mountain-peaks",
    target: "map-scroll",
    clock: "calendar-page",
    "money-bag": "coin",
    "credit-card": "receipt-paper",
  };
  const staged = items.flatMap((item) => {
    const prop = context[item.id];
    if (
      !prop ||
      (scene.durationMs ?? 0) < (subjects.length === 2 ? 7000 : 4000) ||
      !library.some((a) => a.id === prop)
    )
      return [item];
    const { x, y, size } = item;
    return [
      { ...item, x: x - size * 0.09, y: y + size * 0.085, size: size * 0.79 },
      { id: prop, x: x + size * 0.29, y: y - size * 0.315, size: size * 0.31 },
    ];
  });
  const placements = staged.map(({ id, x, y, size }, order) => {
    const asset = library.find((a) => a.id === id);
    if (!asset) throw new Error("Missing drawing: " + id);
    const scale = size / Math.max(asset.w, asset.h);
    const rotateDeg =
      id === "ground-line"
        ? height > width
          ? 0
          : 90
        : id === "arrow-curve"
          ? height > width
            ? 135
            : 45
          : 0;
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
    // Keep both subjects visible, including the final reading hold.
    camera:
      subjects.length === 2
        ? [{ startMs: 0, durationMs: 0, cx: width / 2, cy: height / 2, scale: 1 }]
        : [],
  };
}

export function rebuildGraphics(
  scene: GraphicsScene,
  width: number,
  height: number,
  subjects: string[],
  clock: number,
  direction: IllustrationDirection = "sequence",
): GraphicsScene {
  const items = layout(width, height, subjects);
  const elements: GraphicsElement[] = [];
  const time = (fraction: number) => Math.round(Math.min(10000, clock) * fraction);
  const at = (x: number, y: number) => ({ x, y, scale: 1, rotateDeg: 0 });

  const vertical = height > width;
  const paired = items.length === 2;
  const compare = paired && direction === "compare";
  const unit = items[0].size;
  // Local coordinates follow the reading axis, including top-to-bottom portrait.
  const point = (along: number, across: number) => ({
    x: width / 2 + (vertical ? across : along),
    y: height / 2 + (vertical ? along : across) + (compare ? 0 : vertical ? unit * 0.04 : -unit * 0.06),
  });
  if (paired) {
    const gap = Math.max(width, height) * 0.24 - unit * (vertical ? 0.48 : 0.4);
    const span = Math.min(width, height) * 0.32;
    const points = compare ? [point(0, -span), point(0, span)] : [point(-gap, 0), point(gap, 0)];
    const line = (id: string, path: typeof points, start: number, duration: number) =>
      elements.push({
        id,
        kind: "shape",
        at: at(0, 0),
        shape: {
          kind: "polyline",
          points: path,
          stroke: compare ? "#53758d" : "#cee1ed",
          strokeWidth: Math.max(2, unit * (compare ? 0.005 : 0.011)),
        },
        enter: { kind: "draw", delayMs: time(start), durationMs: time(duration), ease: "linear" },
      });
    line(compare ? "divider" : "link", points, compare ? 0 : 0.31, 0.11);
    if (!compare) {
      const head = unit * 0.045;
      line("arrow", [point(gap - head, -head), point(gap, 0), point(gap - head, head)], 0.42, 0.05);
    }
  }
  items.forEach(({ x, y, size, id }, i) => {
    const start = i * (compare ? 0.32 : 0.46);
    const delayMs = time(start);
    const color = i ? "#69e4ce" : "#ffce75";
    const radius = size * 0.34;
    const cy = y - size * 0.06;
    elements.push({
      id: "disc-" + i,
      kind: "shape",
      at: at(x, cy),
      shape: {
        kind: "circle",
        r: radius,
        fill: "#193e5a",
        stroke: color,
        strokeWidth: Math.max(2, size * 0.005),
      },
      enter: { kind: "fade", delayMs, durationMs: time(0.09), ease: "linear" },
    });
    const side = size * 0.45;
    const layers = subjectArt(id, x, cy, side * 1.1, delayMs + time(0.04), time(paired ? 0.3 : 0.55));
    if (layers.length) elements.push(...layers);
    else
      elements.push({
        id: "subject-" + id,
        kind: "icon",
        at: at(x - side / 2, cy - side / 2),
        icon: { sizePx: side, paths: [...GRAPHICS_ICON_LIBRARY[id].paths], color, strokeWidth: 1.3 },
        enter: {
          kind: "draw",
          delayMs: delayMs + time(0.04),
          durationMs: time(paired ? 0.3 : 0.55),
          ease: "measured-out",
        },
      });
    const label = id[0].toUpperCase() + id.slice(1).replaceAll("-", " ");
    elements.push({
      id: "caption-" + i,
      kind: "headline",
      at: at(x, y + size * 0.41),
      text: {
        text: label,
        sizePx: Math.max(12, Math.floor(size * Math.min(0.08, 1.3 / label.length))),
        color: "#f3f7fb",
        align: "center",
      },
      enter: {
        kind: "fade",
        delayMs: time(start + (paired ? 0.22 : 0.42)),
        durationMs: time(0.1),
        ease: "measured-out",
      },
    });
  });
  const { id, narration, durationMs } = scene;
  return { id, narration, durationMs, background: "#102c43", elements };
}
