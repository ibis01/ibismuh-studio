// POST /api/projects/:id/repair — the scoped repair operation (Workstream B).
//
// ONE declared op bound to ONE scene. The op must seat in the lane's
// registry repairOperations (fail closed), the current plan must exist,
// and the result is a NEW plan revision linked to the amended one —
// never an in-place rewrite. The response carries the new revision, the
// changed scene, affected assets, and the stages that must rerun.

import { isStoryTransitionStyle } from "@/lib/ibismuh/story-boundary";
import { NextRequest, NextResponse } from "next/server";
import { repairProject, type RepairInput } from "@/lib/ibismuh/pipeline";
import { getProjectState } from "@/lib/ibismuh/repo";
import { errorResponse } from "@/lib/ibismuh/dto-mappers";
import { requireUser } from "@/lib/ibismuh/tenant";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  // The audit's F-2: the projects/assets lane admits through the SAME gate
  // every content lane uses — signature-only middleware checks never
  // replace the route-level guard (revoked sessions, bearers of any org,
  // and the shared rate limiter all live here).
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: orgId() + the tenant-db query guard

  try {
    const { id } = await params;
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "body must be JSON" }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error:"body must be a JSON object" }, {status:400});
    const b = body as Record<string, unknown>;
    if (typeof b.op !== "string" || b.op.length === 0) {
      return NextResponse.json({ error: "op is required (a registry repair-operation id)" }, { status: 400 });
    }
    if (b.op !== "scene-transition" && (typeof b.instruction !== "string" || b.instruction.trim().length === 0)) {
      return NextResponse.json({ error: "instruction is required" }, { status: 400 });
    }
    let input: RepairInput;
    if (b.op === "scene-transition") {
      const t = b.transition as Record<string,unknown> | null;
      if(typeof b.sceneRef!=="string" || typeof b.expectedPlanRevisionId!=="string" || typeof b.expectedPlanFingerprint!=="string" ||
        !t || typeof t!=="object" || !isStoryTransitionStyle(t.style) || typeof t.durationMs!=="number" || !Number.isSafeInteger(t.durationMs) || (b.resetLegacyBoundaries!==undefined&&typeof b.resetLegacyBoundaries!=="boolean"))
        return NextResponse.json({error:"typed Story boundary and expected revision/fingerprint required"},{status:400});
      input={op:b.op,sceneRef:b.sceneRef,expectedPlanRevisionId:b.expectedPlanRevisionId,expectedPlanFingerprint:b.expectedPlanFingerprint,transition:{style:t.style,durationMs:t.durationMs},...(b.resetLegacyBoundaries===true?{resetLegacyBoundaries:true}:{})};
    } else input={op:b.op,...(typeof b.sceneRef==="string"?{sceneRef:b.sceneRef}:{}),instruction:typeof b.instruction==="string"?b.instruction:undefined};
    const result = await repairProject(id, input);
    const state = await getProjectState(id);
    return NextResponse.json({ ...result, state }, { status: 200 });
  } catch (err) {
    return errorResponse(err);
  }
}
