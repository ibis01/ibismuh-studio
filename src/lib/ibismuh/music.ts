// Background-music library & mixing engine.
//
// Design goals (from the product spec):
//   1. A real, metadata-backed library — every track carries its license record
//      (type, source, commercial-use, attribution, evidence, Content ID notes)
//      so a monetized upload can always prove its soundtrack is safe.
//   2. Ibismuh Studio-original beds are SYNTHESIZED in-app from pure oscillators —
//      zero third-party samples, zero Content ID risk, fully loopable.
//   3. Users can upload their OWN licensed tracks (YouTube Audio Library,
//      CC, commercial licenses) with full attribution metadata.
//   4. Auto mood-matching: the video's niche maps to mood tags; the engine
//      picks the best active track (longest match, prefers loop-free fits).
//   5. The mix (loop, trim, volume, fades, ducking, loudnorm) is pure FFmpeg —
//      the original voiceover WAV and the track file stay separate assets, so
//      changing the soundtrack never regenerates the narration.
//
// The render pipeline falls back to the inline per-niche drone (render.ts
// MUSIC_PROFILES) when no active track matches — the beat never drops.

import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { db } from "./tenant-db";
import { rawDatabase } from "./raw-db/billing";
import { currentCtx } from "./tenant";
import type { MusicTrack } from "@prisma/client";
import { sanitizeDuckIntensity, type DuckIntensity } from "./audiomix";
import {
  classifyRights,
  fingerprintBytes,
  isRecommendable,
  sanitizeLicenseCategory,
  type LicenseCategory,
} from "./music-rights";
import { getUserSetting } from "./settings";
import { log } from "./log";

// S57/T-57.2 — the module's logger (the old [music] prefix became a binding).
const musicLog = log.child({ mod: "music" });
import { sanitizeMusicPick, type MusicPick } from "./studio-doc";

const execFileAsync = promisify(execFile);

async function getSetting(key: string): Promise<string | null> {
  // Stage 2 — per-user preferences (was the global Setting row).
  return getUserSetting(key);
}

import { scratchDir, UPLOAD_ROOT, putFromPath } from "./storage";

// Storage seam (T-3.7): the library ships as SYSTEM assets — local scratch
// (_music layout unchanged), s3 driver uploads with system:true (no quota).
export const MUSIC_DIR = scratchDir("_music");
export const MAX_TRACK_BYTES = 60 * 1024 * 1024; // 60 MB upload cap
const TRACK_DURATION_SEC = 60; // original beds — loops seamlessly via 1/60-quantized cycles

// ---------------------------------------------------------------------------
// Settings (Setting-table keys, applied when a video has no override)
// ---------------------------------------------------------------------------

export interface MusicSettings {
  enabled: boolean; // music on/off by default
  mode: "auto" | "manual"; // auto = mood-match by niche; manual = fixed track
  trackId: string | null; // used when mode === "manual"
  volume: number; // 0..1 slider (mapped onto the bed gain)
  fadeInSec: number;
  fadeOutSec: number;
  ducking: boolean; // auto-duck the bed under the voice
  duckingIntensity: DuckIntensity; // subtle | standard | strong
}

const DEFAULT_SETTINGS: MusicSettings = {
  enabled: true,
  mode: "auto",
  trackId: null,
  volume: 0.5,
  fadeInSec: 1.5,
  fadeOutSec: 2.5,
  ducking: true,
  duckingIntensity: "standard",
};

export async function getMusicSettings(): Promise<MusicSettings> {
  const [enabled, mode, trackId, volume, fadeIn, fadeOut, ducking, duckingIntensity] = await Promise.all([
    getSetting("music.enabled"),
    getSetting("music.mode"),
    getSetting("music.trackId"),
    getSetting("music.volume"),
    getSetting("music.fadeInSec"),
    getSetting("music.fadeOutSec"),
    getSetting("music.ducking"),
    getSetting("music.duckingIntensity"),
  ]);
  return {
    enabled: enabled === null ? DEFAULT_SETTINGS.enabled : enabled === "true",
    mode: mode === "manual" ? "manual" : "auto",
    trackId: trackId || null,
    volume: Number.isFinite(Number(volume)) && volume !== null ? Number(volume) : DEFAULT_SETTINGS.volume,
    fadeInSec: Number.isFinite(Number(fadeIn)) && fadeIn !== null ? Number(fadeIn) : DEFAULT_SETTINGS.fadeInSec,
    fadeOutSec: Number.isFinite(Number(fadeOut)) && fadeOut !== null ? Number(fadeOut) : DEFAULT_SETTINGS.fadeOutSec,
    ducking: ducking === null ? DEFAULT_SETTINGS.ducking : ducking === "true",
    duckingIntensity: sanitizeDuckIntensity(duckingIntensity ?? DEFAULT_SETTINGS.duckingIntensity),
  };
}

/**
 * Sound-effect cues on/off (Settings → Sound). S43: default OFF — matches
 * settings-public's DEFAULT_SETTINGS ("sfx.enabled": "false"); the synthesized
 * boom/sting cues surprised viewers more than they retained them. Existing
 * installs that explicitly saved a value keep it; only never-touched rows
 * flip. The Timeline Studio's per-scene picker is unaffected (it rides the
 * doc, not this switch).
 */
export async function getSfxEnabled(): Promise<boolean> {
  const v = await getSetting("sfx.enabled");
  return v === null ? false : v === "true";
}

/**
 * Is music ON for this render at all? Distinct from track resolution:
 * false → NO bed whatsoever; true + no matching track → synthesized drone.
 */
export async function isMusicEnabledForVideo(video: { musicEnabled: boolean | null }): Promise<boolean> {
  if (video.musicEnabled !== null) return video.musicEnabled;
  return (await getMusicSettings()).enabled;
}

/**
 * S7-audit: the ONE pure truth for "does this render lay a bed at all" —
 * consumed by the render flag (video-jobs), the mix preview
 * (audio-preview), the music audition (sound route) and the export credits
 * so the four surfaces can never drift again. The doc pick re-tops the
 * chain, mirroring the resolver's own enablement line:
 *   "off"         → false — true silence. The FLAG is what silences the
 *                   finalizer's drone fallback; a resolver null alone reads
 *                   as "no match" and drones (the pre-S7 conflation).
 *   auto/mood/    → true — an explicit studio pick overrides the per-video
 *   track           row AND the Settings master switch.
 *   no pick       → the pre-S7 chain decides (row override ?? Settings).
 * (probe: scripts/s7-unit-probe.mts pins the full matrix)
 */
export function musicBedActive(
  docPick: MusicPick | null | undefined,
  fallbackEnabled: boolean
): boolean {
  if (docPick?.mode === "off") return false;
  return docPick ? true : fallbackEnabled;
}

// ---------------------------------------------------------------------------
// DTO + helpers
// ---------------------------------------------------------------------------

export interface MusicTrackDTO {
  id: string;
  name: string;
  moods: string[];
  genre: string | null;
  durationSec: number;
  fileSizeBytes: number;
  isOriginal: boolean;
  license: {
    type: string;
    sourceUrl: string | null;
    commercialUse: boolean;
    attributionRequired: boolean;
    attributionText: string | null;
    licenseEvidence: string | null;
    downloadedAt: string;
    contentIdNotes: string | null;
  };
  /** V2.1 — the five-category rights record (the badge law reads this). */
  rights: {
    category: LicenseCategory;
    version: string | null;
    licenseUrl: string | null;
    territory: string;
    expiry: string | null;
    fingerprint: string | null;
    sourceProvider: string | null;
    verifiedAt: string | null;
  };
  isActive: boolean;
  previewUrl: string;
  createdAt: string;
}

export function serializeTrack(t: MusicTrack): MusicTrackDTO {
  return {
    id: t.id,
    name: t.name,
    moods: t.moods.split(",").map((m) => m.trim()).filter(Boolean),
    genre: t.genre,
    durationSec: t.durationSec,
    fileSizeBytes: t.fileSizeBytes,
    isOriginal: t.isOriginal,
    license: {
      type: t.licenseType,
      sourceUrl: t.sourceUrl,
      commercialUse: t.commercialUse,
      attributionRequired: t.attributionRequired,
      attributionText: t.attributionText,
      licenseEvidence: t.licenseEvidence,
      downloadedAt: t.downloadedAt.toISOString(),
      contentIdNotes: t.contentIdNotes,
    },
    rights: {
      category: sanitizeLicenseCategory(t.licenseCategory),
      version: t.licenseVersion,
      licenseUrl: t.licenseUrl,
      territory: t.territory,
      expiry: t.licenseExpiry ? t.licenseExpiry.toISOString() : null,
      fingerprint: t.fingerprint,
      sourceProvider: t.sourceProvider,
      verifiedAt: t.rightsVerifiedAt ? t.rightsVerifiedAt.toISOString() : null,
    },
    isActive: t.isActive,
    previewUrl: `/api/music/${t.id}/audio`,
    createdAt: t.createdAt.toISOString(),
  };
}

export function trackAbsolutePath(t: MusicTrack): string {
  // Storage seam (T-3.7): historical uploads root under local; the s3 cache
  // mirrors the same key. ffmpeg/probe consumers get a real path either way.
  return path.join(UPLOAD_ROOT, t.filePath);
}

async function probeDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "json", filePath],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }
    );
    const d = Number((JSON.parse(stdout.toString()) as { format?: { duration?: string } }).format?.duration ?? 0);
    return Number.isFinite(d) ? d : 0;
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Original synthesized library
// ---------------------------------------------------------------------------

/** Niche → mood tags for the auto-selection engine. */
export const NICHE_MOODS: Record<string, string[]> = {
  Motivation: ["motivation", "uplifting"],
  "Fun Facts": ["funfacts", "bright"],
  History: ["history", "epic"],
  Finance: ["finance", "minimal"],
  Psychology: ["psychology", "soft"],
  "Space & Science": ["space", "airy"],
  Technology: ["technology", "clean"],
  Mysteries: ["mysteries", "dark"],
};

/**
 * Story-mood presets (the "music that matches the story" control) live in
 * types.ts (client-safe); the id → library-tag mapping lives HERE next to
 * the tag vocabulary. A preset that matches nothing falls back to the niche
 * pick — a mood request must never silence the bed.
 */
const MUSIC_MOOD_TAGS: Record<string, string[]> = {
  suspenseful: ["mysteries", "dark"],
  cinematic: ["cinematic", "epic", "history"],
  emotional: ["psychology", "soft", "motivation"],
  uplifting: ["uplifting", "motivation", "bright", "funfacts"],
  calm: ["soft", "airy", "minimal", "neutral"],
};

const MUSIC_MOOD_IDS = new Set<string>(["auto", ...Object.keys(MUSIC_MOOD_TAGS)]);

/** Valid mood preset id? (PATCH + create validation) */
export function isMusicMoodId(v: unknown): v is string {
  return typeof v === "string" && MUSIC_MOOD_IDS.has(v);
}

/** The library tags a mood preset asks for ([] for "auto"/unknown). */
export function moodTags(id: string | null | undefined): string[] {
  return (id && MUSIC_MOOD_TAGS[id]) || [];
}

interface OriginalTrackDef {
  slug: string;
  name: string;
  moods: string[];
  genre: string;
  /** Stacked sine partials (Hz, gain) — chord A. */
  partials: [freq: number, gain: number][];
  /** Chord B = chord A transposed by this ratio; A↔B breathing cycle (s). */
  moveRatio: number;
  cycleSec: number;
  /** Breathing LFO cycles per 60 s (must divide 60 for a seamless loop). */
  lfoCycles60: number;
  lowpassHz: number;
  /** Detune between L/R channels in cents — stereo width via slow beating. */
  detuneCents: number;
  /**
   * Optional melodic layer — a step-sequenced arpeggio over the pad. Notes
   * play in fixed slots (slot i at phase i·stepSec of a notes.length·stepSec
   * cycle, which must divide 60 for a seamless loop), each windowed by a
   * triangular envelope so steps fade in/out instead of clicking.
   */
  arp?: {
    notes: [freq: number, gain: number][];
    stepSec: number; // slot length (one note per slot)
  };
}

/** The in-app original bed catalog. Exported read-only for verification tooling. */
export const ORIGINAL_LIBRARY: OriginalTrackDef[] = [
  {
    slug: "sunrise-drive", name: "Sunrise Drive", moods: ["motivation", "uplifting", "documentary"], genre: "Ambient",
    partials: [[55, 0.05], [110.4, 0.034], [164.8, 0.02], [220.5, 0.012]],
    moveRatio: 1.26, cycleSec: 20, lfoCycles60: 4, lowpassHz: 1000, detuneCents: 3,
  },
  {
    slug: "curiosity-spark", name: "Curiosity Spark", moods: ["funfacts", "bright", "documentary"], genre: "Ambient",
    partials: [[65.4, 0.05], [130.8, 0.032], [196.2, 0.022], [261.8, 0.011]],
    moveRatio: 1.2, cycleSec: 15, lfoCycles60: 6, lowpassHz: 1200, detuneCents: 3.5,
  },
  {
    slug: "empire-ledger", name: "Empire Ledger", moods: ["history", "epic", "documentary"], genre: "Cinematic",
    partials: [[36.7, 0.055], [73.4, 0.036], [110.2, 0.02], [146.9, 0.012]],
    moveRatio: 1.335, cycleSec: 30, lfoCycles60: 3, lowpassHz: 850, detuneCents: 2,
  },
  {
    slug: "cold-numbers", name: "Cold Numbers", moods: ["finance", "minimal", "documentary"], genre: "Minimal",
    partials: [[49.0, 0.05], [98.1, 0.03], [147.0, 0.018]],
    moveRatio: 1.25, cycleSec: 20, lfoCycles60: 3, lowpassHz: 800, detuneCents: 2.5,
  },
  {
    slug: "inner-rooms", name: "Inner Rooms", moods: ["psychology", "soft", "documentary"], genre: "Ambient",
    partials: [[41.2, 0.05], [82.4, 0.033], [123.5, 0.02], [164.8, 0.01]],
    moveRatio: 1.2, cycleSec: 30, lfoCycles60: 4, lowpassHz: 950, detuneCents: 3,
  },
  {
    slug: "orbit-bloom", name: "Orbit Bloom", moods: ["space", "airy", "documentary"], genre: "Ambient",
    partials: [[55.0, 0.05], [82.5, 0.03], [110.0, 0.022], [165.2, 0.01]],
    moveRatio: 1.5, cycleSec: 30, lfoCycles60: 3, lowpassHz: 1100, detuneCents: 2,
  },
  {
    slug: "clean-signal", name: "Clean Signal", moods: ["technology", "clean", "documentary"], genre: "Electronic",
    partials: [[58.3, 0.05], [116.6, 0.03], [174.7, 0.018]],
    moveRatio: 1.26, cycleSec: 15, lfoCycles60: 5, lowpassHz: 1150, detuneCents: 2.5,
  },
  {
    slug: "hollow-chapter", name: "Hollow Chapter", moods: ["mysteries", "dark", "documentary"], genre: "Cinematic",
    partials: [[46.2, 0.05], [69.3, 0.034], [92.6, 0.02], [139.0, 0.012]],
    moveRatio: 1.19, cycleSec: 30, lfoCycles60: 3, lowpassHz: 780, detuneCents: 2,
  },
  {
    slug: "quiet-anchor", name: "Quiet Anchor", moods: ["news", "neutral", "documentary"], genre: "Ambient",
    partials: [[65.4, 0.045], [98.1, 0.028], [130.8, 0.016]],
    moveRatio: 1.22, cycleSec: 20, lfoCycles60: 3, lowpassHz: 900, detuneCents: 2.5,
  },
  {
    slug: "open-archive", name: "Open Archive", moods: ["documentary", "cinematic"], genre: "Cinematic",
    partials: [[55, 0.05], [82.4, 0.03], [110, 0.018], [164.8, 0.01]],
    moveRatio: 1.26, cycleSec: 20, lfoCycles60: 4, lowpassHz: 1000, detuneCents: 3,
  },
  // ---- Musical layer (v2): arpeggio beds with real melodic movement ----
  {
    slug: "momentum-run", name: "Momentum Run", moods: ["motivation", "uplifting", "documentary"], genre: "Ambient",
    // Uplifting A-minor pentatonic climb over the warm Sunrise pad.
    partials: [[55, 0.045], [110.4, 0.03], [164.8, 0.018]],
    moveRatio: 1.26, cycleSec: 20, lfoCycles60: 4, lowpassHz: 1400, detuneCents: 3,
    arp: { notes: [[220, 0.020], [261.6, 0.018], [329.6, 0.016], [440, 0.013], [523.2, 0.011], [440, 0.013], [329.6, 0.016], [261.6, 0.018]], stepSec: 0.5 },
  },
  {
    slug: "neon-pulse", name: "Neon Pulse", moods: ["technology", "clean", "documentary"], genre: "Electronic",
    // Minimal 8th-note pulse — a heartbeat for tech explainers.
    partials: [[58.3, 0.045], [116.6, 0.028], [174.7, 0.016]],
    moveRatio: 1.26, cycleSec: 15, lfoCycles60: 5, lowpassHz: 1300, detuneCents: 2.5,
    arp: { notes: [[110, 0.018], [110, 0.013], [146.8, 0.015], [110, 0.013], [164.8, 0.013], [110, 0.013], [146.8, 0.015], [196, 0.011]], stepSec: 0.5 },
  },
  {
    slug: "masked-waltz", name: "Masked Waltz", moods: ["mysteries", "dark", "documentary"], genre: "Cinematic",
    // Dark F#-minor waltz — three slow beats per bar, unease with grace.
    partials: [[46.2, 0.05], [69.3, 0.032], [92.6, 0.018]],
    moveRatio: 1.19, cycleSec: 30, lfoCycles60: 3, lowpassHz: 1100, detuneCents: 2,
    arp: { notes: [[92.5, 0.016], [138.6, 0.013], [185, 0.011], [110, 0.014], [164.8, 0.011], [207.7, 0.01]], stepSec: 1 },
  },
  {
    slug: "starfield-waltz", name: "Starfield Waltz", moods: ["space", "airy", "documentary"], genre: "Ambient",
    // High airy arpeggio — orbital, weightless, gently sparkling.
    partials: [[55.0, 0.045], [82.5, 0.028], [110.0, 0.02]],
    moveRatio: 1.5, cycleSec: 30, lfoCycles60: 3, lowpassHz: 1500, detuneCents: 2,
    arp: { notes: [[164.8, 0.014], [220, 0.013], [261.6, 0.011], [196, 0.013], [246.9, 0.011], [329.6, 0.01]], stepSec: 1 },
  },
  {
    slug: "market-rhythm", name: "Market Rhythm", moods: ["finance", "minimal", "documentary"], genre: "Minimal",
    // Spare four-beat pulse — steady, businesslike, never busy.
    partials: [[49.0, 0.045], [98.1, 0.028], [147.0, 0.016]],
    moveRatio: 1.25, cycleSec: 20, lfoCycles60: 3, lowpassHz: 1200, detuneCents: 2.5,
    arp: { notes: [[98, 0.016], [98, 0.011], [130.8, 0.013], [116.5, 0.011]], stepSec: 1 },
  },
  {
    slug: "storybook-morning", name: "Storybook Morning", moods: ["funfacts", "bright", "documentary"], genre: "Ambient",
    // Bright plucky C-major run — curious, light-footed, friendly.
    partials: [[65.4, 0.045], [130.8, 0.03], [196.2, 0.02]],
    moveRatio: 1.2, cycleSec: 15, lfoCycles60: 6, lowpassHz: 1500, detuneCents: 3.5,
    arp: { notes: [[261.6, 0.016], [329.6, 0.014], [392, 0.013], [523.2, 0.011], [587.3, 0.01], [523.2, 0.011], [392, 0.013], [329.6, 0.014]], stepSec: 0.5 },
  },
];

/**
 * Build one stereo expression: two chord stacks (A, B) blended with a smooth
 * cos window, breathing LFO, an optional step-sequenced arpeggio, and a
 * slightly detuned right channel for width. All periods are quantized to
 * divisors of the file length so `-stream_loop` loops without a seam.
 * Exported for offline/CI verification of the aevalsrc graphs.
 */
export function bedExpression(def: OriginalTrackDef): string {
  const stack = (ratio: number, detuneCents: number) =>
    def.partials
      .map(([f, g]) => `${g.toFixed(4)}*sin(2*PI*${(f * ratio * Math.pow(2, detuneCents / 1200)).toFixed(3)}*t)`)
      .join("+");
  const lfoRate = (def.lfoCycles60 / TRACK_DURATION_SEC).toFixed(5); // cycles/sec
  const cycleRate = (1 / def.cycleSec).toFixed(5);
  const breath = `(0.82+0.18*sin(2*PI*${lfoRate}*t))`;
  const blend = `(0.5-0.5*cos(2*PI*${cycleRate}*t))`;

  // Arpeggio: note i lives in slot i of a cycle = N·stepSec (must divide 60).
  // Each slot gets a triangular window centred in the slot — a soft pluck
  // that rises and falls inside its own step, so steps never click and
  // neighbours never overlap. mod(t-P, CYC) wraps the phase; abs() distance
  // from the slot centre gives the envelope.
  const arpLayer = (detuneCents: number): string => {
    const arp = def.arp;
    if (!arp) return "0";
    const n = arp.notes.length;
    const cyc = (n * arp.stepSec).toFixed(3);
    const half = (arp.stepSec / 2).toFixed(3);
    return arp.notes
      .map(([f, g], i) => {
        const phase = (i * arp.stepSec).toFixed(3);
        const freq = (f * Math.pow(2, detuneCents / 1200)).toFixed(3);
        return `${g.toFixed(4)}*max(0,1-abs(mod(t-${phase},${cyc})-${half})/${half})*sin(2*PI*${freq}*t)`;
      })
      .join("+");
  };

  const left = `((${stack(1, 0)}+${arpLayer(0)})*(1-${blend})+(${stack(def.moveRatio, 0)}+${arpLayer(0)})*${blend})*${breath}`;
  const right = `((${stack(1, def.detuneCents)}+${arpLayer(def.detuneCents)})*(1-${blend})+(${stack(def.moveRatio, def.detuneCents)}+${arpLayer(def.detuneCents)})*${blend})*${breath}`;
  return `${left}|${right}`;
}

/** Synthesize one original bed as FLAC (loudness-anchored at -16 LUFS). */
async function synthesizeOriginal(def: OriginalTrackDef): Promise<{ filePath: string; durationSec: number; bytes: number; fingerprint: string }> {
  fs.mkdirSync(MUSIC_DIR, { recursive: true });
  const outPath = path.join(MUSIC_DIR, `${def.slug}.flac`);
  await execFileAsync(
    "ffmpeg",
    [
      "-f", "lavfi", "-t", String(TRACK_DURATION_SEC),
      "-i", `aevalsrc='${bedExpression(def)}':s=48000`,
      "-af", `lowpass=f=${def.lowpassHz},loudnorm=I=-16:TP=-1.5:LRA=11`,
      "-c:a", "flac", "-compression_level", "8",
      "-y", outPath,
    ],
    { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 }
  );
  const durationSec = await probeDuration(outPath);
  // The STORAGE KEY (relative to UPLOAD_ROOT — trackAbsolutePath's law), not
  // relative to MUSIC_DIR: e78702b (2026-11-01) switched this to a
  // MUSIC_DIR-relative path, which for files INSIDE _music/ is a BARE name —
  // and every fresh-seeded row then resolved to uploads/<slug>.flac (missing)
  // at render time, failing every graphics assembly that mixed a bed (the
  // three-project production test caught it: "Error opening input file"). The
  // key shape is _music/<slug>.flac — explicit, and exactly what the S7-era
  // rows carried.
  const written = fs.readFileSync(outPath);
  return {
    filePath: `_music/${def.slug}.flac`,
    durationSec,
    bytes: written.length,
    fingerprint: await fingerprintBytes(written),
  };
}

// ---------------------------------------------------------------------------
// Bed preview resolution (GET /api/music/preview — "hear it before you pick")
// ---------------------------------------------------------------------------

export interface BedPreviewSource {
  /** Lavfi graph to synthesize live (original beds) — null when file-based. */
  graph: string | null;
  /** Absolute path of an existing track file to slice — null for presets. */
  file: string | null;
  /** True for the Ibismuh Studio-original library (no +6 dB preview boost). */
  isPreset: boolean;
}

/**
 * Resolve a preview source for a bed id — accepts either a MusicTrack row id
 * or an original-bed slug ("sunrise-drive"). Presets resolve to the SAME
 * aevalsrc graph the library synthesizer uses, so the preview is exactly what
 * the video will sound like; uploads resolve to their file for a sliced
 * sample. Returns null when the id is unknown or its file is missing.
 */
export async function resolveBedPreview(idOrSlug: string): Promise<BedPreviewSource | null> {
  const bySlug = ORIGINAL_LIBRARY.find((d) => d.slug === idOrSlug);
  if (bySlug)
    return { graph: `aevalsrc='${bedExpression(bySlug)}':s=48000`, file: null, isPreset: true };

  const row = await db.musicTrack.findUnique({ where: { id: idOrSlug } }).catch(() => null);
  if (!row) return null;

  // Original row (cuid id): recover the slug from the stored file name.
  if (row.isOriginal) {
    const slug = path.basename(row.filePath).replace(/\.(flac|wav)$/i, "");
    const rowDef = ORIGINAL_LIBRARY.find((d) => d.slug === slug);
    if (rowDef)
      return { graph: `aevalsrc='${bedExpression(rowDef)}':s=48000`, file: null, isPreset: true };
  }

  const abs = trackAbsolutePath(row);
  return fs.existsSync(abs) ? { graph: null, file: abs, isPreset: row.isOriginal } : null;
}

/**
 * Materialize the Ibismuh Studio-original library (idempotent): any track whose
 * row exists is left alone, missing ones are synthesized. Safe to call from
 * the library GET route and before renders.
 */
/**
 * Delete duplicate original rows (same name + isOriginal), keeping the oldest
 * — or one pinned by a video if the group contains a pinned track. Guarding
 * against a legacy race where two concurrent GET /api/music calls interleaved
 * findFirst→create and double-seeded the tail of the library.
 */
async function dedupeOriginals(): Promise<number> {
  const rows = await db.musicTrack.findMany({
    where: { isOriginal: true },
    orderBy: { createdAt: "asc" },
  });
  const byName = new Map<string, typeof rows>();
  for (const r of rows) {
    const arr = byName.get(r.name) ?? [];
    arr.push(r);
    byName.set(r.name, arr);
  }
  let removed = 0;
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    const pinned = await db.video.findFirst({
      where: { musicTrackId: { in: group.map((g) => g.id) } },
      select: { musicTrackId: true },
    });
    const keepId = pinned?.musicTrackId ?? group[0].id;
    for (const g of group) {
      if (g.id === keepId) continue;
      // Detach referencing videos first — the composite tenant FK is
      // NoAction (explicit SetNull semantics, same as the DELETE route).
      await db.video.updateMany({ where: { musicTrackId: g.id }, data: { musicTrackId: null } });
      await db.musicTrack.delete({ where: { id: g.id } });
      removed += 1;
    }
  }
  return removed;
}

// Single-flight: every GET /api/music seeds, so concurrent opens must share
// ONE pass — the old findFirst→create race double-seeded the library tail.
// The queue is per-ORG: a pass is owned by the requesting org's tenant scope
// (the tenant-scoped db reads the ALS context at enqueue time), so a second
// org's seed waits out a foreign pass and runs its own instead of joining
// someone else's library. The completed flag is PROCESS-scoped; the library
// is ORG-scoped — the no-op below re-checks the requesting org's rows, or
// every account after the first (fresh signups, post-teardown orgs) would
// inherit a permanently empty library.
let seedChain: Promise<{ created: number; skipped: number }> | null = null;
let seedChainOrg: string | null = null;
let seedCompleted = false;

// Phase 2 (master plan after 941a6ee) — the seed-account liveness check.
// Raw-client SELECTs (org + user) so the check cannot itself trip a tenant
// FK; the tenant registry's raw gateway is the documented seam for
// accounting tables, and this guard exists for the same reason.
async function seedAccountAlive() {
  const seedCtx = currentCtx();
  if (!seedCtx) return null;
  const [orgRow, userRow] = await Promise.all([
    rawDatabase.organization.findUnique({ where: { id: seedCtx.organizationId }, select: { id: true } }),
    rawDatabase.user.findUnique({ where: { id: seedCtx.userId }, select: { id: true } }),
  ]);
  return orgRow && userRow ? seedCtx : null;
}

export function seedMusicLibrary(
  force = false
): Promise<{ created: number; skipped: number }> {
  const ctx = currentCtx();
  const orgId = ctx?.organizationId ?? null;
  // A completed pass in this process makes re-seeding a no-op — but ONLY for
  // an org that actually HAS its library. The flag is process-scoped while
  // the library is org-scoped: a fresh signup (or any org created after
  // another org's cascade delete) with zero original tracks is still owed a
  // real pass — the old blanket no-op left every account after the first
  // with a permanently empty music library (surfaced by the integrity
  // battery: another spec's incidental seed consumed the one-shot, and this
  // org's explicit seed honestly reported {created:0, skipped:0}).
  if (!force && seedCompleted) {
    if (!orgId) return Promise.resolve({ created: 0, skipped: 0 });
    return (async () => {
      const mine = await db.musicTrack.findFirst({ where: { isOriginal: true }, select: { id: true } });
      if (mine) return { created: 0, skipped: 0 };
      return enqueueSeedPass(force, orgId);
    })();
  }
  return enqueueSeedPass(force, orgId);
}

/** Serialize seed passes; a same-org caller joins the in-flight pass, a
 *  foreign-org caller waits it out and then runs its OWN pass (joining a
 *  foreign pass would synthesize another org's library and report someone
 *  else's counts). runSeedPass starts synchronously inside the caller's
 *  frame, so the tenant ALS context rides the awaiting route handler. */
async function enqueueSeedPass(
  force: boolean,
  orgId: string | null
): Promise<{ created: number; skipped: number }> {
  if (seedChain) {
    if (seedChainOrg === orgId) return seedChain;
    await seedChain.catch(() => null);
  }
  seedChainOrg = orgId;
  const pass = runSeedPass(force);
  seedChain = pass.finally(() => {
    if (seedChain === pass) {
      seedChain = null;
      seedChainOrg = null;
    }
  });
  return pass;
}

async function runSeedPass(
  force: boolean
): Promise<{ created: number; skipped: number }> {
  const removed = await dedupeOriginals();
  if (removed > 0) musicLog.info("removed duplicate original tracks", { removed });
  let created = 0;
  let skipped = 0;

    for (const def of ORIGINAL_LIBRARY) {
      // Phase 2 (master plan after 941a6ee) — the seed-account guard: this
      // loop synthesizes real audio per track, so it can easily outlive the
      // requesting account (an E2E teardown or a real deletion). A bare
      // create then FK-fails and Prisma prints the P2003 — the integrity
      // contract fails on that line. The honest law: when the account is
      // gone, stop seeding the dead tenant at info (one line, no FK print,
      // no further synthesis spend).
      const aliveCtx = await seedAccountAlive();
      if (!aliveCtx) {
        musicLog.info("music seed paused — the requesting account no longer exists (deleted during the run)");
        break;
      }
      const existing = await db.musicTrack.findFirst({ where: { name: def.name, isOriginal: true } });
      if (existing && !force) {
        // Row exists but file vanished (fresh clone / partial cleanup) → re-synthesize.
        if (!fs.existsSync(trackAbsolutePath(existing))) {
          const made = await synthesizeOriginal(def);
          await db.musicTrack.update({
            where: { id: existing.id },
            data: {
              filePath: made.filePath,
              durationSec: made.durationSec,
              fileSizeBytes: made.bytes, // mapped, never spread raw — `bytes` is not a schema field
              fingerprint: made.fingerprint, storageFingerprint: made.fingerprint,
              isActive: true,
            },
          });
          created += 1;
        } else skipped += 1;
        continue;
      }
      if (existing && force) {
        const made = await synthesizeOriginal(def);
        await db.musicTrack.updateMany({
          where: { id: existing.id },
          data: {
            filePath: made.filePath,
            durationSec: made.durationSec,
            fileSizeBytes: made.bytes, // mapped, never spread raw — `bytes` is not a schema field
            fingerprint: made.fingerprint, storageFingerprint: made.fingerprint,
            isActive: true,
          },
        });
        created += 1;
        continue;
      }
      const made = await synthesizeOriginal(def);
      // THE POST-SYNTHESIS LIVENESS RE-CHECK: synthesis is the SLOW half
      // (seconds per track on a small runner), and the loop-top check ran
      // BEFORE it — an account deleted mid-synthesis (the harness's own
      // teardown, a real deletion) left the create pointing at a dead org:
      // the P2003 printed, the route 500'd, and the log contract failed on
      // the FK noise. The window between THIS check and the create is the
      // statement pair itself (~ms) — the honest close of the race the
      // loop-top check could never cover.
      const stillAlive = await seedAccountAlive();
      if (!stillAlive) {
        musicLog.info("music seed paused — the requesting account no longer exists (deleted during synthesis)");
        break;
      }
      await db.musicTrack.create({
        data: {
          organizationId: aliveCtx.organizationId,
          name: def.name,
          moods: def.moods.join(","),
          genre: def.genre,
          durationSec: made.durationSec,
          filePath: made.filePath,
          fileSizeBytes: made.bytes,
          isOriginal: true,
          licenseType: "Ibismuh Studio Original (synthesized)",
          commercialUse: true,
          attributionRequired: false,
          licenseEvidence: "Generated in-app from pure sine synthesis — no third-party samples or recordings.",
          contentIdNotes: "None — 100% original synthesis cannot match any Content ID fingerprint.",
          // V2.1 — category A: the platform owns its own synthesis outright.
          licenseCategory: "platform_owned",
          licenseVersion: null,
          licenseUrl: null,
          territory: "*",
          licenseExpiry: null,
          fingerprint: made.fingerprint,
          storageFingerprint: made.fingerprint,
          sourceProvider: "synthesis",
          provenanceJson: JSON.stringify({ method: "in-app sine synthesis", synthesizedAt: new Date().toISOString() }),
          rightsVerifiedAt: new Date(),
          isActive: true,
        },
      });
      created += 1;
    }

    seedCompleted = true;
    return { created, skipped };
  }

// ---------------------------------------------------------------------------
// User uploads
// ---------------------------------------------------------------------------

export interface UploadTrackMeta {
  name: string;
  moods: string;
  genre?: string;
  licenseType: string;
  sourceUrl?: string;
  commercialUse: boolean;
  attributionRequired: boolean;
  attributionText?: string;
  licenseEvidence?: string;
  contentIdNotes?: string;
  /** V2.1 — the rights record additions (license text URL + pinned version). */
  licenseUrl?: string;
  licenseVersion?: string;
  territory?: string;
  licenseExpiry?: Date | null;
}

/**
 * Ingest a music file (an org upload OR a controlled acquisition): ffprobe
 * validate it really is audio, transcode to 48 kHz stereo FLAC anchored at
 * -16 LUFS (predictable mixing), register it with its full rights record.
 * The V2.1 rights law runs AT INGEST: the media is fingerprinted (sha256)
 * and the record is CLASSIFIED — C for an authorized-channel acquisition
 * whose per-asset license verified (fingerprint + named provider required),
 * B for a complete org upload record, E otherwise. An unverified record is
 * forced non-commercial (never recommended, never auto-picked).
 */
export async function ingestUploadedTrack(
  buffer: Buffer,
  meta: UploadTrackMeta,
  channel: {
    /** An authorized channel whose per-asset license was machine-verified
     *  at acquisition — the C-classification precondition (with a fingerprint
     *  + a named source provider). */
    channelVerified?: boolean;
    /** The acquisition channel id ("commons" | "upload" | ...). */
    sourceProvider?: string;
    /** Extra provenance merged into the row's provenanceJson verbatim. */
    provenanceExtra?: Record<string, unknown>;
  } = {}
): Promise<MusicTrack> {
  if (buffer.length < 1000) throw new Error("That file is too small to be real audio");
  if (buffer.length > MAX_TRACK_BYTES) throw new Error(`Track exceeds the ${MAX_TRACK_BYTES / 1024 / 1024} MB limit`);

  fs.mkdirSync(MUSIC_DIR, { recursive: true });
  const tmp = path.join(MUSIC_DIR, `ingest-${Date.now()}`);
  fs.writeFileSync(tmp, buffer);

  try {
    // Must contain an audio stream.
    const { stdout } = await execFileAsync(
      "ffprobe",
      ["-v", "error", "-show_entries", "stream=codec_type", "-of", "json", tmp],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }
    );
    const streams = (JSON.parse(stdout.toString()) as { streams?: { codec_type?: string }[] }).streams ?? [];
    if (!streams.some((s) => s.codec_type === "audio"))
      throw new Error("That file has no audio track — upload an actual music file");

    const slug = (meta.name || "track")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "track";
    const outPath = path.join(MUSIC_DIR, `${slug}-${Date.now().toString(36)}.flac`);
    await execFileAsync(
      "ffmpeg",
      [
        "-i", tmp,
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
        "-ar", "48000", "-ac", "2",
        "-c:a", "flac", "-compression_level", "8",
        "-y", outPath,
      ],
      { timeout: 300_000, maxBuffer: 8 * 1024 * 1024 }
    );

    const durationSec = await probeDuration(outPath);
    if (durationSec <= 0) throw new Error("Could not read the track's duration — file may be corrupt");

    // F-3 (the audit's P2): the normalized FLAC is published through the
    // storage SEAM, not raw fs — the quota ledger (StorageUsage.bytes) now
    // counts every uploaded track byte, the 10 GiB admission ceiling holds,
    // and the s3 driver gets a real bucket object instead of a pod-local
    // orphan. On the local driver the file already sits at the exact key
    // path, so this is an account-only commit; on s3 it uploads and leaves
    // the scratch copy for the mixer. A quota refusal (StorageQuotaError)
    // fails the ingest before the DB row exists.
    await putFromPath(`_music/${path.basename(outPath)}`, outPath);

    const ingestCtx = currentCtx();
    if (!ingestCtx) throw new Error("Uploading a track requires a signed-in user");
    // V2.1 — the rights classification runs on the record the caller
    // supplied (never client-asserted): a complete evidence record classifies
    // B; an authorized-channel acquisition with a verified per-asset license
    // + the media fingerprint classifies C; anything else classifies E and
    // is forced non-commercial. The fingerprint computes FIRST — it is a
    // precondition of the C claim, not a post-hoc decoration.
    const fingerprint = await fingerprintBytes(buffer);
    const storageFingerprint = await fingerprintBytes(fs.readFileSync(outPath));
    const sourceProvider = channel.sourceProvider ?? "upload";
    const category = classifyRights(
      {
        licenseType: meta.licenseType,
        sourceUrl: meta.sourceUrl,
        licenseEvidence: meta.licenseEvidence,
        licenseUrl: meta.licenseUrl,
        attributionRequired: meta.attributionRequired,
        attributionText: meta.attributionText,
        fingerprint,
        sourceProvider,
      },
      { channelVerified: channel.channelVerified === true }
    );
    const commercial = category !== "unverified" && meta.commercialUse === true;
    return await db.musicTrack.create({
      data: {
        organizationId: ingestCtx.organizationId,
        name: meta.name.slice(0, 80),
        moods: meta.moods.slice(0, 200),
        genre: meta.genre?.slice(0, 60) || null,
        durationSec,
        // The UPLOAD_ROOT-relative storage key (trackAbsolutePath's law) — the
        // MUSIC_DIR-relative bare name broke uploaded tracks at render time
        // the same way it broke fresh-seeded originals (the e78702b class).
        filePath: `_music/${path.basename(outPath)}`,
        fileSizeBytes: fs.statSync(outPath).size,
        isOriginal: false,
        licenseType: meta.licenseType.slice(0, 80),
        sourceUrl: meta.sourceUrl?.slice(0, 300) || null,
        commercialUse: commercial,
        attributionRequired: meta.attributionRequired,
        attributionText: meta.attributionRequired ? meta.attributionText?.slice(0, 300) || null : null,
        licenseEvidence: meta.licenseEvidence?.slice(0, 300) || null,
        contentIdNotes: meta.contentIdNotes?.slice(0, 300) || null,
        licenseCategory: category,
        licenseVersion: meta.licenseVersion?.slice(0, 60) || null,
        licenseUrl: meta.licenseUrl?.slice(0, 300) || null,
        territory: (meta.territory || "*").slice(0, 100),
        licenseExpiry: meta.licenseExpiry ?? null,
        fingerprint,
        storageFingerprint,
        sourceProvider,
        provenanceJson: JSON.stringify({
          method: sourceProvider === "upload" ? "org upload" : sourceProvider,
          uploadedAt: new Date().toISOString(),
          originalBytes: buffer.length,
          ...(channel.provenanceExtra ?? {}),
        }),
        rightsVerifiedAt: category !== "unverified" ? new Date() : null,
        isActive: true,
      },
    });
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

// ---------------------------------------------------------------------------
// Auto-selection & render-time resolution
// ---------------------------------------------------------------------------

const moodTagsOf = (t: MusicTrack): string[] =>
  t.moods.toLowerCase().split(",").map((m) => m.trim()).filter(Boolean);

/**
 * V2.1 — re-classify ONE track's rights record from its own evidence and
 * persist the result. The classify law: the category is COMPUTED, never
 * client-asserted. Platform-owned rows (isOriginal) always re-pin to A;
 * uploads re-classify B (complete record) or E (incomplete) and an E row is
 * forced non-commercial. The fingerprint backfills from the file on disk
 * when absent (the row's own bytes — provenance the ledger can audit).
 * Used by the seed/backfill lane and after every PATCH to the rights record.
 * Returns the updated row, or null when the track vanished mid-run.
 */
export async function backfillTrackRights(trackId: string): Promise<MusicTrack | null> {
  const track = await db.musicTrack.findUnique({ where: { id: trackId } });
  if (!track) return null;

  let fingerprint = track.fingerprint;
  if (!fingerprint) {
    try {
      const abs = trackAbsolutePath(track);
      if (fs.existsSync(abs)) fingerprint = await fingerprintBytes(fs.readFileSync(abs));
    } catch {
      /* an unreadable file keeps its absent fingerprint — E stays E */
    }
  }

  const category = classifyRights(
    { ...track, fingerprint },
    { synthesized: track.isOriginal }
  );
  const commercialAllowed = category !== "unverified" && track.commercialUse === true;
  return await db.musicTrack.update({
    where: { id: trackId },
    data: {
      licenseCategory: category,
      ...(fingerprint ? { fingerprint } : {}),
      commercialUse: commercialAllowed,
      rightsVerifiedAt: category !== "unverified" ? (track.rightsVerifiedAt ?? new Date()) : null,
    },
  });
}

/** V2.1 — walk the library and re-classify every row (the one-time migration
 *  lane for libraries created before the rights record existed). Called by
 *  the seed action; idempotent and cheap (a fingerprint computes once). */
export async function backfillLibraryRights(): Promise<{ scanned: number; updated: number }> {
  const rows = await db.musicTrack.findMany();
  let updated = 0;
  for (const row of rows) {
    const before = `${row.licenseCategory}:${row.fingerprint ?? ""}:${row.commercialUse ? 1 : 0}`;
    const after = await backfillTrackRights(row.id);
    if (after) {
      const afterSig = `${after.licenseCategory}:${after.fingerprint ?? ""}:${after.commercialUse ? 1 : 0}`;
      if (afterSig !== before) updated += 1;
    }
  }
  return { scanned: rows.length, updated };
}

/** Pick the best active track for a niche: tag match, prefer loop-free length.
 * `moodId` (a MUSIC_MOODS preset) overrides the niche's tag set when it finds
 * at least one match — the story mood wins, the niche is the fallback.
 * V2.1 — the pool is the RECOMMENDABLE set only: unverified material is
 * never auto-picked into a render (the Director refuses to lay rights it
 * cannot see); an org can still pin such a track explicitly. */
export async function autoPickTrack(
  niche: string | null | undefined,
  videoDurationSec: number | null,
  moodId?: string | null
): Promise<MusicTrack | null> {
  const activeAll = await db.musicTrack.findMany({ where: { isActive: true } });
  const active = activeAll.filter((t) => isRecommendable(t));
  if (active.length === 0) return null;

  const pick = (tags: Set<string>): MusicTrack | null => {
    const scored = active
      .map((t) => {
        const trackTags = moodTagsOf(t);
        const matches = trackTags.filter((m) => tags.has(m)).length;
        const need = videoDurationSec ?? 0;
        const loopFree = t.durationSec >= need ? 1 : 0;
        return { t, matches, loopFree, duration: t.durationSec };
      })
      .sort((a, b) => b.matches - a.matches || b.loopFree - a.loopFree || b.duration - a.duration);
    return scored.length > 0 && scored[0].matches > 0 ? scored[0].t : null;
  };

  // Story-mood preset first, then the niche mapping, then any active track.
  const mood = moodId && moodId !== "auto" ? moodTags(moodId) : [];
  if (mood.length > 0) {
    const byMood = pick(new Set([...mood, "documentary"]));
    if (byMood) return byMood;
  }
  const tags = new Set(
    (niche && NICHE_MOODS[niche]
      ? NICHE_MOODS[niche]
      : ["documentary", "cinematic"]).concat(["documentary"])
  );
  return pick(tags) ?? active.sort((a, b) => b.durationSec - a.durationSec)[0] ?? null;
}

export interface ResolvedMusic {
  track: MusicTrack;
  gain: number; // linear volume applied to the normalized track
  fadeInSec: number;
  fadeOutSec: number;
  duckIntensity: DuckIntensity; // "off" = constant bed under the voice
  why: string; // human explanation ("auto-matched Motivation → Sunrise Drive")
}

/** Slider (0..1) → linear bed gain. Track is anchored at -16 LUFS pre-gain. */
export const MUSIC_SLIDER_GAIN = 0.3; // the 0..1 slider's full-scale linear gain
const sliderToGain = (slider: number) => Math.max(0, Math.min(1, slider)) * MUSIC_SLIDER_GAIN;

/**
 * Resolve the effective ducking for one render: per-video override →
 * APPROVED director-plan suggestion → Settings default. A per-video
 * `musicDucking: false` (or ducking off in Settings) means a CONSTANT bed —
 * the mix engine still normalizes loudness, and the plan can never force
 * ducking on against the user's explicit off switch.
 */
export async function resolveDuckingForVideo(
  video: {
    musicDucking: boolean | null;
    musicDuckingIntensity: string | null;
  },
  planDucking?: string | null
): Promise<DuckIntensity> {
  const settings = await getMusicSettings();
  const enabled = video.musicDucking ?? settings.ducking;
  if (!enabled) return "off";
  return sanitizeDuckIntensity(
    video.musicDuckingIntensity ?? planDucking ?? settings.duckingIntensity
  );
}

/**
 * Resolve the music config for one render:
 *   video.musicEnabled ?? settings.enabled
 *   track = video.musicTrackId (manual per-video) ?? settings.manual track ?? auto-match
 *   mood = per-video mood ?? APPROVED director-plan suggestion (module E —
 *          picked from the script's emotional progression) ?? auto
 *   gain/fades/ducking = per-video overrides ?? plan suggestion ?? settings defaults
 *
 * S7 — the studio's doc pick rides in as `docPick` (the timeline doc's
 * renderPrefs.music, already shape-sanitized by studio-doc) and re-tops the
 * chains per the sprint doctrine: doc pick > plan > row:
 *   mood  = doc mood ?? per-video mood ?? plan mood ?? auto
 *   track = doc pinned track ?? per-video pin ?? settings pin ?? auto-match
 *           (doc "auto" SKIPS both pins — "re-match for me" is a real pick)
 *   off   = the studio mutes the bed. The music FLAG must be flipped by the
 *           caller (video-jobs / audio-preview) so the render goes silent
 *           rather than falling back to the drone; the resolver also refuses
 *           to pick against an explicit off, defensively.
 * A doc pick that names a mood/track the catalog doesn't have (unknown mood,
 * inactive or cross-tenant track) falls down the chain — junk can only ever
 * resolve to a real catalog entry or the pre-S7 behavior, never a crash.
 * A doc pick also overrides the Settings master switch (musicEnabled): an
 * explicit studio pick is a creative act; "off" mutes, any other pick plays.
 */
export async function resolveMusicForVideo(
  video: {
    musicEnabled: boolean | null;
    musicTrackId: string | null;
    musicVolume: number | null;
    musicFadeIn: number | null;
    musicFadeOut: number | null;
    musicDucking: boolean | null;
    musicDuckingIntensity: string | null;
    musicMood: string | null;
    niche: string;
    audioDuration: number | null;
  },
  planMood?: string | null,
  docPick?: MusicPick | null
): Promise<ResolvedMusic | null> {
  const settings = await getMusicSettings();
  // Shape re-sanitize at this boundary too (defense in depth — the module is
  // also called with picks built outside the doc parse).
  const doc = docPick ? sanitizeMusicPick(docPick) : null;
  if (doc?.mode === "off") return null; // callers flip the music flag first
  const docWantsMusic = !!doc; // auto/mood/track: an explicit studio pick
  const enabled = docWantsMusic || (video.musicEnabled ?? settings.enabled);
  if (!enabled) return null;

  const duckIntensity = await resolveDuckingForVideo(video);
  const mood =
    doc?.mode === "mood" && doc.moodId && isMusicMoodId(doc.moodId)
      ? doc.moodId
      : video.musicMood && isMusicMoodId(video.musicMood)
        ? video.musicMood
        : planMood && isMusicMoodId(planMood)
          ? planMood
          : "auto";

  let track: MusicTrack | null = null;
  let why = "";

  if (doc?.mode === "track" && doc.trackId) {
    track = await db.musicTrack.findFirst({ where: { id: doc.trackId, isActive: true } });
    if (track) why = `studio pick “${track.name}”`;
  }
  if (!track && doc?.mode !== "auto" && video.musicTrackId) {
    track = await db.musicTrack.findFirst({ where: { id: video.musicTrackId, isActive: true } });
    if (track) why = `pinned track “${track.name}”`;
  }
  if (!track && doc?.mode !== "auto" && settings.mode === "manual" && settings.trackId) {
    track = await db.musicTrack.findFirst({ where: { id: settings.trackId, isActive: true } });
    if (track) why = `default track “${track.name}”`;
  }
  if (!track) {
    track = await autoPickTrack(video.niche, video.audioDuration, mood);
    if (track)
      why =
        doc && mood !== "auto" && doc.mode === "mood"
        ? `studio mood ${mood} → “${track.name}”`
        : mood !== "auto"
        ? `${mood} mood → “${track.name}”`
        : `auto mood-match (${video.niche || "documentary"} → ${moodTagsOf(track)[0] ?? "ambient"})`;
  }
  if (!track) return null; // render falls back to the inline niche drone

  // THE FILE EXISTENCE WALL — a resolved ROW with a dead FILE is not a
  // resolvable track. ffmpeg consumers hand trackAbsolutePath() straight to
  // an -i flag; a vanished bed (fresh clone, cleaned scratch dir, moved
  // repo) used to surface mid-render as a raw "Error opening input file
  // ...<slug>.flac: No such file or directory". Heal what can be healed
  // (the original beds are pure synthesis — re-synthesize in place); an
  // unhealable pick refuses (the no-silent-substitution law below) and the
  // caller falls to the documented synthesized-bed fallback.
  const healed = await healTrackFile(track);
  if (healed) {
    track = healed;
  } else {
    // THE NO-SILENT-SUBSTITUTION LAW (Music Director V2): a pick whose file
    // cannot be healed is a DEAD PICK. The resolver refuses to quietly swap
    // a different track in under this pick's name — the render falls to the
    // DOCUMENTED fallback (the platform's own synthesized drone bed,
    // receipted as such by every lane), and the reason lands in the log.
    // The user's pick is never second-guessed in silence.
    musicLog.warn(
      "resolved music pick's file is missing and unhealable — refusing silent substitution; the render falls to the documented synthesized-bed fallback",
      {
        trackId: track.id,
        name: track.name,
        isOriginal: track.isOriginal,
      }
    );
    return null;
  }

  return {
    track,
    gain: sliderToGain(video.musicVolume ?? settings.volume),
    fadeInSec: clampFade(video.musicFadeIn ?? settings.fadeInSec),
    fadeOutSec: clampFade(video.musicFadeOut ?? settings.fadeOutSec),
    duckIntensity,
    why,
  };
}

/** The file-existence seam for one resolved row: a track whose FILE is on
 *  disk returns as-is; a vanished ORIGINAL bed is re-synthesized from its
 *  library def (the seed's repair lane, usable outside the seed's one-shot
 *  memo); anything else (an uploaded file gone forever, a failed synth)
 *  returns null — the caller decides the fallback. PURE boundary, no
 *  candidate walk here. */
async function healTrackFile(track: MusicTrack): Promise<MusicTrack | null> {
  const abs = trackAbsolutePath(track);
  if (fs.existsSync(abs)) return track;
  musicLog.warn("resolved music track's file is missing — attempting heal", {
    trackId: track.id,
    name: track.name,
    isOriginal: track.isOriginal,
    path: abs,
  });
  if (!track.isOriginal) return null; // an upload's source file is unhealable
  const def = ORIGINAL_LIBRARY.find((d) => d.name === track.name);
  if (!def) return null;
  try {
    const made = await synthesizeOriginal(def);
    const updated = await db.musicTrack.update({
      where: { id: track.id },
      data: {
        filePath: made.filePath,
        durationSec: made.durationSec,
        fileSizeBytes: made.bytes, // the schema field — never spread `bytes` raw
      fingerprint: made.fingerprint, storageFingerprint: made.fingerprint,
        isActive: true,
      },
    });
    musicLog.info("re-synthesized the missing music bed in place", {
      trackId: track.id,
      name: track.name,
      filePath: made.filePath,
    });
    return updated;
  } catch (err) {
    musicLog.error("the music bed heal failed", {
      trackId: track.id,
      name: track.name,
      err: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

const clampFade = (v: number) => (Number.isFinite(v) ? Math.min(8, Math.max(0.5, v)) : 1.5);
