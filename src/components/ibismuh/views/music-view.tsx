"use client";

import { useState } from "react";
import { OriginalMusicWorkshop } from "@/components/ibismuh/original-music-workshop";
import { AudioLines, Music2, Globe, Mic, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useAppStore } from "@/lib/store";
import { MusicLibrarySection } from "@/components/ibismuh/settings-music";
import { MusicAcquisitionPanel } from "@/components/ibismuh/music-director-panel";

/**
 * Music Library (Assets) — the background-music workspace.
 *
 * The library (tracks, toggle, delete, upload) and the acquisition panel
 * (search free music, verify license, acquire) used to live in Settings
 * under a "Music" section, sandwiched between AI-provider config and
 * pipeline-threshold sliders. That was a category error: the library is an
 * ASSET (like Cast and World), and acquisition is an active workflow (search,
 * preview, download), not a preference.
 *
 * This view gives background music its own first-class page under the Assets
 * group, mirroring how Voice Studio owns narration. Settings keeps only
 * pipeline configuration; the music lifecycle lives here.
 *
 * The two panels are the SAME components Settings used — no behavior change,
 * just a better home. The library reloads itself via the music-library event
 * when an acquisition completes, so the two stay in sync without a shared
 * parent state.
 *
 * Cross-link: the bottom of this page points at Voice Studio (narration),
 * and Voice Studio points back here — the two audio workspaces are separate
 * pages (different usage frequency, different mental models) but stay
 * connected so a user finishing one can jump to the other.
 */
export function MusicView() {
  const setView = useAppStore((s) => s.setView);
  const [libraryVersion,setLibraryVersion]=useState(0);

  return (
    // 2026-12 density law — compact page rhythm.
    <div className="space-y-5">
      {/* Header — matches the Voice Studio / Cast / World page anatomy */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-brand-gradient glow-brand-soft flex items-center justify-center shrink-0">
            <Music2 className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-lg leading-tight">Music Library</p>
            <p className="text-xs text-muted-foreground leading-relaxed max-w-xl">
              Create original background music with the Studio composer or manage rights-verified tracks. Native Story supports explicit track and scene-cue approvals today; other native lanes will be integrated individually.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 shrink-0">
          <Badge
            variant="outline"
            className="border-white/15 bg-white/5 text-zinc-300 text-xs"
          >
            <Globe className="h-3 w-3 mr-1" />
            $0 · license-verified
          </Badge>
          <Badge
            variant="outline"
            className="border-white/15 bg-white/5 text-zinc-300 text-xs"
          >
            <AudioLines className="h-3 w-3 mr-1" />
            Original + acquired
          </Badge>
        </div>
      </div>

      {/* Track library — list, toggle active, delete, upload, volume.
          The same component Settings used; unchanged behavior, better home. */}
      <OriginalMusicWorkshop onApproved={()=>setLibraryVersion(n=>n+1)}/>
      <MusicLibrarySection key={libraryVersion}/>

      {/* Acquire free music — search official APIs, verify license, download.
          The same component Settings used; unchanged behavior, better home. */}
      <MusicAcquisitionPanel />

      {/* Cross-link — narration lives in Voice Studio. The two audio
          workspaces are separate pages (different frequency, different
          mental model) but stay connected so a user finishing background
          music can jump to narration in one click. */}
      <button
        type="button"
        onClick={() => setView("voice")}
        className="tf-focusable w-full flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.02] px-4 py-3 text-left hover:bg-white/[0.04] transition-colors group"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-brand-gradient/60 flex items-center justify-center shrink-0">
            <Mic className="h-4 w-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium">Need a narrator?</p>
            <p className="text-xs text-muted-foreground">
              Voice Studio — narration voices, cloning &amp; pronunciation
            </p>
          </div>
        </div>
        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all shrink-0" />
      </button>
    </div>
  );
}
