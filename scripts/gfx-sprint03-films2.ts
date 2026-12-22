// GFX-SPRINT-03 — the benchmark film builders (WP-11), part 2:
// Film C + portrait (9:16) + square (1:1) + the unseen-subject film.
//
// Film C — "How a Letter Reaches Your Door" (ILLUSTRATED, 10 scenes, 87s):
//   the §14 sequence with the envelope as a PERSISTENT identity — the
//   ContinuityLedger records where it rests each scene and the next scene
//   receives it with matchArrival (position/scale continuity), plus
//   rotating wheels on the vehicles, sequential scan strokes, and the
//   address-scan beam. The review's film-c defects (tiny isolated art,
//   vast empty space, underdeveloped sorting/transport, weak spatial
//   continuity) are addressed at builder level: big anchored scenes,
//   connected routes, carried identity.
//
// Portrait — an independently composed 9:16 solar program (NOT a scaled
//   landscape): verticalSlots reflow, DC/AC labels beside the wires, the
//   balance pass centering the content band.
// Square — a 1:1 three-beat solar summary, composed for the square.
// Unseen — "How Rain Forms" (illustrated, 3 scenes): NEW inline assets
//   (sea, cloud-heavy, rain, mountain) authored through the same
//   illustration system to prove the engine generalizes.
import type { GraphicsDoc, GraphicsElement, GraphicsScene } from "../src/lib/ibismuh/graphics/types";
import {
  CINEMATIC, ILLUSTRATED, themeBody, themeCallout, themeCaption, themeLabel,
  themeRule, themeSection, themedScene, themeHeadline,
} from "../src/lib/ibismuh/graphics/art-direction";
import { buildIllustration, ILLUSTRATIONS, resolveAnchor } from "../src/lib/ibismuh/graphics/illustrations";
import {
  BeatTimeline, energyFlow, withTweens, matchArrivalTween, ContinuityLedger,
} from "../src/lib/ibismuh/graphics/choreography";
import { compilePathFollow } from "../src/lib/ibismuh/graphics/motion";
import { buildConnector, policyFor, titleBlock, verticalSlots } from "../src/lib/ibismuh/graphics/composition";

/** The illustration registry lookup for anchor resolution (build-time truth). */
function ill(id: string) {
  const a = ILLUSTRATIONS[id];
  if (a === undefined) throw new Error(`film builder: missing illustration "${id}"`);
  return a;
}

// ---------------------------------------------------------------------------
// FILM C — illustrated letter journey (10 scenes, 87s)
// ---------------------------------------------------------------------------

export function buildFilmC(): GraphicsDoc {
  const T = ILLUSTRATED;
  const art = T.palette.art;
  const scenes: GraphicsScene[] = [];
  /** The letter's continuity: scene → where the envelope rests. */
  const ledger = new ContinuityLedger();
  /** The envelope builder — ONE identity, re-drawn per scene from the
   *  ledger's last rest point (the §9 object-continuity law). */
  let letterAt = { x: 960, y: 800 };
  const letter = (sceneId: string, tl: BeatTimeline, at: { x: number; y: number }, sizePx: number, arriveFrom: { x: number; y: number } | null, layers: string[] = ["body", "flap", "seal"]): GraphicsElement[] => {
    const els = buildIllustration({ illId: "logistics.envelope", id: `${sceneId}-letter`, theme: T, at, sizePx, layerPlan: Object.fromEntries(layers.map((l, i) => [l, { kind: (i === 0 ? "pop" : "fade") as "pop" | "fade", atMs: tl.at("letter-in") + i * 160, durationMs: i === 0 ? 480 : 300 }])) });
    const lead = els[0];
    if (arriveFrom !== null && lead !== undefined) {
      const tw = matchArrivalTween({ from: arriveFrom, to: at, atMs: tl.at("letter-in"), durationMs: 900 });
      return els.map((e) => (e.id === lead.id ? withTweens(e, tw) : e));
    }
    return els;
  };

  // 1 — writing the letter (9s)
  {
    const tl = new BeatTimeline("c1", 9000);
    tl.beat("title", 300).beat("write", 1600).beat("letter-in", 3600);
    const P = policyFor(1920, 1080);
    const tb = titleBlock(P, "hero");
    const sheet = buildIllustration({ illId: "logistics.letter", id: "sheet", theme: T, at: { x: 780, y: 360 }, sizePx: 380, layerPlan: { sheet: { kind: "draw", atMs: tl.at("write"), durationMs: 900 }, lines: { kind: "draw", atMs: tl.after("write", 500), durationMs: 1400 }, stamp: { kind: "pop", atMs: tl.after("write", 1800), durationMs: 400 } } });
    const sub = themeBody(T, "c1-sub", "It starts with a pen, a sheet, and a few careful lines", { x: tb.subAt.x, y: tb.subAt.y }, { delayMs: tl.at("write") });
    const els: GraphicsElement[] = [themeSection(T, "c1-title", "How a Letter Reaches Your Door", { x: tb.titleAt.x, y: tb.titleAt.y }, { sizePx: 68, delayMs: tl.at("title") }), sub, ...sheet];
    const env = letter("c1", tl, letterAt, 180, null);
    ledger.settle("c1", "letter", letterAt);
    els.push(...env);
    scenes.push(themedScene(T, { id: "c1", narration: "Every journey begins at a kitchen table: a few careful lines, a signature, and the letter is ready for its travels.", durationMs: 9000, elements: els }));
  }

  // 2 — sealing the envelope (8s)
  {
    const tl = new BeatTimeline("c2", 8000);
    tl.beat("title", 300).beat("letter-in", 900).beat("seal", 2600);
    letterAt = { x: 880, y: 560 };
    const prev = ledger.previous("letter")?.at ?? null;
    const env = letter("c2", tl, letterAt, 260, prev);
    ledger.settle("c2", "letter", letterAt);
    const seal = buildIllustration({ illId: "logistics.envelope", id: "seal-focus", theme: T, at: { x: 1330, y: 470 }, sizePx: 200, layerPlan: { flap: { kind: "draw", atMs: tl.at("seal"), durationMs: 700 }, seal: { kind: "pop", atMs: tl.after("seal", 500), durationMs: 400 } } });
    const cap = themeCallout(T, "c2-cap", "Flap down, seal pressed — one parcel of words", { x: 1330, y: 360 }, resolveAnchor(ill("logistics.envelope"), "flapTip", { x: 1330, y: 470 }, 200), tl.after("seal", 800));
    scenes.push(themedScene(T, { id: "c2", narration: "The letter slides into its envelope, the flap folds down, and one press of the seal makes it official.", durationMs: 8000, elements: [themeSection(T, "c2-title", "Sealed and ready", { x: 960, y: 170 }, { sizePx: 54, delayMs: tl.at("title") }), ...env, ...seal, cap] }));
  }

  // 3 — posting at the postbox (9s)
  {
    const tl = new BeatTimeline("c3", 9000);
    tl.beat("title", 300).beat("letter-in", 900).beat("drops", 3600);
    letterAt = { x: 1000, y: 760 };
    const prev = ledger.previous("letter")?.at ?? null;
    const env = letter("c3", tl, letterAt, 190, prev, ["body", "flap"]);
    ledger.settle("c3", "letter", letterAt);
    const box = buildIllustration({ illId: "logistics.postbox", id: "box", theme: T, at: { x: 870, y: 320 }, sizePx: 400, layerPlan: { body: { kind: "draw", atMs: tl.at("title"), durationMs: 700 }, slot: { kind: "fade", atMs: tl.after("title", 400), durationMs: 250 }, legs: { kind: "draw", atMs: tl.after("title", 550), durationMs: 400 } } });
    const slot = resolveAnchor(ill("logistics.postbox"), "slot", { x: 870, y: 320 }, 400);
    const drop = energyFlow({ id: "c3-drop", route: [letterAt, { x: slot.x, y: slot.y }], color: art.envelope, dotColor: art.envelope, atMs: tl.at("drops"), drawMs: 500, travelMs: 1100, dotCount: 1, dotPx: 26, strokeWidth: 4 });
    const cap = themeCaption(T, "c3-cap", "The letter drops through the slot — collection from here", { x: 960, y: 988 }, tl.at("drops"));
    scenes.push(themedScene(T, { id: "c3", narration: "A short walk to the corner postbox, and the envelope drops through the slot into the dark below.", durationMs: 9000, elements: [themeSection(T, "c3-title", "Into the postbox", { x: 960, y: 170 }, { sizePx: 54, delayMs: tl.at("title") }), ...box, ...env, ...drop, cap] }));
  }

  // 4 — the collection van (9s)
  {
    const tl = new BeatTimeline("c4", 9000);
    tl.beat("title", 300).beat("van-rolls", 1500).beat("letter-in", 4800);
    letterAt = { x: 1180, y: 560 };
    const prev = ledger.previous("letter")?.at ?? null;
    const env = letter("c4", tl, letterAt, 150, prev, ["body", "flap"]);
    ledger.settle("c4", "letter", letterAt);
    const van = buildIllustration({ illId: "logistics.van", id: "van", theme: T, at: { x: 620, y: 430 }, sizePx: 460, layerPlan: { body: { kind: "draw", atMs: tl.at("van-rolls"), durationMs: 700 }, cab: { kind: "draw", atMs: tl.after("van-rolls", 350), durationMs: 500 }, window: { kind: "fade", atMs: tl.after("van-rolls", 700), durationMs: 250 }, wheels: { kind: "fade", atMs: tl.after("van-rolls", 500), durationMs: 250 } }, layerSpin: { wheels: { delayMs: tl.at("van-rolls"), durationMs: 3200, degPerLoop: 360, loops: 3 } } });
    const road: GraphicsElement = { id: "c4-road", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: [{ x: 200, y: 660 }, { x: 700, y: 660 }, { x: 1200, y: 660 }, { x: 1700, y: 660 }], stroke: art.road, strokeWidth: 10 }, enter: { kind: "draw", durationMs: 800, delayMs: tl.at("title"), ease: "ease-out" } };
    scenes.push(themedScene(T, { id: "c4", narration: "The collection van rolls the street, wheels turning, and lifts every envelope from the box on its route.", durationMs: 9000, elements: [themeSection(T, "c4-title", "Collection round", { x: 960, y: 170 }, { sizePx: 54, delayMs: tl.at("title") }), road, ...van, ...env] }));
  }

  // 5 — transportation across town (8s)
  {
    const tl = new BeatTimeline("c5", 8000);
    tl.beat("title", 300).beat("letter-in", 900).beat("rolls", 2200);
    letterAt = { x: 770, y: 560 };
    const prev = ledger.previous("letter")?.at ?? null;
    const env = letter("c5", tl, letterAt, 130, prev, ["body", "flap"]);
    ledger.settle("c5", "letter", letterAt);
    const truck = buildIllustration({ illId: "logistics.truck", id: "truck", theme: T, at: { x: 620, y: 380 }, sizePx: 520, layerPlan: { container: { kind: "draw", atMs: tl.at("rolls"), durationMs: 700 }, cab: { kind: "draw", atMs: tl.after("rolls", 300), durationMs: 500 }, wheels: { kind: "fade", atMs: tl.after("rolls", 450), durationMs: 250 }, window: { kind: "fade", atMs: tl.after("rolls", 550), durationMs: 250 } }, layerSpin: { wheels: { delayMs: tl.at("rolls"), durationMs: 2600, degPerLoop: 360, loops: 3 } } });
    const roadPts = [{ x: 150, y: 640 }, { x: 620, y: 640 }, { x: 900, y: 560 }, { x: 1450, y: 560 }, { x: 1780, y: 600 }];
    const road: GraphicsElement = { id: "c5-road", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: roadPts, stroke: art.road, strokeWidth: 10 }, enter: { kind: "draw", durationMs: 900, delayMs: tl.at("title"), ease: "ease-out" } };
    scenes.push(themedScene(T, { id: "c5", narration: "Then the road: the truck takes the ring route across town, the letter riding safe in its container.", durationMs: 8000, elements: [themeSection(T, "c5-title", "Across town", { x: 960, y: 170 }, { sizePx: 54, delayMs: tl.at("title") }), road, ...truck, ...env] }));
  }

  // 6 — arrival at the sorting facility (8s)
  {
    const tl = new BeatTimeline("c6", 8000);
    tl.beat("title", 300).beat("letter-in", 1000).beat("into-works", 3800);
    letterAt = { x: 700, y: 640 };
    const prev = ledger.previous("letter")?.at ?? null;
    const env = letter("c6", tl, letterAt, 140, prev, ["body", "flap"]);
    ledger.settle("c6", "letter", letterAt);
    const wh = buildIllustration({ illId: "logistics.warehouse", id: "wh", theme: T, at: { x: 960, y: 220 }, sizePx: 560, layerPlan: { walls: { kind: "draw", atMs: tl.at("title"), durationMs: 800 }, door: { kind: "fade", atMs: tl.after("title", 400), durationMs: 300 }, doorSlats: { kind: "fade", atMs: tl.after("title", 600), durationMs: 300 }, sign: { kind: "pop", atMs: tl.after("title", 800), durationMs: 300 } } });
    const door = resolveAnchor(ill("logistics.warehouse"), "door", { x: 960, y: 220 }, 560);
    const inGo = energyFlow({ id: "c6-in", route: [letterAt, door], color: art.envelope, dotColor: art.envelope, atMs: tl.at("into-works"), drawMs: 400, travelMs: 1300, dotCount: 1, dotPx: 24, strokeWidth: 4 });
    const cap = themeCaption(T, "c6-cap", "Inside, the sorting works never stop moving", { x: 960, y: 940 }, tl.at("into-works"));
    scenes.push(themedScene(T, { id: "c6", narration: "The truck swings into the sorting facility, and the letter passes through the big doors into the works.", durationMs: 8000, elements: [themeSection(T, "c6-title", "The sorting facility", { x: 960, y: 150 }, { sizePx: 54, delayMs: tl.at("title") }), ...wh, ...env, ...inGo, cap] }));
  }

  // 7 — the conveyor run (9s): the envelope ITSELF rides the belt (arrival
  // tween + path-follow tween compose sequentially on the shared dx/dy
  // channels — the §8 continuity + §5 choreography laws in one element).
  {
    const tl = new BeatTimeline("c7", 9000);
    tl.beat("title", 300).beat("letter-in", 900).beat("belt-moves", 2400);
    // The drawn belt line sits at y ≈ 868 in scene units (14.5/24 of the
    // 940px box, from the belt's top at 300); the envelope rides 55px above it.
    letterAt = { x: 640, y: 812 };
    const beltRoute = [{ x: 640, y: 812 }, { x: 1380, y: 812 }];
    const prev = ledger.previous("letter")?.at ?? null;
    const env = letter("c7", tl, letterAt, 110, prev, ["body", "flap"]);
    ledger.settle("c7", "letter", beltRoute[1]);
    // The ride: the GROUP carries the path-follow tween (after the arrival
    // tween's window closes — the additive channel fold composes them).
    const envLead = env[0];
    const riding = env.map((e) => (envLead !== undefined && e.id === envLead.id
      ? withTweens(e, compilePathFollow({ points: beltRoute, delayMs: tl.after("belt-moves", 300), durationMs: 2600, ease: "linear" }))
      : e));
    const conveyor = buildIllustration({ illId: "logistics.conveyor", id: "belt", theme: T, at: { x: 560, y: 300 }, sizePx: 940, layerPlan: { belt: { kind: "draw", atMs: tl.at("belt-moves"), durationMs: 900 }, rollers: { kind: "fade", atMs: tl.after("belt-moves", 500), durationMs: 400 }, legs: { kind: "fade", atMs: tl.after("belt-moves", 300), durationMs: 400 } } });
    const cap = themeCaption(T, "c7-cap", "Belt by belt — the letter rides toward the scanner", { x: 960, y: 330 }, tl.at("belt-moves"));
    scenes.push(themedScene(T, { id: "c7", narration: "Inside, the conveyor takes over: the envelope lands on the belt and rides it toward the scanner lane.", durationMs: 9000, elements: [themeSection(T, "c7-title", "The conveyor run", { x: 960, y: 170 }, { sizePx: 54, delayMs: tl.at("title") }), ...conveyor, ...riding, cap] }));
  }

  // 8 — the address scan + route selection (9s)
  {
    const tl = new BeatTimeline("c8", 9000);
    tl.beat("title", 300).beat("letter-in", 900).beat("scan", 2600).beat("routed", 5200);
    letterAt = { x: 960, y: 470 };
    const prev = ledger.previous("letter")?.at ?? null;
    const env = letter("c8", tl, letterAt, 130, prev, ["body", "flap"]);
    ledger.settle("c8", "letter", letterAt);
    const sorter = buildIllustration({ illId: "logistics.sorter", id: "sorter", theme: T, at: { x: 780, y: 300 }, sizePx: 420, layerPlan: { body: { kind: "draw", atMs: tl.at("title"), durationMs: 700 }, intake: { kind: "fade", atMs: tl.after("title", 350), durationMs: 250 }, routes: { kind: "draw", atMs: tl.at("routed"), durationMs: 700 }, binA: { kind: "pop", atMs: tl.after("routed", 400), durationMs: 300 }, binB: { kind: "pop", atMs: tl.after("routed", 550), durationMs: 300 }, scanner: { kind: "pop", atMs: tl.at("scan"), durationMs: 350 } } });
    const scanner = buildIllustration({ illId: "logistics.scanner", id: "scan", theme: T, at: { x: 1245, y: 330 }, sizePx: 180, layerPlan: { body: { kind: "draw", atMs: tl.at("scan"), durationMs: 400 }, beam: { kind: "fade", atMs: tl.after("scan", 200), durationMs: 900 }, grip: { kind: "fade", atMs: tl.after("scan", 300), durationMs: 250 } } });
    const cap = themeCallout(T, "c8-cap", "The address is read; the route is chosen", { x: 1240, y: 780 }, letterAt, tl.after("scan", 900));
    scenes.push(themedScene(T, { id: "c8", narration: "Under the scanner the barcode answers: which van, which street, which door. The machine routes the letter in an instant.", durationMs: 9000, elements: [themeSection(T, "c8-title", "Scan and route", { x: 960, y: 150 }, { sizePx: 54, delayMs: tl.at("title") }), ...sorter, ...scanner, ...env, cap] }));
  }

  // 9 — the delivery van journey (9s)
  {
    const tl = new BeatTimeline("c9", 9000);
    tl.beat("title", 300).beat("letter-in", 1000).beat("rolls", 2400);
    letterAt = { x: 1480, y: 470 };
    const prev = ledger.previous("letter")?.at ?? null;
    const env = letter("c9", tl, letterAt, 130, prev, ["body", "flap"]);
    ledger.settle("c9", "letter", letterAt);
    const truck = buildIllustration({ illId: "logistics.truck", id: "truck", theme: T, at: { x: 620, y: 360 }, sizePx: 500, layerPlan: { container: { kind: "draw", atMs: tl.at("rolls"), durationMs: 650 }, cab: { kind: "draw", atMs: tl.after("rolls", 300), durationMs: 450 }, wheels: { kind: "fade", atMs: tl.after("rolls", 400), durationMs: 250 }, window: { kind: "fade", atMs: tl.after("rolls", 500), durationMs: 250 } }, layerSpin: { wheels: { delayMs: tl.at("rolls"), durationMs: 2800, degPerLoop: 360, loops: 3 } } });
    const roadPts = [{ x: 130, y: 600 }, { x: 700, y: 600 }, { x: 1100, y: 520 }, { x: 1600, y: 520 }];
    const road: GraphicsElement = { id: "c9-road", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: roadPts, stroke: art.road, strokeWidth: 10 }, enter: { kind: "draw", durationMs: 900, delayMs: tl.at("title"), ease: "ease-out" } };
    const houses = buildIllustration({ illId: "logistics.houses", id: "row", theme: T, at: { x: 1380, y: 620 }, sizePx: 300, layerPlan: { houseA: { kind: "draw", atMs: tl.after("rolls", 800), durationMs: 500 }, houseB: { kind: "draw", atMs: tl.after("rolls", 1000), durationMs: 500 } } });
    scenes.push(themedScene(T, { id: "c9", narration: "The delivery van threads the residential streets, wheels rolling, houses rising on both sides — the route narrows to one door.", durationMs: 9000, elements: [themeSection(T, "c9-title", "The delivery round", { x: 960, y: 160 }, { sizePx: 54, delayMs: tl.at("title") }), road, ...truck, ...houses, ...env] }));
  }

  // 10 — the doorstep delivery (9s)
  {
    const tl = new BeatTimeline("c10", 9000);
    tl.beat("title", 300).beat("letter-in", 900).beat("lands", 3400);
    letterAt = { x: 925, y: 595 };
    const prev = ledger.previous("letter")?.at ?? null;
    const env = letter("c10", tl, letterAt, 130, prev);
    const dest = buildIllustration({ illId: "logistics.destination", id: "dest", theme: T, at: { x: 780, y: 300 }, sizePx: 420, layerPlan: { doorframe: { kind: "draw", atMs: tl.at("title"), durationMs: 800 }, step: { kind: "fade", atMs: tl.after("title", 400), durationMs: 250 }, mat: { kind: "fade", atMs: tl.after("title", 550), durationMs: 250 }, flag: { kind: "pop", atMs: tl.at("lands"), durationMs: 400 } } });
    const step = resolveAnchor(ill("logistics.destination"), "doorstep", { x: 780, y: 300 }, 420);
    const land = energyFlow({ id: "c10-land", route: [letterAt, { x: step.x + 90, y: step.y - 10 }], color: art.envelope, dotColor: art.envelope, atMs: tl.at("lands"), drawMs: 300, travelMs: 800, dotCount: 0, dotPx: 1, strokeWidth: 0 });
    const cap = themeCaption(T, "c10-cap", "The route's end is the door's threshold — sealed, scanned, sorted, delivered", { x: 960, y: 940 }, tl.at("lands"));
    scenes.push(themedScene(T, { id: "c10", narration: "One last step: the envelope lands on the mat, flag up. The letter that left a kitchen table reaches a doorstep — the same object, door to door.", durationMs: 9000, elements: [themeSection(T, "c10-title", "The doorstep", { x: 960, y: 160 }, { sizePx: 54, delayMs: tl.at("title") }), ...dest, ...env, ...land.slice(0, 1), cap] }));
  }

  return {
    version: 1,
    title: "How a Letter Reaches Your Door",
    width: 1920, height: 1080, fps: 24,
    scenes,
    recipe: "process-steps",
    nativeTransitions: Array.from({ length: scenes.length - 1 }, () => ({ type: "wiperight" as const, frames: 12 })),
  };
}

// ---------------------------------------------------------------------------
// PORTRAIT — an independently composed 9:16 solar program (3 scenes, 21s)
// ---------------------------------------------------------------------------

export function buildFilmPortrait(): GraphicsDoc {
  const T = ILLUSTRATED;
  const art = T.palette.art;
  const P = policyFor(1080, 1920);
  const slots = verticalSlots(P, 4, 30);
  const scenes: GraphicsScene[] = [];
  const dims = { width: 1080, height: 1920 };

  // 1 — the vertical system (9s): sun → panel → inverter → house, top to
  // bottom, labels BESIDE the wires (the §7 reflow law — never a scaled
  // landscape canvas).
  {
    const tl = new BeatTimeline("p1", 9000);
    tl.beat("title", 300).beat("sun", 1200).beat("panel", 2400).beat("inv", 4400).beat("home", 6300);
    const s0 = slots[0], s1 = slots[1], s2 = slots[2], s3 = slots[3];
    if (s0 === undefined || s1 === undefined || s2 === undefined || s3 === undefined) throw new Error("portrait slots missing");
    const sun = buildIllustration({ illId: "solar.sun", id: "sun", theme: T, at: { x: s0.x - 90, y: s0.y - 80 }, sizePx: 180, layerPlan: { core: { kind: "pop", atMs: tl.at("sun") }, rays: { kind: "fade", atMs: tl.after("sun", 220), durationMs: 600 } } });
    const panel = buildIllustration({ illId: "solar.panel", id: "panel", theme: T, at: { x: s1.x - 140, y: s1.y - 112 }, sizePx: 280, layerPlan: { frame: { kind: "draw", atMs: tl.at("panel"), durationMs: 650 }, cells: { kind: "draw", atMs: tl.after("panel", 300), durationMs: 700 } } });
    const inv = buildIllustration({ illId: "solar.inverter", id: "inv", theme: T, at: { x: s2.x - 90, y: s2.y - 95 }, sizePx: 190, layerPlan: { body: { kind: "draw", atMs: tl.at("inv"), durationMs: 550 }, display: { kind: "fade", atMs: tl.after("inv", 320), durationMs: 250 }, acWave: { kind: "draw", atMs: tl.after("inv", 450), durationMs: 500 } } });
    const house = buildIllustration({ illId: "solar.house", id: "house", theme: T, at: { x: s3.x - 110, y: s3.y - 110 }, sizePx: 220, layerPlan: { walls: { kind: "draw", atMs: tl.at("home"), durationMs: 600 }, roof: { kind: "draw", atMs: tl.after("home", 300), durationMs: 450 }, window: { kind: "pop", atMs: tl.after("home", 700), durationMs: 400 } } });
    const sunDown = resolveAnchor(ill("solar.sun"), "rayDown", { x: s0.x - 90, y: s0.y - 80 }, 180);
    const panelTop = resolveAnchor(ill("solar.panel"), "top", { x: s1.x - 140, y: s1.y - 112 }, 280);
    const panelRight = resolveAnchor(ill("solar.panel"), "right", { x: s1.x - 140, y: s1.y - 112 }, 280);
    const invDc = resolveAnchor(ill("solar.inverter"), "dcIn", { x: s2.x - 90, y: s2.y - 95 }, 190);
    const invAc = resolveAnchor(ill("solar.inverter"), "acOut", { x: s2.x - 90, y: s2.y - 95 }, 190);
    const houseL = resolveAnchor(ill("solar.house"), "left", { x: s3.x - 110, y: s3.y - 110 }, 220);
    const light = energyFlow({ id: "p-light", route: [sunDown, panelTop], color: art.sun, dotColor: art.sun, atMs: tl.after("sun", 500), drawMs: 700, travelMs: 900, dotCount: 2, dotPx: 20, strokeWidth: 5 });
    const dcWire = buildConnector({ id: "p-dc", from: panelRight, to: invDc, color: art.dc, width: 5, atMs: tl.after("panel", 900), drawMs: 600, arrow: true, style: "elbowV" });
    const acWire = buildConnector({ id: "p-ac", from: invAc, to: houseL, color: art.ac, width: 5, atMs: tl.after("inv", 800), drawMs: 600, arrow: true, style: "elbowV" });
    const lblDc = themeLabel(T, "p-lbl-dc", "DC", { x: panelRight.x + 80, y: invDc.y - 130 }, { color: art.dc, sizePx: 30, delayMs: tl.after("panel", 1300) });
    const lblAc = themeLabel(T, "p-lbl-ac", "AC", { x: houseL.x - 128, y: (invAc.y + houseL.y) / 2 - 30 }, { color: art.ac, sizePx: 30, delayMs: tl.after("inv", 1200) });
    const title = themeSection(T, "p1-title", "Solar, top to bottom", { x: P.w / 2, y: 190 }, { sizePx: 56, delayMs: tl.at("title") });
    const cap = themeCaption(T, "p1-cap", "Sunlight in, electricity out — every step labelled beside its wire", { x: P.w / 2, y: 1780 }, { delayMs: tl.after("home", 900) });
    scenes.push(themedScene(T, { id: "p1", narration: "A narrow board tells the same solar story top to bottom: light falls, the panel catches it, the inverter translates, the home lights up.", durationMs: 9000, elements: [title, ...sun, ...panel, ...inv, ...house, ...light, ...dcWire, ...acWire, lblDc, lblAc, cap] }, dims));
  }

  // 2 — the day's balance (portrait numbers, 7s)
  {
    const tl = new BeatTimeline("p2", 7000);
    tl.beat("title", 300).beat("count", 1400);
    const counter: GraphicsElement = {
      id: "p2-count", kind: "counter", at: { x: P.w / 2, y: 760, scale: 1, rotateDeg: 0 },
      counter: { from: 0, to: 5.0, unit: " kWh", decimals: 1, sizePx: 108, color: T.palette.ink, source: "Illustrative example values for one sunny day" },
      enter: { kind: "count", durationMs: 1600, delayMs: tl.at("count"), ease: "linear" },
    };
    const sub = themeBody(T, "p2-sub", "one roof, one sunny day: 3.1 used, 1.2 stored, 0.7 shared", { x: P.w / 2, y: 920 }, { sizePx: 30, delayMs: tl.after("count", 1400) });
    const batt = buildIllustration({ illId: "solar.battery", id: "batt", theme: T, at: { x: P.w / 2 - 90, y: 1090 }, sizePx: 180, layerPlan: { case: { kind: "draw", atMs: tl.after("count", 1700), durationMs: 500 }, bars: { kind: "draw", atMs: tl.after("count", 2000), durationMs: 900 } } });
    const title = themeSection(T, "p2-title", "The day's balance", { x: P.w / 2, y: 480 }, { sizePx: 50, delayMs: tl.at("title") });
    const cap = themeCaption(T, "p2-cap", "Illustrative example values", { x: P.w / 2, y: 1780 }, { delayMs: tl.after("count", 2400) });
    scenes.push(themedScene(T, { id: "p2", narration: "The narrow board carries numbers just as well: five units made, and the balance told in one line.", durationMs: 7000, elements: [title, counter, sub, ...batt, cap] }, dims));
  }

  // 3 — the closer (5s)
  {
    const tl = new BeatTimeline("p3", 5000);
    tl.beat("title", 300);
    const head = themeHeadline(T, "p3-head", "Daylight,\nworking for you", { x: P.w / 2, y: 900 }, { sizePx: 72, delayMs: tl.at("title") });
    const rule = themeRule(T, "p3-rule", { x: P.w / 2, y: 1080 }, 260, undefined, tl.after("title", 400));
    const cap = themeCaption(T, "p3-cap", "Illustrative example values", { x: P.w / 2, y: 1180 }, { delayMs: tl.after("title", 700) });
    scenes.push(themedScene(T, { id: "p3", narration: "From the first ray to the lit window, one connected story — composed for the phone in your hand.", durationMs: 5000, elements: [head, rule, cap] }, dims));
  }

  return {
    version: 1,
    title: "Solar Energy — 9:16 Portrait Program",
    width: 1080, height: 1920, fps: 24,
    scenes,
    recipe: "process-steps",
    nativeTransitions: [{ type: "crossfade", frames: 12 }, { type: "crossfade", frames: 12 }],
  };
}

// ---------------------------------------------------------------------------
// SQUARE — a 1:1 three-beat solar summary (2 scenes, 14s)
// ---------------------------------------------------------------------------

export function buildFilmSquare(): GraphicsDoc {
  const T = CINEMATIC;
  const art = T.palette.art;
  const P = policyFor(1080, 1080);
  const dims = { width: 1080, height: 1080 };
  const scenes: GraphicsScene[] = [];

  // 1 — the compact system diagram (8s)
  {
    const tl = new BeatTimeline("q1", 8000);
    tl.beat("title", 300).beat("cast", 1200).beat("wires", 3400);
    const sun = buildIllustration({ illId: "solar.sun", id: "sun", theme: T, at: { x: 120, y: 300 }, sizePx: 160, layerPlan: { core: { kind: "pop", atMs: tl.at("cast") }, rays: { kind: "fade", atMs: tl.after("cast", 200), durationMs: 500 } } });
    const panel = buildIllustration({ illId: "solar.panel", id: "panel", theme: T, at: { x: 420, y: 300 }, sizePx: 230, layerPlan: { frame: { kind: "draw", atMs: tl.after("cast", 300), durationMs: 550 }, cells: { kind: "draw", atMs: tl.after("cast", 550), durationMs: 650 } } });
    const inv = buildIllustration({ illId: "solar.inverter", id: "inv", theme: T, at: { x: 700, y: 330 }, sizePx: 170, layerPlan: { body: { kind: "draw", atMs: tl.after("cast", 800), durationMs: 500 }, display: { kind: "fade", atMs: tl.after("cast", 1050), durationMs: 220 } } });
    const house = buildIllustration({ illId: "solar.house", id: "house", theme: T, at: { x: 690, y: 560 }, sizePx: 200, layerPlan: { walls: { kind: "draw", atMs: tl.after("cast", 1300), durationMs: 550 }, roof: { kind: "draw", atMs: tl.after("cast", 1550), durationMs: 400 } } });
    const batt = buildIllustration({ illId: "solar.battery", id: "batt", theme: T, at: { x: 400, y: 580 }, sizePx: 170, layerPlan: { case: { kind: "draw", atMs: tl.after("cast", 1800), durationMs: 450 }, bars: { kind: "draw", atMs: tl.after("cast", 2050), durationMs: 700 } } });
    const panelR = resolveAnchor(ill("solar.panel"), "right", { x: 420, y: 300 }, 230);
    const invDc = resolveAnchor(ill("solar.inverter"), "dcIn", { x: 700, y: 330 }, 170);
    const invB = resolveAnchor(ill("solar.inverter"), "center", { x: 700, y: 330 }, 170);
    const battT = resolveAnchor(ill("solar.battery"), "terminal", { x: 400, y: 580 }, 170);
    const houseT = resolveAnchor(ill("solar.house"), "roofTop", { x: 690, y: 560 }, 200);
    const sunR = resolveAnchor(ill("solar.sun"), "rayDown", { x: 120, y: 300 }, 160);
    const panelT = resolveAnchor(ill("solar.panel"), "top", { x: 420, y: 300 }, 230);
    const w1 = buildConnector({ id: "q-dc", from: panelR, to: invDc, color: art.dc, width: 4, atMs: tl.at("wires"), drawMs: 500, arrow: true });
    const w2 = buildConnector({ id: "q-batt", from: { x: invB.x - 60, y: invB.y + 60 }, to: battT, color: art.ac, width: 4, atMs: tl.after("wires", 300), drawMs: 500 });
    const w3 = buildConnector({ id: "q-home", from: { x: invB.x + 40, y: invB.y + 80 }, to: houseT, color: art.ac, width: 4, atMs: tl.after("wires", 600), drawMs: 500, arrow: true });
    const light = energyFlow({ id: "q-light", route: [sunR, panelT], color: art.sun, dotColor: art.sun, atMs: tl.after("wires", 900), drawMs: 500, travelMs: 800, dotCount: 2, dotPx: 18, strokeWidth: 4 });
    const title = themeSection(T, "q1-title", "One roof, one loop", { x: P.w / 2, y: 150 }, { sizePx: 50, delayMs: tl.at("title") });
    const cap = themeCaption(T, "q1-cap", "Sunlight in, power out — illustrative example values", { x: P.w / 2, y: 1010 }, { delayMs: tl.after("wires", 1100) });
    scenes.push(themedScene(T, { id: "q1", narration: "The square board keeps the whole loop readable: sun, panel, inverter, battery, home — one glance, one story.", durationMs: 8000, elements: [title, ...sun, ...panel, ...inv, ...house, ...batt, ...w1, ...w2, ...w3, ...light, cap] }, dims));
  }

  // 2 — the takeaway (6s)
  {
    const tl = new BeatTimeline("q2", 6000);
    tl.beat("title", 300);
    const head = themeHeadline(T, "q2-head", "Daylight in,\npower out", { x: P.w / 2, y: 460 }, { sizePx: 68, delayMs: tl.at("title") });
    const rule = themeRule(T, "q2-rule", { x: P.w / 2, y: 620 }, 240, undefined, tl.after("title", 400));
    const cap = themeCaption(T, "q2-cap", "Illustrative example values", { x: P.w / 2, y: 720 }, { delayMs: tl.after("title", 700) });
    scenes.push(themedScene(T, { id: "q2", narration: "Composed for the square: the takeaway that fits anywhere.", durationMs: 6000, elements: [head, rule, cap] }, dims));
  }

  return {
    version: 1,
    title: "Solar Energy — 1:1 Square Program",
    width: 1080, height: 1080, fps: 24,
    scenes,
    recipe: "process-steps",
    nativeTransitions: [{ type: "crossfade", frames: 12 }],
  };
}

// ---------------------------------------------------------------------------
// UNSEEN SUBJECT — "How Rain Forms" (illustrated, 3 scenes, 22s)
//   New inline assets authored through the SAME illustration system —
//   the proof that the engine generalizes beyond the benchmark casts.
// ---------------------------------------------------------------------------

function inlineLayer(id: string, at: { x: number; y: number }, sizePx: number, paths: string[], color: string, fill?: string, strokeWidth = 1.8, kind: "draw" | "fade" | "pop" = "draw", delayMs = 0, durationMs = 700): GraphicsElement {
  return {
    id, kind: "icon", at: { x: at.x, y: at.y, scale: 1, rotateDeg: 0 },
    icon: { paths, color, ...(fill !== undefined ? { fill } : {}), strokeWidth, sizePx },
    enter: { kind, durationMs, delayMs, ease: kind === "pop" ? "pop" : "ease-out" },
  };
}

export function buildFilmRain(): GraphicsDoc {
  const T = ILLUSTRATED;
  const art = T.palette.art;
  const scenes: GraphicsScene[] = [];

  // 1 — the sea warms (8s)
  {
    const tl = new BeatTimeline("r1", 8000);
    tl.beat("title", 300).beat("sun-up", 1400).beat("vapor", 3200);
    const sea = inlineLayer("r1-sea", { x: 460, y: 700 }, 1000, ["M 1 6 C 4 4.6, 7 7.4, 10 6 S 16 4.6, 19 6 L 23 6 L 23 23 L 1 23 Z"], art.sky, art.sky, 1.6, "draw", tl.at("title"), 900);
    const sun = buildIllustration({ illId: "solar.sun", id: "r1-sun", theme: T, at: { x: 240, y: 160 }, sizePx: 210, layerPlan: { core: { kind: "pop", atMs: tl.at("sun-up") }, rays: { kind: "fade", atMs: tl.after("sun-up", 220), durationMs: 600 } } });
    const waveTops: GraphicsElement = { id: "r1-waves", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: [{ x: 480, y: 760 }, { x: 700, y: 730 }, { x: 920, y: 762 }, { x: 1140, y: 730 }, { x: 1360, y: 760 }], stroke: art.panel, strokeWidth: 4 }, enter: { kind: "draw", durationMs: 900, delayMs: tl.after("sun-up", 300), ease: "ease-out" } };
    const vapor = energyFlow({ id: "r1-vapor", route: [{ x: 760, y: 720 }, { x: 820, y: 560 }, { x: 900, y: 420 }], color: art.paper, dotColor: art.paper, atMs: tl.at("vapor"), drawMs: 800, travelMs: 1600, dotCount: 3, dotPx: 22, strokeWidth: 5 });
    const cap = themeCaption(T, "r1-cap", "Warm water, rising vapor — the sky's first step", { x: 960, y: 950 }, tl.at("vapor"));
    scenes.push(themedScene(T, { id: "r1", narration: "Rain begins at the sea: the sun warms the surface, and water rises as invisible vapor.", durationMs: 8000, elements: [themeSection(T, "r1-title", "Where rain begins", { x: 960, y: 160 }, { sizePx: 56, delayMs: tl.at("title") }), sea, ...sun, waveTops, ...vapor, cap] }));
  }

  // 2 — the cloud grows heavy (7s)
  {
    const tl = new BeatTimeline("r2", 7000);
    tl.beat("title", 300).beat("cloud-grows", 1300).beat("heavy", 3600);
    const cloud = inlineLayer("r2-cloud", { x: 700, y: 300 }, 520, ["M 6 17 A 4 4 0 0 1 6.6 9.06 A 5 5 0 0 1 16.2 7.7 A 3.8 3.8 0 0 1 17.6 17 Z"], art.machine, art.paper, 1.8, "draw", tl.at("cloud-grows"), 900);
    const cloud2 = inlineLayer("r2-cloud2", { x: 1250, y: 390 }, 340, ["M 6 17 A 4 4 0 0 1 6.6 9.06 A 5 5 0 0 1 16.2 7.7 A 3.8 3.8 0 0 1 17.6 17 Z"], art.machine, art.paper, 1.8, "draw", tl.after("cloud-grows", 400), 700);
    const droplets: GraphicsElement = { id: "r2-drops", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: [{ x: 860, y: 480 }, { x: 860, y: 520 }, { x: 940, y: 460 }, { x: 940, y: 505 }, { x: 1020, y: 470 }, { x: 1020, y: 520 }], stroke: art.dc, strokeWidth: 5 }, enter: { kind: "draw", durationMs: 1000, delayMs: tl.at("heavy"), ease: "ease-out" } };
    const cap = themeCaption(T, "r2-cap", "Droplets merge until the cloud can hold no more", { x: 960, y: 950 }, tl.at("heavy"));
    scenes.push(themedScene(T, { id: "r2", narration: "High above, the vapor gathers into clouds. Droplets merge, the cloud grows heavy, and gravity starts to win.", durationMs: 7000, elements: [themeSection(T, "r2-title", "The cloud grows heavy", { x: 960, y: 160 }, { sizePx: 56, delayMs: tl.at("title") }), cloud, cloud2, droplets, cap] }));
  }

  // 3 — the rain falls to the mountains and returns (7s)
  {
    const tl = new BeatTimeline("r3", 7000);
    tl.beat("title", 300).beat("rain-falls", 1300).beat("returns", 3600);
    const mountain = inlineLayer("r3-mtn", { x: 560, y: 520 }, 800, ["M 1 22 L 8 6 L 13 14 L 17 8 L 23 22 Z"], art.house, art.ground, 1.8, "draw", tl.at("rain-falls"), 900);
    const rain: GraphicsElement = { id: "r3-rain", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: [{ x: 760, y: 300 }, { x: 740, y: 420 }, { x: 880, y: 280 }, { x: 860, y: 400 }, { x: 1000, y: 260 }, { x: 980, y: 380 }, { x: 1120, y: 240 }, { x: 1100, y: 360 }], stroke: art.dc, strokeWidth: 5 }, enter: { kind: "draw", durationMs: 1200, delayMs: tl.at("rain-falls"), ease: "ease-out" } };
    const river = energyFlow({ id: "r3-river", route: [{ x: 900, y: 620 }, { x: 700, y: 700 }, { x: 500, y: 730 }], color: art.cell, dotColor: art.cell, atMs: tl.at("returns"), drawMs: 700, travelMs: 1200, dotCount: 2, dotPx: 20, strokeWidth: 5 });
    const cap = themeCaption(T, "r3-cap", "Rain feeds rivers; rivers feed the sea — the loop closes", { x: 960, y: 950 }, tl.at("returns"));
    scenes.push(themedScene(T, { id: "r3", narration: "Then the fall: rain lands on mountains, rivers carry it back to the sea, and the loop that feeds every home begins again.", durationMs: 7000, elements: [themeSection(T, "r3-title", "The fall and the return", { x: 960, y: 160 }, { sizePx: 56, delayMs: tl.at("title") }), mountain, rain, ...river, cap] }));
  }

  return {
    version: 1,
    title: "How Rain Forms (the same engine, a new subject)",
    width: 1920, height: 1080, fps: 24,
    scenes,
    recipe: "process-steps",
    nativeTransitions: [{ type: "crossfade", frames: 12 }, { type: "crossfade", frames: 12 }],
  };
}
