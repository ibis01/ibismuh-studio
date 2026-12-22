import { writingArt, writingSequence } from "./writing-art";
import type { GraphicsElement, GraphicsScene, ShapePayload } from "./types";

// Keep each stage editable in the normal scene editor. The connecting
// stroke finishes just as the next numbered marker enters.
export function processDiagram(
  steps: string[],
  scene: { index: number; title: string; narration: string },
  width: number,
  height: number,
  ms: number,
): GraphicsScene {
  const elements: GraphicsElement[] = [];
  const vertical = width <= height;
  const unit = Math.min(width, height) / 1080;
  const colors = ["#65e2cb", "#88d8fa", "#ffcd77", "#ff9d84", "#b5b1ff"];
  const dt = Math.floor((ms - 900) / steps.length);
  function shape(id: string, x: number, y: number, p: ShapePayload, start: number, duration = 320) {
    elements.push({
      id,
      kind: "shape",
      at: { x, y, scale: 1, rotateDeg: 0 },
      shape: p,
      enter: {
        kind: p.kind === "polyline" ? "draw" : "fade",
        durationMs: duration,
        delayMs: start,
        ease: "linear",
      },
    });
  }
  function text(
    id: string,
    label: string,
    x: number,
    y: number,
    size: number,
    color: string,
    start: number,
    align: "left" | "center" = "center",
  ) {
    elements.push({
      id,
      kind: "headline",
      at: { x, y, scale: 1, rotateDeg: 0 },
      text: { text: label, sizePx: Math.floor(size), color, align },
      enter: { kind: "fade", durationMs: 320, delayMs: start, ease: "measured-out" },
    });
  }
  const title = scene.title.trim();
  if (title && title.length <= 36)
    text(
      "flow-title",
      title,
      width / 2,
      height * 0.16,
      Math.min(76, (width * 0.8) / title.length),
      "#fff9e9",
      0,
    );
  const spacing = (vertical ? height * 0.71 : width * 0.91) / steps.length;
  const illustrated = writingSequence(steps);
  const r = illustrated ? Math.min(142 * unit, spacing * 0.38) : Math.min(68 * unit, spacing * 0.29);
  for (const [i, label] of steps.entries()) {
    const x = vertical ? width * 0.2 : width / 2 + spacing * (i - (steps.length - 1) / 2);
    const y = vertical ? height * 0.215 + spacing * (i + 0.5) : height * 0.49;
    const delay = 300 + i * dt;
    if (i) {
      const a = -spacing + r + 12,
        b = -r - 12;
      const points = [a, b].map((p) => (vertical ? { x: 0, y: p } : { x: p, y: 0 }));
      shape(
        "flow-edge-" + i,
        x,
        y,
        { kind: "polyline", points, stroke: "#8faebb", strokeWidth: 5 },
        delay - Math.min(dt, 310),
        Math.min(dt, 310),
      );
    }
    if (illustrated) {
      shape("flow-disc-" + i, x, y, { kind: "circle", r, fill: "#193e5a" }, delay);
      elements.push(...writingArt(i, x, y, 1.64 * r, delay + 40));
    } else {
      shape("flow-disc-" + i, x, y, { kind: "circle", r, fill: colors[i] }, delay);
      text("flow-number-" + i, String(i + 1), x, y + r * 0.31, r * 0.9, "#0c2237", delay + 50);
    }
    const maxWidth = vertical ? width * 0.59 : spacing * 0.88;
    text(
      "flow-label-" + i,
      label,
      vertical ? width * (illustrated ? 0.38 : 0.33) : x,
      vertical ? y + 16 : y + r + 89,
      Math.min(50, maxWidth / (label.length * 0.77)),
      "#f6fbff",
      delay + 150,
      vertical ? "left" : "center",
    );
  }
  return { id: "scene-" + scene.index, narration: scene.narration, background: "#102c43", elements };
}
