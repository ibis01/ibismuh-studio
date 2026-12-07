import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { validateWhiteboardProject, WB_BUDGETS } from "@/lib/ibismuh/whiteboard/storyboard";
import {
  parseWhiteboardDoc,
  serializeWhiteboardDoc,
} from "@/lib/ibismuh/whiteboard/whiteboard-planner";
import { invalidateRenderedArtifacts } from "@/lib/ibismuh/render";
import { loadVideoLibrary } from "@/lib/ibismuh/whiteboard/asset-store";
import { WB_COMPOUND_INDEX } from "@/lib/ibismuh/whiteboard/compounds";
import {
  applySceneRecipe,
  assertSceneRecipeRegistry,
  SCENE_RECIPE_IDS,
  SCENE_RECIPES,
  diagnoseSceneRecipeApply,
  type SceneRecipeRefusal,
} from "@/lib/ibismuh/whiteboard/scene-recipes";
import type { SemanticRole } from "@/lib/ibismuh/whiteboard/semantic-groups";

type Ctx = { params: Promise<{ id: string }> };

/**
 * WB-PRODUCTIZATION Workstream B — the SCENE RECIPE product route: the
 * engine's one-op board templates (scene-recipes.ts, the battery's 20 pure
 * pins) become a Studio capability through an authorization + persistence
 * boundary. THE ROUTE NEVER RE-DERIVES THE RECIPE LOGIC — the engine's
 * applier is the one writer of every verdict (the readable-refusal law:
 * diagnoseSceneRecipeApply IS the applier, so a refusal can never drift
 * from what the applier would do).
 *
 * GET  — the closed vocabulary as a typed read surface: id, label, intent,
 *        step count, the DECLARED footprint (the honest number, not a
 *        derived one), required assets/compounds, the supported roles,
 *        the compound flag, per-aspect fit ceilings computed from the
 *        declared footprint, and the honest limitations (mixed clusters
 *        land intentionally NOT compound-bound; a footprint that crowds a
 *        portrait board names it). `available` rides the LIVE registry
 *        gate (assertSceneRecipeRegistry against this video's merged
 *        library) — a recipe whose registry gate fails never displays as
 *        available in the picker.
 *
 * POST { sceneId, recipeId, origin: { x, y, scale?, rotateDeg? }, baseOrder?, rev? }
 *   → { rev, project, receipt } — the apply transaction:
 *        1. requireUser → tenant scope (the tenant-db proxy refuses another
 *           org's video the same way every whiteboard route does).
 *        2. the CURRENT doc parses and validates against the merged library
 *           — an apply onto an unrenderable base is refused, never half-saved.
 *        3. rev echo verified (409 with current on drift — the same advisory
 *           concurrency the PUT route rides).
 *        4. applySceneRecipe (PURE, fail-closed) — its refusal comes back
 *           structured and readable (unknown recipe / over budget / collision
 *           / stamp), the document untouched.
 *        5. the composed board re-validates (defense in depth) and persists
 *           through the ONE write authority (serializeWhiteboardDoc, rev bump,
 *           meta preserved) — then the stale renders invalidate exactly like
 *           every other visual mutation.
 */

// ---------------------------------------------------------------------------
// GET — the catalogue read surface (Workstream B2)
// ---------------------------------------------------------------------------

/** The canonical benchmark canvases (the aspect triad every receipt pins). */
const ASPECT_CANVASES: ReadonlyArray<{ aspect: "16:9" | "1:1" | "9:16"; w: number; h: number }> = [
  { aspect: "16:9", w: 1920, h: 1080 },
  { aspect: "1:1", w: 1080, h: 1080 },
  { aspect: "9:16", w: 1080, h: 1920 },
];

export interface SceneRecipeCatalogEntry {
  id: string;
  label: string;
  intent: string;
  steps: number;
  /** Placements the recipe lands at scale 1 (asset steps count one; a
   *  compound step counts the registry's parts) — the picker's budget math. */
  placementsAdded: number;
  footprint: { w: number; h: number };
  requiredAssets: string[];
  requiredCompounds: string[];
  /** The roles the recipe stamps (first-appearance order). */
  roles: SemanticRole[];
  /** True when a step expands a compound (the compound-bound cluster law). */
  hasCompound: boolean;
  /** True when some cluster mixes primitives with compound parts — that
   *  cluster lands intentionally NOT compound-bound (the binding would be
   *  a lie). Shown, never hidden. */
  hasMixedCluster: boolean;
  /** The declared-footprint fit ceiling per canonical aspect, assuming the
   *  origin is placed so the footprint is centered (a DECLARED number —
   *  the actual ink may be tighter or looser; honest, not derived). */
  aspectFit: Record<"16:9" | "1:1" | "9:16", number>;
  limitations: string[];
  /** The LIVE registry gate (assertSceneRecipeRegistry against the merged
   *  library) — false never displays as available. */
  available: boolean;
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });

  // The live library (built-ins + this video's uploads) — the registry
  // gate runs against what THIS video can actually resolve.
  const { lib } = await loadVideoLibrary(id);
  const liveAssetIds = new Set([...lib.libraryIndex.assetIds]);

  const recipes = SCENE_RECIPE_IDS.map((rid) => SCENE_RECIPES[rid]);
  const entries: SceneRecipeCatalogEntry[] = recipes.map((r) => {
    const requiredAssets = [...new Set(r.steps.flatMap((s) => (typeof s.assetId === "string" && s.assetId ? [s.assetId] : [])))].sort();
    const requiredCompounds = [...new Set(r.steps.flatMap((s) => (typeof s.compoundId === "string" && s.compoundId ? [s.compoundId] : [])))].sort();
    const roles: SemanticRole[] = [];
    for (const step of r.steps) {
      if (!roles.includes(step.group.role)) roles.push(step.group.role);
    }
    // The budget math (the engine's own counting law: asset steps count
    // one, compound steps count the registry's parts).
    let placementsAdded = 0;
    for (const step of r.steps) {
      if (typeof step.assetId === "string" && step.assetId) placementsAdded += 1;
      else placementsAdded += WB_COMPOUND_INDEX.get(step.compoundId ?? "")?.parts.length ?? 0;
    }
    // The mixed-cluster truth: a cluster whose steps mix primitives with
    // compound parts stays unbound — the picker says so up front.
    const byCluster = new Map<string, { primitive: boolean; compound: boolean }>();
    for (const step of r.steps) {
      const cur = byCluster.get(step.group.id) ?? { primitive: false, compound: false };
      if (typeof step.assetId === "string" && step.assetId) cur.primitive = true;
      else cur.compound = true;
      byCluster.set(step.group.id, cur);
    }
    const hasMixedCluster = [...byCluster.values()].some((v) => v.primitive && v.compound);
    const hasCompound = requiredCompounds.length > 0;

    const aspectFit = { "16:9": 0, "1:1": 0, "9:16": 0 } as Record<"16:9" | "1:1" | "9:16", number>;
    for (const c of ASPECT_CANVASES) {
      aspectFit[c.aspect] = Math.floor(Math.min(c.w / r.footprint.w, c.h / r.footprint.h) * 100) / 100;
    }

    const limitations: string[] = [];
    if (hasMixedCluster) {
      limitations.push(
        "a cluster mixing primitives with compound parts lands intentionally NOT compound-bound — the binding would be a lie"
      );
    }
    if (aspectFit["9:16"] < 1.05) {
      limitations.push(
        "the declared footprint crowds a 9:16 board near scale 1 — expect to reseat groups or add camera framing after applying"
      );
    }
    if (r.steps.some((s) => s.placementId !== undefined)) {
      limitations.push(
        "the recipe pins explicit placement keys — they must be free, and a collision refuses the whole board"
      );
    }

    // The registry gate, LIVE: the same mechanical assert the catalog
    // manifest rides, scoped to this one recipe (a ghost step refuses).
    let available = true;
    try {
      assertSceneRecipeRegistry([r], { assetIds: liveAssetIds, compoundIds: new Set([...WB_COMPOUND_INDEX.keys()]) });
    } catch {
      available = false;
    }

    return {
      id: r.id,
      label: r.label,
      intent: r.intent,
      steps: r.steps.length,
      placementsAdded,
      footprint: { ...r.footprint },
      requiredAssets,
      requiredCompounds,
      roles,
      hasCompound,
      hasMixedCluster,
      aspectFit,
      limitations,
      available,
    };
  });

  return NextResponse.json({
    recipes: entries,
    budget: { placementsPerScene: WB_BUDGETS.placementsPerScene },
    notes: [
      "a recipe lands a whole board composition in one op — placements in draw order plus the semantic stamps, the whole board or nothing",
      "the recipe does not author camera keys — select the added groups and frame them (the 'recipe applied but requires camera framing' notice)",
      "applying rides the normal revision path: the rev bumps, rendered artifacts invalidate, undo comes back through Ctrl+Z and saves like any edit",
    ],
  });
}

// ---------------------------------------------------------------------------
// POST — the apply transaction (Workstream B1)
// ---------------------------------------------------------------------------

/** The refusal → status map: client mistakes (junk input, stale rev) are
 *  400/409; engine verdicts the user can act on are 422; a registry-gated
 *  recipe that somehow fails its own shape gate is the engine's bug (500,
 *  honest). */
function refusalStatus(code: SceneRecipeRefusal["code"]): number {
  switch (code) {
    case "junk-origin":
      return 400;
    case "unknown-recipe":
    case "over-budget":
    case "placement-collision":
      return 422;
    case "malformed-recipe":
    case "semantic-stamp-refused":
      return 500;
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const sceneId = typeof body?.sceneId === "string" ? body.sceneId : null;
  const recipeId = typeof body?.recipeId === "string" ? body.recipeId : null;
  if (!sceneId || !recipeId)
    return NextResponse.json(
      { error: "sceneId and recipeId are required" },
      { status: 400 }
    );

  const rawOrigin = body?.origin;
  const origin =
    typeof rawOrigin === "object" && rawOrigin !== null
      ? (rawOrigin as { x: unknown; y: unknown; scale?: unknown; rotateDeg?: unknown })
      : null;
  if (!origin || typeof origin.x !== "number" || typeof origin.y !== "number") {
    return NextResponse.json(
      { error: "origin { x, y } is required (scale and rotateDeg optional)" },
      { status: 400 }
    );
  }
  const originArgs = {
    x: origin.x,
    y: origin.y,
    ...(typeof origin.scale === "number" ? { scale: origin.scale } : {}),
    ...(typeof origin.rotateDeg === "number" ? { rotateDeg: origin.rotateDeg } : {}),
  };
  const baseOrder =
    typeof body?.baseOrder === "number" && Number.isInteger(body.baseOrder) && body.baseOrder >= 0
      ? body.baseOrder
      : undefined;

  // The CURRENT doc: parsed AND validated — an apply onto an unrenderable
  // base refuses with the validator's verbatim errors (one vocabulary).
  const doc = parseWhiteboardDoc(video.whiteboardProject);
  if (!doc?.project)
    return NextResponse.json({ error: "This video has no whiteboard project" }, { status: 400 });

  const { lib } = await loadVideoLibrary(id);
  const current = validateWhiteboardProject(doc.project, lib.libraryIndex);
  if (!current.project) {
    return NextResponse.json(
      { error: "The current whiteboard fails validation — fix it before applying a recipe", errors: current.errors },
      { status: 422 }
    );
  }

  // Advisory concurrency FIRST (the same 409-with-current contract the PUT
  // route rides — the picker's undo/re-apply flows read the same rev).
  const bodyRev = body?.rev;
  if (typeof bodyRev === "number" && Number.isInteger(bodyRev) && bodyRev !== doc.rev) {
    return NextResponse.json(
      {
        error: `This whiteboard changed under you — server rev ${doc.rev}, you applied against ${bodyRev}. Reload the board and re-apply.`,
        current: { rev: doc.rev, project: doc.project },
      },
      { status: 409 }
    );
  }

  const scene = current.project.scenes.find((s) => s.id === sceneId);
  if (!scene)
    return NextResponse.json(
      { error: `No scene "${sceneId}" in this whiteboard` },
      { status: 404 }
    );

  // THE APPLY — the engine's one op, its verdict structured. The refusal
  // comes back readable (unknown recipe / over budget / collision), the
  // document untouched (fail-closed: the whole board lands or nothing does).
  const refusal = diagnoseSceneRecipeApply(scene, recipeId, originArgs, baseOrder !== undefined ? { baseOrder } : undefined);
  if (refusal !== null) {
    return NextResponse.json(
      { error: `The recipe could not be applied — ${refusal.detail}`, refusal },
      { status: refusalStatus(refusal.code) }
    );
  }
  const applied = applySceneRecipe(scene, recipeId, originArgs, baseOrder !== undefined ? { baseOrder } : undefined);
  // Unreachable while the applier and the diagnostic agree (the battery
  // pins the agreement) — the honest guard, never a silent path.
  if (applied === null) {
    return NextResponse.json(
      { error: "The recipe apply refused after the diagnostic passed — an engine agreement defect; nothing was saved" },
      { status: 500 }
    );
  }

  const scenes = current.project.scenes.map((s) => (s.id === sceneId ? applied.scene : s));
  const proposed = { ...current.project, scenes };

  // Defense in depth: the composed board re-validates against the SAME
  // merged library before it persists (a stamp the engine missed can no
  // longer reach the doc).
  const validated = validateWhiteboardProject(proposed, lib.libraryIndex);
  if (!validated.project) {
    return NextResponse.json(
      { error: "The composed board failed validation — nothing was saved", errors: validated.errors },
      { status: 500 }
    );
  }

  const rev = doc.rev + 1;
  await db.video.update({
    where: { id },
    data: {
      whiteboardProject: serializeWhiteboardDoc({
        rev,
        project: validated.project,
        ...(doc.meta ? { meta: doc.meta } : {}),
      }),
    },
  });

  // The same invalidation discipline as every visual mutation.
  await invalidateRenderedArtifacts(id);
  await db.video.update({
    where: { id },
    data: { hasVideo: false, videoDuration: null },
  });

  return NextResponse.json({
    rev,
    project: validated.project,
    receipt: {
      recipeId,
      sceneId,
      addedKeys: applied.addedKeys,
      clusterKeys: applied.clusterKeys,
      instanceIds: applied.instanceIds,
      placementsBefore: scene.placements.length,
      placementsAfter: applied.scene.placements.length,
    },
  });
}
