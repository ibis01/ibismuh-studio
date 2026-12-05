// WB-PLAYBOOKS Phase Six — the compositor-family lane adapter (classic,
// story, character).
//
// The row-level twin of adapter-whiteboard.ts / adapter-graphics2d.ts: a
// deterministic translator from the playbook settings vocabulary onto the
// settings the Ken Burns compositor family GENUINELY supports. All three
// lanes ride the same settings surface — every knob below is a Video row
// column the render pipeline reads through the SAME sanitizers (render.ts
// sanitizeMotion / sanitizeTransition, music.ts mood resolver, audiomix.ts
// ducking), validated by the catalog gates on PATCH /api/videos/[id]:
//
//   motion.mode              → Video.motionMode           (MOTION_MODE_IDS)
//   motion.intensity         → Video.motionIntensity      (0..30 integer)
//   motion.curve             → Video.motionCurve          (MOTION_CURVE_IDS)
//   motion.vary              → Video.motionVary           (boolean)
//   transition.style         → Video.transitionStyle      (TRANSITION_IDS)
//   transition.durationSec   → Video.transitionDuration   (0.2..1.5 s)
//   music.mood               → Video.musicMood            (MUSIC_MOODS)
//   music.ducking            → Video.musicDucking         (boolean)
//   music.duckingIntensity   → Video.musicDuckingIntensity (DuckIntensity)
//
// THE LAWS (identical to the whiteboard/graphics adapters'):
//   DETERMINISTIC — same record, same translation, byte-stable.
//   FAIL-CLOSED — an unknown setting path or a junk value is a typed
//   error, never a silent drop (the directive's §16 honesty law).
//   NO DUPLICATED AUTHORITY — every vocabulary check targets the EXISTING
//   catalog (motion.ts, transitions.ts, types.ts MUSIC_MOODS, audiomix.ts);
//   the adapter cannot invent an id the catalogs don't carry.
//
// DELIBERATELY UNSUPPORTED (declared per record, never silently accepted):
//   scene art / scene timing / scene narration — authored per scene in the
//     editing studio (the storyboard's own authority).
//   rig assignment (character lane) — the rig channel is authored per scene
//     (character-identity.ts); a direction cannot rig a cast.
//   content policy — the S49 Islamic-visual-protection column is a SAFETY
//     policy set at create time; a visual direction may never weaken it
//     (an advisory may only recommend turning it ON).
//   music track pick — the Music Director's licensing authority; a
//     direction may name a MOOD (the mood resolver stays the authority),
//     never a specific track file.
//
// The resolver twin (resolver-row.ts) rides this adapter the same way
// resolver-graphics2d.ts rides adapter-graphics2d; the apply path lands the
// proposal through the EXISTING PATCH /api/videos/[id] catalog gates (one
// row write authority) and stamps the receipt column.

import type { PlaybookLaneId, PlaybookRecord } from "./contract";
import { MOTION_MODE_IDS, MOTION_CURVE_IDS, MOTION_INTENSITY_MIN, MOTION_INTENSITY_MAX } from "../motion";
import { TRANSITION_IDS, type TransitionStyle } from "../transitions";
import { MUSIC_MOODS } from "../types";
import { isDuckIntensity } from "../audiomix-duck";
import { sanitizeBrandAccent } from "../slides-brand";

/** Adapter identity — rides every resolution + receipt so a rendered
 *  output can always name the translator that produced it. */
export const COMPOSITOR_ADAPTER_VERSION = "wb-playbook-adapter-compositor-1";

/** The lanes this adapter serves (the kenburns compositor family). */
export const COMPOSITOR_LANES: readonly PlaybookLaneId[] = ["classic", "story", "character"];

// ---------------------------------------------------------------------------
// The translated proposal.
// ---------------------------------------------------------------------------

/** The Video row columns the compositor adapter owns translating. */
export type CompositorRowField =
  | "motionMode"
  | "motionIntensity"
  | "motionCurve"
  | "motionVary"
  | "transitionStyle"
  | "transitionDuration"
  | "musicMood"
  | "musicDucking"
  | "musicDuckingIntensity";

/** Project-level settings the adapter extracted (row-patch shaped: the
 *  EXISTING Video column names the PATCH gates already validate). */
export type CompositorAdapterProposal = Partial<Record<CompositorRowField, unknown>>;

export interface PlaybookAdapterError {
  path: string;
  reason: string;
}

export type CompositorAdapterResult =
  | { ok: true; proposal: CompositorAdapterProposal }
  | { ok: false; errors: PlaybookAdapterError[] };

/** The dotted playbook path → row column map (the adapter's whole surface). */
export const COMPOSITOR_PATH_TO_COLUMN: Readonly<Record<string, CompositorRowField>> = {
  "motion.mode": "motionMode",
  "motion.intensity": "motionIntensity",
  "motion.curve": "motionCurve",
  "motion.vary": "motionVary",
  "transition.style": "transitionStyle",
  "transition.durationSec": "transitionDuration",
  "music.mood": "musicMood",
  "music.ducking": "musicDucking",
  "music.duckingIntensity": "musicDuckingIntensity",
};

export const COMPOSITOR_OVERRIDE_PATHS = Object.keys(COMPOSITOR_PATH_TO_COLUMN) as readonly (
  | keyof typeof COMPOSITOR_PATH_TO_COLUMN
)[];

const MUSIC_MOOD_IDS: readonly string[] = MUSIC_MOODS.map((m) => m.id);

/**
 * Validate ONE compositor setting value against the EXISTING catalogs.
 * Returns the canonical value or a reason. Pure; used by both the adapter
 * translation and the override validation (one vocabulary, one authority).
 */
export function validateCompositorValue(
  path: string,
  value: unknown,
): { ok: true; value: unknown } | { ok: false; reason: string } {
  const column = COMPOSITOR_PATH_TO_COLUMN[path];
  if (!column) {
    return {
      ok: false,
      reason: `"${path}" is outside the compositor adapter's vocabulary (${Object.keys(COMPOSITOR_PATH_TO_COLUMN).join(", ")}).`,
    };
  }
  switch (column) {
    case "motionMode":
      return typeof value === "string" && MOTION_MODE_IDS.includes(value)
        ? { ok: true, value }
        : { ok: false, reason: `"${String(value)}" is not a motion mode (${MOTION_MODE_IDS.join(" | ")}).` };
    case "motionIntensity": {
      if (typeof value !== "number" || !Number.isInteger(value) || value < MOTION_INTENSITY_MIN || value > MOTION_INTENSITY_MAX) {
        return {
          ok: false,
          reason: `"${String(value)}" is not an integer ${MOTION_INTENSITY_MIN}..${MOTION_INTENSITY_MAX} (% zoom amplitude).`,
        };
      }
      return { ok: true, value };
    }
    case "motionCurve":
      return typeof value === "string" && MOTION_CURVE_IDS.includes(value)
        ? { ok: true, value }
        : { ok: false, reason: `"${String(value)}" is not a motion curve (${MOTION_CURVE_IDS.join(" | ")}).` };
    case "motionVary":
      return typeof value === "boolean"
        ? { ok: true, value }
        : { ok: false, reason: `"${String(value)}" is not a boolean (motionVary).` };
    case "transitionStyle":
      return typeof value === "string" && TRANSITION_IDS.has(value as TransitionStyle)
        ? { ok: true, value }
        : {
            ok: false,
            reason: `"${String(value)}" is not a transition style — pick one from the transitions catalog.`,
          };
    case "transitionDuration":
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0.2 || value > 1.5) {
        return { ok: false, reason: `"${String(value)}" is outside the blend window (0.2..1.5 seconds).` };
      }
      return { ok: true, value };
    case "musicMood":
      return typeof value === "string" && MUSIC_MOOD_IDS.includes(value)
        ? { ok: true, value }
        : { ok: false, reason: `"${String(value)}" is not a music mood (${MUSIC_MOOD_IDS.join(" | ")}).` };
    case "musicDucking":
      return typeof value === "boolean"
        ? { ok: true, value }
        : { ok: false, reason: `"${String(value)}" is not a boolean (musicDucking).` };
    case "musicDuckingIntensity":
      return isDuckIntensity(value)
        ? { ok: true, value }
        : { ok: false, reason: `"${String(value)}" is not a ducking intensity (off | subtle | standard | strong).` };
  }
}

/**
 * Translate ONE playbook record into the compositor family's row vocabulary.
 * Pure; deterministic; fail-closed on anything the lanes cannot do.
 */
export function adaptPlaybookForCompositor(record: PlaybookRecord): CompositorAdapterResult {
  const errors: PlaybookAdapterError[] = [];
  const err = (path: string, reason: string) => errors.push({ path, reason });

  const lanes = record.lanes.filter((l) => (COMPOSITOR_LANES as readonly string[]).includes(l));
  if (lanes.length === 0) {
    return {
      ok: false,
      errors: [
        {
          path: "lanes",
          reason: `Playbook "${record.id}" declares no compositor-family lane (declares: ${record.lanes.join(", ")}) — the compositor adapter refuses it.`,
        },
      ],
    };
  }

  const proposal: CompositorAdapterProposal = {};
  for (const [path, value] of Object.entries(record.settings.appliedDefaults)) {
    const verdict = validateCompositorValue(path, value);
    if (!verdict.ok) {
      err(path, verdict.reason);
      continue;
    }
    proposal[COMPOSITOR_PATH_TO_COLUMN[path]] = verdict.value;
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, proposal };
}

// ---------------------------------------------------------------------------
// The override vocabulary — the paths a creator may explicitly override
// (the Phase Two fine-tune controls ride this list).
// ---------------------------------------------------------------------------

/** Validate ONE creator override against the same vocabulary the adapter
 *  speaks. Returns the canonical value or a reason. Pure. */
export function validateCompositorOverride(
  path: string,
  value: unknown,
): { ok: true; value: unknown } | { ok: false; reason: string } {
  return validateCompositorValue(path, value);
}

// ---------------------------------------------------------------------------
// The slides-lane extension — brand.accent joins the shared surface.
// ---------------------------------------------------------------------------

/** Adapter identity for the slides lane's row-level adapter. */
export const SLIDES_ADAPTER_VERSION = "wb-playbook-adapter-slides-1";

export const SLIDES_PATH_TO_COLUMN: Readonly<Record<string, CompositorRowField | "brandAccent">> = {
  ...COMPOSITOR_PATH_TO_COLUMN,
  "brand.accent": "brandAccent",
};

export const SLIDES_OVERRIDE_PATHS = Object.keys(SLIDES_PATH_TO_COLUMN) as readonly (
  | keyof typeof SLIDES_PATH_TO_COLUMN
)[];

/**
 * Validate ONE SLIDES setting value (the compositor vocabulary + the
 * slides ONE-accent brand knob). The accent must be a 6-digit hex — the
 * sanitizeBrandAccent law (slides.ts) the brand route already enforces.
 */
export function validateSlidesValue(
  path: string,
  value: unknown,
): { ok: true; value: unknown } | { ok: false; reason: string } {
  if (path === "brand.accent") {
    const hex = typeof value === "string" ? sanitizeBrandAccent(value) : null;
    return hex
      ? { ok: true, value: hex }
      : { ok: false, reason: `"${String(value)}" is not a #rrggbb (or #rgb) accent hex — the slides brand kit refuses it.` };
  }
  return validateCompositorValue(path, value);
}

/** Translate ONE playbook record into the SLIDES lane's row vocabulary. */
export function adaptPlaybookForSlides(record: PlaybookRecord): CompositorAdapterResult {
  const errors: PlaybookAdapterError[] = [];
  const err = (path: string, reason: string) => errors.push({ path, reason });

  if (!record.lanes.includes("slides")) {
    return {
      ok: false,
      errors: [
        {
          path: "lanes",
          reason: `Playbook "${record.id}" does not declare the slides lane (declares: ${record.lanes.join(", ")}) — the slides adapter refuses it.`,
        },
      ],
    };
  }

  const proposal: CompositorAdapterProposal = {};
  for (const [path, value] of Object.entries(record.settings.appliedDefaults)) {
    const verdict = validateSlidesValue(path, value);
    if (!verdict.ok) {
      err(path, verdict.reason);
      continue;
    }
    const column = SLIDES_PATH_TO_COLUMN[path];
    if (column) proposal[column as CompositorRowField] = verdict.value;
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, proposal };
}

/** Validate ONE creator override on the slides lane. */
export function validateSlidesOverride(
  path: string,
  value: unknown,
): { ok: true; value: unknown } | { ok: false; reason: string } {
  return validateSlidesValue(path, value);
}
