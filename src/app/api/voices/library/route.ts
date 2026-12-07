// GET /api/voices/library — the unified voice library (Programme V, Section
// 3): ONE catalog across every configured TTS provider, with metadata
// (locale, gender where the provider states it, styles, emotion support,
// availability, commercial restrictions) and the Director's narration-style
// catalog. Filters: language, gender, provider, readyOnly, query.
//
// Availability is the CALLING user's credential truth (settings.ts) — the
// same user could see different availability on another deployment; the
// route never assumes.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { unifiedVoiceLibrary, filterVoiceLibrary, type VoiceLibraryQuery } from "@/lib/ibismuh/voice-library";

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: per-user credential truth below

  const url = new URL(req.url);
  const q: VoiceLibraryQuery = {
    language: url.searchParams.get("language") ?? undefined,
    gender: (url.searchParams.get("gender") as "female" | "male" | null) ?? undefined,
    provider: url.searchParams.get("provider") ?? undefined,
    readyOnly: url.searchParams.get("readyOnly") === "1" || url.searchParams.get("readyOnly") === "true",
    query: url.searchParams.get("query") ?? undefined,
  };

  const library = await unifiedVoiceLibrary();
  const entries = filterVoiceLibrary(library.entries, q);

  return NextResponse.json(
    {
      version: library.version,
      total: library.entries.length,
      matched: entries.length,
      narrationStyles: library.narrationStyles,
      entries,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
