// WB-PLAYBOOKS Phase One — the whiteboard lane adapter.
//
// A deterministic translator: playbook settings vocabulary → the settings
// the whiteboard lane genuinely supports (the WhiteboardProfileRecipe
// fields + the per-scene stamps the profiles module already owns). The
// adapter introduces NO new knob: every translated field maps onto
// something profiles.ts already reads and the engine already consumes.
//
// THE LAWS:
//   DETERMINISTIC — same record, same translation, byte-stable.
//   FAIL-CLOSED — an unknown setting path or a junk value is a typed
//   error, never a silent drop (the directive's §16 honesty law).
//   NO DUPLICATED AUTHORITY — the translation targets the EXISTING
//   profile roster ids; the adapter cannot invent a profile.

import type {
  PlaybookLaneId,
  PlaybookRecord,
} from "./contract";
import type {
  BoardExit,
  BoardMode,
  HandStyle,
  WhiteboardSurface,
} from "../whiteboard/storyboard";
import { WB_SURFACES, BOARD_EXITS } from "../whiteboard/storyboard";
import { WHITEBOARD_PROFILE_IDS } from "../whiteboard/profiles";

/** Adapter identity — rides every resolution + receipt so a rendered
 *  output can always name the translator that produced it. */
export const ADAPTER_VERSION = "wb-playbook-adapter-1";

// ---------------------------------------------------------------------------
// The translated proposal.
// ---------------------------------------------------------------------------

/** Project-level settings the adapter extracted (profile-recipe shaped). */
export interface WhiteboardAdapterProposal {
  /** The EXISTING profile id this playbook maps onto (roster-checked). */
  profileId: string;
  hand?: { style?: HandStyle; scale?: number };
  sfxOn?: boolean;
  /** Per-scene defaults for scenes that carry no authored value. */
  sceneDefaults: {
    background?: "#ffffff" | "#f8f5ee";
    accent?: string;
    surface?: WhiteboardSurface;
    boardMode?: BoardMode;
    boardExit?: BoardExit;
  };
}

export interface PlaybookAdapterError {
  path: string;
  reason: string;
}

export type PlaybookAdapterResult =
  | { ok: true; proposal: WhiteboardAdapterProposal }
  | { ok: false; errors: PlaybookAdapterError[] };

const HEX6_RE = /^#[0-9a-fA-F]{6}$/;

// ---------------------------------------------------------------------------
// The translation.
// ---------------------------------------------------------------------------

/** Translate ONE playbook record into the whiteboard lane's vocabulary.
 *  Pure; deterministic; fail-closed on anything the lane cannot do. */
export function adaptPlaybookForWhiteboard(record: PlaybookRecord): PlaybookAdapterResult {
  const errors: PlaybookAdapterError[] = [];
  const err = (path: string, reason: string) => errors.push({ path, reason });

  if (!record.lanes.includes("whiteboard" as PlaybookLaneId)) {
    return {
      ok: false,
      errors: [
        {
          path: "lanes",
          reason: `Playbook "${record.id}" does not declare the whiteboard lane (declares: ${record.lanes.join(", ")}) — the whiteboard adapter refuses it.`,
        },
      ],
    };
  }

  // Profile binding — must reference the EXISTING roster (no duplicates).
  const profileId = typeof record.settings.appliedDefaults.profile === "string" ? record.settings.appliedDefaults.profile : undefined;
  if (!profileId) {
    err("profile", "The playbook carries no profile binding; the whiteboard adapter requires one (it must reference the existing roster).");
  } else if (!(WHITEBOARD_PROFILE_IDS as readonly string[]).includes(profileId)) {
    err("profile", `"${profileId}" is not one of the production profiles (${WHITEBOARD_PROFILE_IDS.join(", ")}) — the roster stays the only profile authority.`);
  }

  const d = record.settings.appliedDefaults;
  const proposal: WhiteboardAdapterProposal = {
    profileId: profileId ?? "",
    sceneDefaults: {},
  };

  // Project-level knobs (the exact fields applyWhiteboardProfile owns).
  if (d["hand.style"] !== undefined) {
    const v = d["hand.style"];
    if (v === "marker" || v === "pencil" || v === "chalk") proposal.hand = { ...proposal.hand, style: v };
    else err("hand.style", `"${String(v)}" is not a hand style (marker | pencil | chalk).`);
  }
  if (d["hand.scale"] !== undefined) {
    const v = d["hand.scale"];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) proposal.hand = { ...proposal.hand, scale: v };
    else err("hand.scale", `"${String(v)}" is not a positive finite scale.`);
  }
  if (d.sfxOn !== undefined) {
    const v = d.sfxOn;
    if (typeof v === "boolean") proposal.sfxOn = v;
    else err("sfxOn", `"${String(v)}" is not a boolean.`);
  }

  // Per-scene defaults.
  if (d["scene.background"] !== undefined) {
    const v = d["scene.background"];
    if (v === "#ffffff" || v === "#f8f5ee") proposal.sceneDefaults.background = v;
    else err("scene.background", `"${String(v)}" is not a scene paper (the scene type admits #ffffff | #f8f5ee).`);
  }
  if (d["scene.accent"] !== undefined) {
    const v = d["scene.accent"];
    if (typeof v === "string" && HEX6_RE.test(v)) proposal.sceneDefaults.accent = v;
    else err("scene.accent", `"${String(v)}" is not a strict 6-digit hex accent.`);
  }
  if (d["scene.surface"] !== undefined) {
    const v = d["scene.surface"];
    if (typeof v === "string" && (WB_SURFACES as readonly string[]).includes(v)) {
      proposal.sceneDefaults.surface = v as WhiteboardSurface;
    } else err("scene.surface", `"${String(v)}" is not a paper register (${WB_SURFACES.join(" | ")}).`);
  }
  if (d["scene.board.mode"] !== undefined) {
    const v = d["scene.board.mode"];
    if (v === "clean" || v === "continuous") proposal.sceneDefaults.boardMode = v;
    else err("scene.board.mode", `"${String(v)}" is not a board mode (clean | continuous).`);
  }
  if (d["scene.board.exit"] !== undefined) {
    const v = d["scene.board.exit"];
    if (typeof v === "string" && (BOARD_EXITS as readonly string[]).includes(v)) {
      // W6 parity — the engine consumes exits EXCLUSIVELY on carried ink;
      // an exit beside a clean board is dead data the validator refuses.
      const mode = d["scene.board.mode"];
      if (mode !== undefined && mode !== "continuous") {
        err("scene.board.exit", `"${String(v)}" rides mode "${String(mode)}" — exits belong to continuous boards only (the W6 validator law refuses clean+exit).`);
      } else {
        proposal.sceneDefaults.boardExit = v as BoardExit;
      }
    } else err("scene.board.exit", `"${String(v)}" is not a board exit (${BOARD_EXITS.join(" | ")}).`);
  }

  // Any appliedDefaults path the adapter does not know is a typed error —
  // a silent drop would advertise support the lane cannot deliver.
  const KNOWN = new Set([
    "profile",
    "hand.style",
    "hand.scale",
    "sfxOn",
    "scene.background",
    "scene.accent",
    "scene.surface",
    "scene.board.mode",
    "scene.board.exit",
  ]);
  for (const path of Object.keys(d)) {
    if (!KNOWN.has(path)) {
      err(path, `"${path}" is outside the whiteboard adapter's vocabulary — declare it unsupported in the record instead.`);
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, proposal };
}

// ---------------------------------------------------------------------------
// The override vocabulary — the paths a creator may explicitly override
// (the Phase Two fine-tune controls ride this list).
// ---------------------------------------------------------------------------

export const WHITEBOARD_OVERRIDE_PATHS = [
  "hand.style",
  "hand.scale",
  "sfxOn",
  "scene.background",
  "scene.accent",
  "scene.surface",
  "scene.board.mode",
  "scene.board.exit",
] as const;

export type WhiteboardOverridePath = (typeof WHITEBOARD_OVERRIDE_PATHS)[number];

/** Validate ONE creator override against the same vocabulary the adapter
 *  speaks. Returns the canonical value or a reason. Pure. */
export function validateWhiteboardOverride(
  path: WhiteboardOverridePath,
  value: unknown
): { ok: true; value: unknown } | { ok: false; reason: string } {
  switch (path) {
    case "hand.style":
      return value === "marker" || value === "pencil" || value === "chalk"
        ? { ok: true, value }
        : { ok: false, reason: `"${String(value)}" is not a hand style (marker | pencil | chalk).` };
    case "hand.scale":
      return typeof value === "number" && Number.isFinite(value) && value > 0
        ? { ok: true, value }
        : { ok: false, reason: `"${String(value)}" is not a positive finite scale.` };
    case "sfxOn":
      return typeof value === "boolean" ? { ok: true, value } : { ok: false, reason: "sfxOn must be a boolean." };
    case "scene.background":
      return value === "#ffffff" || value === "#f8f5ee"
        ? { ok: true, value }
        : { ok: false, reason: `"${String(value)}" is not a scene paper (#ffffff | #f8f5ee).` };
    case "scene.accent":
      return typeof value === "string" && HEX6_RE.test(value)
        ? { ok: true, value }
        : { ok: false, reason: `"${String(value)}" is not a strict 6-digit hex accent.` };
    case "scene.surface":
      return typeof value === "string" && (WB_SURFACES as readonly string[]).includes(value)
        ? { ok: true, value: value as WhiteboardSurface }
        : { ok: false, reason: `"${String(value)}" is not a paper register (${WB_SURFACES.join(" | ")}).` };
    case "scene.board.mode":
      return value === "clean" || value === "continuous"
        ? { ok: true, value }
        : { ok: false, reason: `"${String(value)}" is not a board mode (clean | continuous).` };
    case "scene.board.exit":
      return typeof value === "string" && (BOARD_EXITS as readonly string[]).includes(value)
        ? { ok: true, value: value as BoardExit }
        : { ok: false, reason: `"${String(value)}" is not a board exit (${BOARD_EXITS.join(" | ")}).` };
  }
}
