import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { errorResponse } from "@/lib/ibismuh/dto-mappers";
import { approveStudioMusic, getStudioMusic } from "@/lib/ibismuh/studio-music";
export const dynamic = "force-dynamic";
type Ctx = {
    params: Promise<{
        id: string;
    }>;
};
export async function GET(req: NextRequest, ctx: Ctx) { const auth = await requireUser(req); if (!auth.ok)
    return NextResponse.json({ error: auth.error }, { status: auth.status }); auth.enter(); try {
    return NextResponse.json(await getStudioMusic((await ctx.params).id), { headers: { "Cache-Control": "private, no-store" } });
}
catch (e) {
    return errorResponse(e);
} }
export async function PUT(req: NextRequest, ctx: Ctx) { const auth = await requireUser(req); if (!auth.ok)
    return NextResponse.json({ error: auth.error }, { status: auth.status }); auth.enter(); try {
    return NextResponse.json(await approveStudioMusic((await ctx.params).id, await req.json().catch(() => null)));
}
catch (e) {
    return errorResponse(e);
} }
