// POST /api/settings/voices/preview — "hear it before you pick it".
//
// Body: { voice: "jam" | "alloy" | …,  (id from the ACTIVE tts provider catalog)
//        text?: "your own line",    (T-4.11 — one-off, never cached)
//        speed?: 1.3 }              (S11 — the pace audition: hear the
//                                    narrator at the staged tempo) }
// 200: the short preview WAV (Content-Type: audio/wav) — cached per
//      provider/model/voice/pace, so repeat clicks are free.
// 400: unknown voice / provider not configured / pace out of range.
//
// Drives the ▶ buttons inside every voice picker — and, since S11, the
// studio pacing control's audition.

import { hitSharedBucket } from "@/lib/ibismuh/shared-rate-limit";
import { auditionDirectVoice } from "@/lib/ibismuh/providers/direct-voice";
import { LocalNarrationError } from "@/lib/ibismuh/providers/story-local-tts";
import { isLegacyDirectSelection } from "@/lib/ibismuh/legacy-voice-selection";
import { NextRequest, NextResponse } from "next/server";
import { isHttpStockPreviewProvider,HttpStockPreviewError } from "@/lib/ibismuh/providers/http-stock-voice-preview";
import { auditionConfiguredHttpStockVoice } from "@/lib/ibismuh/providers/http-stock-voice-audition";
import { VOICE_PREVIEW_TEXT,getVoicePreview, resolvePreviewVoice } from "@/lib/ibismuh/voice-preview";
import { requireUser } from "@/lib/ibismuh/tenant";
import { errorText } from "@/lib/ibismuh/redact";

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  let body: { voice?: unknown; text?: unknown; speed?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON: { voice }" }, { status: 400 });
  }

  const rawVoice=typeof body.voice==="string"?body.voice:"";
  const voice = rawVoice.trim();
  if (!voice) {
    return NextResponse.json({ error: "Pick a voice to preview" }, { status: 400 });
  }
  // T-4.11 — optional one-off line (≤200 chars) for the pronunciation test row.
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 200) : "";
  // S11 — optional pace for the studio's pacing audition. Hostile values
  // die here, before any synthesis work (same range as ttsSpeed).
  let speed = 1;
  if (body.speed !== undefined && body.speed !== null) {
    const n = typeof body.speed === "number" ? body.speed : Number(body.speed);
    if (!Number.isFinite(n) || n < 0.5 || n > 2) {
      return NextResponse.json({ error: "Pick a pace between 0.5× and 2×" }, { status: 400 });
    }
    speed = n;
  }

  if(isLegacyDirectSelection(voice)){
    const gate=await hitSharedBucket(`vl-audition:${auth.ctx.userId}`,20);
    if(!gate.ok)return NextResponse.json({error:"Too many auditions in a row; try again later"},{status:429,headers:{"Retry-After":String(gate.retryAfterSec)}});
    if(rawVoice!==voice)return NextResponse.json({error:"Choose the exact installed local voice ID without whitespace"},{status:400});
    try{
      const r=await auditionDirectVoice({provider:voice.split(":")[0],voiceId:voice,text,speed,signal:req.signal});
      return new NextResponse(new Uint8Array(r.part.wav),{headers:{"Content-Type":"audio/wav","Cache-Control":"no-store","X-Studio-Voice-Transport":"local-direct"}});
    }catch(err){return NextResponse.json({error:errorText(err,"Local voice unavailable")},{status:err instanceof LocalNarrationError?err.status:502});}
  }
  const { known, config } = await resolvePreviewVoice(voice);
  // Local HTTP stock auditions are explicit one-shot previews. Do not
  // sanitize to OpenAI, re-resolve a provider, or use the old shared cache.
  if(isHttpStockPreviewProvider(config.provider)){
    const gate=await hitSharedBucket(`vl-audition:${auth.ctx.userId}`,20);
    if(!gate.ok)return NextResponse.json({error:"Too many auditions in a row; try again later"},{status:429,headers:{"Retry-After":String(gate.retryAfterSec)}});
    try{
      const wav=await auditionConfiguredHttpStockVoice(config,{provider:config.provider,voiceId:rawVoice,text:text||VOICE_PREVIEW_TEXT,speed},req.signal);
      return new NextResponse(new Uint8Array(wav),{headers:{"Content-Type":"audio/wav","Cache-Control":"no-store","X-Studio-Voice-Transport":"http"}});
    }catch(err){return NextResponse.json({error:err instanceof HttpStockPreviewError?err.message:"Local voice audition unavailable"},{status:err instanceof HttpStockPreviewError?err.status:502});}
  }
  if (!known) {
    return NextResponse.json(
      { error: `Voice "${voice}" is not in the active provider's catalog` },
      { status: 400 }
    );
  }
  if (config.provider !== "zai" && !config.apiKey?.trim()) {
    return NextResponse.json(
      { error: `No API key set for the ${config.provider} voiceover provider (Settings → AI Providers)` },
      { status: 400 }
    );
  }

  try {
    const wav = await getVoicePreview(voice, text || undefined, speed);
    return new NextResponse(new Uint8Array(wav), {
      headers: {
        "Content-Type": "audio/wav",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = errorText(err, "Preview failed");
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
