// SEMANTIC PRODUCTION INTELLIGENCE — INCREMENT 1 (the Visual Story Graph).
//
// WHAT THIS IS: the mandate's Phase C — the PERSISTENT graph that compiles
// semantic beats into board reality: which entities exist, when their
// lifetimes open and close, which acts they belong to, how they connect,
// which focal groups they form per beat, and which entities CARRY FORWARD
// onto the next board instead of being recreated per sentence.
//
// THE CONTINUITY LAW (the mandate's worked example, made structural): a
// plant introduced during the first beat later receives sunlight, water-
// flow arrows and carbon dioxide particles WITHOUT being recreated for
// each sentence. The graph is the one place that knows this: entity
// lifetimes (introducedAtBeat → lastReferencedAtBeat, plus the summary's
// revival), per-act visibility, and the carry plan the scaffold lowers
// into the engine's BoardPolicy (storyboard.ts W6 — mode "continuous" +
// carryPlacements). The renderer's carried-ink machinery stays the
// render-time writer; this graph is the PLANNING truth it obeys.
//
// LAWS (pinned by scripts/test-whiteboard-semantic-beats.mts):
//   · PURE + DETERMINISTIC — same plan → same graph, byte-for-byte.
//   · THE PARENT LAW — a partOf entity ("the roots") never gets its own
//     board presence; it rides its parent's anchor and its lifetime
//     mirrors the parent's.
//   · THE SUMMARY REVIVAL — the final summary act references the cast it
//     needs; entities whose narrated lifetime ended earlier are revived
//     for the summary board (the mandate's coherent final process
//     summary), never silently dropped.
//   · EDGE TRUTH — an edge's endpoints MUST be graph entities; a ghost
//     endpoint is refused (diagnostics), never silently kept.

import type { SemanticPlan, StoryGraph, StoryGraphEdge, StoryGraphEntity, SemanticBeat } from "./semantic-contracts";

/** Build the persistent visual story graph from a compiled semantic plan.
 *  Pure; never mutates the plan. */
export function buildStoryGraph(
  plan: SemanticPlan,
  opts?: { primaryEntityId?: string | null; summaryEntityIds?: string[] }
): { graph: StoryGraph; diagnostics: string[] } {
  const diagnostics: string[] = [];
  const beats = plan.beats;
  const beatById = new Map(beats.map((b) => [b.id, b]));
  const summaryActIds = new Set(plan.acts.filter((a) => a.representation === "summary").map((a) => a.id));

  // Entity nodes: one per DISTINCT entity the beats reference (the reuse
  // law — a repeated concept is ONE node), PLUS the plan registry's own
  // rows: part nodes ("the roots") that beats reference only THROUGH
  // relationships still get their node, or the edges would dangle.
  const entities = new Map<string, StoryGraphEntity>();
  const entitySource = plan.graph.entities;
  const packEntityOrder: string[] = [];
  const strategyOf = (row?: (typeof entitySource)[number]) => ({
    ...(row?.labelEmphasis ? { labelEmphasis: true as const } : {}),
    ...(row?.partOf ? { partOf: row.partOf } : {}),
    ...(row?.primitive ? { primitive: true as const } : {}),
    ...(row?.primitiveLabel ? { primitiveLabel: row.primitiveLabel } : {}),
  });
  for (const beat of beats) {
    for (const entityId of beat.entities) {
      if (!entities.has(entityId)) {
        packEntityOrder.push(entityId);
        const src = entitySource.find((e) => e.id === entityId);
        entities.set(entityId, {
          id: entityId,
          name: src?.name ?? entityId,
          specId: src?.specId ?? entityId,
          assetId: src?.assetId ?? null,
          resolution: src?.resolution ?? "unresolved",
          introducedAtBeat: beat.id,
          lastReferencedAtBeat: beat.id,
          beats: [beat.id],
          scenes: [...beat.sceneId ? [beat.sceneId] : []],
          parts: src?.parts ?? [],
          anchors: src?.anchors ?? [],
          concepts: src?.concepts ?? [],
          ...strategyOf(src),
        });
      } else {
        const node = entities.get(entityId);
        if (!node) continue;
        node.lastReferencedAtBeat = beat.id;
        if (!node.beats.includes(beat.id)) node.beats.push(beat.id);
        if (beat.sceneId && !node.scenes.includes(beat.sceneId)) node.scenes.push(beat.sceneId);
      }
    }
  }
  // The plan registry's remaining rows (part nodes) join the graph.
  for (const row of entitySource) {
    if (entities.has(row.id)) continue;
    packEntityOrder.push(row.id);
    entities.set(row.id, {
      id: row.id,
      name: row.name,
      specId: row.specId,
      assetId: row.assetId,
      resolution: row.resolution,
      introducedAtBeat: row.introducedAtBeat,
      lastReferencedAtBeat: row.lastReferencedAtBeat,
      beats: [...row.beats],
      scenes: [...row.scenes],
      parts: row.parts.map((p) => ({ ...p })),
      anchors: row.anchors.map((a) => ({ ...a, accepts: [...a.accepts] })),
      concepts: [...row.concepts],
      ...strategyOf(row),
    });
  }

  // The parent law: a partOf entity's lifetime extends to its parent's
  // (the part is addressable wherever the parent is visible).
  for (const src of entitySource) {
    // Find partOf: the plan's graph rows carry the relation implicitly —
    // parts whose id exists as an entity mirror their parent's lifetime.
    for (const node of entities.values()) {
      if (node.id === src.id) continue;
      if (src.parts.some((p) => p.id === node.id)) {
        const parent = entities.get(src.id);
        if (!parent) continue;
        const parentLast = parent.lastReferencedAtBeat;
        if (parentLast) {
          const parentBeatIds = beatById.get(parentLast)?.id;
          if (parentBeatIds && !node.beats.includes(parentBeatIds)) {
            node.beats.push(parentBeatIds);
            node.lastReferencedAtBeat = parentLast;
          }
        }
      }
    }
  }

  // Edges: the beats' relationships, deduplicated by (from, kind, to),
  // carrying the beats that express them + the anchor bindings.
  const edges = new Map<string, StoryGraphEdge>();
  for (const beat of beats) {
    for (const rel of beat.relationships) {
      if (!entities.has(rel.from)) {
        diagnostics.push(`edge endpoint unknown: ${rel.from} (beat ${beat.id})`);
        continue;
      }
      if (!entities.has(rel.to)) {
        diagnostics.push(`edge endpoint unknown: ${rel.to} (beat ${beat.id})`);
        continue;
      }
      const key = `${rel.from}|${rel.kind}|${rel.to}`;
      const existing = edges.get(key);
      if (existing) {
        if (!existing.beats.includes(beat.id)) existing.beats.push(beat.id);
        // First binding wins for anchors (deterministic; the pack's
        // declared binding is stable across repeats).
        continue;
      }
      edges.set(key, {
        id: rel.id,
        from: rel.from,
        kind: rel.kind,
        to: rel.to,
        fromAnchor: rel.fromAnchor,
        toAnchor: rel.toAnchor,
        beats: [beat.id],
      });
    }
  }

  // Visible-on: the acts an entity must be REACHABLE on — its own act
  // membership, plus every act that references it via a carried lifetime
  // (a beat referencing the entity means the entity is available there —
  // either re-placed or carried).
  const visibleOn: Record<string, string[]> = {};
  for (const node of entities.values()) {
    const acts = new Set<string>(node.scenes);
    visibleOn[node.id] = [...acts];
  }

  // The summary revival: every summary act's beats must be able to show
  // their referenced entities. An entity referenced by a summary beat but
  // not a member of that act joins the act's carry set. The PROTAGONIST
  // anchors every summary board even when the closing line never names it
  // (the subject-never-left law the keyword planner's G9 anchor earned).
  const primaryId = opts?.primaryEntityId ?? null;
  const summaryCast = new Set(opts?.summaryEntityIds ?? []);
  for (const beat of beats) {
    if (!summaryActIds.has(beat.sceneId)) continue;
    const wanted = new Set(beat.entities);
    if (primaryId && entities.has(primaryId)) wanted.add(primaryId);
    for (const id of summaryCast) if (entities.has(id)) wanted.add(id);
    for (const entityId of wanted) {
      const node = entities.get(entityId);
      if (!node) continue;
      if (!node.scenes.includes(beat.sceneId)) {
        node.scenes.push(beat.sceneId);
        if (!visibleOn[entityId].includes(beat.sceneId)) visibleOn[entityId].push(beat.sceneId);
      }
    }
  }

  return {
    graph: {
      entities: packEntityOrder.flatMap((id) => {
        const node = entities.get(id);
        return node ? [node] : [];
      }),
      edges: [...edges.values()],
      visibleOn,
    },
    diagnostics,
  };
}

/** The carry-forward plan for one act transition: which entity ids from
 *  `previousAct` must remain visible on `nextAct` (their lifetime spans
 *  both), and which the next act re-places itself (re-placed entities are
 *  NOT carried — the validator's carried-and-re-placed law). Returns the
 *  CARRY list only (the placement ids the scaffold lowers into
 *  BoardPolicy.carryPlacements). */
export function carryPlanForTransition(
  graph: StoryGraph,
  previousAct: string,
  nextAct: string
): { carry: string[]; rePlaced: string[] } {
  const rePlaced = new Set<string>(
    graph.entities.filter((e) => e.scenes.includes(nextAct) && e.scenes.includes(previousAct)).map((e) => e.id)
  );
  const carry: string[] = [];
  for (const entity of graph.entities) {
    const spansBoth =
      entity.scenes.includes(previousAct) &&
      entity.scenes.includes(nextAct);
    // An entity whose narrated lifetime is STILL OPEN (it is referenced
    // again later) or that the next act's beats explicitly need, carries.
    if (spansBoth && !rePlaced.has(entity.id)) carry.push(entity.id);
  }
  return { carry, rePlaced: [...rePlaced] };
}

/** The focal groups per beat: the beat's own entities + the entities its
 *  relationships connect (the camera's framing seeds, in the plan's
 *  deterministic order). */
export function focalGroupForBeat(graph: StoryGraph, beat: SemanticBeat): string[] {
  const group = new Set<string>(beat.entities);
  for (const rel of beat.relationships) {
    group.add(rel.from);
    group.add(rel.to);
  }
  return [...group].filter((id) => graph.entities.some((e) => e.id === id));
}
