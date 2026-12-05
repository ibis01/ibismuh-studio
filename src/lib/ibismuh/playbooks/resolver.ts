// WB-PLAYBOOKS Phase One — the deterministic resolution engine.
//
// PURE: no fs, no clock, no randomness, no I/O. The same (project
// revision, playbook id+version, adapter version, apply scope, creator
// overrides) always produces the same proposed project AND the same
// resolution hash; applying the same playbook twice progressively alters
// nothing (the idempotence law — a second resolution of its own output
// proposes zero changes).
//
// PRECEDENCE (the directive's §6 — highest first):
//   1. Engine safety invariants (WB budgets, validator vocabulary; the
//      hand-scale clamp) — never overridden by creator or playbook.
//   2. Explicit creator-authored values (origin "authored").
//   3. Explicit creator overrides of playbook settings (an override IS an
//      authored write — it lands with origin "authored" and is echoed).
//   4. Playbook defaults (origin "playbook_default").
//   5. Existing lane defaults (origin "system_default").
//
// OWNERSHIP: a field's current origin decides whether a playbook default
// may land on it. Explicit provenance (the doc's meta map) wins; without
// meta (a legacy project) the profile laws' own heuristics derive a
// conservative origin and every ambiguous value rides "unknown_legacy"
// and is PRESERVED — the resolver never infers that a value is an unused
// default merely because it matches an old profile (§5.2).
//
// The resolver NEVER writes: callers persist `proposed` + `meta` through
// the EXISTING save path (PUT /api/videos/[id]/whiteboard), which keeps
// one write authority, one validator, one revision law.

import { canonicalStringify, sha256Hex } from "../canonical";
import type { WhiteboardProject, WhiteboardSurface } from "../whiteboard/storyboard";
import { WB_DEFAULT_SCENE_BACKGROUND } from "../whiteboard/profiles";
import type {
  PlaybookApplyScope,
  PlaybookConflict,
  PlaybookFieldChange,
  PlaybookPreservation,
  PlaybookRecord,
  PlaybookResolution,
  PlaybookOverrides,
  ProvenanceOrigin,
  ResolvePlaybookInput,
} from "./contract";
import { resolvePlaybookRecord } from "./registry";
import {
  ADAPTER_VERSION,
  adaptPlaybookForWhiteboard,
  validateWhiteboardOverride,
  WHITEBOARD_OVERRIDE_PATHS,
  type WhiteboardOverridePath,
} from "./adapter-whiteboard";
import type { WhiteboardProvenanceMap } from "./provenance";

// ---------------------------------------------------------------------------
// Origin derivation — explicit meta first, conservative heuristics second.
// ---------------------------------------------------------------------------

/** The per-scene project-level knob paths the resolver owns. */
type ProjectKnobPath = "profile" | "hand.style" | "hand.scale" | "sfxOn";

type SceneKnobPath = "background" | "accent" | "surface" | "board";

/** Derive the current origin of a project-level knob. */
function originOfProjectKnob(
  path: ProjectKnobPath,
  project: WhiteboardProject,
  provenance: WhiteboardProvenanceMap | undefined
): ProvenanceOrigin {
  const explicit = provenance?.[path];
  if (explicit) return explicit;
  switch (path) {
    case "profile":
      return project.profile !== undefined ? "unknown_legacy" : "system_default";
    case "hand.style":
    case "hand.scale":
      // Profile-owned knobs: a profile stamp means the current values came
      // from SOMEWHERE (profile apply or deliberate edit) — ambiguous.
      return project.profile !== undefined ? "unknown_legacy" : "system_default";
    case "sfxOn":
      // sfxOn === true is a deliberate-looking state; absent/false is the
      // house off-default.
      return project.sfxOn === true ? "unknown_legacy" : "system_default";
  }
}

/** Derive the current origin of a scene-level knob (per scene). */
function originOfSceneKnob(
  path: SceneKnobPath,
  scene: WhiteboardProject["scenes"][number],
  provenance: WhiteboardProvenanceMap | undefined
): ProvenanceOrigin {
  const explicit = provenance?.[`scenes.${scene.id}.${path}`];
  if (explicit) return explicit;
  switch (path) {
    case "background":
      // The house default white counts as un-authored (the profiles law);
      // anything else on a legacy project is ambiguous.
      return scene.background === WB_DEFAULT_SCENE_BACKGROUND ? "system_default" : "unknown_legacy";
    case "accent":
    case "surface":
      return scene[path] !== undefined ? "unknown_legacy" : "system_default";
    case "board":
      return scene.board !== undefined ? "unknown_legacy" : "system_default";
  }
}

// ---------------------------------------------------------------------------
// The engine-safety clamp (precedence tier 1).
// ---------------------------------------------------------------------------

const HAND_SCALE_MIN = 0.5;
const HAND_SCALE_MAX = 3;

function clampHandScale(scale: number): { value: number; clamped: boolean } {
  if (scale >= HAND_SCALE_MIN && scale <= HAND_SCALE_MAX) return { value: scale, clamped: false };
  return {
    value: Math.min(HAND_SCALE_MAX, Math.max(HAND_SCALE_MIN, scale)),
    clamped: true,
  };
}

// ---------------------------------------------------------------------------
// Helpers.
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
  code: PlaybookResolution["code"],
  message: string
): PlaybookResolution {
  return { ok: false, code, message };
}

// ---------------------------------------------------------------------------
// The resolver.
// ---------------------------------------------------------------------------

export function resolvePlaybook(input: ResolvePlaybookInput): PlaybookResolution {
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
  const adapted = adaptPlaybookForWhiteboard(record);
  if (!adapted.ok) {
    return {
      ok: false,
      code: "unsupported_lane",
      message: `The whiteboard adapter refuses playbook "${record.id}": ${adapted.errors
        .map((e) => `${e.path} — ${e.reason}`)
        .join("; ")}`,
    };
  }
  const proposal = adapted.proposal;

  // 3. Scope validation.
  const scope: PlaybookApplyScope = input.applyScope;
  let scopedSceneIds: Set<string>;
  if (scope === "selected-scenes") {
    const ids = input.sceneIds ?? [];
    if (ids.length === 0) {
      return failure("invalid_scope", "Selected-scenes scope requires at least one scene id.");
    }
    const unknown = ids.filter((id) => !input.project.scenes.some((s) => s.id === id));
    if (unknown.length > 0) {
      return failure(
        "invalid_scope",
        `Selected-scene scope names scenes this project does not carry: ${unknown.join(", ")}.`
      );
    }
    scopedSceneIds = new Set(ids);
    warnings.push(
      "Selected-scenes scope applies per-scene settings only — project-level settings (hand, sfx, profile binding) are skipped and reported."
    );
  } else {
    scopedSceneIds = new Set(input.project.scenes.map((s) => s.id));
  }
  if (scope === "all-scenes") {
    warnings.push(
      "All-scenes scope restyles ambiguous legacy values across every scene (author-authored values still stay preserved). This is the explicit broad-restyle path."
    );
  }

  // 4. Creator overrides — validated against the adapter's vocabulary;
  //    an invalid override is a typed failure (never silently dropped).
  const overrides: PlaybookOverrides = {};
  const overrideErrors: string[] = [];
  for (const [path, raw] of Object.entries(input.overrides ?? {})) {
    if (!(WHITEBOARD_OVERRIDE_PATHS as readonly string[]).includes(path)) {
      overrideErrors.push(`"${path}" is not an overridable whiteboard setting (${WHITEBOARD_OVERRIDE_PATHS.join(", ")}).`);
      continue;
    }
    const v = validateWhiteboardOverride(path as WhiteboardOverridePath, raw);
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

  const nextProject: WhiteboardProject = {
    ...input.project,
    scenes: input.project.scenes.map((s) => ({ ...s })),
  };

  // --- 5a/5b. Project-level knobs (profile binding + hand + sfx) ---
  const projectLevelAllowed = scope !== "selected-scenes";
  const targetProfile = proposal.profileId;
  const profileOrigin = originOfProjectKnob("profile", input.project, input.provenance);
  if (projectLevelAllowed) {
    // The profile binding (hard constraint) — project-level, so it rides
    // the same scope gate as hand/sfx (a scene-scoped apply must not
    // restamp the project-wide profile).
    if (input.project.profile !== undefined && input.project.profile !== targetProfile) {
      const hc = record.settings.hardConstraints.find((h) => h.path === "profile");
      conflicts.push({
        path: "profile",
        reason: `This project already carries the "${input.project.profile}" profile stamp; "${record.direction.name}" is bound to "${targetProfile}".`,
        corrective: hc?.corrective ?? "Revert the profile stamp before applying this direction, or skip the playbook.",
      });
    } else {
      if (input.project.profile === targetProfile) {
        enforced.push({
          path: "profile",
          value: targetProfile,
          reason: "Already satisfied — the project rides the bound profile.",
        });
      } else {
        recordChange(sink, "profile", input.project.profile, targetProfile, "playbook_default");
        enforced.push({
          path: "profile",
          value: targetProfile,
          reason: "The direction's profile binding applied (the project carried no profile stamp).",
        });
        nextProject.profile = targetProfile;
      }
    }

    // hand.style
    const overrideStyle = overrides["hand.style"];
    const currentStyleOrigin = originOfProjectKnob("hand.style", input.project, input.provenance);
    if (overrideStyle !== undefined) {
      recordChange(sink, "hand.style", input.project.hand.style, overrideStyle, "authored");
      nextProject.hand = { ...nextProject.hand, style: overrideStyle as typeof nextProject.hand.style };
    } else if (proposal.hand?.style !== undefined) {
      const mayApply =
        scope === "all-scenes"
          ? currentStyleOrigin !== "authored"
          : currentStyleOrigin === "system_default" || currentStyleOrigin === "playbook_default";
      if (mayApply) {
        recordChange(sink, "hand.style", input.project.hand.style, proposal.hand.style, "playbook_default");
        nextProject.hand = { ...nextProject.hand, style: proposal.hand.style };
      } else {
        recordPreservation(sink, "hand.style", input.project.hand.style, currentStyleOrigin);
      }
    }

    // hand.scale — the engine-safety clamp rides FIRST (tier 1).
    const overrideScale = overrides["hand.scale"];
    const currentScaleOrigin = originOfProjectKnob("hand.scale", input.project, input.provenance);
    const desiredScale = (overrideScale ?? proposal.hand?.scale) as number | undefined;
    if (desiredScale !== undefined) {
      const clamp = clampHandScale(desiredScale);
      if (clamp.clamped) {
        warnings.push(
          `hand.scale ${desiredScale} is outside the engine's safe band [${HAND_SCALE_MIN}, ${HAND_SCALE_MAX}] — the engine clamp applies (${clamp.value}).`
        );
      }
      if (overrideScale !== undefined) {
        recordChange(sink, "hand.scale", input.project.hand.scale, clamp.value, clamp.clamped ? "system_clamped" : "authored");
        nextProject.hand = { ...nextProject.hand, scale: clamp.value };
      } else {
        const mayApply =
          scope === "all-scenes"
            ? currentScaleOrigin !== "authored"
            : currentScaleOrigin === "system_default" || currentScaleOrigin === "playbook_default";
        if (mayApply) {
          recordChange(
            sink,
            "hand.scale",
            input.project.hand.scale,
            clamp.value,
            clamp.clamped ? "system_clamped" : "playbook_default"
          );
          nextProject.hand = { ...nextProject.hand, scale: clamp.value };
        } else {
          recordPreservation(sink, "hand.scale", input.project.hand.scale, currentScaleOrigin);
        }
      }
    }

    // sfxOn
    const overrideSfx = overrides["sfxOn"];
    const sfxOrigin = originOfProjectKnob("sfxOn", input.project, input.provenance);
    if (overrideSfx !== undefined) {
      recordChange(sink, "sfxOn", input.project.sfxOn ?? false, overrideSfx, "authored");
      if (overrideSfx) nextProject.sfxOn = true;
      else delete nextProject.sfxOn;
    } else if (proposal.sfxOn !== undefined) {
      const currentOn = input.project.sfxOn === true;
      const mayApply =
        scope === "all-scenes"
          ? sfxOrigin !== "authored"
          : sfxOrigin === "system_default" || sfxOrigin === "playbook_default";
      if (mayApply) {
        recordChange(sink, "sfxOn", currentOn, proposal.sfxOn, "playbook_default");
        if (proposal.sfxOn) nextProject.sfxOn = true;
        else delete nextProject.sfxOn;
      } else {
        recordPreservation(sink, "sfxOn", currentOn, sfxOrigin);
      }
    }
  } else {
    for (const p of ["hand.style", "hand.scale", "sfxOn"] as const) {
      if (p === "hand.style") recordPreservation(sink, "hand.style", input.project.hand.style, originOfProjectKnob("hand.style", input.project, input.provenance));
      if (p === "hand.scale") recordPreservation(sink, "hand.scale", input.project.hand.scale, originOfProjectKnob("hand.scale", input.project, input.provenance));
      if (p === "sfxOn") recordPreservation(sink, "sfxOn", input.project.sfxOn === true, originOfProjectKnob("sfxOn", input.project, input.provenance));
    }
    recordPreservation(sink, "profile", input.project.profile, profileOrigin);
  }

  // --- 5c. Scene-level defaults ---
  const d = proposal.sceneDefaults;
  const overrideAccent = overrides["scene.accent"];
  const overrideSurface = overrides["scene.surface"];
  const overrideBackground = overrides["scene.background"];
  const overrideBoardMode = overrides["scene.board.mode"];
  const overrideBoardExit = overrides["scene.board.exit"];

  for (let sceneIndex = 0; sceneIndex < nextProject.scenes.length; sceneIndex++) {
    const scene = nextProject.scenes[sceneIndex];
    const original = input.project.scenes.find((s) => s.id === scene.id) ?? scene;
    const inScope = sceneScopeAllows(scene.id);
    if (!inScope) continue;

    // background (the profiles law: the house default counts un-authored)
    const bgOrigin = originOfSceneKnob("background", original, input.provenance);
    if (overrideBackground !== undefined) {
      recordChange(sink, `scenes.${scene.id}.background`, original.background, overrideBackground, "authored");
      scene.background = overrideBackground as typeof scene.background;
    } else if (d.background !== undefined) {
      const bgAuthored = original.background !== WB_DEFAULT_SCENE_BACKGROUND;
      const mayApply =
        scope === "all-scenes"
          ? bgOrigin !== "authored"
          : !bgAuthored && (bgOrigin === "system_default" || bgOrigin === "playbook_default");
      if (mayApply) {
        recordChange(sink, `scenes.${scene.id}.background`, original.background, d.background, "playbook_default");
        scene.background = d.background;
      } else {
        recordPreservation(sink, `scenes.${scene.id}.background`, original.background, bgOrigin);
      }
    }

    // accent (stamps accent-less scenes only — the profiles law)
    const accentOrigin = originOfSceneKnob("accent", original, input.provenance);
    if (overrideAccent !== undefined) {
      recordChange(sink, `scenes.${scene.id}.accent`, original.accent, overrideAccent, "authored");
      scene.accent = overrideAccent as string;
    } else if (d.accent !== undefined) {
      const mayApply =
        scope === "all-scenes"
          ? accentOrigin !== "authored"
          : original.accent === undefined && (accentOrigin === "system_default" || accentOrigin === "playbook_default");
      if (mayApply) {
        recordChange(sink, `scenes.${scene.id}.accent`, original.accent, d.accent, "playbook_default");
        scene.accent = d.accent;
      } else if (original.accent !== undefined) {
        recordPreservation(sink, `scenes.${scene.id}.accent`, original.accent, accentOrigin);
      }
    }

    // surface (stamps surface-less scenes with no deliberate background —
    // the profiles law; when a scene already carries an authored paper the
    // register never overwrites it)
    const surfaceOrigin = originOfSceneKnob("surface", original, input.provenance);
    if (overrideSurface !== undefined) {
      recordChange(sink, `scenes.${scene.id}.surface`, original.surface, overrideSurface, "authored");
      scene.surface = overrideSurface as WhiteboardSurface;
    } else if (d.surface !== undefined) {
      const bgAuthored = original.background !== WB_DEFAULT_SCENE_BACKGROUND;
      const mayApply =
        scope === "all-scenes"
          ? surfaceOrigin !== "authored"
          : original.surface === undefined && !bgAuthored && (surfaceOrigin === "system_default" || surfaceOrigin === "playbook_default");
      if (mayApply) {
        recordChange(sink, `scenes.${scene.id}.surface`, original.surface, d.surface, "playbook_default");
        scene.surface = d.surface;
      } else if (original.surface !== undefined) {
        recordPreservation(sink, `scenes.${scene.id}.surface`, original.surface, surfaceOrigin);
      }
    }

    // board policy (defaults board-less scenes only — the profiles law;
    // an explicit board policy is an authored choice). W6 parity gates:
    // the engine consumes exits EXCLUSIVELY on carried ink (clean boards
    // take no exit — dead data the validator refuses), and the FIRST scene
    // has no board to carry (continuous lands from scene 2 onward only).
    const boardOrigin = originOfSceneKnob("board", original, input.provenance);
    const overrideBoard = overrideBoardMode !== undefined || overrideBoardExit !== undefined;
    if (overrideBoard) {
      // The override combination must be expressible in the engine law.
      const overrideMode = overrideBoardMode ?? original.board?.mode;
      if (overrideBoardExit !== undefined && overrideMode !== "continuous") {
        return failure(
          "invalid_scope",
          `Board exit overrides require mode "continuous" — the engine consumes exits exclusively on carried ink (clean boards take no exit; the W6 validator law refuses it).`
        );
      }
      const firstSceneContinuous = overrideMode === "continuous" && sceneIndex === 0;
      if (firstSceneContinuous) {
        warnings.push(
          `Scene "${scene.id}" is the FIRST scene — it has no previous board to carry, so the continuous stamp does not land there (the W6 validator law).`
        );
        recordPreservation(sink, `scenes.${scene.id}.board`, original.board, boardOrigin);
      } else {
        const merged = {
          ...(original.board ?? {}),
          ...(overrideBoardMode !== undefined ? { mode: overrideBoardMode } : {}),
          ...(overrideBoardExit !== undefined ? { exit: overrideBoardExit } : {}),
        };
        recordChange(sink, `scenes.${scene.id}.board`, original.board, merged, "authored");
        scene.board = merged as typeof scene.board;
      }
    } else if (d.boardMode !== undefined) {
      if (original.board !== undefined) {
        recordPreservation(sink, `scenes.${scene.id}.board`, original.board, boardOrigin);
      } else if (d.boardMode === "continuous" && sceneIndex === 0) {
        recordPreservation(sink, `scenes.${scene.id}.board`, original.board, boardOrigin);
      } else if (d.boardMode === "clean") {
        const to = { mode: d.boardMode };
        recordChange(sink, `scenes.${scene.id}.board`, original.board, to, "playbook_default");
        scene.board = to as typeof scene.board;
      } else {
        const to = { mode: d.boardMode, ...(d.boardExit !== undefined ? { exit: d.boardExit } : {}) };
        recordChange(sink, `scenes.${scene.id}.board`, original.board, to, "playbook_default");
        scene.board = to as typeof scene.board;
      }
    }
  }

  // 6. Advisory + unsupported echo (honest visibility; never applied).
  const advisory = record.settings.advisory.map((a) => ({ ...a }));
  const unsupported = record.settings.unsupported.map((u) => ({ ...u }));

  // 7. Determinism — the resolution hash over the full identity + output.
  const hashInput = {
    playbookId: record.id,
    playbookVersion: record.version,
    adapterVersion: ADAPTER_VERSION,
    applyScope: scope,
    sceneIds: scope === "selected-scenes" ? [...scopedSceneIds].sort() : undefined,
    overrides: Object.keys(overrides).length > 0 ? overrides : undefined,
    proposed: nextProject,
    conflicts,
  };
  const resolutionHash = `wbres1-${sha256Hex(canonicalStringify(hashInput))}`;

  // 8. The meta the apply should persist (appliedAt stamped at apply time).
  const meta = {
    playbook: {
      id: record.id,
      version: record.version,
      scope,
      ...(scope === "selected-scenes" ? { sceneIds: [...scopedSceneIds].sort() } : {}),
      resolutionHash,
      adapterVersion: ADAPTER_VERSION,
    },
    provenance: sink.provenance,
  };

  return {
    ok: true,
    code: "resolved",
    playbook: { id: record.id, version: record.version, name: record.direction.name },
    proposed: nextProject,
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

// Re-export for API-route convenience (the route module composes these).
export { ADAPTER_VERSION };
