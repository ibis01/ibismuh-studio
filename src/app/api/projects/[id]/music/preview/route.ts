// Native audition of exact approved whole-program mix, never a second mix law.
import { NextRequest, NextResponse } from "next/server";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { requireUser, orgId } from "@/lib/ibismuh/tenant";
import { errorResponse, HttpError, loadProjectRow } from "@/lib/ibismuh/dto-mappers";
import { parseApprovedMusic, validatedStudioMusic } from "@/lib/ibismuh/studio-music";
import { isNativeClassicLocal } from "@/lib/ibismuh/studio-catalogs";
import { renderStudioMusicMix } from "@/lib/ibismuh/studio-audio-mix";
import { runProcess } from "@/lib/ibismuh/proc";
export const dynamic = "force-dynamic";
// CPU-bound whole program previews, deliberately limited per process/org.
const active = new Set<string>();
export async function GET(req: NextRequest, { params }: {
    params: Promise<{
        id: string;
    }>;
}) {
    const auth = await requireUser(req);
    if (!auth.ok)
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    auth.enter();
    const organization = orgId();
    let scratch: string | null = null, held = false;
    try {
        const project = await loadProjectRow((await params).id);
        const pick = parseApprovedMusic(project.musicSelectionJson);
        if (!pick)
            throw new HttpError(409, "approve a music track before auditioning the mix");
        if (active.has(organization) || active.size >= 2)
            return NextResponse.json({ error: "audio preview is busy; retry shortly" }, { status: 429, headers: { "Retry-After": "10" } });
        active.add(organization);
        held = true;
        const start = Number(req.nextUrl.searchParams.get("startSec") ?? 0), want = Number(req.nextUrl.searchParams.get("durationSec") ?? 20);
        if (!Number.isFinite(start) || start < 0 || start >= pick.durationMs / 1000 || !Number.isFinite(want) || want < 1 || want > 30)
            throw new HttpError(400, "preview window must be inside the composition and between 1 and 30 seconds");
        scratch = await mkdtemp(path.join(os.tmpdir(), "studio-mix-preview-"));
        const input = await validatedStudioMusic(project, pick, scratch);
        if (!input)
            throw new HttpError(409, "music approval missing");
        const mix = await renderStudioMusicMix({ ...input, scratch, checkCancelled: async () => { if (req.signal.aborted)
                throw new Error("preview cancelled"); } });
        const clip = path.join(scratch, "preview.wav");
        const duration = Math.min(want, pick.durationMs / 1000 - start);
        await runProcess("ffmpeg", ["-y", "-ss", String(start), "-i", mix.audioPath, "-t", String(duration), "-c:a", "pcm_s16le", clip], { timeoutMs: 30000, label: "Studio mix audition window" });
        if(isNativeClassicLocal(project.lane,project.voice)||pick.mixRecipe!==undefined){
            const current=await loadProjectRow(project.id);
            if((pick.mixRecipe!==undefined?current.lane!=="story":!isNativeClassicLocal(current.lane,current.voice))||parseApprovedMusic(current.musicSelectionJson)?.fingerprint!==pick.fingerprint)
                throw new HttpError(409,pick.mixRecipe!==undefined?"Speech-first approval changed during audition":"Classic music approval changed during audition");
            await validatedStudioMusic(current,pick);
        }
        const bytes = await readFile(clip);
        return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": "audio/wav", "Content-Length": String(bytes.length), "Cache-Control": "private, no-store", "X-Music-Mix-Fingerprint": pick.fingerprint } });
    }
    catch (e) {
        return errorResponse(e);
    }
    finally {
        if (held)
            active.delete(organization);
        if (scratch)
            await rm(scratch, { recursive: true, force: true }).catch(() => { });
    }
}
