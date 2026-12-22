import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { parseScenes } from "@/lib/ibismuh/story";
import { validateWhiteboardProject, WB_BUDGETS, WB_PRODUCTION_INTENTS, type WhiteboardProductionIntent } from "@/lib/ibismuh/whiteboard/storyboard";
import { scaffoldWhiteboardProject } from "@/lib/ibismuh/whiteboard/whiteboard-planner";
import { parseWhiteboardDoc, serializeWhiteboardDoc, type WhiteboardDoc } from "@/lib/ibismuh/whiteboard/whiteboard-planner";
import {
  buildPlannerCatalog,
  scaffoldWhiteboardProjectLlm,
  type WhiteboardLlmPlannerReport,
} from "@/lib/ibismuh/whiteboard/llm-planner";
import { WB_COMPOUNDS } from "@/lib/ibismuh/whiteboard/compounds";
import { invalidateRenderedArtifacts } from "@/lib/ibismuh/render";
import { loadVideoLibrary, replaceVideoUpload } from "@/lib/ibismuh/whiteboard/asset-store";
import { buildProcessAssets } from "@/lib/ibismuh/whiteboard/process-diagram";
import { buildGeneratedCards, buildKeywordChips } from "@/lib/ibismuh/whiteboard/whiteboard-planner";
import { resolvePlaybook } from "@/lib/ibismuh/playbooks/resolver";
import { directorRecordsForProject } from "@/lib/ibismuh/whiteboard/mark-director";
import { buildGeometry } from "@/lib/ibismuh/whiteboard/timing";
import { WorkflowError, guardStageRun, recordStageOutcome } from "@/lib/ibismuh/whiteboard/workflow-store";
import { log } from "@/lib/ibismuh/log";

const routeLog = log.child({ mod: "whiteboard-scaffold" });

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST — the scaffold planner (E9 Phase A / E5):
 *   planner "native" (default) — the ZERO-AI rule-table planner (phase 1):
 *     builds a starter whiteboard project from the video's story scenes —
 *     narration copied per scene, placements from the keyword→library rule
 *     table, default camera, EMPTY event lists (the engine's fill law
 *     schedules the draws at render/playback). $0, deterministic.
 *   planner "llm" — E5 phase 2 (S73): the LLM reads the same scenes and
 *     proposes the concept assets + placements (metered through budget.ts's
 *     choke point; structural cards/camera/fill law stay the engine's). A
 *     gateway failure degrades to the native planner — honestly labeled in
 *     `plannerReport`, never a 500, never an invented board.
 * 409 when a project already exists (`force: true` regenerates — the
 * existing doc is discarded).
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json(
      { error: "Not a scene-based video — whiteboard applies to scene-format videos" },
      { status: 400 }
    );

  // Whiteboard workflow (M1 slice) — guided-mode sequencing gate: the
  // visuals stage (the scaffold IS the visuals run) cannot execute until the
  // storyboard is approved. Videos without a workflow are unaffected
  // (workflowActive:false — additive state, not a new gate).
  const wfGuard = await guardStageRun(id, "visuals");
  if (!wfGuard.ok)
    return NextResponse.json({ error: wfGuard.message, code: wfGuard.code }, { status: wfGuard.status });

  const scenes = parseScenes(video.scenes);
  if (scenes.length === 0)
    return NextResponse.json(
      { error: "Video has no scenes — generate the scene script first" },
      { status: 400 }
    );
  if (scenes.length > WB_BUDGETS.scenesPerProject)
    return NextResponse.json(
      { error: `${scenes.length} scenes exceed the ${WB_BUDGETS.scenesPerProject}-scene whiteboard project budget — trim the story first` },
      { status: 400 }
    );

  const body = await req.json().catch(() => ({}));
  const b = (body ?? {}) as Record<string, unknown>;
  const force = b.force === true;
  const planner = b.planner === "llm" ? "llm" : "native";
  // WB-01 — the EXPLICIT production intent (spec §5.5): an experimental
  // professional scaffold happens ONLY when the caller requests it. Any
  // other string is refused (authored intent is honored or refused —
  // never coerced to a default the caller did not choose).
  let productionIntent: WhiteboardProductionIntent | undefined;
  if (b.productionIntent !== undefined) {
    if (
      typeof b.productionIntent !== "string" ||
      !WB_PRODUCTION_INTENTS.includes(b.productionIntent as WhiteboardProductionIntent)
    ) {
      return NextResponse.json(
        { error: `productionIntent must be one of ${WB_PRODUCTION_INTENTS.join(" | ")}` },
        { status: 400 }
      );
    }
    productionIntent = b.productionIntent as WhiteboardProductionIntent;
  }
  const existing = parseWhiteboardDoc(video.whiteboardProject);
  if (existing && !force)
    return NextResponse.json(
      { error: "This video already has a whiteboard project — pass force: true to regenerate from the story" },
      { status: 409 }
    );

  // S137 — synthesize THIS video's title/close cards from its own topic and
  // store them as per-video upload assets BEFORE the library merge (the
  // S69 one-merge law: the validator, the renderers and the palette agree
  // on the asset universe by construction). The built-in structural cards
  // carry BENCHMARK text — without this, every non-heart video scaffolded
  // with another video's words on its board (the rendered receipt).
  // Idempotent per scaffold (force regenerates rewrite the same ids).
  const generatedCards = buildGeneratedCards({
    videoId: id,
    topic: video.topic ?? "",
    lastNarration: scenes[scenes.length - 1]?.narration ?? "",
  });
  // G16 — the per-scene keyword chips (the scene titles, handwritten by
  // the pen as narration anchors). Same upload/store law as the cards;
  // idempotent per scaffold.
  const keywordChips = buildKeywordChips({ videoId: id, scenes });
  const diagrams = planner === "native" ? buildProcessAssets({
    videoId: id, scenes, portrait: typeof b.width === "number" && typeof b.height === "number" && b.width <= b.height,
  }) : [];
  const scaffoldAssets = [...generatedCards, ...keywordChips, ...diagrams];
  for (const card of scaffoldAssets) {
    await replaceVideoUpload({ id: video.id, organizationId: video.organizationId }, card, auth.ctx.userId);
  }

  // The merged library loads ONCE, before either planner runs: the LLM
  // planner reads its catalog from the same merge the validator will
  // judge the output against (the S69 one-merge law — model, validator
  // and renderer agree on the asset universe by construction).
  const { lib } = await loadVideoLibrary(id);

  // S68 — optional board geometry (16:9 / 9:16 / 1:1 exports): absent or
  // out-of-band numbers fall back to the house 1920×1080@24 inside the
  // planner (the same clamp grammar the validator applies).
  const sceneInputs = scenes.map((s) => ({
    index: s.index,
    title: s.title,
    narration: s.narration,
  }));

  let project: ReturnType<typeof scaffoldWhiteboardProject>;
  let plannerReport: WhiteboardLlmPlannerReport | undefined = undefined;
  if (planner === "llm") {
    const llm = await scaffoldWhiteboardProjectLlm({
      scenes: sceneInputs,
      topic: video.topic ?? "",
      width: typeof b.width === "number" ? b.width : undefined,
      height: typeof b.height === "number" ? b.height : undefined,
      fps: typeof b.fps === "number" ? b.fps : undefined,
      catalog: buildPlannerCatalog(lib.assets.values(), WB_COMPOUNDS),
      generatedAssets: scaffoldAssets,
      profileId: typeof b.profileId === "string" ? b.profileId : undefined,
      compounds: WB_COMPOUNDS,
      // WB-01 — the same explicit creation contract both planners ride
      // (spec §7.4: equivalent admission semantics).
      ...(productionIntent !== undefined ? { productionIntent } : {}),
    });
    project = llm.project;
    plannerReport = llm.report;
  } else {
    project = scaffoldWhiteboardProject({
      scenes: sceneInputs,
      topic: video.topic ?? "",
      width: typeof b.width === "number" ? b.width : undefined,
      height: typeof b.height === "number" ? b.height : undefined,
      fps: typeof b.fps === "number" ? b.fps : undefined,
      generatedAssets: scaffoldAssets,
      profileId: typeof b.profileId === "string" ? b.profileId : undefined,
      // WB-P1 — the clock-fit law (the product seam opts in): the scaffold
      // authors each scene's clock to fit its own ink at natural draw
      // speed (the estimator rides the scheduler's own cost model). The
      // narrative lanes board ~20 extra strokes a narration-sized clock
      // cannot carry — without the fit, the cut truncates the cast
      // mid-draw (the delivered-frame receipt that caught it).
      fitSceneClockToInk: true,
      geometry: buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths }))),
      // WB-01 — the explicit experimental creation policy (spec §5.5).
      ...(productionIntent !== undefined ? { productionIntent } : {}),
    });
  }

  // Defense in depth: the planner's output passes the same validator any
  // client PUT would — one gate for every doc that lands in the column
  // (S69: against the merged library, uploads included).
  const validated = validateWhiteboardProject(project, lib.libraryIndex);
  if (!validated.project)
    return NextResponse.json(
      { error: "The scaffold produced an invalid project (engine bug — report it)", errors: validated.errors },
      { status: 500 }
    );
  project = validated.project;

  // WB-PLAYBOOKS Phase Two — the optional creation-time direction: the
  // creator picked a production playbook in the create flow. The scaffold
  // result resolves through the ONE resolver (fresh scaffold ⇒ every
  // origin is system_default, so the defaults land cleanly and
  // deterministically) and persists WITH its provenance meta. A failed
  // resolution (unknown id/version, retired) refuses the request with a
  // typed 422 — never a silent default direction.
  let playbookMeta: WhiteboardDoc["meta"] | undefined;
  let playbookName: string | undefined = undefined;
  if (typeof b.playbookId === "string") {
    const playbookVersion = typeof b.playbookVersion === "string" ? b.playbookVersion : undefined;
    if (!playbookVersion)
      return NextResponse.json(
        { error: "playbookVersion is required when a playbookId is named (versions are immutable — pin one)" },
        { status: 400 }
      );
    const resolution = resolvePlaybook({
      project,
      playbookId: b.playbookId,
      playbookVersion,
      lane: "whiteboard",
      applyScope: "unmodified-only",
    });
    if (!resolution.ok || !resolution.proposed) {
      return NextResponse.json(
        { error: `The requested production direction could not resolve — ${resolution.message ?? resolution.code}` },
        { status: 422 }
      );
    }
    project = resolution.proposed;
    playbookMeta = {
      ...(resolution.meta ?? {}),
      playbook: resolution.meta?.playbook
        ? { ...resolution.meta.playbook, appliedAt: new Date().toISOString() }
        : undefined,
    };
    playbookName = resolution.playbook?.name;
  }

  // WB-P1 — the visual narrative director's decision records ride the doc's
  // bookkeeping meta (additive; absent fields stay absent). The engine
  // never reads them — they are the audit trail of WHY every mark, cast
  // and counter landed where it landed. Marks are recorded when they
  // LANDED (the honest absence needs no row); ensembles and counters ride
  // their lane decisions with the narration evidence that earned them.
  const directorRecords = directorRecordsForProject(project.scenes);
  const directorMeta = {
    ...(directorRecords.marks.some((m) => m.mark !== null)
      ? { marks: directorRecords.marks.filter((m) => m.mark !== null) }
      : {}),
    ...(directorRecords.ensembles.length > 0 ? { ensembles: directorRecords.ensembles } : {}),
    ...(directorRecords.counters.length > 0 ? { counters: directorRecords.counters } : {}),
  };
  const docMeta: WhiteboardDoc["meta"] | undefined =
    Object.keys(directorMeta).length > 0 || playbookMeta?.playbook
      ? { ...(playbookMeta ?? {}), ...(Object.keys(directorMeta).length > 0 ? { director: directorMeta } : {}) }
      : undefined;

  await db.video.update({
    where: { id },
    data: {
      whiteboardProject: serializeWhiteboardDoc({
        rev: 1,
        project,
        ...(docMeta ? { meta: docMeta } : {}),
      }),
      // S119 — scaffolding IS whiteboard intent: pin the lane so the main
      // render button (and every bare caller — replays, auto-pilot) routes
      // to the engine. The row, the doc and the Studio the scaffold came
      // from now agree; a later explicit story mode in the render body
      // flips it back (render-lane.ts, the mode-drift law's admission twin).
      renderMode: "whiteboard",
    },
  });
  // A fresh doc stales whatever the previous doc rendered.
  await invalidateRenderedArtifacts(id);
  await db.video.update({
    where: { id },
    data: { hasVideo: false, videoDuration: null },
  });

  // Whiteboard workflow (M1 slice) — best-effort outcome recording: when a
  // workflow exists, this scaffold IS the visuals stage run. The native
  // planner is the $0 deterministic rule-table planner (declared as such —
  // no provider claimed); the LLM planner rides its own report. A recording
  // failure never fails the scaffold — the workflow panel can record the
  // stage explicitly afterwards.
  try {
    await recordStageOutcome(id, "visuals", {
      by: auth.ctx.userId,
      extraArtifacts: {
        planner: plannerReport ? `llm (${plannerReport.planner})` : "native (deterministic rule-table planner)",
      },
    });
  } catch (err) {
    if (!(err instanceof WorkflowError) || err.code !== "wb_workflow_not_initialized") {
      routeLog.error("workflow recording failed", err instanceof Error ? { message: err.message } : { detail: String(err) });
    }
  }

  return NextResponse.json({
    rev: 1,
    project,
    planner: plannerReport ? plannerReport.planner : "native",
    ...(playbookName ? { playbook: playbookName } : {}),
    ...(docMeta ? { meta: docMeta } : {}),
    ...(plannerReport ? { plannerReport } : {}),
  });
}
