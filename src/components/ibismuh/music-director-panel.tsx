"use client";

// Music Director V2 — the recommend → preview → EXPLICIT approve → apply
// surface, plus the V2.1 controlled-acquisition panel (search the active
// channel, inspect the license evidence, acquire through the 10-step
// pipeline). THE LAW the UI mirrors: a recommendation is a proposal with
// evidence; only an explicit approval applies; refusals surface verbatim
// (never swallowed into a silent fallback).

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sparkles,
  BadgeCheck,
  ShieldAlert,
  ThumbsUp,
  CheckCircle2,
  Download,
  Search,
  Globe,
  ChevronDown,
  ChevronUp,
  CircleSlash,
} from "lucide-react";
import { toast } from "sonner";
import { TrackPreviewButton, type MusicTrackDTO } from "@/components/ibismuh/music-controls";

// ---------- shared types (server mirrors in music-director.ts / music-acquisition.ts) ----------

interface DirectorCandidate {
  trackId: string;
  name: string;
  moodTags: string[];
  durationSec: number;
  category: string;
  score: number;
  tierBonus: number;
  rankKey: number;
  reasons: string[];
  commercialEligible: boolean;
  badge: {
    category: string;
    label: string;
    licenseType: string;
    licenseUrl: string | null;
    attributionRequired: boolean;
    attributionText: string | null;
    territory: string;
    expiry: string | null;
  } | null;
  costMicros: number;
}

interface DirectorRecord {
  id: string;
  videoId: string;
  status: "recommended" | "approved" | "dismissed" | "applied";
  mood: string | null;
  monetized: boolean;
  recommendedTrackId: string | null;
  approvedTrackId: string | null;
  approvedAt: string | null;
  appliedAt: string | null;
}

interface AcquisitionCandidate {
  /** Openverse candidates carry the stable UUID; Commons candidates use title. */
  assetId?: string;
  title: string;
  pageUrl: string;
  fileUrl: string | null;
  mime: string | null;
  sizeBytes: number | null;
  licenseShortName: string | null;
  licenseUrl: string | null;
  artist: string | null;
  attributionRequired: boolean;
  licenseAllowed: boolean;
  licenseRefusalReason: string | null;
}

interface AcquisitionChannel {
  id: string;
  label: string;
  status: "active" | "blocked" | "manual_only";
  blockedReason?: string;
  licenseShape: string;
}

interface AcquisitionStep {
  step: number;
  name: string;
  ok: boolean;
  detail: string;
}

// ---------- the category badge (the badge law mirrored) ----------

const CATEGORY_STYLE: Record<string, string> = {
  platform_owned: "bg-emerald-500/15 text-emerald-300 border-emerald-500/20",
  org_owned_verified: "bg-sky-500/15 text-sky-300 border-sky-500/20",
  verified_free_license: "bg-teal-500/15 text-teal-300 border-teal-500/20",
  platform_licensed_commercial: "bg-amber-500/15 text-amber-300 border-amber-500/20",
  unverified: "bg-red-500/15 text-red-300 border-red-500/20",
};

const CATEGORY_LABEL: Record<string, string> = {
  platform_owned: "Ibismuh Original",
  org_owned_verified: "Org-licensed",
  verified_free_license: "Free license (verified)",
  platform_licensed_commercial: "Commercial (licensed)",
  unverified: "Unverified",
};

function CategoryBadge({ category, licenseType }: { category: string; licenseType?: string | null }) {
  if (category === "unverified")
    return (
      <span className={`inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full border ${CATEGORY_STYLE.unverified}`}>
        <ShieldAlert className="h-3 w-3" /> Unverified
      </span>
    );
  return (
    <span className={`inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full border ${CATEGORY_STYLE[category] ?? CATEGORY_STYLE.unverified}`}>
      <BadgeCheck className="h-3 w-3" /> {CATEGORY_LABEL[category] ?? category}
      {licenseType ? <span className="opacity-70">· {licenseType}</span> : null}
    </span>
  );
}

const post = async (url: string, body: unknown) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error((data.error as string) ?? `Request failed (${res.status})`);
  return data;
};

// ---------- the panel ----------

export function MusicDirectorPanel({ videoId }: { videoId: string }) {
  const [record, setRecord] = useState<DirectorRecord | null>(null);
  const [candidates, setCandidates] = useState<DirectorCandidate[]>([]);
  const [tracks, setTracks] = useState<MusicTrackDTO[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  /** Fetch the Director state + the library — returns the data; the CALLER
   *  applies it to state (the effect keeps its setState inside the .then). */
  const fetchState = useCallback(async () => {
    const [dirRes, libRes] = await Promise.all([
      fetch(`/api/videos/${videoId}/music-director`, { cache: "no-store" }),
      fetch("/api/music", { cache: "no-store" }),
    ]);
    const dir = dirRes.ok
      ? ((await dirRes.json()) as { record: DirectorRecord | null; candidates: DirectorCandidate[] })
      : { record: null, candidates: [] };
    const lib = libRes.ok ? ((await libRes.json()) as { tracks: MusicTrackDTO[] }) : { tracks: [] };
    return { record: dir.record, candidates: dir.candidates ?? [], tracks: lib.tracks ?? [] };
  }, [videoId]);

  useEffect(() => {
    void fetchState()
      .then((s) => {
        setRecord(s.record);
        setCandidates(s.candidates);
        setTracks(s.tracks);
      })
      .catch(() => {
        /* the panel degrades silently on network failure — the buttons re-drive */
      });
  }, [fetchState]);

  const run = async (action: "recommend" | "approve" | "apply" | "dismiss", trackId?: string) => {
    setBusy(action);
    try {
      await post(`/api/videos/${videoId}/music-director`, { action, trackId });
      if (action === "approve") toast.success("Approved — rights verified at approval time");
      if (action === "apply") toast.success("Approved track applied to this video");
      if (action === "dismiss") toast.message("Recommendation dismissed");
      if (action === "recommend") toast.success("The Director ranked the library");
      // Refresh from the server (the record carries the lifecycle truth).
      const s = await fetchState();
      setRecord(s.record);
      setCandidates(s.candidates);
      setTracks(s.tracks);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The Director refused");
    } finally {
      setBusy(null);
    }
  };

  const previewable = new Map(tracks.map((t) => [t.id, t]));
  const statusLine = record
    ? {
        recommended: "Proposal ready — preview, then approve explicitly",
        approved: "Approved — apply to pin the track on this video",
        applied: "Applied — this video renders the approved track",
        dismissed: "Dismissed — run the Director again for a new proposal",
      }[record.status]
    : "No proposal yet — the Director ranks the library with license evidence attached";

  return (
    <Card className="glass rounded-2xl p-5 sm:p-6">
      <div className="flex items-center gap-2.5 mb-1">
        <div className="h-9 w-9 rounded-xl bg-brand-gradient flex items-center justify-center shrink-0 glow-brand-soft">
          <Sparkles className="h-4.5 w-4.5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold leading-tight">Music Director</h3>
          <p className="text-xs text-muted-foreground">
            Recommends with license evidence — nothing changes until you approve
          </p>
        </div>
        <Button
          size="sm"
          className="h-8 text-xs"
          onClick={() => void run("recommend")}
          disabled={busy !== null}
        >
          <Sparkles className={`h-3.5 w-3.5 ${busy === "recommend" ? "animate-spin" : ""}`} />
          {record ? "Re-run" : "Run the Director"}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground mt-1">{statusLine}</p>

      {record && (record.status === "approved" || record.status === "applied") && (
        <div className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs space-y-1">
          <p className="flex items-center gap-1.5 text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {record.status === "applied"
              ? `Applied${record.appliedAt ? ` at ${new Date(record.appliedAt).toLocaleString()}` : ""}`
              : `Approved${record.approvedAt ? ` at ${new Date(record.approvedAt).toLocaleString()}` : ""} — rights re-verified at approval time`}
          </p>
          {record.status === "approved" && (
            <Button size="sm" className="h-7 text-xs" onClick={() => void run("apply")} disabled={busy !== null}>
              Apply to this video
            </Button>
          )}
        </div>
      )}

      {candidates.length > 0 && (
        <div className="mt-3 max-h-96 overflow-y-auto tf-scroll-bar rounded-xl border border-white/10 divide-y divide-white/5">
          {candidates.map((c, i) => {
            const approved = record?.approvedTrackId === c.trackId;
            const isTop = record?.recommendedTrackId === c.trackId;
            const previewTrack = previewable.get(c.trackId);
            return (
              <div key={c.trackId} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-white/[0.03]">
                <span className="text-xs tabular-nums text-muted-foreground w-5">#{i + 1}</span>
                {previewTrack ? (
                  <TrackPreviewButton track={previewTrack} />
                ) : (
                  <span className="h-7 w-7" aria-hidden />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium truncate">
                    {c.name}
                    {isTop && <span className="ml-1.5 text-xs uppercase tracking-wide text-violet-300">director&apos;s pick</span>}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    fit {Math.round(c.score * 100)}% · {c.reasons[0]}
                    {c.badge?.attributionRequired ? " · credit required" : ""}
                    {c.badge?.licenseUrl ? (
                      <>
                        {" · "}
                        <a href={c.badge.licenseUrl} target="_blank" rel="noreferrer" className="underline hover:text-foreground">
                          license
                        </a>
                      </>
                    ) : null}
                  </p>
                </div>
                <CategoryBadge category={c.category} licenseType={c.badge?.licenseType} />
                {record?.status !== "applied" && !approved && (
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void run("approve", c.trackId)} disabled={busy !== null}>
                    <ThumbsUp className="h-3 w-3" /> Approve
                  </Button>
                )}
                {approved && <span className="text-xs text-emerald-300 flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> approved</span>}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

// ---------- the acquisition panel (V2.1 — controlled acquisition) ----------

export function MusicAcquisitionPanel() {
  const [channels, setChannels] = useState<AcquisitionChannel[]>([]);
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<AcquisitionCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [acquiring, setAcquiring] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ title: string; steps: AcquisitionStep[] } | null>(null);
  const [showReceipt, setShowReceipt] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  // The relaxation ladder's honesty note: when the Commons channel answered
  // with a relaxed query (the AND-combining fragility — the exact query
  // returned zero pages), the surface SAYS what was actually searched
  // instead of silently showing different results.
  const [relaxedQuery, setRelaxedQuery] = useState<string | null>(null);
  // The selected source channel — defaults to "commons" (the only active
  // channel today). Active channels are clickable; blocked/manual_only
  // channels show a tooltip explaining WHY they're not available.
  const [selectedChannel, setSelectedChannel] = useState("commons");

  useEffect(() => {
    void fetch("/api/music/acquire", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { channels?: AcquisitionChannel[] } | null) => setChannels(d?.channels ?? []))
      .catch(() => {});
  }, [refreshKey]);

  const search = async () => {
    if (query.trim().length < 2) {
      toast.error("Search needs a query");
      return;
    }
    setSearching(true);
    setReceipt(null);
    setRelaxedQuery(null);
    try {
      const d = await post("/api/music/acquire", { action: "search", query, channel: selectedChannel });
      setCandidates((d.candidates as AcquisitionCandidate[]) ?? []);
      setRelaxedQuery(typeof d.relaxedQuery === "string" ? d.relaxedQuery : null);
      if (((d.candidates as AcquisitionCandidate[]) ?? []).length === 0) toast.message("No audio candidates matched — try different words");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  };

  const acquire = async (candidate: AcquisitionCandidate) => {
    const key = candidate.assetId ?? candidate.title;
    setAcquiring(key);
    try {
      const d = await post("/api/music/acquire", {
        action: "acquire",
        channel: selectedChannel,
        title: candidate.title,
        assetId: candidate.assetId,
      });
      const steps = (d.steps as AcquisitionStep[]) ?? [];
      setReceipt({ title: candidate.title, steps });
      setShowReceipt(true);
      toast.success("Acquired — license verified, provenance retained ($0)");
      setRefreshKey((k) => k + 1); // the library reloads elsewhere via the event
    } catch (err) {
      const message = err instanceof Error ? err.message : "Acquisition refused";
      toast.error(message);
      // The refusal may carry the step receipt (the 409 shape) — show what ran.
      setReceipt({ title: candidate.title, steps: [] });
    } finally {
      setAcquiring(null);
    }
  };

  const active = channels.filter((c) => c.status === "active");
  const inactive = channels.filter((c) => c.status !== "active");
  const selectedLabel = channels.find((c) => c.id === selectedChannel)?.label ?? "Wikimedia Commons";

  return (
    <Card className="glass rounded-2xl p-5 sm:p-6">
      <div className="flex items-center gap-2.5 mb-1">
        <div className="h-9 w-9 rounded-xl bg-brand-gradient flex items-center justify-center shrink-0 glow-brand-soft">
          <Globe className="h-4.5 w-4.5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold leading-tight">Acquire free music</h3>
          <p className="text-xs text-muted-foreground">
            Official APIs only — every asset&apos;s license is verified before it enters the library, always $0
          </p>
        </div>
      </div>

      {/* Source channels — active channels are CLICKABLE selectors that
          switch the search source; blocked/manual_only channels are clearly
          disabled with a tooltip explaining WHY they're not available.
          The old UI rendered these as static <span> labels that LOOKED like
          selectable tabs but did nothing when clicked — the #1 user
          confusion ("why are other selectors not selectable"). */}
      <div className="mt-3 space-y-2">
        <p className="text-xs text-muted-foreground">
          Source — {active.length} available, {inactive.length} pending review
        </p>
        <div className="flex flex-wrap gap-2 text-xs">
          {active.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedChannel(c.id);
                setCandidates([]);
              }}
              aria-pressed={selectedChannel === c.id}
              title={`${c.label} — search runs against this channel`}
              className={`tf-focusable inline-flex items-center gap-1 px-2.5 py-1 rounded-full border transition-colors ${
                selectedChannel === c.id
                  ? "border-primary/50 bg-primary/15 text-cyan-200"
                  : "border-white/15 bg-white/4 text-muted-foreground hover:text-foreground hover:border-white/25"
              }`}
            >
              <CheckCircle2 className="h-3 w-3" /> {c.label}
            </button>
          ))}
          {inactive.map((c) => (
            <span
              key={c.id}
              title={c.blockedReason ?? `${c.status} — not automated`}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/8 bg-white/[0.01] text-muted-foreground/40 cursor-not-allowed"
            >
              <CircleSlash className="h-3 w-3" /> {c.label}
            </span>
          ))}
        </div>
      </div>

      {/* Search */}
      <div className="mt-3 flex gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void search();
          }}
          placeholder={`Search ${selectedLabel} audio (e.g. calm piano loop)`}
          className="h-9 text-xs"
          aria-label="Acquisition search query"
        />
        <Button size="sm" className="h-9 text-xs" onClick={() => void search()} disabled={searching}>
          <Search className={`h-3.5 w-3.5 ${searching ? "animate-spin" : ""}`} /> Search
        </Button>
      </div>

      {/* Openverse ToS §4 (the clause review that activated this channel):
          the application must prominently indicate it was made using
          Openverse but is not endorsed or certified by Openverse. */}
      {selectedChannel === "openverse" && (
        <p className="mt-2 text-xs text-muted-foreground/80">
          Made using <span className="font-medium">Openverse</span> — not endorsed or certified by Openverse. CC BY / BY-SA tracks carry mandatory credit, kept with the track.
        </p>
      )}

      {/* The relaxation ladder's honesty note: the exact query returned zero
          pages, the shown results answered a shorter prefix — say so. */}
      {relaxedQuery && candidates.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground/80">
          No results for <span className="font-medium">&ldquo;{query.trim()}&rdquo;</span> — showing the closest search,{" "}
          <span className="font-medium">&ldquo;{relaxedQuery}&rdquo;</span>. Fewer words usually finds more.
        </p>
      )}

      {/* Candidates */}
      {candidates.length > 0 && (
        <div className="mt-3 max-h-96 overflow-y-auto tf-scroll-bar rounded-xl border border-white/10 divide-y divide-white/5">
          {candidates.map((c) => (
            <div key={c.assetId ?? c.title} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-white/[0.03]">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium truncate" title={c.title.replace(/^File:/, "")}>
                  {c.title.replace(/^File:/, "")}
                  <span className="ml-1.5 text-xs text-muted-foreground">{c.mime?.replace("audio/", "")}{c.sizeBytes ? ` · ${(c.sizeBytes / 1048576).toFixed(1)} MB` : ""}</span>
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {c.licenseShortName ?? "license not reported"}
                  {c.artist ? ` · ${c.artist.slice(0, 40)}` : ""}
                  {c.attributionRequired ? " · credit required" : ""}
                  {" · "}
                  <a href={c.pageUrl} target="_blank" rel="noreferrer" className="underline hover:text-foreground">
                    source page
                  </a>
                </p>
              </div>
              {c.licenseAllowed ? (
                <Button size="sm" variant="outline" className="h-7 text-xs shrink-0" onClick={() => void acquire(c)} disabled={acquiring !== null}>
                  <Download className={`h-3 w-3 ${acquiring === (c.assetId ?? c.title) ? "animate-pulse" : ""}`} />
                  {acquiring === (c.assetId ?? c.title) ? "Acquiring…" : "Acquire"}
                </Button>
              ) : (
                <span title={c.licenseRefusalReason ?? "license refused"} className="inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/20 shrink-0">
                  <ShieldAlert className="h-3 w-3" /> Refused
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* The 10-step receipt */}
      {receipt && receipt.steps.length > 0 && (
        <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <button
            type="button"
            className="flex w-full items-center justify-between text-xs font-medium"
            onClick={() => setShowReceipt((v) => !v)}
            aria-expanded={showReceipt}
          >
            Acquisition receipt — {receipt.title.replace(/^File:/, "")}
            {showReceipt ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          {showReceipt && (
            <ol className="mt-2 space-y-1">
              {receipt.steps.map((s) => (
                <li key={s.step} className={`text-xs flex gap-2 ${s.ok ? "text-muted-foreground" : "text-red-300"}`}>
                  <span className="tabular-nums w-6">{s.ok ? "✓" : "✗"} {s.step}</span>
                  <span className="font-medium w-24 shrink-0">{s.name}</span>
                  <span className="min-w-0">{s.detail}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </Card>
  );
}
