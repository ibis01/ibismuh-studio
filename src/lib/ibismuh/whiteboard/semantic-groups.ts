// semantic-groups.ts — the SEMANTIC GROUP METADATA LAYER (the whiteboard
// parity review's Phase 1: "add semantic group metadata: topic, role,
// importance, beatId, anchor, bounds, and continuityPolicy").
//
// The engine's compound groups carry the MECHANICAL truth — the durable
// member list IS the placements carrying the groupId mark, and the group
// law judges them fail-closed against the compound registry. What the
// authoring layer lacked is the DIRECTOR's truth: what a cluster MEANS on
// the board (the map, the stakeholders, the rail system, the release
// stages), how much it matters, which narration beat it lands on, where it
// sits, and how it leaves. That is what a VideoScribe-class composition
// workflow choreographs, and it is what the camera director and the
// timeline read when they frame a BEAT rather than an asset.
//
// THE MEMBER LAW (the honest registry): a semantic cluster may span
// arbitrary placements — there is no compound spec to derive its members
// from, so the meta carries its own member list. The list never drifts
// silently: the validator refuses a member that names no placed placement
// key (a semantic cluster of ghosts is a lie), and the group operations
// (groups.ts delete/ungroup) prune or drop the entries they touch — the
// same atomicity the compound groups' events already obey.
//
// THE BINDING LAW: when the cluster IS a compound instance, `compoundGroup`
// names the instance and the validator demands the members BE that
// instance's member keys in the instance's draw order — one truth, not two
// parallel rosters.
//
// THE CLOSED VOCABULARIES: role, importance, and continuityPolicy are
// declared sets (the validator refuses anything else — the same discipline
// as the board exits, the surfaces, and the compound presets). The
// continuity policy ALIGNS with BoardExit ("keep" | "fade" | "erase" |
// "pan-away") plus "inherit" (the scene's own board policy decides) — the
// policy is the CLUSTER's declared intent; the carry plan's board-level
// law stays the one writer at render time.
//
// Laws (pinned by scripts/test-whiteboard-semantic-groups.mts):
//   · PURE — no fs, no clock, no randomness; never mutates its input;
//     client-safe (no node: imports).
//   · FAIL-CLOSED — an unknown member, a ghost compoundGroup binding, a
//     role/importance/policy outside the vocabulary, or junk numbers
//     refuse by name (null or an errors list — never a silent half-apply).
//   · ADDITIVE — a scene without the field parses byte-identically (the
//     storyboard validator only reads `semanticGroups` when present).

import {
  placementKey,
  validWhiteboardId,
  type WhiteboardAssetPlacement,
  type WhiteboardScene,
} from "./storyboard";

// ---------------------------------------------------------------------------
// The closed vocabularies
// ---------------------------------------------------------------------------

/** What the cluster MEANS on the board (the director's noun). */
export const SEMANTIC_ROLES = [
  "map",
  "stakeholder",
  "system",
  "process",
  "data",
  "label",
  "annotation",
  "decoration",
] as const;
export type SemanticRole = (typeof SEMANTIC_ROLES)[number];

/** How much the cluster matters (the camera's priority input). */
export const SEMANTIC_IMPORTANCE = ["primary", "secondary", "detail"] as const;
export type SemanticImportance = (typeof SEMANTIC_IMPORTANCE)[number];

/** How the cluster INTENDS to leave (aligned with BoardExit + inherit).
 *  Advisory metadata — the carry plan's board law stays the render-time
 *  writer; this is the author's declared intent the planner/QC read. */
export const SEMANTIC_CONTINUITY = ["keep", "fade", "erase", "pan-away", "inherit"] as const;
export type SemanticContinuity = (typeof SEMANTIC_CONTINUITY)[number];

/** One semantic cluster's metadata (the scene's `semanticGroups[key]`). */
export interface WhiteboardSemanticGroupMeta {
  role: SemanticRole;
  importance: SemanticImportance;
  /** The member placement keys, in DRAW ORDER (the choreography input). */
  members: string[];
  /** When the cluster IS a compound instance: the binding (validated —
   *  members must BE that instance's member keys in draw order). */
  compoundGroup?: string;
  /** How the cluster intends to leave the board (advisory). */
  continuityPolicy?: SemanticContinuity;
  /** The narration beat this cluster lands on (the beat compiler's key). */
  beatId?: string;
  /** The director's display name ("Stakeholder map"). */
  label?: string;
  /** The cluster's declared anchor point (scene units) — the camera's
   *  framing seed. Declared, not derived (an authored choice survives
   *  placement edits; computeGroupBounds derives the honest box). */
  anchor?: { x: number; y: number };
  /** The cluster's declared bounding box (scene units) — declared, not
   *  derived; the QC/label-collision lane reads it. */
  bounds?: { x: number; y: number; w: number; h: number };
}

// ---------------------------------------------------------------------------
// The tolerant-shape reader (the validator's one parse)
// ---------------------------------------------------------------------------

/** The validation errors for one raw `semanticGroups` record against the
 *  scene's placed keys + compound-group member keys. Returns the error
 *  strings (empty = valid). PURE; the storyboard validator calls this —
 *  one implementation, never a second parse. */
export function validateSemanticGroupsShape(
  raw: unknown,
  placed: {
    /** Every placed placement key (placementKey). */
    placementKeys: ReadonlySet<string>;
    /** groupId → member keys in draw order (compound instances). */
    groupMembers: ReadonlyMap<string, readonly string[]>;
  }
): { errors: string[] } {
  const errors: string[] = [];
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { errors: ["semanticGroups must map cluster ids to {role, importance, members} records"] };
  }
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!validWhiteboardId(key)) {
      errors.push(`semanticGroups key "${key.slice(0, 40)}" violates the id charset (namespace separators --/:: and exotic characters are forbidden)`);
      continue;
    }
    const v = value as Record<string, unknown> | null;
    if (v === null || typeof v !== "object" || Array.isArray(v)) {
      errors.push(`semanticGroups["${key}"] must be a {role, importance, members} record`);
      continue;
    }
    if (typeof v.role !== "string" || !(SEMANTIC_ROLES as readonly string[]).includes(v.role)) {
      errors.push(`semanticGroups["${key}"].role must be one of ${SEMANTIC_ROLES.join(" | ")}`);
      continue;
    }
    if (
      typeof v.importance !== "string" ||
      !(SEMANTIC_IMPORTANCE as readonly string[]).includes(v.importance)
    ) {
      errors.push(`semanticGroups["${key}"].importance must be one of ${SEMANTIC_IMPORTANCE.join(" | ")}`);
      continue;
    }
    if (
      !Array.isArray(v.members) ||
      v.members.length === 0 ||
      v.members.some((m) => typeof m !== "string")
    ) {
      errors.push(`semanticGroups["${key}"].members must be a non-empty list of placement keys`);
      continue;
    }
    const members = v.members as string[];
    if (new Set(members).size !== members.length) {
      errors.push(`semanticGroups["${key}"].members names a placement twice`);
      continue;
    }
    const ghosts = members.filter((m) => !placed.placementKeys.has(m));
    if (ghosts.length > 0) {
      errors.push(`semanticGroups["${key}"].members names "${ghosts[0].slice(0, 40)}", which this scene does not place (a semantic cluster rides real placements)`);
      continue;
    }
    if (v.compoundGroup !== undefined) {
      if (typeof v.compoundGroup !== "string" || !validWhiteboardId(v.compoundGroup)) {
        errors.push(`semanticGroups["${key}"].compoundGroup violates the id charset`);
        continue;
      }
      const membersOf = placed.groupMembers.get(v.compoundGroup);
      if (membersOf === undefined) {
        errors.push(`semanticGroups["${key}"].compoundGroup names "${v.compoundGroup}", which this scene does not place (the binding rides a real group)`);
        continue;
      }
      if (
        membersOf.length !== members.length ||
        members.some((m, i) => m !== membersOf[i])
      ) {
        errors.push(`semanticGroups["${key}"] binds compoundGroup "${v.compoundGroup}" but its members do not match that group's members in draw order (one truth, not two rosters)`);
        continue;
      }
    }
    if (v.continuityPolicy !== undefined) {
      if (
        typeof v.continuityPolicy !== "string" ||
        !(SEMANTIC_CONTINUITY as readonly string[]).includes(v.continuityPolicy)
      ) {
        errors.push(`semanticGroups["${key}"].continuityPolicy must be one of ${SEMANTIC_CONTINUITY.join(" | ")}`);
        continue;
      }
    }
    if (v.beatId !== undefined && (typeof v.beatId !== "string" || !validWhiteboardId(v.beatId))) {
      errors.push(`semanticGroups["${key}"].beatId violates the id charset`);
      continue;
    }
    if (v.label !== undefined && (typeof v.label !== "string" || v.label.length > 80)) {
      errors.push(`semanticGroups["${key}"].label must be a string of at most 80 characters`);
      continue;
    }
    if (v.anchor !== undefined) {
      const a = v.anchor as Record<string, unknown> | null;
      if (
        a === null ||
        typeof a !== "object" ||
        typeof a.x !== "number" ||
        !Number.isFinite(a.x) ||
        typeof a.y !== "number" ||
        !Number.isFinite(a.y)
      ) {
        errors.push(`semanticGroups["${key}"].anchor must be finite {x, y} scene units`);
        continue;
      }
    }
    if (v.bounds !== undefined) {
      const b = v.bounds as Record<string, unknown> | null;
      if (
        b === null ||
        typeof b !== "object" ||
        typeof b.x !== "number" ||
        !Number.isFinite(b.x) ||
        typeof b.y !== "number" ||
        !Number.isFinite(b.y) ||
        typeof b.w !== "number" ||
        !(b.w > 0) ||
        typeof b.h !== "number" ||
        !(b.h > 0)
      ) {
        errors.push(`semanticGroups["${key}"].bounds must be finite {x, y, w, h} with positive w and h`);
        continue;
      }
    }
  }
  return { errors };
}

// ---------------------------------------------------------------------------
// Pure operations — the editor's semantic-group verbs
// ---------------------------------------------------------------------------

/** Set (or replace) one cluster's metadata. Returns null when the meta
 *  fails the scene's reality (unknown member, ghost binding, junk shape) —
 *  the caller refuses with the validator's reasons, never a silent
 *  half-apply. PURE. */
export function setSemanticGroup(
  scene: WhiteboardScene,
  key: string,
  meta: WhiteboardSemanticGroupMeta
): WhiteboardScene | null {
  if (!validWhiteboardId(key)) return null;
  const placementKeys = new Set(scene.placements.map(placementKey));
  const groupMembersMap = new Map<string, string[]>();
  for (const pl of scene.placements) {
    if (pl.groupId === undefined) continue;
    const list = groupMembersMap.get(pl.groupId) ?? [];
    list.push(placementKey(pl));
    groupMembersMap.set(pl.groupId, list);
  }
  const verdict = validateSemanticGroupsShape({ [key]: meta }, {
    placementKeys,
    groupMembers: groupMembersMap,
  });
  if (verdict.errors.length > 0) return null;
  return {
    ...scene,
    semanticGroups: { ...scene.semanticGroups, [key]: meta },
  };
}

/** Remove one cluster's metadata (absent key = the scene unchanged). PURE. */
export function removeSemanticGroup(scene: WhiteboardScene, key: string): WhiteboardScene {
  if (scene.semanticGroups === undefined || !(key in scene.semanticGroups)) return scene;
  const next = { ...scene.semanticGroups };
  delete next[key];
  return {
    ...scene,
    ...(Object.keys(next).length > 0 ? { semanticGroups: next } : { semanticGroups: undefined }),
  };
}

/** The clusters riding one narration beat (the camera director's framing
 *  seed: the beat's primary clusters, in declaration order). PURE. */
export function groupsForBeat(
  scene: Pick<WhiteboardScene, "semanticGroups">,
  beatId: string
): { key: string; meta: WhiteboardSemanticGroupMeta }[] {
  const out: { key: string; meta: WhiteboardSemanticGroupMeta }[] = [];
  for (const [key, meta] of Object.entries(scene.semanticGroups ?? {})) {
    if (meta.beatId === beatId) out.push({ key, meta });
  }
  return out;
}

/** The honest bounding box of one cluster, DERIVED from its members'
 *  placed positions and sizes (asset viewBoxes when the caller supplies
 *  them; position-spread otherwise). Returns null for an unknown key or a
 *  cluster with no placed members. PURE. */
export function computeGroupBounds(
  scene: Pick<WhiteboardScene, "placements" | "semanticGroups">,
  key: string,
  viewBoxByAsset?: ReadonlyMap<string, { w: number; h: number }>
): { x: number; y: number; w: number; h: number } | null {
  const meta = scene.semanticGroups?.[key];
  if (meta === undefined) return null;
  const byKey = new Map(scene.placements.map((pl) => [placementKey(pl), pl] as const));
  const members = meta.members
    .map((m) => byKey.get(m))
    .filter((pl): pl is WhiteboardAssetPlacement => pl !== undefined);
  if (members.length === 0) return null;
  const boxes = members.map((pl) => {
    const vb = viewBoxByAsset?.get(pl.assetId);
    const w = (vb?.w ?? 120) * pl.placement.scale;
    const h = (vb?.h ?? 120) * pl.placement.scale;
    // The placement's x/y is the asset's top-left in scene space (the
    // compose remap's law), so the box opens at the placement itself.
    return {
      x: pl.placement.x,
      y: pl.placement.y,
      r: pl.placement.x + w,
      b: pl.placement.y + h,
    };
  });
  const minX = Math.round(Math.min(...boxes.map((b) => b.x)));
  const minY = Math.round(Math.min(...boxes.map((b) => b.y)));
  const maxX = Math.round(Math.max(...boxes.map((b) => b.r)));
  const maxY = Math.round(Math.max(...boxes.map((b) => b.b)));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * THE REPAIR OP: prune every cluster entry the scene's reality outlived —
 * members that no longer resolve drop out of the member list (an entry
 * with NO live members leaves with them), and a compoundGroup binding
 * whose members no longer match the instance unbinds (the meta keeps its
 * role; the binding was the lie). Returns the next scene + the names of
 * the pruned entries and the repaired ones — the caller shows the receipt.
 * A scene with no semanticGroups passes through unchanged. PURE.
 */
export function pruneSemanticGroups(scene: WhiteboardScene): {
  scene: WhiteboardScene;
  pruned: string[];
  repaired: string[];
} {
  const pruned: string[] = [];
  const repaired: string[] = [];
  if (scene.semanticGroups === undefined) return { scene, pruned, repaired };
  const placementKeys = new Set(scene.placements.map(placementKey));
  const groupMembersMap = new Map<string, string[]>();
  for (const pl of scene.placements) {
    if (pl.groupId === undefined) continue;
    const list = groupMembersMap.get(pl.groupId) ?? [];
    list.push(placementKey(pl));
    groupMembersMap.set(pl.groupId, list);
  }
  const next: Record<string, WhiteboardSemanticGroupMeta> = {};
  for (const [key, meta] of Object.entries(scene.semanticGroups)) {
    const liveMembers = meta.members.filter((m) => placementKeys.has(m));
    if (liveMembers.length === 0) {
      pruned.push(key);
      continue;
    }
    let nextMeta = meta;
    if (liveMembers.length !== meta.members.length) {
      repaired.push(key);
      nextMeta = { ...meta, members: liveMembers };
    }
    if (nextMeta.compoundGroup !== undefined) {
      const membersOf = groupMembersMap.get(nextMeta.compoundGroup);
      if (membersOf === undefined) {
        repaired.push(key);
        nextMeta = { ...nextMeta, compoundGroup: undefined };
      }
    }
    next[key] = nextMeta;
  }
  if (pruned.length === 0 && repaired.length === 0) return { scene, pruned, repaired };
  return {
    scene: {
      ...scene,
      ...(Object.keys(next).length > 0 ? { semanticGroups: next } : { semanticGroups: undefined }),
    },
    pruned,
    repaired,
  };
}

/**
 * The group-operation seam (groups.ts delete/ungroup call this): respond to
 * one group operation across the semantic layer. TWO modes, one vocabulary:
 *   · "drop" (the delete law) — entries bound to `groupId` leave with it;
 *     every other cluster loses the members the operation removed, and a
 *     cluster with NO live members leaves too.
 *   · "unbind" (the ungroup law) — the parts keep their placements (the
 *     identities stay), so bound entries only UNBIND (the compoundGroup
 *     field strips, the meta survives); other clusters lose the removed
 *     members exactly as "drop" does.
 * PURE — never mutates its input; returns the scene unchanged when nothing
 * applies (the byte law the group ops pin).
 */
export function dropSemanticGroupsForGroup(
  scene: WhiteboardScene,
  removedMemberKeys: ReadonlySet<string>,
  groupId: string,
  mode: "drop" | "unbind" = "drop"
): WhiteboardScene {
  if (scene.semanticGroups === undefined) return scene;
  const placementKeys = new Set(scene.placements.map(placementKey));
  const next: Record<string, WhiteboardSemanticGroupMeta> = {};
  for (const [key, meta] of Object.entries(scene.semanticGroups)) {
    if (mode === "unbind" && meta.compoundGroup === groupId) {
      // The binding dies, the cluster survives (the members still place).
      const { compoundGroup: _unbind, ...rest } = meta;
      next[key] = rest;
      continue;
    }
    if (mode === "drop" && meta.compoundGroup === groupId) continue;
    const liveMembers = meta.members.filter(
      (m) => placementKeys.has(m) && !removedMemberKeys.has(m)
    );
    if (liveMembers.length === 0) continue; // every member went with the group
    next[key] =
      liveMembers.length === meta.members.length ? meta : { ...meta, members: liveMembers };
  }
  const current = scene.semanticGroups;
  const keysChanged = Object.keys(next).length !== Object.keys(current).length;
  const valuesChanged = Object.keys(current).some(
    (k) => next[k] !== undefined && next[k] !== current[k]
  );
  if (!keysChanged && !valuesChanged) return scene;
  return {
    ...scene,
    ...(Object.keys(next).length > 0 ? { semanticGroups: next } : { semanticGroups: undefined }),
  };
}
