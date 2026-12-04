// WB-P2-0 — the corpus-matched benchmark: one scene per reference class.
//
// docs/design/wb-p2-competitive-standard.md §4: the blind gate must judge
// the SAME classes the operator's reference corpus shows — boardroom,
// machine-metaphor, network-diagram, character-conversation, sketch-family,
// character-emotion — so the before/after of every P2 slice is measured on
// the corpus's own register instead of a proxy. This module authors those
// six scenes on TODAY's built-in library (the S64 benchmark set + the
// S-PAK/S-PAK-2 packs): the baseline scores the library that ships now,
// and the honest FAILs are the before picture the P2-C/P2-D supply slices
// move. The module is PURE and deterministic — two builds of the same
// aspect are byte-identical (the unit battery pins it), which is what
// makes the recorded frame hashes comparable across slices.
//
// The layout model mirrors the frozen W1 harness exactly
// (benchmark-scenarios.ts): each scene authored TWICE in two fixed design
// spaces — landscape 1600×900 (16:9 and 1:1), portrait 900×1600 (9:16) —
// with a pure fit transform onto the render canvas. Assets + narration +
// durations are identical across aspects; only the layout adapts.
//
// Audio honesty (the s64 precedent): the baseline runs SILENT — explicit
// durationMs per scene keeps the clock deterministic without a TTS
// dependency. Narration text rides the doc for the rubric's
// alignment/comprehension reads.
//
// THE HONESTY LAW OF THIS MODULE: P2_HONEST_GAP records, per scene, the
// supply the corpus class demands that the library does not carry. The
// unit battery pins both the annotations' presence AND the absence itself
// (a word-boundary scan of the loaded library for person/figure/furniture/
// connector supply) — so the before-receipt's gap claims are structural
// facts about the tree, not reviewer vibes. When P2-C/P2-D land their
// packs, the absence pins go red BY DESIGN and the slice rewrites them
// with the new supply named.

import type { WhiteboardProject, WhiteboardScene } from "./storyboard";

// ---------------------------------------------------------------------------
// The house aspects (the W1 set, re-declared here so this module stays
// self-contained and the frozen W1 module is not touched).
// ---------------------------------------------------------------------------

export const P2_ASPECTS = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
} as const;

export type P2AspectId = keyof typeof P2_ASPECTS;

export const P2_ASPECT_IDS: P2AspectId[] = ["16:9", "9:16", "1:1"];

export const P2_FPS = 24;

// The two fixed design spaces (the W1 model).
const DESIGN_LANDSCAPE = { w: 1600, h: 900 };
const DESIGN_PORTRAIT = { w: 900, h: 1600 };

// ---------------------------------------------------------------------------
// The six frozen corpus classes, in render order — the reference corpus's
// own register (wb-p2-competitive-standard.md §4).
// ---------------------------------------------------------------------------

export const P2_SCENE_IDS = [
  "p2-boardroom",
  "p2-machine",
  "p2-network",
  "p2-conversation",
  "p2-family",
  "p2-emotion",
] as const;

export type P2SceneId = (typeof P2_SCENE_IDS)[number];

/** Scene id → corpus class label (the receipt's row labels). */
export const P2_SCENE_CLASS: Record<P2SceneId, string> = {
  "p2-boardroom": "boardroom",
  "p2-machine": "machine-metaphor",
  "p2-network": "network-diagram",
  "p2-conversation": "character-conversation",
  "p2-family": "sketch-family",
  "p2-emotion": "character-emotion",
};

/** What each corpus class DEMANDS of the engine (one line, the receipt's
 *  demand column — the gap table's source of truth for the class). */
export const P2_CORPUS_DEMAND: Record<P2SceneId, string> = {
  "p2-boardroom":
    "A presenter at a board, an audience of figures, a shared decision — environment furniture (L1/L3) and people (L2) around one accent number.",
  "p2-machine":
    "A drawn machine that takes inputs and produces outputs — DIEGETIC counters drawn as part of the machine (L10), not overlaid captions.",
  "p2-network":
    "Nodes, labeled connections, one highlighted path — elbow connectors, dashed group boxes, medallion avatars (L10).",
  "p2-conversation":
    "Two figures at talking distance with speech between them — human characters first (L2), the speech drawn second.",
  "p2-family":
    "Figures of different heights, hands joined, the house behind them — people (L2) composed WITH environment (L3) on one ground line.",
  "p2-emotion":
    "A figure caught mid-feeling: sweat drops, exclamation ticks, a drawn speech bubble (L12) ATTACHED to a character.",
};

/** What today's library CANNOT supply for the class (the honest gap, one
 *  line per scene — the before-receipt's FAIL column, pinned as data). */
export const P2_HONEST_GAP: Record<P2SceneId, string> = {
  "p2-boardroom":
    "The room kit exists (WB-P2-D: desk, chair, shelf, plant, ground line); the audience ENSEMBLE (a composed meeting) does not — one presenter, no crowd.",
  "p2-machine":
    "The diegetic counter exists (WB-P2-D: counter-display); wiring it to the machine's OWN data does not — the counter counts only what its author writes, never the drawn process itself.",
  "p2-network":
    "The diagram grammar exists (WB-P2-D: elbow connectors, dashed group boxes, medallion avatars); the highlighted-path emphasis law does not — connections draw, but none is emphasized over the others by the engine.",
  "p2-conversation":
    "Two figures exist (WB-P2-C: char-explain + char-listen) and the speech is drawn; poses beyond the pack's 12 registers and seated-pair furniture do not.",
  "p2-family":
    "The family exists (WB-P2-C: char-family-hands — two figures holding hands); a THREE-figure family with per-member heights composed on a ground line does not.",
  "p2-emotion":
    "The marks, the figures AND the attachment law exist (WB-P2-B/C/F: the attach field hangs marks at the head); what does not is the DIRECTOR's choice of mark BY FEELING — the emotional beat selection stays authored, never inferred.",
};

// ---------------------------------------------------------------------------
// Scene authoring — one design item per placement (the W1 shape).
// ---------------------------------------------------------------------------

interface P2DesignItem {
  assetId: string;
  /** Only needed when one asset appears twice in one scene (the engine
   *  keys placements by placementId ?? assetId — a second instance must
   *  carry its own address). */
  placementId?: string;
  dx: number;
  dy: number;
  designScale: number;
  rotateDeg?: number;
  order?: number;
}

interface P2DesignScene {
  id: P2SceneId;
  narration: string;
  durationMs: number;
  landscape: P2DesignItem[];
  portrait: P2DesignItem[];
}

const DESIGN_SCENES: P2DesignScene[] = [
  {
    id: "p2-boardroom",
    narration:
      "In the boardroom the plan meets its first test: the numbers on the board, the hands that commit, and the target everyone signs up to.",
    durationMs: 8000,
    landscape: [
      { assetId: "presentation-board", dx: 260, dy: 180, designScale: 3.0 },
      { assetId: "chart-line-up", dx: 700, dy: 220, designScale: 2.5, order: 2 },
      { assetId: "handshake-arms", dx: 1060, dy: 320, designScale: 2.5, order: 3 },
      { assetId: "target-wb", dx: 1150, dy: 560, designScale: 1.6, order: 4 },
      { assetId: "coffee-cup", dx: 300, dy: 620, designScale: 1.5, order: 5 },
    ],
    portrait: [
      { assetId: "presentation-board", dx: 90, dy: 380, designScale: 2.6 },
      { assetId: "chart-line-up", dx: 520, dy: 430, designScale: 2.2, order: 2 },
      { assetId: "handshake-arms", dx: 300, dy: 800, designScale: 2.2, order: 3 },
      { assetId: "target-wb", dx: 120, dy: 1080, designScale: 1.6, order: 4 },
      { assetId: "coffee-cup", dx: 560, dy: 1120, designScale: 1.5, order: 5 },
    ],
  },
  {
    id: "p2-machine",
    narration:
      "Every business runs a machine: work goes in, the gears turn it, and value comes out the other side — if the gears stay oiled.",
    durationMs: 8500,
    landscape: [
      { assetId: "flow-steps", dx: 120, dy: 330, designScale: 1.8 },
      { assetId: "arrow-curve", dx: 500, dy: 380, designScale: 1.0, order: 2 },
      { assetId: "gear", dx: 700, dy: 300, designScale: 2.2, order: 3 },
      { assetId: "gear-cog", dx: 1000, dy: 220, designScale: 1.6, order: 4 },
      { assetId: "arrow-curve", placementId: "machine-arrow-out", dx: 1180, dy: 380, designScale: 1.0, order: 5 },
      { assetId: "computer-screen", dx: 1400, dy: 330, designScale: 1.5, order: 6 },
    ],
    portrait: [
      { assetId: "flow-steps", dx: 90, dy: 640, designScale: 1.5 },
      { assetId: "arrow-curve", dx: 380, dy: 700, designScale: 0.9, rotateDeg: 35, order: 2 },
      { assetId: "gear", dx: 300, dy: 950, designScale: 2.0, order: 3 },
      { assetId: "gear-cog", dx: 120, dy: 1420, designScale: 1.3, order: 4 },
      { assetId: "computer-screen", dx: 560, dy: 1440, designScale: 1.3, order: 5 },
    ],
  },
  {
    id: "p2-network",
    narration:
      "The product is a network: every device a node, every link a promise, and one path through the mesh that decides how fast the promise lands.",
    durationMs: 8000,
    landscape: [
      { assetId: "cloud-server", dx: 220, dy: 160, designScale: 2.0 },
      { assetId: "computer-screen", dx: 700, dy: 160, designScale: 1.8, order: 2 },
      { assetId: "smartphone-wb", dx: 1180, dy: 180, designScale: 1.8, order: 3 },
      { assetId: "wifi-waves", dx: 660, dy: 480, designScale: 1.7, order: 4 },
      { assetId: "arrow-zigzag", dx: 380, dy: 560, designScale: 1.8, order: 5 },
      { assetId: "chat-bubbles", dx: 1120, dy: 560, designScale: 1.7, order: 6 },
    ],
    portrait: [
      { assetId: "cloud-server", dx: 260, dy: 420, designScale: 1.9 },
      { assetId: "computer-screen", dx: 120, dy: 760, designScale: 1.6, order: 2 },
      { assetId: "smartphone-wb", dx: 560, dy: 740, designScale: 1.6, order: 3 },
      { assetId: "wifi-waves", dx: 340, dy: 1060, designScale: 1.6, order: 4 },
      { assetId: "chat-bubbles", dx: 140, dy: 1340, designScale: 1.5, order: 5 },
    ],
  },
  {
    id: "p2-conversation",
    narration:
      "Two people, one question. The corpus draws the characters first and the speech between them second — today the library can only draw the speech.",
    durationMs: 7500,
    landscape: [
      { assetId: "chat-bubbles", dx: 420, dy: 240, designScale: 2.6 },
      { assetId: "hand-point", dx: 860, dy: 300, designScale: 2.0, order: 2 },
      { assetId: "envelope-mail", dx: 1180, dy: 260, designScale: 1.8, order: 3 },
      { assetId: "fx-brace", dx: 480, dy: 620, designScale: 1.4, order: 4 },
    ],
    portrait: [
      { assetId: "chat-bubbles", dx: 280, dy: 480, designScale: 2.4 },
      { assetId: "hand-point", dx: 380, dy: 860, designScale: 1.9, order: 2 },
      { assetId: "envelope-mail", dx: 130, dy: 1280, designScale: 1.6, order: 3 },
      { assetId: "fx-brace", dx: 500, dy: 1300, designScale: 1.3, order: 4 },
    ],
  },
  {
    id: "p2-family",
    narration:
      "The family sketch opens every lifestyle pitch: figures of different heights, hands joined, the house behind them. Today the library draws the world around the family — the family itself is the gap.",
    durationMs: 7500,
    landscape: [
      { assetId: "sun-nature", dx: 1180, dy: 140, designScale: 1.8 },
      { assetId: "home-house", dx: 560, dy: 260, designScale: 2.6, order: 2 },
      { assetId: "sprout", dx: 260, dy: 600, designScale: 1.7, order: 3 },
      { assetId: "heart-main", dx: 1020, dy: 480, designScale: 1.5, order: 4 },
    ],
    portrait: [
      { assetId: "sun-nature", dx: 560, dy: 420, designScale: 1.6 },
      { assetId: "home-house", dx: 260, dy: 680, designScale: 2.3, order: 2 },
      { assetId: "sprout", dx: 120, dy: 1120, designScale: 1.5, order: 3 },
      { assetId: "heart-main", dx: 480, dy: 1160, designScale: 1.4, order: 4 },
    ],
  },
  {
    id: "p2-emotion",
    narration:
      "When the pitch lands, the corpus marks the feeling: the burst, the exclamation tick, the little sparks. The marks are here — the face they belong to is not.",
    durationMs: 7500,
    landscape: [
      { assetId: "lightbulb-wb", dx: 640, dy: 220, designScale: 2.2 },
      { assetId: "fx-burst", dx: 380, dy: 260, designScale: 1.8, order: 2 },
      { assetId: "fx-exclaim", dx: 980, dy: 240, designScale: 1.6, order: 3 },
      { assetId: "fx-mini-sparks", dx: 1060, dy: 580, designScale: 1.5, order: 4 },
      { assetId: "fx-underline", dx: 400, dy: 700, designScale: 1.4, order: 5 },
    ],
    portrait: [
      { assetId: "lightbulb-wb", dx: 340, dy: 500, designScale: 2.0 },
      { assetId: "fx-burst", dx: 120, dy: 560, designScale: 1.6, order: 2 },
      { assetId: "fx-exclaim", dx: 480, dy: 860, designScale: 1.5, order: 3 },
      { assetId: "fx-mini-sparks", dx: 160, dy: 1220, designScale: 1.4, order: 4 },
      { assetId: "fx-underline", dx: 260, dy: 1460, designScale: 1.2, order: 5 },
    ],
  },
];

/** Per-scene clocks — inside the W1 scene budget band (7–8.5 s) so the
 *  blind clips are comparable with the W1 receipts. */
export const P2_DURATION_MS: Record<P2SceneId, number> = {
  "p2-boardroom": 8000,
  "p2-machine": 8500,
  "p2-network": 8000,
  "p2-conversation": 7500,
  "p2-family": 7500,
  "p2-emotion": 7500,
};

export function p2TotalDurationMs(): number {
  return P2_SCENE_IDS.reduce((sum, id) => sum + P2_DURATION_MS[id], 0);
}

// ---------------------------------------------------------------------------
// Layout machinery — the W1 fit law, mirrored locally (the frozen W1 module
// is not modified; this module stays self-contained).
// ---------------------------------------------------------------------------

interface P2Fit {
  scale: number;
  ox: number;
  oy: number;
}

function fitFor(aspect: P2AspectId): P2Fit {
  const { width, height } = P2_ASPECTS[aspect];
  const design = aspect === "9:16" ? DESIGN_PORTRAIT : DESIGN_LANDSCAPE;
  const scale = Math.min(width / design.w, height / design.h);
  return {
    scale,
    ox: (width - design.w * scale) / 2,
    oy: (height - design.h * scale) / 2,
  };
}

const round1 = (n: number): number => Math.round(n * 10) / 10;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

// The layout math needs asset display sizes — mirrored from the loaded
// library. The unit battery cross-checks this table against the library
// (a library drift must fail loudly, not silently skew the bounds pins).
export const P2_ASSET_VIEWBOX: Record<string, { w: number; h: number }> = {
  "presentation-board": { w: 130, h: 120 },
  "chart-line-up": { w: 120, h: 120 },
  "handshake-arms": { w: 140, h: 80 },
  "target-wb": { w: 120, h: 120 },
  "coffee-cup": { w: 120, h: 100 },
  "flow-steps": { w: 200, h: 200 },
  "arrow-curve": { w: 200, h: 200 },
  gear: { w: 200, h: 200 },
  "gear-cog": { w: 120, h: 120 },
  "computer-screen": { w: 130, h: 120 },
  "cloud-server": { w: 140, h: 110 },
  "smartphone-wb": { w: 80, h: 130 },
  "wifi-waves": { w: 130, h: 110 },
  "arrow-zigzag": { w: 140, h: 110 },
  "chat-bubbles": { w: 120, h: 115 },
  "hand-point": { w: 140, h: 170 },
  "envelope-mail": { w: 130, h: 90 },
  "fx-brace": { w: 160, h: 160 },
  "sun-nature": { w: 120, h: 120 },
  "home-house": { w: 130, h: 120 },
  sprout: { w: 120, h: 120 },
  "heart-main": { w: 200, h: 200 },
  "lightbulb-wb": { w: 120, h: 130 },
  "fx-burst": { w: 200, h: 200 },
  "fx-exclaim": { w: 200, h: 200 },
  "fx-mini-sparks": { w: 170, h: 170 },
  "fx-underline": { w: 300, h: 100 },
};

/** The mapped, canvas-space placements for one scene on one aspect (the
 *  same numbers buildP2BenchmarkProject bakes into the project). */
export function p2MappedPlacements(
  sceneId: P2SceneId,
  aspect: P2AspectId
): { assetId: string; x: number; y: number; w: number; h: number; order?: number }[] {
  const scene = DESIGN_SCENES.find((s) => s.id === sceneId);
  if (!scene) throw new Error(`unknown P2 scene: ${sceneId}`);
  const items = aspect === "9:16" ? scene.portrait : scene.landscape;
  const fit = fitFor(aspect);
  return items.map((it) => {
    const vb = P2_ASSET_VIEWBOX[it.assetId];
    if (!vb) throw new Error(`P2 scene ${sceneId} references unmapped asset ${it.assetId}`);
    return {
      assetId: it.assetId,
      x: round1(fit.ox + it.dx * fit.scale),
      y: round1(fit.oy + it.dy * fit.scale),
      w: round1(vb.w * it.designScale * fit.scale),
      h: round1(vb.h * it.designScale * fit.scale),
      order: it.order,
      ...(it.placementId !== undefined ? { placementId: it.placementId } : {}),
    };
  });
}

/** Build the corpus-matched benchmark project for one aspect — PURE,
 *  deterministic. Two calls return deep-equal projects (the unit battery
 *  pins it). One project, six scenes, one per reference class, in the
 *  frozen class order; every scene carries its honest-gap annotation in
 *  the narration's shadow (P2_HONEST_GAP rides the receipt, not the doc —
 *  the blind gate must judge the render, never the excuse). */
export function buildP2BenchmarkProject(aspect: P2AspectId): WhiteboardProject {
  const { width, height } = P2_ASPECTS[aspect];
  const fit = fitFor(aspect);
  const scenes: WhiteboardScene[] = DESIGN_SCENES.map((s) => {
    const items = aspect === "9:16" ? s.portrait : s.landscape;
    const placements = items.map((it) => {
      const vb = P2_ASSET_VIEWBOX[it.assetId];
      if (!vb) throw new Error(`P2 scene ${s.id} references unmapped asset ${it.assetId}`);
      return {
        assetId: it.assetId,
        ...(it.placementId !== undefined ? { placementId: it.placementId } : {}),
        placement: {
          x: round1(fit.ox + it.dx * fit.scale),
          y: round1(fit.oy + it.dy * fit.scale),
          scale: round3(it.designScale * fit.scale),
          rotateDeg: it.rotateDeg ?? 0,
        },
        ...(it.order !== undefined ? { order: it.order } : {}),
      };
    });
    return {
      id: s.id,
      narration: s.narration,
      durationMs: P2_DURATION_MS[s.id],
      background: "#ffffff" as const,
      placements,
      animations: [],
      camera: [],
    };
  });
  return {
    title: "WB-P2 corpus-matched baseline — six reference classes",
    width,
    height,
    fps: P2_FPS,
    hand: { style: "marker", scale: 1 },
    scenes,
  };
}
