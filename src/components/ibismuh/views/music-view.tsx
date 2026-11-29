"use client";

import { AudioLines, Music2, Globe } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
 */
export function MusicView() {
  return (
    <div className="space-y-6">
      {/* Header — matches the Voice Studio / Cast / World page anatomy */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-brand-gradient glow-brand-soft flex items-center justify-center shrink-0">
            <Music2 className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-lg leading-tight">Music Library</p>
            <p className="text-xs text-muted-foreground leading-relaxed max-w-xl">
              Background music for every video — manage your licensed tracks,
              upload your own, or acquire free, license-verified audio from
              official public APIs. Acquired tracks land here automatically.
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
      <MusicLibrarySection />

      {/* Acquire free music — search official APIs, verify license, download.
          The same component Settings used; unchanged behavior, better home. */}
      <MusicAcquisitionPanel />
    </div>
  );
}
