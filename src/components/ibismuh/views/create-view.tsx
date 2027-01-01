"use client";

import {TopicEvidenceReview} from "@/components/ibismuh/topic-evidence-review";
import {normalizeEvidenceText,type ReviewedTopicEvidence} from "@/lib/ibismuh/topic-evidence-contract";
import {draftSubmissionHeaders,type DraftSubmissionProof} from "@/lib/ibismuh/personal-creation-draft-submission-proof";

import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { useAppStore } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useVoices, VoiceSelectWithPreview } from "@/components/ibismuh/shared";
import { MusicPickerCard } from "@/components/ibismuh/music-controls";
import { MotionControlsCard } from "@/components/ibismuh/motion-controls";
import { TransitionControlsCard } from "@/components/ibismuh/transition-controls";
import {
  VOICES,
  NICHES,
  TONES,
  LENGTHS,
  THUMB_STYLES,
  RENDER_MODES,
  SCENE_COUNT_RANGES,
  type VideoDTO,
} from "@/lib/ibismuh/types";
import { formatDuration } from "@/components/ibismuh/shared";
import {
  pollVoiceover,
  pollThumbnail,
  pollStoryboard,
  pollRender,
  pollStock,
  pollScript,
} from "@/lib/ibismuh/poll";
import {
  Wand2,
  FileText,
  Mic,
  ImageIcon,
  Rocket,
  Check,
  Loader2,
  X,
  RefreshCw,
  Zap,
  Library,
  Play,
  LayoutGrid,
  Clapperboard,
  Film,
  PenTool,
  Presentation,
  BarChart3,
  PersonStanding,
  Megaphone,
  ListVideo,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  ClipboardCopy,
  Pencil,
  Save,
} from "lucide-react";
import { clsx } from "clsx";
import { compatibleLane, generationFlows, generationLane, requiresStudioPlan } from "@/lib/ibismuh/generation-flow";
import { LANE_ORDER, LANE_REGISTRY, LANE_UI_META } from "@/lib/ibismuh/video-lanes";
import { hasDifferentiatedRecommendation, recommendLanes } from "@/lib/ibismuh/director/recommend";
import {
  engineDocPresent,
  engineDocProbePath,
  engineLaneOf,
} from "@/lib/ibismuh/engine-retry";
import {usePersonalCreationDraft,useCommonCreationDraft,type Controller} from "@/components/ibismuh/personal-creation-draft-provider";
import {sameDraft} from "@/lib/ibismuh/personal-creation-draft-reconcile";
import {blankCommonCreation,type CommonCreationInput} from "@/lib/ibismuh/common-creation-draft-contract";
import {PrivateCreationDraftStatus} from "@/components/ibismuh/private-creation-draft-status";
import { AuthoredSlidesCreate } from "@/components/ibismuh/authored-slides-workspace";
import { LaneTruthChips } from "@/components/ibismuh/lane-capability-badges";

type Stage = "script" | "storyboard" | "stock" | "voiceover" | "thumbnail" | "render";
type StageState = "idle" | "running" | "done" | "error";

const EXAMPLE_TOPICS = [
  "5 morning habits that rewired my brain in 30 days",
  "The forgotten empire that ruled the ancient seas",
  "Why compound interest is the closest thing to magic",
  "What Jupiter's moons whisper about alien life",
];

/** Stage 4a (T-4.3) — the guided brief's four steps. */
const STEPS = [
  { label: "Video type", hint: "What are you making?" },
  { label: "Concept", hint: "Topic & script source" },
  { label: "Shape & tone", hint: "Length, tone & render style" },
  { label: "Voice & art", hint: "Narration & look" },
  { label: "Launch", hint: "Destination & run" },
] as const;

/** S76 — the FIRST thing a creator chooses: the type of video. Each preset
 *  pins format + renderMode together so the whole downstream brief (script
 *  source, storyboard, render pipeline, ETA copy) adapts from minute zero
 *  instead of burying the choice mid-wizard. B1 §5.2: every preset shows a
 *  visual preview of the output style (public/formats/*, navy/cyan-graded).
 *
 *  P1 — the presets are DERIVED from the canonical lane registry
 *  (src/lib/ibismuh/video-lanes.ts): the create wizard no longer owns
 *  duplicated format/renderMode literals — the registry is the single
 *  source of truth (the API, queue caps, geometry law and QC calibration
 *  families read the same table), and this map only resolves the lucide
 *  icon components. */
const LANE_ICONS: Record<string, typeof FileText> = {
  FileText,
  Clapperboard,
  PenTool,
  BarChart3,
  PersonStanding,
  Presentation,
  Megaphone,
  Mic,
};

const VIDEO_TYPES = LANE_ORDER.map((id) => {
  const contract = LANE_REGISTRY[id];
  const ui = LANE_UI_META[id];
  return {
    id,
    title: ui.title,
    format: contract.format,
    renderMode: contract.renderMode,
    desc: ui.desc,
    bestFor: ui.bestFor,
    icon: LANE_ICONS[ui.icon] ?? FileText,
    accent: ui.accent,
    preview: ui.preview,
  };
});


const STAGE_DEFS: Record<
  Stage,
  { label: string; desc: string; icon: typeof FileText; storyDesc: string }
> = {
  script: {
    label: "AI Script + Metadata",
    desc: "AI writes title, script, description, tags",
    storyDesc: "AI writes a scene-by-scene script with camera moves",
    icon: FileText,
  },
  storyboard: {
    label: "Storyboard",
    desc: "",
    storyDesc: "AI paints every scene (host identity locked)",
    icon: LayoutGrid,
  },
  stock: {
    label: "Stock B-Roll",
    desc: "",
    storyDesc: "Pexels + Pixabay matched to every scene",
    icon: Film,
  },
  voiceover: {
    label: "Voiceover",
    desc: "TTS narration rendered to studio audio",
    storyDesc: "Scene-by-scene narration — timing maps 1:1 to scenes",
    icon: Mic,
  },
  thumbnail: {
    label: "Thumbnail",
    desc: "AI paints a click-worthy 16:9 cover",
    storyDesc: "AI paints a click-worthy 16:9 cover",
    icon: ImageIcon,
  },
  render: {
    label: "Render Video",
    desc: "",
    storyDesc: "ffmpeg composes art + narration + captions + music",
    icon: Clapperboard,
  },
};

/** Thin section divider + uppercase micro-label used to chunk the long
 *  blueprint form into scannable groups (format / narration / art / destination). */
function SectionLabel({
  title,
  hint,
}: {
  title: string;
  hint?: string;
}) {
  return (
    <div className="pt-3 mt-1 border-t border-white/8">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </p>
      {hint && (
        <p className="text-xs text-muted-foreground/80 mt-0.5 leading-snug">
          {hint}
        </p>
      )}
    </div>
  );
}

async function api<T>(url: string, opts?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5 * 60 * 1000);
  try {
    const res = await fetch(url, {
      ...opts,
      signal: controller.signal,
      headers: { "Content-Type": "application/json", ...(opts?.headers ?? {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Error(
        (data as { error?: string }).error ?? `HTTP ${res.status}`,
      );
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// WB-PLAYBOOKS Phase Two — the creation-time production direction (design
// freeze docs/design/wb-playbooks-phase-zero.md §10.1/§10.2).
//
// The catalogue (GET /api/playbooks/catalog) is the ONLY direction authority:
// the cards render its rows verbatim, no direction is invented here, and no
// stock imagery substitutes for the canonical samples that do not exist yet
// (every row honestly reports sample.kind "unavailable" until Phase Four).
// Skipping is the DEFAULT — a null selection leaves the scaffold body
// byte-identical to the pre-playbook shape (the additive law).
// ---------------------------------------------------------------------------

/** One catalogue row, as the create flow reads it (structural typing keeps
 *  the fields this surface never renders). */
type DirectionCatalogRow = {
  id: string;
  version: string;
  name: string;
  promise: string;
  bestFor: string[];
  avoidWhen: string[];
  lanes: string[];
  sample: { kind: "unavailable" | "canonical" | "illustrative"; note: string };
};

type DirectionCatalog = {
  rows: DirectionCatalogRow[];
  currentVersions: Record<string, string>;
};

/** A chosen direction as it rides the scaffold route — id + the version
 *  PINNED from the catalogue's currentVersions (the pair travels together;
 *  the route refuses a playbookId without its immutable version). */
type DirectionChoice = { id: string; version: string };

/**
 * The whiteboard scaffold request body — PURE. A chosen direction adds
 * EXACTLY `playbookId` + `playbookVersion` (conditionally spread); no
 * direction (or a versionless id — never sent) ⇒ `{}` — byte-identical
 * to the pre-playbook body.
 */
export function buildWhiteboardScaffoldBody(
  playbook?: DirectionChoice | null,
): string {
  return JSON.stringify({
    ...(playbook?.id && playbook?.version
      ? { playbookId: playbook.id, playbookVersion: playbook.version }
      : {}),
  });
}

/**
 * The optional "Choose a production direction" section — rendered ONLY when
 * the chosen render mode is the whiteboard lane. The cards are the catalogue
 * rows verbatim; the skip choice is part of the same group and starts
 * selected (selection state is null until a card is tapped).
 */
function ProductionDirectionSection({
  rows,
  selected,
  onSelect,
  disabled,
}: {
  rows: DirectionCatalogRow[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-1.5 rounded-xl border border-white/10 bg-white/3 p-3">
      <div role="radiogroup" aria-label="Production direction" className="space-y-2">
        <Label>Production direction (optional)</Label>
        <p className="text-xs text-muted-foreground leading-snug">
          Optional: pick the look the whiteboard pen uses before the doc is
          scaffolded. Skip and the studio keeps its house default — you can
          change direction later in the editor.
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {rows.map((row) => {
            const isSelected = selected === row.id;
            return (
              <button
                key={row.id}
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                onClick={() => onSelect(isSelected ? null : row.id)}
                className={clsx(
                  "flex min-h-[44px] flex-col gap-1 rounded-lg border p-2.5 text-left transition-all",
                  "outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
                  isSelected
                    ? "border-primary/50 bg-primary/8"
                    : "border-white/10 bg-white/3 hover:border-white/25",
                )}
              >
                <span className="flex items-center gap-1.5 text-[13px] font-medium">
                  {isSelected && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  )}
                  {row.name}
                </span>
                <span className="text-xs uppercase tracking-wide text-muted-foreground">
                  {row.lanes.includes("whiteboard")
                    ? "Whiteboard lane · supported"
                    : row.lanes.join(" · ") + " lane"}
                </span>
                <span className="text-xs text-muted-foreground leading-snug">{row.promise}</span>
                <span className="text-xs leading-snug text-foreground/80">
                  Best for: {row.bestFor.slice(0, 3).join(" · ")}
                </span>
                <span className="text-xs leading-snug text-muted-foreground">
                  Avoid when: {row.avoidWhen.slice(0, 2).join(" · ")}
                </span>
                {row.sample.kind === "unavailable" && (
                  <span className="text-xs leading-snug text-amber-300/80">{row.sample.note}</span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={selected === null}
          onClick={() => onSelect(null)}
          className={clsx(
            "flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs transition-all",
            "outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
            selected === null
              ? "border-primary/50 bg-primary/8 text-foreground"
              : "border-white/10 bg-white/3 text-muted-foreground hover:border-white/25",
          )}
        >
          <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Skip — use the house default look
        </button>
      </div>
    </div>
  );
}

export function CreateView(){
  const controller=useCommonCreationDraft();
  if(controller&&(!controller.hydrated||controller.phase==="loading"))return <PrivateCreationDraftStatus controller={controller} label="Private common creation draft"/>;
  return <CreateViewBody key={controller?.generation??0} controller={controller}/>;
}
function CreateViewBody({controller}:{controller:Controller<CommonCreationInput>|null}) {
  const personalDraft=usePersonalCreationDraft();
  const [localBrief,setLocalBrief]=useState(()=>controller?.draft??blankCommonCreation());
  const localRef=useRef(localBrief),touched=useRef(false),started=useRef(controller?.hasDraft??false),alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const draftChange=controller?.change,isDraftScopeCurrent=controller?.isCurrent,verifyDraft=controller?.verifyCurrent;
  const warningNeedsReview=!!controller?.warning;
  const draftBlocked=!!controller&&(controller.phase!=="saved"||warningNeedsReview);
  // Before the first real edit, defaults are only a local seed. Once the
  // private slot is used, all fields render directly from the controller's
  // reconciled current draft, never a second stale local copy.
  const changeBrief=useCallback((mutate:(v:CommonCreationInput)=>CommonCreationInput,persist=true)=>{
    if(!alive.current||isDraftScopeCurrent&&!isDraftScopeCurrent())return;
    if(persist&&draftChange){
      if(!started.current){const seed=localRef.current;if(sameDraft(mutate(seed),seed))return;started.current=true;touched.current=true;draftChange(old=>mutate(sameDraft(old,blankCommonCreation())?seed:old));}
      else{touched.current=true;draftChange(mutate);}return;
    }
    if(!persist&&started.current)return;const next=mutate(localRef.current);if(sameDraft(next,localRef.current))return;localRef.current=next;setLocalBrief(next);if(persist)touched.current=true;
  },[draftChange,isDraftScopeCurrent]);
  const brief=controller?.hasDraft?controller.draft:localBrief;
  const setters=useMemo(()=>{const field=<K extends keyof CommonCreationInput>(key:K)=>(value:SetStateAction<CommonCreationInput[K]>)=>changeBrief(old=>({...old,[key]:typeof value==="function"?(value as (v:CommonCreationInput[K])=>CommonCreationInput[K])(old[key]):value}));return {setTopic:field("topic"),setNiche:field("niche"),setTone:field("tone"),setLength:field("length"),setVoice:field("voice"),setSpeed:field("speed"),setThumbStyle:field("thumbStyle"),setMusic:field("music"),setMotion:field("motion"),setTransition:field("transition"),setChannelId:field("channelId"),setCharacterId:field("characterId"),setFormat:field("format"),setRenderMode:field("renderMode"),setPickedType:field("pickedType"),setSelectedDirection:field("selectedDirection"),setUseOwnScript:field("useOwnScript"),setCustomScript:field("customScript"),setBatchCount:field("batchCount"),setShowAdvanced:field("showAdvanced"),setStep:field("step"),setCreated:field("created") };},[changeBrief]);
  const {topic,niche,tone,length,voice,speed,thumbStyle,music,motion,transition,channelId,characterId,format,renderMode,pickedType,selectedDirection,useOwnScript,customScript,batchCount,showAdvanced,step}=brief;
  const {setTopic,setNiche,setTone,setLength,setVoice,setSpeed,setThumbStyle,setMusic,setMotion,setTransition,setChannelId,setCharacterId,setFormat,setRenderMode,setPickedType,setSelectedDirection,setUseOwnScript,setCustomScript,setBatchCount,setShowAdvanced,setStep,setCreated}=setters;
  // This is a current-only reviewed draft, not saved export citation authority.
  const [reviewedWb,setReviewedWb]=useState<ReviewedTopicEvidence|null>(null);
  const currentReviewedWb=renderMode==="whiteboard"&&reviewedWb?.snapshot.topic===normalizeEvidenceText(topic)?reviewedWb:null;
  const { toast } = useToast();
  const bumpRefresh = useAppStore((s) => s.bumpRefresh);
  const setView = useAppStore((s) => s.setView);
  const prefillTopic = useAppStore((s) => s.prefillTopic);
  const setPrefillTopic = useAppStore((s) => s.setPrefillTopic);
  const prefillSources = useAppStore((s) => s.prefillSources);
  const setPrefillSources = useAppStore((s) => s.setPrefillSources);
  const prefillMusicMood = useAppStore((s) => s.prefillMusicMood);
  const setPrefillMusicMood = useAppStore((s) => s.setPrefillMusicMood);
  // Stage 5 (module A) — research sources captured from the prefill, held for
  // the create call (cleared once consumed).
  const heldSourcesRef = useRef<import("@/lib/ibismuh/types").ResearchSource[] | null>(null);

  const [settingsLoaded, setSettingsLoaded] = useState(false);
  // The provider capabilities map the settings API returns — only the fields
  // the create wizard reads are declared (structural typing keeps the rest).
  type ProviderCapabilityShape = { baseUrl?: string; provider?: string; hasKey?: boolean };
  const [aiConfig, setAiConfig] = useState<{
    capabilities?: Record<string, ProviderCapabilityShape | undefined>;
  } | null>(null);

  const { voices } = useVoices();
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [characters, setCharacters] = useState<
    { id: string; name: string; voice: string; hasPortrait: boolean }[]
  >([]);
  const [autoVoice, setAutoVoice] = useState(true);
  const [autoThumb, setAutoThumb] = useState(true);
  // G5 (creation-entry) — the card the user last picked, kept SEPARATE from
  // the derived truth: the character card materializes only when a cast
  // member is actually chosen, so without this the click reads as a silent
  // Scene story. The hint below the grid explains the honest state and
  // offers the Cast path. UI-local — never persisted, never a draft field.

  // WB-PLAYBOOKS Phase Two — the optional creation-time production direction
  // (design freeze §10.1/§10.2). The selection starts NULL: skipping is the
  // default and the scaffold body stays byte-identical until a card is
  // chosen. The catalogue loads for the whiteboard lane only; a failure
  // degrades to hiding the section (it never blocks creation).
  const [directionCatalog, setDirectionCatalog] = useState<DirectionCatalog | null>(null);
  const [directionCatalogUnavailable, setDirectionCatalogUnavailable] = useState(false);

  const [video, setVideo] = useState<VideoDTO | null>(null);
  const [stageState, setStageState] = useState<Record<Stage, StageState>>({
    script: "idle",
    storyboard: "idle",
    stock: "idle",
    voiceover: "idle",
    thumbnail: "idle",
    render: "idle",
  });
  const [error, setError] = useState<string | null>(null);
  const [renderLabel, setRenderLabel] = useState<string | null>(null);
  const [anyRunning, setAnyRunning] = useState(false);
  const runningRef = useRef(false);
  const [batchRunning, setBatchRunning] = useState(false);

  // Stage 4a (T-4.3) — guided brief: the wizard step + draft restore flag.

  // ✅ Derived from state only — never read runningRef during render.
  const busy = anyRunning;

  // Manual-script flow — paste your own narration instead of generating with AI

  // Analysis state — the engine must review the pasted script before the
  // user can create a video from it. Approved = engine verdict accepted.
  type AnalysisState = "idle" | "analyzing" | "done" | "error";
  const [analysisState, setAnalysisState] = useState<AnalysisState>("idle");
  const [analysisReport, setAnalysisReport] = useState<AnalysisReport | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [scriptApproved, setScriptApproved] = useState(false);

  // Inline script editing in the result card — toggle to a textarea, Save/Cancel
  const [editingScript, setEditingScript] = useState(false);
  const [draftScript, setDraftScript] = useState("");
  const [scriptSaving, setScriptSaving] = useState(false);
  const [justCopied, setJustCopied] = useState(false);

  const selectedLane = generationLane(pickedType, format, renderMode, characterId !== "none");
  const studioPlan = requiresStudioPlan(selectedLane);
  const isStory = format === "story";
  // S135 — the engine lanes draw natively (whiteboard pen, graphics doc);
  // their "storyboard" leg scaffolds the doc instead of painting AI art.
  const isEngineLaneMode = renderMode === "whiteboard" || renderMode === "graphics";
  const sceneRange = SCENE_COUNT_RANGES[length] ?? { min: 6, max: 8 };
  // S151 — the picker promises the length's RANGE (short 6–8, medium 12–14,
  // long 16–20), not a single number: the label and the generator now speak
  // the same contract.
  const sceneCountLabel = `${sceneRange.min}–${sceneRange.max} scenes`;

  // The Concept step (1) needs a topic (or a pasted script) before the brief
  // can advance. The type picker (0) is always valid — that IS the first
  // decision, made before anything else is asked.
  const stepValid =
    step === 1
      ? Boolean(topic.trim() || (useOwnScript && customScript.trim()))
      : true;

  // Reset approval whenever the script or its options change — the analysis
  // verdict is tied to the exact text we analyzed. Render-time adjust
  // (guarded seed compare) instead of the reset effect: same trigger, same
  // final state, one fewer paint.
  const [analysisSeed, setAnalysisSeed] = useState({ customScript, niche, tone, length, useOwnScript });
  if (
    analysisSeed.customScript !== customScript ||
    analysisSeed.niche !== niche ||
    analysisSeed.tone !== tone ||
    analysisSeed.length !== length ||
    analysisSeed.useOwnScript !== useOwnScript
  ) {
    setAnalysisSeed({ customScript, niche, tone, length, useOwnScript });
    setScriptApproved(false);
    setAnalysisState("idle");
    setAnalysisReport(null);
    setAnalysisError(null);
  }

  // Load defaults from settings + channel list
  useEffect(() => {
    // cache: "no-store" — without it the stale pre-save response is served
    // after a save+reload, so saved defaults appear to vanish on reload.
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const s = d.settings ?? {};
        // Defaults are not user edits and must never save a blank slot. A
        // restored private draft or input made during loading wins.
        if(!controller?.hasDraft&&!touched.current)changeBrief(old=>({...old,
          niche:s.defaultNiche||old.niche,tone:s.defaultTone||old.tone,length:s.defaultLength||old.length,
          voice:s.defaultVoice||old.voice,speed:Number(s.defaultSpeed)||old.speed,thumbStyle:s.defaultThumbStyle||old.thumbStyle}),false);
        setAutoVoice(s.autoVoiceover !== "false");
        setAutoThumb(s.autoThumbnail !== "false");
      })
      .catch(() => undefined)
      .finally(() => {
        setSettingsLoaded(true);
      });

    // Load AI Provider config to fix the red warning text
    fetch("/api/settings/ai", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setAiConfig(d))
      .catch(() => undefined);

    fetch("/api/channels")
      .then((r) => r.json())
      .then((d) =>
        setChannels(
          (d.channels ?? []).map((c: { id: string; name: string }) => ({
            id: c.id,
            name: c.name,
          })),
        ),
      )
      .catch(() => undefined);
    fetch("/api/characters")
      .then((r) => r.json())
      .then((d) =>
        setCharacters(
          (d.characters ?? []).map(
            (c: {
              id: string;
              name: string;
              voice: string;
              hasPortrait: boolean;
            }) => ({
              id: c.id,
              name: c.name,
              voice: c.voice,
              hasPortrait: c.hasPortrait,
            }),
          ),
        ),
      )
      .catch(() => undefined);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh defaults once for this draft generation
  }, []);

  // WB-PLAYBOOKS Phase Two — the direction catalogue loads when the whiteboard
  // lane is picked (the auth-guarded catalogue route). A failure — logged-out
  // 401, network, empty rows — degrades honestly: the section hides behind a
  // small "(direction catalogue unavailable)" note and creation proceeds with
  // the house default look. All setState rides the promise callbacks — never
  // the effect body (the S59 set-state-in-effect law).
  useEffect(() => {
    if (renderMode !== "whiteboard") return;
    let cancelled = false;
    api<DirectionCatalog>("/api/playbooks/catalog", { cache: "no-store" })
      .then((catalog) => {
        if (cancelled) return;
        if (
          !catalog ||
          !Array.isArray(catalog.rows) ||
          catalog.rows.length === 0 ||
          !catalog.currentVersions
        ) {
          throw new Error("direction catalogue empty");
        }
        setDirectionCatalog(catalog);
        setDirectionCatalogUnavailable(false);
        // A selection that no longer exists in the catalogue must not ride —
        // reset it (defensive; the registry is code-const).
        setSelectedDirection((prev) =>
          prev && !catalog.rows.some((r) => r.id === prev) ? null : prev,
        );
      })
      .catch(() => {
        if (cancelled) return;
        // Degrade: hide the section entirely AND clear any choice — a hidden
        // section must never silently ride a direction the creator cannot see.
        setDirectionCatalog(null);
        setDirectionCatalogUnavailable(true);
        setSelectedDirection(null);
      });
    return () => {
      cancelled = true;
    };
  }, [renderMode,setSelectedDirection]);

  // Prefill topic from other views. Stage 5 (module A): the radar idea's web
  // sources ride the topic prefill — captured here into a ref for the create
  // call (both cleared from the store so nothing stale survives; a bare
  // topic prefill naturally resets the ref to null). Music Director at topic
  // time: the idea's suggested mood pre-selects the picker's Mood control.
  useEffect(() => {
    if (prefillTopic) {
      // Defer state updates to avoid "setState synchronously within an effect" warning
      const timer = setTimeout(() => {
        if(controller?.hasDraft&&topic&&topic!==prefillTopic&&!window.confirm("Replace the current draft topic with the selected idea? Your script will remain.")){setPrefillTopic(null);setPrefillSources(null);setPrefillMusicMood(null);return;}
        setTopic(prefillTopic);
        heldSourcesRef.current = prefillSources?.length ? prefillSources : null;
        if (prefillMusicMood) {
          setMusic((m) => ({ ...m, mood: prefillMusicMood }));
        }
        setPrefillTopic(null);
        setPrefillSources(null);
        setPrefillMusicMood(null);
        setStep(0);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [prefillTopic, prefillSources, prefillMusicMood, setPrefillTopic, setPrefillSources, setPrefillMusicMood,controller?.hasDraft,setMusic,setStep,setTopic,topic]);

  // ✅ FIX: Do not read runningRef.current during render (busy declared above)

  // Casting a character adopts their voice so narration matches the persona.
  const castCharacter = characters.find((c) => c.id === characterId) ?? null;
  const applyCastVoice = (id: string) => {
    setCharacterId(id);
    const character = characters.find((c) => c.id === id);
    if (character) setVoice(character.voice);
  };

  const runStage = useCallback(
    async (
      stage: Stage,
      fn: () => Promise<VideoDTO>,
    ): Promise<VideoDTO | null> => {
      if(!alive.current||isDraftScopeCurrent&&!isDraftScopeCurrent())return null;
      setStageState((s) => ({ ...s, [stage]: "running" }));
      setError(null);
      try {
        const v = await fn();
        if(!alive.current||isDraftScopeCurrent&&!isDraftScopeCurrent())return null;
        if (v) setVideo(v);
        setStageState((s) => ({ ...s, [stage]: "done" }));
        return v;
      } catch (e) {
        if(!alive.current||isDraftScopeCurrent&&!isDraftScopeCurrent())return null;
        const msg = e instanceof Error ? e.message : "Stage failed";
        setStageState((s) => ({ ...s, [stage]: "error" }));
        setError(msg);
        toast({
          title: `${STAGE_DEFS[stage].label} failed`,
          description: msg,
          variant: "destructive",
        });
        return null;
      }
    },
    [toast,isDraftScopeCurrent],
  );

  const createVideo = useCallback(
    (proof?:DraftSubmissionProof|null) =>
      api<{ video: VideoDTO; queued?: boolean }>("/api/videos", {
        method: "POST",headers:draftSubmissionHeaders(proof),
        body: JSON.stringify({
          topic,
          ...(currentReviewedWb ? {reviewedEvidence:currentReviewedWb} : {}),
          // Only send `script` when the user explicitly opted into manual mode
          // AND typed something. Backend uses this to skip AI generation.
          // `approved: true` is the user's signal the analysis verdict was
          // accepted — backend rejects creation without it.
          ...(useOwnScript && customScript.trim()
            ? { script: customScript, approved: true }
            : {}),
          niche,
          tone,
          length,
          voice,
          ttsSpeed: speed,
          thumbStyle,
          channelId: channelId !== "none" ? channelId : null,
          characterId: characterId !== "none" ? characterId : null,
          format,
          renderMode,
          // ADR 0004 — the picked preset IS the engine identity: it rides
          // creation so the row's canonical lane column is authoritative
          // from birth (character and story share the derived pair — the
          // picked card is the only honest disambiguator). Cross-validated
          // fail-closed by the route; absent (restored draft) -> NULL.
          lane: compatibleLane(generationLane(pickedType, format, renderMode, characterId !== "none"), format, renderMode),
          // Stage 5 (module A) — the radar idea's web sources riding the prefill
          ...(heldSourcesRef.current?.length
            ? { researchSources: heldSourcesRef.current }
            : {}),
          musicEnabled: music.enabled,
          musicTrackId: music.trackId,
          musicVolume: music.volume,
          musicFadeIn: music.fadeIn,
          musicFadeOut: music.fadeOut,
          musicDucking: music.ducking,
          musicDuckingIntensity: music.duckingIntensity,
          musicMood: music.mood,
          motionMode: motion.mode,
          motionIntensity: motion.intensity,
          motionCurve: motion.curve,
          motionVary: motion.vary,
          transitionStyle: transition.style,
          transitionDuration: transition.durationSec,
        }),
      }).then(async (d) => {
        const v = d.video;
        // Stage 1 (T-1.9): the script now generates as a background job —
        // the create response is 202 with the draft. Wait for the script
        // here so the Auto-Pilot chain can keep treating this stage as
        // "done when scripted" (same contract as the re-roll path).
        if (v.status !== "scripted") {
          return pollScript(v.id, { timeoutMs: 15 * 60 * 1000 });
        }
        return v;
      }).then((v) => {
        // Stage 5 (module A) — the riding sources were consumed by this
        // create; never leak them into the next one.
        heldSourcesRef.current = null;
        return v;
      }),
    [topic, useOwnScript, customScript, niche, tone, length, voice, speed, thumbStyle, channelId, characterId, format, renderMode, pickedType, music, motion, transition,currentReviewedWb]
  );

  const startVoiceover = useCallback(
    (id: string) =>
      api(`/api/videos/${id}/voiceover`, { method: "POST" }).then(() =>
        pollVoiceover(id, {
          timeoutMs: isStory ? 15 * 60 * 1000 : 6 * 60 * 1000,
        }),
      ),
    [isStory],
  );

  // Run the pasted script through the analysis engine. The verdict drives
  // the UI: approved → green Create button; needs_revision → amber with
  // Approve Anyway; rejected → red, no create.
  const analyzeCustomScript = useCallback(async () => {
    if (!customScript.trim()) {
      toast({
        title: "Paste a script first",
        description: "Nothing to analyze yet.",
        variant: "destructive",
      });
      return;
    }
    if (isStory) {
      toast({
        title: "Custom scripts need the Classic format",
        description: "Story mode uses AI to split the script into scenes — analysis isn't meaningful there.",
        variant: "destructive",
      });
      return;
    }
    setAnalysisState("analyzing");
    setAnalysisError(null);
    setScriptApproved(false);
    try {
      const d = await api<{ analysis: AnalysisReport | null }>("/api/videos/analyze-script", {
        method: "POST",
        body: JSON.stringify({
          script: customScript,
          topic,
          niche,
          tone,
          length,
        }),
      });
      setAnalysisReport(d.analysis);
      setAnalysisState("done");
      if (d.analysis?.verdict === "approved") {
        setScriptApproved(true); // auto-approve if engine is happy
      }
      const verdictLabel =
        d.analysis?.verdict === "approved"
          ? "Approved"
          : d.analysis?.verdict === "needs_revision"
          ? "Needs revision"
          : "Rejected";
      toast({
        title: `Engine verdict: ${verdictLabel}`,
        description: `Score ${d.analysis?.score ?? 0}/100 — ${d.analysis?.summary ?? ""}`,
      });
    } catch (e) {
      setAnalysisState("error");
      setAnalysisError(e instanceof Error ? e.message : "Analysis failed");
      toast({
        title: "Analysis failed",
        description: e instanceof Error ? e.message : "Engine unavailable",
        variant: "destructive",
      });
    }
  }, [customScript, topic, niche, tone, length, isStory, toast]);

  // Copy the generated script to the clipboard
  const copyScript = useCallback(async () => {
    if (!video?.script) return;
    try {
      await navigator.clipboard.writeText(video.script);
      setJustCopied(true);
      setTimeout(() => setJustCopied(false), 1800);
      toast({ title: "Script copied", description: `${video.wordCount} words on the clipboard.` });
    } catch {
      // Older browsers / insecure context — fall back to a textarea hack
      const ta = document.createElement("textarea");
      ta.value = video.script;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        setJustCopied(true);
        setTimeout(() => setJustCopied(false), 1800);
        toast({ title: "Script copied", description: `${video.wordCount} words on the clipboard.` });
      } catch {
        toast({ title: "Copy failed", description: "Select the text and Cmd/Ctrl-C instead.", variant: "destructive" });
      } finally {
        document.body.removeChild(ta);
      }
    }
  }, [video, toast]);

  // Enter inline-edit mode for the displayed script
  const startEditScript = useCallback(() => {
    if (!video?.script) return;
    setDraftScript(video.script);
    setEditingScript(true);
  }, [video]);

  // PATCH the new script to the server and refresh local state
  const saveScript = useCallback(async () => {
    if (!video || !draftScript.trim()) return;
    setScriptSaving(true);
    try {
      const d = await api<{ video: VideoDTO }>(`/api/videos/${video.id}`, {
        method: "PATCH",
        body: JSON.stringify({ script: draftScript }),
      });
      setVideo(d.video);
      setEditingScript(false);
      bumpRefresh();
      toast({
        title: "Script saved",
        description: d.video.hasVoiceover
          ? "Voiceover kept (only minor changes detected)."
          : "Previous voiceover & render were reset — regenerate them from the pipeline.",
      });
    } catch (e) {
      toast({
        title: "Save failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setScriptSaving(false);
    }
  }, [video, draftScript, bumpRefresh, toast]);

  const startThumbnail = useCallback(
    (id: string) =>
      api(`/api/videos/${id}/thumbnail`, { method: "POST" }).then(() =>
        pollThumbnail(id),
      ),
    [],
  );

  const startStoryboard = useCallback((id: string) => {
    setRenderLabel("Painting the storyboard…");
    return api(`/api/videos/${id}/storyboard`, {
      method: "POST",
      body: JSON.stringify({}),
    })
      // pollStoryboard watches the JOB flag (survives re-generation on an
      // already-painted video — the old hasStoryboard watch resolved on its
      // first tick and left the grid stale until a manual refresh); the
      // final fetch hands runStage a fresh VideoDTO to setVideo.
      .then(() => pollStoryboard(id, { timeoutMs: 20 * 60 * 1000 }))
      .then(async () => (await api<{ video: VideoDTO }>(`/api/videos/${id}`)).video);
  }, []);

  // S135 — the ENGINE lanes' "storyboard" leg: the scaffold route builds
  // the engine doc straight from the landed scenes (native planner — $0,
  // no AI dependency), and NOTHING paints AI images: the whiteboard and
  // graphics engines draw natively, so the old unconditional storyboard
  // pass billed image generations the render never consumes. The chain is
  // now mode-aware: art lanes paint, engine lanes scaffold.
  const startEngineDoc = useCallback(
    (
      id: string,
      mode: "whiteboard" | "graphics",
      direction?: DirectionChoice | null,
    ) => {
      setRenderLabel(mode === "whiteboard" ? "Scaffolding the whiteboard doc…" : "Scaffolding the motion-graphics doc…");
      const route =
        mode === "whiteboard"
          ? `/api/videos/${id}/whiteboard/scaffold`
          : `/api/videos/${id}/graphics/scaffold`;
      return api<{ doc: unknown }>(route, {
        method: "POST",
        // WB-PLAYBOOKS Phase Two — the chosen production direction rides the
        // whiteboard scaffold body additively (playbookId + the pinned
        // playbookVersion). No direction (or the graphics lane) ⇒ "{}" —
        // byte-identical to the pre-playbook body.
        body: buildWhiteboardScaffoldBody(mode === "whiteboard" ? direction : null),
      }).then(async () => (await api<{ video: VideoDTO }>(`/api/videos/${id}`)).video);
    },
    [],
  );

  // The storyboard leg's RETRY dispatch — the same law the autopilot runs,
  // stated once in engine-retry.ts: engine lanes probe their doc first (a
  // scaffold that already landed satisfies the stage; re-POSTing scaffold
  // would 409 — or, with force:true, regenerate OVER the user's edited doc,
  // which never happens here), and only an absent doc re-scaffolds through
  // the lane's own $0 planner, preserving the chosen production direction.
  // Art lanes repaint through /storyboard exactly as before. Before this
  // law the retry always re-POSTed the storyboard-art route — a failed
  // engine scaffold retried through the WRONG generation service (a paid
  // AI-art job on a $0 engine lane; the storyboard route has no engine
  // guard to refuse it).
  const retryStoryboardLeg = useCallback(
    (id: string, laneRenderMode: string) => {
      const lane = engineLaneOf(laneRenderMode);
      if (!lane) return startStoryboard(id);
      // The SAME DirectionChoice derivation the autopilot runs (whiteboard
      // only, version pinned from the loaded catalogue) — a retry rebuilds
      // exactly what the first scaffold attempt sent.
      const direction: DirectionChoice | null =
        lane === "whiteboard" && selectedDirection && directionCatalog
          ? {
              id: selectedDirection,
              version: directionCatalog.currentVersions[selectedDirection],
            }
          : null;
      return fetch(`/api/videos/${id}/${engineDocProbePath(lane)}`, {
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((payload: unknown) =>
          engineDocPresent(lane, payload)
            ? (
                api<{ video: VideoDTO }>(`/api/videos/${id}`) as Promise<{
                  video: VideoDTO;
                }>
              ).then((d) => d.video)
            : startEngineDoc(id, lane, direction),
        );
    },
    [startStoryboard, startEngineDoc, selectedDirection, directionCatalog],
  );

  const startStock = useCallback((id: string) => {
    setRenderLabel("Matching stock footage…");
    return api(`/api/videos/${id}/stock`, {
      method: "POST",
      body: JSON.stringify({}),
    }).then(() =>
      pollStock(
        id,
        (s) => {
          if (s.progress) setRenderLabel(s.progress.label);
          else if (s.matched) setRenderLabel(`Stock b-roll · ${s.matched}/${s.total} scenes matched`);
        },
        { timeoutMs: 15 * 60 * 1000 }
      )
    ).then(async () => {
      const d = await api<{ video: VideoDTO }>(`/api/videos/${id}`);
      return d.video;
    });
  }, []);

  const startRender = useCallback((id: string, mode: string) => {
    setRenderLabel("Composing the video…");
    return api(`/api/videos/${id}/render`, {
      method: "POST",
      body: JSON.stringify({ mode, subtitles: true, music: true }),
    }).then(() =>
      pollRender(
        id,
        (s) =>
          s.progress &&
          setRenderLabel(
            `${s.progress.label} (${s.progress.current}/${s.progress.total})`,
          ),
        {
          timeoutMs: mode === "animated" ? 60 * 60 * 1000 : 15 * 60 * 1000,
        },
      ).then(async () => {
        const d = await api<{ video: VideoDTO }>(`/api/videos/${id}`);
        return d.video;
      }),
    );
  }, []);

  const handleGenerate = useCallback(
    async (autopilot: boolean) => {
      if (!topic.trim() || busy||draftBlocked) return;
      if(renderMode==="whiteboard"&&reviewedWb&&!currentReviewedWb){
        toast({title:"Reviewed evidence is stale",description:"Review the changed topic or explicitly clear the review before creating.",variant:"destructive"});return;
      }
      // When "use my own script" is on, the script itself is the source of
      // truth — block generation until they've pasted something.
      if (useOwnScript && !customScript.trim()) {
        toast({
          title: "Paste your script first",
          description: "Toggle off 'Use my own script' to let AI write it instead.",
          variant: "destructive",
        });
        return;
      }
      // Custom scripts only work on classic format. If the user has the
      // story format selected + custom script, the backend will reject —
      // fail fast with a clearer client-side message instead.
      if (useOwnScript && customScript.trim() && isStory) {
        toast({
          title: "Custom script needs the Classic format",
          description: "Switch to Story to let AI generate the scene-by-scene script.",
          variant: "destructive",
        });
        return;
      }
      // Approve-gate — the engine must have analyzed AND the user must have
      // accepted the verdict. If not yet analyzed, prompt them to analyze.
      if (useOwnScript && customScript.trim() && !isStory) {
        if (analysisState !== "done" || !analysisReport) {
          toast({
            title: "Analyze the script first",
            description: "Click 'Analyze script' to run the engine before creating the video.",
            variant: "destructive",
          });
          return;
        }
        if (!scriptApproved) {
          toast({
            title: "Approve the analysis first",
            description:
              analysisReport?.verdict === "rejected"
                ? "The engine rejected this script — edit it and re-analyze."
                : "Review the analysis report and click 'Approve & Create'.",
            variant: "destructive",
          });
          return;
        }
      }
      const proof=verifyDraft?await verifyDraft():null;
      if(verifyDraft&&!proof){toast({title:"Review and save your draft first",description:"The private session, saved input or current library changed. No production was started.",variant:"destructive"});return;}
      if(!alive.current||isDraftScopeCurrent&&!isDraftScopeCurrent()||runningRef.current)return;
      runningRef.current = true;
      setAnyRunning(true);
      setVideo(null);
      setError(null);
      setRenderLabel(null);
      setStageState({
        script: "idle",
        storyboard: "idle",
        stock: "idle",
        voiceover: "idle",
        thumbnail: "idle",
        render: "idle",
      });

      try {
        const v = await runStage("script",()=>createVideo(proof));
        if (!v||!alive.current||isDraftScopeCurrent&&!isDraftScopeCurrent()) return;
        setCreated(true);
        bumpRefresh();

        if(currentReviewedWb){
          // Do not let generic autopilot scaffold, thumbnail or paid jobs
          // replace the reviewed script. Continue in the normal Whiteboard
          // workflow's source-directed scene builder.
          useAppStore.getState().setFocusVideoId(v.id);
          setView("storyboard");
          return;
        }

        // Campaign and episode plans own their script and graphics document.
        // Hand off before a generic scaffold, voice job or render can run.
        if (autopilot && studioPlan) {
          useAppStore.getState().setFocusVideoId(v.id);
          setView("storyboard");
          return;
        }
        if (autopilot && isStory) {
          // Story pipeline: engine doc (whiteboard/graphics — the native
          // planner scaffolds the doc from the landed scenes; NO AI image
          // spend) → art storyboard (kenburns/stock/animated — AI paints
          // every scene) → (stock b-roll) → voiceover → thumbnail → render.
          // Keynote slides design their own deck at render time — no
          // image/doc pass needed.
          const isEngineLane = isEngineLaneMode;
          if (renderMode !== "slides") {
            const boarded = await runStage(
              "storyboard",
              () =>
                isEngineLane
                  ? startEngineDoc(
                      v.id,
                      renderMode as "whiteboard" | "graphics",
                      // WB-PLAYBOOKS Phase Two — the chosen direction rides
                      // the WHITEBOARD scaffold only, the version pinned from
                      // the catalogue's currentVersions (the pair travels
                      // together; no selection ⇒ null ⇒ byte-identical body).
                      renderMode === "whiteboard" && selectedDirection && directionCatalog
                        ? {
                            id: selectedDirection,
                            version: directionCatalog.currentVersions[selectedDirection],
                          }
                        : null,
                    )
                  : startStoryboard(v.id),
            );
            if (!boarded) return;
          }

          if (renderMode === "stock") {
            const stocked = await runStage("stock", () => startStock(v.id));
            if (!stocked) return;
          }

          // S155 — the stages are INDEPENDENT toggles: voice, thumbnail and
          // render each key off their own switch. The old nesting trapped
          // thumbnail AND render inside autoVoice — a user with their own
          // voice got no render at all, and a user with a voice but no
          // auto-thumb got no thumbnail (the classic branch's bug too).
          if (autopilot && autoVoice) {
            const voiced = await runStage("voiceover", () =>
              startVoiceover(v.id),
            );
            if (!voiced) return;
          }

          if (autopilot && autoThumb) {
            const thumbed = await runStage("thumbnail", () =>
              startThumbnail(v.id),
            );
            if (!thumbed) return;
          }

          if (renderMode === "animated") {
            // Full AI animation — runs end-to-end now (background render
            // job, ~4 min per scene). The stepper tracks live progress.
            await runStage("render", () => startRender(v.id, "animated"));
          } else {
            // Ken Burns + Stock b-roll hybrid — Smart Motion compositor.
            await runStage("render", () => startRender(v.id, renderMode));
          }
        } else {
          if (autopilot && autoVoice) {
            const voiced = await runStage("voiceover", () =>
              startVoiceover(v.id),
            );
            if (!voiced) return;
          }
          if (autopilot && autoThumb) {
            await runStage("thumbnail", () => startThumbnail(v.id));
          }
        }

        if (autopilot) {
          toast({
            title: "Production complete",
            description:
              isStory &&
              (renderMode === "kenburns" || renderMode === "animated")
                ? "Your rendered video is ready to review and upload."
                : "Your video package is ready to review and publish.",
          });
        }
      } finally {
        runningRef.current = false;
        setAnyRunning(false);
        setRenderLabel(null);
        bumpRefresh();
      }
    },
    [
      topic,
      busy,
      isStory,
      renderMode,
      reviewedWb,currentReviewedWb,
      directionCatalog,
      selectedDirection,
      runStage,
      createVideo,
      startStoryboard,
      startStock,
      startVoiceover,
      startThumbnail,
      startRender,
      startEngineDoc,
      isEngineLaneMode,
      studioPlan,
      setView,
      autoVoice,
      autoThumb,
      bumpRefresh,
      toast,
      useOwnScript,
      customScript,
      analysisState,
      analysisReport,
      scriptApproved,
      setCreated,draftBlocked,verifyDraft,isDraftScopeCurrent,
    ],
  );

  const resumeStage = useCallback(
    async (stage: Stage) => {
      if (!video || busy) return;
      runningRef.current = true;
      setAnyRunning(true);
      try {
        if (stage === "storyboard") {
          // The retry rides the SAME dispatch law the autopilot ran (the
          // lane's own generation service — engine lanes scaffold, art
          // lanes paint) via engine-retry.ts.
          const boarded = await runStage("storyboard", () =>
            retryStoryboardLeg(video.id, video.renderMode),
          );
          if (boarded) bumpRefresh();
        } else if (stage === "stock") {
          const stocked = await runStage("stock", () => startStock(video.id));
          if (stocked) bumpRefresh();
        } else if (stage === "voiceover") {
          const voiced = await runStage("voiceover", () =>
            startVoiceover(video.id),
          );
          if (voiced) bumpRefresh();
        } else if (stage === "thumbnail") {
          const thumbed = await runStage("thumbnail", () =>
            startThumbnail(video.id),
          );
          if (thumbed) bumpRefresh();
        } else if (stage === "render") {
          const rendered = await runStage("render", () =>
            startRender(video.id, video.renderMode),
          );
          if (rendered) bumpRefresh();
        }
      } finally {
        runningRef.current = false;
        setAnyRunning(false);
      }
    },
    [video, busy, runStage, retryStoryboardLeg, startStock, startVoiceover, startThumbnail, startRender, bumpRefresh]
  );

  const handleBatch = useCallback(
    async () => {
      if (!topic.trim() || batchRunning||draftBlocked) return;
      if(renderMode==="whiteboard"&&reviewedWb){toast({title:"Reviewed Whiteboard draft is for one video",description:"Clear the review before creating an unrelated AI series.",variant:"destructive"});return;}
      const proof=verifyDraft?await verifyDraft():null;
      if(verifyDraft&&!proof){toast({title:"Review and save your draft first",description:"No production was started.",variant:"destructive"});return;}
      if(!alive.current||isDraftScopeCurrent&&!isDraftScopeCurrent())return;
      setBatchRunning(true);
      setError(null);
      try {
        const d = await api<{ queued: number; angles: string[] }>("/api/videos/batch", {
          method: "POST",headers:draftSubmissionHeaders(proof),
          body: JSON.stringify({
            topic,
            count: batchCount,
            niche,
            tone,
            length,
            voice,
            ttsSpeed: speed,
            thumbStyle,
            channelId: channelId !== "none" ? channelId : null,
            characterId: characterId !== "none" ? characterId : null,
            format,
            renderMode,
            lane: compatibleLane(generationLane(pickedType, format, renderMode, characterId !== "none"), format, renderMode),
          }),
        });
        if(!alive.current||isDraftScopeCurrent&&!isDraftScopeCurrent())return;
        if(d.queued>0)setCreated(true);
        toast({
          title: `Series queued — ${d.queued} videos`,
          description: d.angles.slice(0, 3).join(" · ") + (d.angles.length > 3 ? " …" : ""),
        });
        bumpRefresh();
        setView("library");
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Series batch failed";
        setError(msg);
        toast({ title: "Series batch failed", description: msg, variant: "destructive" });
      } finally {
        setBatchRunning(false);
      }
    },
    [topic, batchRunning, batchCount, niche, tone, length, voice, speed, thumbStyle, channelId, characterId, format, renderMode, pickedType, toast, bumpRefresh, setView,setCreated,draftBlocked,verifyDraft,isDraftScopeCurrent,reviewedWb]
  );

  const tags = video?.tags
    ? video.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
    : [];
  // The production line belongs to the created project even when the
  // creator starts drafting a different type in the picker.
  const projectMode = video?.renderMode ?? renderMode;
  const projectStory = video ? video.format === "story" : isStory;
  const projectLane = video
    ? generationLane(video.lane, video.format, projectMode, !!video.characterId)
    : selectedLane;
  const projectPlan = requiresStudioPlan(projectLane);
  const projectNative = projectMode === "graphics" || projectMode === "whiteboard";
  const stages: Stage[] = projectPlan
    ? ["script"]
    : !projectStory
      ? ["script", "voiceover", "thumbnail"]
      : projectMode === "slides"
        ? ["script", "voiceover", "thumbnail", "render"]
        : projectMode === "stock"
          ? ["script", "storyboard", "stock", "voiceover", "thumbnail", "render"]
          : ["script", "storyboard", "voiceover", "thumbnail", "render"];
  const allDone = !!video && !projectPlan && stageState.script === "done" &&
    (projectStory ? video.hasVideo : ((!autoVoice || video.hasVoiceover) && (!autoThumb || video.hasThumbnail)));

  // Check if the TTS provider is missing an API key (ignoring localhost)
  const ttsConfig = aiConfig?.capabilities?.tts;
  const isLocalTts =
    ttsConfig?.baseUrl?.includes("localhost") ||
    ttsConfig?.baseUrl?.includes("127.0.0.1");
  const missingTtsKey =
    ttsConfig?.provider === "openai" && !ttsConfig?.hasKey && !isLocalTts;

  const motionSummary =
    motion.mode === "off"
      ? "Static frames"
      : motion.mode === "zoom"
        ? "Zoom moves"
        : motion.mode === "pan"
          ? "Pan moves"
          : "Smart motion";
  const transitionSummary = `${
    transition.style ? transition.style.replace(/-/g, " ") : "fade"
  } transitions`;

  return (
    <div className="grid min-w-0 grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left — configuration (guided brief, T-4.3). Sticky only when the
          column actually fits the viewport: step 3 stacks narration + art
          direction + review + destination ≈ 1300px, so a pinned card would
          push the Run/Next controls out of reach on a laptop. The scroll
          clamp keeps it reachable while preserving the pinned feel when it
          fits (R2 GUI audit, defect 4). */}
      <Card className="glass min-w-0 rounded-2xl p-5 lg:col-span-5 h-fit lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto tf-scroll-bar">
        <div className="flex items-center gap-2 mb-4">
          <div className="h-9 w-9 rounded-xl bg-brand-gradient flex items-center justify-center glow-brand-soft shrink-0">
            <Wand2 className="h-4.5 w-4.5 text-white" />
          </div>
          <div>
            <h2 className="font-semibold leading-tight">Video Blueprint</h2>
            <p className="text-xs text-muted-foreground">
              A guided brief · step {step + 1} of {STEPS.length}
            </p>
          </div>
        </div>

        {/* Step rail — click a completed step to revisit it */}
        <nav aria-label="Brief steps" className="mb-4">
          <ol className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            {STEPS.map((s, i) => {
              const state = i === step ? "current" : i < step ? "done" : "todo";
              return (
                <li key={s.label}>
                  <button
                    type="button"
                    disabled={busy || i > step}
                    onClick={() => setStep(i)}
                    aria-current={state === "current" ? "step" : undefined}
                    className={clsx(
                      "tf-focusable w-full rounded-xl border px-2 py-2 text-left transition-colors",
                      state === "current" && "border-primary/50 bg-primary/10",
                      state === "done" && "border-white/12 bg-white/4 hover:bg-white/8",
                      state === "todo" && "border-white/8 bg-transparent opacity-50",
                    )}
                  >
                    <span
                      className={clsx(
                        "flex items-center gap-1.5 text-xs font-semibold leading-none",
                        state === "current" ? "text-primary" : "text-white/70",
                      )}
                    >
                      <span
                        className={clsx(
                          "h-4.5 w-4.5 rounded-full flex items-center justify-center text-xs shrink-0",
                          state === "current" && "bg-primary text-white",
                          state === "done" && "bg-emerald-400/20 text-emerald-300 border border-emerald-400/40",
                          state === "todo" && "bg-white/8 text-white/50 border border-white/12",
                        )}
                      >
                        {state === "done" ? <Check className="h-3 w-3" /> : i + 1}
                      </span>
                      {s.label}
                    </span>
                    <span className="block text-xs text-muted-foreground mt-1 truncate">
                      {s.hint}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {controller&&<PrivateCreationDraftStatus controller={controller} label="Private common creation draft"/>}
        {warningNeedsReview&&controller?.phase==="saved"&&<div className="rounded-lg border border-amber-400/30 p-3 text-sm"><p>Review the cleared library choices. A missing or revoked soundtrack will stay off; no replacement is selected automatically.</p><Button type="button" variant="outline" size="sm" onClick={controller.acknowledgeWarning}>Use these reviewed choices</Button></div>}
        <p className="text-xs text-muted-foreground">Legacy browser drafts are no longer restored automatically, to protect account privacy.</p>
          <section aria-label="Production steps" className="rounded-xl border border-primary/20 bg-primary/5 p-3">
            <p className="text-sm font-semibold">{LANE_UI_META[selectedLane].title}</p>
            <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {generationFlows[selectedLane].map(([, label], index) => (
                <li key={label}><span className="text-primary">{index + 1}. </span>{label}</li>
              ))}
            </ol>
            {studioPlan && <p className="mt-2 text-xs">Launch opens your {selectedLane === "podcast" ? "episode" : "campaign"} editor after the first draft. Review the plan there before generating audio or rendering.</p>}
          </section>
          {step === 0 && (
            <>
          <SectionLabel
            title="What are you making?"
            hint="Choose the type of video first — every later step adapts to it"
          />
          {personalDraft?.hasDraft&&selectedLane!=="slides"&&<div className="rounded-lg border p-3"><p>Continue your authored Slides draft: {personalDraft.draft.form.topic||"Untitled private draft"}</p><Button type="button" size="sm" variant="outline" onClick={()=>{const type=VIDEO_TYPES.find(t=>t.id==="slides");if(type){setFormat(type.format);setRenderMode(type.renderMode);setPickedType(type.id);}}}>Resume authored Slides draft</Button></div>}
          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2.5">
            {VIDEO_TYPES.map((t) => {
              const active = t.id === selectedLane;
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={busy}
                  aria-pressed={active}
                  onClick={() => {
                    setFormat(t.format);
                    setRenderMode(t.renderMode);
                    setPickedType(t.id);
                  }}
                  className={clsx(
                    "rounded-xl border p-3 text-left transition-all overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
                    active
                      ? "border-primary/50 bg-primary/8 glow-brand-soft"
                      : "border-white/10 bg-white/3 hover:border-white/25",
                  )}
                >
                  <div className="relative aspect-video rounded-lg overflow-hidden bg-white/5 mb-3">
                    <img
                      src={t.preview}
                      alt=""
                      aria-hidden="true"
                      className={clsx(
                        "h-full w-full object-cover transition-all duration-300",
                        active ? "opacity-100" : "opacity-75 saturate-[0.85]",
                      )}
                    />
                    {active && (
                      <div className="absolute inset-0 ring-1 ring-inset ring-primary/40 rounded-lg" />
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Icon className={clsx("h-4 w-4", t.accent)} />
                    <span className="text-sm font-medium">{t.title}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-snug">
                    {t.desc}
                  </p>
                  <p className="text-xs mt-1 leading-snug text-foreground/80">
                    <span className="text-muted-foreground">Best for: </span>
                    {t.bestFor}
                  </p>
                  {/* §6.5 honest capability UX — the registry declares what
                      this lane requires and (for character) how it can
                      truthfully run; the chips render straight from it. */}
                  <LaneTruthChips lane={t.id} />
                </button>
              );
            })}
          </div>
          {selectedLane === "slides" && personalDraft&&<div aria-label="Private authored creation draft" className="rounded-lg border p-3 text-sm space-y-2"><p>{({loading:"Loading your private draft…",ready:"Ready",saved:"Saved to your account",unsaved:"Unsaved changes",saving:"Saving…",error:"Unsaved draft — retry",conflict:"Draft conflict — reload saved version"})[personalDraft.phase]}</p>{personalDraft.message&&<p role="alert">{personalDraft.message}</p>}{personalDraft.warning&&<p role="status">{personalDraft.warning}</p>}{personalDraft.draft.form.created&&<p>This draft has already created a saved project. Review before creating another.</p>}<p className="text-xs text-muted-foreground">Only unsaved creation inputs are stored. Saved projects are not modified or deleted.</p><div className="flex flex-wrap gap-2">{personalDraft.phase==="error"&&<Button type="button" size="sm" variant="outline" onClick={personalDraft.retry}>Retry saving draft</Button>}{personalDraft.phase==="conflict"&&<Button type="button" size="sm" variant="outline" onClick={personalDraft.reload}>Reload saved draft</Button>}{personalDraft.hasDraft&&<Button type="button" size="sm" variant="outline" disabled={personalDraft.phase==="saving"} onClick={personalDraft.discard}>Discard private draft</Button>}</div></div>}
          {selectedLane === "slides" && (!personalDraft||personalDraft.hydrated&&personalDraft.phase!=="loading") && <AuthoredSlidesCreate key={personalDraft?.generation??0} disabled={busy||personalDraft?.discarding} onCreated={(v)=>{bumpRefresh();useAppStore.getState().setFocusVideoId(v.id);setView("storyboard");}}/>}
          {/* G5 — the character lane is only REAL once a cast member rides
              the brief: without one the honest truth is a Scene story (the
              highlight logic already says so). Saying it out loud beats a
              silent mismatch — and the Cast path is one click away. */}
          {pickedType === "character" && characterId === "none" && (
            <div
              role="note"
              aria-label="Character animation needs a cast character"
              className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-amber-400/25 bg-amber-400/8 px-3 py-2.5 text-xs text-amber-200/90"
            >
              <PersonStanding className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 leading-snug">
                Character animation needs a cast character — pick one on the Launch step. Without one, the preview runs as a Scene story using still images.
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 border-amber-400/30 text-amber-200 hover:bg-amber-400/10"
                onClick={() => setView("cast")}
              >
                Open Cast
              </Button>
            </div>
          )}
          {/* ADR 0003 (Gate D) — the advisory engine recommendation: pure,
              registry-capability-driven, and rendered as a suggestion with
              its reason. It NEVER selects a lane — the picked card decides;
              the user's explicit choice is the only authority. */}
          {characterId !== "none" && pickedType !== "character" &&
            (() => {
              const rec = recommendLanes({ hasCastCharacter: true });
              if (!hasDifferentiatedRecommendation(rec)) return null;
              const top = rec.recommendations[0];
              const topMeta = LANE_UI_META[top.lane];
              return (
                <div
                  role="note"
                  aria-label="Advisory lane recommendation"
                  className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-sky-400/25 bg-sky-400/8 px-3 py-2.5 text-xs text-sky-200/90"
                >
                  <span className="min-w-0 flex-1 leading-snug">
                    <span className="font-medium">Suggested: {topMeta.title}.</span>{" "}
                    {top.reasons[0]}. Your pick below still decides — this is advice, not a choice.
                  </span>
                </div>
              );
            })()}
          <p className="text-xs text-muted-foreground leading-relaxed pt-1">
            Nothing is generated yet — this only sets what the brief builds.
            You can still fine-tune the render style on the next steps.
          </p>
            </>
          )}

        <div className="space-y-4">
          {step === 1 && (
            <>
          <div className="space-y-1.5">
            <Label htmlFor="topic">Video topic</Label>
            <Textarea
              id="topic"
              placeholder="e.g. The psychology trick that makes people trust you instantly"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              rows={3}
              maxLength={300}
              disabled={busy}
              className="bg-white/5 resize-none"
            />
            {/* 2026-12 density law — ONE bounded strip: on the narrow blueprint
                column the old wrap stacked a chip wall (one chip per row on
                mobile); the strip scrolls instead. */}
            <div className="flex gap-1.5 overflow-x-auto tf-scroll-bar pb-0.5 pt-1">
              {EXAMPLE_TOPICS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTopic(t)}
                  disabled={busy}
                  className="text-xs rounded-full border border-white/10 bg-white/4 px-2.5 py-1 text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors truncate shrink-0"
                >
                  {t.length > 38 ? t.slice(0, 36) + "…" : t}
                </button>
              ))}
            </div>
          </div>

          {/* Paste-your-own-script block — toggled on shows a textarea that
              replaces AI generation. Used to bypass GLM and ship your own
              copy verbatim into the pipeline. */}
          <div className="rounded-xl border border-white/10 bg-white/3 overflow-hidden">
            <button
              type="button"
              disabled={busy}
              onClick={() => setUseOwnScript((v) => !v)}
              className={clsx(
                "w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors",
                useOwnScript
                  ? "bg-primary/8 hover:bg-primary/10"
                  : "hover:bg-white/4",
              )}
              aria-expanded={useOwnScript}
            >
              <div className="flex items-center gap-2">
                <FileText
                  className={clsx(
                    "h-3.5 w-3.5",
                    useOwnScript ? "text-primary" : "text-muted-foreground",
                  )}
                />
                <span className="text-sm font-medium">Use my own script</span>
                {useOwnScript && (
                  <Badge
                    variant="outline"
                    className="border-primary/40 bg-primary/10 text-primary text-xs font-normal"
                  >
                    skips AI
                  </Badge>
                )}
              </div>
              <ChevronDown
                className={clsx(
                  "h-4 w-4 text-muted-foreground transition-transform",
                  useOwnScript && "rotate-180",
                )}
              />
            </button>

            {useOwnScript && (
              <div className="p-3 pt-0 space-y-2.5">
                <Textarea
                  placeholder="Paste your narration here — production will skip AI generation and use this text verbatim. Title still comes from the topic above. Edit anytime after creation."
                  value={customScript}
                  onChange={(e) => setCustomScript(e.target.value)}
                  rows={8}
                  maxLength={50000}
                  disabled={busy}
                  className="bg-white/5 resize-y font-mono text-[13px] leading-relaxed min-h-[140px]"
                />
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {customScript.trim() ? (
                      <>
                        {customScript.trim().split(/\s+/).filter(Boolean).length} words · {customScript.length.toLocaleString()} chars
                      </>
                    ) : (
                      <>Empty — paste something to enable generation</>
                    )}
                  </span>
                  {customScript && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setCustomScript("")}
                      className="text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {isStory && (
                  <Alert className="border-amber-500/30 bg-amber-500/5 py-2">
                    <AlertDescription className="text-xs text-amber-200/90 leading-relaxed">
                      Custom scripts work with the <strong>Classic</strong> format only — Story mode needs AI to split your text into scenes. Switch the format below or toggle this off.
                    </AlertDescription>
                  </Alert>
                )}

                {/* Analyze button — visible only for Classic format (custom
                    script + story is blocked earlier). The engine must review
                    the script before the user can create a video from it. */}
                {!isStory && customScript.trim() && (
                  <div className="space-y-2.5 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      onClick={analyzeCustomScript}
                      disabled={busy || analysisState === "analyzing"}
                      className="w-full bg-brand-gradient hover:opacity-90 font-medium gap-2"
                    >
                      {analysisState === "analyzing" ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Analyzing script…
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5" />
                          {analysisState === "done" ? "Re-analyze script" : "Analyze script"}
                        </>
                      )}
                    </Button>

                    {/* Analysis report — appears after the engine returns. */}
                    {analysisState === "done" && analysisReport && (
                      <AnalysisReportCard
                        report={analysisReport}
                        approved={scriptApproved}
                        onApprove={() => setScriptApproved(true)}
                        onRevoke={() => setScriptApproved(false)}
                      />
                    )}

                    {analysisState === "error" && analysisError && (
                      <Alert className="border-rose-500/30 bg-rose-500/5 py-2">
                        <AlertDescription className="text-xs text-rose-200/90 leading-relaxed">
                          Analysis failed: {analysisError}
                        </AlertDescription>
                      </Alert>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          </>
          )}

          {step === 2 && (
            <>
          <SectionLabel
            title="Shape, tone & rendering"
            hint="Length and tone — the render style for scene stories"
          />
          {isStory && (
            <div className="space-y-1.5 rounded-xl border border-white/10 bg-white/3 p-3">
              <div className="flex items-center justify-between">
                <Label>Rendering style</Label>
                <Badge
                  variant="outline"
                  className="border-white/15 bg-white/5 text-muted-foreground text-xs"
                >
                  {sceneCountLabel} ·{" "}
                  {LENGTHS.find((l) => l.id === length)?.label ?? length}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {RENDER_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (m.id !== renderMode) setPickedType(null);
                      setRenderMode(m.id);
                    }}
                    className={clsx(
                      "rounded-lg border p-2.5 text-left transition-all",
                      renderMode === m.id
                        ? "border-primary/50 bg-primary/8"
                        : "border-white/10 bg-white/3 hover:border-white/25",
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      {m.id === "kenburns" ? (
                        <Zap className="h-3.5 w-3.5 text-amber-300" />
                      ) : m.id === "stock" ? (
                        <Film className="h-3.5 w-3.5 text-emerald-300" />
                      ) : m.id === "slides" ? (
                        <Presentation className="h-3.5 w-3.5 text-violet-300" />
                      ) : (
                        <Clapperboard className="h-3.5 w-3.5 text-sky-300" />
                      )}
                      <span className="text-[13px] font-medium">{m.label}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 leading-snug">
                      {m.desc}
                    </p>
                  </button>
                ))}
              </div>
              {renderMode === "animated" && (
                <p className="text-xs text-sky-300/90 leading-relaxed">
                  The studio renders the full animated video — every scene is
                  animated via image-to-video (~4 min per scene, tracked live).
                </p>
              )}
              {renderMode === "slides" && (
                <p className="text-xs text-violet-300/90 leading-relaxed">
                  The studio designs a keynote slide deck from your script — one
                  huge-typography beat per scene, rendered vertical 9:16 with no
                  image generation. Pairs best with hard-cut transitions.
                </p>
              )}
              {renderMode === "stock" && (
                <p className="text-xs text-emerald-300/90 leading-relaxed">
                  The studio matches free stock footage (Pexels + Pixabay) to every
                  scene and renders real b-roll — scenes without a match keep their
                  Smart Motion art. Add your free keys in Settings → Stock footage.
                </p>
              )}
            </div>
          )}
          {/* G4 (creation-entry) — the classic lane has NO render-style
              choices of its own (Smart Motion + the thumbnail package are
              pinned): before this card the step rendered only a heading, an
              empty stop in the wizard. The fixed card states what the lane
              really runs — no controls the path can't use. */}
          {!isStory && (
            <div className="space-y-1.5 rounded-xl border border-white/10 bg-white/3 p-3">
              <div className="flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                <Label>Rendering style</Label>
                <Badge
                  variant="outline"
                  className="ml-auto border-white/15 bg-white/5 text-muted-foreground text-xs"
                >
                  Smart Motion · cover image
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Classic narration renders with Smart Motion art and a
                click-worthy cover image — no per-scene choices needed. Your
                narration script, voice and thumbnail style are on the next
                step.
              </p>
            </div>
          )}
          {renderMode === "whiteboard" && directionCatalog && (
            <ProductionDirectionSection
              rows={directionCatalog.rows}
              selected={selectedDirection}
              onSelect={setSelectedDirection}
              disabled={busy}
            />
          )}
          {renderMode === "whiteboard" && directionCatalogUnavailable && (
            <p className="text-xs text-muted-foreground px-1">
              (direction catalogue unavailable)
            </p>
          )}
          </>
          )}

          {step === 3 && (
            <>
          <SectionLabel
            title="Script & narration"
            hint="What gets written and who reads it"
          />
          {selectedLane==="whiteboard"&&<div className="space-y-2">
            <TopicEvidenceReview key={normalizeEvidenceText(topic)} topic={normalizeEvidenceText(topic)} disabled={busy} review={reviewedWb} onReviewed={r=>{if(!alive.current||isDraftScopeCurrent&&!isDraftScopeCurrent())return;setReviewedWb(r);}} onClear={()=>setReviewedWb(null)}/>
            {reviewedWb&&!currentReviewedWb&&<p role="alert" className="text-xs text-amber-300">The topic changed. Review evidence again or clear the review.</p>}
            {currentReviewedWb&&<div className="rounded border p-2 text-xs">
              <p>Reviewed narration becomes one whole claim per native Whiteboard scene. Keep claims concise and drawable. Launch opens the Whiteboard draft; no AI rewrite or render starts automatically. This is current-only creator review, not verified factual truth or export citations.</p>
              <ol className="list-decimal pl-5">{currentReviewedWb.claims.map(c=><li key={c.id}>{c.text}</li>)}</ol>
            </div>}
          </div>}


          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Niche</Label>
              <Select value={niche} onValueChange={setNiche} disabled={busy}>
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
              <Label>Tone</Label>
              <Select value={tone} onValueChange={setTone} disabled={busy}>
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
              <Label>Script length</Label>
              <Select value={length} onValueChange={setLength} disabled={busy}>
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
          </div>

          <div className="space-y-1.5">
            <Label>Narrator voice</Label>
            <VoiceSelectWithPreview
              value={voice}
              onValueChange={setVoice}
              voices={voices}
              disabled={busy}
            />
            {missingTtsKey ? (
              <Alert variant="destructive" className="py-2.5 px-3">
                <AlertDescription className="text-xs leading-relaxed">
                  No API key set for the openai voiceover provider — add it in
                  Settings → AI Providers.
                </AlertDescription>
              </Alert>
            ) : (
              <p className="text-xs text-muted-foreground leading-relaxed">
                Tap the <span className="text-primary">▶</span> next to a voice
                to hear how it sounds before picking. Not feeling these voices?
                After creating, open the video&apos;s Inspector area →{" "}
                <span className="text-foreground/80">Change the voice</span> to
                upload your own audio or paste a voice link from the internet.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Speech speed</Label>
              <span className="text-xs font-medium tabular-nums text-primary">
                {speed.toFixed(1)}x
              </span>
            </div>
            <Slider
              value={[speed]}
              min={0.5}
              max={2}
              step={0.1}
              onValueChange={([v]) => setSpeed(v)}
              disabled={busy}
              aria-label="Speech speed"
            />
          </div>

          {isStory && (
            <>
              <SectionLabel
                title="Art direction"
                hint="Camera movement, transitions, thumbnail look & music"
              />

              <Collapsible open={showAdvanced} onOpenChange={setShowAdvanced}>
                <div
                  className={clsx(
                    "rounded-xl border transition-colors",
                    showAdvanced
                      ? "border-primary/30 bg-primary/[0.06]"
                      : "border-white/10 bg-white/[0.03] hover:border-white/25",
                  )}
                >
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      className="w-full flex items-center gap-2.5 px-3.5 py-3 text-left"
                      aria-expanded={showAdvanced}
                    >
                      <Sparkles className="h-4 w-4 text-primary shrink-0" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium leading-tight">
                          Camera moves & transitions
                        </span>
                        <span className="block text-xs text-muted-foreground truncate">
                          {motionSummary} · {transitionSummary} — tap to adjust
                        </span>
                      </span>
                      <ChevronDown
                        className={clsx(
                          "h-4 w-4 text-muted-foreground transition-transform shrink-0",
                          showAdvanced && "rotate-180",
                        )}
                      />
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="p-3.5 pt-1 space-y-4">
                    <MotionControlsCard
                      value={motion}
                      onChange={setMotion}
                      compact
                      disabled={busy}
                      note={
                        renderMode === "animated"
                          ? "Image Motion applies to Ken Burns renders — the animated mode generates real video per scene instead."
                          : null
                      }
                    />
                    <TransitionControlsCard value={transition} onChange={setTransition} compact disabled={busy} />
                  </CollapsibleContent>
                </div>
              </Collapsible>
            </>
          )}

          <div className="space-y-1.5">
            <Label>Thumbnail style</Label>
            <Select
              value={thumbStyle}
              onValueChange={setThumbStyle}
              disabled={busy}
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

          <MusicPickerCard
            value={music}
            onChange={setMusic}
            compact={isStory}
          />
          </>
          )}

          {step === 4 && (
            <>
          {/* Review summary — the whole brief at a glance before launch */}
          <div className="rounded-xl border border-white/10 bg-white/3 p-3.5">
            <p className="tf-kicker mb-2.5">Your brief</p>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="outline" className="border-white/15 bg-white/5 text-white/80 text-xs">
                {LANE_UI_META[selectedLane].title}
              </Badge>
              {isStory && (
                <Badge variant="outline" className="border-white/15 bg-white/5 text-white/80 text-xs">
                  {RENDER_MODES.find((m) => m.id === renderMode)?.label ?? renderMode}
                </Badge>
              )}
              <Badge variant="outline" className="border-white/15 bg-white/5 text-white/80 text-xs">
                {niche} · {TONES.find((t) => t.id === tone)?.label ?? tone}
              </Badge>
              <Badge variant="outline" className="border-white/15 bg-white/5 text-white/80 text-xs">
                {LENGTHS.find((l) => l.id === length)?.label ?? length}
                {isStory ? ` · ${sceneCountLabel}` : ""}
              </Badge>
              <Badge variant="outline" className="border-white/15 bg-white/5 text-white/80 text-xs">
                {voice} · {speed.toFixed(1)}x
              </Badge>
              {isStory && (
                <Badge variant="outline" className="border-white/15 bg-white/5 text-white/80 text-xs">
                  {motionSummary} · {transitionSummary}
                </Badge>
              )}
              {music.enabled !== false && (
                <Badge variant="outline" className="border-white/15 bg-white/5 text-white/80 text-xs">
                  {music.trackId ? "Pinned track" : "Mood-matched music"}
                </Badge>
              )}
              {castCharacter && (
                <Badge variant="outline" className="border-emerald-400/30 bg-emerald-400/10 text-emerald-300 text-xs">
                  Host: {castCharacter.name}
                </Badge>
              )}
              {channelId !== "none" && (
                <Badge variant="outline" className="border-white/15 bg-white/5 text-white/80 text-xs">
                  {channels.find((c) => c.id === channelId)?.name ?? "Channel"}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-2.5 leading-snug">
              {useOwnScript
                ? "Your pasted script ships verbatim (AI analysis approved)."
                : "AI writes the script from your topic, then the pipeline runs."}
            </p>
          </div>

          <SectionLabel
            title="Destination"
            hint="Where the video lands, and who hosts it"
          />

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Channel (optional)</Label>
              <Select
                value={channelId}
                onValueChange={setChannelId}
                disabled={busy}
              >
                <SelectTrigger className="bg-white/5">
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unassigned</SelectItem>
                  {channels.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Cast (optional)</Label>
              <Select
                value={characterId}
                onValueChange={applyCastVoice}
                disabled={busy}
              >
                <SelectTrigger className="bg-white/5">
                  <SelectValue placeholder="No recurring host" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No recurring host</SelectItem>
                  {characters.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.hasPortrait ? " ✦" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {castCharacter && (
                <p className="text-xs text-emerald-300/90 leading-relaxed">
                  {castCharacter.name} hosts this video — identity is stamped
                  into the storyboard and thumbnail, and the voice defaults to
                  their persona.
                </p>
              )}
            </div>
          </div>

          <div className="pt-1.5 flex flex-col gap-2">
            <Button
              onClick={() => handleGenerate(true)}
              disabled={!topic.trim() || busy || !settingsLoaded||draftBlocked}
              className="bg-brand-gradient hover:opacity-90 font-semibold h-11 glow-brand-soft"
              size="lg"
            >
              {busy ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              ) : (
                <Zap className="h-4.5 w-4.5" />
              )}
              {busy ? "Production running…" : currentReviewedWb ? "Open reviewed Whiteboard draft" : studioPlan ? (selectedLane === "podcast" ? "Open episode planner" : "Open campaign planner") : !isStory ? "Prepare narration package" : "Run full production"}
            </Button>
            <Button
              onClick={() => handleGenerate(false)}
              disabled={!topic.trim() || busy||draftBlocked}
              variant="outline"
              className="border-white/15 bg-white/4 hover:bg-white/10 h-10"
            >
              <FileText className="h-4 w-4" />
              {currentReviewedWb ? "Open reviewed script and scenes" : "Script Only"}
            </Button>
            <p className="text-xs text-muted-foreground text-center leading-relaxed">
              {currentReviewedWb ? "Opens the creator-reviewed pre-render Whiteboard draft. Visuals, audio and export remain separate." : isStory
                ? `Production runs: scene script → storyboard → ${renderMode === "stock" ? "stock b-roll → " : ""}${autoVoice ? "voiceover → " : ""}${autoThumb ? "thumbnail → " : ""}render ${renderMode === "animated" ? "full AI animation" : "MP4"}`
                : `Production runs: script → ${autoVoice ? "voiceover → " : ""}${autoThumb ? "thumbnail → " : ""}ready (configure in Settings)`}
            </p>
          </div>

          {/* Series batch — one topic, a whole series of distinct videos */}
          <div className="rounded-xl border border-white/10 bg-white/3 p-3 space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-white/6 border border-white/10 flex items-center justify-center shrink-0">
                <ListVideo className="h-3.5 w-3.5 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium leading-tight">Series batch</p>
                <p className="text-xs text-muted-foreground leading-snug">
                  One topic → {batchCount} distinct videos, scripts auto-written
                </p>
              </div>
              <div className="ml-auto shrink-0">
                <Select value={String(batchCount)} onValueChange={(v) => setBatchCount(Number(v))} disabled={batchRunning}>
                  <SelectTrigger className="h-8 w-[72px] bg-white/5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[2, 3, 4, 5, 6].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n} videos
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button
              onClick={handleBatch}
              disabled={!topic.trim() || batchRunning || busy || (renderMode==="whiteboard"&&!!reviewedWb)}
              variant="outline"
              className="w-full border-white/15 bg-white/4 hover:bg-white/10 h-10"
            >
              {batchRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <ListVideo className="h-4 w-4" />}
              {batchRunning ? "Queuing series…" : `Generate ${batchCount}-Video Series`}
            </Button>
          </div>
          </>
          )}
        </div>

        {/* Step navigation (T-4.3) — Back / Next; step 4 launches above */}
        <div className="mt-4 pt-4 border-t border-white/8 flex items-center gap-2.5">
          {step > 0 ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={busy}
              className="border-white/15 bg-white/4 hover:bg-white/10"
            >
              <ChevronLeft className="h-4 w-4" />
              Back
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground leading-snug">
              The blueprint saves itself — leave and pick up where you left off.
            </p>
          )}
          <div className="flex-1" />
          {step < STEPS.length - 1 ? (
            <Button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              disabled={!stepValid || busy}
              className="bg-brand-gradient hover:opacity-90 font-semibold"
            >
              Next: {STEPS[step + 1].label}
              <ChevronRight className="h-4 w-4" />
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground text-right leading-snug">
              Review the brief, then launch above.
            </p>
          )}
        </div>
      </Card>

      {/* Right — pipeline & results. When nothing has launched yet the
          column centers its two cards as a group (no giant stretched empty
          panel, no trailing dead column — the 2026-12 layout review). */}
      <div
        className={clsx(
          "min-w-0 lg:col-span-7 space-y-5 flex flex-col",
          !video && !anyRunning && "justify-center",
        )}
      >
        {selectedLane === "slides" && step === 0 && !video && !anyRunning ? <Card className="glass min-w-0 rounded-2xl border-primary/25 p-5 sm:p-6" aria-label="Authored Slides production guide">
          <div className="flex flex-wrap items-start gap-3"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Clapperboard className="h-6 w-6" aria-hidden/></div><div className="min-w-0 flex-1"><p className="text-xs uppercase tracking-wide text-primary">Creator-led production</p><h3 className="text-lg font-semibold">Authored Slides</h3><p className="text-sm text-muted-foreground mt-1">Use your own script and approved visuals. Every draft is editable before any native render.</p></div></div>
          <ol className="mt-4 grid gap-3">{[{title:"Direct or author by hand",detail:"Rule-based direction is available without a model. Model assistance is optional and requires an explicitly selected configured local model."},{title:"Review, edit and save",detail:"Review source evidence, alternate a scene, lock peers and apply only to unsaved fields. Saving a new version retains your previous deck."},{title:"Approve optional narration and audio",detail:"Measured local voice and any original score require separate explicit audition and approval. Music is off by default."},{title:"Preview and export",detail:"Preview a real rendered slide first. The full video starts only when you choose to render."}].map((stage,i)=><li key={stage.title} className="flex min-w-0 items-start gap-3 rounded-xl border border-border bg-background/40 p-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-primary/30 bg-primary/10 text-xs font-semibold text-primary">{i+1}</span><div className="min-w-0"><p className="font-semibold text-sm">{stage.title}</p><p className="break-words text-xs text-muted-foreground mt-1">{stage.detail}</p></div></li>)}</ol><p className="mt-2 text-xs text-muted-foreground">The separate guided production wizard is still available through the normal Next steps. Its provider configuration is independent of this authored path.</p>
        </Card> : <>
        {/* Stepper */}
        <Card className="glass rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-semibold">Production Line</h3>
              <p className="text-xs text-muted-foreground">
                {video
                  ? allDone
                    ? projectStory
                      ? "Video rendered — ready to upload"
                      : "Package complete — ready to upload"
                    : busy ? "Production in progress" : projectPlan ? "Review the first draft in your planner" : "Ready for the next step"
                  : "Waiting for a topic…"}
              </p>
            </div>
            {video && (
              <Button
                variant="outline"
                size="sm"
                className="border-white/15 bg-white/4"
                onClick={() => {
                  useAppStore.getState().setFocusVideoId(video.id);
                  setView(projectPlan ? "storyboard" : "workspace");
                }}
              >
                <Library className="h-3.5 w-3.5" />
                {projectPlan ? "Open planner" : "Open in workspace"}
              </Button>
            )}
          </div>

          <ol
            className={clsx(
              "grid gap-3",
              stages.length > 3
                ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
                : "sm:grid-cols-3",
            )}
          >
            {stages.map((stage, i) => {
              const state = stageState[stage];
              const def = STAGE_DEFS[stage];
              return (
                <li
                  key={stage}
                  className={clsx(
                    "rounded-xl border p-3.5 transition-all duration-300",
                    state === "done" &&
                      "border-emerald-500/25 bg-emerald-500/6",
                    state === "running" &&
                      "border-primary/40 bg-primary/8 glow-brand-soft",
                    state === "error" && "border-red-500/30 bg-red-500/6",
                    state === "idle" && "border-white/8 bg-white/3",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={clsx(
                        "h-8 w-8 rounded-lg flex items-center justify-center shrink-0",
                        state === "done" &&
                          "bg-emerald-500/15 text-emerald-300",
                        state === "running" && "bg-primary/15 text-primary",
                        state === "error" && "bg-red-500/15 text-red-300",
                        state === "idle" && "bg-white/6 text-muted-foreground",
                      )}
                    >
                      {state === "running" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : state === "done" ? (
                        <Check className="h-4 w-4" />
                      ) : state === "error" ? (
                        <X className="h-4 w-4" />
                      ) : (
                        <def.icon className="h-4 w-4" />
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      STEP {i + 1}
                    </span>
                  </div>
                  <p className="text-sm font-medium mt-2.5">{def.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                    {/* S135 — engine lanes scaffold the doc from the landed
                        scenes (native planner, $0); only art lanes paint. */}
                    {projectStory
                      ? stage === "storyboard" && projectNative
                        ? "Builds the engine doc from the scene script (native planner, $0)"
                        : def.storyDesc
                      : def.desc}
                  </p>
                  {state === "error" && video && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mt-2 h-7 text-xs text-red-300 hover:text-red-200 hover:bg-red-500/10 px-2"
                      onClick={() => resumeStage(stage)}
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
          {renderLabel && (
            <p className="mt-3 text-xs text-primary/90 flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" />
              {renderLabel}
            </p>
          )}
          {error && (
            <p className="mt-3 text-xs text-red-300 bg-red-500/8 border border-red-500/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </Card>

        {/* Results */}
        {!video && !anyRunning && (
          // 2026-12 density law — the empty slot sizes to its CONTENT: it is a
          // placeholder, not a panel that absorbs the column's leftover height.
          <Card className="glass rounded-2xl p-6 min-h-[12rem] flex flex-col items-center justify-center text-center">
            <div className="h-12 w-12 rounded-2xl bg-white/4 border border-white/10 flex items-center justify-center">
              <Play className="h-6 w-6 text-muted-foreground" />
            </div>
            <p className="mt-3 font-medium">No production run yet</p>
            <p className="text-sm text-muted-foreground mt-1.5 max-w-sm leading-relaxed">
              Configure the blueprint on the left and launch production. Results
              will stream in here stage by stage.
            </p>
          </Card>
        )}

        {/* What launch does — the pre-run explainer fills the column beside
            the tall blueprint form (no trailing dead column), and doubles as
            onboarding: the full workflow, honestly labeled. Launch itself
            ONLY starts the script stage (the create action queues the
            project and returns); narration, art and shipping are separate
            next steps you run from the video page — 2026-12 P2/P3: the old
            copy implied launch ran all four stages itself. */}
        {!video && !anyRunning && (
          <Card className="glass rounded-2xl p-5">
            <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-3">
              What launch does
            </p>
            <ol className="space-y-3">
              {[
                {
                  icon: Wand2,
                  title: "Script + metadata",
                  when: "Starts now",
                  body: "GLM turns your brief into a titled script with description and tags — story formats get a scene-by-scene breakdown with camera direction.",
                },
                {
                  icon: Mic,
                  title: "Narration",
                  when: "Next step",
                  body: "The default narrator (Voice Studio) records the script; pronunciation overrides apply automatically.",
                },
                {
                  icon: ImageIcon,
                  title: "Cover + scenes",
                  when: "Next step",
                  body: "CogView paints the 16:9 cover; story formats also paint every scene with your cast's identity locked.",
                },
                {
                  icon: Rocket,
                  title: "Ship it",
                  when: "Later, your call",
                  body: "The Inspector's QC gate checks the package, then the Calendar gives it an upload day.",
                },
              ].map((s) => (
                <li key={s.title} className="flex items-start gap-3">
                  <div className="h-8 w-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                    <s.icon className="h-4 w-4 text-primary" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {s.title}{" "}
                      <span
                        className={
                          s.when === "Starts now"
                            ? "ml-1 rounded-full bg-emerald-500/15 text-emerald-400 px-1.5 py-px text-xs font-semibold uppercase tracking-wide"
                            : "ml-1 rounded-full bg-white/5 text-muted-foreground px-1.5 py-px text-xs font-semibold uppercase tracking-wide"
                        }
                      >
                        {s.when}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                      {s.body}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        )}

        {anyRunning && !video && (
          <Card className="glass rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              AI is writing your script…
            </div>
            <Skeleton className="h-6 w-3/4 bg-white/5" />
            <Skeleton className="h-4 w-full bg-white/5" />
            <Skeleton className="h-4 w-5/6 bg-white/5" />
            <Skeleton className="h-4 w-2/3 bg-white/5" />
          </Card>
        )}

        {video && (
          <>
            <Card className="glass rounded-2xl overflow-hidden">
              <div className="p-5 border-b border-white/6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
                      Generated Title
                    </p>
                    <h3 className="text-lg font-bold leading-snug mt-1">
                      {video.title ?? video.topic}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-1.5">
                      {video.niche} · {video.wordCount ?? 0} words ·{" "}
                      {projectStory
                        ? `${video.sceneCount ?? 0} scenes · ${LANE_UI_META[projectLane].title}`
                        : LENGTHS.find((l) => l.id === video.length)?.label ?? video.length}
                    </p>
                  </div>
                  {video.channelName && (
                    <Badge
                      variant="outline"
                      className="border-white/15 bg-white/5 text-muted-foreground"
                    >
                      {video.channelName}
                    </Badge>
                  )}
                </div>
              </div>

              {video.hasVideo && video.videoUrl && (
                <div className="p-5 border-b border-white/6">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-2">
                    Rendered video · {formatDuration(video.videoDuration)}
                  </p>
                  <video
                    controls
                    preload="metadata"
                    src={video.videoUrl}
                    className="w-full rounded-xl border border-white/10 aspect-video bg-black"
                  >
                    Your browser does not support the video element.
                  </video>
                </div>
              )}

              {projectStory && (video.scenes ?? []).length > 0 && (
                <div className="p-5 border-b border-white/6">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-2">
                    Storyboard · {video.sceneCount} scenes
                  </p>
                  <div className="flex gap-2 overflow-x-auto tf-scroll-bar pb-2">
                    {(video.scenes ?? []).map((s) => (
                      <div
                        key={s.index}
                        className="shrink-0 w-40 rounded-xl overflow-hidden border border-white/10 bg-white/3 relative"
                      >
                        {s.imageUrl ? (
                          <img
                            src={s.imageUrl}
                            alt={`Scene ${s.index}: ${s.title}`}
                            className="w-full aspect-video object-cover"
                          />
                        ) : (
                          <div className="w-full aspect-video bg-white/4 flex items-center justify-center">
                            {stageState.storyboard === "running" ? (
                              <Loader2 className="h-5 w-5 animate-spin text-primary" />
                            ) : (
                              <LayoutGrid className="h-5 w-5 text-muted-foreground" />
                            )}
                          </div>
                        )}
                        {s.hasStock && (
                          <div className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded-md bg-black/70 backdrop-blur px-1.5 py-0.5 border border-emerald-500/30">
                            <Film className="h-2.5 w-2.5 text-emerald-300" />
                            <span className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
                              {s.stockSource === "pixabay" ? "Pixabay" : "Pexels"}
                            </span>
                          </div>
                        )}
                        <div className="p-2">
                          <p className="text-xs font-medium truncate">{s.title}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {s.hasStock && s.stockQuery ? `stock: ${s.stockQuery}` : s.caption || s.mood}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {video.hasThumbnail && (
                <div className="px-5 pt-5">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-2">
                    Thumbnail
                  </p>
                  <img
                    src={`/api/videos/${video.id}/thumbnail`}
                    alt={`Generated thumbnail for ${video.title ?? video.topic}`}
                    className="w-full rounded-xl border border-white/10 aspect-video object-cover"
                  />
                </div>
              )}

              {video.hasVoiceover && (
                <div className="p-5">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
                      Voiceover · {formatDuration(video.audioDuration)}
                    </p>
                    <span className="text-xs text-muted-foreground">
                      {voices.find((v) => v.id === video.voice)?.label ??
                        VOICES.find((v) => v.id === video.voice)?.label ??
                        video.voice}
                    </span>
                  </div>
                  <audio
                    controls
                    preload="metadata"
                    src={`/api/videos/${video.id}/voiceover`}
                    className="w-full"
                  >
                    Your browser does not support the audio element.
                  </audio>
                </div>
              )}
            </Card>

            <Card className="glass rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
                <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
                  {projectStory ? "Scene Narration" : "Full Script"}
                </p>
                <div className="flex items-center gap-2">
                  {video.description && !editingScript && (
                    <Badge
                      variant="outline"
                      className="border-white/15 bg-white/5 text-muted-foreground"
                    >
                      SEO description included
                    </Badge>
                  )}
                  {!editingScript && video.script && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={copyScript}
                        disabled={busy}
                        className="h-7 gap-1.5 border-white/15 bg-white/5 text-xs"
                      >
                        {justCopied ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <ClipboardCopy className="h-3.5 w-3.5" />
                        )}
                        {justCopied ? "Copied" : "Copy"}
                      </Button>
                      {!projectStory && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={startEditScript}
                          disabled={busy || scriptSaving}
                          className="h-7 gap-1.5 border-white/15 bg-white/5 text-xs"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {editingScript ? (
                <div className="space-y-3">
                  <Textarea
                    value={draftScript}
                    onChange={(e) => setDraftScript(e.target.value)}
                    rows={12}
                    maxLength={50000}
                    disabled={scriptSaving}
                    autoFocus
                    className="bg-white/5 resize-y font-mono text-[13px] leading-relaxed min-h-[160px]"
                  />
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {draftScript.trim().split(/\s+/).filter(Boolean).length} words · {draftScript.length.toLocaleString()} chars
                    </span>
                    {video.hasVoiceover && (
                      <span className="text-amber-300/80">
                        ⚠ Existing voiceover &amp; render will be reset if you change the script
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={saveScript}
                      disabled={scriptSaving || !draftScript.trim()}
                      className="bg-brand-gradient hover:opacity-90 font-medium gap-1.5"
                    >
                      {scriptSaving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      {scriptSaving ? "Saving…" : "Save script"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingScript(false);
                        setDraftScript("");
                      }}
                      disabled={scriptSaving}
                      className="border-white/15 bg-white/5 text-xs"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto tf-scroll-bar pr-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground/90">
                  {video.script}
                </div>
              )}

              {projectStory && !editingScript && (
                <p className="mt-3 text-xs text-muted-foreground/80 leading-relaxed">
                  Scene-by-scene narration lives in the Storyboard — open the Scene Editor to tweak individual scene lines.
                </p>
              )}

              {tags.length > 0 && !editingScript && (
                <div className="mt-4 pt-4 border-t border-white/6">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-2">
                    SEO Tags
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((t) => (
                      <Badge
                        key={t}
                        variant="secondary"
                        className="bg-white/6 text-muted-foreground border border-white/8 font-normal"
                      >
                        #{t}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            {stages.some(
              (s) =>
                stageState[s] === "idle" &&
                ((s === "storyboard" && !video.hasStoryboard) ||
                  (s === "stock" && video.hasStoryboard && projectMode === "stock") ||
                  (s === "voiceover" && !video.hasVoiceover) ||
                  (s === "thumbnail" && !video.hasThumbnail) ||
                  (s === "render" && !video.hasVideo && projectMode !== "animated"))
            ) &&
              video.status !== "published" && (
                <Card className="glass rounded-2xl p-5">
                  <p className="text-sm font-medium mb-1">
                    Continue the pipeline
                  </p>
                  <p className="text-xs text-muted-foreground mb-3">
                    Finish the remaining stages to complete this video.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {projectStory && projectMode !== "slides" && !video.hasStoryboard && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => resumeStage("storyboard")}
                        className="bg-brand-gradient hover:opacity-90 font-medium"
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                        {projectMode === "whiteboard" ? "Build drawings" : projectMode === "graphics" ? "Build graphics" : "Generate Storyboard"}
                      </Button>
                    )}
                    {projectStory && projectMode === "stock" && video.hasStoryboard && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => resumeStage("stock")}
                        variant="outline"
                        className="border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-200"
                      >
                        <Film className="h-3.5 w-3.5" />
                        Find Stock Footage
                      </Button>
                    )}
                    {!video.hasVoiceover && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => resumeStage("voiceover")}
                        className={clsx(
                          projectStory && video.hasStoryboard
                            ? "bg-brand-gradient hover:opacity-90 font-medium"
                            : "border-white/15 bg-white/4",
                        )}
                        variant={
                          projectStory && video.hasStoryboard ? "default" : "outline"
                        }
                      >
                        <Mic className="h-3.5 w-3.5" />
                        Generate Voiceover
                      </Button>
                    )}
                    {!video.hasThumbnail && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => resumeStage("thumbnail")}
                        variant="outline"
                        className="border-white/15 bg-white/4"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        Generate Thumbnail
                      </Button>
                    )}
                    {projectStory &&
                      !video.hasVideo &&
                      (projectMode === "slides" || video.hasStoryboard) &&
                      video.hasVoiceover && (
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() => resumeStage("render")}
                          variant="outline"
                          className="border-white/15 bg-white/4"
                        >
                          <Clapperboard className="h-3.5 w-3.5" />
                          Render Video
                        </Button>
                      )}
                  </div>
                </Card>
              )}
          </>
        )}
        </>}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- //
// AnalysisReportCard — shows the engine's verdict on a pasted script.
// Verdict colors: approved → emerald, needs_revision → amber, rejected → rose.
// Each issue shows severity icon + category + message + optional suggestion.
// The Approve/Revoke toggle is the user's manual accept/reject of the verdict.
// --------------------------------------------------------------------------- //

// The analyze-script engine's report shape (S106 / P1.2 — the former `any`s).
// Fields the card actually reads are declared; everything else stays out.
interface ScriptIssue {
  severity?: string;
  category?: string;
  message?: string;
  suggestion?: string;
}
interface AnalysisReport {
  verdict?: "approved" | "needs_revision" | "rejected";
  score?: number;
  summary?: string;
  strengths?: string[];
  issues?: ScriptIssue[];
  recommendations?: string[];
  wordCount?: number;
  estimatedDurationSec?: number;
  durationMs?: number;
}

function AnalysisReportCard({
  report,
  approved,
  onApprove,
  onRevoke,
}: {
  report: AnalysisReport | null;
  approved: boolean;
  onApprove: () => void;
  onRevoke: () => void;
}) {
  if (!report) return null;
  const verdict = report.verdict ?? "needs_revision";
  const score = Math.max(0, Math.min(100, Number(report.score) || 0));
  const summary = String(report.summary ?? "");
  const strengths: string[] = Array.isArray(report.strengths) ? report.strengths : [];
  const issues: ScriptIssue[] = Array.isArray(report.issues) ? report.issues : [];
  const recommendations: string[] = Array.isArray(report.recommendations)
    ? report.recommendations
    : [];
  const wordCount = Number(report.wordCount) || 0;
  const estimatedDurationSec = Number(report.estimatedDurationSec) || 0;
  const durationMs = Number(report.durationMs) || 0;

  const verdictColor =
    verdict === "approved"
      ? "border-emerald-500/40 bg-emerald-500/8"
      : verdict === "needs_revision"
      ? "border-amber-500/40 bg-amber-500/8"
      : "border-rose-500/40 bg-rose-500/8";
  const verdictText =
    verdict === "approved"
      ? "text-emerald-300"
      : verdict === "needs_revision"
      ? "text-amber-300"
      : "text-rose-300";
  const verdictLabel =
    verdict === "approved" ? "Approved" : verdict === "needs_revision" ? "Needs revision" : "Rejected";

  // Format duration for display (e.g. "1m 30s" or "30s")
  const fmtDur = (sec: number) => {
    if (sec < 60) return `${sec}s`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return s ? `${m}m ${s}s` : `${m}m`;
  };

  return (
    <div className={`rounded-xl border ${verdictColor} p-3 space-y-3`}>
      {/* Header — verdict, score, summary */}
      <div className="flex items-start gap-3">
        <div className="shrink-0 mt-0.5">
          {verdict === "approved" ? (
            <Check className="h-5 w-5 text-emerald-400" />
          ) : verdict === "needs_revision" ? (
            <Sparkles className="h-5 w-5 text-amber-400" />
          ) : (
            <X className="h-5 w-5 text-rose-400" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className={`text-sm font-semibold ${verdictText}`}>{verdictLabel}</p>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>{wordCount} words</span>
              <span>·</span>
              <span>~{fmtDur(estimatedDurationSec)} narration</span>
              {durationMs > 0 && (
                <>
                  <span>·</span>
                  <span>{(durationMs / 1000).toFixed(1)}s engine</span>
                </>
              )}
            </div>
          </div>
          {summary && (
            <p className="text-[12px] text-foreground/85 leading-relaxed mt-1">
              {summary}
            </p>
          )}
          {/* Score bar */}
          <div className="mt-2 h-1.5 rounded-full bg-white/5 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                verdict === "approved"
                  ? "bg-emerald-500"
                  : verdict === "needs_revision"
                  ? "bg-amber-500"
                  : "bg-rose-500"
              }`}
              style={{ width: `${score}%` }}
            />
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Engine score: <span className={verdictText}>{score}/100</span>
          </p>
        </div>
      </div>

      {/* Strengths */}
      {strengths.length > 0 && (
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-1.5">
            Strengths
          </p>
          <ul className="space-y-1">
            {strengths.map((s, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[12px] text-emerald-200/90 leading-relaxed">
                <Check className="h-3 w-3 mt-0.5 shrink-0 text-emerald-400/80" />
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Issues */}
      {issues.length > 0 && (
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-1.5">
            Issues ({issues.length})
          </p>
          <ul className="space-y-1.5">
            {issues.map((issue, i) => {
              const sev = issue.severity as "blocker" | "warning" | "note";
              const sevColor =
                sev === "blocker"
                  ? "text-rose-300"
                  : sev === "warning"
                  ? "text-amber-300"
                  : "text-sky-300";
              const sevLabel =
                sev === "blocker" ? "Blocker" : sev === "warning" ? "Warning" : "Note";
              return (
                <li
                  key={i}
                  className="rounded-lg border border-white/8 bg-white/3 p-2 text-[12px] leading-relaxed"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge
                      variant="outline"
                      className={`border-current/30 bg-transparent ${sevColor} text-xs font-normal py-0`}
                    >
                      {sevLabel}
                    </Badge>
                    <span className="text-muted-foreground text-xs uppercase tracking-wider">
                      {String(issue.category).replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="mt-1 text-foreground/90">{String(issue.message)}</p>
                  {issue.suggestion && (
                    <p className="mt-1 text-muted-foreground text-xs italic">
                      → {String(issue.suggestion)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Recommendations */}
      {recommendations.length > 0 && (
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-1.5">
            Recommendations
          </p>
          <ul className="space-y-1">
            {recommendations.map((r, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[12px] text-foreground/85 leading-relaxed">
                <Sparkles className="h-3 w-3 mt-0.5 shrink-0 text-amber-400/80" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Approve / Revoke toggle */}
      <div className="pt-2 border-t border-white/8 flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-muted-foreground leading-relaxed">
          {approved ? (
            <span className="text-emerald-300">✓ Approved — you can generate the video.</span>
          ) : verdict === "rejected" ? (
            <span className="text-rose-300">✗ Engine rejected — edit the script and re-analyze.</span>
          ) : verdict === "needs_revision" ? (
            <span className="text-amber-300">Engine flagged issues. Approve anyway or edit and re-analyze.</span>
          ) : (
            <span className="text-emerald-300">Engine approved automatically.</span>
          )}
        </p>
        {verdict !== "approved" && (
          <Button
            type="button"
            size="sm"
            onClick={approved ? onRevoke : onApprove}
            disabled={verdict === "rejected"}
            className={
              approved
                ? "border border-white/15 bg-white/5 text-xs"
                : "bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs"
            }
            variant={approved ? "outline" : "default"}
          >
            {approved ? "Revoke approval" : "Approve anyway"}
          </Button>
        )}
      </div>
    </div>
  );
}
