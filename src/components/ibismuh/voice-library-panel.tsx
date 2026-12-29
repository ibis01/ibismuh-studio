"use client";
// Programme V — the Unified Voice Library panel (Section 3): ONE catalog
// across every provider with honest metadata (locale, gender only where the
// provider states it, styles, emotion support, availability, commercial
// restrictions) and auditioning BEFORE selection — the audition synthesizes
// through /api/voices/library/audition with per-provider overrides and never
// switches the active provider.
//
// Long-list law: the grid scrolls (max-h + custom scrollbar), the filters
// stay visible, and every provider row shows its recorded commercial note —
// the library never markets a provider as unlimited (principle 8).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Loader2, Play, Search, Square, Volume2 } from "lucide-react";
import { clsx } from "clsx";

interface LibraryEntry {
  provider: string;
  voiceId: string;
  label: string;
  language: string;
  locale: string;
  gender: "female" | "male" | "unknown";
  accent: string;
  styles: string[];
  emotionSupport: boolean;
  availability: "ready" | "needs-key" | "http-unverified" | "local-configured" | "local-unavailable";
  transport?: "http" | "local-direct";
  auditionOnly?: boolean;
  tier: "zero" | "freetier" | "paid";
  commercialNote: string;
  live: boolean;
  profileId?: string;
  consentBasis?: string | null;
}

interface LibraryResponse {
  version: number;
  total: number;
  matched: number;
  narrationStyles: { id: string; label: string }[];
  entries: LibraryEntry[];
}

const TIER_LABEL: Record<LibraryEntry["tier"], string> = {
  zero: "self-hosted · $0 per generation",
  freetier: "free tier — limited, never a silent paid fallback",
  paid: "paid",
};

export function VoiceLibraryPanel() {
  const { toast } = useToast();
  const [data, setData] = useState<LibraryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [providerFilter, setProviderFilter] = useState<string>("all");
  const [readyOnly, setReadyOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [auditionKey, setAuditionKey] = useState<string | null>(null); // `${provider}|${voiceId}`
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const urlRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (providerFilter !== "all") params.set("provider", providerFilter);
      if (readyOnly) params.set("readyOnly", "1");
      if (query.trim()) params.set("query", query.trim());
      const res = await fetch(`/api/voices/library?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("The library could not be loaded");
      setData((await res.json()) as LibraryResponse);
    } catch (e) {
      toast({
        title: "Voice library unavailable",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [providerFilter, readyOnly, query, toast]);

  useEffect(() => {
    const t = setTimeout(load, query ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, query]);

  const providers = useMemo(() => {
    const seen = new Map<string, number>();
    for (const e of data?.entries ?? []) seen.set(e.provider, (seen.get(e.provider) ?? 0) + 1);
    return [...seen.entries()];
  }, [data]);

  const stop = useCallback(() => {
    requestRef.current?.abort();
    requestRef.current = null;
    audioRef.current?.pause();
    audioRef.current = null;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setLoadingKey(null);
    setAuditionKey(null);
  }, []);

  const audition = useCallback(
    async (e: LibraryEntry) => {
      const key = `${e.provider}|${e.voiceId}`;
      if (auditionKey === key || loadingKey === key) {
        stop();
        return;
      }
      if (e.availability === "needs-key" || e.availability === "local-unavailable") {
        toast({
          title: "Not configured yet",
          description: e.transport === "local-direct" ? "Provision the pinned local worker and model files in the Studio server environment." : `${e.provider} needs its API key in Settings → AI Providers → Voiceover before you can audition it.`,
        });
        return;
      }
      stop();
      const controller = new AbortController();
      requestRef.current = controller;
      setLoadingKey(key);
      try {
        const res = await fetch("/api/voices/library/audition", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: e.provider, voiceId: e.voiceId, transport: e.transport }),
          signal: controller.signal,
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? `Audition failed (HTTP ${res.status})`);
        }
        const blob = await res.blob();
        if (requestRef.current !== controller || controller.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        const audio = new Audio(url);
        audio.onended = () => {
          if (audioRef.current === audio) stop();
        };
        audioRef.current = audio;
        setAuditionKey(key);
        await audio.play();
      } catch (err) {
        if (requestRef.current !== controller || controller.signal.aborted) return;
        stop();
        toast({
          title: "Could not audition this voice",
          description: err instanceof Error ? err.message : "Unknown error",
          variant: "destructive",
        });
      } finally {
        if (requestRef.current === controller) setLoadingKey(null);
      }
    },
    [auditionKey, loadingKey, stop, toast],
  );

  useEffect(() => () => {
    requestRef.current?.abort();
    audioRef.current?.pause();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  return (
    <Card className="glass border-white/8 rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Volume2 className="h-4 w-4 text-muted-foreground shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold text-sm leading-tight">Voice Library</p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Every provider&apos;s voices in one catalog — audition before you pick.
              Installed local voices are separate from HTTP servers; configured does not mean tested.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(ev) => setQuery(ev.target.value)}
              placeholder="Search voices…"
              className="h-8 w-40 pl-8 text-xs"
              aria-label="Search the voice library"
            />
          </div>
          <Select value={providerFilter} onValueChange={setProviderFilter}>
            <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by provider">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All providers</SelectItem>
              {providers.map(([p, count]) => (
                <SelectItem key={p} value={p}>
                  {p} ({count})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant={readyOnly ? "default" : "outline"}
            className="h-8 text-xs"
            onClick={() => setReadyOnly((v) => !v)}
            aria-pressed={readyOnly}
          >
            Ready only
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading the library…
        </div>
      ) : !data || data.entries.length === 0 ? (
        <p className="text-xs text-muted-foreground py-6 text-center">
          No voices match — widen the filters.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground px-1">
            <span>
              {data.matched} of {data.total} voices
              {data.narrationStyles.length > 0 && (
                <> · narration styles: {data.narrationStyles.map((s) => s.label).join(", ")}</>
              )}
            </span>
          </div>
          <div
            className="max-h-96 overflow-y-auto pr-1 space-y-2"
            role="list"
            aria-label="Unified voice library"
          >
            {data.entries.map((e) => {
              const key = `${e.provider}|${e.voiceId}`;
              const isPlaying = auditionKey === key;
              const isLoading = loadingKey === key;
              return (
                <div
                  key={key}
                  role="listitem"
                  className="flex items-start gap-3 rounded-xl border border-white/8 bg-white/[0.03] p-3"
                >
                  <Button
                    size="icon"
                    variant="outline"
                    className={clsx(
                      "h-9 w-9 shrink-0 rounded-full",
                      isPlaying && "border-white/30",
                    )}
                    onClick={() => audition(e)}
                    disabled={e.availability === "local-unavailable" || e.availability === "needs-key"}
                    aria-label={
                      isLoading ? `Cancel audition of ${e.label}` : isPlaying ? `Stop preview of ${e.label}` : `Audition ${e.label}`
                    }
                  >
                    {isLoading ? (
                      <Square className="h-3.5 w-3.5" />
                    ) : isPlaying ? (
                      <Square className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className="text-sm font-medium truncate max-w-[280px]">{e.label}</span>
                      <Badge variant="outline" className="text-xs px-1.5 py-0">
                        {e.provider}
                      </Badge>
                      {e.locale !== "en" && (
                        <Badge variant="outline" className="text-xs px-1.5 py-0">
                          {e.locale}
                        </Badge>
                      )}
                      {e.gender !== "unknown" && (
                        <Badge variant="outline" className="text-xs px-1.5 py-0">
                          {e.gender}
                        </Badge>
                      )}
                      {e.accent && (
                        <Badge variant="outline" className="text-xs px-1.5 py-0">
                          {e.accent}
                        </Badge>
                      )}
                      {e.emotionSupport && (
                        <Badge variant="outline" className="text-xs px-1.5 py-0 border-emerald-500/40 text-emerald-300">
                          styles
                        </Badge>
                      )}
                      {e.auditionOnly && <Badge variant="outline" className="text-xs px-1.5 py-0">Audition only</Badge>}
                      {e.transport && <Badge variant="outline" className="text-xs px-1.5 py-0">{e.transport === "local-direct" ? "Direct local" : "HTTP server"}</Badge>}
                      {e.availability === "http-unverified" || e.availability === "local-configured" || e.availability === "local-unavailable" ? (
                        <Badge variant="outline" className="text-xs px-1.5 py-0 border-amber-500/40 text-amber-300">
                          {e.availability === "http-unverified" ? "HTTP unverified" : e.availability === "local-configured" ? "Files found · test needed" : "Local runtime unavailable"}
                        </Badge>
                      ) : e.availability === "needs-key" ? (
                        <Badge variant="outline" className="text-xs px-1.5 py-0 border-amber-500/40 text-amber-300">
                          needs key
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs px-1.5 py-0 border-emerald-500/40 text-emerald-300">
                          ready
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {e.voiceId} · {TIER_LABEL[e.tier]}
                      {e.commercialNote ? ` · ${e.commercialNote}` : ""}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Card>
  );
}
