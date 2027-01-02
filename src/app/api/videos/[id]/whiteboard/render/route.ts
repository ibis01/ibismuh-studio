import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { admitWhiteboardRender } from "@/lib/ibismuh/whiteboard/render-admission";

type Ctx = { params: Promise<{ id: string }> };

/** Native Whiteboard full render or explicit sceneId preview. */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  return admitWhiteboardRender(id,auth.ctx,body);
}
