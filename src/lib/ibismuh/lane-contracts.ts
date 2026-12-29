// lane-contracts.ts — THE SINGLE-SOURCE LANE CONTRACT DATA (master plan
// Phase 1.1, post-f53b8c7).
//
// The six lane contracts used to live TWICE, deliberately: video-lanes.ts
// (the /videos surface — imports ./types) and studio-lanes.ts (the /studio
// pipeline — imports ./studio-catalogs), with the drift law
// (scripts/test-lane-registry-drift.mts) keeping the twins in lockstep.
// Phase 1 retires the copy: the contract OBJECTS, the order, the closed
// vocabularies, and every registry-pure law live HERE, ONCE. The two
// surface adapters derive from this module and keep only what genuinely
// differs per surface:
//
//   video-lanes.ts   — /videos: validates against types.ts catalogs; UI
//                      meta carries theme CLASSES (`accent`) + preview art.
//   studio-lanes.ts  — /studio: validates against studio-catalogs; UI meta
//                      carries canvas HEX (`accentHex`) — canvas renderers
//                      and badges need real colors, not Tailwind classes.
//
// The adapters still re-export every name, so the 35 consumers keep their
// imports untouched. The drift battery remains as the compatibility pin:
// it now asserts BOTH adapters derive from this module (identity, not
// copy) and keeps the semantic-equality net for the surface-specific
// metadata.
//
// Phase 1.3 (registry versioning) also lives here: LANE_CONTRACT_VERSION +
// a canonical fingerprint over the whole contract surface. Plan envelopes
// stamp the fingerprint they were compiled under (plan-envelope.ts) and
// refuse to parse a plan whose stamp disagrees with the live registry —
// an incompatible plan is refused with a named recompile error, never
// silently rendered.

import { canonicalStringify, sha256Hex } from "./canonical";

// ---------- the contract (P1 shape, verbatim from the plan) ----------

export type VideoType =
  | "classic"
  | "story"
  | "whiteboard"
  | "graphics2d"
  | "character"
  | "slides"
  | "advertisement"
  | "podcast";

export interface VideoLaneContract {
  type: VideoType;
  format: "script" | "story";
  /** The row's renderMode truth this preset pins (the RENDER_MODES id). */
  renderMode: string;
  /** Version of the lane's plan document schema (bump on breaking shape). */
  planVersion: number;
  /** The brief shape the lane accepts (api-schemas family id). */
  inputSchema: string;
  /** The content planner stage that writes the lane's plan. */
  planner: string;
  /** The final renderer stage that consumes the plan. */
  renderer: string;
  /** The scene/slide/beat-level preview renderer stage. */
  previewRenderer: string;
  /** The DECLARED fallback chain — every degradation this lane may take,
   *  named. A fallback that is not listed here must not exist silently. */
  fallbackPolicy: string;
  /** The closed capability ids this lane requires to run full-fidelity
   *  (LANE_CAPABILITY_IDS vocabulary). The UI's honesty badges read this. */
  capabilities: readonly string[];
  /** The DECLARED lane modes — every way this lane can truthfully run.
   *  Absent = the lane runs exactly one way. Character declares its
   *  rig/fallback split here; the UI and the manifest must surface it. */
  modes?: readonly LaneModeDecl[];
  /** The repair operations the lane supports (closed vocabulary). */
  repairOperations: readonly string[];
  /** The queue job kind this lane's render enqueues. */
  queueJobKind: string;
  /** Stable analytics identity — dashboards read this, never the renderMode. */
  analyticsId: string;
  /** The QC calibration family the lane's renders are judged by. */
  qcProfile: string;
  supportedAspects: readonly string[];
  /** The frame rates this lane's renderer actually produces. */
  supportedFps: readonly number[];

  // ---------- v2 declaration fields (multi-engine master prompt Phase 1, ADR 0001) ----------
  // Additive: no existing field above changed meaning. These declare the
  // engine's honest capability/quality truth for Director recommendation
  // (Gate D), per-engine quality gates (Gate G / ADR 0006) and the Layer-1
  // workspace binding. They are registry METADATA — they do not feed plan
  // compilation, so they stay OUTSIDE the contract fingerprint (see the
  // field partition below LANE_CONTRACT_VERSION).

  /** The engine contract version (semver). Bumped when THIS lane's declared
   *  capabilities/quality criteria change meaning. planVersion (the plan-doc
   *  schema) and LANE_CONTRACT_VERSION (the whole surface) are separate truths. */
  engineVersion: string;
  /** The machine-readable capability block — what the engine can honestly deliver. */
  engineCapabilities: EngineCapabilities;
  /** The per-engine quality criteria (ADR 0006: a criterion without a real,
   *  repo-resident enforcing artifact is a documentation bug — the registry
   *  battery fs-checks every reference). */
  qualityCriteria: readonly LaneQualityCriterion[];
  /** The Layer-1 editing surface that owns the lane (WORKSPACE_COMPONENTS
   *  maps every id to its real component file). */
  workspace: LaneWorkspaceId;
}

// ---------- v2 declaration vocabularies (ADR 0001 / ADR 0006) ----------

/** The provider-capability subset a lane's full-fidelity path may require.
 *  Deliberately the "-provider" slice of LANE_CAPABILITY_IDS so
 *  recommendation and the honesty badges read ONE vocabulary. */
export const ENGINE_PROVIDER_CAPABILITY_IDS = ["image-provider", "voice-provider"] as const;
export type EngineCapabilityProviderId = (typeof ENGINE_PROVIDER_CAPABILITY_IDS)[number];

/** Where a lane's duration truth comes from. No lane declares an invented
 *  numeric cap: narration-led lanes derive their clock from measured
 *  narration (audio-receipt.ts); the real input wall is the api-schemas
 *  script admission limit, carried per lane as inputCharBudget. */
export const ENGINE_DURATION_MODELS = ["measured-narration"] as const;
export type EngineDurationModel = (typeof ENGINE_DURATION_MODELS)[number];

/** The machine-readable capability declaration (Gate D). Aspects/fps truths
 *  are NOT duplicated here — they stay single-sourced in supportedAspects/
 *  supportedFps; duplication would be a second truth to drift. */
export interface EngineCapabilities {
  durationModel: EngineDurationModel;
  /** The lane's script admission wall in characters (api-schemas z.max). */
  inputCharBudget: number;
  /** The engine renders text as a first-class part of its own output
   *  (whiteboard glyphs/text-draw, graphics components/font-metrics, slides
   *  kinetic typography). The story-compositor lanes burn captions as a
   *  render OPTION through the shared caption path — declared false there. */
  nativeText: boolean;
  /** The engine produces its own audio content. Today every lane rides the
   *  shared TTS → audiomix stack (providers/tts.ts, audiomix.ts) — declared
   *  false; the first engine with native audio flips its own truth. */
  nativeAudio: boolean;
  /** Provider capabilities the full-fidelity path needs. MUST equal the
   *  lane's `capabilities` filtered to the provider slice — validated in
   *  validateLaneContractsAgainst and pinned by the registry battery, so
   *  the two statements cannot drift. */
  requiresProvider: readonly EngineCapabilityProviderId[];
  /** A declared deterministic path produces real, admitted output with zero
   *  provider calls (the fallbackPolicy's no-provider ladder is real). A lane
   *  declaring true here must pin at least one ENFORCED battery criterion. */
  deterministicWithoutProvider: boolean;
}

/** Quality-criterion kinds (ADR 0006): deterministic criteria are enforced
 *  by batteries; subjective criteria by the blinded human-evaluation
 *  pattern (the whiteboard blind-vote runbook); provider-gated criteria
 *  stay honestly NOT VERIFIED until a live, cost-decided run exists
 *  (master prompt §13.8). */
export const LANE_QUALITY_CRITERION_KINDS = ["battery", "human-evaluated", "provider-gated"] as const;
export type LaneQualityCriterionKind = (typeof LANE_QUALITY_CRITERION_KINDS)[number];

export const LANE_QUALITY_CRITERION_STATUSES = ["enforced", "not-verified"] as const;
export type LaneQualityCriterionStatus = (typeof LANE_QUALITY_CRITERION_STATUSES)[number];

/** One per-engine quality criterion (Gate G / ADR 0006). */
export interface LaneQualityCriterion {
  id: string;
  label: string;
  /** For kind=battery/human-evaluated: the battery/gate that enforces it.
   *  For kind=provider-gated: the honest-status record that carries the NOT
   *  VERIFIED marker. Always a real repo-resident path — never a prose claim. */
  enforcedBy: string;
  kind: LaneQualityCriterionKind;
  status: LaneQualityCriterionStatus;
}

/** The closed workspace vocabulary (Layer-1 binding). WORKSPACE_COMPONENTS
 *  maps every id to its REAL component file — the registry battery
 *  fs-checks the mapping, so a workspace id without a surface cannot ship. */
export const WORKSPACE_IDS = ["scene-editor", "whiteboard-studio", "graphics-studio", "production-workspace", "advertisement-studio", "podcast-studio"] as const;
export type LaneWorkspaceId = (typeof WORKSPACE_IDS)[number];

export const WORKSPACE_COMPONENTS: Record<LaneWorkspaceId, string> = {
  "scene-editor": "src/components/ibismuh/scene-editor.tsx",
  "whiteboard-studio": "src/components/ibismuh/whiteboard/whiteboard-studio.tsx",
  "graphics-studio": "src/components/ibismuh/graphics/graphics-studio.tsx",
  "production-workspace": "src/components/ibismuh/production-workspace.tsx",
  "advertisement-studio": "src/components/ibismuh/advertisement/advertisement-studio.tsx",
  "podcast-studio": "src/components/ibismuh/podcast/podcast-studio.tsx",
};

/** Overlay disciplines (ADR 0001): registered OVERLAYS on real lanes, never
 *  fake lanes with no renderer (LANE_ORDER stays closed). Evidence paths are
 *  fs-checked by the registry battery. */
export const LANE_OVERLAY_KINDS = ["policy-overlay", "playbook-overlay", "profile-overlay"] as const;
export type LaneOverlayKind = (typeof LANE_OVERLAY_KINDS)[number];

export interface LaneOverlayStage {
  id: string;
  label: string;
  kind: LaneOverlayKind;
  /** The lanes that genuinely carry the overlay today. */
  hostLanes: readonly VideoType[];
  /** Real repo-resident evidence paths (batteries, registries, runbooks). */
  evidence: readonly string[];
  /** The honest pre-v1 state — what exists and what is still missing. */
  note: string;
}

/** The overlay registry (read-only truth for the Director, the dashboards
 *  and the roadmap). Overlays ADVERTISE here; engines live in LANE_CONTRACTS. */
export const LANE_OVERLAY_STAGES: readonly LaneOverlayStage[] = [
  {
    id: "islamic-history",
    label: "Islamic history content policy",
    kind: "policy-overlay",
    hostLanes: ["classic", "story", "character", "whiteboard"],
    evidence: [
      "src/lib/ibismuh/restricted-subjects.ts",
      "scripts/s55-acceptance-probe.mts",
      "scripts/s55-dense-qc-probe.mts",
    ],
    note: "A verified five-layer content-policy doctrine (compose-time substitution, director prompt, paint-time shot substitution, dense VLM + face-detect frame scan, export ship-gate) — not an engine: it scopes real lanes rather than owning a pipeline. The L4/L5 gates ride all exports platform-wide.",
  },
  {
    id: "advertisement",
    label: "Advertisement direction (spotlight-ad)",
    kind: "playbook-overlay",
    hostLanes: ["story", "classic"],
    evidence: [
      "src/lib/ibismuh/playbooks/registry.ts",
      "scripts/test-playbooks-contract.mts",
      "scripts/test-playbooks-compositor.mts",
    ],
    note: "The DIRECTION overlay (multi-engine S4): the spotlight-ad playbook v1.0.0 stays the visual-direction grammar for story+classic rows, while the ADVERTISEMENT ENGINE itself now exists as a real lane (LANE_CONTRACTS.advertisement — own planner, own QC battery, own workspace, riding the graphics execution). This overlay hosts the playbook on the compositor lanes; the engine hosts the grammar on its own lane.",
  },
  {
    id: "podcast",
    label: "Podcast direction",
    kind: "profile-overlay",
    hostLanes: ["classic"],
    evidence: [
      "src/lib/ibismuh/production-profiles.ts",
      "src/lib/ibismuh/voice-director.ts",
      "src/lib/ibismuh/playbooks/registry.ts",
    ],
    note: "Pre-v1: one production profile (podcast), a podcast voice style in the voice director, and the calm-narration playbook (the calm podcast grammar, classic lane — whose own unsupported list declares audio-reactive visualizers out of its reach). Nothing produces podcast-shaped output (speaker turns, waveform, captions-as-product) — MISSING as a production system per the Phase 0 audit.",
  },
];

/** One declared way a lane can truthfully run (workstream G — capability truth). */
export interface LaneModeDecl {
  id: string;
  /** The honest UI-facing label (e.g. "Rig attached", "Storyboard fallback"). */
  label: string;
  /** The declared condition under which this mode applies. */
  when: string;
}

export interface LaneRegistryIssue {
  lane: VideoType;
  message: string;
}

// ---------- UI metadata base (the surface-shared half) ----------

/** The title/desc/icon trio + the "best for" line both surfaces agree on,
 *  verbatim, once. The accent vocabulary is genuinely surface-specific
 *  (classes vs canvas hex) and stays in the adapters.
 *
 *  `bestFor` (creation-entry task, G7): the plain-language "pick this when
 *  …" sentence the type cards render — it states the lane's REAL strongest
 *  use, never a capability the contract doesn't carry. */
export const LANE_UI_META_BASE: Record<VideoType, { title: string; desc: string; icon: string; bestFor: string }> = {
  classic: {
    title: "Classic narration",
    desc: "AI writes a flowing narration + metadata — classic render with a thumbnail package.",
    icon: "FileText",
    bestFor: "Narration-led pieces — essays, explainers and listicles with a cover image.",
  },
  story: {
    title: "Scene story",
    desc: "Scene-by-scene script and storyboard art — Smart Motion pans & zooms per scene.",
    icon: "Clapperboard",
    bestFor: "Visual stories told scene by scene, with AI-painted art and camera moves.",
  },
  whiteboard: {
    title: "Whiteboard explainer",
    desc: "A hand draws every scene in real time — narrated whiteboard animation.",
    icon: "PenTool",
    bestFor: "Teaching something step by step — tutorials and explainers that build on screen.",
  },
  graphics2d: {
    title: "Motion graphics (2D)",
    desc: "A native 2D engine animates headlines, counters, bar charts and icons from a declarative doc — renders natively at $0 (no image generation); voice and LLM planning ride your configured providers and may be metered.",
    icon: "BarChart3",
    bestFor: "Data and punchy headlines — charts, counters and stats, rendered free of image costs.",
  },
  character: {
    title: "Character animation",
    desc: "Your Cast character performs the story — attach a rigged character and the native rig channel draws it pose-by-pose into every scene; without one, storyboard art carries the scene.",
    icon: "PersonStanding",
    bestFor: "A recurring host or mascot — pick a cast character and it presents your story.",
  },
  slides: {
    title: "Keynote slides",
    desc: "A kinetic-typography slide deck, one designed slide per beat — no image generation.",
    icon: "Presentation",
    bestFor: "Quotes, tips and headlines as a vertical 9:16 deck for Shorts and Reels.",
  },
  advertisement: {
    title: "Advertisement",
    desc: "The spotlight-ad engine: hook, value and proof shots push through to a call to action — rendered natively at $0 on the graphics substrate (no image generation); voice rides your configured providers.",
    icon: "Megaphone",
    bestFor: "Product spotlights, offers and launch announcements that must land a call to action.",
  },
  podcast: {
    title: "Podcast",
    desc: "The podcast engine: your conversation becomes speaker turns, spoken through the shared TTS stack, and every turn renders a waveform visualizer compiled from the REAL audio — natively at $0 on the graphics substrate.",
    icon: "Mic",
    bestFor: "Two-host conversations and interview-style shows, with the audio drawn on screen.",
  },
};

// ---------- the capability + repair vocabularies (closed) ----------

/** Closed capability vocabulary — every id a lane's `capabilities` may use. */
export const LANE_CAPABILITY_IDS = [
  "image-provider",
  "voice-provider",
  "measured-audio",
  "word-anchors",
  "native-rig",
  "chromium-engine",
  "ffmpeg-compositor",
  "image-free-render",
] as const;

/** Closed repair-operation vocabulary — every id a lane's `repairOperations` may use. */
export const LANE_REPAIR_OPERATIONS = [
  "beat-visual",
  "beat-camera",
  "beat-caption",
  "beat-timing",
  "music",
  "scene-art",
  "scene-narration",
  "scene-timing",
  "scene-transition",
  "scene-plan",
  "scene-assets",
  "component-doc",
  "rig-assignment",
  "slide-content",
  "slide-template",
  "reveal-timing",
] as const;

export function isLaneCapability(id: string): boolean {
  return (LANE_CAPABILITY_IDS as readonly string[]).includes(id);
}

export function isLaneRepairOperation(id: string): boolean {
  return (LANE_REPAIR_OPERATIONS as readonly string[]).includes(id);
}

// ---------- THE registry (the only copy of the six contracts) ----------

export const LANE_ORDER: readonly VideoType[] = [
  "classic",
  "story",
  "whiteboard",
  "graphics2d",
  "character",
  "slides",
  "advertisement",
  "podcast",
];

export const LANE_CONTRACTS: Record<VideoType, VideoLaneContract> = {
  classic: {
    type: "classic",
    format: "script",
    renderMode: "kenburns",
    planVersion: 1,
    inputSchema: "brief-script-v1",
    planner: "script-job",
    renderer: "story-compositor",
    previewRenderer: "story-compositor scene preview",
    fallbackPolicy:
      "no provider art → gradient boards; no voice provider → silent render declared in QC; i2v never applies",
    capabilities: ["image-provider", "voice-provider", "measured-audio", "ffmpeg-compositor"],
    repairOperations: ["beat-visual", "beat-camera", "beat-caption", "beat-timing", "music"],
    queueJobKind: "render",
    analyticsId: "lane.classic",
    qcProfile: "story-compositor-v1",
    supportedAspects: ["16:9", "9:16", "1:1"],
    supportedFps: [30],
    engineVersion: "1.0.0",
    engineCapabilities: {
      durationModel: "measured-narration",
      inputCharBudget: 50_000,
      nativeText: false,
      nativeAudio: false,
      requiresProvider: ["image-provider", "voice-provider"],
      deterministicWithoutProvider: true,
    },
    qualityCriteria: [
      {
        id: "golden-parity",
        label: "Deterministic golden parity of the zero-AI render path",
        enforcedBy: "scripts/benchmark-classic.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "narrative-coherence",
        label: "LLM narration/beat coherence — the provider-gated AI half, honestly not measured live",
        enforcedBy: "docs/baselines/mp7-lane-manifest-2026-11-28.json",
        kind: "provider-gated",
        status: "not-verified",
      },
    ],
    workspace: "scene-editor",
  },
  story: {
    type: "story",
    format: "story",
    renderMode: "kenburns",
    planVersion: 1,
    inputSchema: "brief-story-v1",
    planner: "storyboard-job",
    renderer: "story-compositor",
    previewRenderer: "story-compositor scene preview",
    fallbackPolicy:
      "no footage match → Smart Motion art; i2v unavailable → Ken Burns (declared per scene); board flips sweep artifacts",
    capabilities: ["image-provider", "voice-provider", "measured-audio", "ffmpeg-compositor"],
    repairOperations: ["scene-art", "scene-narration", "scene-timing", "scene-transition"],
    queueJobKind: "render",
    analyticsId: "lane.story",
    qcProfile: "story-compositor-v1",
    supportedAspects: ["16:9", "9:16", "1:1"],
    supportedFps: [30],
    engineVersion: "1.0.0",
    engineCapabilities: {
      durationModel: "measured-narration",
      inputCharBudget: 50_000,
      nativeText: false,
      nativeAudio: false,
      requiresProvider: ["image-provider", "voice-provider"],
      deterministicWithoutProvider: true,
    },
    qualityCriteria: [
      {
        id: "golden-parity",
        label: "Deterministic golden parity of the zero-AI render path",
        enforcedBy: "scripts/benchmark-story.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "scene-continuity",
        label: "Adjacent-scene continuity checks on the deterministic path",
        enforcedBy: "scripts/s47-continuity-benchmark.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "genre-coverage",
        label: "Genre benchmark coverage of the deterministic path",
        enforcedBy: "scripts/s54-genre-benchmark.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "ai-painted-art",
        label: "CogView-painted art + director shot quality — the provider-gated AI half, honestly not measured live",
        enforcedBy: "docs/baselines/mp7-lane-manifest-2026-11-28.json",
        kind: "provider-gated",
        status: "not-verified",
      },
    ],
    workspace: "scene-editor",
  },
  whiteboard: {
    type: "whiteboard",
    format: "story",
    renderMode: "whiteboard",
    planVersion: 1,
    inputSchema: "brief-story-v1",
    planner: "whiteboard-engine (beat plan + voice anchors)",
    renderer: "whiteboard-engine",
    previewRenderer: "whiteboard single-scene preview (720p/24fps, no music bed)",
    fallbackPolicy:
      "no ASR word anchors → silencedetect runs → word-proportional estimate (declared in the anchors' timingSource)",
    capabilities: ["voice-provider", "measured-audio", "word-anchors", "chromium-engine", "image-free-render"],
    repairOperations: ["scene-plan", "scene-assets", "scene-timing"],
    queueJobKind: "whiteboard",
    analyticsId: "lane.whiteboard",
    qcProfile: "whiteboard-engine-v1",
    supportedAspects: ["16:9", "9:16", "1:1"],
    supportedFps: [24, 30],
    engineVersion: "1.0.0",
    engineCapabilities: {
      durationModel: "measured-narration",
      inputCharBudget: 50_000,
      nativeText: true,
      nativeAudio: false,
      requiresProvider: ["voice-provider"],
      deterministicWithoutProvider: true,
    },
    qualityCriteria: [
      {
        id: "stroke-authenticity",
        label: "Pixel-evidence hand-drawing proof (no wipe-animation impersonation)",
        enforcedBy: "scripts/wb-real-hand-gate.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "anchors-parity",
        label: "Word-anchor timing parity across the ASR/silencedetect ladder",
        enforcedBy: "scripts/test-whiteboard-anchors-parity.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "trace-admission",
        label: "The §6.1 unified admission walls (PNG/JPEG/WebP/SVG) fail closed",
        enforcedBy: "scripts/test-whiteboard-trace.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "camera-choreography",
        label: "Camera director group/choreography laws",
        enforcedBy: "scripts/test-whiteboard-camera-groups.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "reconstruction-quality",
        label: "Provider-neutral reconstruction quality benchmark",
        enforcedBy: "scripts/wb-recon-quality-benchmark.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "release-gate",
        label: "The whiteboard release gate (golden parity + receipts)",
        enforcedBy: "scripts/wb-release-gate.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "teaching-clarity",
        label: "Blinded human evaluation of teaching clarity (Krippendorff-α gate)",
        enforcedBy: "docs/runbooks/whiteboard-blind-vote.md",
        kind: "human-evaluated",
        status: "enforced",
      },
    ],
    workspace: "whiteboard-studio",
  },
  graphics2d: {
    type: "graphics2d",
    format: "story",
    renderMode: "graphics",
    planVersion: 1,
    inputSchema: "brief-story-v1",
    planner: "graphics-engine (declarative doc)",
    renderer: "graphics-engine",
    previewRenderer: "graphics-engine doc preview",
    fallbackPolicy:
      "doc rejected → named parser error (never silent); resume fingerprint mismatch → fail-closed re-render",
    capabilities: ["voice-provider", "measured-audio", "chromium-engine", "image-free-render"],
    repairOperations: ["component-doc"],
    queueJobKind: "graphics",
    analyticsId: "lane.graphics2d",
    qcProfile: "graphics-engine-v1",
    supportedAspects: ["16:9", "9:16", "1:1"],
    supportedFps: [30],
    engineVersion: "1.0.0",
    engineCapabilities: {
      durationModel: "measured-narration",
      inputCharBudget: 50_000,
      nativeText: true,
      nativeAudio: false,
      requiresProvider: ["voice-provider"],
      deterministicWithoutProvider: true,
    },
    qualityCriteria: [
      {
        id: "motion-quality",
        label: "The s123 motion-graphics proof battery (685-pin family)",
        enforcedBy: "scripts/s123-graphics-proof.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "design-system",
        label: "Graphics design-system laws (tokens, one applier, preflight)",
        enforcedBy: "scripts/test-graphics-design-system.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "playbooks-graphics2d",
        label: "Playbook application on the graphics2d lane",
        enforcedBy: "scripts/test-playbooks-graphics2d.mts",
        kind: "battery",
        status: "enforced",
      },
    ],
    workspace: "graphics-studio",
  },
  character: {
    type: "character",
    format: "story",
    // The character preset shares the story compositor path (the rig
    // channel rides INSIDE the kenburns lane) — the REGISTRY makes that
    // sharing explicit instead of two duplicated literals, and the rig-aware
    // channel is declared as this lane's planner/renderer truth.
    renderMode: "kenburns",
    planVersion: 1,
    inputSchema: "brief-story-v1",
    planner: "storyboard-job + native-rig channel",
    renderer: "story-compositor + native-rig channel",
    previewRenderer: "story-compositor scene preview + native-rig channel",
    fallbackPolicy:
      "corrupt rig columns → native rig skipped (logged, never silent); rig unavailable per scene → Ken Burns fallback (declared per scene)",
    capabilities: ["image-provider", "voice-provider", "measured-audio", "native-rig", "ffmpeg-compositor"],
    modes: [
      {
        id: "native-rig",
        label: "Rig attached",
        when: "the scene has a valid rig — the native rig channel performs it pose-by-pose",
      },
      {
        id: "storyboard-fallback",
        label: "Storyboard fallback",
        when: "no valid rig for the scene — storyboard art carries it, declared per scene, never silent",
      },
    ],
    repairOperations: ["scene-art", "scene-narration", "scene-timing", "rig-assignment"],
    queueJobKind: "render",
    analyticsId: "lane.character",
    qcProfile: "story-compositor-v1",
    supportedAspects: ["16:9", "9:16", "1:1"],
    supportedFps: [30],
    engineVersion: "1.0.0",
    engineCapabilities: {
      durationModel: "measured-narration",
      inputCharBudget: 50_000,
      nativeText: false,
      nativeAudio: false,
      requiresProvider: ["image-provider", "voice-provider"],
      deterministicWithoutProvider: true,
    },
    qualityCriteria: [
      {
        id: "rig-movement",
        label: "The rig actually MOVES — pixel-proof benchmark",
        enforcedBy: "scripts/benchmark-character.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "rig-smoke",
        label: "K1 native rig grammar/compose/render smoke",
        enforcedBy: "scripts/k1-rig-smoke.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "blind-rubric",
        label: "Blinded human rubric on rig output",
        enforcedBy: "docs/audits/k1-blind-rubric.md",
        kind: "human-evaluated",
        status: "enforced",
      },
      {
        id: "native-sync",
        label: "Phoneme-level lip-sync — honestly a 5-shape art swap today; provider/cost decision pending",
        enforcedBy: "docs/baselines/mp7-lane-manifest-2026-11-28.json",
        kind: "provider-gated",
        status: "not-verified",
      },
    ],
    workspace: "scene-editor",
  },
  slides: {
    type: "slides",
    format: "story",
    renderMode: "slides",
    planVersion: 1,
    inputSchema: "brief-story-v1",
    planner: "slides-deck (LLM plan) + kinetic pass",
    renderer: "slides-deck (+ kinetic clips)",
    previewRenderer: "slides-deck slide preview",
    fallbackPolicy:
      "kinetic clip failed/over wall → still deck with camera moves (declared per scene); deck geometry pinned 9:16",
    capabilities: ["voice-provider", "measured-audio", "chromium-engine", "image-free-render"],
    repairOperations: ["slide-content", "slide-template", "reveal-timing"],
    queueJobKind: "render",
    analyticsId: "lane.slides",
    qcProfile: "story-compositor-v1",
    supportedAspects: ["9:16"],
    supportedFps: [30],
    engineVersion: "1.0.0",
    engineCapabilities: {
      durationModel: "measured-narration",
      inputCharBudget: 50_000,
      nativeText: true,
      nativeAudio: false,
      requiresProvider: ["voice-provider"],
      deterministicWithoutProvider: true,
    },
    qualityCriteria: [
      {
        id: "psnr-golden",
        label: "Golden slide-render parity at PSNR ≥ 30 dB",
        enforcedBy: "scripts/benchmark-slides.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "llm-deck-planner",
        label: "The LLM deck planner half — deliberately unmeasured live (provider cost decision pending)",
        enforcedBy: "docs/baselines/mp7-lane-manifest-2026-11-28.json",
        kind: "provider-gated",
        status: "not-verified",
      },
    ],
    workspace: "production-workspace",
  },
  advertisement: {
    type: "advertisement",
    // THE SHARED EXECUTION LAW (the kenburns precedent, S4): the advertisement
    // engine's doc IS a GraphicsDoc — the planner compiles the spotlight
    // grammar into the graphics contract and every render, draft, QC and
    // delivery path rides the graphics lane's machinery UNTOUCHED (the Gate-H
    // proof: registering the engine touched no renderer, no queue handler, no
    // render route). The identity lives in the lane column (ADR 0004) — the
    // row's (format, renderMode) pair stays the execution truth, exactly the
    // way character shares kenburns with story.
    format: "story",
    renderMode: "graphics",
    planVersion: 1,
    inputSchema: "brief-story-v1",
    planner: "advertisement-engine (spotlight grammar)",
    renderer: "graphics-engine (ad doc through the shared substrate)",
    previewRenderer: "graphics-engine doc preview",
    fallbackPolicy:
      "doc rejected → named parser error (never silent); no voice provider → silent draft render declared; pacing violations → declared in the ad QC receipt, never silent",
    capabilities: ["voice-provider", "measured-audio", "chromium-engine", "image-free-render"],
    repairOperations: ["component-doc"],
    queueJobKind: "graphics",
    analyticsId: "lane.advertisement",
    qcProfile: "advertisement-engine-v1",
    supportedAspects: ["16:9", "9:16", "1:1"],
    supportedFps: [30],
    engineVersion: "1.0.0",
    engineCapabilities: {
      durationModel: "measured-narration",
      inputCharBudget: 50_000,
      nativeText: true,
      nativeAudio: false,
      requiresProvider: ["voice-provider"],
      deterministicWithoutProvider: true,
    },
    qualityCriteria: [
      {
        id: "hook-strength",
        label: "The opening hook scores on the deterministic hook law and is cliché-free",
        enforcedBy: "scripts/test-advertisement-engine.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "cta-lands",
        label: "The call to action lands on the closing shot (the playbook's cta-present check, engine-enforced)",
        enforcedBy: "scripts/test-advertisement-engine.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "pacing",
        label: "Spotlight pacing — every shot's estimate stays inside the ad pacing band",
        enforcedBy: "scripts/test-advertisement-engine.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "substrate-parity",
        label: "The ad doc renders a real MP4 through the shared graphics substrate (chromium + ffmpeg)",
        enforcedBy: "scripts/test-advertisement-engine.mts",
        kind: "battery",
        status: "enforced",
      },
    ],
    workspace: "advertisement-studio",
  },
  podcast: {
    type: "podcast",
    // THE SHARED EXECUTION LAW (S5): the podcast's visual doc IS a
    // GraphicsDoc too — the waveform visualizer compiles from the REAL
    // audio amplitudes into the graphics grammar's bar elements, and every
    // render/draft/QC path rides the graphics machinery untouched (the
    // third member of the story+graphics pair; identity stays the lane
    // column, ADR 0004).
    format: "story",
    renderMode: "graphics",
    planVersion: 1,
    inputSchema: "brief-story-v1",
    planner: "podcast-engine (speaker turns)",
    renderer: "graphics-engine (waveform visualizer through the shared substrate)",
    previewRenderer: "graphics-engine doc preview",
    fallbackPolicy:
      "doc rejected → named parser error (never silent); no voice provider → silent draft render declared; a turn without its WAV renders the speaker card without the waveform (declared in the receipt, re-compile after voiceover adds it)",
    capabilities: ["voice-provider", "measured-audio", "chromium-engine", "image-free-render"],
    repairOperations: ["component-doc"],
    queueJobKind: "graphics",
    analyticsId: "lane.podcast",
    qcProfile: "podcast-engine-v1",
    supportedAspects: ["16:9", "9:16", "1:1"],
    supportedFps: [30],
    engineVersion: "1.0.0",
    engineCapabilities: {
      durationModel: "measured-narration",
      inputCharBudget: 50_000,
      nativeText: true,
      nativeAudio: false,
      requiresProvider: ["voice-provider"],
      deterministicWithoutProvider: true,
    },
    qualityCriteria: [
      {
        id: "speaker-turn-structure",
        label: "The conversation compiles as alternating speaker turns with a named host",
        enforcedBy: "scripts/test-podcast-engine.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "waveform-alignment",
        label: "Every waveform bar IS the real audio amplitude (no invented wave; absent WAV = no wave, declared)",
        enforcedBy: "scripts/test-podcast-engine.mts",
        kind: "battery",
        status: "enforced",
      },
      {
        id: "substrate-parity",
        label: "The podcast doc renders a real MP4 through the shared graphics substrate (chromium + ffmpeg)",
        enforcedBy: "scripts/test-podcast-engine.mts",
        kind: "battery",
        status: "enforced",
      },
    ],
    workspace: "podcast-studio",
  },
};

// ---------- the catalog-parameterized validator ----------

/** The renderModes deliberately shared by more than one preset (the
 *  validator's exception set): each entry is a SHARED EXECUTION, declared
 *  here once so "pinned by more than one preset" stays the alarm for every
 *  OTHER collision.
 *    kenburns  — classic/story/character ride the story compositor (the rig
 *                channel rides INSIDE the compositor lane).
 *    graphics  — graphics2d/advertisement/podcast ride the graphics engine
 *                (the ad spotlight doc and the podcast waveform visualizer
 *                are both GraphicsDocs; S4/S5's Gate-H registrations share
 *                the execution instead of forking it). Identity
 *                disambiguates: the lane column (ADR 0004) is
 *                authoritative; a NULL-column story+graphics row is
 *                ambiguous-with-label in the backfill law below. */
export const SHARED_RENDER_MODES: readonly string[] = ["kenburns", "graphics"];

export function validateLaneContractsAgainst(formatIds: readonly string[], modeIds: readonly string[]): LaneRegistryIssue[] {
  const issues: LaneRegistryIssue[] = [];
  const aspectIds = ["16:9", "9:16", "1:1"];
  const seen = new Set<string>();
  for (const id of LANE_ORDER) {
    const c = LANE_CONTRACTS[id];
    if (seen.has(c.renderMode) && !SHARED_RENDER_MODES.includes(c.renderMode)) {
      issues.push({ lane: id, message: `renderMode "${c.renderMode}" is pinned by more than one preset` });
    }
    seen.add(c.renderMode);
    if (!formatIds.includes(c.format)) {
      issues.push({ lane: id, message: `format "${c.format}" is not a FORMATS id` });
    }
    if (!modeIds.includes(c.renderMode)) {
      issues.push({ lane: id, message: `renderMode "${c.renderMode}" is not a RENDER_MODES id` });
    }
    for (const aspect of c.supportedAspects) {
      if (!aspectIds.includes(aspect)) {
        issues.push({ lane: id, message: `unsupported aspect "${aspect}"` });
      }
    }
    for (const [field, value] of Object.entries({
      inputSchema: c.inputSchema,
      planner: c.planner,
      renderer: c.renderer,
      previewRenderer: c.previewRenderer,
      fallbackPolicy: c.fallbackPolicy,
      qcProfile: c.qcProfile,
      analyticsId: c.analyticsId,
    })) {
      if (typeof value !== "string" || value.trim().length === 0) {
        issues.push({ lane: id, message: `${field} must be a non-empty declaration` });
      }
    }
    if (!Number.isInteger(c.planVersion) || c.planVersion < 1) {
      issues.push({ lane: id, message: "planVersion must be a positive integer" });
    }
    if (!isHeavyJobKind(c.queueJobKind)) {
      issues.push({ lane: id, message: `queueJobKind "${c.queueJobKind}" is not a known job kind` });
    }
    for (const cap of c.capabilities) {
      if (!isLaneCapability(cap)) {
        issues.push({ lane: id, message: `capability "${cap}" is not in the closed vocabulary` });
      }
    }
    for (const op of c.repairOperations) {
      if (!isLaneRepairOperation(op)) {
        issues.push({ lane: id, message: `repair operation "${op}" is not in the closed vocabulary` });
      }
    }
    if (c.repairOperations.length === 0) {
      issues.push({ lane: id, message: "repairOperations must declare at least one operation" });
    }
    if (c.supportedFps.length === 0 || c.supportedFps.some((fps) => !Number.isInteger(fps) || fps <= 0)) {
      issues.push({ lane: id, message: "supportedFps must be a non-empty list of positive integers" });
    }
    for (const mode of c.modes ?? []) {
      for (const [field, value] of Object.entries({ id: mode.id, label: mode.label, when: mode.when })) {
        if (typeof value !== "string" || value.trim().length === 0) {
          issues.push({ lane: id, message: `lane mode ${field} must be a non-empty declaration` });
        }
      }
    }

    // ---------- v2 declaration fields (ADR 0001) ----------

    if (!/^\d+\.\d+\.\d+$/.test(c.engineVersion)) {
      issues.push({ lane: id, message: "engineVersion must be semver (major.minor.patch)" });
    }
    const ec = c.engineCapabilities;
    if (!ENGINE_DURATION_MODELS.includes(ec.durationModel)) {
      issues.push({ lane: id, message: `engineCapabilities.durationModel "${String(ec.durationModel)}" is not in the closed vocabulary` });
    }
    if (!Number.isInteger(ec.inputCharBudget) || ec.inputCharBudget <= 0) {
      issues.push({ lane: id, message: "engineCapabilities.inputCharBudget must be a positive integer" });
    }
    for (const [field, value] of Object.entries({
      nativeText: ec.nativeText,
      nativeAudio: ec.nativeAudio,
      deterministicWithoutProvider: ec.deterministicWithoutProvider,
    })) {
      if (typeof value !== "boolean") {
        issues.push({ lane: id, message: `engineCapabilities.${field} must be a boolean` });
      }
    }
    for (const p of ec.requiresProvider) {
      if (!(ENGINE_PROVIDER_CAPABILITY_IDS as readonly string[]).includes(p)) {
        issues.push({ lane: id, message: `engineCapabilities.requiresProvider "${p}" is not in the closed provider vocabulary` });
      }
    }
    // THE CROSS-LAW: requiresProvider MUST equal the lane's capabilities
    // filtered to the provider slice — one truth, two statements, zero drift.
    const providerSlice = [...c.capabilities.filter((cap) => cap.endsWith("-provider"))].sort();
    if (JSON.stringify([...ec.requiresProvider].sort()) !== JSON.stringify(providerSlice)) {
      issues.push({
        lane: id,
        message: `engineCapabilities.requiresProvider must equal capabilities filtered to "-provider" (${providerSlice.join(", ")})`,
      });
    }
    if (!WORKSPACE_IDS.includes(c.workspace)) {
      issues.push({ lane: id, message: `workspace "${c.workspace}" is not in the closed vocabulary` });
    }
    if (!Array.isArray(c.qualityCriteria) || c.qualityCriteria.length === 0) {
      issues.push({ lane: id, message: "qualityCriteria must declare at least one criterion (ADR 0006)" });
    }
    for (const qc of c.qualityCriteria) {
      for (const [field, value] of Object.entries({ id: qc.id, label: qc.label, enforcedBy: qc.enforcedBy })) {
        if (typeof value !== "string" || value.trim().length === 0) {
          issues.push({ lane: id, message: `quality criterion ${field} must be a non-empty declaration` });
        }
      }
      if (!(LANE_QUALITY_CRITERION_KINDS as readonly string[]).includes(qc.kind)) {
        issues.push({ lane: id, message: `quality criterion kind "${String(qc.kind)}" is not in the closed vocabulary` });
      }
      if (!(LANE_QUALITY_CRITERION_STATUSES as readonly string[]).includes(qc.status)) {
        issues.push({ lane: id, message: `quality criterion status "${String(qc.status)}" is not in the closed vocabulary` });
      }
      if (qc.kind === "provider-gated" && qc.status !== "not-verified") {
        issues.push({
          lane: id,
          message: `provider-gated criterion "${qc.id}" stays honestly NOT VERIFIED until a live, cost-decided run exists (§13.8)`,
        });
      }
      if ((qc.kind === "battery" || qc.kind === "human-evaluated") && qc.status !== "enforced") {
        issues.push({ lane: id, message: `criterion "${qc.id}" (${qc.kind}) must be enforced` });
      }
    }
    if (
      ec.deterministicWithoutProvider &&
      !c.qualityCriteria.some((qc) => qc.kind === "battery" && qc.status === "enforced")
    ) {
      issues.push({
        lane: id,
        message: "a lane declaring deterministicWithoutProvider must pin at least one enforced battery criterion",
      });
    }
  }

  // The overlay registry (ADR 0001): closed ids, real host lanes, honest notes.
  const overlayIds = new Set<string>();
  for (const ov of LANE_OVERLAY_STAGES) {
    if (overlayIds.has(ov.id)) {
      issues.push({ lane: ov.hostLanes[0] ?? LANE_ORDER[0], message: `overlay id "${ov.id}" is declared more than once` });
    }
    overlayIds.add(ov.id);
    if (typeof ov.label !== "string" || ov.label.trim().length === 0 || typeof ov.note !== "string" || ov.note.trim().length === 0) {
      issues.push({ lane: ov.hostLanes[0] ?? LANE_ORDER[0], message: `overlay "${ov.id}" must carry a non-empty label and note` });
    }
    if (ov.hostLanes.length === 0) {
      issues.push({ lane: LANE_ORDER[0], message: `overlay "${ov.id}" must host on at least one real lane` });
    }
    for (const host of ov.hostLanes) {
      if (!LANE_ORDER.includes(host)) {
        issues.push({ lane: LANE_ORDER[0], message: `overlay "${ov.id}" host "${host}" is not a lane in LANE_ORDER (overlays host on real lanes, never fake ones)` });
      }
    }
    if (ov.evidence.length === 0) {
      issues.push({ lane: LANE_ORDER[0], message: `overlay "${ov.id}" must carry evidence` });
    }
  }
  return issues;
}

// ---------- cross-module consumers (registry-pure — no catalog dependency) ----------

/** The engine-lane vocabulary, restated from the registry's renderer stage
 *  ids so the engine-lane resolvers and this table can never drift. */
export const ENGINE_LANE_RENDER_MODES: readonly string[] = ["whiteboard", "graphics"];

/**
 * The heavy-job kinds, declared HERE (P1): the queue's per-org concurrency
 * cap reads this list instead of an inline literal. Every engine lane
 * (chromium + ffmpeg is the same CPU/RAM class — design §3.2) and every
 * compositor render is heavy; graphics joins whiteboard instead of
 * silently bypassing the cap.
 */
export const HEAVY_JOB_KINDS: readonly string[] = [
  "render",
  "short",
  "convert",
  "whiteboard",
  "graphics",
  "studio-render",
  "studio-transition-preview",
  "studio-original-music",
  "studio-slide-direction",
];

export function isHeavyJobKind(kind: string): boolean {
  return (HEAVY_JOB_KINDS as readonly string[]).includes(kind);
}

/**
 * The render geometry law (T-6.8), declared HERE: slides pins 9:16 (the
 * keynote deck geometry) regardless of any request; every other lane
 * honors the requested aspect when legal and falls back to 16:9.
 * video-jobs.ts consumes this instead of an inline ternary.
 */
export function resolveRenderAspect(
  renderMode: string,
  requested: string | null | undefined
): "16:9" | "9:16" | "1:1" {
  if (renderMode === "slides") return "9:16";
  if (requested === "9:16" || requested === "1:1" || requested === "16:9") return requested;
  return "16:9";
}

/** The registry entry for a renderMode (null = not a create-preset mode —
 *  stock/animated are story sub-modes with no preset of their own). */
export function laneByRenderMode(renderMode: string): VideoLaneContract | null {
  for (const id of LANE_ORDER) {
    if (LANE_CONTRACTS[id].renderMode === renderMode) return LANE_CONTRACTS[id];
  }
  return null;
}

// ---------- typed lookup (master plan §4.1 — no lane string invented locally) ----------

/** Type guard: is this string a closed lane id? */
export function isVideoType(value: string): value is VideoType {
  return (LANE_ORDER as readonly string[]).includes(value);
}

/** Registry entry for a lane id, or null when unknown. */
export function resolveLaneOrNull(value: string): VideoLaneContract | null {
  return isVideoType(value) ? LANE_CONTRACTS[value] : null;
}

/** Registry entry for a lane id — FAILS CLOSED on unknown values with a
 *  useful error listing the valid ids. No route, component, queue handler,
 *  or analytics query should invent a lane string locally. */
export function resolveLane(value: string): VideoLaneContract {
  if (isVideoType(value)) return LANE_CONTRACTS[value];
  throw new Error(`unknown lane "${value}" — valid lanes: ${LANE_ORDER.join(", ")}`);
}

// ---------- persistence adapter (master plan §7 — additive compatibility) ----------

export type LaneRowResolution =
  | { status: "resolved"; lane: VideoLaneContract }
  | { status: "ambiguous"; candidates: VideoType[]; message: string }
  | { status: "unknown"; message: string };

/**
 * Resolve a persisted (format, renderMode) row to its lane — the additive
 * compatibility seam while persistence still carries format + renderMode
 * instead of a canonical lane column (master plan §7: backfill only after a
 * migration design review).
 *
 * THE LAW: an unambiguous pair resolves; the story/kenburns pair is
 * AMBIGUOUS (story and character deliberately share it — the rig channel
 * rides inside the compositor lane) and reports its candidates instead of
 * silently picking Ken Burns; an unknown pair fails closed. Nothing here
 * ever defaults.
 */
export function resolveLaneFromRow(format: string, renderMode: string): LaneRowResolution {
  const candidates = LANE_ORDER.filter(
    (id) => LANE_CONTRACTS[id].format === format && LANE_CONTRACTS[id].renderMode === renderMode,
  );
  if (candidates.length === 1) return { status: "resolved", lane: LANE_CONTRACTS[candidates[0]] };
  if (candidates.length > 1) {
    return {
      status: "ambiguous",
      candidates,
      message: `format "${format}" + renderMode "${renderMode}" matches ${candidates.join(", ")} — a canonical lane column is required to disambiguate; no silent Ken Burns default`,
    };
  }
  return {
    status: "unknown",
    message: `no lane pins format "${format}" + renderMode "${renderMode}" — unknown rows fail closed`,
  };
}

// ---------- S2: persisted identity (ADR 0004 — the column is authoritative) ----------

/**
 * The backfill derivation law (ADR 0004): derive a Video row's canonical
 * lane from its legacy (format, renderMode) pair — PURE, idempotent, and
 * auditable (the DB wrapper `scripts/backfill-video-lane.mts` records every
 * decision next to its row id). An unambiguous pair resolves to its lane;
 * the AMBIGUOUS story/kenburns pair labels `story` — the owning lane for
 * the shared compositor input class (the rig channel rides INSIDE the
 * story-compositor lane; a character's storyboard-fallback renders through
 * the same story pipeline) — and the rationale is CARRIED, never silent.
 * An unknown pair derives nothing: the row stays lane-null and lands in the
 * receipt for a human decision. This function never guesses.
 */
export type BackfillDerivation =
  | { status: "resolved"; lane: VideoType }
  | { status: "ambiguous-labeled"; lane: VideoType; rationale: string }
  | { status: "unknown"; message: string };

export function deriveLaneForBackfill(format: string, renderMode: string): BackfillDerivation {
  const row = resolveLaneFromRow(format, renderMode);
  if (row.status === "resolved") return { status: "resolved", lane: row.lane.type };
  if (row.status === "ambiguous") {
    // THE LABEL TABLE (each entry carries its written rationale — a label
    // without a why is a silent default): the owning lane for the shared
    // pair is the lane that existed when the pair was written. A row can
    // only carry the pair from BEFORE the newer lane shipped, so the
    // derivation is deterministic history, never a guess.
    const LABELS: Record<string, { lane: VideoType; rationale: string }> = {
      "story+kenburns": {
        lane: "story",
        rationale:
          "the story+kenburns pair is shared by story and character (the rig channel rides inside the story-compositor lane); the owning lane for the derived identity is story — recorded per ADR 0004, never a silent default",
      },
      // S4/S5: the advertisement AND podcast lanes joined the story+graphics
      // pair. Every row that carries the pair PREDATES both engine lanes
      // (they did not exist when the row was written), so the owning lane is
      // graphics2d — the same deterministic-history law as story+kenburns.
      "story+graphics": {
        lane: "graphics2d",
        rationale:
          "the story+graphics pair is shared by graphics2d, advertisement and podcast (the ad spotlight and the podcast waveform are GraphicsDocs on the shared execution); every row predating the engine lanes is by construction graphics2d — recorded per ADR 0004, never a silent default",
      },
    };
    const key = `${format}+${renderMode}`;
    const label = LABELS[key];
    if (label) return { status: "ambiguous-labeled", lane: label.lane, rationale: label.rationale };
    // An unlabelled ambiguity derives NOTHING (the row stays null and lands
    // in the receipt for a human decision) — surfaced as the unknown shape,
    // with the ambiguity message carried verbatim.
    return { status: "unknown", message: row.message };
  }
  return { status: "unknown", message: row.message };
}

export type LaneRowResolutionWithSource =
  | { status: "resolved"; lane: VideoLaneContract; source: "column" | "derived" }
  | { status: "ambiguous"; candidates: VideoType[]; message: string }
  | { status: "unknown"; message: string };

/**
 * Resolve a persisted row's lane when the canonical column EXISTS (ADR 0004,
 * the one identity law for both surfaces): the column wins; a column value
 * outside the registry fails closed (a corrupt identity is never silently
 * re-derived); only a NULL column falls back to (format, renderMode)
 * derivation, whose ambiguity law stays verbatim — and once the backfill
 * has run, no row reaches that branch (pinned by the registry battery).
 */
export function resolveRowLane(
  laneColumn: string | null | undefined,
  format: string,
  renderMode: string,
): LaneRowResolutionWithSource {
  if (laneColumn !== null && laneColumn !== undefined && laneColumn !== "") {
    if (isVideoType(laneColumn)) return { status: "resolved", lane: LANE_CONTRACTS[laneColumn], source: "column" };
    return {
      status: "unknown",
      message: `lane column "${laneColumn}" is not a registry lane — refusing to re-derive over a persisted identity (fail closed)`,
    };
  }
  const derived = resolveLaneFromRow(format, renderMode);
  return derived.status === "resolved" ? { ...derived, source: "derived" } : derived;
}

// ---------- Phase 1.3: the contract version + capability fingerprint ----------

/**
 * The lane-contract surface version. Bump WHEN a contract edit changes
 * compiled-plan semantics (renderMode, planner/renderer stage ids, qc
 * profile, aspect/fps truths, capability or repair vocabulary) — or when
 * the registry SURFACE itself changes shape (a lane joins LANE_ORDER: S4
 * added advertisement, S5 added podcast — the shared-execution law's
 * members). Either way the stamp moves, persisted stamped plans refuse
 * parsing under the plan-envelope recompile law, and the pin in the
 * registry battery moves WITH the version — a deliberate, documented edit,
 * never accidental. Declaration-only additions (the ADR 0001 v2 fields)
 * do NOT bump it and do NOT move the fingerprint — the projection keeps
 * stamped plans parseable.
 */
export const LANE_CONTRACT_VERSION = 3;

/** The stamp a compiled plan carries: which contract surface produced it. */
export interface LaneContractStamp {
  version: number;
  /** sha256 over the canonical {version, order, contracts} projection. */
  fingerprint: string;
}

/**
 * The fingerprint's field partition (fail-closed): EVERY field on a lane
 * contract must be classified exactly once, or the fingerprint computation
 * throws. Compile-relevant fields move the fingerprint — stamped plans
 * recompile under the plan-envelope refusal law. Declaration-only fields
 * (the ADR 0001 v2 metadata) are read by recommendation/QC/workspaces and
 * do NOT affect what compilation produces, so they stay OUTSIDE the
 * projection and adding them keeps every existing stamped plan parseable.
 */
export const LANE_CONTRACT_COMPILE_FIELDS = [
  "type", "format", "renderMode", "planVersion", "inputSchema", "planner", "renderer",
  "previewRenderer", "fallbackPolicy", "capabilities", "modes", "repairOperations",
  "queueJobKind", "analyticsId", "qcProfile", "supportedAspects", "supportedFps",
] as const;

export const LANE_CONTRACT_DECLARATION_FIELDS = [
  "engineVersion", "engineCapabilities", "qualityCriteria", "workspace",
] as const;

/** sha256 over the canonical serialization of the compile-relevant contract
 *  surface — any COMPILE-relevant edit (vocabulary, order, stage ids,
 *  geometry truths) moves it; declaration-only edits do not. */
export function computeLaneContractFingerprint(): string {
  for (const id of LANE_ORDER) {
    for (const key of Object.keys(LANE_CONTRACTS[id])) {
      if (
        !(LANE_CONTRACT_COMPILE_FIELDS as readonly string[]).includes(key) &&
        !(LANE_CONTRACT_DECLARATION_FIELDS as readonly string[]).includes(key)
      ) {
        throw new Error(
          `lane "${id}" carries unclassified contract field "${key}" — add it to LANE_CONTRACT_COMPILE_FIELDS (it changes compiled plans) or LANE_CONTRACT_DECLARATION_FIELDS (registry metadata only)`,
        );
      }
    }
  }
  const projected: Record<string, Record<string, unknown>> = {};
  for (const id of LANE_ORDER) {
    const c = LANE_CONTRACTS[id] as unknown as Record<string, unknown>;
    const p: Record<string, unknown> = {};
    for (const f of LANE_CONTRACT_COMPILE_FIELDS) {
      if (c[f] !== undefined) p[f] = c[f];
    }
    projected[id] = p;
  }
  return sha256Hex(
    canonicalStringify({
      version: LANE_CONTRACT_VERSION,
      order: LANE_ORDER,
      contracts: projected,
    }),
  );
}

/** The stamp the CURRENT registry would put on a freshly compiled plan. */
export function currentLaneContractStamp(): LaneContractStamp {
  return { version: LANE_CONTRACT_VERSION, fingerprint: computeLaneContractFingerprint() };
}
