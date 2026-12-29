"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { DIRECT_VOICES } from "@/lib/ibismuh/providers/direct-voice-contract";
import { scrollIntoViewRespectMotion } from "@/lib/ibismuh/ui-motion";
import { useAppStore } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  NICHES,
  TONES,
  LENGTHS,
  THUMB_STYLES,
  CHAT_MODELS,

  type JobDTO,
  type YouTubeStatusDTO,
} from "@/lib/ibismuh/types";
import { MusicLibrarySection } from "@/components/ibismuh/settings-music";
import { MusicAcquisitionPanel } from "@/components/ibismuh/music-director-panel";
import { SecurityAccessCard } from "@/components/ibismuh/security-card";
import { AccountDataCard } from "@/components/ibismuh/account-card";
import {
  InstallAppButton,
  ManualInstallHint,
} from "@/components/ibismuh/pwa";
import { PlanCard } from "@/components/ibismuh/plan-card";
import {
  Save,
  Loader2,
  Zap,
  Mic,
  AudioLines,
  ImageIcon,
  ShieldCheck,
  Gauge,
  History,
  RefreshCw,
  Users,
  Film,
  LayoutGrid,
  ScanText,
  Play,
  Clapperboard,
  ChevronDown,
  Coins,
  ExternalLink,
  Copy,
  Check,
  Bot,
  BookOpen,
  KeyRound,
  FlaskConical,
  PenLine,
  Eye,
  EyeOff,
  Wand2,
  Radar,
  Smartphone,
  Presentation,
  Ban,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import {
  useVoices,
  VoiceSelectWithPreview,
  ErrorState,
  RetryButton,
} from "@/components/ibismuh/shared";
import clsx from "clsx";
import {
  PROVIDERS_BY_CAPABILITY,
  CHAT_PROVIDERS,
  CAPABILITY_META,
  type CapabilityId,
  type ProviderTier,
} from "@/lib/ibismuh/providers/registry";

import { selectionLifecycle,providerRouteAvailable } from "@/lib/ibismuh/providers/lifecycle";

// Full-page settings — the shell gives every view up to 1400px; the old R2
// pass clamped this view to one 672px column (max-w-2xl) with a horizontal
// pill rail, leaving most of the page dead. The layout is now the canonical
// two-pane settings page: a sticky section rail on the left (lg+), and a
// content pane that uses the full remaining width — compact sibling cards
// pair into a two-column grid on xl (production+content, security+account,
// app+youtube), while the dense cards (plan, providers, stock, music,
// pipeline, jobs) keep the full row. The horizontal pill rail survives
// below lg where a sidebar would eat the narrow viewport. The rail order
// below IS the visual order — the scroll-spy iterates it, so it must match
// the DOM. Anchors touch no form state — zero risk to the save flows.
// Ollama's ordinary catalog default uses localhost. The Director uses an
// explicit numeric loopback origin and an operator-pinned installed tag.
// This is only a user-clickable form example, never a runtime default.
const OLLAMA_LOOPBACK_EXAMPLE = "http://127.0.0.1:11434/v1";

const SETTINGS_SECTIONS = [
  { id: "plan", label: "Plan", icon: Coins },
  { id: "production", label: "Production", icon: Zap },
  { id: "content", label: "Content", icon: Sparkles },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "account", label: "Account", icon: Users },
  { id: "app-device", label: "App", icon: Smartphone },
  { id: "youtube", label: "YouTube", icon: Play },
  { id: "providers", label: "AI Providers", icon: Bot },
  { id: "stock", label: "Stock", icon: Film },
  { id: "music", label: "Music", icon: AudioLines },
  { id: "pipeline", label: "Pipeline", icon: Clapperboard },
  { id: "jobs", label: "Jobs", icon: History },
] as const;

// One scroll-spy shared by both rails — the last section whose top has
// crossed the sticky-header line is the active one. The page scrolls on the
// document, so the listener lives on window (never re-created per rail).
function useActiveSettingsSection(): string {
  const [active, setActive] = useState<string>(SETTINGS_SECTIONS[0].id);

  useEffect(() => {
    const onScroll = () => {
      let current: string = SETTINGS_SECTIONS[0].id;
      for (const s of SETTINGS_SECTIONS) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= 132) current = s.id;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return active;
}

function jumpToSection(id: string) {
  scrollIntoViewRespectMotion(document.getElementById(id), { block: "start" });
}

function SettingsSectionNav() {
  const active = useActiveSettingsSection();

  return (
    <nav
      aria-label="Settings sections"
      className="sticky top-16 z-20 -mx-1 px-1 py-1.5 glass-strong rounded-xl overflow-x-auto tf-scroll-bar lg:hidden"
    >
      <div className="flex items-center gap-1">
        {SETTINGS_SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => jumpToSection(s.id)}
            aria-current={active === s.id ? "true" : undefined}
            className={clsx(
              "tf-focusable shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors",
              active === s.id
                ? "border-primary/50 bg-primary/15 text-cyan-200"
                : "border-white/10 bg-white/4 text-muted-foreground hover:text-foreground hover:border-white/25"
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
    </nav>
  );
}

function SettingsSideRail() {
  const active = useActiveSettingsSection();

  return (
    <nav
      aria-label="Settings sections"
      className="hidden lg:block sticky top-24 shrink-0"
    >
      <ul className="flex flex-col gap-1 p-2 rounded-2xl border border-white/10 bg-white/[0.03]">
        {SETTINGS_SECTIONS.map((s) => {
          const Icon = s.icon;
          const isActive = active === s.id;
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => jumpToSection(s.id)}
                aria-current={isActive ? "true" : undefined}
                className={clsx(
                  "tf-focusable w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium border text-left transition-colors",
                  isActive
                    ? "border-primary/50 bg-primary/15 text-cyan-200"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-white/5"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{s.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const KIND_META: Record<string, { label: string; icon: typeof Mic }> = {
  voiceover: { label: "Voiceover", icon: Mic },
  thumbnail: { label: "Thumbnail", icon: ImageIcon },
  variants: { label: "A/B set", icon: LayoutGrid },
  portrait: { label: "Portrait", icon: Users },
  poses: { label: "Poses", icon: Users },
  storyboard: { label: "Storyboard", icon: LayoutGrid },
  render: { label: "Render", icon: Film },
  scene: { label: "Scene art", icon: ImageIcon },
  verify: { label: "Narration check", icon: ScanText },
  comments: { label: "Engagement kit", icon: History },
  upload: { label: "YT upload", icon: Play },
  convert: { label: "Scene conversion", icon: Clapperboard },
  stock: { label: "Stock b-roll", icon: Film },
  script: { label: "Script", icon: Wand2 },
  research: { label: "Topic Radar", icon: Radar },
  short: { label: "Auto-Short", icon: Smartphone },
  slide: { label: "Slide deck", icon: Presentation },
};

const STATUS_META: Record<string, { label: string; cls: string }> = {
  running: {
    label: "Running",
    cls: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  },
  done: {
    label: "Done",
    cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  },
  failed: {
    label: "Failed",
    cls: "bg-red-500/15 text-red-400 border-red-500/30",
  },
  interrupted: {
    label: "Interrupted",
    cls: "bg-orange-500/15 text-orange-400 border-orange-500/30",
  },
  cancelled: {
    label: "Cancelled",
    cls: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
  },
  pending: {
    label: "Queued",
    cls: "bg-sky-500/15 text-sky-400 border-sky-500/30",
  },
};

// Affordability tier badges (registry `tier`) — the tiny tag that sits next
// to a capability row's provider select. free=emerald, local=cyan,
// budget=amber, premium=neutral — all drawn from the file's palette.
const TIER_META: Record<ProviderTier, { label: string; cls: string }> = {
  free: {
    label: "Free",
    cls: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30",
  },
  local: {
    label: "Operator-hosted",
    cls: "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30",
  },
  budget: {
    label: "Budget",
    cls: "bg-amber-500/15 text-amber-400 border border-amber-500/30",
  },
  unverified: {label:"Cost unverified",cls:"bg-amber-500/15 text-amber-400 border border-amber-500/30"},
  premium: {
    label: "Premium",
    cls: "bg-white/6 text-zinc-300 border border-white/10",
  },
};

function formatDuration(ms: number | null): string {
  if (ms == null) return "—";
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s`;
  return `${(ms / 60_000).toFixed(1)}m`;
}

function SecretInput({
  className,
  ...rest
}: Omit<ComponentProps<typeof Input>, "type">) {
  const [reveal, setReveal] = useState(false);
  return (
    <div className="relative">
      <Input
        {...rest}
        type={reveal ? "text" : "password"}
        className={`pr-9 ${className ?? ""}`}
      />
      <button
        type="button"
        onClick={() => setReveal((r) => !r)}
        aria-label={reveal ? "Hide secret" : "Show secret"}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground rounded-md transition-colors"
      >
        {reveal ? (
          <EyeOff className="h-3.5 w-3.5" />
        ) : (
          <Eye className="h-3.5 w-3.5" />
        )}
      </button>
    </div>
  );
}

export function SettingsView() {
  const { toast } = useToast();
  const bumpRefresh = useAppStore((s) => s.bumpRefresh);

  const [loaded, setLoaded] = useState(false);
  // R2 — the settings GET is the form's only source of truth. A failed load
  // must NOT silently fall back to form defaults (a Save from that state
  // would overwrite the user's real settings with defaults): the view shows
  // an honest error + retry instead of the form, and Save All stays gated
  // until an authoritative load has landed. loadNonce re-arms the effect for
  // the retry (the loaders and the GET re-run from scratch).
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadNonce, setLoadNonce] = useState(0);
  const [saving, setSaving] = useState(false);
  const { voices } = useVoices();
  const [form, setForm] = useState({
    defaultNiche: "Motivation",
    defaultTone: "informative",
    defaultLength: "medium",
    defaultVoice: "jam",
    defaultSpeed: 1,
    defaultThumbStyle: "cinematic",
    autoVoiceover: true,
    autoThumbnail: true,
    consistencyCheck: "auto",
    qualityGate: "all",
    qualityThreshold: 6,
    aiBudgetEnabled: true,
    aiLlmPerMin: 30,
    aiTtsPerMin: 12,
    aiImagePerMin: 8,
    aiVideoPerMin: 4,
  });

  const [jobs, setJobs] = useState<JobDTO[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [cancellingIds, setCancellingIds] = useState<Set<string>>(new Set());

  const [yt, setYt] = useState<YouTubeStatusDTO | null>(null);
  const [ytClientId, setYtClientId] = useState("");
  const [ytClientSecret, setYtClientSecret] = useState("");
  const [ytSaving, setYtSaving] = useState(false);
  const [ytConnecting, setYtConnecting] = useState(false);
  const [ytCopied, setYtCopied] = useState(false);

  // AI providers — global shared credentials + one provider per task capability
  const [zaiCreds, setZaiCreds] = useState({
    provider: "",
    baseUrl: "",
    apiKey: "",
    hasKey: false,
    maskedKey: "",
  });
  const [prov, setProv] = useState<
    Record<
      CapabilityId,
      {
        provider: string;
        baseUrl: string;
        apiKey: string;
        model: string;
        visionModel: string;
        hasKey: boolean;
        maskedKey: string;
        // S159 — EVERY provider's saved-key state for this capability
        // (masked, from GET /api/settings/ai). A provider switch restores
        // the newly selected provider's own state instead of wiping it —
        // switching away and back never reads as "the key disappeared".
        keys: Record<
          string,
          { hasKey: boolean; maskedKey: string; baseUrl: string }
        >;
      }
    >
  >({
    chat: {
      provider: "",
      baseUrl: "",
      apiKey: "",
      model: "",
      visionModel: "",
      hasKey: false,
      maskedKey: "",
      keys: {},
    },
    tts: {
      provider: "",
      baseUrl: "",
      apiKey: "",
      model: "",
      visionModel: "",
      hasKey: false,
      maskedKey: "",
      keys: {},
    },
    asr: {
      provider: "",
      baseUrl: "",
      apiKey: "",
      model: "",
      visionModel: "",
      hasKey: false,
      maskedKey: "",
      keys: {},
    },
    image: {
      provider: "",
      baseUrl: "",
      apiKey: "",
      model: "",
      visionModel: "",
      hasKey: false,
      maskedKey: "",
      keys: {},
    },
    video: {
      provider: "",
      baseUrl: "",
      apiKey: "",
      model: "",
      visionModel: "",
      hasKey: false,
      maskedKey: "",
      keys: {},
    },
  });
  const [provSaving, setProvSaving] = useState(false);
  // R2 — the provider GET may land AFTER the user started editing (it flies
  // while everything else loads). These refs mark surfaces the user has
  // touched since mount, so a late in-flight response can never clobber
  // their edits: touched provider rows / shared credentials are skipped
  // entirely, and typed keys are additionally preserved field-wise.
  const provTouchedRef = useRef<Set<CapabilityId>>(new Set());
  const zaiTouchedRef = useRef(false);
  const [provTesting, setProvTesting] = useState<string | null>(null);
  const [provTests, setProvTests] = useState<
    Record<
      string,
      { ok: boolean; text: string; needsConfirm?: boolean } | undefined
    >
  >({});
  const [provScores, setProvScores] = useState<
    Record<
      string,
      {
        provider: string;
        label: string;
        score: number;
        factors: {
          quality: number;
          reliability: number;
          cost: number;
          latency: number;
          fit: number;
        };
        reasons: string[];
      }[]
    >
  >({});

  // Setup-guide disclosure per capability row — the freshly picked
  // provider's guide pops open the moment the user switches that row's
  // provider (set in changeProvider) and stays collapsed otherwise.
  const [guideOpen, setGuideOpen] = useState<
    Partial<Record<CapabilityId, boolean>>
  >({});
  // The shared-credentials "What is this for?" explainer toggle.
  const [sharedHelpOpen, setSharedHelpOpen] = useState(false);

  // R2 — every loader takes an optional stale-response guard. The main
  // settings effect passes its own effect-local `cancelled` flag, so a late
  // response after unmount (or a superseded retry pass) can never land in
  // state. Callers outside the effect (save flows, polling, manual
  // refreshes) omit the flag — their responses are the live ones.
  const loadYouTube = useCallback(async (cancelled?: () => boolean) => {
    try {
      const res = await fetch("/api/youtube/status", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (cancelled?.()) return; // stale response — drop it
      setYt(data.status ?? null);
      setYtClientId(data.status?.clientId ?? "");
    } catch {
      /* non-critical */
    }
  }, []);

  const loadAi = useCallback(async (cancelled?: () => boolean) => {
    try {
      const res = await fetch("/api/settings/ai", { cache: "no-store" });
      if (!res.ok) return;
      const d = await res.json();
      if (cancelled?.()) return; // stale response — drop it
      // R2 — this response carries apiKey: "" for every row. A user who
      // typed a key, or switched a provider, WHILE it was in flight must
      // not be clobbered by it: touched surfaces keep their local state
      // entirely, and the typed-key fields are always restored from local
      // state (never overwritten with the empty string from the wire).
      setZaiCreds((f) =>
        zaiTouchedRef.current
          ? f
          : {
              provider: d.zai?.provider ?? f.provider,
              baseUrl: d.zai?.baseUrl ?? f.baseUrl,
              apiKey: f.apiKey,
              hasKey: Boolean(d.zai?.hasKey),
              maskedKey: d.zai?.maskedKey ?? "",
            },
      );
      setProv((f) => ({
        chat: provTouchedRef.current.has("chat")
          ? f.chat
          : {
              ...f.chat,
              ...(d.capabilities?.chat ?? {}),
              apiKey: f.chat.apiKey,
              keys: d.capabilities?.chat?.keys ?? f.chat.keys,
            },
        tts: provTouchedRef.current.has("tts")
          ? f.tts
          : {
              ...f.tts,
              ...(d.capabilities?.tts ?? {}),
              apiKey: f.tts.apiKey,
              keys: d.capabilities?.tts?.keys ?? f.tts.keys,
            },
        asr: provTouchedRef.current.has("asr")
          ? f.asr
          : {
              ...f.asr,
              ...(d.capabilities?.asr ?? {}),
              apiKey: f.asr.apiKey,
              keys: d.capabilities?.asr?.keys ?? f.asr.keys,
            },
        image: provTouchedRef.current.has("image")
          ? f.image
          : {
              ...f.image,
              ...(d.capabilities?.image ?? {}),
              apiKey: f.image.apiKey,
              keys: d.capabilities?.image?.keys ?? f.image.keys,
            },
        video: provTouchedRef.current.has("video")
          ? f.video
          : {
              ...f.video,
              ...(d.capabilities?.video ?? {}),
              apiKey: f.video.apiKey,
              keys: d.capabilities?.video?.keys ?? f.video.keys,
            },
      }));
    } catch {
      /* non-critical */
    }
  }, []);

  const loadScores = useCallback(async (cancelled?: () => boolean) => {
    try {
      const res = await fetch("/api/settings/ai/score", { cache: "no-store" });
      if (!res.ok) return;
      const d = await res.json();
      if (cancelled?.()) return; // stale response — drop it
      if (d.capabilities && typeof d.capabilities === "object")
        setProvScores(d.capabilities);
    } catch {
      /* non-critical */
    }
  }, []);

  const loadJobs = useCallback(async (cancelled?: () => boolean) => {
    setJobsLoading(true);
    try {
      const res = await fetch("/api/jobs?limit=15", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (cancelled?.()) return; // stale response — drop it
      setJobs(data.jobs ?? []);
    } catch {
      /* history is non-critical — leave stale rows */
    } finally {
      if (!cancelled?.()) setJobsLoading(false);
    }
  }, []);

  const anyActive = jobs.some((j) => j.status === "running");
  useEffect(() => {
    if (!anyActive) return;
    const t = setInterval(() => {
      void loadJobs();
    }, 4000);
    return () => clearInterval(t);
  }, [anyActive, loadJobs]);

  const cancelJob = async (job: JobDTO) => {
    if (cancellingIds.has(job.id)) return;
    setCancellingIds((s) => new Set(s).add(job.id));
    try {
      const res = await fetch("/api/jobs/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityId: job.entityId, kind: job.kind }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "Could not cancel");
      toast({
        title: "Cancel requested",
        description:
          "The job stops at its next checkpoint — completed work is kept.",
      });
      await loadJobs();
    } catch (e) {
      toast({
        title: "Cancel failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setCancellingIds((s) => {
        const next = new Set(s);
        next.delete(job.id);
        return next;
      });
    }
  };

  useEffect(() => {
    // R2 — stale-response guard: a response from a superseded mount/retry
    // pass must never touch this pass's state.
    let cancelled = false;
    fetch("/api/settings")
      .then((r) => {
        // A non-2xx body is a FAILED load — never parse it into the form.
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => {
        if (cancelled) return;
        // Shape check: a 2xx without a settings object is also a failed
        // load, NOT a license to keep rendering defaults.
        const s = d?.settings;
        if (!s || typeof s !== "object") {
          setLoadFailed(true);
          return;
        }
        setForm((f) => ({
          ...f,
          defaultNiche: s.defaultNiche ?? f.defaultNiche,
          defaultTone: s.defaultTone ?? f.defaultTone,
          defaultLength: s.defaultLength ?? f.defaultLength,
          defaultVoice: s.defaultVoice ?? f.defaultVoice,
          defaultSpeed: Number(s.defaultSpeed ?? f.defaultSpeed),
          defaultThumbStyle: s.defaultThumbStyle ?? f.defaultThumbStyle,
          autoVoiceover: s.autoVoiceover !== "false",
          autoThumbnail: s.autoThumbnail !== "false",
          consistencyCheck: s.consistencyCheck ?? "auto",
          qualityGate: s.qualityGate ?? "all",
          qualityThreshold: Number(s.qualityThreshold ?? 6),
          aiBudgetEnabled: s.aiBudgetEnabled !== "false",
          aiLlmPerMin: Number(s.aiLlmPerMin ?? 30),
          aiTtsPerMin: Number(s.aiTtsPerMin ?? 12),
          aiImagePerMin: Number(s.aiImagePerMin ?? 8),
          aiVideoPerMin: Number(s.aiVideoPerMin ?? 4),
        }));
        setLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        // Failure keeps `loaded` false — the form (which would read as the
        // user's settings while actually holding defaults) is withheld and
        // an honest error + retry takes its place.
        setLoadFailed(true);
      });

    const timer = setTimeout(() => {
      void loadJobs(() => cancelled);
      void loadYouTube(() => cancelled);
      void loadAi(() => cancelled);
      void loadScores(() => cancelled);
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [loadJobs, loadYouTube, loadAi, loadScores, loadNonce]);



  // The GET compatibility path may display a TTS preference as inherited
  // ASR, even when that provider isn't an ASR adapter (e.g. Kokoro).
  // Preserve that untouched state instead of making an invalid PUT during
  // an unrelated save. An explicit compatible ASR selection still saves.
  const unsupportedAsr = (cap: CapabilityId,provider: string) =>
    cap === "asr" && !PROVIDERS_BY_CAPABILITY.asr.some((p) => p.id === provider);
  const skipUneditedUnsupportedAsr = (cap: CapabilityId,provider: string) =>
    unsupportedAsr(cap,provider) && !provTouchedRef.current.has("asr");

  // Save EVERYTHING in one click — Content Defaults AND AI Providers.
  // The sticky bottom button now saves both, so users never have to hunt
  // for two save buttons or remember which one they need.
  const handleSaveAll = async () => {
    if (saving || provSaving) return;
    // R2 — never persist from an unverified state: while the authoritative
    // load has failed (or not landed), the form may hold defaults, and a
    // save here would overwrite the user's real settings with them.
    if (loadFailed) return;
    setSaving(true);
    setProvSaving(true);
    try {
      // 1) Content Defaults
      const settingsRes = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!settingsRes.ok) {
        const d = await settingsRes.json().catch(() => ({}));
        throw new Error(
          d.error ?? `Content defaults: HTTP ${settingsRes.status}`,
        );
      }

      // 2) AI Providers — shared credentials (only when the user typed
      // something or changed the provider away from zai)
      if (
        zaiCreds.apiKey.trim() ||
        zaiCreds.baseUrl.trim() ||
        Boolean(zaiCreds.provider)
      ) {
        const res = await fetch("/api/settings/ai", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scope: "zai",
            provider: zaiCreds.provider,
            baseUrl: zaiCreds.baseUrl.trim(),
            apiKey: zaiCreds.apiKey.trim(),
          }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error ?? `Shared credentials: HTTP ${res.status}`);
        }
      }

      // 3) AI Providers — per-capability overrides
      for (const cap of ["chat", "tts", "asr", "image", "video"] as CapabilityId[]) {
        const row = prov[cap];
        if (!row.provider || skipUneditedUnsupportedAsr(cap,row.provider)) continue;
        const res = await fetch("/api/settings/ai", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scope: "capability",
            capability: cap,
            provider: row.provider,
            model: row.model,
            visionModel: cap === "chat" ? row.visionModel : undefined,
            baseUrl: row.baseUrl.trim(),
            apiKey: row.apiKey.trim(),
          }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(
            d.error ?? `${CAPABILITY_META[cap].label}: HTTP ${res.status}`,
          );
        }
      }

      // Refresh from server so the UI reflects exactly what was persisted.
      // The save superseded every local edit — clear the touched markers so
      // the refresh can land (masked keys / saved-key badges come back).
      provTouchedRef.current.clear();
      zaiTouchedRef.current = false;
      await loadAi();
      bumpRefresh();

      toast({
        title: "All settings saved",
        description: "Content defaults and AI providers are up to date.",
      });
    } catch (e) {
      toast({
        title: "Could not save all settings",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
      setProvSaving(false);
    }
  };

  const saveYtCredentials = async () => {
    if (ytSaving) return;
    setYtSaving(true);
    try {
      const res = await fetch("/api/youtube/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: ytClientId.trim(),
          clientSecret: ytClientSecret.trim(),
          privacyStatus: yt?.privacyStatus ?? "unlisted",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      setYtClientSecret("");
      await loadYouTube();
      toast({
        title: "Credentials saved",
        description:
          "Register the callback URL below in Google Cloud Console, then connect the channel.",
      });
    } catch (e) {
      toast({
        title: "Could not save YouTube credentials",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setYtSaving(false);
    }
  };

  const startConnect = async () => {
    if (ytConnecting) return;
    setYtConnecting(true);
    try {
      const res = await fetch("/api/youtube/connect", { method: "POST" });
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error ?? "Could not start the connection");
      window.open(data.authUrl, "_blank", "noopener,noreferrer");
      toast({
        title: "Consent page opened",
        description:
          "Complete the Google consent in the new tab — the channel shows up here when you return.",
      });
      setTimeout(() => void loadYouTube(), 15_000);
      setTimeout(() => void loadYouTube(), 45_000);
    } catch (e) {
      toast({
        title: "Connection could not start",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setYtConnecting(false);
    }
  };

  const disconnectYt = async () => {
    try {
      const res = await fetch("/api/youtube/disconnect", { method: "POST" });
      if (!res.ok) throw new Error("Disconnect failed");
      await loadYouTube();
      toast({
        title: "Channel disconnected",
        description: "Uploads are disabled until you reconnect.",
      });
    } catch (e) {
      toast({
        title: "Disconnect failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    }
  };

  const copyCallbackUrl = async () => {
    if (!yt?.callbackUrl) return;
    try {
      await navigator.clipboard.writeText(yt.callbackUrl);
      setYtCopied(true);
      setTimeout(() => setYtCopied(false), 1600);
    } catch {
      /* clipboard blocked — user can select manually */
    }
  };

  const saveProviders = async () => {
    if (provSaving) return;
    setProvSaving(true);
    try {
      if (
        zaiCreds.apiKey.trim() ||
        zaiCreds.baseUrl.trim() ||
        Boolean(zaiCreds.provider)
      ) {
        const res = await fetch("/api/settings/ai", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scope: "zai",
            provider: zaiCreds.provider,
            baseUrl: zaiCreds.baseUrl.trim(),
            apiKey: zaiCreds.apiKey.trim(),
          }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error ?? `Shared credentials: HTTP ${res.status}`);
        }
      }

      for (const cap of ["chat", "tts", "asr", "image", "video"] as CapabilityId[]) {
        const row = prov[cap];
        if (!row.provider || skipUneditedUnsupportedAsr(cap,row.provider)) continue;
        const res = await fetch("/api/settings/ai", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scope: "capability",
            capability: cap,
            provider: row.provider,
            model: row.model,
            visionModel: cap === "chat" ? row.visionModel : undefined,
            baseUrl: row.baseUrl.trim(),
            apiKey: row.apiKey.trim(),
          }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(
            d.error ?? `${CAPABILITY_META[cap].label}: HTTP ${res.status}`,
          );
        }
      }

      // The save superseded every local edit — clear the touched markers so
      // the refresh below can land (masked keys / badges come back).
      provTouchedRef.current.clear();
      zaiTouchedRef.current = false;
      await loadAi();
      toast({
        title: "AI providers updated",
        description: "The very next run uses the new providers.",
      });
    } catch (e) {
      toast({
        title: "Could not save AI settings",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setProvSaving(false);
    }
  };

  const testCapability = async (
    cap: CapabilityId,
    kind: string,
    confirmCost = false,
    localVoiceId?: string,
  ) => {
    if (provTesting) return;
    const row = prov[cap];
    const testKey = localVoiceId ? `local-direct:${row.provider}` : cap;
    setProvTesting(cap);
    setProvTests((t) => ({ ...t, [testKey]: undefined }));
    try {
      const res = await fetch("/api/settings/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(localVoiceId ? { capability: "tts", provider: row.provider, voice: localVoiceId, transport: "local-direct" } : {
          capability: kind,
          provider: row.provider,
          baseUrl: row.baseUrl.trim() || undefined,
          apiKey: row.apiKey.trim() || undefined,
          model: row.model.trim() || undefined,
          visionModel: row.visionModel?.trim() || undefined,
          confirmCost,
          health: kind === "tts",
        }),
      });
      const d = await res.json();
      if (d.ok) {
        setProvTests((t) => ({
          ...t,
          [testKey]: {
            ok: true,
            text: `${d.reply ?? "Connected"}${d.latencyMs ? ` · ${d.latencyMs} ms` : ""}`,
          },
        }));
      } else if (d.needsConfirm) {
        setProvTests((t) => ({
          ...t,
          [testKey]: {
            ok: false,
            needsConfirm: true,
            text: d.error ?? "Confirm to run the paid test",
          },
        }));
      } else {
        setProvTests((t) => ({
          ...t,
          [testKey]: { ok: false, text: d.error ?? "Connection failed" },
        }));
      }
    } catch {
      setProvTests((t) => ({
        ...t,
        [testKey]: { ok: false, text: "Could not reach the server" },
      }));
    } finally {
      setProvTesting(null);
    }
  };

  const copyChatAccount = async (cap: CapabilityId) => {
    try {
      const res = await fetch("/api/settings/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: "capability",
          capability: cap,
          copyCredsFrom: "chat",
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // The server-side copy superseded any local edits for this row — the
      // refresh below must be allowed to land (not skipped as "touched").
      provTouchedRef.current.delete(cap);
      await loadAi();
      toast({
        title: `${CAPABILITY_META[cap].label} now shares the script provider's account`,
        description: "Save & apply to make it permanent — or tweak it first.",
      });
    } catch {
      toast({
        title: "Could not copy the account",
        description: "Save the script provider first, then try again.",
        variant: "destructive",
      });
    }
  };

  // R2 — the retry re-arms the whole authoritative load pass (the settings
  // GET plus every loader) by bumping loadNonce; the error state clears so
  // the skeleton shows while the refetch flies.
  const retryLoad = () => {
    setLoadFailed(false);
    setLoadNonce((n) => n + 1);
  };

  // R2 — failure is not emptiness: with a failed authoritative load the
  // form is withheld (it would read as "these are your settings" while
  // actually holding defaults — and Save would persist them). An honest
  // error with a working retry takes its place; the retry re-arms the whole
  // load pass (GET + every loader) via loadNonce.
  if (loadFailed) {
    return (
      <div className="grid lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-4 xl:gap-6 items-start">
        <div className="hidden lg:block" />
        <ErrorState
          icon={ShieldCheck}
          title="Could not load your settings"
          message="The settings service did not respond. Nothing was changed — your saved settings are intact. Retry to load them before editing."
          retry={<RetryButton onClick={retryLoad} />}
        />
      </div>
    );
  }

  if (!loaded) {
    return (
      <div className="grid lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-4 xl:gap-6 items-start">
        <Skeleton className="hidden lg:block h-[26rem] rounded-2xl bg-white/5" />
        <div className="min-w-0 space-y-4">
          <Skeleton className="h-9 rounded-xl bg-white/5 lg:hidden" />
          <Skeleton className="h-64 rounded-2xl bg-white/5" />
          <Skeleton className="h-44 rounded-2xl bg-white/5" />
          <Skeleton className="h-56 rounded-2xl bg-white/5" />
        </div>
      </div>
    );
  }

  const rateFields: {
    key: "aiLlmPerMin" | "aiTtsPerMin" | "aiImagePerMin" | "aiVideoPerMin";
    label: string;
    hint: string;
  }[] = [
    {
      key: "aiLlmPerMin",
      label: "Text / LLM",
      hint: "scripts, bibles, research, VLM checks",
    },
    { key: "aiTtsPerMin", label: "TTS", hint: "voiceover chunks" },
    {
      key: "aiImagePerMin",
      label: "Images",
      hint: "thumbnails, portraits, scenes",
    },
    { key: "aiVideoPerMin", label: "Video (i2v)", hint: "CogVideoX clips" },
  ];

  // 2026-12 density law — tightened section-grid gutters (was lg:gap-6 / xl:gap-8).
  return (
    <div className="grid lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-4 xl:gap-6 items-start">
      <SettingsSideRail />
      <div className="min-w-0 space-y-5 xl:grid xl:grid-cols-2 xl:items-start xl:gap-4 xl:space-y-0">
        <SettingsSectionNav />
        <div id="plan" className="scroll-mt-24 xl:col-span-2">
          <PlanCard />
        </div>
      <Card id="production" className="glass rounded-2xl p-4 sm:p-5 scroll-mt-24">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="h-9 w-9 rounded-xl bg-brand-gradient flex items-center justify-center glow-brand-soft shrink-0">
            <Zap className="h-4.5 w-4.5 text-white" />
          </div>
          <div>
            <h3 className="font-semibold leading-tight">Production defaults</h3>
            <p className="text-xs text-muted-foreground">
              What the one-click pipeline does when you launch it
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Mic className="h-4.5 w-4.5 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium">Auto voiceover</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Render TTS narration automatically after the script
                </p>
              </div>
            </div>
            <Switch
              checked={form.autoVoiceover}
              onCheckedChange={(v) =>
                setForm((f) => ({ ...f, autoVoiceover: v }))
              }
              aria-label="Toggle automatic voiceover"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ImageIcon className="h-4.5 w-4.5 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium">Auto thumbnail</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Generate CogView cover art automatically after the voiceover
                </p>
              </div>
            </div>
            <Switch
              checked={form.autoThumbnail}
              onCheckedChange={(v) =>
                setForm((f) => ({ ...f, autoThumbnail: v }))
              }
              aria-label="Toggle automatic thumbnail"
            />
          </div>
        </div>

        {/* The auto-pilot rail — what "launch" actually runs, drawn. Fills
            the card's lower half so the two-toggle card doesn't strand a
            ragged void beside Content Defaults (the 2026-12 layout review). */}
        <div className="mt-4 pt-3.5 border-t border-white/8">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-3">
            The one-click pipeline
          </p>
          {/* 2026-12 density law — the stepper is one bounded strip: arrows
              never strand at a wrap break on narrow widths. */}
          <ol className="flex items-center gap-x-2 overflow-x-auto tf-scroll-bar pb-0.5">
            {[
              { icon: Wand2, label: "Brief" },
              { icon: ScanText, label: "Script" },
              { icon: Mic, label: "Voice", on: form.autoVoiceover },
              { icon: ImageIcon, label: "Cover", on: form.autoThumbnail },
              { icon: Play, label: "Ship" },
            ].map((s, i, arr) => (
              <li key={s.label} className="flex items-center gap-2 shrink-0">
                <span
                  title={
                    "on" in s && !s.on
                      ? "This stage is off — run it yourself in the studio"
                      : `Runs automatically: ${s.label}`
                  }
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs ${
                    "on" in s && !s.on
                      ? "border-white/8 bg-white/2 text-muted-foreground/60"
                      : "border-white/12 bg-white/4 text-white/75"
                  }`}
                >
                  <s.icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {s.label}
                </span>
                {i < arr.length - 1 && (
                  <ArrowRight className="h-3 w-3 text-white/30" aria-hidden="true" />
                )}
              </li>
            ))}
          </ol>
        </div>
      </Card>

      <Card id="content" className="glass rounded-2xl p-4 sm:p-5 scroll-mt-24">
        <h3 className="font-semibold">Content Defaults</h3>
        <p className="text-xs text-muted-foreground mb-4">
          Pre-fills the Create studio every time
        </p>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Default niche</Label>
            <Select
              value={form.defaultNiche}
              onValueChange={(v) => setForm((f) => ({ ...f, defaultNiche: v }))}
            >
              <SelectTrigger className="bg-white/5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {NICHES.map((n) => (
                  <SelectItem key={n} value={n}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Default tone</Label>
            <Select
              value={form.defaultTone}
              onValueChange={(v) => setForm((f) => ({ ...f, defaultTone: v }))}
            >
              <SelectTrigger className="bg-white/5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TONES.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Default length</Label>
            <Select
              value={form.defaultLength}
              onValueChange={(v) =>
                setForm((f) => ({ ...f, defaultLength: v }))
              }
            >
              <SelectTrigger className="bg-white/5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LENGTHS.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Default narrator</Label>
            <VoiceSelectWithPreview
              value={form.defaultVoice}
              onValueChange={(v) => setForm((f) => ({ ...f, defaultVoice: v }))}
              voices={voices}
            />
            <p className="text-xs text-muted-foreground leading-relaxed">
              Tap the <span className="text-primary">▶</span> next to a voice in
              the picker to hear how it sounds.
            </p>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <div className="flex items-center justify-between">
              <Label>Default speech speed</Label>
              <span className="text-xs font-medium tabular-nums text-primary">
                {Number(form.defaultSpeed).toFixed(1)}x
              </span>
            </div>
            <Slider
              value={[Number(form.defaultSpeed)]}
              min={0.5}
              max={2}
              step={0.1}
              onValueChange={([v]) =>
                setForm((f) => ({ ...f, defaultSpeed: v }))
              }
              aria-label="Default speech speed"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Default thumbnail style</Label>
            <Select
              value={form.defaultThumbStyle}
              onValueChange={(v) =>
                setForm((f) => ({ ...f, defaultThumbStyle: v }))
              }
            >
              <SelectTrigger className="bg-white/5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {THUMB_STYLES.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      <div id="security" className="scroll-mt-24">
        <SecurityAccessCard />
      </div>
      <div id="account" className="scroll-mt-24">
        <AccountDataCard />
      </div>

      <Card id="app-device" className="glass rounded-2xl p-4 sm:p-5 scroll-mt-24">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/90 flex items-center justify-center shrink-0 shadow-[0_0_18px_rgba(16,185,129,0.25)]">
            <Smartphone className="h-4.5 w-4.5 text-white" />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold leading-tight">App on this device</h3>
            <p className="text-xs text-muted-foreground">
              Install Ibismuh Studio as an app — its own window, no browser bar
            </p>
          </div>
        </div>
        <InstallAppButton />
        <div className="mt-4">
          <ManualInstallHint />
        </div>
      </Card>

      <Card id="youtube" className="glass rounded-2xl p-4 sm:p-5 scroll-mt-24">
        <div className="flex items-center gap-2.5 mb-1">
          <div className="h-9 w-9 rounded-xl bg-red-600/90 flex items-center justify-center shrink-0 shadow-[0_0_18px_rgba(239,43,70,0.25)]">
            <Play className="h-4.5 w-4.5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold leading-tight">YouTube Connection</h3>
            <p className="text-xs text-muted-foreground">
              One-click uploads — render, title, tags, thumbnail and all
            </p>
          </div>
          {yt?.connected && yt.channelTitle && (
            <Badge className="bg-red-500/15 text-red-200 border border-red-500/30 text-xs shrink-0">
              <Check className="h-3 w-3 mr-1" />
              {yt.channelTitle}
            </Badge>
          )}
        </div>

        {yt?.connected ? (
          <div className="mt-4 rounded-xl border border-red-500/20 bg-red-500/6 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {yt.channelThumb ? (
                <img
                  src={yt.channelThumb}
                  alt="Channel avatar"
                  className="h-10 w-10 rounded-full border border-white/15"
                />
              ) : (
                <div className="h-10 w-10 rounded-full bg-white/8 flex items-center justify-center">
                  <Play className="h-4 w-4 text-red-200" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">
                  {yt.channelTitle ?? "Connected channel"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Uploads publish as {yt.privacyStatus} · uploads from the video
                  dialog
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={disconnectYt}
              className="border-red-500/30 bg-red-500/8 text-red-200 hover:bg-red-500/15 h-7 text-xs"
            >
              Disconnect
            </Button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>OAuth client ID</Label>
                <Input
                  value={ytClientId}
                  onChange={(e) => setYtClientId(e.target.value)}
                  placeholder="1234-abc.apps.googleusercontent.com"
                  className="bg-white/5 border-white/10 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Client secret</Label>
                <SecretInput
                  value={ytClientSecret}
                  onChange={(e) => setYtClientSecret(e.target.value)}
                  placeholder={
                    yt?.configured ? "saved — type to replace" : "GOCSPX-…"
                  }
                  className="bg-white/5 border-white/10 text-xs"
                />
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/3 p-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                In{" "}
                <a
                  href="https://console.cloud.google.com/apis/credentials"
                  target="_blank"
                  rel="noreferrer"
                  className="text-foreground/80 hover:text-foreground underline underline-offset-2 inline-flex items-center gap-0.5"
                >
                  Google Cloud Console <ExternalLink className="h-2.5 w-2.5" />
                </a>{" "}
                create an OAuth client (Web application) and add this exact
                authorized redirect URI:
              </p>
              <div className="flex items-center gap-2 mt-2">
                <code className="flex-1 min-w-0 truncate rounded-lg bg-black/40 border border-white/10 px-2.5 py-1.5 text-xs text-foreground/80">
                  {yt?.callbackUrl ?? "…"}
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyCallbackUrl}
                  className="h-7 px-2.5 border-white/15 bg-white/4 shrink-0"
                  title="Copy the redirect URI"
                >
                  {ytCopied ? (
                    <Check className="h-3 w-3 text-emerald-300" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </Button>
              </div>
            </div>

            {/* 2026-12 density law — credential actions ride one bounded strip
                on narrow widths instead of stacking a half-empty wrap row. */}
            <div className="flex items-center gap-2 overflow-x-auto tf-scroll-bar pb-0.5">
              <Button
                size="sm"
                onClick={saveYtCredentials}
                disabled={
                  ytSaving || (!ytClientId.trim() && !ytClientSecret.trim())
                }
                className="border-white/15 bg-white/6 hover:bg-white/10 font-medium h-8 shrink-0"
                variant="outline"
              >
                {ytSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save credentials
              </Button>
              <Button
                size="sm"
                onClick={startConnect}
                disabled={ytConnecting || !yt?.configured}
                className="bg-brand-gradient hover:opacity-90 text-white font-medium h-8 shrink-0"
                title={
                  yt?.configured
                    ? "Opens the Google consent page in a new tab"
                    : "Save your client ID and secret first"
                }
              >
                {ytConnecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                Connect channel
              </Button>
              <Select
                value={yt?.privacyStatus ?? "unlisted"}
                onValueChange={async (v) => {
                  await fetch("/api/youtube/config", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ privacyStatus: v }),
                  });
                  void loadYouTube();
                }}
              >
                <SelectTrigger className="h-8 w-[130px] bg-white/5 border-white/10 text-xs shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-popover border-white/10">
                  <SelectItem value="unlisted">Upload as unlisted</SelectItem>
                  <SelectItem value="public">Upload as public</SelectItem>
                  <SelectItem value="private">Upload as private</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
      </Card>

      {/* AI providers — mix and match: one provider per task, shared creds */}
      <Card id="providers" className="glass rounded-2xl p-4 sm:p-5 scroll-mt-24 xl:col-span-2">
        <div className="flex items-center gap-2.5 mb-1">
          <div className="h-9 w-9 rounded-xl bg-indigo-500/90 flex items-center justify-center shrink-0 shadow-[0_0_18px_rgba(99,102,241,0.25)]">
            <Bot className="h-4.5 w-4.5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold leading-tight">AI Providers</h3>
            <p className="text-xs text-muted-foreground">
              Mix and match — point each task at the AI of your choice
            </p>
          </div>
        </div>

        {/* Shared credentials */}
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <p className="text-sm font-medium flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-primary" />
                Shared AI credentials
                <Badge className="bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-xs">
                  shared
                </Badge>
              </p>
              <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed max-w-xl">
                Choose a shared provider to use for compatible tasks. You can also select a provider separately for each task below.
              </p>
            </div>
            {zaiCreds.hasKey && (
              <Badge className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs shrink-0">
                {zaiCreds.maskedKey}
              </Badge>
            )}
          </div>

          {/* The real explainer — what the shared key does and does not do */}
          <div className="rounded-lg border border-white/10 bg-white/[0.02] overflow-hidden">
            <button
              type="button"
              onClick={() => setSharedHelpOpen((v) => !v)}
              aria-expanded={sharedHelpOpen}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-foreground/90 hover:bg-white/5 transition-colors"
            >
              What is this for?
              <ChevronDown
                className={`h-3.5 w-3.5 text-muted-foreground transition-transform shrink-0 ${
                  sharedHelpOpen ? "rotate-180" : ""
                }`}
              />
            </button>
            {sharedHelpOpen && (
              <ul className="px-3 pb-3 pt-2 border-t border-white/10 space-y-1.5">
                <li className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                  <span className="text-primary shrink-0">•</span>
                  <span>
                    Tasks can use the credentials of the shared provider you select.
                  </span>
                </li>
                <li className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                  <span className="text-primary shrink-0">•</span>
                  <span>
                    Background jobs inherit it — scheduled script generation,
                    voiceover and one-click pipeline runs all read it.
                  </span>
                </li>
                <li className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                  <span className="text-primary shrink-0">•</span>
                  <span>
                    Per-capability rows override it — a key saved inside a row
                    below wins for that task only.
                  </span>
                </li>
                <li className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                  <span className="text-primary shrink-0">•</span>
                  <span>
                    Keys are encrypted at rest — saved keys are stored
                    encrypted per account and never echoed back in full.
                  </span>
                </li>
              </ul>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3 [&>*]:min-w-0">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Shared Provider</Label>
              <Select
                value={zaiCreds.provider}
                onValueChange={(v) => {
                  // R2 — touched: a late in-flight credentials GET must not
                  // revert the provider the user just picked.
                  zaiTouchedRef.current = true;
                  const prov = CHAT_PROVIDERS.find((p) => p.id === v);
                  setZaiCreds((f) => ({
                    ...f,
                    provider: v,
                    baseUrl: prov?.defaultBaseUrl || "",
                  }));
                }}
              >
                <SelectTrigger className="bg-white/5 border-white/10 text-xs h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CHAT_PROVIDERS.map((p) => (
                    <SelectItem key={p.id} value={p.id} className="text-xs">
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>API base URL</Label>
              <Input
                value={zaiCreds.baseUrl}
                onChange={(e) => {
                  // R2 — touched: keep the user's typing over a late GET.
                  zaiTouchedRef.current = true;
                  setZaiCreds((f) => ({ ...f, baseUrl: e.target.value }));
                }}
                placeholder="Provider endpoint"
                className="bg-white/5 border-white/10 text-xs font-mono h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label>API key</Label>
              <SecretInput
                value={zaiCreds.apiKey}
                onChange={(e) => {
                  // R2 — touched: a late GET carries apiKey:"" and must
                  // never wipe the key being typed.
                  zaiTouchedRef.current = true;
                  setZaiCreds((f) => ({ ...f, apiKey: e.target.value }));
                }}
                placeholder={
                  zaiCreds.hasKey
                    ? `saved (${zaiCreds.maskedKey}) — type to replace`
                    : "Paste your API key"
                }
                className="bg-white/5 border-white/10 text-xs font-mono h-9"
              />
            </div>
          </div>
        </div>

        {/* Per-task provider rows */}
        <div className="mt-4 space-y-3">
          {(["chat", "tts", "asr", "image", "video"] as CapabilityId[]).map((cap) => {
            const row = prov[cap];
            const meta = CAPABILITY_META[cap];
            const providers = PROVIDERS_BY_CAPABILITY[cap];
            const active =
              providers.find((p) => p.id === row.provider);
            const shortLabel = active?.label.split(" (")[0] ?? "";
            const CapIcon =
              cap === "chat"
                ? PenLine
                : cap === "tts"
                  ? Mic
                  : cap === "asr"
                    ? AudioLines
                    : cap === "image"
                      ? ImageIcon
                      : Clapperboard;
            const test = provTests[cap];
            const chatRow = prov.chat;
            const canCopyChat =
              cap !== "chat" &&
              row.provider !== "zai" &&
              chatRow.provider === row.provider &&
              chatRow.hasKey;
            // Affordability signals for the selected provider — tier badge
            // next to the select, a one-line pricing caption, and the
            // $0/local lanes as one-click chips.
            const tier = active?.tier;
            const lifecycle=active?selectionLifecycle(cap,{provider:row.provider,model:row.model,baseUrl:row.baseUrl,visionModel:row.visionModel}):null;
            const canChoose=(p:typeof providers[number])=>providerRouteAvailable(cap,p.id)&&(p.models.length===0||p.models.some(m=>selectionLifecycle(cap,{provider:p.id,model:m.id}).state==="wired-unverified"));
            const modelChoices=active?.models.filter(m=>selectionLifecycle(cap,{provider:active.id,model:m.id,baseUrl:row.baseUrl}).state==="wired-unverified")??[];
            const localScript = cap === "chat" && row.provider === "ollama";
            const editProviderFields = (patch: Partial<Pick<typeof row, "model" | "baseUrl">>) => {
              // The existing provider loader must not replace an explicit edit
              // made while a settings GET is still resolving.
              provTouchedRef.current.add(cap);
              setProv((f) => ({ ...f, [cap]: { ...f[cap], ...patch } }));
            };
            const setup = active?.setup;
            const affordable = providers
              .filter((p) => p.tier === "local"&&canChoose(p))
              .slice(0, 5);

            // ONE setter for both the provider Select and the Affordable
            // picks chips — identical model-fallback + saved-key-restore
            // behavior (S159), and a freshly picked provider pops its
            // setup guide open.
            const changeProvider = (v: string) => {
              // R2 — a user switch supersedes the in-flight provider GET:
              // mark the row touched so the late response cannot revert it.
              provTouchedRef.current.add(cap);
              setProv((f) => {
                // Reopening the already chosen keyless local provider's
                // setup guide must not empty a typed/saved loopback URL.
                if (cap === "chat" && v === "ollama" && f[cap].provider === v) return f;
                // Provider changes are explicit, model changes must be too.
                const fallbackModel="";
                // S159 — switching providers RESTORES the newly
                // selected provider's own saved state (key badge
                // + base URL from the credentials map) instead of
                // wiping it. The key INPUT stays blank — secrets
                // never echo — but the placeholder and the badge
                // tell the truth: a saved key exists for THIS
                // provider, and saving with a blank field keeps
                // it. Going A → B → A brings A's key back.
                const saved = f[cap].keys?.[v];
                return {
                  ...f,
                  [cap]: {
                    ...f[cap],
                    provider: v,
                    model:
                      f[cap].provider === v
                        ? f[cap].model
                        : fallbackModel,
                    baseUrl: saved?.baseUrl ?? "",
                    apiKey: "",
                    hasKey: saved?.hasKey ?? false,
                    maskedKey: saved?.maskedKey ?? "",
                  },
                };
              });
              setGuideOpen((g) => ({ ...g, [cap]: true }));
            };

            // The unselected state ("" since 96551241 — explicit provider
            // selection) renders the SAME designed row, not a compact
            // fallback: the row's identity line (the desc the workspace
            // language names), the affordability chips, and the real combobox
            // belong to every row. The compact <label><select></label> shim
            // dropped all of that on EVERY fresh account — all five rows
            // start unselected, so the whole section silently lost its
            // anatomy (found by the S98 provider-row honesty pass).
            return (
              <div
                key={cap}
                role="group"
                aria-label={`${meta.label} provider settings`}
                className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-7 w-7 rounded-lg bg-white/6 flex items-center justify-center shrink-0">
                      <CapIcon className="h-3.5 w-3.5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{meta.label}</p>
                      <p
                        className="text-xs text-muted-foreground truncate"
                        title={meta.desc}
                      >
                        {meta.desc}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {row.provider !== "zai" && row.hasKey && (
                      <Badge className="bg-white/6 text-zinc-300 border border-white/10 text-xs shrink-0">
                        {shortLabel} · {row.maskedKey}
                      </Badge>
                    )}
                    {tier && (
                      <Badge
                        className={`${TIER_META[tier].cls} text-xs shrink-0`}
                      >
                        {TIER_META[tier].label}
                      </Badge>
                    )}
                    <Select
                      value={row.provider}
                      onValueChange={(v) => changeProvider(v)}
                    >
                      {/* title — the trigger truncates long registry labels
                          ("Zhipu GLM-TTS (voice cloning)"); the tooltip tells
                          the whole name (R2 GUI audit D8). */}
                      <SelectTrigger
                        title={providers.find((p) => p.id === row.provider)?.label}
                        className="bg-white/5 border-white/10 text-xs h-9 w-[230px] max-w-full"
                      >
                        <SelectValue placeholder="Choose a provider" />
                      </SelectTrigger>
                      <SelectContent>
                        {providers.filter(p=>p.id===row.provider||canChoose(p)).map((p) => (
                          <SelectItem
                            key={p.id}
                            value={p.id}
                            className="text-xs"
                          >
                            {p.label}{!canChoose(p)?" (unavailable)":""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {active&&<p className="text-xs text-muted-foreground">Saved configuration is not verified service health or output quality.</p>}
                {row.provider && unsupportedAsr(cap,row.provider) && (
                  <p className="text-xs text-amber-400">
                    The displayed voiceover-derived or historical preference is not a supported transcription provider.
                    Choose a compatible transcription provider explicitly. Saving other settings keeps this preference unchanged.
                  </p>
                )}
                {lifecycle&&lifecycle.state!=="wired-unverified"&&<p role="status" className="text-xs text-amber-400">{lifecycle.reason} Historical selections are preserved; choose a replacement explicitly.</p>}
                {/* The selected provider's pricing, in one honest line */}
                {active?.pricing && (
                  <p className="text-xs text-white/55 leading-relaxed">
                    {active.pricing}
                  </p>
                )}

                {/* Affordable picks — the $0/local lanes, one click away */}
                {affordable.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Coins className="h-3 w-3 text-primary" />
                      Affordable picks:
                    </span>
                    {affordable.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => changeProvider(p.id)}
                        aria-label={`Use ${p.label} for ${meta.label}`}
                        aria-pressed={row.provider === p.id}
                        title={p.pricing ?? p.label}
                        className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${
                          row.provider === p.id
                            ? "border-primary/50 bg-primary/15 text-primary"
                            : "border-white/10 bg-white/4 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {/* Human label ("Z.ai (GLM)") — the machine id read
                            like debug output on a user-facing chip. */}
                        {p.label.split(" (")[0]}
                      </button>
                    ))}
                  </div>
                )}

                {/* The setup guide — same anatomy for every provider
                    (Z.ai included): numbered steps, console/docs/pricing
                    links, and the key-format hint. */}
                {setup && (
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        setGuideOpen((g) => ({
                          ...g,
                          [cap]: !(g[cap] ?? false),
                        }))
                      }
                      aria-expanded={guideOpen[cap] ?? false}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-foreground/90 hover:bg-white/5 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <BookOpen className="h-3.5 w-3.5 text-primary" />
                        Setup guide
                        <span className="text-xs font-normal text-muted-foreground">
                          {setup.steps.length} steps
                        </span>
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-muted-foreground transition-transform shrink-0 ${
                          guideOpen[cap] ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {(guideOpen[cap] ?? false) && (
                      <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-2.5">
                        <ol className="space-y-2">
                          {setup.steps.map((step, i) => (
                            <li
                              key={i}
                              className="flex gap-2.5 text-xs leading-relaxed text-muted-foreground"
                            >
                              <span className="shrink-0 h-4.5 w-4.5 rounded-full bg-white/6 border border-white/10 text-xs flex items-center justify-center text-foreground/80 mt-px">
                                {i + 1}
                              </span>
                              <span>{step}</span>
                            </li>
                          ))}
                        </ol>
                        {(setup.consoleUrl ||
                          setup.docsUrl ||
                          setup.pricingUrl) && (
                          <div className="flex items-center gap-3 flex-wrap">
                            {setup.consoleUrl && (
                              <a
                                href={setup.consoleUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 inline-flex items-center gap-1"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Console
                              </a>
                            )}
                            {setup.docsUrl && (
                              <a
                                href={setup.docsUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 inline-flex items-center gap-1"
                              >
                                <BookOpen className="h-3 w-3" />
                                Docs
                              </a>
                            )}
                            {setup.pricingUrl && (
                              <a
                                href={setup.pricingUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 inline-flex items-center gap-1"
                              >
                                <Coins className="h-3 w-3" />
                                Pricing
                              </a>
                            )}
                          </div>
                        )}
                        {setup.keyFormat && (
                          <p className="text-xs text-white/40">
                            Key format: {setup.keyFormat}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {(() => {
                  const scored = provScores[cap];
                  if (!scored?.length) return null;
                  const top = scored[0];
                  const mine = scored.find((s) => s.provider === row.provider);
                  const pct = (n: number) => Math.round(n * 100);
                  // S98 — the factors are ATTRIBUTED. The old line printed the
                  // top pick's factors right after "yours N/100", so a user on
                  // together read zai's quality/cost numbers as their own.
                  const bitsOf = (s: (typeof scored)[number]) =>
                    `quality prior ${pct(s.factors.quality)} · reliability estimate ${pct(
                      s.factors.reliability,
                    )} · ${s.reasons[0] ?? ""}`;
                  return (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      <Sparkles className="inline h-3 w-3 mr-1 text-primary align-[-2px]" />
                      {top.provider === row.provider ? (
                        <>
                          Your pick has the highest advisory score —{" "}
                          <b className="text-foreground">{top.score}/100</b> ({
                            bitsOf(top)
                          }
                          )
                        </>
                      ) : (
                        <>
                          Highest advisory score:{" "}
                          <b className="text-foreground">{top.label}</b>{" "}
                          {top.score}/100 ({bitsOf(top)}) — yours{" "}
                          <b className="text-foreground">{mine?.score ?? "?"}/100</b>
                          {mine ? ` (${bitsOf(mine)})` : ""}
                        </>
                      )}
                    </p>
                  );
                })()}

                {row.provider === "zai" ? (
                  cap === "chat" ? (
                    <div className="grid sm:grid-cols-2 gap-3 [&>*]:min-w-0">
                      <div className="space-y-1.5">
                        <Label>Model</Label>
                        <Select
                          value={row.model}
                          onValueChange={(v) =>
                            setProv((f) => ({
                              ...f,
                              chat: { ...f.chat, model: v },
                            }))
                          }
                        >
                          <SelectTrigger className="bg-white/5 border-white/10 text-xs h-9 w-full max-w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {CHAT_MODELS.map((m) => (
                              <SelectItem
                                key={m.id}
                                value={m.id}
                                className="text-xs"
                              >
                                <span className="font-medium">{m.label}</span>
                                <span className="text-muted-foreground ml-1.5">
                                  {m.hint}
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Vision model (optional)</Label>
                        <Input
                          value={row.visionModel}
                          onChange={(e) =>
                            setProv((f) => ({
                              ...f,
                              chat: { ...f.chat, visionModel: e.target.value },
                            }))
                          }
                          placeholder="gateway default (e.g. glm-4.6v-flash)"
                          className="bg-white/5 border-white/10 text-xs font-mono h-9"
                        />
                      </div>
                    </div>
                  ) : cap === "video" ? (
                    <div className="space-y-1.5">
                      <Label>Video model</Label>
                      <Input
                        value={row.model}
                        onChange={(e) =>
                          setProv((f) => ({
                            ...f,
                            video: { ...f.video, model: e.target.value },
                          }))
                        }
                        placeholder="cogvideox-3"
                        className="bg-white/5 border-white/10 text-xs font-mono h-9 max-w-xs"
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Uses the shared key below unless you save your own
                      {cap === "tts"
                        ? " · 7 studio voices"
                        : " · CogView art with identity-locked edits"}
                    </p>
                  )
                ) : null}
                {row.provider === "zai" && (
                  <div className="space-y-1.5">
                    <Label>Z.ai API key (optional — per-account)</Label>
                    <SecretInput
                      value={row.apiKey}
                      onChange={(e) =>
                        setProv((f) => ({
                          ...f,
                          [cap]: { ...f[cap], apiKey: e.target.value },
                        }))
                      }
                      placeholder={
                        row.hasKey
                          ? `saved (${row.maskedKey}) — type to replace`
                          : "blank = use the shared platform key"
                      }
                      className="bg-white/5 border-white/10 text-xs font-mono h-9 max-w-md"
                    />
                    <p className="text-xs text-muted-foreground">
                      Your key stays encrypted per account (Stage 3). Leave
                      blank to keep using the shared platform key.
                    </p>
                  </div>
                )}
                {/* The provider's own credential block — only once a provider
                    is actually picked (the unselected state shows identity
                    + the combobox + the affordable picks, no config half-row). */}
                {active && row.provider !== "zai" && (
                  <div className="space-y-3">
                    {localScript && (
                      <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-2" aria-label="Ollama configuration guidance">
                        <p className="text-sm font-medium">Explicit local settings</p>
                        <p className="text-xs text-muted-foreground">
                          Examples and model chips are not saved values or proof of an installed model.
                          Enter the exact installed model tag (see <code>ollama list</code>) and the loopback API URL matching your Studio operator configuration.
                          For Creative Director, the model and literal 127.0.0.1 origin must match the operator pins. Leave the API key blank.
                        </p>
                        <p role="status" className="text-xs font-medium">
                          {!row.model.trim() || !row.baseUrl.trim()
                            ? `Incomplete form: ${!row.model.trim() ? "model not entered" : "model entered"} · ${!row.baseUrl.trim() ? "API URL not entered" : "API URL entered"}.`
                            : "Both values entered. Not a connection or model-readiness check."}
                        </p>
                        {!row.baseUrl.trim() && (
                          <Button type="button" variant="outline" size="sm" disabled={provSaving} className="max-w-full h-auto min-h-8 whitespace-normal text-left"
                            onClick={() => editProviderFields({ baseUrl: OLLAMA_LOOPBACK_EXAMPLE })}>
                            Use suggested loopback URL
                          </Button>
                        )}
                        <p className="text-xs text-muted-foreground break-words">
                          Suggested default-port URL: <code>{OLLAMA_LOOPBACK_EXAMPLE}</code>.
                          Use your own explicitly pinned port if different. Select <strong>Save &amp; apply</strong> to persist the values you entered; filling a field alone does not save or test it.
                        </p>
                      </div>
                    )}
                    <div className="grid sm:grid-cols-2 gap-3 [&>*]:min-w-0">
                      <div className="space-y-1.5">
                        <Label htmlFor={`provider-${cap}-base-url`}>API base URL</Label>
                        <Input
                          id={`provider-${cap}-base-url`}
                          value={row.baseUrl}
                          onChange={(e) => editProviderFields({ baseUrl: e.target.value })}
                          placeholder={localScript ? "Not entered — type loopback URL" : active.defaultBaseUrl}
                          className="bg-white/5 border-white/10 text-xs font-mono h-9"
                        />
                      </div>
                      {row.provider !== "pollinations" && (
                        <div className="space-y-1.5">
                          <Label>API key</Label>
                          <SecretInput
                            value={row.apiKey}
                            onChange={(e) =>
                              setProv((f) => ({
                                ...f,
                                [cap]: { ...f[cap], apiKey: e.target.value },
                              }))
                            }
                            placeholder={
                              row.hasKey
                                ? `saved (${row.maskedKey}) — type to replace`
                                : localScript ? "Not needed for local Director" : `Paste your ${shortLabel} key`
                            }
                            className="bg-white/5 border-white/10 text-xs font-mono h-9"
                          />
                        </div>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`provider-${cap}-model`}>Model</Label>
                      <Input
                        id={`provider-${cap}-model`}
                        value={row.model}
                        onChange={(e) => editProviderFields({ model: e.target.value })}
                        placeholder={localScript ? "Not entered — exact installed tag" : modelChoices[0]?.id ?? "Enter explicit model id"}
                        className="bg-white/5 border-white/10 text-xs font-mono h-9 max-w-xs"
                      />
                      {localScript && modelChoices.length > 0 && (
                        <p className="text-xs text-muted-foreground">Catalog examples only — choose one only if its exact tag is installed and pinned, otherwise type the installed tag.</p>
                      )}
                      {modelChoices.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {modelChoices.slice(0, 5).map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              aria-label={m.hint ? `${m.id} — ${m.hint}` : m.id}
                              onClick={() => editProviderFields({ model: m.id })}
                              className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${
                                row.model === m.id
                                  ? "border-primary/50 bg-primary/15 text-primary"
                                  : "border-white/10 bg-white/4 text-muted-foreground hover:text-foreground"
                              }`}
                              title={m.hint ?? m.id}
                            >
                              {m.id}
                            </button>
                          ))}
                        </div>
                      )}
                      {(() => {
                        // S98 — the hint IS the decision (FREE vs paid vs
                        // premium), and it used to live only in a hover
                        // title — invisible on touch. Show the selected (or
                        // default) model's hint as a caption; a custom id
                        // says so instead of staying silent.
                        const modelId = row.model.trim();
                        const sel = modelId
                          ? active.models.find((m) => m.id === modelId)
                          : localScript ? undefined : active.models[0];
                        if (modelId && !sel)
                          return (
                            <p className="text-xs text-muted-foreground pt-0.5">
                              custom model id — not from the catalog
                            </p>
                          );
                        if (!sel) return null;
                        return (
                          <p className="text-xs text-muted-foreground pt-0.5">
                            <span className="text-foreground/80">{sel.id}</span>
                            {sel.hint ? ` — ${sel.hint}` : ""}
                          </p>
                        );
                      })()}
                      {cap === "chat" && (
                        <div className="space-y-1.5 pt-1">
                          <Label className="text-xs">
                            Vision model (optional — quality gate)
                          </Label>
                          <Input
                            value={row.visionModel}
                            onChange={(e) =>
                              setProv((f) => ({
                                ...f,
                                chat: {
                                  ...f.chat,
                                  visionModel: e.target.value,
                                },
                              }))
                            }
                            placeholder={
                              row.model || "defaults to the script model"
                            }
                            className="bg-white/5 border-white/10 text-xs font-mono h-9 max-w-xs"
                          />
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {active.note}{" "}
                        <a
                          href={active.keyUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="underline underline-offset-2 hover:text-foreground inline-flex items-center gap-0.5"
                        >
                          Get a key <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      </p>
                    </div>
                    {canCopyChat && (
                      <button
                        type="button"
                        onClick={() => copyChatAccount(cap)}
                        className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 inline-flex items-center gap-1"
                      >
                        <Copy className="h-3 w-3" />
                        Use the same account as Script writing
                      </button>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={provTesting === cap}
                    onClick={() => {
                      if (test?.needsConfirm) testCapability(cap, cap, true);
                      else testCapability(cap, cap);
                    }}
                    className="border-white/15 bg-white/6 hover:bg-white/10 h-7 text-xs"
                    title="Local or non-generating connection probe; external generation tests require verified cost"
                  >
                    {provTesting === cap ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <FlaskConical className="h-3 w-3" />
                    )}
                    {test?.needsConfirm ? "Confirm — runs a paid test" : cap === "tts" && DIRECT_VOICES.some(v => v.provider === row.provider) ? "Test HTTP server" : "Test"}
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    Local or credential/health check only; external generation is paused until cost verification.
                  </span>
                </div>

                {cap === "tts" && DIRECT_VOICES.filter(v => v.provider === row.provider && v.classicNarration).map(v => (
                  <div key={v.voiceId} className="space-y-2 rounded-lg border border-white/10 p-3">
                    <p className="text-xs text-muted-foreground">Installed local worker: {v.label}. This tests the pinned offline voice directly, not the saved HTTP server or all provider voices. Other Kokoro stock voices can be auditioned in Voice Studio. Story and authored Slides support explicit stock selection; local Classic retains Michael and Joe.</p>
                    <Button size="sm" variant="outline" disabled={Boolean(provTesting)} onClick={() => testCapability("tts", "tts", false, v.voiceId)}>
                      Test installed local voice
                    </Button>
                    {provTests[`local-direct:${v.provider}`] && (
                      <p role="status" className="text-xs">{provTests[`local-direct:${v.provider}`]?.ok ? "✓ " : "✗ "}{provTests[`local-direct:${v.provider}`]?.text}</p>
                    )}
                  </div>
                ))}
                {test && (
                  <div
                    className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                      test.ok
                        ? "border-emerald-500/25 bg-emerald-500/8 text-emerald-200"
                        : "border-red-500/25 bg-red-500/8 text-red-200"
                    }`}
                  >
                    {test.ok ? "✓ " : "✗ "}
                    {test.text}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={saveProviders}
            disabled={provSaving}
            className="border-white/15 bg-white/6 hover:bg-white/10 font-medium h-8"
            variant="outline"
          >
            {provSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save &amp; apply
          </Button>
          <span className="text-xs text-muted-foreground">
            Applies to the very next AI call — no restart needed
          </span>
        </div>
      </Card>

      <div id="stock" className="scroll-mt-24 xl:col-span-2">
        <StockFootageSection />
      </div>
      <div id="music" className="scroll-mt-24 xl:col-span-2">
        <MusicLibrarySection />
      </div>
      <div id="music-acquire" className="scroll-mt-24 xl:col-span-2">
        <MusicAcquisitionPanel />
      </div>

      <Card id="pipeline" className="glass rounded-2xl p-4 sm:p-5 scroll-mt-24 xl:col-span-2">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="h-9 w-9 rounded-xl bg-brand-gradient flex items-center justify-center glow-brand-soft shrink-0">
            <ShieldCheck className="h-4.5 w-4.5 text-white" />
          </div>
          <div>
            <h3 className="font-semibold leading-tight">Pipeline Robustness</h3>
            <p className="text-xs text-muted-foreground">
              Quality gates and rate budgets that keep generations clean
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Consistency checks</Label>
              <Select
                value={form.consistencyCheck}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, consistencyCheck: v }))
                }
              >
                <SelectTrigger className="bg-white/5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">
                    Auto — judge after every paint
                  </SelectItem>
                  <SelectItem value="manual">
                    Manual — only when I press Check
                  </SelectItem>
                  <SelectItem value="off">
                    Off — no consistency engine
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                The visual consistency engine (identity, appearance, style)
                scores the storyboard art and proposes repairs. Auto runs it
                after a full storyboard paint and after each scene repaint;
                manual keeps it to the director card's Check button.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>VLM quality gate</Label>
              <Select
                value={form.qualityGate}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, qualityGate: v }))
                }
              >
                <SelectTrigger className="bg-white/5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="off">Off — generate blind</SelectItem>
                  <SelectItem value="thumbnails">Thumbnails only</SelectItem>
                  <SelectItem value="all">
                    Thumbnails + storyboard scenes
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                A vision model inspects generated art and re-rolls it once when
                it scores below the threshold.
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Re-roll threshold</Label>
                <span className="text-xs font-medium tabular-nums text-primary">
                  {form.qualityThreshold}/10
                </span>
              </div>
              <Slider
                value={[Number(form.qualityThreshold)]}
                min={1}
                max={9}
                step={1}
                onValueChange={([v]) =>
                  setForm((f) => ({ ...f, qualityThreshold: v }))
                }
                aria-label="Quality re-roll threshold"
              />
              <p className="text-xs text-muted-foreground">
                Images scoring under this get one automatic re-roll (best
                attempt is kept).
              </p>
            </div>
          </div>

          <Separator className="bg-white/8" />

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Gauge className="h-4.5 w-4.5 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium">Global AI rate budget</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Paces concurrent jobs so they never trip upstream 429s —
                  shared cool-downs when one call still does
                </p>
              </div>
            </div>
            <Switch
              checked={form.aiBudgetEnabled}
              onCheckedChange={(v) =>
                setForm((f) => ({ ...f, aiBudgetEnabled: v }))
              }
              aria-label="Toggle global AI rate budget"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {rateFields.map((r) => (
              <div key={r.key} className="space-y-1.5">
                <Label className="text-xs">{r.label} / min</Label>
                <Input
                  type="number"
                  min={1}
                  max={600}
                  value={form[r.key]}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      [r.key]: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="bg-white/5 tabular-nums"
                  aria-label={`${r.label} calls per minute`}
                />
                <p className="text-xs leading-tight text-muted-foreground">
                  {r.hint}
                </p>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card id="jobs" className="glass rounded-2xl p-4 sm:p-5 scroll-mt-24 xl:col-span-2">
        <div className="flex items-center justify-between gap-3 mb-1">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <History className="h-4.5 w-4.5 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold leading-tight">Background Jobs</h3>
              <p className="text-xs text-muted-foreground">
                Persistent queue — survives restarts, flags interrupted stages
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {anyActive && (
              <Badge
                variant="outline"
                className="border-amber-500/30 bg-amber-500/10 text-amber-200 text-xs"
                title="Auto-refreshing while jobs run"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse mr-1" />
                Live
              </Badge>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadJobs()}
              disabled={jobsLoading}
              className="gap-1.5"
              aria-label="Refresh job history"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${jobsLoading ? "animate-spin" : ""}`}
              />
              Refresh
            </Button>
          </div>
        </div>

        {/* 2026-12 density law — the kind filters scroll as one bounded rail
            instead of stacking a wrap wall when many kinds appear. */}
        <div
          className="flex items-center gap-1.5 mt-3 overflow-x-auto tf-scroll-bar pb-0.5"
          role="group"
          aria-label="Filter jobs by kind"
        >
          {[
            { id: "all", label: "All", count: jobs.length },
            ...[...new Set(jobs.map((j) => j.kind))].map((k) => ({
              id: k,
              label: KIND_META[k]?.label ?? k,
              count: jobs.filter((j) => j.kind === k).length,
            })),
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setKindFilter(f.id)}
              aria-pressed={kindFilter === f.id}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-xs transition-all ${
                kindFilter === f.id
                  ? "border-primary/50 bg-primary/15 text-cyan-200"
                  : "border-white/10 bg-white/4 text-muted-foreground hover:border-white/25"
              }`}
            >
              {f.label}
              <span className="tabular-nums opacity-70 ml-1">{f.count}</span>
            </button>
          ))}
        </div>

        <div className="mt-3 space-y-2 max-h-96 overflow-y-auto tf-scroll-bar pr-1">
          {(() => {
            const filtered =
              kindFilter === "all"
                ? jobs
                : jobs.filter((j) => j.kind === kindFilter);
            if (filtered.length === 0) {
              return (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  {jobs.length === 0
                    ? "No jobs yet — generate something and it will show up here with its full lifecycle."
                    : "No jobs of this kind in the recent history."}
                </p>
              );
            }
            return filtered.map((job) => {
              const meta = KIND_META[job.kind] ?? {
                label: job.kind,
                icon: LayoutGrid,
              };
              const status = STATUS_META[job.status] ?? STATUS_META.done;
              const Icon = meta.icon;
              const isRunning = job.status === "running";
              const isCancelling = cancellingIds.has(job.id);
              return (
                <div
                  key={job.id}
                  className="flex items-center gap-3 rounded-xl border border-white/8 bg-white/3 px-3 py-2.5"
                >
                  <div className="h-8 w-8 rounded-lg bg-white/8 flex items-center justify-center shrink-0">
                    <Icon className="h-4 w-4 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium truncate">
                        {meta.label}
                      </p>
                      <span
                        className={`text-xs px-1.5 py-0.5 rounded-md border font-semibold ${status.cls} ${isRunning ? "animate-pulse" : ""}`}
                      >
                        {status.label}
                      </span>
                      {isCancelling && (
                        <span className="text-xs text-amber-300/90">
                          stopping…
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {job.entityTitle ?? job.entityId}
                      {job.error ? ` — ${job.error}` : ""}
                    </p>
                    {isRunning &&
                      (job.label ? (
                        <p className="text-xs text-primary/90 truncate mt-0.5">
                          {job.label}
                          {typeof job.progress === "number"
                            ? ` · ${Math.round(job.progress * 100)}%`
                            : ""}
                        </p>
                      ) : typeof job.progress === "number" ? (
                        <div
                          className="h-1 rounded-full bg-white/8 mt-1.5 overflow-hidden"
                          role="progressbar"
                          aria-valuenow={Math.round(job.progress * 100)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className="h-full rounded-full bg-brand-gradient"
                            style={{
                              width: `${Math.max(4, job.progress * 100)}%`,
                            }}
                          />
                        </div>
                      ) : null)}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isRunning && (
                      <button
                        type="button"
                        onClick={() => cancelJob(job)}
                        disabled={isCancelling}
                        title="Cooperative cancel — stops at the next checkpoint, keeps completed work"
                        aria-label={`Cancel ${meta.label} job`}
                        className="grid h-7 w-7 place-items-center rounded-full border border-white/10 bg-white/8 text-muted-foreground hover:bg-red-500/15 hover:text-red-300 transition-colors disabled:opacity-50"
                      >
                        {isCancelling ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Ban className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    <div className="text-right">
                      <p className="text-xs font-medium tabular-nums">
                        {formatDuration(job.durationMs)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(job.startedAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                  </div>
                </div>
              );
            });
          })()}
        </div>
      </Card>

      {/* Sticky save bar — SAVES EVERYTHING in one click (content defaults +
          AI providers). The inline "Save & Apply" inside the AI Providers
          card still exists for quick iteration, but users no longer need to
          remember two save buttons. */}
      <div className="sticky bottom-4 z-20 xl:col-span-2">
        <div className="glass-strong rounded-2xl border border-white/10 tf-elev-3 px-4 py-3 flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground hidden sm:block leading-relaxed">
            Saves content defaults <em>and</em> AI providers together.
          </p>
          <Button
            onClick={handleSaveAll}
            // R2 — gated on the authoritative load: while it failed (or is
            // being retried), the form may not reflect the user's real
            // settings, so saving is disabled until the load lands.
            disabled={saving || provSaving || loadFailed}
            className="bg-brand-gradient hover:opacity-90 font-semibold min-w-40 shrink-0"
          >
            {saving || provSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save All Changes
          </Button>
        </div>
      </div>
      </div>
    </div>
  );
}

interface StockKeyState {
  hasKey: boolean;
  maskedKey: string;
}

function StockFootageSection() {
  const { toast } = useToast();
  const [pexels, setPexels] = useState("");
  const [pixabay, setPixabay] = useState("");
  const [saved, setSaved] = useState<{
    pexels: StockKeyState;
    pixabay: StockKeyState;
  } | null>(null);
  const [keyUrls, setKeyUrls] = useState<{ pexels: string; pixabay: string }>({
    pexels: "https://www.pexels.com/api/",
    pixabay: "https://pixabay.com/api/docs/#api_key",
  });
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [tests, setTests] = useState<
    Record<string, { ok: boolean; text: string } | undefined>
  >({});

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/settings/stock", { cache: "no-store" });
      if (!res.ok) return;
      const d = await res.json();
      setSaved({ pexels: d.pexels, pixabay: d.pixabay });
      if (d.keyUrls) setKeyUrls(d.keyUrls);
    } catch {
      /* non-critical */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const body: Record<string, string> = {};
      if (pexels.trim()) body.pexels = pexels.trim();
      if (pixabay.trim()) body.pixabay = pixabay.trim();
      if (Object.keys(body).length === 0) {
        toast({ title: "Nothing to save — paste a key first" });
        return;
      }
      const res = await fetch("/api/settings/stock", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`);
      setSaved({ pexels: d.pexels, pixabay: d.pixabay });
      setPexels("");
      setPixabay("");
      toast({
        title: "Stock keys saved",
        description: "Ready to match b-roll in the Stock render mode.",
      });
    } catch (err) {
      toast({
        title: "Could not save stock keys",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const test = async (provider: "pexels" | "pixabay") => {
    setTesting(provider);
    setTests((t) => ({ ...t, [provider]: undefined }));
    try {
      const res = await fetch("/api/settings/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`);
      setTests((t) => ({
        ...t,
        [provider]: {
          ok: true,
          text: `Search works — ${d.results} clips found${d.sample ? ` · best: ${d.sample}` : ""}`,
        },
      }));
    } catch (err) {
      setTests((t) => ({
        ...t,
        [provider]: {
          ok: false,
          text: err instanceof Error ? err.message : "Test failed",
        },
      }));
    } finally {
      setTesting(null);
    }
  };

  const rows: {
    id: "pexels" | "pixabay";
    label: string;
    value: string;
    setValue: (v: string) => void;
    state: StockKeyState | null;
  }[] = [
    {
      id: "pexels",
      label: "Pexels API key",
      value: pexels,
      setValue: setPexels,
      state: saved?.pexels ?? null,
    },
    {
      id: "pixabay",
      label: "Pixabay API key",
      value: pixabay,
      setValue: setPixabay,
      state: saved?.pixabay ?? null,
    },
  ];

  return (
    <Card className="glass rounded-2xl p-4 sm:p-5">
      <div className="flex items-center gap-2.5 mb-1">
        <div className="h-9 w-9 rounded-xl bg-emerald-600/90 flex items-center justify-center shrink-0">
          <Film className="h-4.5 w-4.5 text-white" />
        </div>
        <div>
          <h3 className="font-semibold leading-tight">Stock Footage</h3>
          <p className="text-xs text-muted-foreground">
            Free b-roll for the &ldquo;Stock b-roll&rdquo; render mode — real
            footage matched per scene
          </p>
        </div>
      </div>

      <p className="text-xs text-muted-foreground leading-relaxed mt-3 mb-4">
        Both providers are free. Pexels needs a key from{" "}
        <a
          href={keyUrls.pexels}
          target="_blank"
          rel="noreferrer"
          className="text-primary underline underline-offset-2"
        >
          pexels.com/api
        </a>{" "}
        (instant); Pixabay needs one from{" "}
        <a
          href={keyUrls.pixabay}
          target="_blank"
          rel="noreferrer"
          className="text-primary underline underline-offset-2"
        >
          pixabay.com/api/docs
        </a>
        . Add either one — both together give the best match coverage. Footage
        credits are recorded per scene automatically.
      </p>

      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.id} className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>{row.label}</Label>
              <div className="flex items-center gap-2">
                {row.state?.hasKey ? (
                  <Badge
                    variant="outline"
                    className="border-emerald-500/25 bg-emerald-500/8 text-emerald-300 text-xs"
                  >
                    saved · {row.state.maskedKey}
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-white/15 bg-white/5 text-muted-foreground text-xs"
                  >
                    not set
                  </Badge>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={
                    testing === row.id ||
                    (!row.state?.hasKey && !row.value.trim())
                  }
                  onClick={() => test(row.id)}
                  className="border border-white/15 bg-white/6 hover:bg-white/10 h-7 text-xs px-2"
                >
                  {testing === row.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <FlaskConical className="h-3 w-3" />
                  )}
                  Test
                </Button>
              </div>
            </div>
            <Input
              type="password"
              placeholder={
                row.state?.hasKey
                  ? "Saved — paste a new key to replace"
                  : `Paste your ${row.id === "pexels" ? "Pexels" : "Pixabay"} key`
              }
              value={row.value}
              onChange={(e) => row.setValue(e.target.value)}
              className="bg-white/5"
              autoComplete="off"
            />
            {tests[row.id] && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                  tests[row.id]?.ok
                    ? "border-emerald-500/25 bg-emerald-500/8 text-emerald-200"
                    : "border-red-500/25 bg-red-500/8 text-red-200"
                }`}
              >
                {tests[row.id]?.ok ? "✓ " : "✗ "}
                {tests[row.id]?.text}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={save}
          disabled={saving || (!pexels.trim() && !pixabay.trim())}
          className="border-white/15 bg-white/6 hover:bg-white/10 font-medium h-8"
          variant="outline"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          Save keys
        </Button>
        <span className="text-xs text-muted-foreground">
          Test runs one real search (free) against the saved key
        </span>
      </div>
    </Card>
  );
}
