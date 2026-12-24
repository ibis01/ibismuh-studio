// SEMANTIC PRODUCTION INTELLIGENCE — INCREMENT 1 (the production seam).
//
// WHAT THIS IS: the ONE function that turns ordinary narration into a
// semantically planned WhiteboardProject — the mandate's Increments 1
// pipeline in a single call:
//
//   narration → compileSemanticPlan (Phase A) → buildStoryGraph (Phase C)
//             → semantic generated assets (Phase B resolution)
//             → composeSemanticActs (Phase D) → WhiteboardProject
//             → validateWhiteboardProject (structural gate)
//             → evaluateSemanticProduction (Phase K gate)
//
// LAWS (pinned by scripts/test-whiteboard-semantic-beats.mts):
//   · ADDITIVE — nothing existing changes. This module is a NEW entry
//     point beside the keyword scaffold (whiteboard-planner.ts); callers
//     opt in (the benchmark first, the product route later).
//   · THE ONE-MERGE LAW — the generated semantic assets (labels, labeled
//     particles) ride the S69 upload-asset shape and merge through
//     loadLibrary, so the validator, the renderer and the palette agree
//     on the asset universe by construction.
//   · CLOCK HONESTY — scene clocks ride the scheduler's OWN cost model
//     (estimateSceneInkWindowMs) raised to the narration window — never a
//     second timing table.
//   · THE GATE IS THE REFUSAL SURFACE — a production that cannot pass
//     returns { ok: false, gate } with actionable findings; nothing
//     renders half-planned.
//   · PURE — no fs, no clock. (The caller renders; this module plans.)

import { loadLibrary, type WhiteboardAsset } from "./assets";
import { validateWhiteboardProject, placementKey, WB_BUDGETS, type WhiteboardProject, type WhiteboardScene, type BoardPolicy } from "./storyboard";
import type { WhiteboardSemanticGroupMeta } from "./semantic-groups";
import { LEAD_IN_MS, HOLD_END_MS, estimateSceneInkWindowMs, buildGeometry, type AssetGeometry } from "./timing";
import { WB_HAND_SCALE_DEFAULT } from "./whiteboard-planner";
import { measureGlyphWidth } from "./text-draw";
import { compileSemanticPlan, type CompileSemanticPlanInput } from "./semantic-beat-compiler";
import { buildStoryGraph } from "./story-graph";
import { composeSemanticActs, carryPlacementsFor, type ActComposition } from "./semantic-composition";
import { evaluateSemanticProduction, type SemanticGateInput } from "./semantic-quality-gate";
import type { SemanticPlan, StoryGraph, SemanticGateReport, SemanticEntitySpec } from "./semantic-contracts";
import type { SemanticPack } from "./semantic-packs";

// ---------------------------------------------------------------------------
// Generated semantic assets (Phase B — the resolution pipeline's output)
// ---------------------------------------------------------------------------

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => XML_ESCAPES[c] ?? c);
}

/** The semantic asset id prefixes (planner-reserved like the S137 cards). */
export const WB_SEM_LABEL_PREFIX = "wb-sem-lbl-";
export const WB_SEM_PARTICLE_PREFIX = "wb-sem-ptc-";

/** The label font (primary labels 36–48 rendered px at the composition's
 *  label scale — the asset-space size is 56 for measured coverage). */
const SEM_LABEL_FONT = 56;
const SEM_LABEL_BOX_H = 84;
const SEM_PARTICLE_FONT = 40;
const SEM_PARTICLE_R = 56;

/** Build the semantic generated assets for an entity set: one handwritten
 *  label chip per entity, one labeled-particle per primitive entity. The
 *  glyph route is tried FIRST (the pen draws every letterform); uncovered
 *  characters fall back to the marker wipe honestly (never a wipe fake of
 *  glyph ink). PURE. */
export function buildSemanticAssets(input: {
  videoId: string;
  entities: { id: string; name: string; label: string; primitive: boolean; labelEmphasis: boolean }[];
}): WhiteboardAsset[] {
  const assets: WhiteboardAsset[] = [];
  const seen = new Set<string>();
  for (const entity of input.entities) {
    const label = entity.label.trim().slice(0, 24);
    if (!label) continue;
    const key = label.toLowerCase();
    seen.add(key);
    void key; // the registry law: one label per distinct text (per-entity
    // ids keep collisions addressable — `${prefix}${videoId}-${entity.id}`).
    // The label chip.
    const labelId = `${WB_SEM_LABEL_PREFIX}${input.videoId}-${entity.id}`;
    const labelW = measureGlyphWidth(label, SEM_LABEL_FONT);
    if (Number.isFinite(labelW) && labelW > 0) {
      assets.push({
        id: labelId,
        viewBox: { w: Math.ceil(labelW) + 24, h: SEM_LABEL_BOX_H },
        tags: ["generic", "semantic-label"],
        textMode: "glyph",
        svg: `<text id="sem-label" x="12" y="60" font-size="${SEM_LABEL_FONT}" fill="#1d3557" font-weight="bold">${escapeXml(label)}</text>`,
      });
    } else {
      const fallbackW = Math.round(label.length * SEM_LABEL_FONT * 0.62);
      assets.push({
        id: labelId,
        viewBox: { w: fallbackW + 24, h: SEM_LABEL_BOX_H },
        tags: ["generic", "semantic-label"],
        svg: `<text id="sem-label" x="12" y="60" font-family="DejaVu Sans, sans-serif" font-size="${SEM_LABEL_FONT}" fill="#1d3557" font-weight="bold">${escapeXml(label)}</text>`,
      });
    }
    // The labeled particle (molecular species / anatomy regions).
    if (entity.primitive) {
      const particleId = `${WB_SEM_PARTICLE_PREFIX}${input.videoId}-${entity.id}`;
      const textW = measureGlyphWidth(label, SEM_PARTICLE_FONT);
      const measured = Number.isFinite(textW) && textW > 0;
      const tw = measured ? (textW as number) : Math.round(label.length * SEM_PARTICLE_FONT * 0.62);
      const below = tw > SEM_PARTICLE_R * 1.7;
      const w = Math.max(Math.ceil(SEM_PARTICLE_R * 2) + 24, Math.ceil(tw) + 24);
      const h = below ? 150 + 56 : 150;
      const cx = Math.round(w / 2);
      const cy = 75;
      const r = SEM_PARTICLE_R;
      const k = Math.round(r * 0.5523);
      const glyphCovered = measured;
      const textEl = glyphCovered
        ? `<text id="sem-ptc-label" x="${cx - Math.round(tw / 2)}" y="${below ? h - 14 : cy + 14}" font-size="${SEM_PARTICLE_FONT}" fill="#1d3557" font-weight="bold">${escapeXml(label)}</text>`
        : `<text id="sem-ptc-label" x="${cx - Math.round(tw / 2)}" y="${below ? h - 14 : cy + 14}" font-family="DejaVu Sans, sans-serif" font-size="${SEM_PARTICLE_FONT}" fill="#1d3557" font-weight="bold">${escapeXml(label)}</text>`;
      assets.push({
        id: particleId,
        viewBox: { w, h },
        tags: ["generic", "semantic-particle"],
        ...(glyphCovered ? { textMode: "glyph" as const } : {}),
        svg:
          // ONE stroke: four cubics around the center (kappa circle), round
          // pen — the deterministic diagram primitive the resolution order
          // names; the hand draws it like any authored stroke.
          `<path id="sem-ptc-ring" d="M ${cx - r} ${cy} C ${cx - r} ${cy - k}, ${cx - k} ${cy - r}, ${cx} ${cy - r} C ${cx + k} ${cy - r}, ${cx + r} ${cy - k}, ${cx + r} ${cy} C ${cx + r} ${cy + k}, ${cx + k} ${cy + r}, ${cx} ${cy + r} C ${cx - k} ${cy + r}, ${cx - r} ${cy + k}, ${cx - r} ${cy} Z" fill="none" stroke="#457b9d" stroke-width="4" stroke-linecap="round"/>` +
          textEl,
      });
    }
    void entity.labelEmphasis; // the mark rides the LIBRARY's fx-circle-mark
  }
  return assets;
}

// ---------------------------------------------------------------------------
// The scaffold
// ---------------------------------------------------------------------------

export interface ScaffoldSemanticProjectInput extends CompileSemanticPlanInput {
  videoId: string;
  width?: number;
  height?: number;
  fps?: number;
  /** Uploaded assets merged BEFORE planning (the one-merge law). */
  uploadedAssets?: WhiteboardAsset[];
  /** The flow-arrow library asset for connections. */
  arrowAssetId?: string;
}

export interface ScaffoldSemanticProjectOutput {
  ok: boolean;
  project: WhiteboardProject | null;
  plan: SemanticPlan | null;
  graph: StoryGraph | null;
  compositions: ActComposition[];
  generatedAssets: WhiteboardAsset[];
  gate: SemanticGateReport | null;
  structuralErrors: string[];
  diagnostics: string[];
  /** The pack used (null = generic planner). */
  pack: SemanticPack | null;
}

const SEMANTIC_ROLE_BY_REPRESENTATION: Record<string, WhiteboardSemanticGroupMeta["role"]> = {
  illustration: "system",
  process: "process",
  comparison: "map",
  diagram: "system",
  equation: "process",
  graph: "data",
  timeline: "process",
  annotation: "annotation",
  summary: "map",
};

/** Scaffold a semantically planned whiteboard production. Never throws:
 *  failures ride `ok: false` + the gate's actionable findings. */
export function scaffoldSemanticProject(
  input: ScaffoldSemanticProjectInput
): ScaffoldSemanticProjectOutput {
  const diagnostics: string[] = [];
  const width = input.width ?? 1920;
  const height = input.height ?? 1080;
  const fps = input.fps ?? 24;
  const arrowAssetId = input.arrowAssetId ?? "arrow-curve";

  // 1. Compile the semantic plan.
  const compiled = compileSemanticPlan({
    narration: input.narration,
    topic: input.topic,
    narrationSpans: input.narrationSpans,
    packId: input.packId,
  });
  const plan = compiled.plan;
  const pack = compiled.pack;
  diagnostics.push(...plan.diagnostics);

  if (plan.beats.length === 0 || plan.acts.length === 0) {
    return {
      ok: false,
      project: null,
      plan,
      graph: null,
      compositions: [],
      generatedAssets: [],
      gate: null,
      structuralErrors: ["the narration compiled to no beats — nothing to board"],
      diagnostics,
      pack,
    };
  }

  // 2. The story graph (the protagonist + the summary cast join).
  const built = buildStoryGraph(plan, {
    primaryEntityId: pack?.primaryEntityId ?? null,
    ...(pack?.summaryEntities ? { summaryEntityIds: pack.summaryEntities } : {}),
  });
  const graph = built.graph;
  diagnostics.push(...built.diagnostics);

  // 3. Generated semantic assets (labels + particles) for every entity
  //    AND every act title (the boards' written scene labels).
  const specOf = (entityId: string): SemanticEntitySpec | undefined =>
    pack?.entities.find((e) => e.id === entityId);
  const generatedAssets = buildSemanticAssets({
    videoId: input.videoId,
    entities: [
      // The act title chips (the boards' written scene labels).
      ...plan.acts.map((a) => ({
        id: a.id,
        name: a.title,
        label: a.title,
        primitive: false,
        labelEmphasis: false,
      })),
      // The entity label chips + labeled particles.
      ...graph.entities.map((e) => {
        const spec = specOf(e.id);
        return {
          id: e.id,
          name: e.name,
          label: spec?.primitiveLabel ?? e.name,
          primitive: spec?.primitive === "labeled-particle",
          labelEmphasis: e.labelEmphasis ?? false,
        };
      }),
    ],
  });

  // 4. The merged library (the one-merge law): built-ins + uploads + the
  //    semantic generated assets ride the SAME registration path.
  const uploads = [...(input.uploadedAssets ?? []), ...generatedAssets];
  const lib = loadLibrary(uploads);
  const geometry: Map<string, AssetGeometry> = buildGeometry(
    [...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) }))
  );
  const viewBoxOf = (assetId: string): { w: number; h: number } | null => {
    const a = lib.assets.get(assetId);
    return a ? { ...a.viewBox } : null;
  };

  // The resolution: which asset DRAWS each entity.
  const assetOf = (entityId: string): string | null => {
    const spec = specOf(entityId);
    if (spec?.assetId && lib.assets.has(spec.assetId)) return spec.assetId;
    const graphEntity = graph.entities.find((e) => e.id === entityId);
    if (graphEntity?.assetId && lib.assets.has(graphEntity.assetId)) return graphEntity.assetId;
    return null;
  };
  const particleOf = (entityId: string): string | null => {
    const spec = specOf(entityId);
    if (spec?.primitive === "labeled-particle") {
      const id = `${WB_SEM_PARTICLE_PREFIX}${input.videoId}-${entityId}`;
      if (lib.assets.has(id)) return id;
    }
    return null;
  };
  const labelOf = (entityId: string): string | null => {
    const id = `${WB_SEM_LABEL_PREFIX}${input.videoId}-${entityId}`;
    return lib.assets.has(id) ? id : null;
  };

  // 5. Compose every act.
  const composed = composeSemanticActs({
    plan,
    graph,
    primaryEntityId: pack?.primaryEntityId ?? null,
    width,
    height,
    assetOf,
    labelOf,
    particleOf,
    viewBoxOf,
    arrowAssetId,
  });
  diagnostics.push(...composed.diagnostics);

  // 6. Scenes: one per act, with the engine's own clock-fit.
  const scenes: WhiteboardScene[] = [];
  const sceneDurations: number[] = [];
  for (let i = 0; i < composed.acts.length; i++) {
    const comp = composed.acts[i];
    const act = plan.acts.find((a) => a.id === comp.sceneId);
    if (!act) continue;
    const narration = plan.beats
      .filter((b) => b.continuityGroupId === comp.sceneId)
      .map((b) => b.narrationText)
      .join(" ");
    const scene: WhiteboardScene = {
      id: comp.sceneId,
      narration,
      background: "#ffffff",
      placements: comp.placements,
      animations: [],
      camera: comp.camera,
    };
    // The clock: the narration window + house lead-in/hold, raised to the
    // scheduler's own minimal completing window (ONE cost model).
    const windowMs = Math.max(0, act.endMs - act.startMs);
    const narrationClock = LEAD_IN_MS + windowMs + HOLD_END_MS;
    const inkFloor = comp.placements.length > 0
      ? estimateSceneInkWindowMs(scene, geometry)
      : 0;
    const duration = Math.max(narrationClock, inkFloor, 3200);
    scene.durationMs = Math.round(duration);
    sceneDurations.push(scene.durationMs);
    // Board continuity (the carry law — placement keys of the previous
    // scene, never re-placed rows).
    const carry = carryPlacementsFor(composed.acts, i);
    if (i > 0 && carry.length > 0) {
      const board: BoardPolicy = { mode: "continuous", carryPlacements: carry };
      scene.board = board;
    }
    // The semantic groups metadata (the director's layer — the camera
    // director and the editor read it; the validator judges members).
    if (comp.placements.length > 0) {
      const firstBeat = plan.beats.find((b) => b.continuityGroupId === comp.sceneId);
      const meta: WhiteboardSemanticGroupMeta = {
        role: SEMANTIC_ROLE_BY_REPRESENTATION[act.representation] ?? "system",
        importance: "primary",
        members: comp.placements.map(placementKey),
        ...(firstBeat ? { beatId: firstBeat.id } : {}),
        label: act.title,
        continuityPolicy: "inherit",
      };
      scene.semanticGroups = { [`sem-${comp.sceneId}`]: meta };
    }
    scenes.push(scene);
  }

  if (scenes.length === 0) {
    return {
      ok: false,
      project: null,
      plan,
      graph,
      compositions: composed.acts,
      generatedAssets,
      gate: null,
      structuralErrors: ["no act composed into a scene"],
      diagnostics,
      pack,
    };
  }

  const project: WhiteboardProject = {
    title: input.topic ?? pack?.topic ?? "Semantic whiteboard",
    width,
    height,
    fps,
    // THE HAND LAW: the same hand contract the planner scaffolds (the
    // photo hand at the board-calibrated scale — never the long-sleeve
    // sketch hand mid-board).
    hand: { style: "photo", scale: WB_HAND_SCALE_DEFAULT },
    scenes,
  };

  // 7. The structural gate first (the doc must parse before meaning).
  const structural = validateWhiteboardProject(JSON.parse(JSON.stringify(project)), lib.libraryIndex);
  const structuralErrors = structural.errors;
  if (!structural.project) {
    return {
      ok: false,
      project: null,
      plan,
      graph,
      compositions: composed.acts,
      generatedAssets,
      gate: null,
      structuralErrors,
      diagnostics,
      pack,
    };
  }

  // 8. The semantic gate (fail-closed).
  const gateInput: SemanticGateInput = {
    plan,
    graph,
    compositions: composed.acts,
    project: structural.project,
    sceneDurations,
    libraryAssetIds: lib.libraryIndex.assetIds,
  };
  const gate = evaluateSemanticProduction(gateInput);

  return {
    ok: gate.ok,
    project: structural.project,
    plan,
    graph,
    compositions: composed.acts,
    generatedAssets,
    gate,
    structuralErrors: [],
    diagnostics,
    pack,
  };
}

/** The scene budget guard (the mandate's capacity law — the compile
 *  refuses before composition when the plan exceeds the doc's walls). */
export function semanticSceneBudgetOk(plan: SemanticPlan): boolean {
  return plan.acts.length <= WB_BUDGETS.scenesPerProject;
}
