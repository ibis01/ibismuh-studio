// GET /api/videos/[id]/whiteboard/anchors — slice 4 (Phase One §4.4): the
// preview's spoken-window parity.
//
// The whiteboard render schedules each scene's strokes inside the SPOKEN
// window when per-word voice anchors exist (W4 slice 3's ladder). The
// editor's preview used to schedule on the nominal window — the drawing
// paced against the narration differently than the delivered MP4 (the
// perceived desync). This endpoint serves the SAME anchors the render
// computes, from the SAME service (anchors-service.ts): the same voFiles
// mapping law, the same duration probes, the same ladder (ASR rung
// included — the render's asrAnchors:true shape).
//
// The response is additive-safe: `{ anchors: { [sceneId]: WordAnchors } }`
// where an ABSENT key means "this scene rides the estimator" — the preview
// applies exactly the same degradation the render applies (absent anchors
// schedule byte-for-byte like the pre-W4 planner, the slice-1 hard pin).
//
// Server-side memo: a content signature (project body + every standing
// scene WAV's size) keys a small LRU — the editor's refetches stay cheap
// and any narration/VO change recomputes honestly. Anchors are inputs,
// never stored state (the W4 law).

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { parseWhiteboardDoc } from "@/lib/ibismuh/whiteboard/whiteboard-planner";
import { resolveWhiteboardAnchorsForVideo } from "@/lib/ibismuh/whiteboard/anchors-service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({
    where: { id },
    select: { whiteboardProject: true },
  });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const doc = parseWhiteboardDoc(video.whiteboardProject);
  if (!doc) {
    // No (valid) whiteboard project — an empty anchors map is the honest
    // answer; the preview rides the estimator exactly like the render would.
    return NextResponse.json({ anchors: {}, note: "no whiteboard project" });
  }

  try {
    const anchors = await resolveWhiteboardAnchorsForVideo(id, doc.project, true);
    return NextResponse.json({ anchors });
  } catch (err) {
    // The ladder never fails the preview — degrade to the estimator with a
    // named breadcrumb, exactly like a scene-level degradation inside it.
    return NextResponse.json({
      anchors: {},
      note: `anchor resolution failed: ${err instanceof Error ? err.message.slice(0, 160) : String(err)}`,
    });
  }
}
