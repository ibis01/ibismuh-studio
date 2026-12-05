// WB-PLAYBOOKS Phase Five (5a) — the 2D-graphics lane adapter.
//
// The graphics twin of adapter-whiteboard.ts: a deterministic translator
// from the playbook settings vocabulary onto the settings the graphics
// lane GENUINELY supports. Phase 5a's vocabulary is deliberately small —
// exactly the fields the S123 graphics engine already owns end-to-end:
//
//   recipe       → GraphicsDoc.recipe          (doc-wide motion grammar;
//                                               the doc validator judges it
//                                               against the CLOSED
//                                               GRAPHICS_RECIPE_IDS leaf)
//   scene.recipe → GraphicsScene.recipe        (per-scene override; the
//                                               adapter only proposes it as
//                                               a DEFAULT for scenes that
//                                               carry no authored value)
//
// THE LAWS (identical to the whiteboard adapter's):
//   DETERMINISTIC — same record, same translation, byte-stable.
//   FAIL-CLOSED — an unknown setting path or a junk value is a typed
//   error, never a silent drop (the directive's §16 honesty law).
//   NO DUPLICATED AUTHORITY — the recipe targets the EXISTING closed
//   vocabulary (graphics/recipe-ids.ts); the adapter cannot invent one.
//
// DELIBERATELY UNSUPPORTED IN 5a (declared, never silently accepted):
//   fps          — the output clock is TIMING TRUTH (24|30); rewriting it
//                  retroactively re-times every scene against measured
//                  narration. A direction cannot promise that.
//   width/height — the surface is the house aspect trio; the doc's size
//                  is a project decision, not a direction default.
//   per-element styling — element fields are authored in the studio
//                  editor (S124); the playbook does not author elements.
//
// The resolver extension (5b) rides this adapter the same way
// resolver.ts rides adapter-whiteboard; until then the apply path for
// graphics2d is NOT wired — the registry record says so honestly via its
// unsupported list and the battery pins the contract layer only.

import type { PlaybookLaneId, PlaybookRecord } from "./contract";
import {
  GRAPHICS_RECIPE_IDS,
  type GraphicsRecipeId,
} from "../graphics/recipe-ids";

/** Adapter identity — rides every resolution + receipt so a rendered
 *  output can always name the translator that produced it. */
export const GRAPHICS_ADAPTER_VERSION = "wb-playbook-adapter-graphics2d-1";

// ---------------------------------------------------------------------------
// The translated proposal.
// ---------------------------------------------------------------------------

/** Project-level settings the adapter extracted (recipe-vocabulary shaped). */
export interface Graphics2dAdapterProposal {
  /** The doc-wide motion grammar this direction binds (roster-checked
   *  against the closed GRAPHICS_RECIPE_IDS vocabulary). */
  recipe: GraphicsRecipeId;
  /** Per-scene default for scenes that carry no authored recipe. */
  sceneDefaults: {
    recipe?: GraphicsRecipeId;
  };
}

export interface PlaybookAdapterError {
  path: string;
  reason: string;
}

export type Graphics2dAdapterResult =
  | { ok: true; proposal: Graphics2dAdapterProposal }
  | { ok: false; errors: PlaybookAdapterError[] };

// ---------------------------------------------------------------------------
// The translation.
// ---------------------------------------------------------------------------

/** Translate ONE playbook record into the graphics lane's vocabulary.
 *  Pure; deterministic; fail-closed on anything the lane cannot do. */
export function adaptPlaybookForGraphics2d(record: PlaybookRecord): Graphics2dAdapterResult {
  const errors: PlaybookAdapterError[] = [];
  const err = (path: string, reason: string) => errors.push({ path, reason });

  if (!record.lanes.includes("graphics2d" as PlaybookLaneId)) {
    return {
      ok: false,
      errors: [
        {
          path: "lanes",
          reason: `Playbook "${record.id}" does not declare the graphics2d lane (declares: ${record.lanes.join(", ")}) — the graphics adapter refuses it.`,
        },
      ],
    };
  }

  // Recipe binding — must reference the EXISTING closed vocabulary (no
  // duplicates: graphics/recipe-ids.ts stays the only recipe authority).
  const recipe = typeof record.settings.appliedDefaults.recipe === "string"
    ? record.settings.appliedDefaults.recipe
    : undefined;
  if (!recipe) {
    err(
      "recipe",
      "The playbook carries no recipe binding; the graphics adapter requires one (it must reference the closed recipe vocabulary).",
    );
  } else if (!(GRAPHICS_RECIPE_IDS as readonly string[]).includes(recipe)) {
    err(
      "recipe",
      `"${recipe}" is not one of the graphics recipes (${GRAPHICS_RECIPE_IDS.join(", ")}) — the vocabulary leaf stays the only recipe authority.`,
    );
  }

  const d = record.settings.appliedDefaults;
  const proposal: Graphics2dAdapterProposal = {
    recipe: (recipe ?? "house-baseline") as GraphicsRecipeId,
    sceneDefaults: {},
  };

  // Per-scene default — same closed vocabulary.
  if (d["scene.recipe"] !== undefined) {
    const v = d["scene.recipe"];
    if (typeof v === "string" && (GRAPHICS_RECIPE_IDS as readonly string[]).includes(v)) {
      proposal.sceneDefaults.recipe = v as GraphicsRecipeId;
    } else {
      err(
        "scene.recipe",
        `"${String(v)}" is not a graphics recipe (${GRAPHICS_RECIPE_IDS.join(" | ")}).`,
      );
    }
  }

  // Any appliedDefaults path the adapter does not know is a typed error —
  // a silent drop would advertise support the lane cannot deliver.
  const KNOWN = new Set(["recipe", "scene.recipe"]);
  for (const path of Object.keys(d)) {
    if (!KNOWN.has(path)) {
      err(
        path,
        `"${path}" is outside the graphics adapter's vocabulary — declare it unsupported in the record instead.`,
      );
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, proposal };
}

// ---------------------------------------------------------------------------
// The override vocabulary — the paths a creator may explicitly override
// (the Phase Two fine-tune controls ride this list).
// ---------------------------------------------------------------------------

export const GRAPHICS_OVERRIDE_PATHS = ["recipe", "scene.recipe"] as const;

export type GraphicsOverridePath = (typeof GRAPHICS_OVERRIDE_PATHS)[number];

/** Validate ONE creator override against the same vocabulary the adapter
 *  speaks. Returns the canonical value or a reason. Pure. */
export function validateGraphicsOverride(
  path: GraphicsOverridePath,
  value: unknown,
): { ok: true; value: unknown } | { ok: false; reason: string } {
  switch (path) {
    case "recipe":
    case "scene.recipe":
      return typeof value === "string" && (GRAPHICS_RECIPE_IDS as readonly string[]).includes(value)
        ? { ok: true, value: value as GraphicsRecipeId }
        : { ok: false, reason: `"${String(value)}" is not a graphics recipe (${GRAPHICS_RECIPE_IDS.join(" | ")}).` };
  }
}
