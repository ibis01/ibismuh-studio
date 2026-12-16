/* ==========================================================================
   Ibismuh Studio — UX-02 Shared Mock State
   Provides cross-page continuity for the global platform prototype:
   - projects, render jobs, notifications, assets, providers, usage, settings
   - localStorage persistence with in-memory fallback
   - dark/light theme toggle
   - notification read/unread state
   - render job retry / cancel
   No real network, no real account mutations.
   ========================================================================== */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'ibismuh-ux02-state-v1';
  const THEME_KEY = 'ibismuh-ux02-theme';
  const ONBOARDING_KEY = 'ibismuh-ux02-onboarding';

  // ---- Canonical 7-stage Whiteboard production workflow ----
  // (User-defined exact stages; do NOT abbreviate or omit.)
  const STAGES = [
    { id: 'brief',      label: 'Production brief',            icon: 'clipboard-list' },
    { id: 'script',     label: 'Script and teaching plan',    icon: 'file' },
    { id: 'storyboard', label: 'Visual storyboard',           icon: 'layers' },
    { id: 'drawing',    label: 'Drawing studio',              icon: 'pen-tool' },
    { id: 'voice',      label: 'Voice and sound',             icon: 'mic' },
    { id: 'review',     label: 'Review and quality control',  icon: 'check-circle' },
    { id: 'render',     label: 'Render and delivery',         icon: 'youtube' }
  ];

  // ---- Canonical engine lanes (from lane-contracts.ts @ 6c9c986) ----
  // Six core lanes per the registry. Internal identifiers are the
  // VideoType values from lane-contracts.ts; labels are from
  // LANE_UI_META_BASE. Engine lane, content purpose and visual style
  // are distinct concerns.
  const ENGINE_LANES = [
    { id: 'classic',    label: 'Narration',           renderMode: 'kenburns',  icon: 'file',         bestFor: 'Narration-led pieces — essays, explainers and listicles with a cover image.' },
    { id: 'story',      label: 'Ken Burns',           renderMode: 'kenburns',  icon: 'film',         bestFor: 'Visual stories told scene by scene, with AI-painted art and camera moves.' },
    { id: 'whiteboard', label: 'Whiteboard',          renderMode: 'whiteboard',icon: 'pen-tool',     bestFor: 'Teaching something step by step — tutorials and explainers that build on screen.' },
    { id: 'graphics2d', label: '2D Motion Graphics',  renderMode: 'graphics',  icon: 'bar-chart-3',  bestFor: 'Data and punchy headlines — charts, counters and stats, rendered free of image costs.' },
    { id: 'character',  label: 'Character Animation', renderMode: 'kenburns',  icon: 'users',        bestFor: 'A recurring host or mascot — pick a cast character and it presents your story.' },
    { id: 'slides',     label: 'Keynote Slides',      renderMode: 'slides',    icon: 'presentation', bestFor: 'Quotes, tips and headlines as a vertical 9:16 deck for Shorts and Reels.' }
  ];

  // Content purposes (distinct from engine lanes)
  // Tutorial, explainer, kinetic typography are CONTENT PURPOSES or VISUAL
  // STYLES, not independent engines. They ride on top of the six engine lanes.
  const CONTENT_PURPOSES = [
    'tutorial', 'explainer', 'narrative', 'brand', 'quotes', 'demonstration', 'lesson', 'product-spotlight'
  ];

  // ---- Mock projects (shared across every UX-02 page) ----
  // format field now carries the canonical engine lane id.
  // contentPurpose field carries the content purpose (separate concern).
  const PROJECTS = [
    { id: 'p1',  name: 'Intro to Linear Algebra',          format: 'whiteboard', contentPurpose: 'tutorial',     status: 'rendering',  stage: 'render',     progress: 0.62, owner: 'Ade',   updated: '2m ago',  thumb: '#7568F5' },
    { id: 'p2',  name: 'Cellular Respiration — Pyruvate',   format: 'whiteboard', contentPurpose: 'explainer',    status: 'review',     stage: 'review',     progress: 0.95, owner: 'Ade',   updated: '14m ago', thumb: '#36C99A' },
    { id: 'p3',  name: 'Newton’s Third Law — Live Demo',    format: 'story',      contentPurpose: 'demonstration',status: 'rendering',  stage: 'render',     progress: 0.31, owner: 'Ola',   updated: '3m ago',  thumb: '#F0B45B' },
    { id: 'p4',  name: 'The French Revolution (1789)',      format: 'story',      contentPurpose: 'narrative',    status: 'failed',     stage: 'render',     progress: 0.08, owner: 'Ade',   updated: '1h ago',  thumb: '#EF6B73' },
    { id: 'p5',  name: 'Quick Sort Visualized',             format: 'graphics2d', contentPurpose: 'tutorial',     status: 'completed',  stage: 'render',     progress: 1.00, owner: 'Tomi',  updated: '5h ago',  thumb: '#7568F5' },
    { id: 'p6',  name: 'Brand Motion Pack — Q4',            format: 'graphics2d', contentPurpose: 'brand',        status: 'queued',     stage: 'render',     progress: 0.00, owner: 'Ola',   updated: '8m ago',  thumb: '#9B8AFF' },
    { id: 'p7',  name: 'Top 10 Quotes — Vertical Deck',     format: 'slides',     contentPurpose: 'quotes',       status: 'rendering',  stage: 'render',     progress: 0.74, owner: 'Ade',   updated: '6m ago',  thumb: '#F0B45B' },
    { id: 'p8',  name: 'Photosynthesis for Grade 9',        format: 'whiteboard', contentPurpose: 'explainer',    status: 'review',     stage: 'review',     progress: 0.88, owner: 'Tomi',  updated: '20m ago', thumb: '#36C99A' },
    { id: 'p9',  name: 'How Compounding Works',             format: 'classic',    contentPurpose: 'explainer',    status: 'drawing',    stage: 'drawing',    progress: 0.42, owner: 'Ade',   updated: '1m ago',  thumb: '#7568F5' },
    { id: 'p10', name: 'Spanish Subjunctive Mood',          format: 'whiteboard', contentPurpose: 'tutorial',     status: 'script',     stage: 'script',     progress: 0.18, owner: 'Ola',   updated: '32m ago', thumb: '#9B8AFF' },
    { id: 'p11', name: 'Stoichiometry — Limiting Reactant', format: 'whiteboard', contentPurpose: 'tutorial',     status: 'archived',   stage: 'render',     progress: 1.00, owner: 'Tomi',  updated: '3d ago',  thumb: '#6B7180' },
    { id: 'p12', name: 'Onboarding — How to Sketch',        format: 'whiteboard', contentPurpose: 'tutorial',     status: 'brief',      stage: 'brief',      progress: 0.05, owner: 'Ade',   updated: '47m ago', thumb: '#7568F5' }
  ];

  // ---- Mock render jobs (Page 05) ----
  const RENDER_JOBS = [
    { id: 'r1',  projectId: 'p1',  revision: 'v3',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'rendering', progress: 0.62, stage: 'Composing scene 04/06',         startedAt: '12:31:08', eta: '4m 20s',  size: '184 MB' },
    { id: 'r2',  projectId: 'p3',  revision: 'v2',  resolution: '3840×2160', aspect: '16:9',   fps: 30, format: 'mp4',   state: 'rendering', progress: 0.31, stage: 'Encoding scene 02/05',          startedAt: '12:18:42', eta: '11m 08s', size: '420 MB' },
    { id: 'r3',  projectId: 'p7',  revision: 'v1',  resolution: '1920×1080', aspect: '16:9',   fps: 30, format: 'webm',  state: 'rendering', progress: 0.74, stage: 'Encoding scene 05/05',          startedAt: '12:09:11', eta: '2m 14s',  size: '92 MB'  },
    { id: 'r4',  projectId: 'p6',  revision: 'v1',  resolution: '1920×1080', aspect: '16:9',   fps: 30, format: 'mp4',   state: 'queued',    progress: 0.00, stage: 'Waiting for render slot',       startedAt: '—',         eta: 'queued',  size: '—'      },
    { id: 'r5',  projectId: 'p4',  revision: 'v4',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'failed',    progress: 0.08, stage: 'Asset rasterization',          startedAt: '11:42:01', eta: '—',       size: '—',     failure: 'scene 02 asset "marie-antoinette.png" failed the registered-ink validation gate (mask outside source rect). Asset rejected; render refused at admission.' },
    { id: 'r6',  projectId: 'p5',  revision: 'v2',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'completed', progress: 1.00, stage: 'Finalized',                     startedAt: '07:14:55', eta: 'done',    size: '64 MB', completedAt: '07:31:22', output: 'quick-sort-viz-v2.mp4' },
    { id: 'r7',  projectId: 'p11', revision: 'v1',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'completed', progress: 1.00, stage: 'Finalized',                     startedAt: 'yesterday',eta: 'done',    size: '78 MB', completedAt: 'yesterday', output: 'stoichiometry-v1.mp4' },
    { id: 'r8',  projectId: 'p2',  revision: 'v5',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'cancelled', progress: 0.45, stage: 'Cancelled by owner',            startedAt: '11:02:18', eta: '—',       size: '—'      },
    { id: 'r9',  projectId: 'p8',  revision: 'v1',  resolution: '1920×1080', aspect: '16:9',   fps: 24, format: 'mp4',   state: 'queued',    progress: 0.00, stage: 'Waiting for render slot',       startedAt: '—',         eta: 'queued',  size: '—'      },
    { id: 'r10', projectId: 'p9',  revision: 'v1',  resolution: '1280×720',  aspect: '16:9',   fps: 24, format: 'webm',  state: 'failed',    progress: 0.22, stage: 'Voice anchor resolution',      startedAt: '10:21:54', eta: '—',       size: '—',     failure: 'TTS provider returned 503 after 3 retries (rate limited). Render aborted at voice anchor step.' }
  ];

  // ---- Mock notifications (Page 06) ----
  const NOTIFICATIONS = [
    { id: 'n1',  ts: '12:48',  category: 'approval',  unread: true,  severity: 'warning', title: 'Revision approval needed — Cellular Respiration v5', body: 'Ade requested approval of revision v5. 4 scenes changed.', projectId: 'p2',  cta: 'Open review' },
    { id: 'n2',  ts: '12:41',  category: 'render',    unread: true,  severity: 'error',   title: 'Render failed — French Revolution v4',                  body: 'Asset rasterization gate refused. Scene 02 “marie-antoinette.png”.', projectId: 'p4', cta: 'View failure' },
    { id: 'n3',  ts: '12:33',  category: 'render',    unread: true,  severity: 'success', title: 'Render completed — Quick Sort Visualized v2',           body: '64 MB / 24 fps / 1m 47s. Ready for delivery.',                 projectId: 'p5', cta: 'Preview output' },
    { id: 'n4',  ts: '12:18',  category: 'generation',unread: true,  severity: 'neutral', title: 'Storyboard generation complete — How Compounding Works', body: '6 scenes generated in 38s. Review and refine.',                projectId: 'p9', cta: 'Open storyboard' },
    { id: 'n5',  ts: '11:55',  category: 'asset',     unread: true,  severity: 'warning', title: 'Asset issue — marie-antoinette.png',                    body: 'Mask falls outside source rect. Registered-ink validation failed.', projectId: 'p4', cta: 'Inspect asset' },
    { id: 'n6',  ts: '11:32',  category: 'provider',  unread: false, severity: 'error',   title: 'Provider degraded — OpenAI TTS (US-Tess)',              body: '503 rate-limit on last 3 requests. Falling back to ElevenLabs.',  projectId: null, cta: 'View providers' },
    { id: 'n7',  ts: '11:02',  category: 'usage',     unread: false, severity: 'warning', title: 'Render minutes at 88% of monthly allowance',            body: '1,840 / 2,100 minutes used. 260 minutes remaining.',            projectId: null, cta: 'View usage' },
    { id: 'n8',  ts: '10:21',  category: 'render',    unread: false, severity: 'error',   title: 'Render failed — How Compounding Works v1',              body: 'TTS provider returned 503 after 3 retries.',                    projectId: 'p9', cta: 'View failure' },
    { id: 'n9',  ts: '09:48',  category: 'approval',  unread: false, severity: 'success', title: 'Revision approved — Quick Sort Visualized v1',          body: 'Tomi approved v1. Cleared for render.',                         projectId: 'p5', cta: 'Open project' },
    { id: 'n10', ts: '09:14',  category: 'conflict',  unread: false, severity: 'warning', title: 'Revision conflict — Newton’s Third Law',                body: 'v2 supersedes an in-flight render of v1. v1 render was cancelled.', projectId: 'p3', cta: 'Open project' },
    { id: 'n11', ts: '08:42',  category: 'generation',unread: false, severity: 'neutral', title: 'Script generation complete — Spanish Subjunctive Mood', body: '12 beats generated. Teaser + 4 teaching beats + 7 practice beats.', projectId: 'p10', cta: 'Open script' },
    { id: 'n12', ts: '07:31',  category: 'render',    unread: false, severity: 'success', title: 'Render completed — Quick Sort Visualized v2',           body: '(duplicate of n3 — earlier notification thread)',               projectId: 'p5', cta: null }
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
      { ts: '12:48 today', capability: 'render',    project: 'p1', amount: 4.2,  unit: 'min', cost: 'paid' },
      { ts: '12:33 today', capability: 'render',    project: 'p5', amount: 1.8,  unit: 'min', cost: 'paid' },
      { ts: '12:18 today', capability: 'image',     project: 'p9', amount: 6,    unit: 'imgs',cost: 'paid' },
      { ts: '11:55 today', capability: 'image',     project: 'p4', amount: 2,    unit: 'imgs',cost: 'paid' },
      { ts: '11:32 today', capability: 'tts',       project: 'p9', amount: 0.4,  unit: 'min', cost: 'paid' },
      { ts: '10:21 today', capability: 'tts',       project: 'p9', amount: 0.0,  unit: 'min', cost: 'paid' },
      { ts: '09:48 today', capability: 'language',  project: 'p10',amount: 24,   unit: 'k tok',cost: 'paid' },
      { ts: '08:42 today', capability: 'language',  project: 'p10',amount: 18,   unit: 'k tok',cost: 'paid' }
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
    renderJobs: RENDER_JOBS.map(j => ({ ...j })),
    notifications: NOTIFICATIONS.map(n => ({ ...n })),
    settings: deepClone(DEFAULT_SETTINGS)
  };

  function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.renderJobs) state.renderJobs = parsed.renderJobs;
        if (parsed.notifications) state.notifications = parsed.notifications;
        if (parsed.settings) state.settings = Object.assign(deepClone(DEFAULT_SETTINGS), parsed.settings);
      }
    } catch (e) { /* fall back to in-memory */ }
  }

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { /* in-memory only */ }
  }

  function reset() {
    state.renderJobs = RENDER_JOBS.map(j => ({ ...j }));
    state.notifications = NOTIFICATIONS.map(n => ({ ...n }));
    state.settings = deepClone(DEFAULT_SETTINGS);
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

  // ---- Read-only views (return clones to prevent external mutation) ----
  function projects() { return PROJECTS.map(p => ({ ...p })); }
  function project(id) { const p = PROJECTS.find(x => x.id === id); return p ? { ...p } : null; }
  function renderJobs() { return state.renderJobs.map(j => ({ ...j })); }
  function renderJob(id) { const j = state.renderJobs.find(x => x.id === id); return j ? { ...j } : null; }
  function notifications() { return state.notifications.map(n => ({ ...n })); }
  function providers() { return PROVIDERS.map(p => ({ ...p })); }
  function usage() { return deepClone(USAGE); }
  function settings() { return deepClone(state.settings); }
  function stages() { return STAGES.map(s => ({ ...s })); }
  function engineLanes() { return ENGINE_LANES.map(l => ({ ...l })); }
  function engineLane(id) { const l = ENGINE_LANES.find(x => x.id === id); return l ? { ...l } : null; }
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
    ENGINE_LANES,
    CONTENT_PURPOSES,
    PROJECTS,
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
    retryRender, cancelRender,
    markNotificationRead, markAllNotificationsRead, unreadNotificationCount,
    updateSettings, restoreDefaults, settingsDirty,
    reset,
    // reads
    projects, project, renderJobs, renderJob, notifications, providers, usage, settings, stages,
    engineLanes, engineLane, contentPurposes,
    // storage keys (for tests)
    _keys: { STORAGE_KEY, THEME_KEY, ONBOARDING_KEY }
  };

  global.UxState = UxState;
})(window);
