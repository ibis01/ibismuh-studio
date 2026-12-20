// GFX-SPRINT-03 — the EARLY VISUAL DIRECTION PROBE (WP-05 checkpoint).
//
// One representative scene composed ENTIRELY through the new systems —
// cinematic theme, layered illustrations, anchored connectors, energy
// flow, beat timeline, camera — rendered through the PRODUCTION lane.
// This is the visual-direction gate before the full benchmark films.
//
// Run: node --import tsx scripts/gfx03-probe.mts
import fs from "node:fs";
import path from "node:path";
import { renderGraphics } from "../src/lib/ibismuh/graphics/render";
import { validateGraphicsDoc, writeGraphicsDoc, type GraphicsDoc, type GraphicsElement, type GraphicsScene } from "../src/lib/ibismuh/graphics/types";
import { CINEMATIC, themeCallout, themeLabel, themeSection, themedScene } from "../src/lib/ibismuh/graphics/art-direction";
import { buildIllustration, ILLUSTRATIONS, resolveAnchor } from "../src/lib/ibismuh/graphics/illustrations";
import { energyFlow, zoomTo, BeatTimeline } from "../src/lib/ibismuh/graphics/choreography";
import { policyFor, titleBlock } from "../src/lib/ibismuh/graphics/composition";

const T = CINEMATIC;

function mustIllustration(id: string) {
  const ill = ILLUSTRATIONS[id];
  if (ill === undefined) throw new Error(`probe: missing illustration "${id}"`);
  return ill;
}
const ILL_SUN = "solar.sun", ILL_PANEL = "solar.panel", ILL_INV = "solar.inverter", ILL_HOUSE = "solar.house";
const ILU_SUN = mustIllustration(ILL_SUN);
const ILU_PANEL = mustIllustration(ILL_PANEL);
const ILU_INV = mustIllustration(ILL_INV);
const ILU_HOUSE = mustIllustration(ILL_HOUSE);

function scene1(): GraphicsScene {
  const P = policyFor(1920, 1080);
  const tb = titleBlock(P, "environment");
  const tl = new BeatTimeline("probe-1", 10000);

  tl.beat("sun-up", 600).beat("sunlight-travels", 2200).beat("panel-hits", 3400)
    .beat("current-flows", 4600).beat("inverter-converts", 5800).beat("home-lights", 7400);

  // The cast — anchored, layered, themed.
  const sun = buildIllustration({
    illId: ILL_SUN, id: "sun", theme: T, at: { x: 240, y: 250 }, sizePx: 190,
    layerPlan: { core: { kind: "pop", atMs: tl.at("sun-up") }, rays: { kind: "fade", atMs: tl.after("sun-up", 260), durationMs: 700 } },
  });
  const panel = buildIllustration({
    illId: ILL_PANEL, id: "panel", theme: T, at: { x: 760, y: 480 }, sizePx: 300,
    layerPlan: {
      legs: { kind: "fade", atMs: tl.at("panel-hits"), durationMs: 300 },
      frame: { kind: "draw", atMs: tl.after("panel-hits", 150), durationMs: 700 },
      cells: { kind: "draw", atMs: tl.after("panel-hits", 500), durationMs: 900 },
      glare: { kind: "fade", atMs: tl.after("panel-hits", 900), durationMs: 400 },
    },
  });
  const inverter = buildIllustration({
    illId: ILL_INV, id: "inverter", theme: T, at: { x: 1210, y: 470 }, sizePx: 230,
    layerPlan: {
      terminals: { kind: "fade", atMs: tl.at("inverter-converts"), durationMs: 300 },
      body: { kind: "draw", atMs: tl.after("inverter-converts", 150), durationMs: 600 },
      display: { kind: "fade", atMs: tl.after("inverter-converts", 400), durationMs: 300 },
      acWave: { kind: "draw", atMs: tl.after("inverter-converts", 550), durationMs: 600 },
    },
  });
  const house = buildIllustration({
    illId: ILL_HOUSE, id: "house", theme: T, at: { x: 1580, y: 430 }, sizePx: 270,
    layerPlan: {
      walls: { kind: "draw", atMs: tl.at("home-lights"), durationMs: 700 },
      roof: { kind: "draw", atMs: tl.after("home-lights", 350), durationMs: 500 },
      window: { kind: "pop", atMs: tl.after("home-lights", 900), durationMs: 450 },
    },
  });

  // The connectors — edges BETWEEN named anchors (no floating lines).
  const panelCellTop = resolveAnchor(ILU_PANEL, "cellTop", { x: 760, y: 480 }, 300);
  const panelRight = resolveAnchor(ILU_PANEL, "right", { x: 760, y: 480 }, 300);
  const inverterDcIn = resolveAnchor(ILU_INV, "dcIn", { x: 1210, y: 470 }, 230);
  const inverterAcOut = resolveAnchor(ILU_INV, "acOut", { x: 1210, y: 470 }, 230);
  const houseCenter = resolveAnchor(ILU_HOUSE, "center", { x: 1580, y: 430 }, 270);
  const sunRayDown = resolveAnchor(ILU_SUN, "rayDown", { x: 240, y: 250 }, 190);

  const sunlight = energyFlow({
    id: "flow-sun", route: [sunRayDown, { x: panelCellTop.x - 40, y: panelCellTop.y - 8 }],
    color: T.palette.art.sun, dotColor: T.palette.art.sun,
    atMs: tl.at("sunlight-travels"), drawMs: 900, travelMs: 1200,
    dotCount: 2, dotPx: 24, strokeWidth: 5,
  });
  const dcWire = energyFlow({
    id: "flow-dc", route: [panelRight, inverterDcIn],
    color: T.palette.art.dc, dotColor: T.palette.art.dc,
    atMs: tl.at("current-flows"), drawMs: 800, travelMs: 1100,
    dotCount: 2, dotPx: 22, strokeWidth: 5,
  });
  const acWire = energyFlow({
    id: "flow-ac", route: [inverterAcOut, { x: houseCenter.x - 30, y: houseCenter.y + 50 }],
    color: T.palette.art.ac, dotColor: T.palette.art.ac,
    atMs: tl.after("inverter-converts", 700), drawMs: 700, travelMs: 1000,
    dotCount: 2, dotPx: 22, strokeWidth: 5,
  });

  // Labels ride ABOVE their wires (never on the art — the 61s defect law).
  const labelDc = themeLabel(T, "lbl-dc", "DC", { x: (panelRight.x + inverterDcIn.x) / 2, y: Math.min(panelRight.y, inverterDcIn.y) - 46 }, { color: T.palette.art.dc, delayMs: tl.after("current-flows", 500) });
  const labelAc = themeLabel(T, "lbl-ac", "AC", { x: (inverterAcOut.x + houseCenter.x) / 2, y: Math.min(inverterAcOut.y, houseCenter.y) - 46 }, { color: T.palette.art.ac, delayMs: tl.after("inverter-converts", 1100) });

  const title = themeSection(T, "probe-title", "Sunlight in, power out", { x: tb.titleAt.x, y: tb.titleAt.y });

  // A themed callout on the inverter (dark bubble via the theme law).
  const callout = themeCallout(T, "probe-callout", "DC becomes AC here", { x: inverterDcIn.x - 270, y: 290 }, { x: inverterDcIn.x, y: inverterDcIn.y }, tl.after("inverter-converts", 1200));

  const elements: GraphicsElement[] = [
    title,
    ...sun, ...panel, ...inverter, ...house,
    ...sunlight, ...dcWire, ...acWire,
    labelDc, labelAc,
    callout,
  ];

  return themedScene(T, {
    id: "probe-1",
    narration: "Sunlight reaches the panel, becomes direct current, and the inverter turns it into the alternating current a home uses.",
    durationMs: 10000,
    events: [
      { tMs: tl.at("sunlight-travels"), kind: "cue", label: "sunlight travels" },
      { tMs: tl.at("inverter-converts"), kind: "cue", label: "dc to ac" },
    ],
    camera: [
      ...zoomTo({ width: 1920, height: 1080, to: { x: 985, y: 620 }, zoom: 1.16, atMs: 5200, durationMs: 1600, ease: "ease-in-out" }),
      { tMs: 9200, zoom: 1.16, tx: 960 - 985, ty: 540 - 620, ease: "ease-in-out" },
      { tMs: 10000, zoom: 1, tx: 0, ty: 0, ease: "ease-in-out" },
    ],
    elements,
  });
}

function probeDoc(): GraphicsDoc {
  return {
    version: 1,
    title: "GFX-SPRINT-03 — Visual Direction Probe",
    width: 1920,
    height: 1080,
    fps: 24,
    scenes: [scene1()],
    nativeTransitions: [],
  };
}

async function main() {
  const doc = probeDoc();
  const raw = writeGraphicsDoc(doc);
  const validated = validateGraphicsDoc(JSON.parse(raw));
  if (validated.doc === null) {
    console.error("DOC INVALID:\n" + validated.errors.join("\n"));
    process.exit(1);
  }
  for (const w of validated.warnings) console.log("[validate] warning:", w);
  const outDir = path.join("docs", "demos", "gfx-sprint-03", "probe", "render");
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const t0 = Date.now();
  const result = await renderGraphics(validated.doc, {
    outDir,
    onProgress: (label, fraction) => console.log(`[render] ${label} ${(fraction * 100).toFixed(0)}%`),
  });
  console.log(`[done] ${result.file} in ${((Date.now() - t0) / 1000).toFixed(1)}s; events=${result.events.length}`);
}

main().catch((err) => { console.error("PROBE FAILED:", err?.message ?? err); process.exit(1); });
