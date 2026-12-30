"use client";

import { isLegacyDirectSelection,legacyDirectScope,legacyDirectCompatible } from "@/lib/ibismuh/legacy-voice-selection";
import { useCallback, useEffect, useRef, useState } from "react";
import { generationFlows, generationLane } from "@/lib/ibismuh/generation-flow";
import { LANE_UI_META } from "@/lib/ibismuh/video-lanes";
import { Youtube } from "@/components/ibismuh/icons";
import {
  useAppStore,
  WORKSPACE_AREA_IDS,
  type WorkspaceAreaId,
} from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge, formatDuration, timeAgo, useVoices, VoiceSelectWithPreview, VOICES_CHANGED_EVENT, Kbd } from "@/components/ibismuh/shared";
import { MusicPickerCard, MixPreviewButton, type MusicPickerValue } from "@/components/ibismuh/music-controls";
import { MusicDirectorPanel } from "@/components/ibismuh/music-director-panel";
import { MotionControlsCard, type MotionPickerValue } from "@/components/ibismuh/motion-controls";
import { TransitionControlsCard, type TransitionPickerValue } from "@/components/ibismuh/transition-controls";
import { InlineCloneSetup } from "@/components/ibismuh/inline-clone-setup";
import { BrandKitCard } from "@/components/ibismuh/brand-kit";
import { SceneStudioPanel } from "@/components/ibismuh/scene-editor";
import WhiteboardStudio from "@/components/ibismuh/whiteboard/whiteboard-studio";
import WhiteboardWorkflowPanel from "@/components/ibismuh/whiteboard/workflow-panel";
import GraphicsStudio from "@/components/ibismuh/graphics/graphics-studio";
import { AdvertisementStudio } from "@/components/ibismuh/advertisement/advertisement-studio";
import { PodcastStudio } from "@/components/ibismuh/podcast/podcast-studio";
import { DirectorCard } from "@/components/ibismuh/director-card";
import { Scene3DPanel } from "@/components/ibismuh/scene3d-panel";
import { CriticCard } from "@/components/ibismuh/critic-card";
import { ProductionBoard, useProductionBoard, stageStateForArea, BOARD_STAGE_DOT } from "@/components/ibismuh/production-board";
import { PacingStrip } from "@/components/ibismuh/pacing-strip";
import { TimelineStudio } from "@/components/ibismuh/timeline-studio";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { ArrowLeft, CircleCheck, CircleX, CircleHelp, Ban, Brush } from "lucide-react";
import {
  pollVoiceover,
  pollThumbnail,
  pollVariants,
  pollStoryboard,
  pollRender,
  pollScene,
  pollSlide,
  pollVerify,
  pollComments,
  pollShort,
  pollConvert,
  type RenderStalenessStatus,
  pollScript,
} from "@/lib/ibismuh/poll";
import {
  VOICES,
  LENGTHS,
  RENDER_MODES,
  type VideoDTO,
  type VariantDTO,
  type SceneDTO,
  type SlideDTO,
  type VerifyReportDTO,
  type CommentsKitDTO,
  type YouTubeStatusDTO,
  type AssembledTimelineDTO,
} from "@/lib/ibismuh/types";
import { EXPORT_PRESETS, type ExportPreset } from "@/lib/ibismuh/studio-doc";
import { renderGateReason } from "@/lib/ibismuh/render-cta";
import {
  Mic,
  ImageIcon,
  Rocket,
  Loader2,
  Sparkles,
  Trash2,
  FileText,
  Tag,
  Download,
  CalendarPlus,
  FlaskConical,
  Check,
  UserRound,
  LayoutGrid,
  Clapperboard,
  Presentation,
  RefreshCw,
  Zap,
  Eye,
  ScanText,
  MessageCircle,
  Copy,
  ExternalLink,
  Captions,
  Smartphone,
  Upload,
  Link2,
  AudioLines,
  Bot,
  ChevronDown,
  Pencil,
  Wand2,
  Play,
  Square,
  Package,
  Film,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { clsx } from "clsx";

/** T-4.12 — QC checks grouped for the scorecard (ids from qc.ts runQcReport).
 *  Anything not listed lands in an "Other" group so future checks still show. */
const QC_GROUPS: { title: string; ids: string[] }[] = [
  {
    title: "Video",
    ids: ["playable", "aspect", "black-frames", "frozen-frames", "static-shots", "tail-fade", "flicker", "stutter", "cut-alignment", "restricted-visual", "subject-continuity", "text-artifacts"],
  },
  { title: "Audio", ids: ["loudness", "true-peak", "loudness-range", "dead-air"] },
  { title: "Sync", ids: ["duration", "captions"] },
];

/** QC checks store a three-state status (qc.ts); older reports predate it.
 * Fall back to the legacy boolean so pre-upgrade reports still render. */
function qcCheckStatus(c: { status?: "pass" | "fail" | "unmeasured"; pass: boolean }) {
  return c.status ?? (c.pass ? "pass" : "fail");
}

/** R2 GUI pass — the five workspace areas get identity (icon per area) so a
 *  newcomer can tell Canvas from Timeline at a glance, and the row stops
 *  reading as five anonymous text chips. Shared by the wide layout and the
 *  <1024px stacked layout so both mount the same triggers. */
const AREA_TABS = [
  { value: "director", label: "Director", icon: Clapperboard },
  { value: "storyboard", label: "Storyboard", icon: LayoutGrid },
  { value: "canvas", label: "Canvas", icon: Brush },
  { value: "timeline", label: "Timeline", icon: Film },
  { value: "inspector", label: "Inspector", icon: Package },
] as const;

interface StoryboardResponse {
  scenes: SceneDTO[];
  complete: boolean;
  generating: boolean;
  error: string | null;
}

/** B3 — the production workspace (docs/design/B3_PRODUCTION_WORKSPACE_SPEC.md).
 *
 *  One full-page surface per project: Director · Storyboard · Canvas · Timeline
 *  · Inspector (Director · Inspector for classic narration projects). The
 *  interior carries the entire battle-tested production engine — script beats,
 *  storyboard grid, scene re-rolls, Timeline Studio, QC scorecard + ship gate,
 *  voice panel, publish flow — previously hosted in a cramped detail dialog.
 *  The dialog chrome is retired: Projects (and every other entry point) lands
 *  here, and the exit condition — inspect and revise individual scenes without
 *  leaving the project — is the Canvas area: a scene rail + SceneStudioPanel
 *  inline, no nested dialog.
 */
export function ProductionWorkspace({
  video,
  area = null,
  onAreaChange,
  onClose,
  onChanged,
  onDeleted,
}: {
  video: VideoDTO | null;
  /** 2026-11 — the five workspace areas are first-class pages. When the host
   *  passes an area, the active page is CONTROLLED by the app's view state
   *  (each area owns a page with its own hash and header); when null the
   *  workspace seeds itself (the transient "workspace" landing). */
  area?: WorkspaceAreaId | null;
  /** Area page navigation — the host routes it to setView, so a tab click
   *  is a page change (URL, header and sidebar light all follow). */
  onAreaChange?: (a: WorkspaceAreaId) => void;
  onClose: () => void;
  onChanged: (v: VideoDTO) => void;
  onDeleted: (id: string) => void;
}) {
  const { toast } = useToast();
  const bumpRefresh = useAppStore((s) => s.bumpRefresh);
  const setView = useAppStore((s) => s.setView);
  const setScheduleVideoId = useAppStore((s) => s.setScheduleVideoId);
  const setFocusVideoId = useAppStore((s) => s.setFocusVideoId);
  const [busy, setBusy] = useState<string | null>(null);
  const [variants, setVariants] = useState<VariantDTO[]>([]);

  // S86 (B3 ids) — the story-format workspace area is CONTROLLED so surfaces
  // can navigate to it (the critic card's repair lane: "Open Storyboard"
  // lands the human where the Director card + scene re-rolls live; the
  // storyboard's "Edit scene" lands on Canvas). Seeded with the same law the
  // dialog used — a watchable video opens on Timeline, everything else on
  // Director; re-seeded per video below. When the host passes an explicit
  // area the store wins (first-class pages law, 2026-11).
  const [seedTab, setSeedTab] = useState<string>(
    video?.hasVideo || video?.hasVoiceover ? "timeline" : "director"
  );
  const activeTab = area ?? seedTab;
  const editorDirty = useRef(false);
  const reportEditorChange = useCallback((dirty: boolean) => { editorDirty.current = dirty; }, []);
  const canLeaveEditor = () => !editorDirty.current || window.confirm(
    "Leave this editor? Unsaved changes will be lost. Choose Cancel to keep editing."
  );
  const changeTab = (t: string) => {
    if (t !== activeTab && !canLeaveEditor()) return;
    setSeedTab(t);
    if (
      onAreaChange &&
      (WORKSPACE_AREA_IDS as string[]).includes(t)
    )
      onAreaChange(t as WorkspaceAreaId);
  };

  // Storyboard state
  const [scenes, setScenes] = useState<SceneDTO[]>([]);
  const [boardGenerating, setBoardGenerating] = useState(false);

  // B4-1 — the professional editing layout lives at ≥1024px (lg): the work
  // area, the Inspector rail and the Timeline strip are SIMULTANEOUS and
  // resizable. Below lg the B3 stacked tabs render unchanged (mobile law).
  // State-init false + effect flip = no hydration mismatch (the useIsMobile
  // pattern).
  const [isWide, setIsWide] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setIsWide(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  // Keynote slides state — the designed deck (render mode "slides" only).
  // null = the deck hasn't been designed yet (no render / re-roll so far).
  const [slides, setSlides] = useState<SlideDTO[] | null>(null);

  // Render state
  const [renderMode, setRenderMode] = useState<string>("kenburns");
  const [subtitles, setSubtitles] = useState(true);
  const [smartCaps, setSmartCaps] = useState(true); // ASR-synced caption cues (Phase 4)
  // S3 — delivery encode tier for the next render (the export-preset picker
  // owns it; persisted on the timeline doc's renderPrefs between sessions).
  const [exportQuality, setExportQuality] = useState<"draft" | "standard" | "high">("standard");
  // Per-video music overrides (null = follow Settings defaults) — PATCHed with a
  // debounce so slider drags don't spam the API.
  const [musicDraft, setMusicDraft] = useState<MusicPickerValue>({
    enabled: null,
    trackId: null,
    volume: null,
    fadeIn: null,
    fadeOut: null,
    ducking: null,
    duckingIntensity: null,
    mood: null,
  });
  const musicPatchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Per-video Smart Motion (Ken Burns) overrides — same debounced PATCH pattern.
  const [motionDraft, setMotionDraft] = useState<MotionPickerValue>({
    mode: null,
    intensity: null,
    curve: null,
    vary: null,
  });
  const motionPatchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Per-video scene-transition overrides — same debounced PATCH pattern.
  const [transitionDraft, setTransitionDraft] = useState<TransitionPickerValue>({
    style: null,
    durationSec: null,
  });
  const transitionPatchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // B3 — Canvas area: which scene the Canvas surface edits (1-based). The
  // storyboard's "Edit scene" lands here with the scene picked; the rail
  // re-picks. A vanished index (regenerated board) falls back to scene 1 at
  // read time — no stale empty state.
  const [canvasScene, setCanvasScene] = useState<number>(1);
  // Stage 4a (T-4.5) — storyboard density: comfortable grid ↔ filmstrip.
  const [boardDensity, setBoardDensity] = useState<"grid" | "film">("grid");
  const [renderLabel, setRenderLabel] = useState<string | null>(null);
  // R2 GUI pass — numeric render progress so the poll's (current/total) can
  // drive a real progress bar under the area tabs (visible from every tab,
  // not just the Render panel that hosts the text line). G6 adds the
  // OBSERVED elapsed seconds (from the poll's own ticks — an honest lower
  // bound, never a fabricated ETA).
  const [renderProgress, setRenderProgress] = useState<{
    current: number;
    total: number;
    elapsedSec: number;
  } | null>(null);
  // G3 — the standing final's provenance verdict, fetched live from
  // GET /render whenever a final exists. The deck renders it so an
  // edited-after-render project never silently shows its old MP4. The
  // verdict is DERIVED at read time (no-final ⇒ null) — the effect only
  // ever syncs the fetch, never setState-synchronously.
  const [renderStalenessState, setRenderStaleness] = useState<RenderStalenessStatus | null>(null);
  const renderStaleness: RenderStalenessStatus | null = video?.hasVideo
    ? renderStalenessState
    : null;

  // The verdict re-proves itself whenever the CONTENT moves (updatedAt is
  // the row's own clock — every edit, render or approval bumps it) or the
  // final appears/disappears. Server-side law: computed live, never stored
  // (render-assembly.ts), so the client just mirrors the latest GET.
  useEffect(() => {
    if (!video?.hasVideo) return;
    let cancelled = false;
    fetch(`/api/videos/${video.id}/render`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setRenderStaleness(d?.staleness ?? null);
      })
      .catch(() => {
        if (!cancelled) setRenderStaleness(null);
      });
    return () => {
      cancelled = true;
    };
  }, [video?.id, video?.updatedAt, video?.hasVideo]);

  // Narration check state (Phase 3 — ASR proofreading)
  const [verifyReport, setVerifyReport] = useState<VerifyReportDTO | null>(null);
  const [verifyRunning, setVerifyRunning] = useState(false);

  // Engagement kit state (Phase 4 — retention comments)
  const [commentsKit, setCommentsKit] = useState<CommentsKitDTO | null>(null);
  const [kitRunning, setKitRunning] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // YouTube ship state (S17 — the real publish flow). The old surface was a
  // fossil: "Upload to YouTube" fired /upload (a route that never existed —
  // a guaranteed 404) and "Publish" PATCHed status:"published" while a toast
  // claimed "added to the upload queue" — no queue, no upload. The real
  // machinery (POST /publish → runUploadJob) now gets a review-then-post
  // panel: channel, title, description, tags, privacy and schedule are
  // REVIEWED, one click ships, the job's progress drives the wait.
  const [ytStatus, setYtStatus] = useState<YouTubeStatusDTO | null>(null);
  const [pubOpen, setPubOpen] = useState(false);
  const [pubDefaults, setPubDefaults] = useState<{ privacyStatus: string } | null>(null);
  const [pubTitle, setPubTitle] = useState("");
  const [pubDesc, setPubDesc] = useState("");
  const [pubTags, setPubTags] = useState("");
  const [pubPrivacy, setPubPrivacy] = useState("unlisted");
  const [pubAt, setPubAt] = useState(""); // datetime-local string; empty = immediate
  const [pubBusy, setPubBusy] = useState(false);
  const [pubProgress, setPubProgress] = useState<string | null>(null);

  // QC re-run state (S17 — the pre-flight gate): the /qc route re-measures
  // the standing render WITHOUT paying for a re-render; the scorecard shows
  // the fresh report when the job lands.
  const [qcRerunning, setQcRerunning] = useState(false);

  // S40 — the ship gate's human side: accepting the standing report's
  // blocking findings (a note is mandatory; the acceptance expires with the
  // next report). Open/note/busy for the "Ship anyway" panel.
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideNote, setOverrideNote] = useState("");
  const [overriding, setOverriding] = useState(false);

  // Bring-your-own-voice state — swap TTS voices for uploaded / internet audio
  const [voicePanelOpen, setVoicePanelOpen] = useState(false);
  const [voiceMode, setVoiceMode] = useState<"tts" | "upload" | "url" | "clone">("tts");
  const [voiceUrl, setVoiceUrl] = useState("");
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [pickedVoice, setPickedVoice] = useState<string>(video?.voice ?? "jam");
  const directScope=video?legacyDirectScope(video):undefined;
  const { voices, cloneStatus, cloneHint } = useVoices(directScope);
  const invalidLocal=isLegacyDirectSelection(pickedVoice)&&(!legacyDirectCompatible(pickedVoice,directScope)||video?.ttsSpeed!==1||!voices.some(v=>v.id===pickedVoice&&!v.disabled));

  // Voice cloning (Zhipu GLM-TTS-Clone) — clone a voice from a short sample,
  // then narrate with it like any studio voice.
  const [cloneFile, setCloneFile] = useState<File | null>(null);
  const [cloneName, setCloneName] = useState("");
  const [cloneSampleText, setCloneSampleText] = useState("");
  const [cloning, setCloning] = useState(false);
  // Fresh clones whose preview is still synthesizing on the (CPU-bound) voice
  // server — polled until GET /api/voices/{id}/audition answers 200, then the
  // ▶ on the clone unlocks automatically.
  const [pendingAuditions, setPendingAuditions] = useState<string[]>([]);
  const [cloneProfiles, setCloneProfiles] = useState<
    { id: string; name: string; providerVoiceId: string; durationSec: number | null; hasAudition: boolean; createdAt: string }[]
  >([]);
  const [auditionPlaying, setAuditionPlaying] = useState<string | null>(null);
  const auditionRef = useRef<HTMLAudioElement | null>(null);

  // Keep the picked voice inside the ACTIVE provider's catalog (switching the
  // voiceover provider in Settings can invalidate the stored voice), and
  // re-seed it when a different video (or fresh server state) arrives. Both
  // are render-time adjusts now (guarded, convergent) — same triggers as
  // the old effects, one fewer paint. Order preserved from the effect
  // sequence: the catalog validity first, the video re-seed second (a
  // re-seed that lands an off-catalog voice wins, as before).
  const [seedVoiceVideoId, setSeedVoiceVideoId] = useState<string | null>(video?.id ?? null);
  const [seedVoice, setSeedVoice] = useState<string | null>(video?.voice ?? null);
  if (!directScope && !isLegacyDirectSelection(pickedVoice)&&voices.length && !voices.some((v) => v.id === pickedVoice)) {
    setPickedVoice(voices[0].id);
  }
  if (video && (seedVoiceVideoId !== video.id || seedVoice !== video.voice)) {
    setSeedVoiceVideoId(video.id);
    setSeedVoice(video.voice);
    setPickedVoice(video.voice);
  }

  // Auto-Short state (Phase 5 — 9:16 vertical cut)
  const [shortScenePick, setShortScenePick] = useState<number | "auto">("auto");
  const [shortRunning, setShortRunning] = useState(false);

  const isStory = video?.format === "story";

  const reloadScenes = useCallback(async (videoId: string) => {
    try {
      const res = await fetch(`/api/videos/${videoId}/storyboard`, { cache: "no-store" });
      if (!res.ok) return;
      const data: StoryboardResponse = await res.json();
      setScenes(data.scenes ?? []);
      setBoardGenerating(Boolean(data.generating));
    } catch {
      /* non-fatal */
    }
  }, []);

  // Keynote slides — deck DTOs (slide designs + PNG previews). Non-fatal:
  // the storyboard grid falls back to scene art whenever this is null.
  const reloadSlides = useCallback(async (videoId: string) => {
    try {
      const res = await fetch(`/api/videos/${videoId}/slides`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { slides?: SlideDTO[] | null };
      setSlides(data.slides ?? null);
    } catch {
      /* non-fatal */
    }
  }, []);

  const refreshVideo = useCallback(
    async (videoId: string) => {
      const res = await fetch(`/api/videos/${videoId}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.video) onChanged(data.video);
      }
    },
    [onChanged]
  );

  // UI/UX plan §5 — the project header owns an EDITABLE title: the operator
  // renames the production in place (PATCH /api/videos/[id] already speaks
  // `title`, sliced to 120 server-side). Success is server-confirmed via the
  // refresh; a failed rename toasts and leaves the old title standing.
  const [titleEditing, setTitleEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [titleSaving, setTitleSaving] = useState(false);
  const saveTitle = useCallback(async () => {
    if (!video) return;
    const next = titleDraft.trim().slice(0, 120);
    if (!next || next === (video.title ?? video.topic ?? "")) {
      setTitleEditing(false);
      return;
    }
    setTitleSaving(true);
    try {
      const res = await fetch(`/api/videos/${video.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: next }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error ?? `HTTP ${res.status}`);
      }
      setTitleEditing(false);
      await refreshVideo(video.id);
      toast({ title: "Title updated", description: next });
    } catch (err) {
      toast({
        title: "Rename failed",
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    } finally {
      setTitleSaving(false);
    }
  }, [video, titleDraft, refreshVideo, toast]);

  // Slice 3 (Phase One §4.3) — the captions lane's independent retry: the
  // publish is non-fatal by law, so a failed SRT must never demand a
  // re-render. One click POSTs the retry endpoint, which rebuilds the SRT
  // from the DELIVERED manifest windows (no re-render) and refreshes the
  // row so the chip flips to ok/failed honestly.
  const [captionsRetrying, setCaptionsRetrying] = useState(false);
  const retryCaptions = useCallback(async () => {
    if (!video) return;
    setCaptionsRetrying(true);
    try {
      const res = await fetch(`/api/videos/${video.id}/captions`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string; cues?: number };
      if (!res.ok) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      await refreshVideo(video.id);
      toast({
        title: "Captions rebuilt",
        description: `${data.cues ?? 0} cue(s) — subtitles.srt is back in the export ZIP`,
      });
    } catch (err) {
      toast({
        title: "Caption retry failed",
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    } finally {
      setCaptionsRetrying(false);
    }
  }, [video, refreshVideo, toast]);


  // Reset + re-seed the dialog's transient state whenever the open video
  // changes — React's documented render-time adjust (guarded seed compare)
  // replaces the old effect's synchronous block: same trigger (the video
  // id), same final state, one fewer paint. The network loads stay in the
  // effect below.
  // Sentinel init: this component mounts ONLY with its project already
  // loaded (workspace-view renders an empty state until the DTO lands), so
  // initializing with the current id made the first compare always false and
  // the seed block dead — per-video music/motion/transition overrides (the
  // Music Director mood included) never reached the cards. "" is not a real
  // video id, so the first render seeds; every later render guards normally.
  const [seedVideoId, setSeedVideoId] = useState<string | null>("");
  if (seedVideoId !== (video?.id ?? null)) {
    setSeedVideoId(video?.id ?? null);
    if (!video?.id) {
      setVariants([]);
      setScenes([]);
      setSlides(null);
    } else {
      setRenderMode(video.renderMode ?? "kenburns");
      setSeedTab(video.hasVideo || video.hasVoiceover ? "timeline" : "director");
      setMusicDraft({
        enabled: video.musicEnabled ?? null,
        trackId: video.musicTrackId ?? null,
        volume: video.musicVolume ?? null,
        fadeIn: video.musicFadeIn ?? null,
        fadeOut: video.musicFadeOut ?? null,
        ducking: video.musicDucking ?? null,
        duckingIntensity: video.musicDuckingIntensity ?? null,
        mood: video.musicMood && video.musicMood !== "auto" ? video.musicMood : null,
      });
      setMotionDraft({
        mode: video.motionMode ?? null,
        intensity: video.motionIntensity ?? null,
        curve: video.motionCurve ?? null,
        vary: video.motionVary ?? null,
      });
      setTransitionDraft({
        style: video.transitionStyle ?? null,
        durationSec: video.transitionDuration ?? null,
      });
      setCanvasScene(1);
      setRenderLabel(null);
      setVerifyReport(null);
      setVerifyRunning(false);
      setCommentsKit(null);
      setKitRunning(false);
      setPubOpen(false); // fresh ship surface per video (S17 — replaces the dead setUploading)
      setPubBusy(false);
      setPubProgress(null);
      setPubDefaults(null);
      setQcRerunning(false);
      setCopiedKey(null);
      setShortScenePick("auto");
      setShortRunning(false);
      setExportQuality(video.timeline?.renderPrefs?.quality ?? "standard");
    }
  }

  // Load A/B variants + storyboard whenever the open video changes
  useEffect(() => {
    if (!video?.id) return;
    let cancelled = false;
    fetch(`/api/videos/${video.id}/verify`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.report) setVerifyReport(d.report);
      })
      .catch(() => {});
    fetch(`/api/videos/${video.id}/comments`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.kit) setCommentsKit(d.kit);
      })
      .catch(() => {});
    fetch(`/api/youtube/status`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.status) setYtStatus(d.status);
      })
      .catch(() => {});
    fetch(`/api/videos/${video.id}/variants`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.variants) setVariants(d.variants);
      })
      .catch(() => {});
    // Adopt a script (re)generation already in flight (survives dialog re-opens).
    fetch(`/api/videos/${video.id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (d) => {
        if (cancelled || !d?.generating?.script) return;
        setBusy("script");
        try {
          const done = await pollScript(video.id, { timeoutMs: 10 * 60 * 1000 });
          if (!cancelled) {
            onChanged(done);
            if (done.format === "story") reloadScenes(done.id);
          }
        } catch {
          if (!cancelled) await refreshVideo(video.id).catch(() => {});
        } finally {
          if (!cancelled) setBusy(null);
        }
      })
      .catch(() => {});
    if (video.format === "story") {
      // Await-first IIFE (see director-card): reloadScenes/reloadSlides are
      // setState-containing loaders; the async boundary makes that visible.
      void (async () => {
        await reloadScenes(video.id);
        if (video.renderMode === "slides") await reloadSlides(video.id);
      })();
      // Adopt any render already in flight (survives dialog re-opens).
      fetch(`/api/videos/${video.id}/render`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && d?.rendering) setRenderLabel("Rendering in progress…");
        })
        .catch(() => {});
      // Adopt any Short cut already in flight (Phase 5).
      fetch(`/api/videos/${video.id}/short`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && d?.generating) setShortRunning(true);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
    // Deps deliberately only [video?.id]: completing them with onChanged
    // (an unstable inline prop from library-view) would re-run this whole
    // fetch battery on every parent render; the id key already reloads
    // everything the dialog shows, and the seed adjust above carries the
    // fresh field values on the same trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id]);

  // ---------- Voice cloning: upload a sample → narrate in that voice ----------
  // Cloning happens synchronously on the server (sample → Zhipu → voice id,
  // typically 10-30s); the button shows progress the whole time.
  // Hooks must live BEFORE the `if (!video) return null;` early return.

  const loadCloneProfiles = useCallback(async () => {
    try {
      const res = await fetch("/api/voices", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setCloneProfiles(data.profiles ?? []);
    } catch {
      /* the panel shows a retry on next open */
    }
  }, []);

  // (Re)load the cloned-voice list whenever the clone tab is opened.
  useEffect(() => {
    // Await-first IIFE (see director-card): the rule verifies async
    // boundaries only in effect-local code.
    if (voiceMode === "clone" && voicePanelOpen)
      void (async () => {
        await loadCloneProfiles();
      })();
  }, [voiceMode, voicePanelOpen, loadCloneProfiles]);

  /** Poll a fresh clone's background audition until it lands (or ~10 min pass). */
  function pollCloneAudition(profileId: string, attempt = 0) {
    if (attempt > 150) {
      setPendingAuditions((a) => a.filter((x) => x !== profileId));
      return;
    }
    setTimeout(async () => {
      try {
        const res = await fetch(`/api/voices/${profileId}/audition`, { cache: "no-store" });
        if (res.ok) {
          setPendingAuditions((a) => a.filter((x) => x !== profileId));
          await loadCloneProfiles();
          return;
        }
      } catch {
        /* transient — keep polling */
      }
      pollCloneAudition(profileId, attempt + 1);
    }, 4000);
  }

  const stopAudition = useCallback(() => {
    auditionRef.current?.pause();
    auditionRef.current = null;
    setAuditionPlaying(null);
  }, []);

  const playAudition = useCallback(
    async (profileId: string) => {
      if (auditionPlaying === profileId) {
        stopAudition();
        return;
      }
      stopAudition();
      try {
        const res = await fetch(`/api/voices/${profileId}/audition`, { cache: "no-store" });
        if (!res.ok) throw new Error("No cached audition — use the ▶ next to the voice instead");
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setAuditionPlaying(null);
        };
        auditionRef.current = audio;
        setAuditionPlaying(profileId);
        await audio.play();
      } catch (e) {
        setAuditionPlaying(null);
        toast({
          title: "Could not play the audition",
          description: e instanceof Error ? e.message : "Unknown error",
          variant: "destructive",
        });
      }
    },
    [auditionPlaying, stopAudition, toast]
  );

  // ---------- Script editing (Stage 4a, T-4.4) — classic format ----------
  // Autosaved (debounced) PATCH with the same invalidation contract as the
  // Create-view editor: a meaningfully-changed script drops the stale
  // voiceover/renders unless "typo fix" is checked. ⌘Z undoes autosave chunks.
  // (Hooks — must stay above the `if (!video) return null;` early return.)
  const [scriptDraft, setScriptDraft] = useState("");
  const [scriptSaveState, setScriptSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [typoFixOnly, setTypoFixOnly] = useState(false);
  const scriptSyncedRef = useRef<string | null>(null);
  const scriptHistoryRef = useRef<string[]>([]);
  const [scriptHistoryLen, setScriptHistoryLen] = useState(0);

  // ---------- S70 Creator Intelligence CI-1 — the Hook lab (heuristic) ----------
  // Panel-scores N candidate openers (deterministic anchor + LLM judge);
  // proposes, never auto-edits — every score labeled a heuristic.
  const [hookPanel, setHookPanel] = useState<{
    candidates: { text: string; formula: string; panelScore: number; score: { total: number; notes: string[] }; judgeScore?: number; judgeVerdict?: string }[];
    judged: boolean;
    titlePromise: { delivers: boolean; missing: string[] };
    beats: { at: number; kind: string; label: string }[];
  } | null>(null);
  const [hookBusy, setHookBusy] = useState(false);
  const runHookPanel = useCallback(async () => {
    const v = video;
    if (!v) return;
    setHookBusy(true);
    try {
      const res = await fetch(`/api/videos/${v.id}/script/hook-panel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "panel", candidates: 5 }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "The hook panel failed");
      setHookPanel(body);
    } catch (e) {
      toast({
        title: "Hook panel failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setHookBusy(false);
    }
  }, [video, toast]);

  // ---------- WB-P5 Phase 2 — the Opening studio (the deliberate opening) ----------
  // GET = the standing opening + the deterministic plan + the structured
  // review. POST "candidates" = strategy-distinct alternatives through the
  // tier-gated panel (proposals, never auto-edits). Applying rides the
  // EXISTING save paths — the classic draft's autosave or saveSceneText's
  // PATCH (scene 1) — one writer per field, never a second commit route.
  const [openingData, setOpeningData] = useState<{
    opening: string;
    mode: "story" | "classic";
    plan: { strategy: string; label: string; why: string; blocks: string[]; pickedBy: string };
    review: {
      verdict: "strong" | "needs-work" | "weak";
      reasons: string[];
      cliches: { label: string; match: string }[];
      durationFit: { fit: boolean; note: string } | null;
      hookScore: { total: number };
      titlePromise: { delivers: boolean; missing: string[] } | null;
    } | null;
  } | null>(null);
  const [openingBusy, setOpeningBusy] = useState(false);
  const [openingCandidates, setOpeningCandidates] = useState<{
    text: string;
    strategy: string;
    whyDistinct: string;
    panelScore: number;
    review: { verdict: string; reasons: string[]; hookScore?: { total: number } };
  }[] | null>(null);
  const [openingEdits, setOpeningEdits] = useState<Record<number, string>>({});
  const openingLoadedRef = useRef<string | null>(null);
  const loadOpeningReview = useCallback(async () => {
    const v = video;
    if (!v) return;
    setOpeningBusy(true);
    try {
      const res = await fetch(`/api/videos/${v.id}/script/opening`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "The opening review failed");
      setOpeningData(body);
    } catch (e) {
      toast({
        title: "Opening review failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setOpeningBusy(false);
    }
  }, [video, toast]);
  const runOpeningCandidates = useCallback(async () => {
    const v = video;
    if (!v) return;
    setOpeningBusy(true);
    try {
      const res = await fetch(`/api/videos/${v.id}/script/opening`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "candidates", candidates: 5 }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "The opening candidates failed");
      setOpeningCandidates(body.candidates);
      setOpeningEdits({});
      if (body.droppedCliches > 0)
        toast({
          title: `${body.droppedCliches} candidate${body.droppedCliches === 1 ? "" : "s"} dropped`,
          description: "They opened with banned default phrases — the panel never shows them.",
        });
      void loadOpeningReview();
    } catch (e) {
      toast({
        title: "Opening candidates failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setOpeningBusy(false);
    }
  }, [video, loadOpeningReview, toast]);
  useEffect(() => {
    const v = video;
    if (!v || openingLoadedRef.current === v.id) return;
    openingLoadedRef.current = v.id;
    void loadOpeningReview();
  }, [video, loadOpeningReview]);

  // ---------- S70 CI-2 — the packaging lint (title + thumbnail as ONE pairing) ----------
  const [packLint, setPackLint] = useState<{
    score: number;
    vlmJudged: boolean;
    checks: { id: string; severity: "ok" | "warn" | "error"; message: string }[];
  } | null>(null);
  const [lintBusy, setLintBusy] = useState(false);
  const runPackagingLint = useCallback(async () => {
    const v = video;
    if (!v || !pubTitle.trim()) return;
    setLintBusy(true);
    try {
      const res = await fetch(`/api/videos/${v.id}/publish/packaging-lint`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: pubTitle }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Packaging lint failed");
      setPackLint(body.report);
    } catch (e) {
      toast({
        title: "Packaging lint failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setLintBusy(false);
    }
  }, [video, pubTitle, toast]);

  // ---------- S72 CI-4 — Retention Intelligence (attached to the row) ----------
  const [retention, setRetention] = useState<{
    averageWatchRatio: number;
    fetchedAt: string;
    drops: { atSec: number; sceneIndex: number | null; atSceneBoundary: boolean; magnitude: number; narrationExcerpt: string; suggestion: string }[];
  } | null>(null);
  const [retBusy, setRetBusy] = useState(false);
  const syncRetention = useCallback(async () => {
    const v = video;
    if (!v) return;
    setRetBusy(true);
    try {
      const res = await fetch(`/api/videos/${v.id}/retention`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Retention sync failed");
      setRetention(body.report);
    } catch (e) {
      toast({
        title: "Retention sync failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setRetBusy(false);
    }
  }, [video, toast]);

  // Re-sync the draft when the SERVER's script changes (first load,
  // regeneration) — never while the user is mid-edit.
  useEffect(() => {
    const server = video?.script ?? null;
    if (server !== scriptSyncedRef.current) {
      scriptSyncedRef.current = server;
      setScriptDraft(server ?? "");
      scriptHistoryRef.current = [];
      setScriptHistoryLen(0);
      setScriptSaveState("idle");
    }
  }, [video?.script]);

  const saveScript = useCallback(
    async (text: string) => {
      const v = video;
      if (!v) return;
      setScriptSaveState("saving");
      try {
        const res = await fetch(`/api/videos/${v.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ script: text, preserveArtifacts: typoFixOnly }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? "Could not save the script");
        const hadVoiceover = v.hasVoiceover;
        onChanged(body.video);
        scriptSyncedRef.current = text;
        setScriptSaveState("saved");
        if (hadVoiceover && body.video?.hasVoiceover === false) {
          toast({
            title: "Voiceover cleared",
            description:
              "The script changed enough that the old narration no longer matches — re-render the voiceover when you're happy with the text.",
          });
        }
      } catch (e) {
        setScriptSaveState("error");
        toast({
          title: "Could not save the script",
          description: e instanceof Error ? e.message : "Unknown error",
          variant: "destructive",
        });
      }
    },
    [video, typoFixOnly, onChanged, toast],
  );

  // Debounced autosave — fires 1s after typing stops.
  useEffect(() => {
    const serverScript = video?.script ?? "";
    if (isStory || !video?.id) return;
    if (scriptDraft === serverScript) return;
    const t = setTimeout(() => {
      // Snapshot the last-saved text so ⌘Z can step back through chunks.
      scriptHistoryRef.current.push(serverScript);
      if (scriptHistoryRef.current.length > 25)
        scriptHistoryRef.current.shift();
      setScriptHistoryLen(scriptHistoryRef.current.length);
      void saveScript(scriptDraft);
    }, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptDraft, isStory, video?.id]);

  const undoScript = useCallback(
    (redo = false) => {
      const hist = scriptHistoryRef.current;
      if (redo || hist.length === 0) return;
      const prev = hist.pop();
      if (prev === undefined) return; // unreachable: length-checked above
      setScriptHistoryLen(hist.length);
      setScriptDraft(prev);
      void saveScript(prev);
    },
    [saveScript],
  );

  // ---------- Scene text saves (Stage 4a, T-4.4) — per-scene narration +
  // caption edits from the Script tab's scene cards. (Hook — above the early
  // return.) ----------
  const saveSceneText = useCallback(
    async (index: number, patch: { narration?: string; caption?: string }) => {
      const v = video;
      if (!v) return false;
      try {
        const res = await fetch(`/api/videos/${v.id}/scenes`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ index, ...patch }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? "Could not save the scene");
        if (body.scene) {
          const updated = body.scene as SceneDTO;
          setScenes((prev) => prev.map((s) => (s.index === index ? updated : s)));
        }
        if (body.invalidated) {
          toast({
            title: "Voiceover cleared",
            description:
              "Scene narration changed — the spoken audio no longer matches. Re-render the voiceover from the Inspector area when the script reads right.",
          });
          await refreshVideo(v.id);
          bumpRefresh();
        }
        return true;
      } catch (e) {
        toast({
          title: `Could not save scene ${index}`,
          description: e instanceof Error ? e.message : "Unknown error",
          variant: "destructive",
        });
        return false;
      }
    },
    [video, refreshVideo, toast, bumpRefresh],
  );

  // WB-P5 Phase 2 — apply an edited opening candidate. Story mode: scene 1's
  // narration through saveSceneText (the scene editor's own PATCH — revision,
  // invalidation and concurrency laws ride along). Classic mode: replace the
  // FIRST PARAGRAPH of the draft; the debounced autosave's own diff gate and
  // invalidation laws take it from there (⌘Z undoes the splice). Declared
  // AFTER saveSceneText (hook order — no TDZ).
  const applyOpening = useCallback(
    async (text: string) => {
      const v = video;
      const d = openingData;
      const t = text.trim();
      if (!v || !d || !t) return;
      if (d.mode === "story") {
        await saveSceneText(1, { narration: t });
        void loadOpeningReview();
        return;
      }
      const parts = (scriptDraft || "").split(/\n\s*\n/);
      if (parts.length === 0) return;
      parts[0] = t;
      setScriptDraft(parts.join("\n\n"));
      toast({
        title: "Opening applied to the draft",
        description: "The autosave persists it with the usual invalidation laws — ⌘Z undoes the splice.",
      });
      void loadOpeningReview();
    },
    [video, openingData, saveSceneText, scriptDraft, toast, loadOpeningReview],
  );

  // The production board — ONE poll owned here (useProductionBoard). Its data
  // feeds both the area tabs' stage-state dots (the single compact progress
  // strip, UI/UX plan §5) and the board detail card, which stops fetching and
  // stops repeating the stage chips.
  const board = useProductionBoard(video?.id);

  if (!video) return null;
  // The guard above narrows the prop for everything below; the const makes
  // the narrowing visible inside the closures too (S58/T-58.1).
  const currentVideo = video;

  const generateVariants = async () => {
    if (busy) return;
    setBusy("variants");
    try {
      await fetch(`/api/videos/${currentVideo.id}/variants`, { method: "POST" });
      const data = await pollVariants(currentVideo.id);
      setVariants(data.variants);
      toast({
        title: "A/B thumbnail set ready",
        description: `${data.variants.length} art directions to test — pick the one with the best CTR vibe.`,
      });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "A/B generation failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  };

  const promoteVariant = async (style: string) => {
    if (busy) return;
    setBusy(`variant-${style}`);
    try {
      const res = await fetch(`/api/videos/${currentVideo.id}/variants`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ style }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not switch thumbnail");
      setVariants(data.variants);
      toast({ title: "Thumbnail switched", description: `“${style}” is now the primary artwork.` });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Switch failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  };

  const sendToCalendar = () => {
    setScheduleVideoId(currentVideo.id);
    setFocusVideoId(null);
    setView("calendar");
    onClose();
  };

  const runVerify = async () => {
    if (verifyRunning || !video?.hasVoiceover) return;
    setVerifyRunning(true);
    try {
      const res = await fetch(`/api/videos/${video.id}/verify`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not start the narration check");
      const report = await pollVerify(video.id, { timeoutMs: 10 * 60 * 1000 });
      setVerifyReport(report);
      const pct = Math.round((report?.similarity ?? 0) * 100);
      toast({
        title: report?.verdict === "needs-review" ? "Narration needs review" : "Narration verified",
        description: `${pct}% word match between the script and the spoken audio.`,
        variant: report?.verdict === "needs-review" ? "destructive" : undefined,
      });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Narration check failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await refreshVideo(video.id);
    } finally {
      setVerifyRunning(false);
    }
  };

  // ---------- Phase 4: engagement kit ----------
  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1600);
    } catch {
      toast({
        title: "Copy failed",
        description: "Select the text and copy manually — the browser blocked clipboard access.",
        variant: "destructive",
      });
    }
  };

  const runComments = async () => {
    if (kitRunning || !video?.script) return;
    setKitRunning(true);
    try {
      const res = await fetch(`/api/videos/${video.id}/comments`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not start the engagement kit");
      const kit = await pollComments(video.id);
      setCommentsKit(kit);
      toast({
        title: "Engagement kit ready",
        description: "Pinned comment + reply templates — paste them in the first golden hour.",
      });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Engagement kit failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await refreshVideo(video.id);
    } finally {
      setKitRunning(false);
    }
  };

  // ---------- S17: the ship — the REAL publish flow ----------
  // The review panel opens pre-filled from the video row (the same defaults
  // the route re-resolves server-side); the GET /publish surface supplies
  // the account's privacy default. One click = ONE authorized POST; the
  // job's progress (GET /publish) drives the wait, the row's youtubeUrl
  // marks the landing.
  const openPublishPanel = async () => {
    setPubTitle(video.title ?? "");
    setPubDesc(video.description ?? "");
    setPubTags(video.tags ?? "");
    setPubAt("");
    setPubProgress(null);
    setPubOpen(true);
    if (!pubDefaults) {
      const res = await fetch(`/api/videos/${video.id}/publish`, { cache: "no-store" }).catch(() => null);
      if (res?.ok) {
        const d = (await res.json()) as { defaults?: { privacyStatus?: string } };
        setPubDefaults({ privacyStatus: d.defaults?.privacyStatus ?? "unlisted" });
        setPubPrivacy(d.defaults?.privacyStatus ?? "unlisted");
      }
    }
  };

  const publishVideo = async () => {
    if (pubBusy || !video?.hasVideo) return;
    const title = pubTitle.trim();
    if (!title) {
      toast({ title: "Publish", description: "A title is required — YouTube caps it at 100 characters", variant: "destructive" });
      return;
    }
    setPubBusy(true);
    setPubProgress("Handing to the upload job…");
    try {
      const tags = pubTags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 30);
      const res = await fetch(`/api/videos/${video.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description: pubDesc.trim(),
          tags,
          privacyStatus: pubPrivacy,
          publishAt: pubAt ? new Date(pubAt).toISOString() : null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not start the upload");

      // Poll the purpose-built surface: publishing + progress until the job
      // lands (youtubeUrl set / status flips / error recorded).
      const deadline = Date.now() + 20 * 60 * 1000;
      for (;;) {
        await new Promise((r) => setTimeout(r, 2000));
        const st = await fetch(`/api/videos/${video.id}/publish`, { cache: "no-store" });
        const s = (await st.json().catch(() => ({}))) as {
          publishing?: boolean; progress?: { percent?: number; label?: string } | null;
          youtubeUrl?: string | null; error?: string | null;
        };
        if (!st.ok) throw new Error(`Lost the upload status — HTTP ${st.status}`);
        if (s.publishing) {
          setPubProgress(
            s.progress?.percent != null
              ? `Uploading… ${Math.round(s.progress.percent)}%${s.progress.label ? ` — ${s.progress.label}` : ""}`
              : "Uploading…"
          );
        } else if (s.youtubeUrl) {
          await refreshVideo(video.id); // onChanged fires inside — the row now carries youtubeUrl
          toast({ title: "Live on YouTube", description: s.youtubeUrl });
          setPubOpen(false);
          bumpRefresh();
          return;
        } else {
          throw new Error(s.error ?? "The upload ended without a YouTube URL");
        }
        if (Date.now() > deadline)
          throw new Error("The upload is taking unusually long — it may still be running; check the video row in a few minutes.");
      }
    } catch (e) {
      toast({
        title: "Publish failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await refreshVideo(video.id);
    } finally {
      setPubBusy(false);
      setPubProgress(null);
    }
  };

  const runStage = async (stage: "voiceover" | "thumbnail") => {
    if (busy) return;
    setBusy(stage);
    try {
      await fetch(`/api/videos/${video.id}/${stage}`, { method: "POST" });
      const done =
        stage === "voiceover"
          ? await pollVoiceover(video.id, {
              timeoutMs: isStory ? 15 * 60 * 1000 : 6 * 60 * 1000,
            })
          : await pollThumbnail(video.id);
      onChanged(done);
      toast({
        title: stage === "voiceover" ? "Voiceover regenerated" : "Thumbnail regenerated",
        description:
          stage === "voiceover"
            ? `${formatDuration(done.audioDuration)} of audio${isStory ? " — re-render the video to match the new timing." : "."}`
            : "New artwork is ready.",
      });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Stage failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await refreshVideo(video.id);
    } finally {
      setBusy(null);
    }
  };

  // ---------- S17: the pre-flight gate — re-run the QC battery against the
  // STANDING render (the after-edit case: trimmed narration, edited caption,
  // replaced stock clip). The full render still QC's on completion; this is
  // the cheap re-measure for "I changed something, check it again".
  const rerunQc = async () => {
    if (qcRerunning || !video?.hasVideo) return;
    setQcRerunning(true);
    try {
      const res = await fetch(`/api/videos/${video.id}/qc`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { accepted?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not start the QC re-run");
      // Poll the route's own surface until the job stops running, then the
      // refreshed row carries the fresh qcReport for the scorecard.
      const deadline = Date.now() + 10 * 60 * 1000;
      for (;;) {
        await new Promise((r) => setTimeout(r, 2500));
        const st = await fetch(`/api/videos/${video.id}/qc`, { cache: "no-store" });
        if (!st.ok) throw new Error(`HTTP ${st.status}`);
        const s = (await st.json()) as { running?: boolean; error?: string | null };
        if (!s.running) {
          if (s.error) throw new Error(s.error);
          break;
        }
        if (Date.now() > deadline) throw new Error("The QC re-run is taking unusually long — check back shortly.");
      }
      await refreshVideo(video.id); // the refreshed row carries the fresh qcReport
      toast({ title: "QC re-run complete", description: "The scorecard reflects the standing render." });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "QC re-run failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setQcRerunning(false);
    }
  };

  // ---------- S40: Ship anyway — accept the standing report's blocking
  // findings and unlock export/publish. The note is the audit trail; the
  // acceptance is anchored to THIS report (a re-run or re-render re-arms
  // the gate automatically). On success, hand the user the download they
  // were reaching for.
  const shipAnyway = async () => {
    if (overriding || !video?.hasVideo) return;
    setOverriding(true);
    try {
      const res = await fetch(`/api/videos/${video.id}/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: overrideNote }),
      });
      const data = (await res.json().catch(() => ({}))) as { accepted?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not accept the findings");
      await refreshVideo(video.id); // the refreshed row carries qcGate.overridden
      setOverrideOpen(false);
      setOverrideNote("");
      toast({
        title: "Findings accepted — export unlocked",
        description: "Recorded in the activity log; the acceptance travels with the exported bundle.",
      });
      // The export endpoint streams a file bundle (Content-Disposition), not a
      // page — a programmatic anchor click downloads it while the dialog stays
      // mounted (window.location.href would navigate the SPA away; the
      // next/no-location-assign rule rightly flags that).
      const a = document.createElement("a");
      a.href = `/api/videos/${video.id}/export`;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      toast({
        title: "Could not accept findings",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setOverriding(false);
    }
  };

  // ---------- Script (re)generation — retry after a failed first attempt,
  // or re-roll an existing script with a fresh AI take ----------
  const regenScript = async () => {
    if (busy || !video) return;
    setBusy("script");
    try {
      const res = await fetch(`/api/videos/${video.id}/script`, {
        method: "POST",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok)
        throw new Error(body.error ?? "Could not start the script generation");
      const done = await pollScript(video.id, { timeoutMs: 10 * 60 * 1000 });
      onChanged(done);
      toast({
        title: done.format === "story" ? "Scene script ready" : "Script ready",
        description: `“${done.title}” — ${done.wordCount ?? 0} words${
          done.format === "story" ? ` across ${done.sceneCount ?? 0} scenes` : ""
        }. Next: generate the voiceover.`,
      });
      if (done.format === "story") reloadScenes(done.id);
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Script generation failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await refreshVideo(video.id);
    } finally {
      setBusy(null);
    }
  };

  // ---------- Bring-your-own-voice: apply AI voice / upload / internet URL ----------
  const applyVoice = async () => {
    if (busy || !video) return;
    setBusy("voice");
    try {
      if (voiceMode === "tts") {
        if(invalidLocal)throw Error("Installed local voice is unavailable for this lane or pace");
        if(isLegacyDirectSelection(pickedVoice)&&video.format==="story"&&video.hasVoiceover&&video.timeline&&video.voiceSource==="tts"){
          const response=await fetch(`/api/videos/${video.id}/studio/voice`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({voice:pickedVoice,regenerateLocal:true})});
          const result=await response.json();
          if(!response.ok)throw Error(result.error??"Local voice change failed");
          const fresh=await fetch(`/api/videos/${video.id}`,{cache:"no-store"});
          if(!fresh.ok)throw Error("Voice changed; refresh the project to see the updated timeline");
          const row=await fresh.json();
          onChanged(row.video??row);
          setVoicePanelOpen(false);bumpRefresh();
          return;
        }
        // Persist the voice choice first, then re-run the TTS stage.
        if (pickedVoice !== video.voice) {
          const patch = await fetch(`/api/videos/${video.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ voice: pickedVoice }),
          });
          if (!patch.ok) throw new Error((await patch.json().catch(()=>({}))).error??"Could not save the voice choice");
        }
        const res = await fetch(`/api/videos/${video.id}/voiceover`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "tts" }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error ?? "Could not start the voiceover");
        }
        const done = await pollVoiceover(video.id, {
          timeoutMs: video.format === "story" ? 15 * 60 * 1000 : 6 * 60 * 1000,
        });
        onChanged(done);
        toast({
          title: "AI voice applied",
          description: `${voices.find((v) => v.id === pickedVoice)?.label ?? VOICES.find((v) => v.id === pickedVoice)?.label ?? pickedVoice} — ${formatDuration(done.audioDuration)} of audio.`,
        });
      } else {
        let res: Response;
        if (voiceMode === "upload") {
          if (!voiceFile) throw new Error("Choose an audio file first");
          const fd = new FormData();
          fd.append("file", voiceFile);
          res = await fetch(`/api/videos/${video.id}/voiceover`, {
            method: "POST",
            body: fd,
          });
        } else {
          if (!voiceUrl.trim()) throw new Error("Paste an audio link first");
          res = await fetch(`/api/videos/${video.id}/voiceover`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "url", url: voiceUrl.trim() }),
          });
        }
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error ?? "Could not attach the custom voice");
        }
        const done = await pollVoiceover(video.id, { timeoutMs: 10 * 60 * 1000 });
        onChanged(done);
        toast({
          title: "Your voice is in",
          description: `${done.voiceLabel ?? "Custom audio"} — ${formatDuration(done.audioDuration)}${
            done.format === "story" ? ", auto-cut across scenes" : ""
          }. Re-render the video to hear it in the MP4.`,
        });
      }
      setVoicePanelOpen(false);
      setVoiceFile(null);
      setVoiceUrl("");
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Voice change failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await refreshVideo(video.id);
    } finally {
      setBusy(null);
    }
  };

  // ---------- Voice cloning actions (hooks live above the early return) ----------

  const doClone = async () => {
    if (cloning || !cloneFile) return;
    setCloning(true);
    try {
      const fd = new FormData();
      fd.append("file", cloneFile);
      if (cloneName.trim()) fd.append("name", cloneName.trim());
      if (cloneSampleText.trim()) fd.append("sampleText", cloneSampleText.trim());
      const res = await fetch("/api/voices/clone", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Voice cloning failed");

      // Every open voice picker re-fetches and shows the new voice.
      window.dispatchEvent(new Event(VOICES_CHANGED_EVENT));
      setPickedVoice(data.profile.providerVoiceId);
      setCloneFile(null);
      setCloneName("");
      setCloneSampleText("");
      setVoiceMode("tts"); // jump straight to picking it for this video
      await loadCloneProfiles();
      if (data.audition?.pending && data.profile?.id) {
        setPendingAuditions((a) => [...a, data.profile.id]);
        pollCloneAudition(data.profile.id);
      }
      toast({
        title: `Voice "${data.profile.name}" cloned`,
        description: data.audition?.available
          ? "Pick it under AI voices and hit Generate voice — it narrates in the cloned timbre."
          : data.audition?.pending
            ? "Preview is generating in the background. Pick it under AI voices and hit Generate voice."
            : "Clone ready — pick it under AI voices and hit Generate voice.",
      });
    } catch (e) {
      toast({
        title: "Cloning failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setCloning(false);
    }
  };

  const deleteClone = async (profileId: string, name: string) => {
    if (cloning) return;
    try {
      const res = await fetch(`/api/voices/${profileId}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "Could not delete the voice");
      }
      window.dispatchEvent(new Event(VOICES_CHANGED_EVENT));
      await loadCloneProfiles();
      if (auditionPlaying === profileId) stopAudition();
      toast({ title: `Voice "${name}" deleted`, description: "Videos already rendered keep their audio." });
    } catch (e) {
      toast({
        title: "Delete failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    }
  };

  const generateStoryboard = async () => {
    if (busy) return;
    setBusy("storyboard");
    setBoardGenerating(true);
    try {
      const res = await fetch(`/api/videos/${video.id}/storyboard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      // S151 — the start must be checked: an unchecked 400/409 left the poll
      // resolving on tick 0 (nothing running) and the success toast firing
      // over a board that never painted.
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "Could not start the storyboard");
      }
      const board = await pollStoryboard(video.id, { timeoutMs: 20 * 60 * 1000 });
      await reloadScenes(video.id);
      await refreshVideo(video.id);
      // S151 — honesty law: the toast counts what actually landed. "complete"
      // false (or art missing) is a partial paint — the resume semantics make
      // the next Generate cheap (finished scenes are kept).
      const painted = board.scenes.filter((s) => s.hasImage).length;
      const total = board.scenes.length || scenes.length;
      if (board.complete && painted >= total) {
        toast({
          title: "Storyboard painted",
          description: `${total} scenes rendered — review the art and roll the video.`,
        });
      } else {
        toast({
          title: "Storyboard partially painted",
          description: `${painted} of ${total} scenes have art — tap Generate storyboard again to paint the rest.`,
          variant: "destructive",
        });
      }
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Storyboard failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await refreshVideo(video.id);
    } finally {
      setBoardGenerating(false);
      setBusy(null);
    }
  };

  const regenScene = async (index: number, title: string) => {
    if (busy) return;
    setBusy(`scene-${index}`);
    setScenes((prev) =>
      prev.map((s) => (s.index === index ? { ...s, generating: true } : s))
    );
    try {
      const res = await fetch(`/api/videos/${video.id}/storyboard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene: index }),
      });
      // S151 — the start must be checked (same law as the full storyboard).
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "Could not start the scene re-roll");
      }
      await pollScene(video.id, index);
      await reloadScenes(video.id);
      if (renderMode === "slides") await reloadSlides(video.id);
      await refreshVideo(video.id);
      toast({ title: `Scene ${index} re-rolled`, description: `“${title}” has new art.` });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Scene re-roll failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await reloadScenes(video.id);
    } finally {
      setBusy(null);
    }
  };

  // Stage 5 — one-click repaint of a continuity-flagged scene (AI Director
  // card): same endpoint the Scene Studio re-roll uses, fire-and-forget poll.
  // An optional `instruction` turns it into the module-D constraint loop
  // ("regenerate this scene with the character wearing a red jacket") — the
  // storyboard route's AI-edit mode in place.
  const rerollScene = async (index: number, instruction?: string) => {
    if (busy) return;
    setBusy(`scene-${index}`);
    try {
      const res = await fetch(`/api/videos/${video.id}/storyboard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          instruction ? { scene: index, instruction } : { scene: index }
        ),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(d.error ?? "Scene re-roll failed");
      toast({
        title: `Repainting scene ${index}…`,
        description: instruction ? `Constraint: ${instruction.slice(0, 90)}` : undefined,
      });
      void pollScene(video.id, index)
        .then(async () => {
          await reloadScenes(video.id);
          await refreshVideo(video.id);
          bumpRefresh();
          toast({ title: `Scene ${index} repainted`, description: "Run Check continuity to re-score it." });
        })
        .catch(() => {
          void reloadScenes(video.id);
        });
    } catch (e) {
      toast({
        title: "Scene re-roll failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  };

  // Per-slide design re-roll (keynote slides) — one fresh AI take on ONE
  // slide; the rest of the deck, the narration and the scene art stay put.
  const rerollSlide = async (index: number, title: string) => {
    if (busy) return;
    setBusy(`slide-${index}`);
    try {
      const res = await fetch(`/api/videos/${video.id}/slides`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene: index }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Slide redesign failed");
      await pollSlide(video.id, index);
      await reloadSlides(video.id);
      await refreshVideo(video.id);
      toast({
        title: `Slide ${index} re-designed`,
        description: `“${title}” has a fresh layout — render to bake it into the video.`,
      });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Slide redesign failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await reloadSlides(video.id);
    } finally {
      setBusy(null);
    }
  };

  const onMusicChange = (v: MusicPickerValue) => {
    setMusicDraft(v);
    if (musicPatchTimer.current) clearTimeout(musicPatchTimer.current);
    musicPatchTimer.current = setTimeout(() => {
      void fetch(`/api/videos/${video.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          musicEnabled: v.enabled,
          musicTrackId: v.trackId,
          musicVolume: v.volume,
          musicFadeIn: v.fadeIn,
          musicFadeOut: v.fadeOut,
          musicDucking: v.ducking,
          musicDuckingIntensity: v.duckingIntensity,
          musicMood: v.mood,
        }),
      });
    }, 600);
  };

  const onMotionChange = (v: MotionPickerValue) => {
    setMotionDraft(v);
    if (motionPatchTimer.current) clearTimeout(motionPatchTimer.current);
    motionPatchTimer.current = setTimeout(() => {
      void fetch(`/api/videos/${video.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          motionMode: v.mode,
          motionIntensity: v.intensity,
          motionCurve: v.curve,
          motionVary: v.vary,
        }),
      });
    }, 600);
  };

  const onTransitionChange = (v: TransitionPickerValue) => {
    setTransitionDraft(v);
    if (transitionPatchTimer.current) clearTimeout(transitionPatchTimer.current);
    transitionPatchTimer.current = setTimeout(() => {
      void fetch(`/api/videos/${video.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transitionStyle: v.style,
          transitionDuration: v.durationSec,
        }),
      });
    }, 600);
  };

  const cancelRunningJobs = async () => {
    try {
      const res = await fetch(`/api/videos/${video.id}/cancel`, { method: "POST" });
      if (res.ok) {
        const d = (await res.json()) as { cancelled: string[] };
        toast({
          title: "Cancel requested",
          description: `Stopping: ${d.cancelled.join(", ")} — it stops after the current step.`,
        });
      } else {
        toast({ title: "Nothing to cancel", variant: "destructive" });
      }
    } catch {
      toast({ title: "Cancel failed", variant: "destructive" });
    }
  };

  // S3 — one chip, one delivery target: the preset sets the row's geometry
  // (aspect/fps/burnCaptions — the render's own fallbacks), the local caption
  // switches, and persists the quality tier on the timeline doc's root so it
  // survives dialog closes and crash resumes.
  const applyExportPreset = async (p: ExportPreset) => {
    if (busy) return;
    setSubtitles(p.burnSubtitles);
    setExportQuality(p.quality);
    try {
      await fetch(`/api/videos/${video.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aspectRatio: p.aspect,
          frameRate: p.fps,
          burnCaptions: p.burnSubtitles,
        }),
      });
      // Persist the quality tier with the saved doc (GET → PUT; the studio's
      // own working copy is untouched — it only re-syncs on its next load).
      const res = await fetch(`/api/videos/${video.id}/assemble`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { timeline?: AssembledTimelineDTO | null };
        if (data.timeline && data.timeline.scenes?.length) {
          await fetch(`/api/videos/${video.id}/assemble`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              scenes: data.timeline.scenes,
              totalDurationSec: data.timeline.totalDurationSec,
              generatedAt: data.timeline.generatedAt,
              renderPrefs: { quality: p.quality },
            }),
          });
        }
      }
      await refreshVideo(video.id);
      toast({
        title: `Export preset: ${p.label}`,
        description: `${p.aspect} · ${p.fps} fps · ${p.quality} quality${p.burnSubtitles ? " · captions burned" : ""}`,
      });
    } catch (e) {
      toast({
        title: "Preset failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    }
  };

  const startRender = async (mode: string, sceneLimit?: number) => {
    if (busy) return;
    setBusy(sceneLimit ? "preview" : "render");
    setRenderLabel(sceneLimit ? "Rendering preview…" : "Composing the video…");
    setRenderProgress(null);
    // G6 — the elapsed clock starts when the request is ACCEPTED (the poll
    // ticks feed it; a refused request starts nothing).
    const startedAt = Date.now();
    try {
      const res = await fetch(`/api/videos/${video.id}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          subtitles,
          smartCaptions: smartCaps,
          music: musicDraft.enabled !== false, // null = follow defaults → music on
          sceneLimit,
          // S3 — the delivery encode tier (segments + blend masters + burn pass).
          quality: exportQuality,
        }),
      });
      // S119 — admission rejections (400/402/409) must NOT read as success:
      // pollRender resolves immediately when no job is running, which used
      // to toast "Video rendered" over a refused request (the silent-lie
      // path behind "claimed generated but nothing to show").
      if (!res.ok) {
        const rej = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(rej?.error ?? `Render request failed (HTTP ${res.status})`);
      }
      await pollRender(
        video.id,
        (s) => {
          if (!s.progress) return;
          setRenderLabel(
            `${s.progress.label} (${s.progress.current}/${s.progress.total})`
          );
          setRenderProgress({
            current: s.progress.current,
            total: s.progress.total,
            elapsedSec: Math.round((Date.now() - startedAt) / 1000),
          });
        },
        { timeoutMs: mode === "animated" ? 60 * 60 * 1000 : 15 * 60 * 1000 }
      );
      await refreshVideo(video.id);
      toast({
        title: sceneLimit ? "Preview ready" : "Video rendered",
        description: sceneLimit
          ? "First scene rendered — check the vibe before committing the full render."
          : "Final MP4 is ready — preview it here and export for upload.",
      });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Render failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await refreshVideo(video.id);
    } finally {
      setRenderLabel(null);
      setRenderProgress(null);
      setBusy(null);
    }
  };

  const startShort = async () => {
    if (!video || busy || shortRunning) return;
    setShortRunning(true);
    try {
      const res = await fetch(`/api/videos/${video.id}/short`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          shortScenePick === "auto" ? {} : { sceneIndex: shortScenePick }
        ),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Short render failed");
      await pollShort(video.id);
      await refreshVideo(video.id);
      toast({
        title: "Vertical Short ready",
        description: "9:16 cut with punch-in zoom and big captions — preview and download below.",
      });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Short render failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await refreshVideo(video.id);
    } finally {
      setShortRunning(false);
    }
  };

  const startConvert = async () => {
    if (busy) return;
    setBusy("convert");
    setRenderLabel("Splitting the script into scenes…");
    try {
      const res = await fetch(`/api/videos/${video.id}/convert`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Conversion failed");
      await pollConvert(video.id);
      await reloadScenes(video.id);
      await refreshVideo(video.id);
      toast({
        title: "Scene video ready to paint",
        description:
          "The script is now split into scenes and your existing voiceover was preserved. Open the Storyboard area, paint the art, then render Ken Burns or full AI animation.",
      });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Scene conversion failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
      await refreshVideo(video.id);
    } finally {
      setRenderLabel(null);
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    if (busy) return;
    setBusy("delete");
    try {
      const res = await fetch(`/api/videos/${video.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      onDeleted(video.id);
      toast({ title: "Video deleted", description: "Removed from the library." });
      bumpRefresh();
    } catch (e) {
      toast({
        title: "Delete failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  };

  const tags = video.tags ? video.tags.split(",").map((t) => t.trim()).filter(Boolean) : [];

  // ---------- Storyboard tab (Stage 4a, T-4.5 — density toggle, explicit
  // per-scene status chips, timing bars; every existing action preserved) ----------
  const wordsPerSecond = 2.6 * (video.ttsSpeed ?? 1);
  const sceneEstimate = (narration: string) =>
    narration.split(/\s+/).filter(Boolean).length / wordsPerSecond;
  const totalEstimate = scenes.reduce((acc, s) => acc + sceneEstimate(s.narration), 0);

  const sceneStatus = (s: SceneDTO, slide: SlideDTO | null): { label: string; cls: string } => {
    if (s.generating || boardGenerating)
      return { label: "Painting…", cls: "border-primary/30 bg-primary/15 text-cyan-200" };
    if (renderMode === "slides" && slide?.hasPng)
      return { label: "Slide", cls: "border-violet-500/30 bg-violet-500/15 text-violet-200" };
    if (s.hasStock)
      return { label: `Stock · ${s.stockSource ?? "clip"}`, cls: "border-emerald-500/30 bg-emerald-500/15 text-emerald-200" };
    if (s.hasImage)
      return { label: "Art ready", cls: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" };
    return { label: "Awaiting art", cls: "border-white/12 bg-white/5 text-white/50" };
  };

  // The Storyboard page's render CTA (rendered under the scene grid when the
  // project has scenes — see the usage inside storyboardTab). The gate IS the
  // Render & Ship deck's law — renderGateReason (render-cta.ts), the ONE gate
  // law both CTAs share — read with boardCopy for this surface's longer
  // sentences. It passes the SAME `video` DTO the deck reads: the standing
  // video.renderMode, NOT the local renderMode selector draft (the 3-b fix —
  // the two CTAs always agree about when a render can start). Keynote slides
  // skip the art gate: the deck designs its own deck.
  const boardRenderCta = (() => {
    const reason = renderGateReason(video, { boardCopy: true });
    return (
      <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold tracking-tight">
            {video.hasVideo
              ? "The video is rendered — re-render or ship it"
              : "Board ready — generate the video"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {reason
              ? `${reason}. Full render setup lives in the Render & Ship deck on the Timeline page.`
              : "Render setup, tuning and delivery live in the Render & Ship deck on the Timeline page."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            className="border-white/15 bg-white/4"
            onClick={() => changeTab("timeline")}
          >
            <Film className="h-3.5 w-3.5" />
            Open Render &amp; Ship
          </Button>
          <Button
            size="sm"
            disabled={Boolean(busy) || Boolean(reason)}
            onClick={() => startRender(renderMode)}
            className="bg-brand-gradient hover:opacity-90 font-medium"
            title={reason ?? ""}
          >
            {busy === "render" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Clapperboard className="h-3.5 w-3.5" />
            )}
            {video.hasVideo ? "Re-render video" : "Generate video"}
          </Button>
        </div>
      </div>
    );
  })();

  const storyboardTab = (
    <div className="space-y-4">
      {/* Stage 5 — AI Director: proposes the shot plan, human approves; VLM
          consistency flags (S77: identity + style) + one-click repaint for
          drifted scenes. */}
      <DirectorCard
        videoId={video.id}
        storyGenerating={boardGenerating || busy === "storyboard"}
        onRepaintScene={(sceneIndex, instruction) => void rerollScene(sceneIndex, instruction)}
      />
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          <p className="text-sm text-muted-foreground">
            {scenes.length} scenes · {video.characterName ? `host: ${video.characterName}` : "no host"}
          </p>
          {scenes.length > 0 && (
            <Badge variant="outline" className="tf-num border-white/12 bg-white/4 text-muted-foreground text-xs font-normal">
              ≈ {formatDuration(totalEstimate)} spoken
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          {/* Density toggle (T-4.5) */}
          <div className="flex rounded-lg border border-white/10 bg-white/4 p-0.5" role="group" aria-label="Storyboard density">
            <button
              type="button"
              onClick={() => setBoardDensity("grid")}
              aria-pressed={boardDensity === "grid"}
              title="Comfortable grid"
              className={`tf-focusable h-7 w-8 rounded-md flex items-center justify-center transition-colors ${
                boardDensity === "grid" ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setBoardDensity("film")}
              aria-pressed={boardDensity === "film"}
              title="Filmstrip"
              className={`tf-focusable h-7 w-8 rounded-md flex items-center justify-center transition-colors ${
                boardDensity === "film" ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Clapperboard className="h-3.5 w-3.5" />
            </button>
          </div>
          <Button
            size="sm"
            disabled={Boolean(busy) || boardGenerating}
            onClick={generateStoryboard}
            className="bg-brand-gradient hover:opacity-90 font-medium"
          >
            {busy === "storyboard" || boardGenerating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LayoutGrid className="h-3.5 w-3.5" />
            )}
            {video.hasStoryboard ? "Re-roll storyboard" : "Generate storyboard"}
          </Button>
        </div>
      </div>

      {scenes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/12 bg-white/3 px-4 py-6 text-center space-y-3">
          <p className="text-sm text-muted-foreground">
            No scenes yet — write the scene script first, then paint the
            storyboard.
          </p>
          <Button
            size="sm"
            disabled={Boolean(busy)}
            onClick={regenScript}
            className="bg-brand-gradient hover:opacity-90 font-medium"
          >
            {busy === "script" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            {busy === "script" ? "Writing the scene script…" : "Generate scene script"}
          </Button>
        </div>
      ) : (
        <div
          className={
            boardDensity === "film"
              ? "tf-scroll tf-fade-x flex gap-3 overflow-x-auto pb-2 -mx-1 px-1"
              : "grid sm:grid-cols-2 gap-3"
          }
        >
          {scenes.map((s) => {
            const slide = slides?.find((sl) => sl.index === s.index) ?? null;
            // Keynote slides: the composed slide is what viewers see — show it
            // when it exists, fall back to the raw scene art otherwise.
            const showSlideTile = renderMode === "slides" && slide?.hasPng;
            const status = sceneStatus(s, slide);
            const est = sceneEstimate(s.narration);
            return (
            <div
              key={s.index}
              className={clsx(
                "rounded-xl border border-white/10 bg-white/3 overflow-hidden flex flex-col",
                boardDensity === "film" && "w-64 sm:w-72 shrink-0"
              )}
            >
              <div className="relative">
                {showSlideTile ? (
                  <img
                    src={slide.pngUrl ?? ""}
                    alt={`Slide ${s.index}: ${slide.headline}`}
                    className="w-full aspect-video object-cover object-top"
                  />
                ) : s.hasImage ? (
                  <img
                    src={s.imageUrl ?? ""}
                    alt={`Scene ${s.index}: ${s.title}`}
                    className="w-full aspect-video object-cover"
                  />
                ) : (
                  <div className="w-full aspect-video bg-white/4 flex flex-col items-center justify-center gap-2">
                    {s.generating || boardGenerating ? (
                      <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    ) : (
                      <LayoutGrid className="h-5 w-5 text-muted-foreground" />
                    )}
                    <span className="text-xs text-muted-foreground">no art yet</span>
                  </div>
                )}
                <Badge className="absolute top-2 left-2 bg-black/70 text-white border-none text-xs px-1.5 h-5">
                  SCENE {s.index}
                </Badge>
                {showSlideTile && (
                  <Badge className="absolute top-2 right-2 bg-violet-500/80 text-white border-none text-xs px-1.5 h-5 gap-0.5">
                    <Presentation className="h-2.5 w-2.5" /> SLIDE
                  </Badge>
                )}
                {s.hostInScene && !showSlideTile && (
                  <Badge className="absolute top-2 right-2 bg-primary/80 text-white border-none text-xs px-1.5 h-5 gap-0.5">
                    <UserRound className="h-2.5 w-2.5" /> HOST
                  </Badge>
                )}
                {s.rehook && (
                  <Badge className="absolute bottom-2 right-2 bg-amber-500/85 text-black border-none text-xs px-1.5 h-5 gap-0.5">
                    <Zap className="h-2.5 w-2.5" /> REHOOK
                  </Badge>
                )}
                {/* Timing bar (T-4.5) — this scene's share of the spoken track */}
                <div className="absolute inset-x-0 bottom-0 h-1 bg-black/45">
                  <div
                    className="h-full bg-primary/80"
                    style={{ width: `${totalEstimate > 0 ? Math.max(4, (est / totalEstimate) * 100) : 0}%` }}
                  />
                </div>
              </div>
              <div className="p-3 flex-1 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className={clsx("text-xs font-normal px-1.5 h-5", status.cls)}>
                    {status.label}
                  </Badge>
                  <span className="tf-num text-xs text-muted-foreground">≈ {Math.round(est)}s</span>
                </div>
                <div>
                  <p className="text-sm font-medium">{showSlideTile ? slide.headline || s.title : s.title}</p>
                  <p className="text-xs text-muted-foreground leading-snug mt-0.5 line-clamp-3">
                    {s.narration}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1 mt-auto">
                  <Badge variant="outline" className="border-white/12 bg-white/4 text-muted-foreground text-xs font-normal">
                    {s.cameraLabel}
                  </Badge>
                  {s.sfx && s.sfx !== "none" && (
                    <Badge variant="outline" className="border-fuchsia-500/25 bg-fuchsia-500/10 text-fuchsia-200 text-xs font-normal uppercase">
                      sfx: {s.sfx}
                    </Badge>
                  )}
                  {s.caption && (
                    <Badge variant="outline" className="border-sky-500/25 bg-sky-500/10 text-sky-200 text-xs font-normal">
                      “{s.caption}”
                    </Badge>
                  )}
                  {s.mood && (
                    <Badge variant="outline" className="border-white/12 bg-white/4 text-muted-foreground text-xs font-normal truncate max-w-full">
                      {s.mood}
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={Boolean(busy) || s.generating}
                    onClick={() => {
                      setCanvasScene(s.index);
                      changeTab("canvas");
                    }}
                    className="h-7 text-xs text-muted-foreground hover:text-foreground hover:bg-white/6 w-fit px-2"
                    title="Open in Canvas — style, prompt, AI edit, or upload your own art"
                  >
                    <Brush className="h-3 w-3" />
                    Edit scene
                  </Button>
                  {renderMode === "slides" && slide && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={Boolean(busy) || slide.generating}
                      onClick={() => rerollSlide(s.index, s.title)}
                      className="h-7 text-xs text-violet-200/90 hover:text-foreground hover:bg-white/6 w-fit px-2"
                      title="Fresh design for this one slide — layout, accent and headline treatment"
                    >
                      {busy === `slide-${s.index}` || slide.generating ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Presentation className="h-3 w-3" />
                      )}
                      Re-roll slide
                    </Button>
                  )}
                  {s.hasImage && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={Boolean(busy) || s.generating}
                      onClick={() => regenScene(s.index, s.title)}
                      className="h-7 text-xs text-muted-foreground hover:text-foreground hover:bg-white/6 w-fit px-2"
                    >
                      {busy === `scene-${s.index}` || s.generating ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      Re-roll art
                    </Button>
                  )}
                </div>
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* The Storyboard page's own render CTA — the Render & Ship deck lives
          on the Timeline page, and a painted board with no visible "generate
          video" step reads as a dead end (the operator reloads the page
          hunting for it — the 2026-11-29 local-dev report). The gate is the
          ONE shared law (renderGateReason, render-cta.ts — the same call the
          deck makes), so both CTAs always agree; when the button is locked,
          the card says what unlocks it. */}
      {scenes.length > 0 && boardRenderCta}
    </div>
  );

  // ---------- Video tab ----------
  // Keynote slides design their own deck — storyboard art is optional there.
  // The gate is the ONE shared law — renderGateReason (render-cta.ts, the
  // same call the Storyboard CTA makes) — short copy on this surface; the
  // boolean verdict never forks.
  const renderDisabledReason = renderGateReason(video);

  // 2026-11 law — the Timeline Studio is a PAGE, not a strip. It renders as
  // the work area of the Timeline page (the rail beside it carries the Render
  // & Ship deck); on the other four pages it does not exist at all — nothing
  // is cramped under anything. The Studio's own gate is honored honestly: it
  // is "for scene videos with a voiceover" (its own null law) — without one,
  // the page explains what unlocks the lanes instead of painting silence.
  const timelineStrip = !isStory || !video || scenes.length === 0 ? (
    // 2026-12 density law — the placeholder box hugs its two lines (p-4).
    <div className="rounded-xl border border-dashed border-white/10 bg-white/3 p-4 text-center text-xs text-muted-foreground">
      The timeline assembles here once the storyboard has scenes — every scene
      becomes a clip on the lanes under the preview.
    </div>
  ) : !video.hasVoiceover ? (
    <div className="rounded-xl border border-dashed border-white/10 bg-white/3 p-4 text-center text-xs text-muted-foreground">
      The lanes and the live preview unlock here once the project has a voice
      — generate the narration (Inspector → Change the voice) and they assemble
      from the {scenes.length} scene{scenes.length === 1 ? "" : "s"} on the storyboard.
    </div>
  ) : (
    <TimelineStudio
      videoId={video.id}
      video={video}
      scenes={scenes}
      canAssemble={Boolean(video.hasVoiceover)}
      renderInFlight={busy === "render" || busy === "preview"}
      onSaved={() => void refreshVideo(video.id)}
    />
  );

  // The Timeline-area CENTER: everything the old videoTab rendered around the
  // studio (render controls, captions, export presets, music, motion,
  // transitions, render buttons, QC scorecard + ship gate). Defined below,
  // after renderShipPanel; the workbench composition rides there too.

  // The Render & Ship DECK — merged into the main column (the old 320px side
  // rail cramped four tuning cards into one endless scroll and stranded dead
  // space beside it). Shape: a deck header, then a responsive grid — render
  // setup full-width first, the tuning cards (music / motion / transitions /
  // 3D clip) fanning out 1 → 2 → 4 columns, then the verdicts and delivery
  // full-width at the foot. Every consumer (workbench, mobile tab, legacy
  // fallback) renders this same composition.
  const renderShipPanel = (
    <div className="space-y-4">
      {/* Deck header */}
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-primary/25 bg-primary/10"
        >
          <Clapperboard className="h-4 w-4 text-primary" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold tracking-tight">Render &amp; Ship</p>
          <p className="text-xs text-muted-foreground">
            Tune the cut, roll the render, deliver — one deck under the lanes
          </p>
        </div>
      </div>

      {/* Render setup — the one full-width card the click lives in */}
      <div className="rounded-xl border border-white/10 bg-white/3 p-4 space-y-4">
        <div className="flex items-center gap-2">
          <p className="tf-kicker">Render setup</p>
          <span className="h-px flex-1 bg-white/8" aria-hidden />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {RENDER_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={Boolean(busy)}
              onClick={() => setRenderMode(m.id)}
              className={clsx(
                "rounded-lg border p-3 text-left transition-all",
                renderMode === m.id
                  ? "border-primary/50 bg-primary/8"
                  : "border-white/10 bg-white/3 hover:border-white/25"
              )}
            >
              <div className="flex items-center gap-1.5">
                {m.id === "kenburns" ? (
                  <Zap className="h-3.5 w-3.5 text-amber-300" />
                ) : m.id === "slides" ? (
                  <Presentation className="h-3.5 w-3.5 text-violet-300" />
                ) : (
                  <Clapperboard className="h-3.5 w-3.5 text-sky-300" />
                )}
                <span className="text-sm font-medium">{m.label}</span>
                <span className="ml-auto text-xs text-muted-foreground">{m.eta}</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1 leading-snug">{m.desc}</p>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-2">
            <Switch id="subs" checked={subtitles} onCheckedChange={setSubtitles} disabled={Boolean(busy)} />
            <label htmlFor="subs" className="text-xs text-muted-foreground cursor-pointer">
              Burn captions
            </label>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="smartcaps"
              checked={smartCaps}
              onCheckedChange={setSmartCaps}
              disabled={Boolean(busy) || !subtitles}
            />
            <label
              htmlFor="smartcaps"
              className={clsx(
                "text-xs cursor-pointer flex items-center gap-1",
                subtitles ? "text-foreground/80" : "text-muted-foreground/50"
              )}
              title="ASR-synced cues: captions change exactly when the narration moves instead of one static line per scene"
            >
              <Captions className="h-3 w-3" />
              ASR-synced cues
            </label>
          </div>
        </div>

        {/* S3 — export presets: one chip configures the delivery target
            (aspect + fps on the row, captions + quality for this render). */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            <Package className="h-3 w-3" /> Export preset
            <span className="rounded bg-emerald-500/15 px-1.5 py-px text-xs normal-case tracking-normal text-emerald-200">
              render honors
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {EXPORT_PRESETS.map((p) => {
              const active =
                (video.aspectRatio ?? "16:9") === p.aspect &&
                (video.frameRate ?? 30) === p.fps &&
                exportQuality === p.quality &&
                subtitles === p.burnSubtitles;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void applyExportPreset(p)}
                  title={p.note}
                  className={clsx(
                    "rounded-lg border px-2.5 py-1.5 text-left transition-all",
                    active
                      ? "border-primary/50 bg-primary/10"
                      : "border-white/10 bg-white/[0.03] hover:border-white/25"
                  )}
                >
                  <div className="text-xs font-medium">{p.label}</div>
                  <div className="text-xs text-muted-foreground">{p.note}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Render buttons + honest status — the click and its feedback live
            with the setup so the whole render decision is one glance. */}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={Boolean(busy) || Boolean(renderDisabledReason)}
            onClick={() => startRender(renderMode)}
            className="bg-brand-gradient hover:opacity-90 font-medium"
            title={renderDisabledReason ?? ""}
          >
            {busy === "render" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Clapperboard className="h-3.5 w-3.5" />
            )}
            {video.hasVideo ? "Re-render video" : "Render video"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={Boolean(busy) || Boolean(renderDisabledReason)}
            onClick={() => startRender(renderMode, 1)}
            className="border-white/15 bg-white/4"
            title="Render just the first scene to check the style"
          >
            {busy === "preview" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
            Preview first scene
          </Button>
          {(busy === "render" || busy === "preview") && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void cancelRunningJobs()}
              className="border-red-500/30 text-red-300 hover:bg-red-500/10"
              title="Stop after the current step — completed scenes are kept"
            >
              <Ban className="h-3.5 w-3.5" />
              Cancel render
            </Button>
          )}
        </div>

        {renderDisabledReason && (
          <p className="text-xs text-amber-300/90">{renderDisabledReason}.</p>
        )}
        {renderLabel && (
          <p className="text-xs text-primary/90 flex items-center gap-1.5">
            <Loader2 className="h-3 w-3 animate-spin" />
            {renderLabel}
          </p>
        )}
        {video.error && (
          <p className="text-xs text-red-300 bg-red-500/8 border border-red-500/20 rounded-lg px-3 py-2">
            {video.error}
          </p>
        )}
      </div>

      {/* The tuning GRID — soundtrack, camera work, seams and the 3D layer,
          side by side instead of one cramped rail. 1 column mobile, 2 at md,
          4 at 2xl where every card gets its former-rail width back. */}
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 2xl:grid-cols-4">
        {/* Per-video soundtrack — track pin, volume, fades (debounced PATCH) */}
        <MusicPickerCard
          value={musicDraft}
          onChange={onMusicChange}
          videoId={video.id}
          canPreview={video.hasVoiceover}
        />

        {/* MD-5 — the Music Director: recommend → preview → EXPLICIT approve
            → apply, with the license evidence on every candidate. Mounted in
            the SAME tuning grid (spanning both columns at md so the
            candidate list breathes; the picker stays the manual lever). */}
        <div className="md:col-span-2 2xl:col-span-4">
          <MusicDirectorPanel videoId={video.id} />
        </div>

        {/* Per-video Smart Motion — mode, intensity, easing, variation.
            The live preview animates the video's own first storyboard frame
            when art exists, so the camera work is judged on the real image. */}
        <MotionControlsCard
          value={motionDraft}
          onChange={onMotionChange}
          disabled={Boolean(busy)}
          frame={scenes.find((s) => s.imageUrl)?.imageUrl ?? null}
          note={
            renderMode === "animated"
              ? "Image Motion applies to Ken Burns renders — the animated mode generates real video per scene instead."
              : null
          }
        />

        {/* Per-video scene transitions — style + blend length (debounced PATCH).
            Scene A/B preview the first two storyboard frames when available. */}
        <TransitionControlsCard
          value={transitionDraft}
          onChange={onTransitionChange}
          disabled={Boolean(busy)}
          frameA={scenes.filter((s) => s.imageUrl)[0]?.imageUrl ?? null}
          frameB={scenes.filter((s) => s.imageUrl)[1]?.imageUrl ?? null}
        />

        {/* Fourth cell — the 3D scene clip above the slides' brand kit when
            keynote mode is active (both are the "extras" tier). */}
        <div className="space-y-4">
          {/* B4-3 — the 3D scene clip (optional layer): scaffold, edit and
              re-render the Scene3D doc from the workspace. The lane was
              API-only until this panel — the audit's recommendation. */}
          <Scene3DPanel videoId={video.id} onChanged={() => void refreshVideo(video.id)} />

          {/* Brand kit (keynote slides) — accent recolor + corner logo badge */}
          {renderMode === "slides" && (
            <BrandKitCard
              videoId={video.id}
              value={{
                accent: video.brandAccent,
                hasLogo: video.brandHasLogo,
                showLogo: video.brandLogoOn,
              }}
              onSaved={() => void refreshVideo(video.id)}
              disabled={Boolean(busy)}
            />
          )}
        </div>
      </div>

      {/* S40 — the ship gate: the enforcement verdict over the standing QC
          report (qc-policy.ts matrix, computed server-side in the DTO).
          Present whenever a final.mp4 ships — including when the report
          itself is missing (that case blocks too: nothing stands behind the
          file). The scorecard below stays the full measurement; this is the
          verdict on shipping it. */}
      {video.qcGate && (
        <div
          className={clsx(
            "rounded-xl border p-4",
            video.qcGate.blocked && !video.qcGate.overridden
              ? "border-red-500/25 bg-red-500/[0.06]"
              : video.qcGate.overridden || video.qcGate.blockers.length > 0
                ? "border-amber-500/25 bg-amber-500/[0.06]"
                : "border-emerald-500/20 bg-emerald-500/[0.05]"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted-foreground font-medium">
              {video.qcGate.blocked && !video.qcGate.overridden ? (
                <ShieldAlert className="h-3.5 w-3.5 text-red-400 shrink-0" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              )}
              Ship gate
              {video.qcGate.mode === "report" ? " · advisory (enforcement off)" : ` · ${video.qcGate.policyVersion}`}
            </p>
            <Badge
              variant="outline"
              className={clsx(
                "text-xs",
                video.qcGate.blocked && !video.qcGate.overridden
                  ? "border-red-500/30 bg-red-500/10 text-red-200"
                  : video.qcGate.overridden || video.qcGate.blockers.length > 0
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                    : "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
              )}
            >
              {video.qcGate.blocked && !video.qcGate.overridden ? (
                <>Export on hold · {video.qcGate.missingReport ? "no report" : `${video.qcGate.blockers.length} blocking`}</>
              ) : video.qcGate.overridden ? (
                <>
                  <Unlock className="h-2.5 w-2.5 mr-1" /> Ships on accepted findings
                </>
              ) : video.qcGate.blockers.length > 0 ? (
                <>Flagged · {video.qcGate.blockers.length} (advisory)</>
              ) : (
                "Clear to ship"
              )}
            </Badge>
          </div>

          {/* What holds the ship — each blocking finding with the policy's
              rationale, so the call is arguable in the open. */}
          {(video.qcGate.blocked || video.qcGate.overridden) && !video.qcGate.missingReport && (
            <ul className="mt-2 space-y-1.5">
              {video.qcGate.blockers.map((b) => (
                <li key={b.id} className="text-xs">
                  <span className="text-foreground/90 font-medium">{b.label}</span>
                  <span className="text-muted-foreground">
                    {" "}— {b.value}
                    {b.status === "unmeasured" ? " (not measured)" : ""}
                  </span>
                  <p className="text-muted-foreground/70 text-xs">{b.why}</p>
                </li>
              ))}
            </ul>
          )}
          {video.qcGate.missingReport && (
            <p className="mt-2 text-xs text-foreground/85">
              No QC report stands behind this render — run the QC battery (no re-render needed) before shipping.
            </p>
          )}

          {/* The two ways through a hold: re-measure, or accept on record. */}
          {video.qcGate.blocked && !video.qcGate.overridden && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs px-2.5 border-white/15 bg-white/4"
                disabled={qcRerunning || Boolean(busy) || pubBusy}
                onClick={() => void rerunQc()}
                title="Re-run the QC battery against the standing render — no re-render needed"
              >
                {qcRerunning ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                {qcRerunning ? "Re-checking…" : "Re-run QC"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs px-2.5 border-amber-500/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/15"
                disabled={overriding || video.qcGate.missingReport}
                onClick={() => setOverrideOpen((o) => !o)}
                title={
                  video.qcGate.missingReport
                    ? "Run QC first — you can only accept findings that exist"
                    : "Record why this ships despite the findings"
                }
              >
                <Unlock className="h-3 w-3" />
                Ship anyway…
              </Button>
            </div>
          )}
          {video.qcGate.blocked && !video.qcGate.overridden && overrideOpen && (
            <div className="mt-2 space-y-2">
              <Textarea
                rows={2}
                maxLength={500}
                value={overrideNote}
                onChange={(e) => setOverrideNote(e.target.value)}
                placeholder="Why this ships anyway (required, 3–500 characters) — recorded in the activity log and inside the exported bundle"
                disabled={overriding}
                aria-label="Override note"
                className="text-xs"
              />
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  className="bg-brand-gradient hover:opacity-90 text-white font-semibold h-7 text-xs"
                  disabled={overriding || overrideNote.trim().length < 3}
                  onClick={() => void shipAnyway()}
                >
                  {overriding ? <Loader2 className="h-3 w-3 animate-spin" /> : <Unlock className="h-3 w-3" />}
                  Accept findings & export
                </Button>
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setOverrideOpen(false)} disabled={overriding}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {video.qcGate.overridden && video.qcGate.overrideNote && (
            <p className="mt-2 text-xs text-muted-foreground">
              Accepted on record: “{video.qcGate.overrideNote}” — the gate re-arms automatically when a new QC report lands.
            </p>
          )}
        </div>
      )}

      {/* Quality-check scorecard (T-4.12) — grouped video/audio/sync,
          measured on every full render and, scoped, on previews (qc.ts) */}
      {video.qc ? (
        <div className="rounded-xl border border-white/10 bg-white/3 p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
              Quality check{video.qc.scope === "preview" ? " (preview — first scenes only)" : ""} · {new Date(video.qc.checkedAt).toLocaleString()}
            </p>
            {/* S17 — the pre-flight gate: the /qc route re-measures the
                STANDING render without paying for a re-render (the route ran
                Stage-6-complete but had NO caller). For the after-edit case:
                trimmed narration, edited caption, replaced stock clip. */}
            <Button
              variant="outline"
              size="sm"
              className="h-6 text-xs px-2 border-white/15 bg-white/4"
              disabled={qcRerunning || Boolean(busy) || pubBusy || !video.hasVideo}
              onClick={() => void rerunQc()}
              title={
                video.hasVideo
                  ? "Re-run the QC battery against the standing render — no re-render needed"
                  : "Render the video first — QC measures final.mp4"
              }
            >
              {qcRerunning ? <Loader2 className="h-3 w-3 animate-spin" /> : <CircleCheck className="h-3 w-3" />}
              {qcRerunning ? "Re-checking…" : "Re-run QC"}
            </Button>
            <Badge
              variant="outline"
              className={
                video.qc.passed
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200 text-xs"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-200 text-xs"
              }
            >
              {video.qc.passed ? (
                <>
                  <CircleCheck className="h-2.5 w-2.5 mr-1" /> Passed
                </>
              ) : (
                <>
                  <CircleX className="h-2.5 w-2.5 mr-1" />
                  {(() => {
                    // W1 — the report's own measurement receipt is the
                    // count source when present (new rows); pre-W1 stored
                    // rows fall back to deriving the counts from the
                    // checks as before. The stated `overall` verdict
                    // drives the pass/fail icon above.
                    const receipt = video.qc.receipt;
                    const fails = receipt ? receipt.fail : video.qc.checks.filter((c) => qcCheckStatus(c) === "fail").length;
                    const unmeasured = receipt ? receipt.unmeasured : video.qc.checks.filter((c) => qcCheckStatus(c) === "unmeasured").length;
                    return [fails && `${fails} flagged`, unmeasured && `${unmeasured} not measured`]
                      .filter(Boolean)
                      .join(" · ");
                  })()}
                </>
              )}
            </Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {(() => {
              // The enclosing {video.qc ? …} gate proved presence; the const
              // carries it into this closure (S58/T-58.1).
              const qc = video.qc;
              if (!qc) return null;
              const groups = QC_GROUPS.map((g) => ({
                title: g.title,
                checks: qc.checks.filter((c) => g.ids.includes(c.id)),
              })).filter((g) => g.checks.length > 0);
              const known = new Set(QC_GROUPS.flatMap((g) => g.ids));
              const others = qc.checks.filter((c) => !known.has(c.id));
              if (others.length > 0) groups.push({ title: "Other", checks: others });
              return groups.map((g) => {
                const fails = g.checks.filter((c) => qcCheckStatus(c) === "fail").length;
                const unmeasured = g.checks.filter((c) => qcCheckStatus(c) === "unmeasured").length;
                return (
                  <div key={g.title} className="rounded-lg border border-white/8 bg-white/3 p-3">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <p className="text-xs font-semibold">{g.title}</p>
                      <span
                        className={clsx(
                          "text-xs px-1.5 py-0.5 rounded-md border font-semibold",
                          fails === 0
                            ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                            : "bg-amber-500/15 text-amber-400 border-amber-500/30"
                        )}
                      >
                        {fails === 0
                          ? `${g.checks.length}/${g.checks.length} clean`
                          : `${fails} flagged${unmeasured ? ` · ${unmeasured} n/m` : ""}`}
                      </span>
                    </div>
                    <ul className="space-y-1.5">
                      {g.checks.map((c) => (
                        <li key={c.id} className="flex items-start gap-2 text-xs">
                          {qcCheckStatus(c) === "pass" ? (
                            <CircleCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          ) : qcCheckStatus(c) === "unmeasured" ? (
                            <CircleHelp className="h-3.5 w-3.5 text-zinc-400 shrink-0 mt-0.5" />
                          ) : (
                            <CircleX className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <span className="text-foreground/85">{c.label}</span>
                            <span className="text-muted-foreground"> — {c.value}</span>
                            {c.detail && <p className="text-muted-foreground/70 text-xs">{c.detail}</p>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      ) : null}

      {/* S85 — the Video Critic card: the rendered cut judged as a story
          (S84's API surface, human side). Story-format only — the critic
          judges rendered scene-format cuts; the ship gate above stays the
          one enforcement, this is the advisory report after it. */}
      {video.format === "story" && (
        <CriticCard
          videoId={video.id}
          hasVideo={video.hasVideo}
          disabled={Boolean(busy) || pubBusy}
          onOpenStoryboard={() => changeTab("storyboard")}
          onRerunVoiceover={() => void runStage("voiceover")}
          onRerender={() => void startRender(renderMode)}
        />
      )}

      {/* Final video */}
      {video.hasVideo && video.videoUrl ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
              Final video · {formatDuration(video.videoDuration)}
            </p>
            <Badge variant="outline" className="border-emerald-500/25 bg-emerald-500/10 text-emerald-200 text-xs">
              <Check className="h-2.5 w-2.5 mr-1" />
              {video.renderMode === "animated" ? "AI animated" : "Ken Burns"}
            </Badge>
          </div>
          {/* G3 — provenance honesty: when the standing final is not provably
              fresh, SAY so next to the player instead of letting the old cut
              masquerade as current (export/publish already refuse it with a
              409 — the deck now explains BEFORE the gate trips). The
              re-render CTA rides the ONE gate law (renderGateReason): a
              locked gate renders its unlock sentence, never a dead button. */}
          {renderStaleness && renderStaleness.status !== "fresh" && (
            <div
              role="note"
              aria-label="This final may not match the current content"
              className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-amber-400/25 bg-amber-400/8 px-3 py-2.5 text-xs text-amber-200/90"
            >
              <span className="min-w-0 flex-1 leading-snug">
                {renderStaleness.status === "stale"
                  ? "This project changed after the render — the MP4 below is the older cut. Re-render to update it."
                  : "This final predates the studio's provenance tracking while the project carries revision history — re-render once to prove what ships."}
                {renderStaleness.status === "stale" && renderStaleness.reasons?.length
                  ? ` (${renderStaleness.reasons.length} scene${renderStaleness.reasons.length === 1 ? "" : "s"} moved)`
                  : ""}
              </span>
              {renderDisabledReason ? (
                <span className="text-amber-200/70">{renderDisabledReason}</span>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={Boolean(busy)}
                  className="h-7 border-amber-400/30 text-amber-200 hover:bg-amber-400/10"
                  onClick={() => startRender(video.renderMode)}
                >
                  Re-render
                </Button>
              )}
            </div>
          )}
          <video
            controls
            preload="metadata"
            src={video.videoUrl}
            className="w-full rounded-xl border border-white/10 aspect-video bg-black"
          >
            Your browser does not support the video element.
          </video>
          <Button variant="outline" size="sm" asChild className="border-white/15 bg-white/4">
            <a href={`${video.videoUrl}?download=1`} download>
              <Download className="h-3.5 w-3.5" />
              Download MP4
            </a>
          </Button>
        </div>
      ) : video.previewUrl ? (
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
            Preview (scene 1)
          </p>
          <video
            controls
            preload="metadata"
            src={video.previewUrl}
            className="w-full rounded-xl border border-white/10 aspect-video bg-black"
          >
            Your browser does not support the video element.
          </video>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          No video rendered yet — pick a mode above and roll it.
        </p>
      )}

      {/* Auto-Short (Phase 5) — 9:16 vertical cut */}
      {video.hasVideo && (
        <div className="rounded-xl border border-white/10 bg-white/3 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
                Auto-Short · 9:16 vertical
              </p>
              <p className="text-xs text-muted-foreground/80 mt-0.5">
                Center-cropped punch-in with big Shorts-style captions · capped at 45s
              </p>
            </div>
            {video.hasShort && (
              <Badge variant="outline" className="border-sky-500/25 bg-sky-500/10 text-sky-200 text-xs">
                <Smartphone className="h-2.5 w-2.5 mr-1" />
                Scene {video.shortScene} · {formatDuration(video.shortDuration)}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={Boolean(busy) || shortRunning}
              onClick={() => setShortScenePick("auto")}
              className={clsx(
                "rounded-full border px-3 py-1 text-xs transition-all",
                shortScenePick === "auto"
                  ? "border-primary/50 bg-primary/15 text-cyan-200"
                  : "border-white/10 bg-white/4 text-muted-foreground hover:border-white/25"
              )}
            >
              <Zap className="inline h-3 w-3 mr-1" />
              Auto-pick
            </button>
            {scenes.map((s) => (
              <button
                key={s.index}
                type="button"
                disabled={Boolean(busy) || shortRunning}
                onClick={() => setShortScenePick(s.index)}
                title={s.title}
                className={clsx(
                  "rounded-full border px-3 py-1 text-xs transition-all max-w-[160px] truncate",
                  shortScenePick === s.index
                    ? "border-primary/50 bg-primary/15 text-cyan-200"
                    : "border-white/10 bg-white/4 text-muted-foreground hover:border-white/25"
                )}
              >
                Scene {s.index}
              </button>
            ))}
          </div>

          <Button
            size="sm"
            disabled={Boolean(busy) || shortRunning}
            onClick={startShort}
            className="bg-brand-gradient hover:opacity-90 font-medium"
          >
            {shortRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Smartphone className="h-3.5 w-3.5" />
            )}
            {video.hasShort ? "Re-cut Short" : "Cut Short"}
          </Button>

          {video.hasShort && video.shortUrl && (
            <div className="flex items-start gap-4 pt-1">
              <video
                controls
                preload="metadata"
                src={video.shortUrl}
                className="w-32 sm:w-36 rounded-xl border border-white/10 aspect-[9/16] bg-black shrink-0"
              >
                Your browser does not support the video element.
              </video>
              <div className="flex flex-col gap-2 items-start">
                <p className="text-xs text-muted-foreground leading-relaxed max-w-[280px]">
                  Vertical cut ready — upload it as a YouTube Short to squeeze extra reach out of
                  this video.
                </p>
                <Button variant="outline" size="sm" asChild className="border-white/15 bg-white/4">
                  <a href={`${video.shortUrl}&download=1`} download>
                    <Download className="h-3.5 w-3.5" />
                    Download Short
                  </a>
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Export bundle (T-4.12) — what the ZIP contains */}
      <div className="rounded-xl border border-white/10 bg-white/3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
              Export bundle
            </p>
            <p className="text-xs text-muted-foreground/80 mt-0.5">
              One ZIP with everything YouTube needs
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            asChild
            disabled={!(video.script || video.hasVoiceover || video.hasThumbnail) || Boolean(video.qcGate?.blocked && !video.qcGate?.overridden)}
            className="border-white/15 bg-white/4 shrink-0"
            title={
              video.qcGate?.blocked && !video.qcGate?.overridden
                ? "Export on hold — blocking QC finding(s). Fix and re-run QC, or accept the findings in the QC card above."
                : "Download script, metadata, voiceover, storyboard and video as a ZIP"
            }
          >
            <a href={`/api/videos/${video.id}/export`} download>
              <Download className="h-3.5 w-3.5" />
              Download ZIP
            </a>
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { ok: Boolean(video.script), label: "Script + brief" },
              { ok: video.hasVoiceover, label: "Voiceover WAV" },
              { ok: video.hasThumbnail, label: "Thumbnail" },
              { ok: video.hasStoryboard, label: "Storyboard art" },
              // Slice 3 — the captions chip reads the lane's STATE, not the
              // render flag: "ok" means subtitles.srt actually landed;
              // "failed" renders red with a one-click retry (no re-render);
              // null (pre-upgrade render) stays neutral — we don't pretend
              // to know what we never recorded.
              {
                ok: video.captionsState === "ok",
                label: "Subtitles SRT",
                state: video.captionsState,
              } as { ok: boolean; label: string; state?: string | null },
              { ok: video.hasVideo, label: "Final MP4" },
              { ok: video.hasShort, label: "Short 9:16" },
              { ok: true, label: "Credits & license sheet" },
            ] as { ok: boolean; label: string; state?: string | null }[]
          ).map((row) => (
            <span
              key={row.label}
              className={clsx(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
                row.ok
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                  : row.state === "failed"
                    ? "border-red-500/30 bg-red-500/10 text-red-300"
                    : "border-white/10 bg-white/4 text-muted-foreground/70"
              )}
              title={
                row.state === "failed"
                  ? "The caption publish errored during the render — retry rebuilds the SRT from the delivered render without re-rendering"
                  : row.state == null && row.label === "Subtitles SRT"
                    ? "State unknown — this render predates the captions state tracking"
                    : undefined
              }
            >
              {row.ok ? (
                <Check className="h-2.5 w-2.5" />
              ) : row.state === "failed" ? (
                <ShieldAlert className="h-2.5 w-2.5" />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full border border-current opacity-60" />
              )}
              {row.label}
            </span>
          ))}
          {video.captionsState === "failed" && (
            <Button
              variant="outline"
              size="sm"
              disabled={captionsRetrying || Boolean(busy)}
              onClick={() => void retryCaptions()}
              className="border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/20 h-6 px-2 text-xs"
              title="Rebuild subtitles.srt from the delivered render — no re-render needed"
            >
              {captionsRetrying ? "Rebuilding…" : "Retry captions"}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground/70 mt-2.5 leading-relaxed">
          Absent rows mean that pipeline stage hasn’t run yet — the ZIP always reflects
          what exists today, so run the stage first if you need it inside.
        </p>
      </div>
    </div>
  );

  // The mobile/narrow Timeline tab composes the strip + the controls — the
  // same two pieces the wide layout holds simultaneously.
  const videoTab = (
    // 2026-12 density law — same rhythm as the wide workbench: space-y-4, no
    // extra gap between the studio strip and the deck on the narrow tab.
    <div className="space-y-4">
      {timelineStrip}
      {renderShipPanel}
    </div>
  );

  // 2026-11 law, REVISED — the deck rides BELOW the studio, merged into the
  // main column (the operator's ruling: the narrow side rail cramped four
  // tuning cards into a 320px scroll and stranded dead space beside them).
  // One vertical flow now: lanes first, the Render & Ship deck beneath, the
  // verdicts and delivery full-width at the foot. The tuning cards fan out
  // into a responsive grid (1 → 2 → 4 columns) instead of one cramped rail.
  const timelineWorkbench = (
    // 2026-12 density law — the studio sizes to its content now (no
    // min-h-full stretch), so the deck follows it tightly: space-y-4 pb-4
    // keeps the column compact without dead gaps between strip and deck.
    <div className="space-y-4 pb-4">
      {timelineStrip}
      {renderShipPanel}
    </div>
  );

  // ---------- Package tab (existing content) ----------
  // 2026-12 density law — inventory sections ride mt-4 (was mt-5); compact
  // rhythm with no dead gaps between the cards.
  const packageTab = (
    <>
      {/* Classic → Scene upgrade (Fix: "it doesn't generate videos") —
          narration-script videos have no render path; this unlocks one. */}
      {!isStory && (
        <div className="mt-1 rounded-xl border border-sky-400/25 bg-sky-500/6 p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Clapperboard className="h-4 w-4 text-sky-300" />
            <p className="text-sm font-semibold">Want the animated video?</p>
            <Badge variant="outline" className="ml-auto border-sky-400/30 bg-sky-500/10 text-sky-200 text-xs">
              Unlocks Storyboard + Video
            </Badge>
          </div>
          <p className="text-[12px] text-muted-foreground leading-relaxed">
            This narration package has no scenes yet, so there is nothing to
            render. Convert it once: Ibismuh Studio splits your script into scenes
            (words kept verbatim) and cuts your existing voiceover to match —
            no new voice generation. Then paint the storyboard and render Ken
            Burns motion or full AI animation.
          </p>
          <Button
            size="sm"
            disabled={Boolean(busy) || !video.script}
            onClick={startConvert}
            className="bg-brand-gradient hover:opacity-90 font-medium"
            title={video.script ? "Split into scenes + cut the voiceover (about a minute)" : "Generate the script first"}
          >
            {busy === "convert" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Clapperboard className="h-3.5 w-3.5" />
            )}
            {busy === "convert" ? "Converting…" : "Make it a scene video"}
          </Button>
          {busy === "convert" && renderLabel && (
            <p className="text-xs text-primary/90">{renderLabel}</p>
          )}
          {video.error && video.script && (
            <p className="text-xs text-red-300 bg-red-500/8 border border-red-500/20 rounded-lg px-3 py-2">
              {video.error}
            </p>
          )}
        </div>
      )}

      {/* Audio + bring-your-own-voice */}
      <div className="mt-1">
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
            Voiceover {video.hasVoiceover ? `· ${formatDuration(video.audioDuration)}` : "· not generated"}
          </p>
          {video.voiceSource === "custom" ? (
            <Badge
              variant="outline"
              className="border-fuchsia-400/30 bg-fuchsia-500/10 text-fuchsia-200 text-xs max-w-[55%]"
            >
              <AudioLines className="h-3 w-3 mr-1 shrink-0" />
              <span className="truncate">{video.voiceLabel ?? "Custom voice"}</span>
            </Badge>
          ) : (
            <Badge variant="outline" className="border-white/15 bg-white/5 text-zinc-300 text-xs shrink-0">
              <Bot className="h-3 w-3 mr-1" />
              {voices.find((v) => v.id === video.voice)?.label ?? VOICES.find((v) => v.id === video.voice)?.label ?? video.voice}
            </Badge>
          )}
        </div>
        {video.hasVoiceover ? (
          <audio controls preload="metadata" src={`/api/videos/${video.id}/voiceover`} className="w-full" />
        ) : (
          <p className="text-sm text-muted-foreground">No narration yet — pick an AI voice below, or bring your own audio.</p>
        )}

        {/* B4-4 — the consolidated audio card: the REAL final mix (voice + the
            ducked bed + loudness normalization) plays right where the creator
            already is. The music card (ducking intensity, volume, fades) stays
            the single writer in the Timeline area — this card only listens. */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/3 px-3 py-2.5">
          <div>
            <p className="text-xs font-medium">Final mix preview</p>
            <p className="text-xs text-muted-foreground">
              12s of the real mix — narration, ducked music bed, loudness-normalized (−16 LUFS)
            </p>
          </div>
          <MixPreviewButton videoId={video.id} disabled={Boolean(busy)} />
        </div>

        <div className="mt-3 rounded-xl border border-white/10 bg-white/3 overflow-hidden">
          <button
            type="button"
            onClick={() => setVoicePanelOpen((o) => !o)}
            className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-white/4 transition-colors"
          >
            <Mic className="h-3.5 w-3.5 text-primary" />
            <span className="text-xs font-medium">Change the voice</span>
            <span className="text-xs text-muted-foreground hidden sm:inline">
              AI voices, your own file, or any audio from the internet
            </span>
            <ChevronDown
              className={clsx(
                "h-3.5 w-3.5 ml-auto text-muted-foreground transition-transform",
                voicePanelOpen && "rotate-180"
              )}
            />
          </button>

          {voicePanelOpen && (
            <div className="px-3 pb-3 space-y-2.5 border-t border-white/8 pt-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {([
                  { id: "tts", label: "AI voices", icon: Bot },
                  { id: "clone", label: "Clone", icon: Wand2 },
                  { id: "upload", label: "Upload", icon: Upload },
                  { id: "url", label: "From URL", icon: Link2 },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={busy === "voice"}
                    onClick={() => setVoiceMode(m.id)}
                    className={clsx(
                      "flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors disabled:opacity-50",
                      voiceMode === m.id
                        ? "border-primary/50 bg-primary/15 text-primary"
                        : "border-white/10 bg-white/3 text-muted-foreground hover:bg-white/6"
                    )}
                  >
                    <m.icon className="h-3.5 w-3.5" />
                    {m.label}
                  </button>
                ))}
              </div>

              {voiceMode === "tts" && (
                <div className="space-y-2">
                  <VoiceSelectWithPreview
                    value={pickedVoice}
                    onValueChange={setPickedVoice}
                    voices={voices}
                    disabled={busy === "voice"}
                    triggerClassName="h-9 text-xs"
                    itemClassName="text-xs"
                  />
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Tap the <span className="text-primary">▶</span> next to a voice to hear how it
                    sounds before committing. {isLegacyDirectSelection(pickedVoice)?"Installed local voice uses native 1× pace; unsupported or missing runtime refuses without cloud fallback.":""}
                  </p>
                  <Button
                    size="sm"
                    className="w-full bg-brand-gradient hover:opacity-90 font-medium"
                    disabled={busy === "voice" || !video.script||invalidLocal||!!voices.find(v=>v.id===pickedVoice)?.disabled}
                    onClick={applyVoice}
                    title={!video.script ? "Write the script first — TTS reads the narration" : "Regenerate the voiceover with this voice"}
                  >
                    {busy === "voice" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mic className="h-3.5 w-3.5" />}
                    {busy === "voice" ? "Rendering…" : video.hasVoiceover ? "Regenerate with this voice" : "Generate voice"}
                  </Button>
                </div>
              )}

              {voiceMode === "upload" && (
                <div className="space-y-2">
                  <label className="flex items-center gap-2 rounded-lg border border-dashed border-white/15 bg-white/3 px-3 py-2.5 cursor-pointer hover:bg-white/6 transition-colors">
                    <Upload className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span className="text-xs text-muted-foreground truncate">
                      {voiceFile ? voiceFile.name : "Choose an audio file (mp3, wav, m4a, ogg…)"}
                    </span>
                    <input
                      type="file"
                      accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.webm,.mp4"
                      className="sr-only"
                      disabled={busy === "voice"}
                      onChange={(e) => setVoiceFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <Button
                    size="sm"
                    className="w-full bg-brand-gradient hover:opacity-90 font-medium"
                    disabled={busy === "voice" || !voiceFile}
                    onClick={applyVoice}
                  >
                    {busy === "voice" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AudioLines className="h-3.5 w-3.5" />}
                    {busy === "voice" ? "Attaching…" : "Use this recording"}
                  </Button>
                </div>
              )}

              {voiceMode === "clone" && (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setVoicePanelOpen(false);
                      setView("voice");
                    }}
                    className="w-full text-left text-xs text-primary/90 hover:text-primary transition-colors"
                  >
                    Manage &amp; clone voices in the Voice Studio →
                  </button>
                  {/* Inline clone form — always available. The clone itself
                      needs no provider setup: the sample is stored locally
                      and synthesis routes to the owning provider when the
                      user generates the voiceover. When no clone-capable
                      provider is fully configured, show a one-line inline
                      setup form (server URL+key) so the user never has to
                      leave this dialog. */}
                  {cloneStatus === "needs-setup" && (
                    <InlineCloneSetup hint={cloneHint} />
                  )}
                  {cloneStatus !== "unknown" && cloneHint && (
                    <p className="text-xs leading-relaxed text-sky-300/80">
                      {cloneHint}
                    </p>
                  )}
                  <label className="flex items-center gap-2 rounded-lg border border-dashed border-white/15 bg-white/3 px-3 py-2.5 cursor-pointer hover:bg-white/6 transition-colors">
                    <Wand2 className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span className="text-xs text-muted-foreground truncate">
                      {cloneFile ? cloneFile.name : "Pick a 3–30s voice sample (mp3, wav, m4a…)"}
                    </span>
                    <input
                      type="file"
                      accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.webm,.mp4"
                      className="sr-only"
                      disabled={cloning}
                      onChange={(e) => setCloneFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={cloneName}
                      onChange={(e) => setCloneName(e.target.value)}
                      placeholder='Voice name (e.g. "My voice")'
                      className="bg-white/5 h-9 text-xs"
                      disabled={cloning}
                    />
                    <Input
                      value={cloneSampleText}
                      onChange={(e) => setCloneSampleText(e.target.value)}
                      placeholder="What the sample says (optional, improves fidelity)"
                      className="bg-white/5 h-9 text-xs"
                      disabled={cloning}
                    />
                  </div>
                  <Button
                    size="sm"
                    className="w-full bg-brand-gradient hover:opacity-90 font-medium"
                    disabled={cloning || !cloneFile}
                    onClick={doClone}
                  >
                    {cloning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                    {cloning ? "Cloning the voice…" : "Clone this voice"}
                  </Button>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    The sample becomes a reusable narration voice — pick it under AI voices and hit
                    Generate voice. Only clone voices you own or have permission to use.
                  </p>

                  {cloneProfiles.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        Cloned voices
                      </p>
                      <div className="max-h-40 overflow-y-auto space-y-1 pr-0.5">
                        {cloneProfiles.map((p) => {
                          const previewPending = pendingAuditions.includes(p.id);
                          return (
                          <div
                            key={p.id}
                            className="flex items-center gap-2 rounded-lg border border-white/8 bg-white/3 px-2.5 py-1.5"
                          >
                            <button
                              type="button"
                              disabled={!p.hasAudition || cloning}
                              onClick={() => playAudition(p.id)}
                              title={
                                previewPending
                                  ? "Generating the preview — it unlocks the moment it lands"
                                  : p.hasAudition
                                    ? "Hear the clone"
                                    : "No cached audition — use ▶ in the picker"
                              }
                              className={clsx(
                                "grid h-6 w-6 shrink-0 place-items-center rounded-full border transition-colors",
                                p.hasAudition
                                  ? auditionPlaying === p.id
                                    ? "border-primary/60 bg-primary/20 text-primary"
                                    : "border-white/10 bg-white/8 text-muted-foreground hover:bg-white/15 hover:text-foreground"
                                  : "opacity-40"
                              )}
                            >
                              {previewPending ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : auditionPlaying === p.id ? (
                                <Square className="h-2.5 w-2.5 fill-current" />
                              ) : (
                                <Play className="h-3 w-3 fill-current" />
                              )}
                            </button>
                            <span className="text-xs truncate flex-1" title={p.providerVoiceId}>
                              {p.name}
                              {p.durationSec ? (
                                <span className="text-muted-foreground"> · {p.durationSec.toFixed(0)}s sample</span>
                              ) : null}
                              {previewPending && (
                                <span className="text-amber-200/80"> · generating preview…</span>
                              )}
                            </span>
                            <button
                              type="button"
                              disabled={cloning}
                              onClick={() => deleteClone(p.id, p.name)}
                              title="Delete this cloned voice"
                              className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-white/10 bg-white/8 text-muted-foreground hover:bg-red-500/15 hover:text-red-300 transition-colors"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {voiceMode === "url" && (
                <div className="space-y-2">
                  <Input
                    value={voiceUrl}
                    onChange={(e) => setVoiceUrl(e.target.value)}
                    placeholder="https://…/my-voice.mp3"
                    className="bg-white/5 h-9 text-xs"
                    disabled={busy === "voice"}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        applyVoice();
                      }
                    }}
                  />
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Paste a DIRECT link to an audio file — any mp3 / wav / m4a on the
                    internet. Ibismuh Studio downloads it, converts it to studio audio and
                    swaps it in.
                  </p>
                  <Button
                    size="sm"
                    className="w-full bg-brand-gradient hover:opacity-90 font-medium"
                    disabled={busy === "voice" || !voiceUrl.trim()}
                    onClick={applyVoice}
                  >
                    {busy === "voice" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                    {busy === "voice" ? "Downloading…" : "Fetch voice from URL"}
                  </Button>
                </div>
              )}

              {video.format === "story" && (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Scene videos: whatever voice you attach is auto-cut across the scenes
                  so the timeline still maps 1:1 — then re-render the video.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Narration check moved to the Script tab (Stage 4a, T-4.4) — the ASR
          accuracy report lives with the script it verifies. */}

      {/* Engagement kit (Phase 4 — retention comments) */}
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium flex items-center gap-1.5">
            <MessageCircle className="h-3 w-3" /> Engagement kit
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={!video.script || kitRunning || Boolean(busy)}
            onClick={runComments}
            className="border-white/15 bg-white/4 h-7 text-xs px-2.5"
            title={video.script ? "Write the launch-day pinned comment, reply templates and engagement playbook" : "Write the script first"}
          >
            {kitRunning ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <MessageCircle className="h-3 w-3" />
            )}
            {commentsKit ? "Re-roll kit" : "Write kit"}
          </Button>
        </div>

        {!commentsKit ? (
          <p className="text-sm text-muted-foreground">
            Generate a pinned comment, ready-to-paste reply templates and a
            golden-hour playbook — the comment section is a retention engine.
          </p>
        ) : (
          <div className="rounded-xl border border-white/10 bg-white/3 p-3 space-y-3">
            {/* Pinned comment */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <Badge className="bg-primary/15 text-cyan-200 border border-primary/25 text-xs gap-1">
                  <MessageCircle className="h-2.5 w-2.5" /> Pin this comment
                </Badge>
                <button
                  onClick={() => copyText("pinned", commentsKit.pinnedComment)}
                  className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
                  title="Copy the pinned comment"
                >
                  {copiedKey === "pinned" ? (
                    <Check className="h-3 w-3 text-emerald-300" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedKey === "pinned" ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="text-sm text-foreground/90 leading-relaxed bg-white/4 border border-white/8 rounded-lg p-2.5">
                {commentsKit.pinnedComment}
              </p>
            </div>

            {/* Reply templates */}
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground font-medium flex items-center justify-between">
                <span>Reply templates</span>
                <button
                  onClick={() =>
                    copyText(
                      "all-replies",
                      commentsKit.replies.map((r) => `WHEN: ${r.trigger}\nREPLY: ${r.text}`).join("\n\n")
                    )
                  }
                  className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
                  title="Copy all reply templates"
                >
                  {copiedKey === "all-replies" ? (
                    <Check className="h-3 w-3 text-emerald-300" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedKey === "all-replies" ? "Copied" : "Copy all"}
                </button>
              </p>
              {commentsKit.replies.map((reply, ri) => (
                <div
                  key={ri}
                  className="group/reply rounded-lg border border-white/8 bg-white/3 px-2.5 py-2 hover:border-white/15 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground/80 leading-snug">
                        When: {reply.trigger}
                      </p>
                      <p className="text-[13px] text-foreground/85 leading-relaxed mt-0.5">
                        {reply.text}
                      </p>
                    </div>
                    <button
                      onClick={() => copyText(`reply-${ri}`, reply.text)}
                      className="shrink-0 text-muted-foreground/60 hover:text-foreground opacity-0 group-hover/reply:opacity-100 transition-all"
                      title="Copy this reply"
                    >
                      {copiedKey === `reply-${ri}` ? (
                        <Check className="h-3 w-3 text-emerald-300" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Heart targets */}
            {commentsKit.heartTargets.length > 0 && (
              <div>
                <p className="text-xs text-muted-foreground font-medium mb-1.5">
                  Heart these early comments
                </p>
                <ul className="space-y-1">
                  {commentsKit.heartTargets.map((t, i) => (
                    <li key={i} className="text-[12px] text-foreground/75 flex items-start gap-1.5">
                      <span className="text-primary mt-px">♥</span> {t}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Strategy */}
            <p className="text-xs text-muted-foreground leading-relaxed border-t border-white/8 pt-2.5 italic">
              <span className="text-foreground/70 not-italic font-medium">Playbook: </span>
              {commentsKit.strategy}
            </p>
          </div>
        )}
      </div>

      {/* Description */}
      {video.description && (
        <div className="mt-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-2">
            YouTube Description
          </p>
          <p className="text-sm text-foreground/85 leading-relaxed whitespace-pre-wrap">
            {video.description}
          </p>
        </div>
      )}

      {/* Tags */}
      {tags.length > 0 && (
        <div className="mt-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-2 flex items-center gap-1.5">
            <Tag className="h-3 w-3" /> Tags
          </p>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <Badge key={t} variant="secondary" className="bg-white/6 text-muted-foreground border border-white/8 font-normal">
                #{t}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Thumbnail A/B lab */}
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium flex items-center gap-1.5">
            <FlaskConical className="h-3 w-3" /> Thumbnail A/B lab
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={Boolean(busy) || !video.title}
            onClick={generateVariants}
            className="border-white/15 bg-white/4 h-7 text-xs px-2.5"
            title={video.title ? "Generate 3 art directions to A/B test" : "Generate the script first"}
          >
            {busy === "variants" ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <FlaskConical className="h-3 w-3" />
            )}
            {variants.length > 0 ? "Re-roll set" : "Generate A/B set"}
          </Button>
        </div>

        {variants.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Generate 3 thumbnail art directions, preview them side by side, and
            promote the strongest click-magnet.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2.5">
            {variants.map((v) => (
              <button
                key={v.style}
                onClick={() =>
                  v.isPrimary ? undefined : promoteVariant(v.style)
                }
                disabled={Boolean(busy)}
                className={clsx(
                  "group relative rounded-xl overflow-hidden border transition-all",
                  v.isPrimary
                    ? "border-primary glow-brand-soft"
                    : "border-white/12 hover:border-white/30"
                )}
                title={v.isPrimary ? "Current primary thumbnail" : `Set “${v.label}” as primary`}
              >
                <img
                  src={v.url}
                  alt={`${v.label} thumbnail variant`}
                  className="w-full aspect-video object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2 py-1.5 flex items-center justify-between gap-1">
                  <span className="text-xs font-medium truncate">{v.label}</span>
                  {v.isPrimary ? (
                    <Badge className="bg-primary/90 text-white border-none px-1.5 h-4 text-xs shrink-0">
                      <Check className="h-2.5 w-2.5" /> Primary
                    </Badge>
                  ) : busy === `variant-${v.style}` ? (
                    <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                  ) : (
                    <span className="text-xs text-muted-foreground shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      set primary
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <Separator className="my-4 bg-white/8" />

      {/* Script editing moved to the Script tab (Stage 4a, T-4.4) — editable
          per-scene narration for story videos, a full editor for classic. */}
    </>
  );

  // ---------- The Script tab (Stage 4a, T-4.4) ----------
  // One editing home for both formats: story = per-scene cards with structure
  // + emotion maps and timing; classic = a full autosaving editor. The ASR
  // accuracy check lives here too — it verifies exactly this text.
  // (wordsPerSecond + sceneEstimate are defined with the storyboard helpers.)
  const scriptWords = isStory
    ? scenes.reduce((acc, s) => acc + s.narration.split(/\s+/).filter(Boolean).length, 0)
    : (scriptDraft || "").split(/\s+/).filter(Boolean).length;
  const estSeconds = scriptWords / wordsPerSecond;

  const structureOf = (i: number, total: number): { label: string; cls: string } => {
    if (i === 1) return { label: "Hook", cls: "bg-red-400" };
    if (i === total) return { label: "Payoff", cls: "bg-emerald-400" };
    return i <= Math.ceil(total / 2)
      ? { label: "Context", cls: "bg-sky-400" }
      : { label: "Escalation", cls: "bg-amber-400" };
  };
  const moodHue = (mood: string): number => {
    let h = 0;
    for (let i = 0; i < mood.length; i++) h = (h * 31 + mood.charCodeAt(i)) % 360;
    return h;
  };

  const scriptTab = (
    <>
      {/* Stage 5 (module A) — the research-source snapshot: the fact-check
          surface. Real web pages matched to the idea this video came from;
          the human reads the script against them before rendering. */}
      {video.researchSources?.length ? (
        <div className="mb-4 rounded-xl border border-white/10 bg-white/3 p-3">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium flex items-center gap-1.5 mb-2">
            <ExternalLink className="h-3 w-3" /> Research sources ({video.researchSources.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {video.researchSources.map((s, i) => (
              <a
                key={`${s.url}-${i}`}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-white/10 bg-white/4 px-2 py-1 text-xs text-white/75 hover:bg-white/8 hover:text-white transition-colors"
                title={s.url}
              >
                <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="truncate">
                  {s.name || s.url}
                  {s.host ? <span className="text-muted-foreground"> · {s.host}</span> : null}
                </span>
              </a>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground leading-snug">
            Real pages found for this topic — verify the script&apos;s claims against them
            before rendering.
          </p>
        </div>
      ) : null}

      {/* Header: counts + regeneration */}
      <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium flex items-center gap-1.5">
            <FileText className="h-3 w-3" /> {isStory ? "Scene script" : "Script"}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            <span className="tf-num">{scriptWords}</span> words ·{" "}
            <span className="tf-num">≈ {formatDuration(estSeconds)}</span> at{" "}
            {(video?.ttsSpeed ?? 1).toFixed(1)}x
            {isStory && scenes.length > 0 ? ` · ${scenes.length} scenes` : ""}
          </p>
          {video?.id && isStory && scenes.length > 0 && <PacingStrip videoId={video.id} />}
        </div>
        <Button
          variant={video?.script ? "outline" : "default"}
          size="sm"
          disabled={Boolean(busy)}
          onClick={regenScript}
          className={
            video?.script
              ? "border-white/15 bg-white/4 h-8 text-xs px-3"
              : "bg-brand-gradient hover:opacity-90 font-medium h-8 text-xs px-3"
          }
          title={
            video?.script
              ? "Discard this script and write a fresh take from the same topic"
              : `Write the ${isStory ? "scene script" : "script"} from the topic`
          }
        >
          {busy === "script" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Wand2 className="h-3.5 w-3.5" />
          )}
          {busy === "script"
            ? "Writing…"
            : video?.script
              ? "Re-generate"
              : "Generate script"}
        </Button>
      </div>

      {video?.error && !video?.script && (
        <p className="mb-3 text-xs text-red-300 bg-red-500/8 border border-red-500/20 rounded-lg px-3 py-2 leading-relaxed">
          {video.error}
        </p>
      )}

      {/* Story: structure + emotional progression maps, then per-scene cards */}
      {isStory ? (
        scenes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/12 bg-white/3 px-4 py-6 text-center">
            <p className="text-sm text-muted-foreground">No scene script yet.</p>
            <p className="text-xs text-muted-foreground/70 mt-1 mb-3">
              One click writes a scene-by-scene script from your topic.
            </p>
            <Button
              size="sm"
              disabled={Boolean(busy)}
              onClick={regenScript}
              className="bg-brand-gradient hover:opacity-90 font-medium"
            >
              {busy === "script" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5" />
              )}
              {busy === "script" ? "Writing the script…" : "Generate script"}
            </Button>
          </div>
        ) : (
          <>
            {/* Narrative structure strip — hook → context → escalation → payoff,
                with rehook pivots marked. Click a beat to jump to its card. */}
            <div className="mb-3">
              <p className="tf-kicker mb-1.5">Narrative structure</p>
              <div className="flex gap-0.5 h-6">
                {scenes.map((s) => {
                  const st = structureOf(s.index, scenes.length);
                  return (
                    <a
                      key={s.index}
                      href={`#scene-card-${s.index}`}
                      title={`Scene ${s.index} — ${st.label}${s.rehook ? " · rehook pivot" : ""}`}
                      className={`relative flex-1 rounded-sm ${st.cls} opacity-70 hover:opacity-100 transition-opacity min-w-0`}
                    >
                      {s.rehook && (
                        <span className="absolute -top-1 left-1/2 -translate-x-1/2 h-2 w-2 rotate-45 bg-white/80" />
                      )}
                    </a>
                  );
                })}
              </div>
              <div className="flex gap-2 mt-1.5 text-xs text-muted-foreground">
                {["Hook", "Context", "Escalation", "Payoff"].map((l) => (
                  <span key={l} className="flex items-center gap-1">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        l === "Hook"
                          ? "bg-red-400"
                          : l === "Context"
                            ? "bg-sky-400"
                            : l === "Escalation"
                              ? "bg-amber-400"
                              : "bg-emerald-400"
                      }`}
                    />
                    {l}
                  </span>
                ))}
                <span className="ml-auto">◆ = rehook pivot</span>
              </div>
            </div>

            {/* Emotional progression — one hued segment per scene's mood */}
            <div className="mb-4">
              <p className="tf-kicker mb-1.5">Emotional progression</p>
              <div className="flex gap-0.5 h-3">
                {scenes.map((s) => (
                  <span
                    key={s.index}
                    title={`Scene ${s.index}: ${s.mood || "unspecified mood"}`}
                    className="flex-1 rounded-full min-w-0"
                    style={{
                      background: `hsl(${moodHue(s.mood || "neutral")} 55% 55%)`,
                      opacity: 0.85,
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Per-scene editor cards */}
            <div className="space-y-3">
              {scenes.map((s) => (
                <SceneScriptCard
                  key={`${s.index}-${s.narration.length}-${s.caption}`}
                  scene={s}
                  wordsPerSecond={wordsPerSecond}
                  structure={structureOf(s.index, scenes.length)}
                  moodHue={moodHue(s.mood || "neutral")}
                  disabled={Boolean(busy)}
                  onSave={saveSceneText}
                />
              ))}
            </div>
          </>
        )
      ) : (
        <>
          {/* Classic: full-script editor with autosave + undo */}
          {/* 2026-12 density law — min-h 200 (was 280), resize-y kept: the
              editor sizes to its content, no dead half-pane on short drafts. */}
          <Textarea
            value={scriptDraft}
            onChange={(e) => setScriptDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
                e.preventDefault();
                undoScript(e.shiftKey);
              }
            }}
            disabled={Boolean(busy)}
            placeholder="The script generates here — or paste your own narration."
            className="min-h-[200px] bg-white/5 text-sm leading-relaxed resize-y"
            maxLength={50000}
            aria-label="Script editor"
          />
          <div className="flex items-center justify-between gap-3 flex-wrap mt-2">
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span
                className={
                  scriptSaveState === "saving"
                    ? "text-amber-300"
                    : scriptSaveState === "saved"
                      ? "text-emerald-300"
                      : scriptSaveState === "error"
                        ? "text-red-300"
                        : ""
                }
              >
                {scriptSaveState === "saving"
                  ? "Saving…"
                  : scriptSaveState === "saved"
                    ? "Saved ✓"
                    : scriptSaveState === "error"
                      ? "Save failed — will retry on next edit"
                      : "Autosaves as you type"}
              </span>
              {scriptHistoryLen > 0 && (
                <span className="flex items-center gap-1">
                  <Kbd>⌘</Kbd>
                  <Kbd>Z</Kbd> undo ({scriptHistoryLen})
                </span>
              )}
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={typoFixOnly}
                onChange={(e) => setTypoFixOnly(e.target.checked)}
                className="h-3.5 w-3.5 accent-[rgb(255_92_60)]"
              />
              Typo fix only — keep voiceover &amp; renders
            </label>
          </div>
        </>
      )}

      {/* S70 CI-1 — the Hook lab: panel-scored opener candidates + the
          retention beats + the title-promise check. Every score is a
          HEURISTIC (labeled); the panel PROPOSES — copy what earns its place,
          nothing auto-edits. */}
      <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-3">
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
            Hook lab <span className="normal-case tracking-normal opacity-70">— panel-scored openers (heuristic)</span>
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={hookBusy || Boolean(busy)}
            onClick={() => void runHookPanel()}
            className="border-white/15 bg-white/4 h-7 text-xs px-2.5"
            title="Generate 5 candidate openers from different formula families and panel-score them (deterministic anchor + LLM judge)"
          >
            {hookBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
            {hookPanel ? "Re-roll the panel" : "Generate hook panel"}
          </Button>
        </div>
        {hookPanel && (
          <div className="space-y-2">
            <div className="space-y-1.5">
              {hookPanel.candidates.map((c, i) => (
                <div
                  key={c.text}
                  className="flex items-start gap-2 rounded-lg border border-white/8 bg-black/20 px-2.5 py-1.5"
                >
                  <span
                    className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                      i === 0 ? "bg-emerald-500/15 text-emerald-300" : "bg-white/8 text-white/60"
                    }`}
                    title={c.score.notes.join(" · ")}
                  >
                    {c.panelScore}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-white/85 leading-snug">{c.text}</p>
                    <p className="text-xs text-white/40 mt-0.5">
                      {c.formula} · det {c.score.total}
                      {c.judgeScore !== undefined ? ` · judge ${c.judgeScore}` : ""}
                      {c.judgeVerdict ? ` — ${c.judgeVerdict}` : ""}
                    </p>
                  </div>
                  <button
                    onClick={() => void navigator.clipboard?.writeText(c.text)}
                    className="shrink-0 rounded px-1.5 py-0.5 text-xs text-white/50 hover:bg-white/10 hover:text-white/80"
                    title="Copy this opener"
                  >
                    Copy
                  </button>
                </div>
              ))}
            </div>
            <p className="text-xs text-white/40">
              {hookPanel.judged ? "LLM judge active" : "deterministic scores only (judge unavailable)"} · every score is a
              heuristic, never a predictor{hookPanel.candidates.length > 0 ? ` · winner: det 60% + judge 40% blend` : ""}
            </p>
            {hookPanel.beats.length > 0 && (
              <p className="text-xs text-white/40">
                Retention beats — {hookPanel.beats.map((b) => `scene ${b.at + 1} (${b.kind})`).join(" · ")}
              </p>
            )}
            <p
              className={`text-xs ${hookPanel.titlePromise.delivers ? "text-emerald-300/80" : "text-amber-300/80"}`}
            >
              {hookPanel.titlePromise.delivers
                ? "The opening delivers the title's promise."
                : `Title promise gap — the opening never says: ${hookPanel.titlePromise.missing.join(", ")}`}
            </p>
          </div>
        )}
      </div>

      {/* WB-P5 Phase 2 — the Opening studio: the deliberate plan, the
          structured review, and strategy-distinct candidates. The panel
          PROPOSES; the edited text is applied by the user's own click
          through the existing save paths. */}
      <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-3">
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
            Opening studio <span className="normal-case tracking-normal opacity-70">— the deliberate first impression (heuristic)</span>
          </p>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={openingBusy || Boolean(busy)}
              onClick={() => void loadOpeningReview()}
              className="border-white/15 bg-white/4 h-7 text-xs px-2.5"
              title="Re-check the current opening: the plan it followed, the cliché scan, the title promise, the spoken naturalness and the duration fit"
            >
              {openingBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
              Review
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={openingBusy || Boolean(busy)}
              onClick={() => void runOpeningCandidates()}
              className="border-white/15 bg-white/4 h-7 text-xs px-2.5"
              title="Generate 5 full opening candidates from different editorial strategies — reviewed and cliché-filtered before they reach you"
            >
              Candidates
            </Button>
          </div>
        </div>
        {openingData && (
          <div className="space-y-1.5">
            <p className="text-xs text-white/60">
              Planned strategy: <span className="text-white/85">{openingData.plan.label}</span>{" "}
              <span className="opacity-60">({openingData.plan.pickedBy})</span> · blocks:{" "}
              {openingData.plan.blocks.join(" → ")}
            </p>
            {openingData.review ? (
              <>
                <p
                  className={`text-xs font-medium ${
                    openingData.review.verdict === "strong"
                      ? "text-emerald-300/90"
                      : openingData.review.verdict === "needs-work"
                        ? "text-amber-300/90"
                        : "text-red-300/90"
                  }`}
                >
                  {openingData.review.verdict === "strong"
                    ? "Strong opening — passes the editorial checklist."
                    : openingData.review.verdict === "needs-work"
                      ? "Needs work — the checklist found:"
                      : "Weak opening — the checklist flags:"}
                </p>
                <ul className="text-xs text-white/50 list-disc list-inside space-y-0.5">
                  {openingData.review.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-xs text-white/40">No opening yet — generate the script first.</p>
            )}
          </div>
        )}
        {openingCandidates && openingCandidates.length > 0 && (
          <div className="mt-2.5 space-y-1.5">
            <p className="text-xs text-white/40">
              Candidates — each uses a different editorial strategy; edit before applying.
            </p>
            {openingCandidates.map((c, i) => (
              <div key={i} className="rounded-lg border border-white/8 bg-black/20 px-2.5 py-1.5 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold bg-white/8 text-white/70">
                    {c.panelScore}
                  </span>
                  <span className="shrink-0 rounded px-1.5 py-0.5 text-xs bg-emerald-500/10 text-emerald-200/80">
                    {c.strategy}
                  </span>
                  <span className="text-xs text-white/40 min-w-0 truncate" title={c.whyDistinct}>
                    {c.whyDistinct}
                  </span>
                </div>
                <textarea
                  value={openingEdits[i] ?? c.text}
                  onChange={(e) => setOpeningEdits((prev) => ({ ...prev, [i]: e.target.value }))}
                  rows={3}
                  className="w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-white/85 leading-snug resize-y"
                  aria-label={`Candidate opening ${i + 1} — editable`}
                />
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => void applyOpening(openingEdits[i] ?? c.text)}
                    className="rounded px-2 py-0.5 text-xs text-emerald-200/90 hover:bg-emerald-500/10"
                    title={
                      openingData?.mode === "story"
                        ? "Replace scene 1's narration with this edited opening (its voiceover invalidates per the usual laws)"
                        : "Replace the script draft's first paragraph with this edited opening (autosave persists it)"
                    }
                  >
                    Apply
                  </button>
                  <button
                    onClick={() => void navigator.clipboard?.writeText(openingEdits[i] ?? c.text)}
                    className="rounded px-1.5 py-0.5 text-xs text-white/50 hover:bg-white/10 hover:text-white/80"
                    title="Copy this opening"
                  >
                    Copy
                  </button>
                  <span className="text-xs text-white/30">
                    review: {c.review.verdict} · hook {c.review.hookScore?.total ?? "—"}/100
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ASR accuracy check (moved from the Package tab, T-4.4) — 2026-12
          density law: rides mt-4 like every section, no trailing void. */}
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium flex items-center gap-1.5">
            <ScanText className="h-3 w-3" /> Accuracy check
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={!video?.hasVoiceover || verifyRunning || Boolean(busy)}
            onClick={runVerify}
            className="border-white/15 bg-white/4 h-7 text-xs px-2.5"
            title={
              !video?.hasVoiceover
                ? "Generate the voiceover first"
                : "Transcribe the voiceover with ASR and match it against the script"
            }
          >
            {verifyRunning ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <ScanText className="h-3 w-3" />
            )}
            {verifyReport ? "Re-check" : "Run check"}
          </Button>
        </div>

        {!video?.hasVoiceover ? (
          <p className="text-sm text-muted-foreground">
            Generate the voiceover first — the check transcribes it back and
            compares it with the script to catch TTS glitches.
          </p>
        ) : verifyReport ? (
          <div className="rounded-xl border border-white/10 bg-white/3 p-3 space-y-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge
                className={clsx(
                  "border-none text-xs",
                  verifyReport.verdict === "excellent"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : verifyReport.verdict === "good"
                      ? "bg-sky-500/20 text-sky-300"
                      : "bg-red-500/20 text-red-300"
                )}
              >
                {verifyReport.verdict === "excellent"
                  ? "Excellent"
                  : verifyReport.verdict === "good"
                    ? "Good"
                    : "Needs review"}
              </Badge>
              <span className="text-sm font-semibold tabular-nums">
                {Math.round(verifyReport.similarity * 100)}% word match
              </span>
              <span className="text-xs text-muted-foreground">
                {verifyReport.scriptWords} script words → {verifyReport.transcriptWords} spoken
              </span>
              <span className="text-xs text-muted-foreground ml-auto">
                ran {timeAgo(verifyReport.ranAt)}
              </span>
            </div>

            {verifyReport.scenes && verifyReport.scenes.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {verifyReport.scenes.map((s) => (
                  <Badge
                    key={s.index}
                    variant="outline"
                    className={clsx(
                      "text-xs font-normal",
                      s.similarity >= 0.95
                        ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                        : s.similarity >= 0.85
                          ? "border-sky-500/25 bg-sky-500/10 text-sky-300"
                          : "border-red-500/25 bg-red-500/10 text-red-300"
                    )}
                  >
                    Scene {s.index}: {Math.round(s.similarity * 100)}%
                  </Badge>
                ))}
              </div>
            )}

            {verifyReport.missingWords.length > 0 && (
              <p className="text-xs text-muted-foreground">
                <span className="text-foreground/70">Missing:</span>{" "}
                {verifyReport.missingWords.join(", ")}
              </p>
            )}

            <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3 border-t border-white/8 pt-2 italic">
              “{verifyReport.transcriptPreview}…”
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Run an ASR check to prove the spoken audio matches the script —
            {isStory ? " verified scene by scene" : " verified word by word"}.
          </p>
        )}
      </div>
    </>
  );

  const footer = (
    // 2026-12 density law — the action bar rides mt-4 under the inventory.
    <div className="mt-4 flex flex-row flex-wrap gap-2 sm:justify-between">
      <div className="flex flex-wrap gap-2">
        {!video.script && (
          <Button
            variant="outline"
            size="sm"
            disabled={Boolean(busy)}
            onClick={regenScript}
            className="border-white/15 bg-white/4"
            title={`Write the script from “${video.topic}” — the last generation failed or never ran`}
          >
            {busy === "script" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            {busy === "script" ? "Writing…" : "Generate script"}
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={Boolean(busy) || !video.script}
          onClick={() => runStage("voiceover")}
          className="border-white/15 bg-white/4"
          title={
            video.voiceSource === "custom"
              ? "Replace the attached custom audio with built-in TTS narration"
              : "Regenerate the TTS voiceover with the current voice + speed"
          }
        >
          {busy === "voiceover" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Mic className="h-3.5 w-3.5" />
          )}
          {video.voiceSource === "custom"
            ? "Switch to AI voice"
            : video.hasVoiceover
              ? "Re-render voice"
              : "Generate voice"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={Boolean(busy) || !video.title}
          onClick={() => runStage("thumbnail")}
          className="border-white/15 bg-white/4"
        >
          {busy === "thumbnail" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ImageIcon className="h-3.5 w-3.5" />
          )}
          {video.hasThumbnail ? "Re-paint thumbnail" : "Generate thumbnail"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={Boolean(busy)}
          onClick={sendToCalendar}
          className="border-white/15 bg-white/4"
          title="Schedule this video on the publishing calendar"
        >
          <CalendarPlus className="h-3.5 w-3.5" />
          Schedule
        </Button>
        <Button
          variant="outline"
          size="sm"
          asChild
          disabled={Boolean(busy) || Boolean(video.qcGate?.blocked && !video.qcGate?.overridden)}
          className="border-white/15 bg-white/4"
          title={
            video.qcGate?.blocked && !video.qcGate?.overridden
              ? "Export on hold — blocking QC finding(s). Fix and re-run QC, or accept the findings in the QC card."
              : video.hasVoiceover || video.hasThumbnail || video.script
                ? "Download script, metadata, voiceover, storyboard and video as a ZIP"
                : "Run the pipeline first — nothing to export yet"
          }
        >
          <a href={`/api/videos/${video.id}/export`} download>
            <Download className="h-3.5 w-3.5" />
            Export
          </a>
        </Button>
      </div>
      {/* S17 — the ship. The two fossil buttons are gone: "Upload to YouTube"
          fired /upload (a route that never existed — a guaranteed 404) and
          "Publish" PATCHed status:"published" while a toast claimed "added to
          the upload queue" (no queue, no upload — the PATCH gate now refuses
          the write). The REAL machinery — POST /publish → the durable upload
          job — gets a review-then-post panel below: the house law is that
          publishing is a SINGLE POST the user clicks after reviewing channel,
          title, description, tags, privacy and schedule. Applies to BOTH
          formats (any render that produced final.mp4 can ship). */}
      <div className="flex flex-wrap gap-2">
        {video.youtubeUrl ? (
          <Button
            size="sm"
            variant="outline"
            asChild
            className="bg-red-500/15 text-red-200 border-red-500/30 hover:bg-red-500/25 font-medium"
            title={video.youtubeUrl}
          >
            <a href={video.youtubeUrl} target="_blank" rel="noreferrer">
              <Youtube className="h-3.5 w-3.5" />
              Live on YouTube
              <ExternalLink className="h-3 w-3 opacity-60" />
            </a>
          </Button>
        ) : (
          <Button
            size="sm"
            disabled={Boolean(busy) || pubBusy || !video.hasVideo || !ytStatus?.connected}
            onClick={() => void openPublishPanel()}
            className="bg-brand-gradient hover:opacity-90 font-medium"
            title={
              !video.hasVideo
                ? "Render the video first — the upload ships final.mp4"
                : !ytStatus?.connected
                  ? "Connect a YouTube channel in Settings → Channel first"
                  : "Review title, description, tags, privacy and schedule — then ship final.mp4 to your channel"
            }
          >
            {pubBusy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {pubProgress ?? "Uploading…"}
              </>
            ) : (
              <>
                <Youtube className="h-3.5 w-3.5" />
                Publish to YouTube
              </>
            )}
          </Button>
        )}
        {video.status === "published" && (
          <Badge className="bg-primary/15 text-red-300 border border-primary/25 hover:bg-primary/15">
            Published
          </Badge>
        )}
        <Button
          variant="ghost"
          size="sm"
          disabled={Boolean(busy)}
          onClick={handleDelete}
          className="text-red-300 hover:text-red-200 hover:bg-red-500/10"
        >
          {busy === "delete" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
          Delete
        </Button>
      </div>
      {/* S17 — the review-then-post panel. Every field is REVIEWED here; the
          single POST carries exactly what this panel showed. The thumbnail
          note states what the job ships (the promoted primary, or nothing). */}
      {pubOpen && (
        <div className="mb-1 rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Youtube className="h-3.5 w-3.5 shrink-0 text-red-400" />
            Shipping to{" "}
            <span className="text-foreground/85 font-medium">{ytStatus?.channelTitle ?? "your channel"}</span>
            {video.hasThumbnail ? " — the promoted thumbnail ships with it" : " — no thumbnail generated yet, YouTube picks a frame"}
          </p>
          <Input
            value={pubTitle}
            onChange={(e) => setPubTitle(e.target.value)}
            placeholder="Video title (required, up to 100 characters)"
            maxLength={100}
            disabled={pubBusy}
            aria-label="Video title"
          />
          {/* S70 CI-2 — the pairing lint badge: title + thumbnail linted as
              ONE unit (truncation, duplication, vagueness; VLM lookability
              when a thumbnail stands). Proposes — it never blocks the ship. */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={lintBusy || pubBusy || !pubTitle.trim()}
              onClick={() => void runPackagingLint()}
              className="border-white/15 bg-white/4 h-7 text-xs px-2.5"
              title="Lint the title + thumbnail as one pairing — every score is a heuristic"
            >
              {lintBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
              Lint the pairing
            </Button>
            {packLint && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums border ${
                  packLint.score >= 80
                    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/25"
                    : packLint.score >= 50
                      ? "bg-amber-500/10 text-amber-300 border-amber-500/25"
                      : "bg-red-500/10 text-red-300 border-red-500/25"
                }`}
                title="A heuristic — never a predicted CTR"
              >
                pairing {packLint.score}/100 · heuristic
              </span>
            )}
          </div>
          {packLint && (
            <ul className="space-y-1 text-xs leading-snug">
              {packLint.checks
                .filter((c) => c.severity !== "ok")
                .map((c) => (
                  <li
                    key={c.id}
                    className={
                      c.severity === "error" ? "text-red-300/90" : "text-amber-300/90"
                    }
                  >
                    {c.severity === "error" ? "✕" : "△"} {c.message}
                  </li>
                ))}
              {packLint.checks.every((c) => c.severity === "ok") && (
                <li className="text-emerald-300/80">
                  ✓ the pairing passes every deterministic check
                  {packLint.vlmJudged ? " + the VLM lookability pass" : ""}
                </li>
              )}
            </ul>
          )}
          <Textarea
            value={pubDesc}
            onChange={(e) => setPubDesc(e.target.value)}
            placeholder="YouTube description (up to ~5000 characters)"
            maxLength={4900}
            rows={3}
            disabled={pubBusy}
            aria-label="YouTube description"
          />
          <Input
            value={pubTags}
            onChange={(e) => setPubTags(e.target.value)}
            placeholder="Tags, comma, separated (up to 30)"
            disabled={pubBusy}
            aria-label="Tags"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Select value={pubPrivacy} onValueChange={setPubPrivacy} disabled={pubBusy}>
              <SelectTrigger className="h-8 w-[150px] text-xs" aria-label="Privacy">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="public">Public</SelectItem>
                <SelectItem value="unlisted">Unlisted</SelectItem>
                <SelectItem value="private">Private</SelectItem>
              </SelectContent>
            </Select>
            <Input
              type="datetime-local"
              value={pubAt}
              onChange={(e) => setPubAt(e.target.value)}
              disabled={pubBusy}
              className="h-8 w-[230px] text-xs"
              aria-label="Schedule (optional)"
              title="Leave empty to publish immediately — pick a time to schedule the release on YouTube"
            />
          </div>
          {/* S40 — the ship gate reaches the publish surface with the same
              policy: a hold here names its blockers and points at the two
              ways through (fix + re-run QC, or the recorded acceptance). */}
          {video.qcGate?.blocked && !video.qcGate.overridden && (
            <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
              Publish on hold — {video.qcGate.missingReport
                ? "no QC report stands behind this render (re-run QC first)"
                : `${video.qcGate.blockers.length} blocking QC finding${video.qcGate.blockers.length === 1 ? "" : "s"} (${video.qcGate.blockers.map((b) => b.label).join("; ")})`}
              . Fix and re-run QC, or accept the findings in the QC card to publish.
            </p>
          )}
          <div className="flex items-center gap-2 pt-1">
            <Button
              size="sm"
              onClick={() => void publishVideo()}
              disabled={pubBusy || !pubTitle.trim() || Boolean(video.qcGate?.blocked && !video.qcGate?.overridden)}
              className="bg-brand-gradient hover:opacity-90 text-white font-semibold"
            >
              {pubBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
              {pubAt ? "Schedule the upload" : "Publish now"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setPubOpen(false)} disabled={pubBusy}>
              Cancel
            </Button>
            {pubBusy && pubProgress && (
              <span className="text-xs text-muted-foreground">{pubProgress}</span>
            )}
          </div>
        </div>
      )}

      {/* S72 CI-4 — Retention Intelligence: the drop-off findings attached
          to the row. PROPSES — every finding shows its evidence (the cliff,
          the scene, the words on screen) and waits for the human; the
          findings are labeled a heuristic, never a verdict. */}
      {video.youtubeUrl && (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
              Retention findings{" "}
              <span className="normal-case tracking-normal opacity-70">— drop-off moments mapped to scenes (heuristic)</span>
            </p>
            <Button
              variant="outline"
              size="sm"
              disabled={retBusy}
              onClick={() => void syncRetention()}
              className="border-white/15 bg-white/4 h-7 text-xs px-2.5"
              title="Pull the audience retention curve (YouTube Analytics) and map the cliffs to this video's scenes"
            >
              {retBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
              {retention ? "Re-sync retention" : "Sync retention"}
            </Button>
          </div>
          {retention && (
            <>
              <p className="text-xs text-white/40">
                avg watch ratio {Math.round(retention.averageWatchRatio * 100)}% · synced{" "}
                {new Date(retention.fetchedAt).toLocaleString()} · a heuristic, never a verdict
              </p>
              {retention.drops.length === 0 ? (
                <p className="text-xs text-emerald-300/80">
                  ✓ no cliff above the noise threshold — the audience holds steady
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {retention.drops.map((d, i) => (
                    <li key={i} className="rounded-lg border border-white/8 bg-black/20 px-2.5 py-1.5">
                      <p className="text-xs text-amber-200/90 leading-snug">
                        {d.atSec.toFixed(0)}s ·{" "}
                        {d.sceneIndex != null
                          ? `${d.atSceneBoundary ? "scene boundary" : "mid-scene"} ${d.sceneIndex}`
                          : "classic script"}{" "}
                        · −{Math.round(d.magnitude * 100)}% of remaining viewers
                      </p>
                      {d.narrationExcerpt && (
                        <p className="text-xs text-white/40 mt-0.5 italic">“{d.narrationExcerpt}…”</p>
                      )}
                      <p className="text-xs text-white/70 mt-0.5">{d.suggestion}</p>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );

  // ---------- B3 workspace areas ----------
  // Inspector = the Package tab's inventory (voice, engagement kit, A/B lab)
  // plus the ship actions that used to live in the dialog footer. Canvas =
  // the scene rail + SceneStudioPanel inline — the B3 per-scene surface; the
  // nested dialog died with the dialog chrome.
  const workflowLane = generationLane(video.lane, video.format, renderMode, !!video.characterId);
  const workflowArea = !isStory && activeTab !== "inspector" ? "director" : activeTab;
  const studioLabel = {
    classic: "Script", story: "Storyboard", character: "Cast and shots", slides: "Slide deck",
    whiteboard: "Drawing studio", graphics2d: "Motion studio", advertisement: "Campaign", podcast: "Episode",
  }[workflowLane];
  const areaTabs = AREA_TABS.map(tab => tab.value === "storyboard" ? { ...tab, label: studioLabel } : tab);
  const inspectorArea = (
    <>
      {packageTab}
      {footer}
    </>
  );

  // The Storyboard center content — owned by the peer studios in their lanes
  // (S67 whiteboard / S123 graphics), the scene grid otherwise. ONE const so
  // the wide pro layout and the narrow stacked tabs share a single
  // definition (only one branch renders at a time).
  const storyboardArea = renderMode === "whiteboard" ? (
    /* S67 — the Whiteboard Studio owns this area in whiteboard
       mode: scaffold → scrub/play (the frame-plan seam) →
       render. The scene grid / Director card return for every
       other mode. */
    /* M1 slice — the production workflow shell rides ABOVE the
       studio: one panel, eight sections, additive state (videos
       without a workflow see the same studio as before). */
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <WhiteboardWorkflowPanel
        videoId={video.id}
        initialScript={video.script ?? ""}
        initialTopic={video.topic ?? ""}
        onChanged={() => {
          void refreshVideo(video.id);
          bumpRefresh();
        }}
      />
      <div className="min-h-0 flex-1">
        <WhiteboardStudio
          key={video.id}
          onDirtyChange={reportEditorChange}
          videoId={video.id}
          hasVideo={video.hasVideo}
          onRenderQueued={() => {
            void refreshVideo(video.id);
            bumpRefresh();
          }}
        />
      </div>
    </div>
  ) : renderMode === "graphics" ? (
    /* S123 (G1) — the Graphics Studio owns this area in
       graphics mode: scaffold → scrub/play the WHOLE doc
       through the frame-truth seam → labelled drafts →
       render. The same peer-engine law as the whiteboard.
       S4 — the ADVERTISEMENT lane rides the same renderMode
       (the shared-execution law): its OWN peer studio mounts
       by the persisted lane column (ADR 0004 identity), and
       the graphics studio stays the surface for graphics2d. */
    video.lane === "advertisement" ? (
      <AdvertisementStudio
        key={video.id}
        onDirtyChange={reportEditorChange}
        videoId={video.id}
        hasVideo={video.hasVideo}
        onOpenAudio={() => changeTab("inspector")}
        onPlanQueued={() => {
          void refreshVideo(video.id);
          bumpRefresh();
        }}
      />
    ) : video.lane === "podcast" ? (
      /* S5 — the podcast lane's own peer studio (the same persisted-lane
         identity law the ad studio rides). */
      <PodcastStudio
        key={video.id}
        onDirtyChange={reportEditorChange}
        videoId={video.id}
        hasVideo={video.hasVideo}
        onOpenAudio={() => changeTab("inspector")}
        onPlanQueued={() => {
          void refreshVideo(video.id);
          bumpRefresh();
        }}
      />
    ) : (
      <GraphicsStudio
        key={video.id}
        onDirtyChange={reportEditorChange}
        videoId={video.id}
        hasVideo={video.hasVideo}
        onRenderQueued={() => {
          void refreshVideo(video.id);
          bumpRefresh();
        }}
      />
    )
  ) : (
    storyboardTab
  );

  // The Canvas edits the picked scene; a vanished index (regenerated board)
  // falls back to the first scene so the surface never goes stale.
  const canvasSceneObj =
    scenes.find((s) => s.index === canvasScene) ?? scenes[0] ?? null;

  const canvasArea = (
    <div className="space-y-4">
      {/* Scene rail — one thumbnail per scene, the picked take highlighted */}
      <div
        className="tf-scroll tf-fade-x flex gap-2 overflow-x-auto pb-1 -mx-1 px-1"
        role="group"
        aria-label="Scene picker"
      >
        {scenes.map((s) => (
          <button
            key={s.index}
            type="button"
            onClick={() => setCanvasScene(s.index)}
            aria-current={canvasSceneObj?.index === s.index ? "true" : undefined}
            title={`Scene ${s.index} — ${s.title}`}
            className={clsx(
              "relative w-40 shrink-0 overflow-hidden rounded-xl border text-left transition-all tf-focusable",
              canvasSceneObj?.index === s.index
                ? "border-primary/60 glow-brand-soft"
                : "border-white/10 hover:border-white/30"
            )}
          >
            {s.imageUrl ? (
              <img
                src={s.imageUrl}
                alt={`Scene ${s.index} art`}
                className="w-full aspect-video object-cover"
              />
            ) : (
              <div className="w-full aspect-video bg-white/4 flex items-center justify-center">
                <span className="text-xs text-muted-foreground">no art yet</span>
              </div>
            )}
            <span className="absolute top-1.5 left-1.5 rounded bg-black/70 px-1.5 text-xs text-white">
              {s.index}
            </span>
            {(busy === `scene-${s.index}` || s.generating) && (
              <span className="absolute inset-0 grid place-items-center bg-black/50">
                <Loader2 className="h-4 w-4 animate-spin text-white" />
              </span>
            )}
          </button>
        ))}
      </div>

      {renderMode === "whiteboard" || renderMode === "graphics" ? (
        <div className="rounded-xl border border-white/10 bg-white/3 px-4 py-6 text-center space-y-2">
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            {renderMode === "whiteboard"
              ? "The Whiteboard Studio owns scene editing for this format — compose, scrub and revise scenes there."
              : "The Graphics Studio owns scene editing for this format — compose, scrub and revise scenes there."}
          </p>
          <Button
            size="sm"
            variant="outline"
            className="border-white/15 bg-white/4"
            onClick={() => changeTab("storyboard")}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Open the {renderMode === "whiteboard" ? "Whiteboard" : "Graphics"} Studio
          </Button>
        </div>
      ) : scenes.length === 0 ? (
        // 2026-12 density law — the empty state hugs its message (py-5).
        <div className="rounded-xl border border-dashed border-white/12 bg-white/3 px-4 py-5 text-center">
          <p className="text-sm text-muted-foreground">
            No scenes yet — write the scene script in the Director area first.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="border-white/15 bg-white/4 mt-3"
            onClick={() => changeTab("director")}
          >
            <Wand2 className="h-3.5 w-3.5" />
            Open the Director area
          </Button>
        </div>
      ) : canvasSceneObj ? (
        <SceneStudioPanel
          videoId={video.id}
          scene={canvasSceneObj}
          onUpdated={() => {
            void reloadScenes(video.id);
            if (renderMode === "slides") void reloadSlides(video.id);
            bumpRefresh();
          }}
          renderMode={renderMode}
          slide={slides?.find((sl) => sl.index === canvasSceneObj.index) ?? null}
          slideBusy={busy === `slide-${canvasSceneObj.index}`}
          onRerollSlide={() => {
            const scene = scenes.find((s) => s.index === canvasSceneObj.index);
            if (scene) void rerollSlide(scene.index, scene.title);
          }}
        />
      ) : null}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Workspace header — the project's identity + the way back to Projects */}
      <div className="flex items-start gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() => { if (canLeaveEditor()) onClose(); }}
          className="border-white/15 bg-white/4 shrink-0"
          aria-label="Back to Projects"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Projects</span>
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <StatusBadge status={video.status} />
            <Badge variant="outline" className="border-white/15 bg-white/5 text-muted-foreground">
              {video.niche}
            </Badge>
            {video.characterName && (
              <Badge className="bg-primary/15 text-cyan-200 border border-primary/25 gap-1">
                <UserRound className="h-3 w-3" />
                {video.characterName}
              </Badge>
            )}
            {isStory && (
              <Badge variant="outline" className="border-sky-500/25 bg-sky-500/10 text-sky-200 gap-1">
                <Clapperboard className="h-3 w-3" />
                Scene story · {video.sceneCount} scenes
              </Badge>
            )}
            {isStory && video.hasVideo && (
              <Badge variant="outline" className="border-emerald-500/25 bg-emerald-500/10 text-emerald-200">
                MP4 · {formatDuration(video.videoDuration)}
              </Badge>
            )}
            {video.hasShort && (
              <Badge variant="outline" className="border-sky-500/25 bg-sky-500/10 text-sky-200 gap-1">
                <Smartphone className="h-3 w-3" />
                Short · {formatDuration(video.shortDuration)}
              </Badge>
            )}
            {video.youtubeUrl && (
              <Badge variant="outline" className="border-red-500/30 bg-red-500/12 text-red-200 gap-1">
                <Youtube className="h-3 w-3" />
                <a href={video.youtubeUrl} target="_blank" rel="noreferrer" className="hover:underline">
                  Live on YouTube
                </a>
              </Badge>
            )}
            {/* UI/UX plan §5 — render status is a header-level fact, not a
                buried panel line: while the longest operation runs, its label
                and progress are visible from the top of EVERY area. Details
                stay on the progress strip below the board (no duplicates). */}
            {(busy === "render" || busy === "preview") && renderLabel && (
              <Badge className="border border-sky-500/25 bg-sky-500/10 text-sky-200 gap-1" title={renderLabel}>
                <Loader2 className="h-3 w-3 animate-spin" />
                {renderLabel}
                {renderProgress && (
                  <span className="tf-num">
                    {renderProgress.current}/{renderProgress.total}
                  </span>
                )}
                {renderProgress && renderProgress.elapsedSec > 0 && (
                  <span className="tf-num text-sky-200/70">
                    · {formatDuration(renderProgress.elapsedSec)} elapsed
                  </span>
                )}
              </Badge>
            )}
            <span className="text-xs text-muted-foreground">{timeAgo(video.createdAt)}</span>
          </div>
          {/* UI/UX plan §5 — the title is editable in place: pencil opens the
              field, Enter commits (PATCH), Escape cancels. The server's
              response is the truth; the toast confirms only after refresh. */}
          <div className="flex items-center gap-1.5 mt-1.5">
            {titleEditing ? (
              <input
                value={titleDraft}
                autoFocus
                maxLength={120}
                disabled={titleSaving}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !titleSaving) void saveTitle();
                  if (e.key === "Escape" && !titleSaving) setTitleEditing(false);
                }}
                aria-label="Project title"
                className="text-lg leading-snug font-semibold tracking-tight bg-white/6 border border-white/15 rounded-lg px-2 py-1 max-w-full flex-1 min-w-0 outline-none focus-visible:border-primary/60"
              />
            ) : (
              <h2 className="text-lg leading-snug font-semibold tracking-tight truncate">
                {video.title ?? video.topic}
              </h2>
            )}
            <button
              type="button"
              onClick={() => {
                if (titleEditing) {
                  if (!titleSaving) void saveTitle();
                } else {
                  setTitleDraft(video.title ?? video.topic ?? "");
                  setTitleEditing(true);
                }
              }}
              disabled={titleSaving}
              aria-label={titleEditing ? "Save title" : "Edit title"}
              title={titleEditing ? "Save (Enter — Esc cancels)" : "Rename this project"}
              className="tf-focusable shrink-0 h-7 w-7 grid place-items-center rounded-md text-muted-foreground hover:text-foreground hover:bg-white/8 transition-colors"
            >
              {titleSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : titleEditing ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Pencil className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {video.wordCount ?? 0} words ·{" "}
            {LENGTHS.find((l) => l.id === video.length)?.label ?? video.length} ·{" "}
            {video.voiceSource === "custom"
              ? `Custom voice — ${video.voiceLabel ?? "own audio"}`
              : VOICES.find((v) => v.id === video.voice)?.label ?? video.voice}
            {video.channelName ? ` · ${video.channelName}` : ""}
          </p>
        </div>
        {video.hasThumbnail && (
          <img
            src={`/api/videos/${video.id}/thumbnail`}
            alt={`Thumbnail for ${video.title ?? video.topic}`}
            className="w-36 sm:w-44 aspect-video object-cover rounded-xl border border-white/10 shrink-0 hidden sm:block"
          />
        )}
      </div>

      {video.error && !renderLabel && (
        <p className="text-xs text-red-300 bg-red-500/8 border border-red-500/20 rounded-lg px-3 py-2">
          {video.error}
        </p>
      )}

      {/* S91 — the living production board: stages, checkpoints, costs,
          history — one glance at where the project stands (the visible
          approval line: every stage the human has driven stays on record).
          UI/UX plan §5 — the stage chips live on the area tabs now (the nav
          spine carries their state dots); this card keeps the detail half:
          attention chips, checkpoints, costs, history. The board data comes
          from the ONE poll above — no second fetch. */}
      <nav aria-label="Production workflow" className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/3 p-3">
        <span className="mr-1 text-xs font-semibold">{LANE_UI_META[workflowLane].title}</span>
        {generationFlows[workflowLane].map(([destination, label], i) => (
          <button key={label} type="button" onClick={() => changeTab(destination)}
            aria-pressed={workflowArea === destination}
            className="tf-focusable rounded-lg border border-white/10 px-2.5 py-2 text-xs hover:bg-white/10 aria-pressed:border-primary/50 aria-pressed:bg-primary/10">
            <span className="text-primary">{i + 1}. </span>{label}
          </button>
        ))}
      </nav>
      <ProductionBoard
        videoId={video.id}
        data={board}
        hideStages
        onStageClick={(stage) =>
          changeTab(
            stage === "script"
              ? "director"
              : stage === "storyboard"
                ? "storyboard"
                : stage === "render"
                  ? "timeline"
                  : /* voiceover + publish live in the Inspector area */
                    "inspector"
          )
        }
      />

      {/* R2 GUI pass — render progress under the board: the longest operation
          in the product gets a real bar visible from every area tab, not a
          12px line buried in the Render panel. */}
      {(busy === "render" || busy === "preview") && (
        <div
          className="mt-2 rounded-xl border border-primary/25 bg-primary/8 px-3 py-2.5 space-y-1.5"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-primary/90 flex items-center gap-1.5 font-medium">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {renderLabel ?? "Rendering…"}
            </p>
            {renderProgress && (
              <span className="text-xs text-primary/80 tf-num shrink-0">
                {renderProgress.current}/{renderProgress.total}
                {renderProgress.elapsedSec > 0
                  ? ` · ${formatDuration(renderProgress.elapsedSec)} elapsed`
                  : ""}
              </span>
            )}
          </div>
          {renderProgress && (
            <Progress
              value={(renderProgress.current / Math.max(1, renderProgress.total)) * 100}
              className="h-1.5 bg-white/8"
            />
          )}
        </div>
      )}

      {isStory ? (
        isWide ? (
          /* B4-1 — the professional editing layout: the work area, the
             Inspector rail and the Timeline strip are SIMULTANEOUS and
             resizable. The strip keeps the Radix tab semantics — the S86
             jumps and the e2e selectors ride the same triggers. Selecting
             Inspector focuses it full-width (the rail hides for that
             value — never two mounted Inspector instances). */
          <div className="mt-4 space-y-3">
            <Tabs value={activeTab} onValueChange={changeTab}>
              <TabsList className="flex w-full overflow-x-auto tf-scroll-bar bg-white/5 sm:grid sm:grid-cols-5">
                {areaTabs.map((t) => {
                  const stageState = stageStateForArea(board, t.value);
                  return (
                    <TabsTrigger
                      key={t.value}
                      value={t.value}
                      title={stageState ? `${t.label} — ${stageState}` : undefined}
                      className="flex-1 shrink-0 min-w-[88px] sm:min-w-0 px-3 data-[state=active]:bg-white/10 text-xs sm:text-xs"
                    >
                      <span className="flex items-center justify-center gap-1.5">
                        <t.icon className="h-3.5 w-3.5 shrink-0" />
                        {t.label}
                        {/* The nav spine's progress dot — the pipeline stage
                            this area owns, as its production state (UI/UX plan
                            §5: ONE compact progress strip). */}
                        {stageState && (
                          <span
                            aria-hidden
                            className={`h-1.5 w-1.5 rounded-full shrink-0 ${BOARD_STAGE_DOT[stageState]}`}
                          />
                        )}
                      </span>
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </Tabs>
            {/* 2026-11 law — every area owns its page: ONE resizable work
                surface, no strip under anything. Director / Storyboard /
                Canvas fill the center with the Inspector rail riding beside
                them; the Timeline page hosts the WORKBENCH — the studio and
                the Render & Ship deck side by side INSIDE the center (the
                rail steps aside there); Inspector fills the whole width. */}
            <ResizablePanelGroup
              direction="horizontal"
              className="mt-3 h-[calc(100vh-15rem)] min-h-[480px]"
            >
              <ResizablePanel
                defaultSize={
                  activeTab === "inspector" || activeTab === "timeline"
                    ? "100"
                    : "70"
                }
                minSize="40"
                id="ws-center"
                className="h-full overflow-y-auto tf-scroll-bar pr-1"
              >
                {activeTab === "director"
                  ? scriptTab
                  : activeTab === "storyboard"
                    ? storyboardArea
                    : activeTab === "canvas"
                      ? canvasArea
                      : activeTab === "inspector"
                        ? inspectorArea
                        : activeTab === "timeline"
                          ? timelineWorkbench
                          : renderShipPanel}
              </ResizablePanel>
              {activeTab !== "inspector" && activeTab !== "timeline" && (
                <ResizableHandle withHandle />
              )}
              {activeTab !== "inspector" && activeTab !== "timeline" && (
                <ResizablePanel
                  defaultSize="30"
                  minSize="16"
                  id="ws-inspector"
                  className="h-full overflow-y-auto tf-scroll-bar pl-1"
                >
                  {/* The Inspector is one page away on every other page —
                      never two mounted instances. */}
                  {inspectorArea}
                </ResizablePanel>
              )}
            </ResizablePanelGroup>
          </div>
        ) : (
          /* <1024px — the B3 stacked tabs, unchanged (mobile law). */
          <Tabs value={activeTab} onValueChange={changeTab}>
            <TabsList className="flex w-full overflow-x-auto tf-scroll-bar bg-white/5 sm:grid sm:grid-cols-5">
              {areaTabs.map((t) => {
                const stageState = stageStateForArea(board, t.value);
                return (
                  <TabsTrigger
                    key={t.value}
                    value={t.value}
                    title={stageState ? `${t.label} — ${stageState}` : undefined}
                    className="flex-1 shrink-0 min-w-[88px] sm:min-w-0 px-3 data-[state=active]:bg-white/10 text-xs sm:text-xs"
                  >
                    <span className="flex items-center justify-center gap-1.5">
                      <t.icon className="h-3.5 w-3.5 shrink-0" />
                      {t.label}
                      {/* Same progress dot as the wide layout — the stage
                          state rides the nav spine on every breakpoint. */}
                      {stageState && (
                        <span
                          aria-hidden
                          className={`h-1.5 w-1.5 rounded-full shrink-0 ${BOARD_STAGE_DOT[stageState]}`}
                        />
                      )}
                    </span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
            <TabsContent value="director" className="mt-4">
              {scriptTab}
            </TabsContent>
            <TabsContent value="storyboard" className="mt-4">
              {storyboardArea}
            </TabsContent>
            <TabsContent value="canvas" className="mt-4">
              {canvasArea}
            </TabsContent>
            <TabsContent value="timeline" className="mt-4">
              {videoTab}
            </TabsContent>
            <TabsContent value="inspector" className="mt-4">
              {inspectorArea}
            </TabsContent>
          </Tabs>
        )
      ) : (
        <Tabs value={workflowArea} onValueChange={changeTab}>
          <TabsList className="grid grid-cols-2 bg-white/5">
            <TabsTrigger value="director" className="data-[state=active]:bg-white/10 text-xs">
              Director
            </TabsTrigger>
            <TabsTrigger value="inspector" className="data-[state=active]:bg-white/10 text-xs">
              Inspector
            </TabsTrigger>
          </TabsList>
          <TabsContent value="director" className="mt-4">
            {scriptTab}
          </TabsContent>
          <TabsContent value="inspector" className="mt-4">
            {inspectorArea}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// SceneScriptCard (Stage 4a, T-4.4) — one scene's editable script beat.
//
// Narration autosaves (debounced 800ms) through PATCH /scenes; a narration
// change invalidates the stale voiceover server-side and the dialog refreshes
// the video DTO when that happens. Caption edits are text-only (never
// invalidate). The card also shows the beat's structure role, mood hue and
// spoken-length estimate so the script reads as a timeline, not a wall of text.
// ---------------------------------------------------------------------------

/** Standard narration pace ≈ 156 wpm at 1.0x — the estimate the Script tab
 *  shows per scene (actual timing comes from the TTS render itself). */
function sceneEstSeconds(narration: string, wordsPerSecond: number): number {
  const words = narration.split(/\s+/).filter(Boolean).length;
  return words / wordsPerSecond;
}

function SceneScriptCard({
  scene,
  wordsPerSecond,
  structure,
  moodHue,
  disabled,
  onSave,
}: {
  scene: SceneDTO;
  wordsPerSecond: number;
  structure: { label: string; cls: string };
  moodHue: number;
  disabled: boolean;
  onSave: (index: number, patch: { narration?: string; caption?: string }) => Promise<boolean>;
}) {
  const [narration, setNarration] = useState(scene.narration);
  const [caption, setCaption] = useState(scene.caption);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  // The last SERVER-synced text — state for render-time comparisons, ref
  // mirror for effect/handler-time reads (never read refs during render).
  const [synced, setSynced] = useState({ narration: scene.narration, caption: scene.caption });
  const syncedRef = useRef(synced);

  // Re-sync when the scene changes on the server (regeneration / re-audit).
  useEffect(() => {
    if (scene.narration !== syncedRef.current.narration || scene.caption !== syncedRef.current.caption) {
      syncedRef.current = { narration: scene.narration, caption: scene.caption };
      setSynced({ narration: scene.narration, caption: scene.caption });
      setNarration(scene.narration);
      setCaption(scene.caption);
      setSaveState("idle");
    }
  }, [scene.narration, scene.caption]);

  // Debounced autosave — one PATCH per field that actually changed.
  useEffect(() => {
    const nDirty = narration !== syncedRef.current.narration;
    const cDirty = caption !== syncedRef.current.caption;
    if (!nDirty && !cDirty) return;
    setSaveState("saving");
    const t = setTimeout(async () => {
      const patch: { narration?: string; caption?: string } = {};
      if (nDirty) patch.narration = narration;
      if (cDirty) patch.caption = caption;
      const ok = await onSave(scene.index, patch);
      if (ok) {
        syncedRef.current = { narration, caption };
        setSynced({ narration, caption });
        setSaveState("saved");
      } else {
        setSaveState("error");
      }
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [narration, caption]);

  const words = narration.split(/\s+/).filter(Boolean).length;

  return (
    <div id={`scene-card-${scene.index}`} className="tf-card p-3.5 scroll-mt-4">
      <div className="flex items-center gap-2 flex-wrap mb-2">
        <span className="text-xs font-semibold text-white/85">Scene {scene.index}</span>
        <span className="text-xs text-white/50 truncate flex-1 min-w-0">{scene.title}</span>
        <Badge
          variant="outline"
          className={`text-xs font-normal border-none ${
            structure.label === "Hook"
              ? "bg-red-500/15 text-red-300"
              : structure.label === "Context"
                ? "bg-sky-500/15 text-sky-300"
                : structure.label === "Escalation"
                  ? "bg-amber-500/15 text-amber-300"
                  : "bg-emerald-500/15 text-emerald-300"
          }`}
        >
          {structure.label}
        </Badge>
        {scene.hostInScene && (
          <Badge variant="outline" className="text-xs font-normal border-white/15 bg-white/5 text-white/70">
            Host
          </Badge>
        )}
        {scene.rehook && (
          <Badge variant="outline" className="text-xs font-normal border-amber-400/30 bg-amber-400/10 text-amber-300">
            Rehook
          </Badge>
        )}
        <span
          className="h-2 w-2 rounded-full shrink-0"
          title={scene.mood || "unspecified mood"}
          style={{ background: `hsl(${moodHue} 55% 55%)` }}
        />
        <span className="tf-num text-xs text-muted-foreground ml-auto">
          {words}w · ≈ {Math.round(sceneEstSeconds(narration, wordsPerSecond))}s
        </span>
        <span
          className={
            saveState === "saving"
              ? "text-xs text-amber-300"
              : saveState === "saved"
                ? "text-xs text-emerald-300"
                : saveState === "error"
                  ? "text-xs text-red-300"
                  : "text-xs text-transparent"
          }
          aria-live="polite"
        >
          {saveState === "saving" ? "saving…" : saveState === "saved" ? "saved ✓" : saveState === "error" ? "save failed" : "·"}
        </span>
      </div>
      <Textarea
        value={narration}
        onChange={(e) => setNarration(e.target.value)}
        disabled={disabled}
        maxLength={3000}
        rows={Math.max(2, Math.min(6, Math.ceil(narration.length / 90)))}
        aria-label={`Narration for scene ${scene.index}`}
        className="bg-white/5 text-[13px] leading-relaxed resize-y"
      />
      <div className="flex items-center gap-2 mt-2">
        <span className="text-xs text-muted-foreground shrink-0">Caption</span>
        <Input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          disabled={disabled}
          maxLength={60}
          aria-label={`Caption for scene ${scene.index}`}
          className="h-7 bg-white/5 text-xs"
        />
      </div>
      {narration !== synced.narration && (
        <p className="text-xs text-amber-300/80 mt-1.5 leading-snug">
          Saving this narration clears the stale voiceover — re-render it from the Inspector area.
        </p>
      )}
    </div>
  );
}
