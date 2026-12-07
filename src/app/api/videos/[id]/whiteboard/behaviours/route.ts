import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { videoDir } from "@/lib/ibismuh/ai";
import { sceneWavFile } from "@/lib/ibismuh/story";
import { wavDurationSec } from "@/lib/ibismuh/wav";
import { validateWhiteboardProject } from "@/lib/ibismuh/whiteboard/storyboard";
import { parseWhiteboardDoc, serializeWhiteboardDoc } from "@/lib/ibismuh/whiteboard/whiteboard-planner";
import { invalidateRenderedArtifacts } from "@/lib/ibismuh/render";
import { loadVideoLibrary } from "@/lib/ibismuh/whiteboard/asset-store";
import { buildGeometry, scheduleScene, sceneDurationMs } from "@/lib/ibismuh/whiteboard/timing";
import { compileBehaviours, entranceFromPlacement } from "@/lib/ibismuh/whiteboard/behaviours";

type Ctx = { params: Promise<{ id: string }> };

/**
 * The ELEMENT BEHAVIOUR COMPILE route (the parity review's Phase 3): lower
 * one scene's behaviour specs into the EXISTING event grammar, server-side.
 *
 * POST { sceneId, rev? }
 *   → { rev, project, report } — the same save contract the choreography
 *     route rides (validate → rev check → save → invalidate).
 *
 * THE ONE-WRITER LAW (the choreography.ts precedent): the compile runs
 * against the render's OWN schedule (the fill law's output on the scene's
 * effective clock — measured VO for `scene-<n>` ids, the estimate
 * otherwise), and its emitted move_object events are written back as
 * EXPLICIT authored events (senior — the fill law never re-times them).
 * An element whose entrance compiles gets its placement RE-SEATED to the
 * entrance's FROM offset (entranceFromPlacement) — the engine interpolates
 * from wherever the scene places it, so a true move-in needs the from-state
 * in the doc. The specs stay in `scene.behaviours` (the recorded intent the
 * editor re-compiles from).
 *
 * The report rides the response verbatim: what applied, what the guards
 * refused and why (the honest contract — fade/erase stages name their
 * future slice or their board-policy writer; nothing silently half-applies).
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
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const sceneId = typeof body?.sceneId === "string" ? body.sceneId : null;
  if (!sceneId)
    return NextResponse.json({ error: "sceneId is required" }, { status: 400 });

  const doc = parseWhiteboardDoc(video.whiteboardProject);
  if (!doc?.project)
    return NextResponse.json({ error: "No whiteboard to compile" }, { status: 400 });
  const scene = doc.project.scenes.find((s) => s.id === sceneId);
  if (!scene)
    return NextResponse.json({ error: `No scene "${sceneId}" in this whiteboard` }, { status: 404 });
  if (scene.behaviours === undefined || Object.keys(scene.behaviours).length === 0) {
    return NextResponse.json({ error: `Scene "${sceneId}" carries no behaviour specs to compile` }, { status: 400 });
  }

  // The clock: the SAME mapping law the GET route rides — measured WAV
  // durations for `scene-<n>` ids, the narration estimate otherwise.
  const { lib } = await loadVideoLibrary(id);
  const dir = videoDir(id);
  const m = /^scene-(\d+)$/.exec(scene.id);
  let voMs: number | null = null;
  if (m) {
    const index = Number(m[1]);
    if (Number.isInteger(index) && index >= 1 && index <= 999) {
      const wav = path.join(dir, sceneWavFile(index));
      if (fs.existsSync(wav)) {
        try {
          const sec = wavDurationSec(fs.readFileSync(wav));
          if (sec > 0) voMs = Math.round(sec * 1000);
        } catch {
          /* unreadable/odd header → the scene rides the estimate */
        }
      }
    }
  }
  const durationMs = sceneDurationMs(scene, voMs);
  const geometry = buildGeometry(
    [...lib.extracted.entries()].map(([entryId, ex]) => ({ id: entryId, paths: ex.paths }))
  );
  const schedule = scheduleScene(scene, durationMs, geometry);

  // The compile: behaviour specs → ordinary move_object events over the
  // scene's own guards. The compile itself never throws on junk specs (the
  // validator refuses those at save); the guards REPORT instead.
  const { events, report } = compileBehaviours({
    scene,
    width: doc.project.width,
    height: doc.project.height,
    durationMs,
    schedule,
  });

  // The entrance re-seats: every element whose enter stage compiled gets
  // its placement moved to the entrance's FROM offset (the doc carries the
  // from-state; the compiled move animates it to the authored seat).
  let staged = { ...scene, animations: [...scene.animations, ...events] };
  const specs = scene.behaviours ?? {};
  for (const key of Object.keys(specs)) {
    const spec = specs[key];
    if (spec === undefined) continue; // unreachable: keys iterate the record
    const enter = spec.enter ?? "draw";
    if (enter === "move" || enter === "bounce" || enter === "drag") {
      const reseated = entranceFromPlacement(staged, key);
      if (reseated !== null) staged = reseated.scene;
    }
  }

  // The engine validator against the merged library — the same gate the
  // PUT route rides; its error strings go back verbatim.
  const validated = validateWhiteboardProject(
    { ...doc.project, scenes: doc.project.scenes.map((s) => (s.id === sceneId ? staged : s)) },
    lib.libraryIndex
  );
  if (!validated.project)
    return NextResponse.json({ errors: validated.errors }, { status: 400 });

  // Advisory concurrency (the PUT route's law).
  const bodyRev = body?.rev;
  if (typeof bodyRev === "number" && Number.isInteger(bodyRev) && bodyRev !== doc.rev) {
    return NextResponse.json(
      {
        error: `This whiteboard changed under you — server rev ${doc.rev}, you saved against ${bodyRev}`,
        current: { rev: doc.rev, project: doc.project },
      },
      { status: 409 }
    );
  }

  const rev = doc.rev + 1;
  await db.video.update({
    where: { id },
    data: { whiteboardProject: serializeWhiteboardDoc({ rev, project: validated.project }) },
  });
  await invalidateRenderedArtifacts(id);
  await db.video.update({
    where: { id },
    data: { hasVideo: false, videoDuration: null },
  });

  return NextResponse.json({ rev, project: validated.project, report, compiledMs: Math.round(durationMs) });
}
