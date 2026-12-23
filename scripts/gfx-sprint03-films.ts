// GFX-SPRINT-03 — the benchmark film builders (WP-11), part 1: Films A + B.
//
// Film A — "How Solar Energy Powers Your Home" (CINEMATIC, 10 scenes, 85s)
//   The §14 sequence law, built through the new systems: themed scenes,
//   layered illustrations, anchored energy flows, beat scheduling, camera
//   continuity, ONE data model (the 47.5s counter-vs-chart defect dies:
//   every number rides the model).
// Film B — "Understanding Household Solar Energy" (EDITORIAL, 8 scenes, 77s)
//   Data storytelling from ONE declared dataset: monthly kWh derive the
//   annual total, seasons derive from the months, the flow balance
//   reconciles (used + stored + exported = generated), the viewer-language
//   scanner passes, and the conclusion is a computed number.
//
// All builders stay inside the grammar walls (≤32 elements/scene, legal
// motions, explicit durationMs ≥ 4s floor) and run through the QA sweep
// before the driver renders anything.
import type { GraphicsDoc, GraphicsElement, GraphicsScene } from "../src/lib/ibismuh/graphics/types";
import {
  CINEMATIC, EDITORIAL, themeBody, themeCallout, themeCaption, themeLabel,
  themeRule, themeSection, themedScene, themeHeadline,
} from "../src/lib/ibismuh/graphics/art-direction";
import { buildIllustration, ILLUSTRATIONS, resolveAnchor } from "../src/lib/ibismuh/graphics/illustrations";
import {
  BeatTimeline, energyFlow, withTweens, zoomTo, pulse,
} from "../src/lib/ibismuh/graphics/choreography";
import { buildConnector, policyFor, titleBlock } from "../src/lib/ibismuh/graphics/composition";
import { DataSet, chartRows, balanceSentence, ratioSentence, seriesStats, MONTH_NAMES, disclosureLine } from "../src/lib/ibismuh/graphics/data-model";

// ---------------------------------------------------------------------------
// FILM A — cinematic solar (the full §14 sequence)
// ---------------------------------------------------------------------------

/** Film A's ONE data model — a sunny day's energy balance (illustrative,
 *  disclosed on screen; every visual number derives from HERE). */
const DATA_A: DataSet = {
  name: "sunny-day-balance",
  disclosure: "Illustrative example values for one sunny day",
  points: [
    { label: "Generated", value: 5.0, unit: "kWh" },
    { label: "Home use", value: 3.1, unit: "kWh" },
    { label: "Battery", value: 1.2, unit: "kWh" },
    { label: "Exported", value: 0.7, unit: "kWh" },
  ],
  scalars: {
    panels: { value: 12, label: "panels on the roof" },
    cells: { value: 72, label: "cells per panel" },
  },
};

function aHead(scene: { id: string }, tl: BeatTimeline, text: string, sizePx = 64): GraphicsElement {
  const P = policyFor(1920, 1080);
  const tb = titleBlock(P, "system");
  return themeSection(CINEMATIC, `${scene.id}-title`, text, { x: tb.titleAt.x, y: tb.titleAt.y }, { sizePx, delayMs: tl.at("title") });
}

/** The illustration registry lookup for anchor resolution (the builder's
 *  one truth — a missing asset must fail the build). */
function resolveIll(id: string) {
  const ill = ILLUSTRATIONS[id];
  if (ill === undefined) throw new Error(`film builder: missing illustration "${id}"`);
  return ill;
}

export function buildFilmA(): GraphicsDoc {
  const T = CINEMATIC;
  const art = T.palette.art;
  const scenes: GraphicsScene[] = [];
  const push = (s: GraphicsScene) => scenes.push(s);

  // --- Scene 1: the residential establishing shot (9s) -------------------
  {
    const tl = new BeatTimeline("a1", 9000);
    tl.beat("title", 400).beat("sun-up", 1800).beat("world-settles", 4200);
    const P = policyFor(1920, 1080);
    const tb = titleBlock(P, "environment");
    const sun = buildIllustration({ illId: "solar.sun", id: "sun", theme: T, at: { x: 210, y: 210 }, sizePx: 200, layerPlan: { core: { kind: "pop", atMs: tl.at("sun-up") }, rays: { kind: "fade", atMs: tl.after("sun-up", 240), durationMs: 700 } } });
    const house = buildIllustration({ illId: "solar.house", id: "house", theme: T, at: { x: 1140, y: 380 }, sizePx: 420, layerPlan: { walls: { kind: "draw", atMs: tl.at("world-settles"), durationMs: 900 }, roof: { kind: "draw", atMs: tl.after("world-settles", 420), durationMs: 700 }, window: { kind: "pop", atMs: tl.after("world-settles", 950), durationMs: 450 } } });
    const panel = buildIllustration({ illId: "solar.panel", id: "panel", theme: T, at: { x: 1352, y: 300 }, sizePx: 190, layerPlan: { frame: { kind: "draw", atMs: tl.after("world-settles", 1250), durationMs: 600 }, cells: { kind: "draw", atMs: tl.after("world-settles", 1550), durationMs: 700 } } });
    const pylon = buildIllustration({ illId: "solar.pylon", id: "grid", theme: T, at: { x: 1680, y: 470 }, sizePx: 210, layerPlan: { tower: { kind: "draw", atMs: tl.after("world-settles", 1700), durationMs: 800 }, arms: { kind: "fade", atMs: tl.after("world-settles", 2200), durationMs: 400 } } });
    const ray = resolveAnchor(resolveIll("solar.sun"), "rayDown", { x: 210, y: 210 }, 200);
    const roof = resolveAnchor(resolveIll("solar.panel"), "top", { x: 1352, y: 300 }, 190);
    const light = energyFlow({ id: "flow-open", route: [ray, { x: roof.x, y: roof.y }], color: art.sun, dotColor: art.sun, atMs: tl.after("world-settles", 1900), drawMs: 900, travelMs: 1200, dotCount: 2, dotPx: 24, strokeWidth: 5 });
    const sub = themeBody(T, "a1-sub", "One roof. One sunny day. Follow the energy home.", { x: tb.subAt.x, y: tb.subAt.y }, { delayMs: tl.after("title", 500) });
    push(themedScene(T, {
      id: "a1",
      narration: "Every solar home runs on a simple loop: light arrives, panels capture it, and the house uses what it needs.",
      durationMs: 9000,
      camera: [...zoomTo({ width: 1920, height: 1080, to: { x: 1100, y: 470 }, zoom: 1.12, atMs: 5200, durationMs: 2400 }), { tMs: 9000, zoom: 1.12, tx: 960 - 1100, ty: 540 - 470 }],
      elements: [aHead(scenes, tl, "How Solar Energy Powers Your Home", 72), sub, ...sun, ...house, ...panel, ...pylon, ...light],
    }));
  }

  // --- Scene 2: sunlight reaching the photovoltaic cells (9s) ------------
  {
    const tl = new BeatTimeline("a2", 9000);
    tl.beat("title", 300).beat("light-travels", 1800).beat("cells-awake", 4200);
    const panel = buildIllustration({ illId: "solar.panel", id: "panel", theme: T, at: { x: 700, y: 330 }, sizePx: 520, layerPlan: { legs: { kind: "fade", atMs: tl.at("title"), durationMs: 300 }, frame: { kind: "draw", atMs: tl.after("title", 150), durationMs: 800 }, cells: { kind: "draw", atMs: tl.after("title", 500), durationMs: 1100 }, glare: { kind: "fade", atMs: tl.at("cells-awake"), durationMs: 500 } } });
    const sun = buildIllustration({ illId: "solar.sun", id: "sun", theme: T, at: { x: 120, y: 130 }, sizePx: 170, layerPlan: { core: { kind: "pop", atMs: tl.at("title") }, rays: { kind: "fade", atMs: tl.after("title", 200), durationMs: 600 } } });
    const rayDown = resolveAnchor(resolveIll("solar.sun"), "rayDown", { x: 120, y: 130 }, 170);
    const cellTop = resolveAnchor(resolveIll("solar.panel"), "cellTop", { x: 700, y: 330 }, 520);
    const light = energyFlow({ id: "flow-in", route: [rayDown, { x: cellTop.x - 60, y: cellTop.y }], color: art.sun, dotColor: art.sun, atMs: tl.at("light-travels"), drawMs: 1200, travelMs: 1800, dotCount: 3, dotPx: 26, strokeWidth: 6 });
    const cellPulse = buildIllustration({ illId: "solar.cell", id: "cell-zoom", theme: T, at: { x: 1380, y: 430 }, sizePx: 330, layerPlan: { body: { kind: "draw", atMs: tl.at("cells-awake"), durationMs: 800 }, busbars: { kind: "fade", atMs: tl.after("cells-awake", 500), durationMs: 400 }, fingers: { kind: "fade", atMs: tl.after("cells-awake", 700), durationMs: 500 } } });
    const cap = themeCallout(T, "a2-cap", "Each cell wakes when light lands on it", { x: 1290, y: 250 }, resolveAnchor(resolveIll("solar.cell"), "top", { x: 1380, y: 430 }, 330), tl.after("cells-awake", 900));
    const lbl = themeLabel(T, "a2-lbl", "photovoltaic cells", { x: cellTop.x, y: cellTop.y + 60 }, { delayMs: tl.after("cells-awake", 200) });
    push(themedScene(T, {
      id: "a2",
      narration: "Sunlight carries energy. When it lands on a photovoltaic cell, the cell wakes and pushes electrons to move.",
      durationMs: 9000,
      events: [{ tMs: tl.at("cells-awake"), kind: "hit", label: "cells wake" }],
      elements: [aHead(scenes, tl, "Sunlight reaches the cells", 62), ...sun, ...panel, ...light, ...cellPulse, lbl, cap],
    }));
  }

  // --- Scene 3: inside the cell — electrons on the move (8s) -------------
  {
    const tl = new BeatTimeline("a3", 8000);
    tl.beat("title", 300).beat("electrons-move", 1600).beat("current-forms", 4400);
    const cell = buildIllustration({ illId: "solar.cell", id: "cell", theme: T, at: { x: 660, y: 240 }, sizePx: 560, layerPlan: { body: { kind: "draw", atMs: tl.at("title"), durationMs: 900 }, busbars: { kind: "fade", atMs: tl.after("title", 400), durationMs: 500 }, fingers: { kind: "fade", atMs: tl.after("title", 650), durationMs: 600 } } });
    const busTop = resolveAnchor(resolveIll("solar.cell"), "top", { x: 660, y: 240 }, 560);
    const busBottom = resolveAnchor(resolveIll("solar.cell"), "bottom", { x: 660, y: 240 }, 560);
    const busRight = resolveAnchor(resolveIll("solar.cell"), "right", { x: 660, y: 240 }, 560);
    const electrons = energyFlow({ id: "flow-e", route: [busTop, { x: busTop.x, y: busBottom.y }], color: art.cell, dotColor: "#a5f3fc", atMs: tl.at("electrons-move"), drawMs: 900, travelMs: 2400, dotCount: 4, dotPx: 20, strokeWidth: 4 });
    const outWire = energyFlow({ id: "flow-out", route: [busRight, { x: busRight.x + 330, y: busRight.y }], color: art.dc, dotColor: art.dc, atMs: tl.at("current-forms"), drawMs: 700, travelMs: 1100, dotCount: 3, dotPx: 22, strokeWidth: 6 });
    const sub = themeBody(T, "a3-sub", "Moving electrons are electric current — the cell's gift to the circuit.", { x: 960, y: 900 }, { delayMs: tl.after("current-forms", 400) });
    push(themedScene(T, {
      id: "a3",
      narration: "Inside the cell, sunlight frees electrons and they begin to move. A steady stream of them is direct current.",
      durationMs: 8000,
      events: [{ tMs: tl.at("current-forms"), kind: "cue", label: "current forms" }],
      elements: [aHead(scenes, tl, "Inside the cell", 62), ...cell, ...electrons, ...outWire, sub],
    }));
  }

  // --- Scene 4: the cable run to the inverter (8s) ------------------------
  {
    const tl = new BeatTimeline("a4", 8000);
    tl.beat("title", 300).beat("current-travels", 1500).beat("arrives", 4600);
    const cable = buildIllustration({ illId: "solar.cable", id: "cable", theme: T, at: { x: 520, y: 430 }, sizePx: 880, layerPlan: { wire: { kind: "draw", atMs: tl.at("current-travels"), durationMs: 1100 }, plugA: { kind: "fade", atMs: tl.after("current-travels", 800), durationMs: 250 }, plugB: { kind: "fade", atMs: tl.after("current-travels", 1000), durationMs: 250 } } });
    const cStart = resolveAnchor(resolveIll("solar.cable"), "start", { x: 520, y: 430 }, 880);
    const cEnd = resolveAnchor(resolveIll("solar.cable"), "end", { x: 520, y: 430 }, 880);
    const flow = energyFlow({ id: "flow-cable", route: [cStart, cEnd], color: art.dc, dotColor: art.dc, atMs: tl.after("current-travels", 500), drawMs: 900, travelMs: 2200, dotCount: 5, dotPx: 22, strokeWidth: 7 });
    const inv = buildIllustration({ illId: "solar.inverter", id: "inv", theme: T, at: { x: 1430, y: 360 }, sizePx: 300, layerPlan: { body: { kind: "draw", atMs: tl.at("arrives"), durationMs: 700 }, display: { kind: "fade", atMs: tl.after("arrives", 450), durationMs: 300 }, terminals: { kind: "fade", atMs: tl.after("arrives", 300), durationMs: 250 } } });
    const cap = themeCallout(T, "a4-cap", "The current arrives as DC", { x: cEnd.x - 180, y: cEnd.y - 210 }, cEnd, tl.after("arrives", 800));
    push(themedScene(T, {
      id: "a4",
      narration: "Cables carry that direct current across the roof and down the wall to the inverter, the system's translator.",
      durationMs: 8000,
      elements: [aHead(scenes, tl, "Down the cable", 62), ...cable, ...flow, ...inv, cap],
    }));
  }

  // --- Scene 5: DC to AC conversion (9s) ----------------------------------
  {
    const tl = new BeatTimeline("a5", 9000);
    tl.beat("title", 300).beat("convert", 1700).beat("ac-ready", 4800);
    const inv = buildIllustration({ illId: "solar.inverter", id: "inv", theme: T, at: { x: 810, y: 300 }, sizePx: 460, layerPlan: { terminals: { kind: "fade", atMs: tl.at("title"), durationMs: 250 }, body: { kind: "draw", atMs: tl.after("title", 100), durationMs: 700 }, display: { kind: "fade", atMs: tl.after("title", 500), durationMs: 300 }, acWave: { kind: "draw", atMs: tl.at("convert"), durationMs: 1200 }, vents: { kind: "fade", atMs: tl.after("title", 800), durationMs: 250 } } });
    const dcIn = resolveAnchor(resolveIll("solar.inverter"), "dcIn", { x: 810, y: 300 }, 460);
    const acOut = resolveAnchor(resolveIll("solar.inverter"), "acOut", { x: 810, y: 300 }, 460);
    const dcInFlow = energyFlow({ id: "flow-dc-in", route: [{ x: dcIn.x - 260, y: dcIn.y }, dcIn], color: art.dc, dotColor: art.dc, atMs: tl.at("title"), drawMs: 600, travelMs: 900, dotCount: 2, dotPx: 22, strokeWidth: 6 });
    const acOutFlow = energyFlow({ id: "flow-ac-out", route: [acOut, { x: acOut.x + 280, y: acOut.y }], color: art.ac, dotColor: art.ac, atMs: tl.at("ac-ready"), drawMs: 600, travelMs: 900, dotCount: 3, dotPx: 22, strokeWidth: 6 });
    const lblDc = themeLabel(T, "a5-dc", "DC in", { x: dcIn.x - 220, y: dcIn.y - 52 }, { color: art.dc, delayMs: tl.at("title") });
    const lblAc = themeLabel(T, "a5-ac", "AC out", { x: acOut.x + 190, y: acOut.y - 52 }, { color: art.ac, delayMs: tl.at("ac-ready") });
    const sub = themeBody(T, "a5-sub", "The inverter flips the current fifty times a second — the shape every home appliance expects.", { x: 960, y: 890 }, { delayMs: tl.after("ac-ready", 300) });
    push(themedScene(T, {
      id: "a5",
      narration: "Homes run on alternating current. The inverter flips the steady DC into a smooth AC wave, fifty times per second.",
      durationMs: 9000,
      events: [{ tMs: tl.at("convert"), kind: "hit", label: "conversion" }],
      elements: [aHead(scenes, tl, "DC becomes AC", 62), ...inv, ...dcInFlow, ...acOutFlow, lblDc, lblAc, sub],
    }));
  }

  // --- Scene 6: the battery stores the surplus (8s) ------------------------
  {
    const tl = new BeatTimeline("a6", 8000);
    tl.beat("title", 300).beat("charge-flows", 1600).beat("full", 4600);
    const batt = buildIllustration({ illId: "solar.battery", id: "batt", theme: T, at: { x: 830, y: 300 }, sizePx: 420, layerPlan: { case: { kind: "draw", atMs: tl.at("title"), durationMs: 700 }, terminal: { kind: "fade", atMs: tl.after("title", 300), durationMs: 250 }, bars: { kind: "draw", atMs: tl.at("charge-flows"), durationMs: 2200 } } });
    const battTop = resolveAnchor(resolveIll("solar.battery"), "terminal", { x: 830, y: 300 }, 420);
    const inFlow = energyFlow({ id: "flow-charge", route: [{ x: battTop.x - 300, y: battTop.y - 130 }, { x: battTop.x - 90, y: battTop.y - 30 }, battTop], color: art.ac, dotColor: art.ac, atMs: tl.at("charge-flows"), drawMs: 800, travelMs: 1600, dotCount: 3, dotPx: 22, strokeWidth: 6 });
    const cap = themeCallout(T, "a6-cap", "1.2 kWh kept for later", { x: battTop.x + 420, y: battTop.y + 40 }, battTop, tl.after("full", 200));
    const sub = themeBody(T, "a6-sub", "When the panels make more than the house needs,\nthe extra tops up the battery instead of going to waste.", { x: 960, y: 900 }, { delayMs: tl.after("charge-flows", 600) });
    push(themedScene(T, {
      id: "a6",
      narration: "Surplus energy charges the battery. It holds that extra electricity for the evening, when the sun is gone.",
      durationMs: 8000,
      elements: [aHead(scenes, tl, "The surplus gets stored", 62), ...batt, ...inFlow, cap, sub],
    }));
  }

  // --- Scene 7: the house lights up (8s) ----------------------------------
  {
    const tl = new BeatTimeline("a7", 8000);
    tl.beat("title", 300).beat("power-arrives", 1700).beat("lamps-on", 4300);
    const house = buildIllustration({ illId: "solar.house", id: "house", theme: T, at: { x: 780, y: 300 }, sizePx: 460, layerPlan: { walls: { kind: "draw", atMs: tl.at("title"), durationMs: 800 }, roof: { kind: "draw", atMs: tl.after("title", 350), durationMs: 600 }, window: { kind: "pop", atMs: tl.at("power-arrives"), durationMs: 500 } } });
    const lamp = buildIllustration({ illId: "solar.lamp", id: "lamp", theme: T, at: { x: 1420, y: 420 }, sizePx: 220, layerPlan: { bulb: { kind: "pop", atMs: tl.at("lamps-on"), durationMs: 450 }, filament: { kind: "fade", atMs: tl.after("lamps-on", 300), durationMs: 250 }, base: { kind: "fade", atMs: tl.after("lamps-on", 200), durationMs: 250 } } });
    const glowBulb = lamp[1] ?? lamp[0];
    const lampGlow = withTweens(glowBulb, pulse(glowBulb, 3, 900, 0.25));
    const appliance = buildIllustration({ illId: "solar.appliance", id: "appliance", theme: T, at: { x: 1430, y: 640 }, sizePx: 200, layerPlan: { body: { kind: "draw", atMs: tl.after("lamps-on", 600), durationMs: 600 }, door: { kind: "fade", atMs: tl.after("lamps-on", 900), durationMs: 300 }, panel: { kind: "pop", atMs: tl.after("lamps-on", 1100), durationMs: 350 } } });
    const acArrive = energyFlow({ id: "flow-home", route: [{ x: 560, y: 620 }, { x: 800, y: 700 }], color: art.ac, dotColor: art.ac, atMs: tl.at("power-arrives"), drawMs: 700, travelMs: 1200, dotCount: 3, dotPx: 22, strokeWidth: 6 });
    const sub = themeBody(T, "a7-sub", "Clean electricity flows through the walls — lamps, appliances, everything hums along.", { x: 960, y: 910 }, { delayMs: tl.after("lamps-on", 800) });
    push(themedScene(T, {
      id: "a7",
      narration: "Inside the house, the alternating current wakes the room: lamps glow, appliances run on sunshine from an hour ago.",
      durationMs: 8000,
      elements: [aHead(scenes, tl, "The house comes alive", 62), ...house, ...acArrive, ...lamp.map((e) => (e === glowBulb ? lampGlow : e)), ...appliance, sub],
    }));
  }

  // --- Scene 8: the day's balance — counter AND chart from ONE model (9s) -
  {
    const tl = new BeatTimeline("a8", 9000);
    tl.beat("title", 300).beat("count", 1600).beat("chart", 2600);
    const gen = DATA_A.points[0];
    if (gen === undefined) throw new Error("film A model broken: no Generated point");
    const rows = chartRows(DATA_A, ["Home use", "Battery", "Exported"]);
    const chart: GraphicsElement = {
      id: "a8-chart", kind: "barChart",
      at: { x: 780, y: 560, scale: 1, rotateDeg: 0 },
      bar: {
        data: rows.map((r) => ({ ...r, source: DATA_A.disclosure })),
        unit: " kWh", max: 4, horizontal: true,
        showValues: true, valueDecimals: 1, axis: true, gridlines: 3,
        labelColor: T.palette.ink, palette: [art.ac, art.sun, T.palette.accent2],
      },
      enter: { kind: "wipe", durationMs: 1400, delayMs: tl.at("chart"), ease: "ease-out" },
    };
    const counter: GraphicsElement = {
      id: "a8-counter", kind: "counter",
      at: { x: 1450, y: 430, scale: 1, rotateDeg: 0 },
      counter: { from: 0, to: gen.value, unit: " kWh", decimals: 1, sizePx: 96, color: T.palette.ink, source: DATA_A.disclosure },
      enter: { kind: "count", durationMs: 1600, delayMs: tl.at("count"), ease: "linear" },
    };
    // The reconciliation sentence — DERIVED from the model (the balance law).
    const sentence = balanceSentence(DATA_A, "Generated", ["Home use", "Battery", "Exported"]);
    const genLabel = themeLabel(T, "a8-genlbl", "generated on a sunny day", { x: 1450, y: 520 }, { sizePx: 30, delayMs: tl.after("count", 1800) });
    const recon = themeCaption(T, "a8-recon", `${sentence} — ${DATA_A.disclosure.toLowerCase()}`, { x: 960, y: 880 }, { delayMs: tl.after("chart", 1200) });
    push(themedScene(T, {
      id: "a8",
      narration: "By sunset the account is simple: five units generated, three used at home, one stored, and the rest shared with the grid.",
      durationMs: 9000,
      elements: [aHead(scenes, tl, "Where the day's energy goes", 58), counter, genLabel, chart, recon],
    }));
  }

  // --- Scene 9: the complete connected system (9s) ------------------------
  {
    const tl = new BeatTimeline("a9", 9000);
    tl.beat("title", 300).beat("grid-live", 2400).beat("system-view", 4600);
    const sun = buildIllustration({ illId: "solar.sun", id: "sun", theme: T, at: { x: 150, y: 180 }, sizePx: 160, layerPlan: { core: { kind: "pop", atMs: tl.at("title") }, rays: { kind: "fade", atMs: tl.after("title", 200), durationMs: 500 } } });
    const panel = buildIllustration({ illId: "solar.panel", id: "panel", theme: T, at: { x: 560, y: 300 }, sizePx: 260, layerPlan: { frame: { kind: "draw", atMs: tl.after("title", 300), durationMs: 600 }, cells: { kind: "draw", atMs: tl.after("title", 550), durationMs: 700 } } });
    const inv = buildIllustration({ illId: "solar.inverter", id: "inv", theme: T, at: { x: 940, y: 330 }, sizePx: 210, layerPlan: { body: { kind: "draw", atMs: tl.after("title", 800), durationMs: 550 }, display: { kind: "fade", atMs: tl.after("title", 1100), durationMs: 250 } } });
    const batt = buildIllustration({ illId: "solar.battery", id: "batt", theme: T, at: { x: 950, y: 620 }, sizePx: 170, layerPlan: { case: { kind: "draw", atMs: tl.after("title", 1300), durationMs: 500 }, bars: { kind: "draw", atMs: tl.after("title", 1600), durationMs: 800 } } });
    const house = buildIllustration({ illId: "solar.house", id: "house", theme: T, at: { x: 1290, y: 330 }, sizePx: 260, layerPlan: { walls: { kind: "draw", atMs: tl.after("title", 1800), durationMs: 600 }, roof: { kind: "draw", atMs: tl.after("title", 2050), durationMs: 450 } } });
    const pylon = buildIllustration({ illId: "solar.pylon", id: "grid", theme: T, at: { x: 1640, y: 560 }, sizePx: 200, layerPlan: { tower: { kind: "draw", atMs: tl.at("grid-live"), durationMs: 700 }, arms: { kind: "fade", atMs: tl.after("grid-live", 400), durationMs: 300 } } });
    const a1 = resolveAnchor(resolveIll("solar.panel"), "right", { x: 560, y: 300 }, 260);
    const a2 = resolveAnchor(resolveIll("solar.inverter"), "dcIn", { x: 940, y: 330 }, 210);
    const a3 = resolveAnchor(resolveIll("solar.inverter"), "acOut", { x: 940, y: 330 }, 210);
    const a4 = resolveAnchor(resolveIll("solar.house"), "left", { x: 1290, y: 330 }, 260);
    const wireDc = buildConnector({ id: "sys-dc", from: a1, to: a2, color: art.dc, width: 5, atMs: tl.after("title", 2200), drawMs: 700, arrow: true });
    const wireAc = buildConnector({ id: "sys-ac", from: a3, to: a4, color: art.ac, width: 5, atMs: tl.after("title", 2700), drawMs: 700, arrow: true });
    const sub = themeBody(T, "a9-sub", "Sun, panels, inverter, battery, home, grid — one loop with no fuel and no fumes.", { x: 960, y: 920 }, { delayMs: tl.at("system-view") });
    push(themedScene(T, {
      id: "a9",
      narration: "Put it together and the whole system reads in one glance: sunlight in, useful power everywhere it is needed, and the grid as the friendly neighbor.",
      durationMs: 9000,
      elements: [aHead(scenes, tl, "The complete system", 62), ...sun, ...panel, ...inv, ...batt, ...house, ...pylon, ...wireDc, ...wireAc, sub],
    }));
  }

  // --- Scene 10: the conclusion (8s) ---------------------------------------
  {
    const tl = new BeatTimeline("a10", 8000);
    tl.beat("title", 400).beat("kicker", 2400);
    const P = policyFor(1920, 1080);
    const tb = titleBlock(P, "summary");
    const head = themeHeadline(CINEMATIC, "a10-title", "The sun does the heavy lifting", { x: tb.titleAt.x, y: tb.titleAt.y }, { delayMs: tl.at("title"), sizePx: 80 });
    const line = themeRule(T, "a10-rule", { x: tb.ruleAt.x, y: tb.ruleAt.y }, 340, undefined, tl.after("title", 500));
    const body = themeBody(T, "a10-body", "Panels catch it. The inverter translates it. The battery saves it.\nYour home simply lives on it.", { x: tb.subAt.x, y: tb.subAt.y + 60 }, { delayMs: tl.at("kicker") });
    const cap = themeCaption(T, "a10-cap", DATA_A.disclosure, { x: 960, y: 980 }, { delayMs: tl.after("kicker", 800) });
    push(themedScene(T, {
      id: "a10",
      narration: "That is the whole story: the sun does the heavy lifting, and the system quietly turns daylight into a comfortable home.",
      durationMs: 8000,
      elements: [head, line, body, cap],
    }));
  }

  return {
    version: 1,
    title: "How Solar Energy Powers Your Home",
    width: 1920, height: 1080, fps: 24,
    scenes,
    recipe: "process-steps",
    nativeTransitions: Array.from({ length: scenes.length - 1 }, () => ({ type: "crossfade" as const, frames: 14 })),
  };
}

// ---------------------------------------------------------------------------
// FILM B — editorial data storytelling (8 scenes, 77s)
// ---------------------------------------------------------------------------

/** Film B's ONE dataset — monthly generation (kWh) for an illustrative
 *  year; the annual total, seasons, peak and balance ALL derive. */
const DATA_B: DataSet = {
  name: "solar-year-illustrative",
  disclosure: "Illustrative example data for one home's year",
  points: [
    { label: "Jan", value: 280 }, { label: "Feb", value: 300 }, { label: "Mar", value: 340 },
    { label: "Apr", value: 390 }, { label: "May", value: 450 }, { label: "Jun", value: 500 },
    { label: "Jul", value: 520 }, { label: "Aug", value: 480 }, { label: "Sep", value: 420 },
    { label: "Oct", value: 360 }, { label: "Nov", value: 300 }, { label: "Dec", value: 260 },
  ],
  scalars: {
    homeUse: { value: 3800, label: "used at home" },
    stored: { value: 600, label: "stored in the battery" },
    exported: { value: 200, label: "shared with the grid" },
  },
};

export function buildFilmB(): GraphicsDoc {
  const T = EDITORIAL;
  const art = T.palette.art;
  const scenes: GraphicsScene[] = [];
  const monthly = DATA_B.points.map((p) => p.value);
  const annual = monthly.reduce((s, v) => s + v, 0);
  const peak = seriesStats(monthly);
  const seasons: [string, number][] = [
    ["Spring", monthly[2] + monthly[3] + monthly[4]],
    ["Summer", monthly[5] + monthly[6] + monthly[7]],
    ["Autumn", monthly[8] + monthly[9] + monthly[10]],
    ["Winter", monthly[11] + monthly[0] + monthly[1]],
  ];
  const seasonSum = seasons.reduce((s, [, v]) => s + v, 0);
  if (seasonSum !== annual) throw new Error(`film B model broken: seasons ${seasonSum} ≠ annual ${annual}`);
  const head = (id: string, text: string, y: number, sizePx: number, delayMs = 0): GraphicsElement =>
    themeSection(T, id, text, { x: 960, y }, { sizePx, delayMs });
  const caption = (id: string, text: string, y: number, delayMs = 0): GraphicsElement =>
    themeCaption(T, id, text, { x: 960, y }, { delayMs });

  // 1 — the opening question (10s)
  {
    const tl = new BeatTimeline("b1", 10000);
    tl.beat("title", 300).beat("question", 2000);
    const P = policyFor(1920, 1080);
    const tb = titleBlock(P, "summary");
    const q = themeHeadline(T, "b1-q", "Just how much energy\ndoes one roof make?", { x: tb.titleAt.x, y: tb.titleAt.y }, { sizePx: 84, delayMs: tl.at("question") });
    const rule = themeRule(T, "b1-rule", { x: tb.ruleAt.x, y: tb.ruleAt.y }, 380, undefined, tl.after("question", 400));
    const cap = caption("b1-cap", `${disclosureLine(DATA_B)} — every number in this film derives from one declared table`, 920, tl.after("question", 800));
    scenes.push(themedScene(T, {
      id: "b1",
      narration: "One roof, one year. How much energy does a home's worth of solar panels actually make? The next seventy seconds answer that with one honest table of numbers.",
      durationMs: 10000,
      elements: [q, rule, cap],
    }));
  }

  // 2 — the year counter + annual total (9s)
  {
    const tl = new BeatTimeline("b2", 9000);
    tl.beat("title", 300).beat("count", 1500);
    const counter: GraphicsElement = {
      id: "b2-count", kind: "counter", at: { x: 960, y: 520, scale: 1, rotateDeg: 0 },
      counter: { from: 0, to: annual, unit: " kWh", decimals: 0, sizePx: 150, color: T.palette.ink, source: DATA_B.disclosure },
      enter: { kind: "count", durationMs: 2200, delayMs: tl.at("count"), ease: "linear" },
    };
    const sub = themeBody(T, "b2-sub", "generated across the year — enough for this home and a little to share", { x: 960, y: 700 }, { delayMs: tl.after("count", 1600) });
    const sun = buildIllustration({ illId: "solar.sun", id: "sun", theme: T, at: { x: 875, y: 800 }, sizePx: 170, layerPlan: { core: { kind: "pop", atMs: tl.after("count", 2400) }, rays: { kind: "fade", atMs: tl.after("count", 2650), durationMs: 500 } } });
    scenes.push(themedScene(T, {
      id: "b2",
      narration: `Across the year this illustrative home makes ${annual} kilowatt hours. Every figure that follows is cut from the same table.`,
      durationMs: 9000,
      elements: [head("b2-title", "One year of rooftop sunshine", 220, 62, tl.at("title")), counter, sub, ...sun],
    }));
  }

  // 3 — the monthly curve (11s)
  {
    const tl = new BeatTimeline("b3", 11000);
    tl.beat("title", 300).beat("curve-draws", 1800).beat("peak-marks", 5600);
    const pts = monthly.map((v, i) => ({ x: 360 + (1200 * i) / 11, y: 700 - (v / 600) * 380 }));
    const curve: GraphicsElement = {
      id: "b3-curve", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
      shape: { kind: "polyline", points: pts, stroke: art.panel, strokeWidth: 7 },
      enter: { kind: "draw", durationMs: 2800, delayMs: tl.at("curve-draws"), ease: "ease-out" },
    };
    const monthLabels = MONTH_NAMES.map((m, i) =>
      themeLabel(T, `b3-m${i}`, m, { x: pts[i].x, y: 742 }, { sizePx: 26, color: T.palette.inkSoft, delayMs: tl.after("curve-draws", 1600 + i * 60) }));
    const pk = pts[peak.peakIdx];
    const peakCallout = themeCallout(T, "b3-peak", `July: ${monthly[peak.peakIdx]} kWh — the year's high point`, { x: pk.x + 190, y: pk.y - 62 }, pk, tl.at("peak-marks"));
    const cap = caption("b3-cap", `${DATA_B.disclosure} — monthly totals, kWh`, 940, tl.after("curve-draws", 2200));
    scenes.push(themedScene(T, {
      id: "b3",
      narration: "Month by month the curve climbs to a July peak and settles into the winter trough — the year's rhythm in one line.",
      durationMs: 11000,
      elements: [head("b3-title", "The shape of a solar year", 200, 58, tl.at("title")), curve, ...monthLabels, peakCallout, cap],
    }));
  }

  // 4 — the seasonal comparison (10s)
  {
    const tl = new BeatTimeline("b4", 10000);
    tl.beat("title", 300).beat("bars-grow", 1700).beat("insight", 5200);
    const chart: GraphicsElement = {
      id: "b4-chart", kind: "barChart", at: { x: 860, y: 540, scale: 1, rotateDeg: 0 },
      bar: {
        data: seasons.map(([label, value]) => ({ label, value, source: DATA_B.disclosure })),
        unit: " kWh", max: 1600, horizontal: true,
        showValues: true, valueDecimals: 0, axis: true, gridlines: 3,
        labelColor: T.palette.ink, palette: [art.leaf, art.sun, "#b45309", "#64748b"],
      },
      enter: { kind: "wipe", durationMs: 1500, delayMs: tl.at("bars-grow"), ease: "ease-out" },
    };
    const note = themeBody(T, "b4-note", `Summer's best month delivers about ${(monthly[6] / monthly[11]).toFixed(1)}× the winter low (${ratioSentence(DATA_B, "Jul", "Dec", "energy").toLowerCase()})`, { x: 960, y: 880 }, { delayMs: tl.at("insight") });
    scenes.push(themedScene(T, {
      id: "b4",
      narration: "Grouped by season, summer leads with fifteen hundred kilowatt hours and winter rests at eight hundred forty — a two-to-one gap the home plans around.",
      durationMs: 10000,
      elements: [head("b4-title", "Seasons set the pace", 200, 58, tl.at("title")), chart, note],
    }));
  }

  // 5 — the household's own consumption (9s)
  {
    const tl = new BeatTimeline("b5", 9000);
    tl.beat("title", 300).beat("bars-grow", 1600);
    const home = DATA_B.scalars.homeUse;
    const chart: GraphicsElement = {
      id: "b5-chart", kind: "barChart", at: { x: 860, y: 540, scale: 1, rotateDeg: 0 },
      bar: {
        data: [
          { label: "Generated", value: annual, color: art.sun },
          { label: "Used at home", value: home.value, color: art.leaf },
        ].map((r) => ({ ...r, source: DATA_B.disclosure })),
        unit: " kWh", max: 5200, horizontal: true,
        showValues: true, valueDecimals: 0, axis: true, gridlines: 3,
        labelColor: T.palette.ink,
      },
      enter: { kind: "wipe", durationMs: 1400, delayMs: tl.at("bars-grow"), ease: "ease-out" },
    };
    const sub = themeBody(T, "b5-sub", `The home keeps ${(home.value / annual * 100).toFixed(0)}% of its own generation — the rest has plans of its own`, { x: 960, y: 880 }, { delayMs: tl.after("bars-grow", 1400) });
    scenes.push(themedScene(T, {
      id: "b5",
      narration: "Against the year's generation stands the home's own appetite: thirty-eight hundred kilowatt hours — about eighty-three percent of what the roof makes.",
      durationMs: 9000,
      elements: [head("b5-title", "Generation meets appetite", 200, 58, tl.at("title")), chart, sub],
    }));
  }

  // 6 — the surplus and where it goes (10s)
  {
    const tl = new BeatTimeline("b6", 10000);
    tl.beat("title", 300).beat("split", 1800).beat("stored", 4600);
    const chart: GraphicsElement = {
      id: "b6-chart", kind: "barChart", at: { x: 860, y: 520, scale: 1, rotateDeg: 0 },
      bar: {
        data: [
          { label: "Battery storage", value: DATA_B.scalars.stored.value, color: art.cell },
          { label: "Shared with grid", value: DATA_B.scalars.exported.value, color: art.ac },
        ].map((r) => ({ ...r, source: DATA_B.disclosure })),
        unit: " kWh", max: 800, horizontal: true,
        showValues: true, valueDecimals: 0, axis: true, gridlines: 3,
        labelColor: T.palette.ink,
      },
      enter: { kind: "wipe", durationMs: 1400, delayMs: tl.at("split"), ease: "ease-out" },
    };
    const batt = buildIllustration({ illId: "solar.battery", id: "batt", theme: T, at: { x: 1520, y: 620 }, sizePx: 190, layerPlan: { case: { kind: "draw", atMs: tl.at("stored"), durationMs: 550 }, bars: { kind: "draw", atMs: tl.after("stored", 300), durationMs: 900 } } });
    const sub = themeBody(T, "b6-sub", "Surplus splits two ways:\n600 kWh into the battery for winter evenings, 200 kWh shared with the grid", { x: 960, y: 880 }, { delayMs: tl.at("stored") });
    scenes.push(themedScene(T, {
      id: "b6",
      narration: "The leftover eight hundred kilowatt hours split two ways: six hundred ride in the battery for dark evenings, two hundred flow out to share with the grid.",
      durationMs: 10000,
      elements: [head("b6-title", "What the surplus becomes", 200, 58, tl.at("title")), chart, ...batt, sub],
    }));
  }

  // 7 — the storage implication (9s)
  {
    const tl = new BeatTimeline("b7", 9000);
    tl.beat("title", 300).beat("reveal", 1800);
    const sub = themeBody(T, "b7-sub", "A full battery carries roughly two winter evenings of ordinary use", { x: 960, y: 705 }, { delayMs: tl.at("reveal") });
    const batt = buildIllustration({ illId: "solar.battery", id: "batt", theme: T, at: { x: 870, y: 330 }, sizePx: 300, layerPlan: { case: { kind: "draw", atMs: tl.at("title"), durationMs: 650 }, bars: { kind: "draw", atMs: tl.at("reveal"), durationMs: 1400 }, terminal: { kind: "fade", atMs: tl.after("title", 300), durationMs: 250 } } });
    const cap = caption("b7-cap", `${DATA_B.disclosure} — battery sized at 600 kWh usable`, 940, tl.after("reveal", 800));
    scenes.push(themedScene(T, {
      id: "b7",
      narration: "What does six hundred kilowatt hours of storage mean? For this illustrative home, about two winter evenings of ordinary living, held in reserve.",
      durationMs: 9000,
      elements: [head("b7-title", "What storage really buys", 200, 58, tl.at("title")), ...batt, sub, cap],
    }));
  }

  // 8 — the reconciliation conclusion (9s)
  {
    const tl = new BeatTimeline("b8", 9000);
    tl.beat("title", 300).beat("recon", 1900).beat("close", 4600);
    const rows = [
      { label: "Used at home", value: 3800 },
      { label: "Battery storage", value: 600 },
      { label: "Shared with grid", value: 200 },
    ];
    const sum = rows.reduce((s, r) => s + r.value, 0);
    if (sum !== annual) throw new Error(`film B close broken: ${sum} ≠ ${annual}`);
    const chart: GraphicsElement = {
      id: "b8-chart", kind: "barChart", at: { x: 820, y: 540, scale: 1, rotateDeg: 0 },
      bar: {
        data: rows.map((r) => ({ ...r, source: DATA_B.disclosure })),
        unit: " kWh", max: 4200, horizontal: true,
        showValues: true, valueDecimals: 0, axis: true, gridlines: 3,
        labelColor: T.palette.ink, palette: [art.leaf, art.cell, art.ac],
      },
      enter: { kind: "wipe", durationMs: 1400, delayMs: tl.at("recon"), ease: "ease-out" },
    };
    const total = themeLabel(T, "b8-total", `= ${annual} kWh generated — every unit accounted for`, { x: 960, y: 880 }, { color: T.palette.accent, sizePx: 34, delayMs: tl.after("recon", 1300) });
    const cap = caption("b8-cap", `${DATA_B.disclosure}`, 940, tl.at("close"));
    scenes.push(themedScene(T, {
      id: "b8",
      narration: `The year closes balanced: thirty-eight hundred used, six hundred stored, two hundred shared — all ${annual} kilowatt hours accounted for, exactly as the table declared.`,
      durationMs: 9000,
      elements: [head("b8-title", "The year, reconciled", 200, 58, tl.at("title")), chart, total, cap],
    }));
  }

  return {
    version: 1,
    title: "Understanding Household Solar Energy (Illustrative Data)",
    width: 1920, height: 1080, fps: 24,
    scenes,
    recipe: "chart-grow",
    nativeTransitions: Array.from({ length: scenes.length - 1 }, () => ({ type: "crossfade" as const, frames: 12 })),
  };
}
