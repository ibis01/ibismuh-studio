// Story visual preview requests are durable jobs, never CPU work in HTTP.
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { errorResponse, readJsonBody, HttpError } from "@/lib/ibismuh/dto-mappers";
import { requestStoryTransitionPreview, getStoryTransitionPreview, cancelStoryTransitionPreview } from "@/lib/ibismuh/story-transition-preview";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const noStore = { "Cache-Control": "private, no-store" };
const validId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: noStore });
  auth.enter();
  try {
    const {id}=await ctx.params;
    const ref=req.nextUrl.searchParams.get("sceneRef");
    if (!validId(ref)) throw new HttpError(400,"sceneRef is required");
    return NextResponse.json({ preview:await getStoryTransitionPreview(id,ref) },{headers:noStore});
  } catch(e) { return errorResponse(e); }
}
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth=await requireUser(req);
  if (!auth.ok) return NextResponse.json({error:auth.error},{status:auth.status,headers:noStore});
  auth.enter();
  try {
    const {id}=await ctx.params,body=await readJsonBody(req);
    if (body.action === "request") {
      if (!validId(body.sceneRef)||!validId(body.expectedPlanRevisionId)||typeof body.expectedPlanFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(body.expectedPlanFingerprint))
        throw new HttpError(400,"current scene, plan revision and fingerprint are required");
      const preview=await requestStoryTransitionPreview(id,{sceneRef:body.sceneRef,expectedPlanRevisionId:body.expectedPlanRevisionId,expectedPlanFingerprint:body.expectedPlanFingerprint});
      return NextResponse.json({preview},{status:202,headers:noStore});
    }
    if (body.action==="cancel"&&validId(body.previewId))
      return NextResponse.json({preview:await cancelStoryTransitionPreview(id,body.previewId)},{headers:noStore});
    throw new HttpError(400,"action must be request or cancel");
  } catch(e) { return errorResponse(e); }
}
