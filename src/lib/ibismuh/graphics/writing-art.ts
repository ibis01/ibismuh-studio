import type { GraphicsElement } from "./types";

// Only use stationery metaphors for an explicit writing sequence.
export function writingSequence(steps: string[]) {
  return (
    steps.length === 3 &&
    /^(plan|outline|brainstorm)\b/i.test(steps[0]) &&
    /^(write|draft)\b/i.test(steps[1]) &&
    /^(edit|proofread|revise|review)\b/i.test(steps[2]) &&
    /\b(story|text|draft|article|essay|book|script|report|letter|chapter|post|paper)\b/i.test(
      steps.map(step => step.replace(/^\w+/, "")).join(" "),
    )
  );
}

export function writingArt(
  i: number,
  x: number,
  y: number,
  size: number,
  delay: number,
): GraphicsElement[] {
  const art: GraphicsElement[] = [];
  const navy = "#123450",
    paper = "#fff9e9",
    gold = "#ffc36b",
    red = "#fa846f",
    mint = "#4ad7bc";
  function layer(name: string, color: string, paths: string[], t: number, stroke = 0.25, draw = false) {
    art.push({
      id: "writing-" + i + "-" + name,
      kind: "icon",
      at: { x: x - size / 2, y: y - size / 2, scale: 1, rotateDeg: 0 },
      icon: { sizePx: size, paths, color, strokeWidth: stroke, ...(draw ? {} : { fill: color }) },
      enter: {
        kind: draw ? "draw" : "fade",
        delayMs: delay + t,
        durationMs: draw ? 360 : 220,
        ease: "measured-out",
      },
    });
  }
  if (i === 0) {
    layer("bulb", gold, ["M9 16 C9 14 5 13 5 8.8 A7 7 0 1 1 19 8.8 C19 13 15 14 15 16 Z"], 0);
    layer(
      "glow",
      paper,
      ["M7.6 8 Q8 5 11 4.5", "M1 9 H2.5 M21.5 9 H23 M2 3 L3.4 4.3 M22 3 L20.6 4.3"],
      90,
      0.8,
      true,
    );
    layer("filament", navy, ["M11 16 L9.3 9 L12 11 L14.7 9 L13 16"], 130, 0.75, true);
    layer("socket", mint, ["M9 18 H15 M9.5 20 H14.5 M11 22 H13"], 220, 1.15, true);
  } else {
    layer("shadow", "#356284", ["M5 4 H19 V23 H5 Z"], 0);
    layer("page", paper, ["M3 2 H14 L18 6 V21 H3 Z"], 40);
    layer("fold", "#aacbda", ["M14 2 V6 H18 Z"], 80);
    layer("lines", navy, ["M6 6 H11 M6 9 H15 M6 12 H13 M6 15 H10"], 120, 0.7, true);
    if (i === 1) {
      layer("pencil", gold, ["M11 16 L19 6 L22 8.5 L14 18.5 L10 20 Z"], 210);
      layer("eraser", red, ["M19 6 L21 3.5 L24 6 L22 8.5 Z"], 240);
      layer("lead", navy, ["M10 20 L10.6 17.7 L12.2 19.2 Z"], 250);
    } else {
      layer("seal", mint, ["M23 16.5 A6 6 0 1 1 11 16.5 A6 6 0 1 1 23 16.5Z"], 200);
      layer("check", navy, ["M13.8 16.5 L16 18.7 L20.5 14"], 290, 1.25, true);
    }
  }
  return art;
}
