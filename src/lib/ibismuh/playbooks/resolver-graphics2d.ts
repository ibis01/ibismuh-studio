// WB-PLAYBOOKS Phase Five (5b) — the graphics2d RESOLUTION TWIN.
//
// The graphics twin of resolver.ts: a deterministic resolution engine
// over the GraphicsDoc grammar, wired to the SAME registry, the SAME
// provenance vocabulary and the SAME transaction laws (the directive's
// §6/§10.5/§11) that the whiteboard resolver obeys.
//
// PURE: no fs, no clock, no randomness, no I/O. The same (doc, playbook
// id+version, adapter version, apply scope, creator overrides) always
// produces the same proposed doc AND the same resolution hash; applying
// the same playbook twice progressively alters nothing (the idempotence
// law — a second resolution of its own output proposes zero changes).
//
// PRECEDENCE (identical to the whiteboard resolver's, adapted to the
// graphics knobs):
//   1. Engine safety invariants — the CLOSED recipe vocabulary
//      (graphics/recipe-ids.ts) is the wall; nothing outside it lands.
//   2. Explicit creator-authored values (origin "authored").
//   3. Explicit creator overrides of playbook settings (an override IS an
//      authored write — it lands with origin "authored" and is echoed).
//   4. Playbook defaults (origin "playbook_default").
//   5. Existing lane defaults (origin "system_default"; on the graphics
//      grammar an ABSENT recipe IS the lane default — absent = inherit =
//      the house baseline).
//
// OWNERSHIP: a knob's current origin decides whether a playbook default
// may land on it. Explicit provenance (the envelope's meta map) wins;
// without meta (a legacy doc) the derivation is conservative: an ABSENT
// recipe rides "system_default" (un-authored by construction — the
// inheritance law), a PRESENT recipe rides "unknown_legacy" and is
// PRESERVED under the safe scopes. The resolver never infers that a
// stamped recipe is an unused default merely because it matches a house
// value (§5.2).
//
// THE HARD CONSTRAINT: the doc-wide recipe is policy-class "hard" — a
// doc that already carries a DIFFERENT recipe stamp conflicts (with the
// record's own corrective action), under EVERY scope. The broad-restyle
// "all-scenes" path applies to the per-scene recipes only; it can never
// rebind the doc-wide grammar behind the record's declared constraint.
//
// The resolver NEVER writes: callers persist `proposed` + `meta` through
// the EXISTING graphics save path (PUT /api/videos/[id]/graphics), which
// keeps one write authority, one validator, one revision law — exactly
// the seam the 5a adapter header declared.

import { canonicalStringify, sha256Hex } from "../canonical";
import type { GraphicsDoc, GraphicsScene } from "../graphics/types";
import type {
  PlaybookApplyScope,
  PlaybookConflict,
  PlaybookFieldChange,
  PlaybookPreservation,
  PlaybookRecord,
  PlaybookResolution,
  PlaybookOverrides,
  ProvenanceOrigin,
} from "./contract";
import type { WhiteboardDocMeta, WhiteboardProvenanceMap } from "./provenance";
import { resolvePlaybookRecord } from "./registry";
import {
  GRAPHICS_ADAPTER_VERSION,
  adaptPlaybookForGraphics2d,
  validateGraphicsOverride,
  GRAPHICS_OVERRIDE_PATHS,
  type GraphicsOverridePath,
} from "./adapter-graphics2d";
import { GRAPHICS_RECIPE_IDS } from "../graphics/recipe-ids";

// ---------------------------------------------------------------------------
// The resolution contract — the graphics-typed twin of PlaybookResolution.
// Every bucket (changes / preserved / conflicts / unsupported / advisory /
// enforced / overrides / warnings) carries the SAME rows the whiteboard
// resolution carries; only `proposed` and `meta` are lane-typed (GraphicsDoc
// instead of WhiteboardProject). The codes are the SAME vocabulary — an
// apply transaction can be lane-agnostic in its error handling.
// ---------------------------------------------------------------------------

export interface GraphicsPlaybookResolution {
  ok: boolean;
  code: PlaybookResolution["code"];
  message?: string;
  playbook?: { id: string; version: string; name: string };
  /** The proposed doc (pure output — the caller persists it through the
   *  EXISTING graphics save path; the resolver never writes). */
  proposed?: GraphicsDoc;
  changes?: PlaybookFieldChange[];
  preserved?: PlaybookPreservation[];
  conflicts?: PlaybookConflict[];
  unsupported?: { path: string; reason: string }[];
  advisory?: { path: string; note: string }[];
  /** Hard constraints the resolution ENFORCED (no conflict existed). */
  enforced?: { path: string; value: unknown; reason: string }[];
  /** Creator overrides honored by this resolution. */
  overrides?: { path: string; value: unknown }[];
  warnings?: string[];
  /** Deterministic comparison key over the full resolution identity +
   *  proposed output (sha256 over canonical JSON, wbresg1- prefixed —
   *  the graphics twin of the whiteboard's wbres1-). The apply
   *  transaction re-verifies it. */
  resolutionHash?: string;
  /** The doc-envelope meta the apply should persist alongside the
   *  proposed doc (playbook block + field provenance). The appliedAt
   *  timestamp is NOT set here — the apply stamps it at save time,
   *  keeping the resolution itself pure and clock-free. */
  meta?: WhiteboardDocMeta;
}

/** The resolver's input (the whiteboard signature, doc-typed). */
export interface ResolveGraphicsPlaybookInput {
  doc: GraphicsDoc;
  playbookId: string;
  playbookVersion: string;
  lane: string;
  applyScope: PlaybookApplyScope;
  /** Required when applyScope is "selected-scenes"; ignored otherwise. */
  sceneIds?: string[];
  /** Creator overrides of playbook defaults (explicit authored writes). */
  overrides?: PlaybookOverrides;
  /** The doc's existing provenance map (absent on legacy docs — every
   *  existing value then rides the conservative derivation). */
  provenance?: WhiteboardProvenanceMap;
}

// ---------------------------------------------------------------------------
// Origin derivation — explicit meta first, conservative derivation second.
// ---------------------------------------------------------------------------

/** Derive the current origin of the doc-level recipe knob. */
function originOfDocKnob(
  doc: GraphicsDoc,
  provenance: WhiteboardProvenanceMap | undefined
): ProvenanceOrigin {
  const explicit = provenance?.["recipe"];
  if (explicit) return explicit;
  // Absent = the house baseline (the inheritance law) — un-authored by
  // construction. Present = SOMEONE chose it (scaffold citation or an
  // editor edit) — ambiguous on a legacy doc, so it is preserved.
  return doc.recipe !== undefined ? "unknown_legacy" : "system_default";
}

/** Derive the current origin of a scene-level recipe knob. */
function originOfSceneKnob(
  scene: GraphicsScene,
  provenance: WhiteboardProvenanceMap | undefined
): ProvenanceOrigin {
  const explicit = provenance?.[`scenes.${scene.id}.recipe`];
  if (explicit) return explicit;
  // Absent = inherit (the scene rides the doc-wide grammar) — un-authored
  // by construction. Present = an explicit scene override — ambiguous on
  // a legacy doc, so it is preserved.
  return scene.recipe !== undefined ? "unknown_legacy" : "system_default";
}

// ---------------------------------------------------------------------------
// Helpers (the whiteboard resolver's own shapes, mirrored).
// ---------------------------------------------------------------------------

type ChangeSink = {
  changes: PlaybookFieldChange[];
  preserved: PlaybookPreservation[];
  provenance: WhiteboardProvenanceMap;
};

function recordChange(
  sink: ChangeSink,
  path: string,
  from: unknown,
  to: unknown,
  origin: ProvenanceOrigin
): void {
  if (from === to) return; // no-op writes are not changes (idempotence)
  sink.changes.push({ path, from, to, classification: "applied", origin });
  sink.provenance[path] = origin;
}

function recordPreservation(
  sink: ChangeSink,
  path: string,
  value: unknown,
  origin: ProvenanceOrigin
): void {
  sink.preserved.push({ path, value, origin });
}

function sortChanges(changes: PlaybookFieldChange[]): PlaybookFieldChange[] {
  return [...changes].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

function sortPreserved(preserved: PlaybookPreservation[]): PlaybookPreservation[] {
  return [...preserved].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

function failure(
  code: GraphicsPlaybookResolution["code"],
  message: string
): GraphicsPlaybookResolution {
  return { ok: false, code, message };
}

// ---------------------------------------------------------------------------
// The resolver.
// ---------------------------------------------------------------------------

export function resolveGraphicsPlaybook(
  input: ResolveGraphicsPlaybookInput
): GraphicsPlaybookResolution {
  const warnings: string[] = [];

  // 1. The registry lookup — fail-safe on unknown ids/versions/retired.
  const lookup = resolvePlaybookRecord(input.playbookId, input.playbookVersion);
  if (lookup.code !== "found") {
    return failure(lookup.code, lookup.message);
  }
  const record: PlaybookRecord = lookup.record;
  if (record.status === "draft" || record.status === "validated") {
    warnings.push(
      `Playbook "${record.id}" version ${record.version} is ${record.status} — it can be previewed but not applied until published.`
    );
  }

  // 2. The adapter translation — lane refusal is typed, never silent.
  const adapted = adaptPlaybookForGraphics2d(record);
  if (!adapted.ok) {
    return {
      ok: false,
      code: "unsupported_lane",
      message: `The graphics adapter refuses playbook "${record.id}": ${adapted.errors
        .map((e) => `${e.path} — ${e.reason}`)
        .join("; ")}`,
    };
  }
  const proposal = adapted.proposal;

  // 2b. Defensive engine-safety check (precedence tier 1): a doc whose
  // recipe stamp sits outside the closed vocabulary is invalid project
  // truth — the doc validator refuses it on every read, so a direct
  // caller carrying one is a bug we refuse loudly (never a silent
  // overwrite of a corrupt value).
  if (
    input.doc.recipe !== undefined &&
    !(GRAPHICS_RECIPE_IDS as readonly string[]).includes(input.doc.recipe)
  ) {
    return failure(
      "invalid_project",
      `The doc carries recipe "${input.doc.recipe}", which is outside the closed graphics recipe vocabulary (${GRAPHICS_RECIPE_IDS.join(", ")}) — re-save the doc through the graphics validator first.`
    );
  }

  // 3. Scope validation.
  const scope: PlaybookApplyScope = input.applyScope;
  let scopedSceneIds: Set<string>;
  if (scope === "selected-scenes") {
    const ids = input.sceneIds ?? [];
    if (ids.length === 0) {
      return failure("invalid_scope", "Selected-scenes scope requires at least one scene id.");
    }
    const unknown = ids.filter((id) => !input.doc.scenes.some((s) => s.id === id));
    if (unknown.length > 0) {
      return failure(
        "invalid_scope",
        `Selected-scene scope names scenes this doc does not carry: ${unknown.join(", ")}.`
      );
    }
    scopedSceneIds = new Set(ids);
    warnings.push(
      "Selected-scenes scope applies per-scene settings only — the doc-wide recipe binding is skipped and reported."
    );
  } else {
    scopedSceneIds = new Set(input.doc.scenes.map((s) => s.id));
  }
  if (scope === "all-scenes") {
    warnings.push(
      "All-scenes scope restyles ambiguous legacy scene recipes across every scene (author-authored values still stay preserved). This is the explicit broad-restyle path."
    );
  }

  // 4. Creator overrides — validated against the adapter's vocabulary;
  //    an invalid override is a typed failure (never silently dropped).
  const overrides: PlaybookOverrides = {};
  const overrideErrors: string[] = [];
  for (const [path, raw] of Object.entries(input.overrides ?? {})) {
    if (!(GRAPHICS_OVERRIDE_PATHS as readonly string[]).includes(path)) {
      overrideErrors.push(`"${path}" is not an overridable graphics setting (${GRAPHICS_OVERRIDE_PATHS.join(", ")}).`);
      continue;
    }
    const v = validateGraphicsOverride(path as GraphicsOverridePath, raw);
    if (!v.ok) {
      overrideErrors.push(`${path}: ${v.reason}`);
      continue;
    }
    overrides[path] = v.value;
  }
  if (overrideErrors.length > 0) {
    return failure("invalid_scope", `Creator overrides rejected — ${overrideErrors.join(" ")}`);
  }
  // The override echo: the creator's own paths, echoed ONCE each (the
  // per-scene writes they produce live in changes[]).
  const overrideEcho = Object.entries(overrides)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([path, value]) => ({ path, value }));

  // 5. The resolution walk.
  const sink: ChangeSink = {
    changes: [],
    preserved: [],
    provenance: { ...(input.provenance ?? {}) },
  };
  const conflicts: PlaybookConflict[] = [];
  const enforced: { path: string; value: unknown; reason: string }[] = [];
  const sceneScopeAllows = (sceneId: string): boolean => scopedSceneIds.has(sceneId);

  const nextDoc: GraphicsDoc = {
    ...input.doc,
    scenes: input.doc.scenes.map((s) => ({ ...s })),
  };

  // --- 5a. The doc-wide recipe (the hard-constraint knob) ---
  const docLevelAllowed = scope !== "selected-scenes";
  const docOrigin = originOfDocKnob(input.doc, input.provenance);
  if (docLevelAllowed) {
    const targetRecipe = proposal.recipe;
    const overrideRecipe = overrides["recipe"];
    if (overrideRecipe !== undefined) {
      // The creator's explicit recipe choice IS an authored write
      // (precedence tier 3) — it lands over every origin. The hard
      // constraint below guards the PLAYBOOK BINDING (a silent default
      // overwrite of a doc stamp); an explicit override is neither
      // silent nor a default.
      recordChange(sink, "recipe", input.doc.recipe, overrideRecipe, "authored");
      nextDoc.recipe = overrideRecipe as string;
      enforced.push({
        path: "recipe",
        value: overrideRecipe,
        reason: "The creator's explicit recipe choice applied (an override is an authored write).",
      });
    } else if (input.doc.recipe !== undefined && input.doc.recipe !== targetRecipe) {
      // The hard constraint: a doc that already carries a DIFFERENT
      // recipe stamp conflicts under every scope
      // (block-with-corrective-action).
      const hc = record.settings.hardConstraints.find((h) => h.path === "recipe");
      conflicts.push({
        path: "recipe",
        reason: `This doc already carries the "${input.doc.recipe}" recipe stamp; "${record.direction.name}" is bound to "${targetRecipe}".`,
        corrective: hc?.corrective ?? "Clear the doc's recipe stamp (revert to the house baseline) before applying this direction, or skip the playbook.",
      });
    } else {
      if (input.doc.recipe === targetRecipe) {
        enforced.push({
          path: "recipe",
          value: targetRecipe,
          reason: "Already satisfied — the doc rides the bound recipe.",
        });
      } else {
        // The doc recipe is ABSENT (system_default by derivation) — the
        // binding lands unless the creator authored it away (impossible
        // for an absent value) or the scope forbids doc-level writes
        // (handled above).
        recordChange(sink, "recipe", input.doc.recipe, targetRecipe, "playbook_default");
        enforced.push({
          path: "recipe",
          value: targetRecipe,
          reason: "The direction's recipe binding applied (the doc carried no recipe stamp).",
        });
        nextDoc.recipe = targetRecipe;
      }
    }
  } else {
    recordPreservation(sink, "recipe", input.doc.recipe, docOrigin);
  }

  // --- 5b. Scene-level recipe defaults (per-scene overrides of the
  //         doc-wide grammar; the inheritance law is the gate) ---
  const sceneDefault = proposal.sceneDefaults.recipe;
  const overrideSceneRecipe = overrides["scene.recipe"];

  for (const scene of nextDoc.scenes) {
    const original = input.doc.scenes.find((s) => s.id === scene.id) ?? scene;
    const inScope = sceneScopeAllows(scene.id);
    if (!inScope) continue;
    const path = `scenes.${scene.id}.recipe`;

    // The creator override IS an authored write (precedence tier 3) —
    // it lands over every origin, mirroring the whiteboard scene knobs.
    // The value is already vocabulary-checked (validateGraphicsOverride),
    // so the cast is the law-checked narrowing, not a guess.
    if (overrideSceneRecipe !== undefined) {
      recordChange(sink, path, original.recipe, overrideSceneRecipe, "authored");
      scene.recipe = overrideSceneRecipe as string;
      continue;
    }

    if (sceneDefault === undefined) continue;
    const sceneOrigin = originOfSceneKnob(original, input.provenance);
    if (scope === "all-scenes") {
      // The broad-restyle path: ambiguous legacy stamps may be restyled
      // (author-authored values still preserved).
      if (sceneOrigin === "authored") {
        recordPreservation(sink, path, original.recipe, sceneOrigin);
        continue;
      }
      recordChange(sink, path, original.recipe, sceneDefault, "playbook_default");
      scene.recipe = sceneDefault;
    } else {
      // The safe default: absent recipes only (inherit → the direction's
      // default); every present value is preserved (un-authored or not,
      // a stamped scene recipe carries SOMEONE's intent the resolver
      // cannot see).
      if (original.recipe !== undefined) {
        recordPreservation(sink, path, original.recipe, sceneOrigin);
        continue;
      }
      recordChange(sink, path, original.recipe, sceneDefault, "playbook_default");
      scene.recipe = sceneDefault;
    }
  }

  // 6. Advisory + unsupported echo (honest visibility; never applied).
  const advisory = record.settings.advisory.map((a) => ({ ...a }));
  const unsupported = record.settings.unsupported.map((u) => ({ ...u }));

  // 7. Determinism — the resolution hash over the full identity + output.
  const hashInput = {
    playbookId: record.id,
    playbookVersion: record.version,
    adapterVersion: GRAPHICS_ADAPTER_VERSION,
    applyScope: scope,
    sceneIds: scope === "selected-scenes" ? [...scopedSceneIds].sort() : undefined,
    overrides: Object.keys(overrides).length > 0 ? overrides : undefined,
    proposed: nextDoc,
    conflicts,
  };
  const resolutionHash = `wbresg1-${sha256Hex(canonicalStringify(hashInput))}`;

  // 8. The meta the apply should persist (appliedAt stamped at apply time).
  const meta: WhiteboardDocMeta = {
    playbook: {
      id: record.id,
      version: record.version,
      scope,
      ...(scope === "selected-scenes" ? { sceneIds: [...scopedSceneIds].sort() } : {}),
      resolutionHash,
      adapterVersion: GRAPHICS_ADAPTER_VERSION,
    },
    provenance: sink.provenance,
  };

  return {
    ok: true,
    code: "resolved",
    playbook: { id: record.id, version: record.version, name: record.direction.name },
    proposed: nextDoc,
    changes: sortChanges(sink.changes),
    preserved: sortPreserved(sink.preserved),
    conflicts,
    unsupported,
    advisory,
    enforced,
    overrides: overrideEcho,
    warnings,
    resolutionHash,
    meta,
  };
}
