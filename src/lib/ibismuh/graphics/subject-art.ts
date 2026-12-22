import type { GraphicsElement } from "./types";

// Normalized 24-unit artboards. Each layer stays individually editable.
type Layer = [color: string, path: string, stroke?: number];
const paper = "#fff4d9",
  teal = "#4de1c3",
  amber = "#ffbf59",
  red = "#ff796b",
  ink = "#10334b",
  blue = "#3983ae";
function circle(x: number, y: number, r: number) {
  return (
    "M" +
    (x - r) +
    " " +
    y +
    " A" +
    r +
    " " +
    r +
    " 0 1 0 " +
    (x + r) +
    " " +
    y +
    " A" +
    r +
    " " +
    r +
    " 0 1 0 " +
    (x - r) +
    " " +
    y +
    " Z"
  );
}
const art: Record<string, Layer[]> = {
  bicycle: [
    [amber, circle(17, 6, 3)],
    [blue, "M1 16 L1 10 H4 V7 H7 V12 H10 V9 H13 V16 Z"],
    [teal, "M1 20 H23", 0.45],
    [paper, circle(5, 15.5, 4) + " " + circle(19, 15.5, 4), 0.85],
    [red, "M5 15.5 L9 9.5 L12 15.5 Z M9 9.5 H16 L12 15.5 M19 15.5 L15 6 H18", 1.1],
    [paper, "M9 9.5 L8 7 M6 7 H10 M11 14 L13 17 H14", 0.75],
  ],
  airplane: [
    [amber, circle(16, 7, 5)],
    [blue, "M1 18 L6 12 L12 18 L17 14 L23 19 V21 H1 Z"],
    [teal, "M1 21 Q8 17 14 20 L23 18 V22 H1 Z"],
    [paper, "M1 6 H6 M2 8 H4 M15 16 H21", 0.5],
    [paper, "M3 14 L8 12 L6 5 L8 4 L13 10 L19 7 Q23 6 22 8 L15 13 L15 20 L13 21 L10 15 L4 17 L1 13 Z"],
    [red, "M3 14 L1 13 L4 17 L7 16 Z"],
    [ink, "M15 11 L16 10.5 M18 9.5 L19 9", 0.6],
  ],
  target: [
    [red, circle(11, 13, 10)],
    [paper, circle(11, 13, 8)],
    [red, circle(11, 13, 6)],
    [paper, circle(11, 13, 4)],
    [amber, circle(11, 13, 2)],
    [ink, "M11 13 L20 4", 1],
    [teal, "M17 7 V4 L21 0 V3 H24 L20 7 Z"],
  ],
  clock: [
    [blue, circle(12, 13, 10)],
    [teal, circle(12, 12, 10)],
    [paper, circle(12, 12, 8.5)],
    [ink, "M12 5 V6 M5 12 H6 M18 12 H19 M12 18 V19", 0.75],
    [ink, "M12 8 V12 L16 14", 1.1],
    [red, "M12 12 L16 7", 0.5],
    [red, circle(12, 12, 1)],
  ],
  "credit-card": [
    [teal, "M3 3 L23 7 L20 20 L0 16 Z"],
    [paper, "M2 7 H23 V21 H2 Z"],
    [blue, "M2 9 H23 V12 H2 Z"],
    [amber, "M4 14 H8 V17 H4 Z"],
    [red, circle(19, 17, 2)],
    [ink, "M4 19 H10 M12 19 H14", 0.45],
  ],
  "money-bag": [
    [amber, "M9 7 L6 2 H18 L15 7 C26 16 23 22 12 22 C1 22 -2 16 9 7 Z"],
    [red, "M8 7 H16", 1.4],
    [ink, "M15 12 C14 9 8 11 10 13 C11 14 16 14 14 17 C13 19 9 18 9 16 M12 10 V19", 0.85],
    [teal, circle(19, 19, 4)],
    [ink, circle(19, 19, 2.7), 0.4],
  ],
};
export function subjectArt(
  id: string,
  x: number,
  y: number,
  size: number,
  delay: number,
  span: number,
): GraphicsElement[] {
  const layers = art[id];
  if (!layers) return [];
  return layers.map(([color, path, stroke], i) => ({
    id: "art-" + id + "-" + i,
    kind: "icon",
    at: { x: x - size / 2, y: y - size / 2, scale: 1, rotateDeg: 0 },
    icon: {
      sizePx: size,
      color,
      paths: [path],
      strokeWidth: stroke ?? 0.17,
      ...(stroke ? {} : { fill: color }),
    },
    enter: {
      kind: stroke ? "draw" : "fade",
      delayMs: delay + Math.round((span * 0.68 * i) / (layers.length - 1)),
      durationMs: Math.max(1, Math.round(span * 0.32)),
      ease: "measured-out",
    },
  }));
}
