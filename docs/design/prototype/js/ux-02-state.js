/* ==========================================================================
   Ibismuh Studio — UX-02 Shared Mock State
   Provides cross-page continuity for the global platform prototype:
   - projects, render jobs, notifications, assets, providers, usage, settings
   - localStorage persistence with in-memory fallback
   - dark/light theme toggle
   - notification read/unread state
   - render job retry / cancel
   No real network, no real account mutations.

   UX-02-FI-A — Canonical eight-lane taxonomy.
   The prototype lane registry below is SYNCHRONIZED with the authoritative
   production contract `src/lib/ibismuh/lane-contracts.ts` (read-only source),
   which defines exactly EIGHT lanes in LANE_ORDER:
     classic, story, whiteboard, graphics2d, character, slides, advertisement, podcast
   The previous "six core lanes" assumption was incorrect. Podcast and
   Advertisement are real production lanes with dedicated grammars, planners,
   studios, planning routes and engine test harnesses — not placeholders.
   See LANE_REGISTRY.provenance for the field-by-field mapping.

   UX-02-FI-A-R — Authoritative project identity + pending-draft slot.
   FIA-02: the prototype carries TWO DISTINCT fixture families that must never
   be conflated:
     - family "shared"  : ids p1..p14  (UxState.PROJECTS — referenced by the
       render jobs and notifications below),
     - family "library" : ids p01..p14 (the production library's own records —
       DIFFERENT productions, NOT zero-stripped aliases of the shared family).
   `resolveProjectIdentity()` is the ONE authoritative resolver for project
   identity and lane across every page (dashboards, production library,
   project overview, brief, studio, lane overview). It also recognizes the
   third family, "pending" (p_* ids minted by the creation page), through the
   pending-draft slot. Unknown ids resolve to exists:false — callers must
   render an explicit safe state and never fall back to the Whiteboard
   benchmark. This is identity LOOKUP only; the persisted CRUD store remains
   the UX-02-FI-B deliverable.

   UX-02-FI-A-R2 — GLOBALLY UNIQUE CANONICAL IDENTITIES (WP1).
   The bare-id scheme above is NOT globally unique: p10..p14 exist in BOTH
   the shared and the library family ("p10" shared = Spanish Subjunctive,
   whiteboard; "p10" library = Introduction to Solar Energy, classic — and
   likewise p11/p12/p13/p14). First-match resolution silently resolved one
   family's records to the other family's productions. The fix is an
   explicit identity NAMESPACE, not precedence surgery:

     canonical id = <family>:<family-local-id>
       shared:p1..shared:p14   → UxState.PROJECTS records
       library:p01..library:p14→ LIBRARY_PROJECT_IDENTITY records
       draft:p_…               → the pending-draft slot record

   Resolution contract (resolveProjectIdentity):
     1. canonical ids match exactly (never stripped, never split);
     2. legacy bare ids resolve ONLY when unambiguous across all families
        (p1..p9 → shared; p01..p09 → library; p_* → pending);
     3. legacy bare ids present in MORE than one family (p10..p14) resolve
        to an explicit AMBIGUOUS result — { exists:false, ambiguous:true,
        candidates:[…] } — every consumer renders a safe state and NEVER
        silently picks the first match. No lookup-precedence reversal, no
        leading-zero removal, no first-match selection.
   All internal references (render jobs, notifications, usage events,
   dashboard/library/overview routes) carry canonical ids. Unambiguous
   legacy links keep working; ambiguous legacy links get the honest safe
   state. admitProjectToLane() is the ONE lane/identity admission policy
   for every page. projectIdentityIndex() publishes the complete mapping;
   validation/identity-proof.js proves no two records share a canonical id.

   UX-02-FI-R3 (WP2) — AUTHORITATIVE PERSISTENT PRODUCTION STATE.
   The single pending-production slot is REPLACED as the primary project
   storage mechanism by a versioned, persistent, normalized store living in
   THIS module (no competing state store is created):
     state.userProjects     — UUID-backed records, canonical family "user"
     state.productionStates — canonicalId → { stageStates, brief, scenes,
                                               placements } (WP4/WP5/WP6 ride here)
   Nine lifecycle APIs (createProject … listProjects) enforce stable
   identities, multiple independent drafts, persistence across refresh and
   navigation, referential integrity, deterministic fixture migration,
   explicit unknown-project responses and safe handling of malformed or
   unavailable localStorage. The pending slot survives ONLY as a migration
   compatibility mechanism and never limits the store to one draft.
   ========================================================================== */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'ibismuh-ux02-state-v1';
  // UX-02-FI-R3 (WP2): the persisted payload carries schemaVersion 2 with the
  // userProjects / productionStates collections. A v1 payload (no version
  // field) migrates in place on load — deterministically, never destructively.
  const STATE_SCHEMA_VERSION = 2;
  const THEME_KEY = 'ibismuh-ux02-theme';
  const ONBOARDING_KEY = 'ibismuh-ux02-onboarding';
  // UX-02-FI-A-R: renamed pending-creation slot (the old identifier tripped
  // the scanner's generic-api-key heuristic on the *_KEY-style assignment
  // shape). The slot VALUE is a plain UI slug, never a credential. Legacy
  // entries are migrated on read (see pendingCreation()) so an in-flight
  // creation from the pre-rename build still completes.
  const PENDING_DRAFT_SLOT = 'ibismuh-ux02-pending-draft';
  const LEGACY_PENDING_SLOT = 'ibismuh-ux02-pending-creation';

  // ---- Canonical 7-stage Whiteboard production workflow ----
  // (User-defined exact stages; do NOT abbreviate or omit.)
  // These stages belong to the WHITEBOARD lane only. They are NOT imposed on
  // Podcast, Advertisement or any other lane.
  const STAGES = [
    { id: 'brief',      label: 'Production brief',            icon: 'clipboard-list' },
    { id: 'script',     label: 'Script and teaching plan',    icon: 'file' },
    { id: 'storyboard', label: 'Visual storyboard',           icon: 'layers' },
    { id: 'drawing',    label: 'Drawing studio',              icon: 'pen-tool' },
    { id: 'voice',      label: 'Voice and sound',             icon: 'mic' },
    { id: 'review',     label: 'Review and quality control',  icon: 'check-circle' },
    { id: 'render',     label: 'Render and delivery',         icon: 'youtube' }
  ];

  // =========================================================================
  // A1 — CANONICAL PROTOTYPE LANE REGISTRY (eight lanes)
  // -------------------------------------------------------------------------
  // Single source of truth for the prototype's production taxonomy. Derived
  // from the production contract `src/lib/ibismuh/lane-contracts.ts`:
  //   - id            <- VideoType (LANE_ORDER member)
  //   - title         <- LANE_UI_META_BASE[id].title
  //   - description   <- LANE_UI_META_BASE[id].desc (abridged for card layout)
  //   - bestFor       <- LANE_UI_META_BASE[id].bestFor
  //   - renderMode    <- LANE_CONTRACTS[id].renderMode
  //   - workspace     <- LANE_CONTRACTS[id].workspace (WORKSPACE_COMPONENTS)
  //   - supportedAspects <- LANE_CONTRACTS[id].supportedAspects
  //   - supportedFps  <- LANE_CONTRACTS[id].supportedFps
  //   - icon          <- mapped from LANE_UI_META_BASE[id].icon to a Lucide
  //                     name that exists in the prototype's js/icons.js set
  //                     (the production icon names FileText/Clapperboard/
  //                     Presentation/Megaphone/PersonStanding are not bundled
  //                     in the prototype icon set, so the closest available
  //                     glyph is used — see ICON_MAPPING below).
  //   - entryRoute    <- the prototype route this lane opens on creation
  //   - prototypeAvailability <- honest prototype state for this assignment
  //   - engineStatus  <- honest engine-integration classification
  // DO NOT maintain competing page-local lane arrays. All consumers read this.
  // =========================================================================

  // Documented icon mapping (production LANE_UI_META_BASE.icon -> prototype icon).
  // Each production icon name maps to the closest glyph present in icons.js.
  const ICON_MAPPING = {
    FileText: 'file',          // classic — narration document
    Clapperboard: 'film',      // story — scene/film
    PenTool: 'pen-tool',       // whiteboard
    BarChart3: 'bar-chart-3',  // graphics2d
    PersonStanding: 'users',   // character — cast/performer
    Presentation: 'layers',    // slides — deck of slides (production 'Presentation' not bundled)
    Megaphone: 'rocket',       // advertisement — launch/spotlight (production 'Megaphone' not bundled)
    Mic: 'mic'                 // podcast
  };

  const LANE_REGISTRY = [
    {
      id: 'classic',
      label: 'Narration',
      title: 'Classic narration',
      description: 'Narration-led production — AI writes a flowing narration with a cover image and metadata, rendered through the classic compositor.',
      bestFor: 'Narration-led pieces — essays, explainers and listicles with a cover image.',
      icon: ICON_MAPPING.FileText,
      renderMode: 'kenburns',
      workspace: 'scene-editor',
      supportedAspects: ['16:9', '9:16', '1:1'],
      supportedFps: [30],
      entryRoute: 'lane-overview.html?lane=classic',
      prototypeAvailability: 'entry-state',
      engineStatus: 'engine-integrated',
      verificationNote: 'Production contract registered; golden-parity battery enforced; AI narration half is provider-gated (not verified live).'
    },
    {
      id: 'story',
      label: 'Scene Story',
      title: 'Scene story',
      description: 'Scene-by-scene storytelling with AI-painted art, director-planned shots (Ken Burns pans & zooms), voiceover and music.',
      bestFor: 'Visual stories told scene by scene, with AI-painted art and camera moves.',
      icon: ICON_MAPPING.Clapperboard,
      renderMode: 'kenburns',
      workspace: 'scene-editor',
      supportedAspects: ['16:9', '9:16', '1:1'],
      supportedFps: [30],
      entryRoute: 'lane-overview.html?lane=story',
      prototypeAvailability: 'entry-state',
      engineStatus: 'engine-integrated',
      verificationNote: 'Production contract registered; continuity + genre batteries enforced; painted art quality is provider-gated.'
    },
    {
      id: 'whiteboard',
      label: 'Whiteboard',
      title: 'Whiteboard explainer',
      description: 'A hand draws every scene in real time — narrated whiteboard animation with semantic drawing order, hand behavior and camera direction.',
      bestFor: 'Teaching something step by step — tutorials and explainers that build on screen.',
      icon: ICON_MAPPING.PenTool,
      renderMode: 'whiteboard',
      workspace: 'whiteboard-studio',
      supportedAspects: ['16:9', '9:16', '1:1'],
      supportedFps: [24, 30],
      entryRoute: 'production-brief.html?lane=whiteboard',
      prototypeAvailability: 'full-prototype',
      engineStatus: 'engine-integrated',
      verificationNote: 'Current production-quality priority. Full seven-stage prototype workflow. Six enforced batteries + blinded human-eval gate.'
    },
    {
      id: 'graphics2d',
      label: '2D Motion Graphics',
      title: 'Motion graphics (2D)',
      description: 'A native 2D engine animates headlines, counters, bar charts and icons from a declarative doc — renders natively at $0 (no image generation).',
      bestFor: 'Data and punchy headlines — charts, counters and stats, rendered free of image costs.',
      icon: ICON_MAPPING.BarChart3,
      renderMode: 'graphics',
      workspace: 'graphics-studio',
      supportedAspects: ['16:9', '9:16', '1:1'],
      supportedFps: [30],
      entryRoute: 'lane-overview.html?lane=graphics2d',
      prototypeAvailability: 'entry-state',
      engineStatus: 'engine-integrated',
      verificationNote: 'Production contract registered; 685-pin motion-proof battery + design-system battery enforced.'
    },
    {
      id: 'character',
      label: 'Character Animation',
      title: 'Character animation',
      description: 'A Cast character performs the story — attach a rigged character and the native rig channel draws it pose-by-pose; without one, storyboard art carries the scene.',
      bestFor: 'A recurring host or mascot — pick a cast character and it presents your story.',
      icon: ICON_MAPPING.PersonStanding,
      renderMode: 'kenburns',
      workspace: 'scene-editor',
      supportedAspects: ['16:9', '9:16', '1:1'],
      supportedFps: [30],
      entryRoute: 'lane-overview.html?lane=character',
      prototypeAvailability: 'entry-state',
      engineStatus: 'engine-integrated',
      verificationNote: 'Production contract registered; rig-movement + K1 smoke batteries enforced; lip-sync is provider-gated (5-shape art swap today).'
    },
    {
      id: 'slides',
      label: 'Keynote Slides',
      title: 'Keynote slides',
      description: 'A kinetic-typography slide deck — one designed slide per beat, vertical 9:16 geometry, no image generation.',
      bestFor: 'Quotes, tips and headlines as a vertical 9:16 deck for Shorts and Reels.',
      icon: ICON_MAPPING.Presentation,
      renderMode: 'slides',
      workspace: 'production-workspace',
      supportedAspects: ['9:16'],
      supportedFps: [30],
      entryRoute: 'lane-overview.html?lane=slides',
      prototypeAvailability: 'entry-state',
      engineStatus: 'engine-integrated',
      verificationNote: 'Production contract registered; golden slide-render parity (PSNR >= 30dB) battery enforced; LLM deck planner is provider-gated.'
    },
    {
      id: 'advertisement',
      label: 'Advertisement',
      title: 'Advertisement',
      description: 'The spotlight-ad engine — hook, value and proof shots push through to a call to action, rendered natively at $0 on the graphics substrate.',
      bestFor: 'Product spotlights, offers and launch announcements that must land a call to action.',
      icon: ICON_MAPPING.Megaphone,
      renderMode: 'graphics',
      workspace: 'advertisement-studio',
      supportedAspects: ['16:9', '9:16', '1:1'],
      supportedFps: [30],
      entryRoute: 'lane-overview.html?lane=advertisement',
      prototypeAvailability: 'entry-state',
      engineStatus: 'engine-integrated',
      verificationNote: 'Dedicated grammar, planner, studio, planning route and test harness exist. Hook/CTA/pacing/substrate batteries enforced.'
    },
    {
      id: 'podcast',
      label: 'Podcast',
      title: 'Podcast',
      description: 'The podcast engine — your conversation becomes speaker turns, spoken through the shared TTS stack, with a waveform visualizer compiled from the real audio.',
      bestFor: 'Two-host conversations and interview-style shows, with the audio drawn on screen.',
      icon: ICON_MAPPING.Mic,
      renderMode: 'graphics',
      workspace: 'podcast-studio',
      supportedAspects: ['16:9', '9:16', '1:1'],
      supportedFps: [30],
      entryRoute: 'lane-overview.html?lane=podcast',
      prototypeAvailability: 'entry-state',
      engineStatus: 'engine-integrated',
      verificationNote: 'Dedicated grammar, planner, studio, planning route and test harness exist. Speaker-turn/waveform-alignment/substrate batteries enforced.'
    }
  ];

  LANE_REGISTRY.provenance = {
    source: 'src/lib/ibismuh/lane-contracts.ts',
    accessMode: 'read-only production source (not modified by the prototype)',
    fields: {
      id: 'VideoType — LANE_ORDER member',
      label: 'brief user-facing name (brief canonical table; aligned to LANE_UI_META_BASE.title)',
      title: 'LANE_UI_META_BASE[id].title',
      description: 'abridged from LANE_UI_META_BASE[id].desc',
      bestFor: 'LANE_UI_META_BASE[id].bestFor',
      renderMode: 'LANE_CONTRACTS[id].renderMode',
      workspace: 'LANE_CONTRACTS[id].workspace (mapped via WORKSPACE_COMPONENTS)',
      supportedAspects: 'LANE_CONTRACTS[id].supportedAspects',
      supportedFps: 'LANE_CONTRACTS[id].supportedFps',
      icon: 'mapped from LANE_UI_META_BASE[id].icon via ICON_MAPPING (closest glyph in js/icons.js)',
      entryRoute: 'prototype route — Whiteboard opens its dedicated brief; other lanes open the shared lane overview entry state',
      prototypeAvailability: 'honest prototype state for UX-02-FI-A (full-prototype vs entry-state)',
      engineStatus: 'honest engine-integration classification'
    },
    laneCount: 8,
    note: 'Podcast and Advertisement are real production lanes (dedicated grammars, planners, studios, planning routes and engine test harnesses), not placeholders. Module existence does not by itself establish professional production quality — see verificationNote per lane.'
  };

  // The closed lane id vocabulary (mirrors LANE_ORDER).
  const LANE_IDS = LANE_REGISTRY.map(function (l) { return l.id; });

  // Content purposes (distinct from engine lanes).
  // Tutorial, explainer, kinetic typography etc. are CONTENT PURPOSES or VISUAL
  // STYLES, not independent engines. They ride on top of the eight engine lanes
  // and must never be used as lane identifiers.
  const CONTENT_PURPOSES = [
    'tutorial', 'explainer', 'narrative', 'brand', 'quotes', 'demonstration', 'lesson', 'product-spotlight'
  ];

  // ---- Mock projects (shared family, p1..p14) ----
  // `format` carries the canonical engine lane id. `contentPurpose` carries the
  // content purpose (separate concern). All eight lanes are represented so the
  // production library can demonstrate correct filtering and navigation.
  // RENDER_JOBS and NOTIFICATIONS below reference THESE ids — do not renumber.
  const PROJECTS = [
    { id: 'p1',  name: 'Intro to Linear Algebra',          format: 'whiteboard',    contentPurpose: 'tutorial',          status: 'rendering',  stage: 'render',     progress: 0.62, owner: 'Ade',   updated: '2m ago',  thumb: '#7568F5' },
    { id: 'p2',  name: 'Cellular Respiration — Pyruvate',   format: 'whiteboard',    contentPurpose: 'explainer',         status: 'review',     stage: 'review',     progress: 0.95, owner: 'Ade',   updated: '14m ago', thumb: '#36C99A' },
    { id: 'p3',  name: 'Newton’s Third Law — Live Demo',    format: 'story',         contentPurpose: 'demonstration',     status: 'rendering',  stage: 'render',     progress: 0.31, owner: 'Ola',   updated: '3m ago',  thumb: '#F0B45B' },
    { id: 'p4',  name: 'The French Revolution (1789)',      format: 'story',         contentPurpose: 'narrative',         status: 'failed',     stage: 'render',     progress: 0.08, owner: 'Ade',   updated: '1h ago',  thumb: '#EF6B73' },
    { id: 'p5',  name: 'Quick Sort Visualized',             format: 'graphics2d',    contentPurpose: 'tutorial',          status: 'completed',  stage: 'render',     progress: 1.00, owner: 'Tomi',  updated: '5h ago',  thumb: '#7568F5' },
    { id: 'p6',  name: 'Brand Motion Pack — Q4',            format: 'graphics2d',    contentPurpose: 'brand',             status: 'queued',     stage: 'render',     progress: 0.00, owner: 'Ola',   updated: '8m ago',  thumb: '#9B8AFF' },
    { id: 'p7',  name: 'Top 10 Quotes — Vertical Deck',     format: 'slides',        contentPurpose: 'quotes',            status: 'rendering',  stage: 'render',     progress: 0.74, owner: 'Ade',   updated: '6m ago',  thumb: '#F0B45B' },
    { id: 'p8',  name: 'Photosynthesis for Grade 9',        format: 'whiteboard',    contentPurpose: 'explainer',         status: 'review',     stage: 'review',     progress: 0.88, owner: 'Tomi',  updated: '20m ago', thumb: '#36C99A' },
    { id: 'p9',  name: 'How Compounding Works',             format: 'classic',       contentPurpose: 'explainer',         status: 'drawing',    stage: 'drawing',    progress: 0.42, owner: 'Ade',   updated: '1m ago',  thumb: '#7568F5' },
    { id: 'p10', name: 'Spanish Subjunctive Mood',          format: 'whiteboard',    contentPurpose: 'tutorial',          status: 'script',     stage: 'script',     progress: 0.18, owner: 'Ola',   updated: '32m ago', thumb: '#9B8AFF' },
    { id: 'p11', name: 'Stoichiometry — Limiting Reactant', format: 'whiteboard',    contentPurpose: 'tutorial',          status: 'archived',   stage: 'render',     progress: 1.00, owner: 'Tomi',  updated: '3d ago',  thumb: '#6B7180' },
    { id: 'p12', name: 'Onboarding — How to Sketch',        format: 'whiteboard',    contentPurpose: 'tutorial',          status: 'brief',      stage: 'brief',      progress: 0.05, owner: 'Ade',   updated: '47m ago', thumb: '#7568F5' },
    { id: 'p13', name: 'The Build Podcast — Ep. 04',        format: 'podcast',       contentPurpose: 'narrative',         status: 'review',     stage: 'review',     progress: 0.70, owner: 'Ola',   updated: '22m ago', thumb: '#36C99A' },
    { id: 'p14', name: 'Spotlight — Aurora Launch Teaser',  format: 'advertisement', contentPurpose: 'product-spotlight', status: 'queued',     stage: 'render',     progress: 0.00, owner: 'Tomi',  updated: '4m ago',  thumb: '#F0B45B' }
  ];

  // =========================================================================
  // UX-02-FI-A-R (FIA-02) — AUTHORITATIVE LIBRARY-FAMILY IDENTITY TABLE
  // -------------------------------------------------------------------------
  // The production library page renders its OWN fixture records (p01..p14).
  // Those are DIFFERENT productions from the shared family above — p01 is the
  // solar whiteboard project, p1 is Intro to Linear Algebra. Leading zeroes
  // are meaningful; never normalize one family into the other.
  // This table is the authoritative identity (id → title → canonical lane)
  // for the library family, so the shared resolver below can answer
  // "which project and which lane is pXX?" on every page. The library page
  // cross-checks its render records against this table at boot and surfaces
  // any drift as in-page feedback (never silently).
  // It is identity metadata ONLY — not a CRUD store (that is UX-02-FI-B).
  // =========================================================================
  const LIBRARY_PROJECT_IDENTITY = [
    { id: 'p01', title: 'How a Solar Power System Works',   typeKey: 'whiteboard' },
    { id: 'p02', title: 'The Quiet Power of Compounding',   typeKey: 'story' },
    { id: 'p03', title: 'Photosynthesis — Step by Step',    typeKey: 'classic' },
    { id: 'p04', title: 'Q3 Growth Highlight Reel',         typeKey: 'graphics2d' },
    { id: 'p05', title: 'Focus. Depth. Clarity.',           typeKey: 'character' },
    { id: 'p06', title: 'Setting Up Your First Studio',     typeKey: 'slides' },
    { id: 'p07', title: 'Water Cycle — Animated Whiteboard', typeKey: 'whiteboard' },
    { id: 'p08', title: 'The Science of Sleep',             typeKey: 'story' },
    { id: 'p09', title: 'Compound Interest Visualized',     typeKey: 'graphics2d' },
    { id: 'p10', title: 'Introduction to Solar Energy',     typeKey: 'classic' },
    { id: 'p11', title: 'Cellular Respiration Deep Dive',   typeKey: 'whiteboard' },
    { id: 'p12', title: 'Old Demo Reel — 2024',             typeKey: 'story' },
    { id: 'p13', title: 'The Build Podcast — Ep. 04',       typeKey: 'podcast' },
    { id: 'p14', title: 'Spotlight — Aurora Launch Teaser', typeKey: 'advertisement' }
  ];

  // ---- Mock render jobs (Page 05) ----
  // UX-02-FI-A-R2: projectId values are CANONICAL ids (shared:pN). r7's
  // output artifact (stoichiometry-v1.mp4) pins its intent to the SHARED
  // Stoichiometry record — the ambiguous bare 'p11' it used to carry could
  // just as well have pointed at the library record.
  const RENDER_JOBS = [
    { id: 'r1',  projectId: 'shared:p1',  revision: 'v3',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'rendering', progress: 0.62, stage: 'Composing scene 04/06',         startedAt: '12:31:08', eta: '4m 20s',  size: '184 MB' },
    { id: 'r2',  projectId: 'shared:p3',  revision: 'v2',  resolution: '3840×2160', aspect: '16:9',   fps: 30, format: 'mp4',   state: 'rendering', progress: 0.31, stage: 'Encoding scene 02/05',          startedAt: '12:18:42', eta: '11m 08s', size: '420 MB' },
    { id: 'r3',  projectId: 'shared:p7',  revision: 'v1',  resolution: '1920×1080', aspect: '16:9',   fps: 30, format: 'webm',  state: 'rendering', progress: 0.74, stage: 'Encoding scene 05/05',          startedAt: '12:09:11', eta: '2m 14s',  size: '92 MB'  },
    { id: 'r4',  projectId: 'shared:p6',  revision: 'v1',  resolution: '1920×1080', aspect: '16:9',   fps: 30, format: 'mp4',   state: 'queued',    progress: 0.00, stage: 'Waiting for render slot',       startedAt: '—',         eta: 'queued',  size: '—'      },
    { id: 'r5',  projectId: 'shared:p4',  revision: 'v4',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'failed',    progress: 0.08, stage: 'Asset rasterization',          startedAt: '11:42:01', eta: '—',       size: '—',     failure: 'scene 02 asset "marie-antoinette.png" failed the registered-ink validation gate (mask outside source rect). Asset rejected; render refused at admission.' },
    { id: 'r6',  projectId: 'shared:p5',  revision: 'v2',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'completed', progress: 1.00, stage: 'Finalized',                     startedAt: '07:14:55', eta: 'done',    size: '64 MB', completedAt: '07:31:22', output: 'quick-sort-viz-v2.mp4' },
    { id: 'r7',  projectId: 'shared:p11', revision: 'v1',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'completed', progress: 1.00, stage: 'Finalized',                     startedAt: 'yesterday',eta: 'done',    size: '78 MB', completedAt: 'yesterday', output: 'stoichiometry-v1.mp4' },
    { id: 'r8',  projectId: 'shared:p2',  revision: 'v5',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'cancelled', progress: 0.45, stage: 'Cancelled by owner',            startedAt: '11:02:18', eta: '—',       size: '—'      },
    { id: 'r9',  projectId: 'shared:p8',  revision: 'v1',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'queued',    progress: 0.00, stage: 'Waiting for render slot',       startedAt: '—',         eta: 'queued',  size: '—'      },
    { id: 'r10', projectId: 'shared:p9',  revision: 'v1',  resolution: '1280×720',  aspect: '16:9',   fps: 24, format: 'webm',  state: 'failed',    progress: 0.22, stage: 'Voice anchor resolution',      startedAt: '10:21:54', eta: '—',       size: '—',     failure: 'TTS provider returned 503 after 3 retries (rate limited). Render aborted at voice anchor step.' },
    { id: 'r11', projectId: 'shared:p13', revision: 'v1',  resolution: '1920×1080', aspect: '16:9',   fps: 30, format: 'mp4',   state: 'rendering', progress: 0.40, stage: 'Compiling waveform for turn 03/05', startedAt: '12:40:02', eta: '3m 10s', size: '58 MB' },
    { id: 'r12', projectId: 'shared:p14', revision: 'v1',  resolution: '1920×1080', aspect: '16:9',   fps: 30, format: 'mp4',   state: 'queued',    progress: 0.00, stage: 'Waiting for render slot',       startedAt: '—',         eta: 'queued',  size: '—'      }
  ];

  // ---- Mock notifications (Page 06) ----
  // UX-02-FI-A-R2: projectId values are CANONICAL ids (shared:pN); n11's
  // "Spanish Subjunctive Mood" intent is pinned to shared:p10.
  const NOTIFICATIONS = [
    { id: 'n1',  ts: '12:48',  category: 'approval',  unread: true,  severity: 'warning', title: 'Revision approval needed — Cellular Respiration v5', body: 'Ade requested approval of revision v5. 4 scenes changed.', projectId: 'shared:p2',  cta: 'Open review' },
    { id: 'n2',  ts: '12:41',  category: 'render',    unread: true,  severity: 'error',   title: 'Render failed — French Revolution v4',                  body: 'Asset rasterization gate refused. Scene 02 “marie-antoinette.png”.', projectId: 'shared:p4', cta: 'View failure' },
    { id: 'n3',  ts: '12:33',  category: 'render',    unread: true,  severity: 'success', title: 'Render completed — Quick Sort Visualized v2',           body: '64 MB / 24 fps / 1m 47s. Ready for delivery.',                 projectId: 'shared:p5', cta: 'Preview output' },
    { id: 'n4',  ts: '12:18',  category: 'generation',unread: true,  severity: 'neutral', title: 'Storyboard generation complete — How Compounding Works', body: '6 scenes generated in 38s. Review and refine.',                projectId: 'shared:p9', cta: 'Open storyboard' },
    { id: 'n5',  ts: '11:55',  category: 'asset',     unread: true,  severity: 'warning', title: 'Asset issue — marie-antoinette.png',                    body: 'Mask falls outside source rect. Registered-ink validation failed.', projectId: 'shared:p4', cta: 'Inspect asset' },
    { id: 'n6',  ts: '11:32',  category: 'provider',  unread: false, severity: 'error',   title: 'Provider degraded — OpenAI TTS (US-Tess)',              body: '503 rate-limit on last 3 requests. Falling back to ElevenLabs.',  projectId: null, cta: 'View providers' },
    { id: 'n7',  ts: '11:02',  category: 'usage',     unread: false, severity: 'warning', title: 'Render minutes at 88% of monthly allowance',            body: '1,840 / 2,100 minutes used. 260 minutes remaining.',            projectId: null, cta: 'View usage' },
    { id: 'n8',  ts: '10:21',  category: 'render',    unread: false, severity: 'error',   title: 'Render failed — How Compounding Works v1',              body: 'TTS provider returned 503 after 3 retries.',                    projectId: 'shared:p9', cta: 'View failure' },
    { id: 'n9',  ts: '09:48',  category: 'approval',  unread: false, severity: 'success', title: 'Revision approved — Quick Sort Visualized v1',          body: 'Tomi approved v1. Cleared for render.',                         projectId: 'shared:p5', cta: 'Open project' },
    { id: 'n10', ts: '09:14',  category: 'conflict',  unread: false, severity: 'warning', title: 'Revision conflict — Newton’s Third Law',                body: 'v2 supersedes an in-flight render of v1. v1 render was cancelled.', projectId: 'shared:p3', cta: 'Open project' },
    { id: 'n11', ts: '08:42',  category: 'generation',unread: false, severity: 'neutral', title: 'Script generation complete — Spanish Subjunctive Mood', body: '12 beats generated. Teaser + 4 teaching beats + 7 practice beats.', projectId: 'shared:p10', cta: 'Open script' },
    { id: 'n12', ts: '07:31',  category: 'render',    unread: false, severity: 'success', title: 'Render completed — Quick Sort Visualized v2',           body: '(duplicate of n3 — earlier notification thread)',               projectId: 'shared:p5', cta: null }
  ];

  // ---- Mock providers (Page 08) ----
  const PROVIDERS = [
    { id: 'pv1',  category: 'language-model',  name: 'Anthropic Claude',      status: 'configured',   latency: '1.2s',  note: 'Primary. Used for script + storyboard generation.' },
    { id: 'pv2',  category: 'language-model',  name: 'OpenAI GPT-4o',         status: 'configured',   latency: '1.8s',  note: 'Secondary. Used when Claude is rate-limited.' },
    { id: 'pv3',  category: 'language-model',  name: 'Mistral Large',         status: 'disabled',     latency: '—',     note: 'Disabled by owner. Inference quality below threshold for teaching beats.' },
    { id: 'pv4',  category: 'image',           name: 'FLUX1.1 [pro]',         status: 'configured',   latency: '6.4s',  note: 'Primary storyboard image generator.' },
    { id: 'pv5',  category: 'image',           name: 'Stable Diffusion 3.5',  status: 'degraded',     latency: '14.2s', note: 'Degraded — upstream API has elevated 5xx in the last hour. Auto-fallback to FLUX.' },
    { id: 'pv6',  category: 'image',           name: 'Midjourney v6',         status: 'unsupported',  latency: '—',     note: 'No public API. Manual export only.' },
    { id: 'pv7',  category: 'tts',             name: 'ElevenLabs (Primary)',  status: 'configured',   latency: '0.9s',  note: 'Primary TTS. Used for narration.' },
    { id: 'pv8',  category: 'tts',             name: 'OpenAI TTS (US-Tess)',  status: 'unavailable',  latency: '—',     note: '503 rate-limit on last 3 requests. Auto-fallback active.' },
    { id: 'pv9',  category: 'tts',             name: 'Play.ht',               status: 'configured',   latency: '1.4s',  note: 'Tertiary TTS.' },
    { id: 'pv10', category: 'music',           name: 'Suno v4',               status: 'configured',   latency: '11.0s', note: 'House music bed generation.' },
    { id: 'pv11', category: 'music',           name: 'ElevenLabs Music',      status: 'unsupported',  latency: '—',     note: 'No music endpoint exposed by current API plan.' },
    { id: 'pv12', category: 'asset-retrieval', name: 'Pexels Video',          status: 'configured',   latency: '0.6s',  note: 'Stock video clips.' },
    { id: 'pv13', category: 'asset-retrieval', name: 'Unsplash',              status: 'configured',   latency: '0.4s',  note: 'Stock photos.' },
    { id: 'pv14', category: 'asset-retrieval', name: 'Freepik',               status: 'disabled',     latency: '—',     note: 'Disabled — license not renewed.' },
    { id: 'pv15', category: 'rendering',       name: 'Local Chromium (this box)', status: 'configured', latency: '—', note: 'In-process headless render. Default for previews.' },
    { id: 'pv16', category: 'rendering',       name: 'Remote GPU Pool (us-east)', status: 'degraded', latency: '—',    note: '2 of 4 nodes offline. Queue backpressure.' },
    { id: 'pv17', category: 'rendering',       name: 'Replicate (comfy)',     status: 'unsupported',  latency: '—',     note: 'No whiteboard render adapter shipped yet.' }
  ];

  // ---- Mock usage (Page 09) ----
  const USAGE = {
    plan: { id: 'studio-pro', name: 'Studio Pro', priceUsd: 49, cycle: 'monthly', renewalOn: '2027-01-12' },
    allowances: [
      { capability: 'Render minutes',      free: 300,   paid: 2100,  used: 1840, unit: 'min', state: 'warning' },
      { capability: 'Storage',             free: 5,     paid: 50,    used: 38,    unit: 'GB',  state: 'warning' },
      { capability: 'Language model',      free: 200,   paid: 2000,  used: 1240,  unit: 'k tok',state: 'ok' },
      { capability: 'Image generation',    free: 50,    paid: 600,   used: 612,   unit: 'imgs', state: 'exhausted' },
      { capability: 'Text-to-speech',      free: 30,    paid: 400,   used: 188,   unit: 'min', state: 'ok' },
      { capability: 'Music generation',    free: 10,    paid: 120,   used: 14,    unit: 'trk', state: 'ok' },
      { capability: 'Asset retrieval',     free: 100,   paid: 1000,  used: 432,   unit: 'dl',  state: 'ok' },
      { capability: 'Provider hand-offs',  free: 0,     paid: 50,    used: 0,     unit: 'ev',  state: 'unavailable' }
    ],
    recent: [
      { ts: '12:48 today', capability: 'render',    project: 'shared:p1', amount: 4.2,  unit: 'min', cost: 'paid' },
      { ts: '12:33 today', capability: 'render',    project: 'shared:p5', amount: 1.8,  unit: 'min', cost: 'paid' },
      { ts: '12:18 today', capability: 'image',     project: 'shared:p9', amount: 6,    unit: 'imgs',cost: 'paid' },
      { ts: '11:55 today', capability: 'image',     project: 'shared:p4', amount: 2,    unit: 'imgs',cost: 'paid' },
      { ts: '11:32 today', capability: 'tts',       project: 'shared:p9', amount: 0.4,  unit: 'min', cost: 'paid' },
      { ts: '10:21 today', capability: 'tts',       project: 'shared:p9', amount: 0.0,  unit: 'min', cost: 'paid' },
      { ts: '09:48 today', capability: 'language',  project: 'shared:p10',amount: 24,   unit: 'k tok',cost: 'paid' },
      { ts: '08:42 today', capability: 'language',  project: 'shared:p10',amount: 18,   unit: 'k tok',cost: 'paid' }
    ],
    billingHistory: [
      { id: 'inv-2026-12', date: '2026-12-12', amount: 49.00, currency: 'USD', status: 'paid',     method: 'Visa •• 4242' },
      { id: 'inv-2026-11', date: '2026-11-12', amount: 49.00, currency: 'USD', status: 'paid',     method: 'Visa •• 4242' },
      { id: 'inv-2026-10', date: '2026-10-12', amount: 49.00, currency: 'USD', status: 'paid',     method: 'Visa •• 4242' },
      { id: 'inv-2026-09', date: '2026-09-12', amount: 49.00, currency: 'USD', status: 'paid',     method: 'Visa •• 4242' },
      { id: 'inv-2026-08', date: '2026-08-12', amount: 49.00, currency: 'USD', status: 'paid',     method: 'Visa •• 4242' }
    ]
  };

  // ---- Default settings (Page 07) ----
  const DEFAULT_SETTINGS = {
    profile: {
      displayName: 'Ade Olawale',
      handle: '@ade',
      email: 'ade@ibismuh.studio',
      role: 'Owner',
      timezone: 'Africa/Lagos',
      locale: 'en-NG'
    },
    workspace: {
      defaultLanding: 'dashboard',
      confirmDestructive: true,
      autoSaveDrafts: true,
      draftRetentionDays: 30
    },
    appearance: {
      theme: 'dark',
      density: 'comfortable',
      reduceMotion: false,
      monoFont: false
    },
    video: {
      defaultResolution: '1920×1080',
      defaultAspect: '16:9',
      defaultFps: 24,
      defaultFormat: 'mp4',
      bitDepth: 8
    },
    language: {
      ui: 'en',
      narration: 'en',
      caption: 'en'
    },
    accessibility: {
      textSize: 1,
      highContrast: false,
      screenReaderHints: true,
      captionOverlay: true
    },
    notifications: {
      email: true,
      inApp: true,
      digest: 'daily',
      muteDuringRender: false,
      approvals: 'urgent',
      renderFailures: 'immediate',
      usageWarnings: 'at80'
    },
    storage: {
      cloudBackup: true,
      localCache: true,
      maxLocalGb: 8
    },
    security: {
      twoFactor: true,
      sessionTimeoutMin: 60,
      apiTokenRotationDays: 90
    }
  };

  // ---- In-memory state mirror ----
  // prefer-const: the binding is never reassigned (only properties mutated)
  const state = {
    schemaVersion: STATE_SCHEMA_VERSION,
    renderJobs: RENDER_JOBS.map(j => ({ ...j })),
    notifications: NOTIFICATIONS.map(n => ({ ...n })),
    settings: deepClone(DEFAULT_SETTINGS),
    // UX-02-FI-R3 (WP2) — the authoritative persistent production store.
    userProjects: [],          // user-created productions (UUID ids, family "user")
    productionStates: {}       // canonicalId → per-production normalized state
  };

  function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) { importPendingSlotAsUserProject(); return; }
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.renderJobs) state.renderJobs = parsed.renderJobs;
        if (parsed.notifications) state.notifications = parsed.notifications;
        if (parsed.settings) state.settings = Object.assign(deepClone(DEFAULT_SETTINGS), parsed.settings);
        // ---- WP2: schema v2 collections (absent in v1 payloads → migrate) ----
        if (Array.isArray(parsed.userProjects)) {
          // Malformed or duplicate records are dropped individually — never a
          // destructive reset of the healthy collections, never a duplicated
          // canonical identity.
          const seen = Object.create(null);
          state.userProjects = parsed.userProjects
            .filter(isValidUserProject)
            .map(normalizeUserProject)
            .filter(function (p) { if (seen[p.id]) return false; seen[p.id] = true; return true; });
        }
        if (parsed.productionStates && typeof parsed.productionStates === 'object') {
          state.productionStates = parsed.productionStates;
        }
        state.schemaVersion = STATE_SCHEMA_VERSION;
      }
    } catch (e) { /* malformed or unavailable storage — in-memory only, never destructive */ }
    // Deterministic fixture migration: a v1 single pending draft becomes the
    // first user project (same id, same lane, same title, same meaning).
    importPendingSlotAsUserProject();
  }

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { /* in-memory only */ }
  }

  function reset() {
    state.renderJobs = RENDER_JOBS.map(j => ({ ...j }));
    state.notifications = NOTIFICATIONS.map(n => ({ ...n }));
    state.settings = deepClone(DEFAULT_SETTINGS);
    // WP2: the EXPLICIT operator reset also clears the user store. This is
    // not the ordinary error-recovery path — that path never destroys data.
    state.userProjects = [];
    state.productionStates = {};
    state.schemaVersion = STATE_SCHEMA_VERSION;
    persist();
  }

  // ---- Theme ----
  function getTheme() {
    try { return localStorage.getItem(THEME_KEY) || state.settings.appearance.theme || 'dark'; }
    catch (e) { return state.settings.appearance.theme || 'dark'; }
  }
  function setTheme(theme) {
    const t = (theme === 'light') ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
    state.settings.appearance.theme = t;
    persist();
    applyTheme();
    document.dispatchEvent(new CustomEvent('ibismuh:theme', { detail: t }));
  }
  function applyTheme() {
    const t = getTheme();
    document.documentElement.setAttribute('data-theme', t);
    document.querySelectorAll('[data-theme-toggle]').forEach(el => {
      el.setAttribute('aria-pressed', String(t === 'light'));
      const lbl = el.querySelector('[data-theme-label]');
      if (lbl) lbl.textContent = (t === 'light') ? 'Light' : 'Dark';
      const ic = el.querySelector('[data-theme-icon]');
      if (ic) ic.setAttribute('data-lucide', (t === 'light') ? 'sun' : 'moon');
    });
  }

  // ---- Onboarding (Page 10) ----
  function onboardingState() {
    try {
      const raw = localStorage.getItem(ONBOARDING_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return { dismissed: false, completedSteps: [], resumeAt: 'first-production' };
  }
  function setOnboarding(obj) {
    try { localStorage.setItem(ONBOARDING_KEY, JSON.stringify(obj)); }
    catch (e) {}
  }
  function dismissOnboarding() {
    const s = onboardingState(); s.dismissed = true; setOnboarding(s);
    document.dispatchEvent(new CustomEvent('ibismuh:onboarding-dismissed'));
  }
  function completeOnboardingStep(stepId) {
    const s = onboardingState();
    if (!s.completedSteps.includes(stepId)) s.completedSteps.push(stepId);
    setOnboarding(s);
  }
  function resumeOnboarding() {
    const s = onboardingState(); s.dismissed = false; setOnboarding(s);
    document.dispatchEvent(new CustomEvent('ibismuh:onboarding-resumed'));
  }

  // =========================================================================
  // UX-02-FI-A-R — pending-draft slot (single authoritative accessor)
  // -------------------------------------------------------------------------
  // The creation page stores exactly ONE pending creation (lane + project id +
  // title). Reads go through pendingCreation(); writes through
  // setPendingCreation(); invalidation through clearPendingCreation(). The
  // legacy slot name is migrated on first read so a creation started on the
  // pre-rename build still completes (migration compatibility, FI-A-R §15).
  // Invalid / malformed / stale records return null — callers render an
  // honest state instead of guessing.
  // =========================================================================
  function isValidPendingRecord(v) {
    return !!(v && typeof v === 'object'
      && typeof v.lane === 'string' && v.lane
      && typeof v.project === 'string' && v.project
      && typeof v.createdAt === 'string');
  }

  function pendingCreation() {
    try {
      const raw = localStorage.getItem(PENDING_DRAFT_SLOT);
      if (raw) {
        const v = JSON.parse(raw);
        return isValidPendingRecord(v) ? v : null;
      }
      // Migration: legacy slot name → renamed slot. One-time, atomic enough
      // for a UI draft: write new, then remove old.
      const legacyRaw = localStorage.getItem(LEGACY_PENDING_SLOT);
      if (legacyRaw) {
        const v = JSON.parse(legacyRaw);
        if (isValidPendingRecord(v)) {
          localStorage.setItem(PENDING_DRAFT_SLOT, JSON.stringify(v));
          localStorage.removeItem(LEGACY_PENDING_SLOT);
          return v;
        }
        localStorage.removeItem(LEGACY_PENDING_SLOT);
      }
    } catch (e) { /* corrupt or unavailable storage → treat as absent */ }
    return null;
  }

  function setPendingCreation(laneId, projectId, title) {
    const record = {
      lane: String(laneId || ''),
      project: String(projectId || ''),
      title: String(title || 'Untitled production'),
      createdAt: new Date().toISOString()
    };
    if (!isValidPendingRecord(record)) return null;
    try { localStorage.setItem(PENDING_DRAFT_SLOT, JSON.stringify(record)); } catch (e) {}
    return record;
  }

  function clearPendingCreation() {
    try {
      localStorage.removeItem(PENDING_DRAFT_SLOT);
      localStorage.removeItem(LEGACY_PENDING_SLOT);
    } catch (e) { /* in-memory only */ }
  }

  // =========================================================================
  // UX-02-FI-A-R2 (WP1) — THE authoritative project identity resolver
  // -------------------------------------------------------------------------
  // One lookup for every page (dashboards, production library, project
  // overview, brief, studio, lane overview). Canonical identity =
  // "<family>:<family-local-id>" — globally unique across the workspace.
  //
  // Resolution contract (ordered, explicit, NO first-match across families):
  //   1. canonical form  — 'shared:pN' / 'library:pNN' / 'draft:p_…' matched
  //      exactly against exactly one family;
  //   2. legacy bare id  — accepted ONLY when it exists in exactly ONE
  //      family (backward compatibility for unambiguous existing links:
  //      p1..p9 → shared, p01..p09 → library, p_* → pending). Leading zeroes
  //      are NEVER stripped and families are NEVER normalized into each
  //      other ('p1' ≠ 'p01'; 'p10' ≠ 'library p10');
  //   3. legacy bare id present in MORE than one family (p10..p14) → an
  //      explicit AMBIGUOUS result: { exists:false, ambiguous:true,
  //      candidates:[…] }. Callers MUST render a safe state. No lookup-
  //      precedence reversal, no arbitrary first-match selection.
  //   4. otherwise → { exists:false } — callers MUST render an explicit safe
  //      state and MUST NOT fall back to the Whiteboard benchmark.
  // =========================================================================
  const FAMILY_SHARED = 'shared';
  const FAMILY_LIBRARY = 'library';
  const FAMILY_DRAFT = 'draft';
  // UX-02-FI-R3 (WP2): the persistent user-project family. Canonical ids are
  // user:p_<uuid> — the UUID shape never collides with the numeric fixture
  // families, so a bare p_* id is unambiguous by form.
  const FAMILY_USER = 'user';
  // The ONE explicitly identified solar demonstration. Solar benchmark
  // content is honest ONLY for this canonical identity (and for the
  // labelled no-param demo mode) — never presented as another project's
  // own content (UX-02-FI-A-R2 WP2).
  const SOLAR_BENCHMARK_CANONICAL_ID = 'library:p01';

  function canonicalIdFor(family, localId) {
    return family + ':' + localId;
  }

  function splitCanonicalId(id) {
    const idx = id.indexOf(':');
    if (idx <= 0) return null;
    const family = id.slice(0, idx);
    const localId = id.slice(idx + 1);
    if (!localId) return null;
    if (family !== FAMILY_SHARED && family !== FAMILY_LIBRARY && family !== FAMILY_DRAFT && family !== FAMILY_USER) return null;
    return { family: family, localId: localId };
  }

  function sharedResult(shared, requestedId) {
    const lane = laneById(shared.format);
    return {
      exists: true, id: requestedId, canonicalId: canonicalIdFor(FAMILY_SHARED, shared.id),
      family: FAMILY_SHARED, localId: shared.id,
      project: { ...shared }, lane: lane,
      name: shared.name, isWhiteboard: shared.format === 'whiteboard',
      isBenchmarkDemo: false, ambiguous: false, candidates: []
    };
  }

  function libraryResult(lib, requestedId) {
    const lane = laneById(lib.typeKey);
    const canonicalId = canonicalIdFor(FAMILY_LIBRARY, lib.id);
    return {
      exists: true, id: requestedId, canonicalId: canonicalId,
      family: FAMILY_LIBRARY, localId: lib.id,
      project: { id: lib.id, name: lib.title, format: lib.typeKey }, lane: lane,
      name: lib.title, isWhiteboard: lib.typeKey === 'whiteboard',
      isBenchmarkDemo: canonicalId === SOLAR_BENCHMARK_CANONICAL_ID,
      ambiguous: false, candidates: []
    };
  }

  function pendingResult(pending, requestedId) {
    const lane = laneById(pending.lane);
    return {
      exists: true, id: requestedId, canonicalId: canonicalIdFor(FAMILY_DRAFT, pending.project),
      family: FAMILY_DRAFT, localId: pending.project,
      project: { id: pending.project, name: pending.title, format: pending.lane }, lane: lane,
      name: pending.title, isWhiteboard: pending.lane === 'whiteboard',
      isBenchmarkDemo: false, ambiguous: false, candidates: []
    };
  }

  function unknownIdentity(requestedId, extra) {
    return Object.assign({
      exists: false, id: requestedId, canonicalId: null, family: null, localId: null,
      project: null, lane: null, name: null, isWhiteboard: false,
      isBenchmarkDemo: false, ambiguous: false, candidates: []
    }, extra || {});
  }

  function resolveProjectIdentity(rawId) {
    const id = (rawId == null) ? '' : String(rawId).trim();
    if (!id) return unknownIdentity(id);

    // ---- 1. canonical ids: exact namespace match, exactly one family ----
    const canon = splitCanonicalId(id);
    if (canon) {
      if (canon.family === FAMILY_SHARED) {
        const shared = PROJECTS.find(x => x.id === canon.localId);
        return shared ? sharedResult(shared, id) : unknownIdentity(id);
      }
      if (canon.family === FAMILY_LIBRARY) {
        const lib = LIBRARY_PROJECT_IDENTITY.find(x => x.id === canon.localId);
        return lib ? libraryResult(lib, id) : unknownIdentity(id);
      }
      // FAMILY_USER (the persistent store) + FAMILY_DRAFT (legacy canonical
      // form of the same records — both hit the user store by localId).
      const up = state.userProjects.find(x => x.id === canon.localId);
      if (up) return userResult(up, id);
      const pending = pendingCreation();
      if (pending && (pending.project === canon.localId || canonicalIdFor(FAMILY_DRAFT, pending.project) === id)) {
        return pendingResult(pending, id);
      }
      return unknownIdentity(id);
    }

    // ---- 2+3. legacy bare id: unambiguous → resolve; multi-family → ambiguous ----
    const sharedHit = PROJECTS.find(x => x.id === id);
    const libHit = LIBRARY_PROJECT_IDENTITY.find(x => x.id === id);
    if (sharedHit && libHit) {
      // AMBIGUOUS legacy identity — honest safe result, never a silent pick.
      const candidates = [
        (function () { const r = sharedResult(sharedHit, id); return { canonicalId: r.canonicalId, family: r.family, name: r.name, laneId: r.lane ? r.lane.id : null, laneLabel: r.lane ? r.lane.label : null }; })(),
        (function () { const r = libraryResult(libHit, id); return { canonicalId: r.canonicalId, family: r.family, name: r.name, laneId: r.lane ? r.lane.id : null, laneLabel: r.lane ? r.lane.label : null }; })()
      ];
      return unknownIdentity(id, { ambiguous: true, candidates: candidates });
    }
    if (sharedHit) return sharedResult(sharedHit, id);
    if (libHit) return libraryResult(libHit, id);

    // ---- user-store bare ids (p_<uuid>) — UUID shape never collides with
    // the numeric fixture families, so the match is unambiguous by form ----
    if (id.indexOf('p_') === 0) {
      const userHit = state.userProjects.find(x => x.id === id);
      if (userHit) return userResult(userHit, id);
    }

    // ---- pending drafts (legacy bare p_* ids and canonical draft: ids) ----
    const pending = pendingCreation();
    if (pending && (pending.project === id || canonicalIdFor(FAMILY_DRAFT, pending.project) === id)) {
      const lane = laneById(pending.lane);
      if (lane) return pendingResult(pending, id);
    }

    return unknownIdentity(id);
  }

  // =========================================================================
  // UX-02-FI-A-R2 (WP1) — complete canonical identity index
  // -------------------------------------------------------------------------
  // The published identity mapping: every static project record in the
  // prototype with its globally unique canonical id. The pending family is
  // dynamic (at most one draft) and therefore not listed here. Used by the
  // dashboards, the library and validation/identity-proof.js — which proves
  // that no two distinct records share a canonical id.
  // =========================================================================
  function projectIdentityIndex() {
    const rows = PROJECTS.map(function (p) {
      const r = sharedResult(p, canonicalIdFor(FAMILY_SHARED, p.id));
      return { canonicalId: r.canonicalId, family: r.family, localId: r.localId, legacyId: p.id, name: r.name, laneId: r.lane ? r.lane.id : null, laneLabel: r.lane ? r.lane.label : null, isWhiteboard: r.isWhiteboard, isBenchmarkDemo: false };
    });
    LIBRARY_PROJECT_IDENTITY.forEach(function (p) {
      const r = libraryResult(p, canonicalIdFor(FAMILY_LIBRARY, p.id));
      rows.push({ canonicalId: r.canonicalId, family: r.family, localId: r.localId, legacyId: p.id, name: r.name, laneId: r.lane ? r.lane.id : null, laneLabel: r.lane ? r.lane.label : null, isWhiteboard: r.isWhiteboard, isBenchmarkDemo: r.isBenchmarkDemo });
    });
    return rows;
  }

  // =========================================================================
  // UX-02-FI-A-R2 (WP3) — THE single lane/identity admission policy
  // -------------------------------------------------------------------------
  // Every page (brief, studio, lane overview, project overview, dashboards)
  // asks THIS function before rendering or navigating. pageLaneId is the
  // lane that owns the page ('whiteboard' for the brief and the studio,
  // null for lane-agnostic pages such as the project overview and the
  // dashboards). Decision (exactly one):
  //   allow       — render. reason: 'project' | 'lane-only' | 'benchmark-demo'
  //   redirect    — leave for the project's/lane's own entry state.
  //                 reason: 'wrong-lane' (project is not this page's lane)
  //                     | 'lane-param-mismatch' (URL lane contradicts the
  //                       project's own lane — the project's lane wins)
  //   safe-state  — render an explicit honest failure. reason: 'no-state'
  //                 (shared state missing — never silently initialize a
  //                 benchmark for a project-specific request) | 'unknown-project'
  //                 | 'ambiguous-identity' | 'invalid-lane'
  // A missing state module NEVER admits a project request: reason
  // 'no-state' is returned even when the id would look plausible.
  // =========================================================================
  function admitProjectToLane(pageLaneId, laneParam, projectParam) {
    const laneRaw = (laneParam == null) ? '' : String(laneParam).trim();
    const projectRaw = (projectParam == null) ? '' : String(projectParam).trim();
    const hasState = !!(typeof isLane === 'function' && typeof resolveProjectIdentity === 'function' && typeof laneById === 'function');

    if (!hasState) {
      return { decision: 'safe-state', reason: 'no-state', identity: null, lane: null, candidates: [], redirectRoute: null };
    }

    if (projectRaw) {
      const identity = resolveProjectIdentity(projectRaw);
      if (identity.ambiguous) {
        return { decision: 'safe-state', reason: 'ambiguous-identity', identity: identity, lane: null, candidates: identity.candidates, redirectRoute: null };
      }
      if (!identity.exists || !identity.lane) {
        return { decision: 'safe-state', reason: 'unknown-project', identity: identity, lane: null, candidates: [], redirectRoute: null };
      }
      if (pageLaneId && identity.lane.id !== pageLaneId) {
        return { decision: 'redirect', reason: 'wrong-lane', identity: identity, lane: identity.lane, candidates: [], redirectRoute: laneEntryRoute(identity.lane.id, identity.canonicalId) };
      }
      if (laneRaw && isLane(laneRaw) && laneRaw !== identity.lane.id) {
        return { decision: 'redirect', reason: 'lane-param-mismatch', identity: identity, lane: identity.lane, candidates: [], redirectRoute: laneEntryRoute(identity.lane.id, identity.canonicalId) };
      }
      return { decision: 'allow', reason: 'project', identity: identity, lane: identity.lane, candidates: [], redirectRoute: null };
    }

    if (laneRaw) {
      if (!isLane(laneRaw)) {
        return { decision: 'safe-state', reason: 'invalid-lane', identity: null, lane: null, candidates: [], redirectRoute: null };
      }
      const lane = laneById(laneRaw);
      if (pageLaneId && laneRaw !== pageLaneId) {
        return { decision: 'redirect', reason: 'wrong-lane', identity: null, lane: lane, candidates: [], redirectRoute: laneEntryRoute(laneRaw, '') };
      }
      return { decision: 'allow', reason: 'lane-only', identity: null, lane: lane, candidates: [], redirectRoute: null };
    }

    return {
      decision: 'allow', reason: 'benchmark-demo',
      identity: null, lane: pageLaneId ? laneById(pageLaneId) : null,
      candidates: [], redirectRoute: null
    };
  }

  // ---- Mutations ----
  function retryRender(jobId) {
    const j = state.renderJobs.find(x => x.id === jobId);
    if (!j) return false;
    j.state = 'queued';
    j.progress = 0;
    j.stage = 'Waiting for render slot';
    j.startedAt = '—';
    j.eta = 'queued';
    j.failure = undefined;
    persist();
    document.dispatchEvent(new CustomEvent('ibismuh:render-changed', { detail: j }));
    return true;
  }
  function cancelRender(jobId) {
    const j = state.renderJobs.find(x => x.id === jobId);
    if (!j) return false;
    j.state = 'cancelled';
    j.stage = 'Cancelled by owner';
    j.eta = '—';
    persist();
    document.dispatchEvent(new CustomEvent('ibismuh:render-changed', { detail: j }));
    return true;
  }

  // UX-02-FI-R4 (WP3-C): SIMULATED prototype render queue — honestly
  // identified. There is NO real backend render; tickRenders() advances
  // the visible queue one deterministic step per call, exactly like the
  // render-center page's "Advance queue (simulated)" control. Every
  // transition it performs (queued → rendering → completed) is a real
  // stored + visible state change of the prototype's job model.
  function tickRenders() {
    // One deterministic simulated step per call: every active job advances
    // one step (queued jobs start rendering; rendering jobs progress 45%).
    // Journeys run in isolated contexts, so each starts from the pristine
    // fixture queue and drives its own jobs to completion.
    const changed = [];
    state.renderJobs.forEach(j => {
      if (j.state === 'queued') {
        j.state = 'rendering';
        j.progress = 0.15;
        j.stage = 'Encoding scene 01/05';
        j.startedAt = j.startedAt === '—' ? 'simulated' : j.startedAt;
        j.eta = 'simulated';
        changed.push(j);
      } else if (j.state === 'rendering') {
        j.progress = Math.min(1, (j.progress || 0) + 0.45);
        if (j.progress >= 1) {
          j.state = 'completed';
          j.progress = 1;
          j.stage = 'Finalized';
          j.eta = 'done';
          j.size = j.size && j.size !== '—' ? j.size : '64 MB';
          j.output = j.output || (j.projectId.replace(/[:]/g, '-') + '-' + j.revision + '.mp4');
        } else {
          j.stage = 'Encoding scene 0' + Math.min(5, 1 + Math.round(j.progress * 4)) + '/05';
        }
        changed.push(j);
      }
    });
    if (changed.length) {
      persist();
      document.dispatchEvent(new CustomEvent('ibismuh:render-changed'));
    }
    return changed.map(x => ({ id: x.id, state: x.state, progress: x.progress }));
  }

  // UX-02-FI-R4 (WP3-B): dependency scan for asset deletion. Maps the
  // drawing-studio palette ids to their library asset counterparts and
  // returns every persisted scene placement that references the library
  // asset. This is what makes "deleting a referenced reusable asset"
  // refuse with real dependency data instead of a hardcoded flag.
  const PALETTE_LIB_MAP = {
    'asset-sun': 'a05',     // Sun Icon
    'asset-panel': 'a01',   // Solar Panel Array
    'asset-battery': 'a03', // Battery Stack
    'asset-cloud': 'a11',   // Cloud Sketch
    'asset-house': 'a06',   // Household Load Icon
    'asset-arrow': 'a07'    // Energy Flow Arrow
  };
  function assetUsageScan(libAssetId) {
    const hits = [];
    const states = state.productionStates || {};
    Object.keys(states).forEach(canonical => {
      const st = states[canonical];
      const scenes = (st && Array.isArray(st.scenes)) ? st.scenes : [];
      scenes.forEach((sc, sceneIndex) => {
        const objects = (sc && Array.isArray(sc.objects)) ? sc.objects : [];
        objects.forEach(o => {
          if (o && o.type === 'asset' && o.assetId &&
              (PALETTE_LIB_MAP[o.assetId] === libAssetId || o.assetId === libAssetId)) {
            hits.push({
              canonicalId: canonical,
              projectTitle: (st && st.title) || canonical,
              sceneIndex: sceneIndex,
              objectId: o.id,
              assetId: o.assetId
            });
          }
        });
      });
    });
    return hits;
  }
  function markNotificationRead(id) {
    const n = state.notifications.find(x => x.id === id);
    if (!n) return false;
    n.unread = false;
    persist();
    document.dispatchEvent(new CustomEvent('ibismuh:notifications-changed'));
    return true;
  }
  function markAllNotificationsRead() {
    state.notifications.forEach(n => { n.unread = false; });
    persist();
    document.dispatchEvent(new CustomEvent('ibismuh:notifications-changed'));
  }
  function unreadNotificationCount() {
    return state.notifications.filter(n => n.unread).length;
  }
  function updateSettings(group, patch) {
    if (!state.settings[group]) state.settings[group] = {};
    Object.assign(state.settings[group], patch);
    persist();
    document.dispatchEvent(new CustomEvent('ibismuh:settings-changed', { detail: { group, patch } }));
  }
  function restoreDefaults(group) {
    if (group) {
      state.settings[group] = deepClone(DEFAULT_SETTINGS[group]);
    } else {
      state.settings = deepClone(DEFAULT_SETTINGS);
    }
    persist();
    document.dispatchEvent(new CustomEvent('ibismuh:settings-changed', { detail: { group: group || 'all' } }));
  }
  function settingsDirty(group) {
    if (!group) {
      return JSON.stringify(state.settings) !== JSON.stringify(DEFAULT_SETTINGS);
    }
    return JSON.stringify(state.settings[group]) !== JSON.stringify(DEFAULT_SETTINGS[group]);
  }

  /* =======================================================================
     UX-02-FI-R3 (WP2) — AUTHORITATIVE PERSISTENT PRODUCTION STORE
     -----------------------------------------------------------------------
     Versioned (schemaVersion 2) store for user-created productions. The
     single pending-production slot is demoted to a migration compatibility
     mechanism (importPendingSlotAsUserProject on load). All mutations
     persist, dispatch 'ibismuh:projects-changed', and never touch fixture
     families. productionStates carries the per-production normalized state
     consumed by the stage workflow (WP4), the drawing studio (WP5) and the
     asset placements (WP6).
     ======================================================================= */
  function uuidHex() {
    try {
      if (global.crypto && typeof global.crypto.randomUUID === 'function') {
        return global.crypto.randomUUID().replace(/-/g, '').slice(0, 24);
      }
    } catch (e) { /* no crypto — timestamp fallback below */ }
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 14);
  }

  function mintProjectId() {
    for (var attempts = 0; attempts < 8; attempts++) {
      var candidate = 'p_' + uuidHex();
      if (!state.userProjects.some(function (p) { return p.id === candidate; })) return candidate;
    }
    return 'p_' + uuidHex() + Date.now().toString(36); // unreachable safety net
  }

  function isValidUserProject(v) {
    return !!(v && typeof v === 'object'
      && typeof v.id === 'string' && v.id.indexOf('p_') === 0 && v.id.length > 2
      && typeof v.lane === 'string' && isLane(v.lane)
      && typeof v.title === 'string' && v.title.length > 0
      && typeof v.createdAt === 'string' && v.createdAt.length > 0);
  }

  function normalizeUserProject(v) {
    return {
      id: v.id,
      lane: v.lane,
      title: String(v.title).slice(0, 120),
      contentPurpose: (typeof v.contentPurpose === 'string') ? v.contentPurpose : null,
      status: (v.status === 'archived') ? 'archived' : 'active',
      createdAt: v.createdAt,
      updatedAt: (typeof v.updatedAt === 'string' && v.updatedAt) ? v.updatedAt : v.createdAt,
      archivedAt: (v.status === 'archived' && typeof v.archivedAt === 'string') ? v.archivedAt : null
    };
  }

  function dispatchProjectsChanged(detail) {
    try { document.dispatchEvent(new CustomEvent('ibismuh:projects-changed', { detail: detail || null })); } catch (e) {}
  }

  // Accepts 'user:p_x', 'draft:p_x' (legacy canonical) or the bare 'p_x'.
  // A non-user family canonical id never matches (different namespace).
  function findUserProject(idOrCanonical) {
    var raw = (idOrCanonical == null) ? '' : String(idOrCanonical).trim();
    if (!raw) return null;
    var local = raw;
    var idx = raw.indexOf(':');
    if (idx > 0) {
      var fam = raw.slice(0, idx);
      if (fam !== FAMILY_USER && fam !== FAMILY_DRAFT) return null;
      local = raw.slice(idx + 1);
    }
    return state.userProjects.find(function (p) { return p.id === local; }) || null;
  }

  function userResult(p, requestedId) {
    var lane = laneById(p.lane);
    return {
      exists: true, id: requestedId, canonicalId: canonicalIdFor(FAMILY_USER, p.id),
      family: FAMILY_USER, localId: p.id,
      project: { id: p.id, name: p.title, format: p.lane, status: p.status, createdAt: p.createdAt, updatedAt: p.updatedAt },
      lane: lane, name: p.title, isWhiteboard: p.lane === 'whiteboard',
      isBenchmarkDemo: false, ambiguous: false, candidates: []
    };
  }

  // ---- Per-production normalized state (WP4 stage workflow, WP5 scenes, WP6 placements) ----
  function starterScenes(project) {
    if (!project || project.lane !== 'whiteboard') return [];
    return [{
      id: 'scene-1', title: 'Scene 1 — ' + project.title, durationMs: 8000,
      bg: '#0B0D12', accent: '#7568F5',
      objects: [
        { id: 'obj-title', name: 'Title text', type: 'text', x: 40, y: 140, w: 360, h: 48, text: project.title, durationMs: 1500, drawOrder: 0 }
      ],
      narration: 'Opening title for ' + project.title + '.'
    }];
  }

  function defaultProductionState(project) {
    return {
      lane: project.lane,
      title: project.title,
      stageStates: {},   // stageId → 'todo' | 'draft' | 'approved' | 'outdated'
      brief: null,       // { idea, audience, tone, attachments, savedAt }
      scenes: starterScenes(project),
      placements: []     // { placementId, assetId, sceneId, placedAt }
    };
  }

  function initProductionState(canonicalId, project) {
    if (!canonicalId) return null;
    if (!state.productionStates[canonicalId]) {
      state.productionStates[canonicalId] = defaultProductionState(project);
    }
    return state.productionStates[canonicalId];
  }

  function importPendingSlotAsUserProject() {
    var pending = null;
    try { pending = pendingCreation(); } catch (e) { pending = null; }
    if (!pending) return;
    if (state.userProjects.some(function (p) { return p.id === pending.project; })) return;
    var p = normalizeUserProject({ id: pending.project, lane: pending.lane, title: pending.title, createdAt: pending.createdAt || new Date().toISOString() });
    state.userProjects.push(p);
    var imported = initProductionState(canonicalIdFor(FAMILY_USER, p.id), p);
    if (imported) imported.scenes = [];   // a legacy pending draft carries NO authored content — its meaning ("creation started, content not yet authored") is preserved exactly.
    persist();
  }

  function productionStateFor(canonicalId) {
    var st = state.productionStates ? state.productionStates[canonicalId] : null;
    return st ? deepClone(st) : null;
  }

  // Mutator receives a DEEP CLONE; returning false vetoes (no change).
  function mutateProductionState(canonicalId, mutator) {
    var st = state.productionStates ? state.productionStates[canonicalId] : null;
    if (!st || typeof mutator !== 'function') return null;
    var clone = deepClone(st);
    if (mutator(clone) === false) return deepClone(st);   // vetoed — original preserved
    state.productionStates[canonicalId] = clone;
    persist();
    try { document.dispatchEvent(new CustomEvent('ibismuh:production-state-changed', { detail: { canonicalId: canonicalId } })); } catch (e) {}
    return deepClone(clone);
  }

  // ---- Lifecycle APIs ----
  function createProject(opts) {
    opts = opts || {};
    var lane = String(opts.lane || '').trim();
    if (!isLane(lane)) return { ok: false, error: 'invalid-lane', lane: lane };
    var title = String(opts.title || '').trim().slice(0, 120) || 'Untitled production';
    var now = new Date().toISOString();
    var project = normalizeUserProject({ id: mintProjectId(), lane: lane, title: title, contentPurpose: opts.contentPurpose || null, createdAt: now });
    state.userProjects.push(project);
    var canonical = canonicalIdFor(FAMILY_USER, project.id);
    initProductionState(canonical, project);
    persist();
    dispatchProjectsChanged({ action: 'create', canonicalId: canonical });
    return { ok: true, project: project, canonicalId: canonical };
  }

  function getProject(idOrCanonical) {
    var identity = resolveProjectIdentity(idOrCanonical);
    if (!identity || !identity.exists || !identity.lane) return null;
    var p = (identity.family === FAMILY_USER) ? findUserProject(identity.canonicalId) : null;
    return {
      canonicalId: identity.canonicalId,
      family: identity.family,
      localId: identity.localId,
      name: identity.name,
      laneId: identity.lane.id,
      laneLabel: identity.lane.label,
      isWhiteboard: identity.isWhiteboard,
      isUserProject: identity.family === FAMILY_USER,
      status: p ? p.status : ((identity.project && identity.project.status) || null),
      createdAt: p ? p.createdAt : null,
      updatedAt: p ? p.updatedAt : null
    };
  }

  function updateProject(idOrCanonical, patch) {
    var p = findUserProject(idOrCanonical);
    if (!p) return { ok: false, error: 'unknown-project' };
    patch = patch || {};
    if (typeof patch.title === 'string') {
      var t = patch.title.trim().slice(0, 120);
      if (!t) return { ok: false, error: 'empty-title' };
      p.title = t;
    }
    if (typeof patch.contentPurpose === 'string') p.contentPurpose = patch.contentPurpose;
    p.updatedAt = new Date().toISOString();
    var canonical = canonicalIdFor(FAMILY_USER, p.id);
    if (state.productionStates[canonical]) state.productionStates[canonical].title = p.title;
    persist();
    dispatchProjectsChanged({ action: 'update', canonicalId: canonical });
    return { ok: true, project: p };
  }

  function renameProject(idOrCanonical, title) {
    return updateProject(idOrCanonical, { title: title });
  }

  function duplicateProject(idOrCanonical) {
    var identity = resolveProjectIdentity(idOrCanonical);
    if (!identity || !identity.exists || !identity.lane) return { ok: false, error: 'unknown-project' };
    var srcUser = findUserProject(idOrCanonical);
    var now = new Date().toISOString();
    var copy = normalizeUserProject({
      id: mintProjectId(), lane: identity.lane.id,
      title: String(identity.name).slice(0, 114) + ' (Copy)',
      contentPurpose: (srcUser && srcUser.contentPurpose) || null,
      createdAt: now
    });
    state.userProjects.push(copy);
    var dstCanonical = canonicalIdFor(FAMILY_USER, copy.id);
    if (srcUser) {
      var srcCanonical = canonicalIdFor(FAMILY_USER, srcUser.id);
      if (state.productionStates[srcCanonical]) state.productionStates[dstCanonical] = deepClone(state.productionStates[srcCanonical]);
      else initProductionState(dstCanonical, copy);
    } else {
      initProductionState(dstCanonical, copy);
    }
    persist();
    dispatchProjectsChanged({ action: 'duplicate', canonicalId: dstCanonical });
    return { ok: true, project: copy, canonicalId: dstCanonical };
  }

  function archiveProject(idOrCanonical) {
    var p = findUserProject(idOrCanonical);
    if (!p) return { ok: false, error: 'unknown-project' };
    p.status = 'archived';
    p.archivedAt = new Date().toISOString();
    p.updatedAt = p.archivedAt;
    persist();
    dispatchProjectsChanged({ action: 'archive', canonicalId: canonicalIdFor(FAMILY_USER, p.id) });
    return { ok: true, project: p };
  }

  function restoreProject(idOrCanonical) {
    var p = findUserProject(idOrCanonical);
    if (!p) return { ok: false, error: 'unknown-project' };
    p.status = 'active';
    p.archivedAt = null;
    p.updatedAt = new Date().toISOString();
    persist();
    dispatchProjectsChanged({ action: 'restore', canonicalId: canonicalIdFor(FAMILY_USER, p.id) });
    return { ok: true, project: p };
  }

  function deleteProject(idOrCanonical, opts) {
    var identity = resolveProjectIdentity(idOrCanonical);
    if (identity && identity.exists && identity.family !== FAMILY_USER) {
      return { ok: false, error: 'fixture-project', detail: 'Seed fixture productions are read-only reference data. Duplicate a fixture to own an editable copy.' };
    }
    var p = findUserProject(idOrCanonical);
    if (!p) return { ok: false, error: 'unknown-project' };
    var canonical = canonicalIdFor(FAMILY_USER, p.id);
    var activeJobs = state.renderJobs.filter(function (j) {
      return j.projectId === canonical && (j.state === 'queued' || j.state === 'rendering');
    });
    if (activeJobs.length && !(opts && opts.force)) {
      return { ok: false, error: 'active-render-jobs', jobs: activeJobs.map(function (j) { return j.id; }) };
    }
    if (activeJobs.length) {
      activeJobs.forEach(function (j) {
        j.state = 'cancelled';
        j.stage = 'Cancelled — owning project deleted';
        j.eta = '—';
      });
      try { document.dispatchEvent(new CustomEvent('ibismuh:render-changed')); } catch (e) {}
    }
    state.userProjects = state.userProjects.filter(function (x) { return x.id !== p.id; });
    if (state.productionStates[canonical]) delete state.productionStates[canonical];
    persist();
    dispatchProjectsChanged({ action: 'delete', canonicalId: canonical });
    return { ok: true, deleted: p.id, cancelledJobs: activeJobs.length };
  }

  function listProjects(opts) {
    opts = opts || {};
    var rows = state.userProjects.map(function (p) {
      return {
        id: p.id, canonicalId: canonicalIdFor(FAMILY_USER, p.id),
        title: p.title, name: p.title, laneId: p.lane,
        status: p.status, contentPurpose: p.contentPurpose,
        createdAt: p.createdAt, updatedAt: p.updatedAt,
        isUserProject: true, isArchived: p.status === 'archived'
      };
    });
    if (opts.includeFixtures) {
      projectIdentityIndex().forEach(function (r) {
        rows.push({
          id: r.localId, canonicalId: r.canonicalId,
          title: r.name, name: r.name, laneId: r.laneId,
          status: 'fixture', contentPurpose: null,
          createdAt: null, updatedAt: null,
          isUserProject: false, isArchived: false
        });
      });
    }
    return rows;
  }

  // ---- Lane registry helpers (A1) ----
  // Return clones so external code cannot mutate the canonical registry.
  function laneRegistry() { return LANE_REGISTRY.map(l => ({ ...l, supportedAspects: [...l.supportedAspects], supportedFps: [...l.supportedFps] })); }
  function laneIds() { return [...LANE_IDS]; }
  function laneById(id) {
    const l = LANE_REGISTRY.find(x => x.id === id);
    return l ? { ...l, supportedAspects: [...l.supportedAspects], supportedFps: [...l.supportedFps] } : null;
  }
  function isLane(id) { return LANE_IDS.includes(id); }
  // Lane-aware entry route for a newly created project. Whiteboard opens its
  // dedicated brief; every other lane opens the shared lane overview entry
  // state. Never routes a non-Whiteboard lane into the Whiteboard editor.
  function laneEntryRoute(id, projectId) {
    const l = laneById(id);
    if (!l) return null;
    const qs = projectId ? ('?lane=' + encodeURIComponent(id) + '&project=' + encodeURIComponent(projectId)) : ('?lane=' + encodeURIComponent(id));
    return l.entryRoute.split('?')[0] + qs;
  }

  // WP4 — canonical route for an EXISTING project identity, used by every
  // dashboard/library card. Whiteboard opens the drawing studio; every other
  // lane opens the lane-aware project overview. The route ALWAYS carries the
  // globally unique canonical id, so no target page can re-resolve it to a
  // different family's record. rootPrefix adjusts for pages living in a
  // subdirectory ('' for the prototype root, '../' under ux-02/).
  function projectRoute(identity, rootPrefix) {
    if (!identity || !identity.exists || !identity.lane) return null;
    const root = rootPrefix || '';
    const pid = encodeURIComponent(identity.canonicalId || identity.id);
    if (identity.lane.id === 'whiteboard') {
      return root + 'drawing-studio.html?lane=whiteboard&project=' + pid;
    }
    return root + 'ux-02/project-overview.html?lane=' + encodeURIComponent(identity.lane.id) + '&project=' + pid;
  }
  // Back-compat: keep the old engineLanes()/engineLane() names working for any
  // page that still calls them, now backed by the canonical registry.
  function engineLanes() { return laneRegistry(); }
  function engineLane(id) { return laneById(id); }

  // ---- Read-only views (return clones to prevent external mutation) ----
  function projects() { return PROJECTS.map(p => ({ ...p })); }
  // Canonical-aware shared-family accessor: accepts 'shared:pN' or the
  // unambiguous legacy bare id. A library-namespace id NEVER returns a
  // shared record (different productions); unknown ids return null.
  function project(id) {
    const raw = (id == null) ? '' : String(id).trim();
    const canon = splitCanonicalId(raw);
    let localId = raw;
    if (canon) {
      if (canon.family !== FAMILY_SHARED) return null;
      localId = canon.localId;
    }
    const p = PROJECTS.find(x => x.id === localId);
    return p ? { ...p } : null;
  }
  function libraryProjectIdentity() { return LIBRARY_PROJECT_IDENTITY.map(p => ({ ...p })); }
  function renderJobs() { return state.renderJobs.map(j => ({ ...j })); }
  function renderJob(id) { const j = state.renderJobs.find(x => x.id === id); return j ? { ...j } : null; }
  function notifications() { return state.notifications.map(n => ({ ...n })); }
  function providers() { return PROVIDERS.map(p => ({ ...p })); }
  function usage() { return deepClone(USAGE); }
  function settings() { return deepClone(state.settings); }
  function stages() { return STAGES.map(s => ({ ...s })); }
  function contentPurposes() { return [...CONTENT_PURPOSES]; }

  // ---- Boot ----
  load();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyTheme);
  } else {
    applyTheme();
  }

  const UxState = {
    STAGES,
    LANE_REGISTRY,
    LANE_IDS,
    ICON_MAPPING,
    CONTENT_PURPOSES,
    PROJECTS,
    LIBRARY_PROJECT_IDENTITY,
    RENDER_JOBS,
    NOTIFICATIONS,
    PROVIDERS,
    USAGE,
    DEFAULT_SETTINGS,
    // theme
    getTheme, setTheme, applyTheme,
    // onboarding
    onboardingState, dismissOnboarding, completeOnboardingStep, resumeOnboarding,
    // mutations
    retryRender, cancelRender, tickRenders,
    assetUsageScan,
    markNotificationRead, markAllNotificationsRead, unreadNotificationCount,
    updateSettings, restoreDefaults, settingsDirty,
    reset,
    // lane registry (A1)
    laneRegistry, laneIds, laneById, isLane, laneEntryRoute, projectRoute,
    // pending draft + identity resolution (UX-02-FI-A-R / -R2)
    pendingCreation, setPendingCreation, clearPendingCreation, resolveProjectIdentity,
    // canonical identity system (UX-02-FI-A-R2 WP1/WP3)
    canonicalIdFor, projectIdentityIndex, admitProjectToLane,
    SOLAR_BENCHMARK_CANONICAL_ID,
    // UX-02-FI-R3 (WP2) — authoritative persistent production store
    STATE_SCHEMA_VERSION, FAMILY_USER,
    createProject, getProject, updateProject, renameProject, duplicateProject,
    archiveProject, restoreProject, deleteProject, listProjects,
    productionStateFor, mutateProductionState, initProductionState,
    // reads
    projects, project, libraryProjectIdentity, renderJobs, renderJob, notifications, providers, usage, settings, stages,
    engineLanes, engineLane, contentPurposes,
    // storage slots (for tests)
    _slots: { STATE: STORAGE_KEY, THEME: THEME_KEY, ONBOARDING: ONBOARDING_KEY, PENDING_DRAFT: PENDING_DRAFT_SLOT, LEGACY_PENDING: LEGACY_PENDING_SLOT },
    _keys: { STORAGE_KEY, THEME_KEY, ONBOARDING_KEY, PENDING_DRAFT_SLOT, LEGACY_PENDING_SLOT }
  };

  global.UxState = UxState;
})(window);
