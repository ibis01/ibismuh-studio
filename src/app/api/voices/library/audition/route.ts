// POST /api/voices/library/audition — audition a library voice BEFORE
// selecting it (Programme V, Section 3: "Users must be able to audition
// voices before selection").
//
// The synthesis rides the SAME ttsSynthesize choke point with PER-PROVIDER
// overrides — the user's ACTIVE provider is never switched, no artifact is
// written, and the response is a one-shot WAV (Cache-Control: no-store).
// This is the /api/settings/voices/preview lane's sibling: that previews
// the ACTIVE provider's voices; this auditions ANY library voice.
//
// Budget + pacing + 429 handling ride aiCall like every other TTS call.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { parseJson, ApiValidationError } from "@/lib/ibismuh/validation";
import { z } from "zod";
import { getCapability } from "@/lib/ibismuh/providers/settings";
import { isHttpStockPreviewProvider,HttpStockPreviewError } from "@/lib/ibismuh/providers/http-stock-voice-preview";
import { auditionConfiguredHttpStockVoice } from "@/lib/ibismuh/providers/http-stock-voice-audition";
import { VOICE_LIBRARY_AUDITION_TEXT,auditionVoice } from "@/lib/ibismuh/voice-library";
import { auditionDirectVoice } from "@/lib/ibismuh/providers/direct-voice";
import { LocalNarrationError } from "@/lib/ibismuh/providers/story-local-tts";
import { aiCall } from "@/lib/ibismuh/budget";
import { hitSharedBucket } from "@/lib/ibismuh/shared-rate-limit";
import { isLegacyDirectSelection } from "@/lib/ibismuh/legacy-voice-selection";

const auditionSchema = z.object({
  provider: z.string().trim().min(1).max(40),
  voiceId: z.string().min(1).max(200).refine(value=>value.trim().length>0),
  text: z.string().trim().max(300).optional(),
  transport: z.enum(["http", "local-direct"]).optional(),
  speed: z.number().min(0.5).max(2).optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: the credential reads below are per-user

  // Auditions synthesize REAL provider audio — the per-user throttle keeps
  // a runaway picker from burning a provider's quota (shared-rate-limit law).
  const gate = await hitSharedBucket(`vl-audition:${auth.ctx.userId}`, 20);
  if (!gate.ok) {
    return NextResponse.json(
      { error: "Too many auditions in a row — take a breath and try again in a minute" },
      { status: 429 },
    );
  }

  let body;
  try {
    body = await parseJson(req, auditionSchema);
  } catch (err) {
    if (err instanceof ApiValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }

  try {
    if (body.transport === "local-direct") {
      const { part } = await auditionDirectVoice({ ...body, signal: req.signal });
      return new NextResponse(new Uint8Array(part.wav), {
        headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store", "X-Studio-Voice-Transport": "local-direct" },
      });
    }
    // A namespaced local voice cannot silently fall into an HTTP provider.
    if (isLegacyDirectSelection(body.voiceId)) {
      return NextResponse.json({ error: "Select the explicit direct local audition" }, { status: 400 });
    }
    // Exact active local HTTP preview only; the generic override lane below
    // cannot safely infer a mounted voice or account attribution. No switch,
    // fallback, retry, shared cached audition, or direct voice invocation.
    if(isHttpStockPreviewProvider(body.provider)){
      try{
        const config=await getCapability("tts");
        const wav=await auditionConfiguredHttpStockVoice(config,{provider:body.provider,voiceId:body.voiceId,text:body.text||VOICE_LIBRARY_AUDITION_TEXT,speed:body.speed??1},req.signal);
        return new NextResponse(new Uint8Array(wav),{headers:{"Content-Type":"audio/wav","Cache-Control":"no-store","X-Studio-Voice-Transport":"http"}});
      }catch(err){return NextResponse.json({error:err instanceof HttpStockPreviewError?err.message:"Local voice audition unavailable"},{status:err instanceof HttpStockPreviewError?err.status:502});}
    }
    const wav = await aiCall(
      "tts",
      `voice-library-audition(${body.provider}/${body.voiceId.trim()})`,
      () => auditionVoice({ provider: body.provider, voiceId: body.voiceId.trim(), text: body.text, speed: body.speed }),
      { attempts: 2, baseDelayMs: 4000 },
    );
    return new NextResponse(new Uint8Array(wav), {
      headers: {
        "Content-Type": "audio/wav",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof LocalNarrationError) return NextResponse.json({ error: err.message }, { status: err.status });
    const message = err instanceof Error ? err.message : String(err);
    // Unconfigured providers are a 409 (an honest "wire it up first"), not a 500.
    if (/not configured yet/.test(message)) {
      return NextResponse.json({ error: message }, { status: 409 });
    }
    return NextResponse.json({ error: message.slice(0, 300) }, { status: 502 });
  }
}
