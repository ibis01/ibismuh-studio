// WB-PLAYBOOKS Phase Six — the ROW-LEVEL resolution twin (compositor
// family + slides).
//
// The row twin of resolver-graphics2d.ts: a deterministic resolution
// engine over the Video row's compositor settings, wired to the SAME
// registry, the SAME provenance vocabulary and the SAME transaction laws
// (the directive's §6/§10.5/§11) that the doc resolvers obey.
//
// PURE: no fs, no clock, no randomness, no I/O. The same (row slice,
// playbook id+version, adapter version, apply scope, creator overrides)
// always produces the same proposed patch AND the same resolution hash;
// applying the same playbook twice progressively alters nothing (the
// idempotence law — a second resolution of its own output proposes zero
// changes).
//
// PRECEDENCE (identical to the doc resolvers', adapted to row knobs):
//   1. Engine safety invariants — the catalogs (motion.ts, transitions.ts,
//      MUSIC_MOODS, audiomix.ts) are the wall; nothing outside them lands.
//   2. Explicit creator-authored values (origin "authored" in the receipt
//      provenance).
//   3. Explicit creator overrides of playbook settings (an override IS an
//      authored write — it lands with origin "authored" and is echoed).
//   4. Playbook defaults (origin "playbook_default").
//   5. Existing lane defaults (origin "system_default"; on the row a NULL
//      column IS the lane default — "null = follow Settings/defaults" is
//      the house semantics every consumer reads).
//
// OWNERSHIP: a knob's current origin decides whether a playbook default
// may land on it. Explicit provenance (the receipt's meta map) wins;
// without a receipt (a legacy row) the derivation is conservative: a NULL
// column rides "system_default" (un-authored by construction — the row
// semantics), a PRESENT column rides "unknown_legacy" and is PRESERVED
// under the safe scopes. The resolver never infers that a stamped value
// is an unused default merely because it matches a house value (§5.2).
//
// THE HARD CONSTRAINT: a record's hard-constraint knob (the direction's
// signature setting) is policy-class "hard" — a row that already carries a
// DIFFERENT value on that knob conflicts (with the record's own corrective
// action) under EVERY scope. Clearing the knob (a null PATCH, the house
// "back to defaults" semantics) unblocks the direction.
//
// SCOPE NOTE (honest): the compositor/slides settings are PROJECT-WIDE —
// the rows carry no per-scene playbook knobs, so the selected-scenes scope
// is invalid for this resolver (typed invalid_scope, never a silent
// project-wide apply).
//
// The resolver NEVER writes: callers persist `proposed` through the
// EXISTING PATCH /api/videos/[id] catalog gates (one row write authority,
// one validator, one gate law) — exactly the seam the adapter header
// declared. The apply re-verifies the hash against a fresh resolution of
// the CURRENT row before anything lands.

import { canonicalStringify, sha256Hex } from "../canonical";
import type {
  PlaybookApplyScope,
  PlaybookConflict,
  PlaybookFieldChange,
  PlaybookPreservation,
  PlaybookRecord,
  PlaybookOverrides,
  ProvenanceOrigin,
} from "./contract";
import type { WhiteboardDocMeta, WhiteboardProvenanceMap } from "./provenance";
import { resolvePlaybookRecord } from "./registry";
import {
  COMPOSITOR_ADAPTER_VERSION,
  SLIDES_ADAPTER_VERSION,
  COMPOSITOR_LANES,
  COMPOSITOR_PATH_TO_COLUMN,
  SLIDES_PATH_TO_COLUMN,
  adaptPlaybookForCompositor,
  adaptPlaybookForSlides,
  validateCompositorOverride,
  validateSlidesOverride,
  type CompositorRowField,
} from "./adapter-compositor";

// ---------------------------------------------------------------------------
// The resolution contract — the row-typed twin. Every bucket (changes /
// preserved / conflicts / unsupported / advisory / enforced / overrides /
// warnings) carries the SAME rows the doc resolutions carry; `proposed`
// is the row patch (column → value), never doc bytes.
// ---------------------------------------------------------------------------

export type RowPlaybookLane = "classic" | "story" | "character" | "slides";

/**
 * The lanes a persisted row can seat (the pure twin of the resolve route's
 * seatable derivation): script rows seat classic; slides rows seat slides;
 * story kenburns/stock/animated rows seat story OR character (the
 * deliberate shared pair — the rig channel rides inside the compositor
 * lane). Whiteboard/graphics rows seat NOTHING here (their docs resolve
 * through their own apply paths — the empty list is the readable refusal).
 */
export function seatableRowLanes(format: string, renderMode: string): string[] {
  if (format === "script") return ["classic"];
  if (renderMode === "slides") return ["slides"];
  if (renderMode === "kenburns" || renderMode === "stock" || renderMode === "animated") {
    return ["story", "character"];
  }
  return [];
}

/** The current row settings slice the resolver reads (null = the lane
 *  default — "follow Settings/defaults" is the row semantics). */
export interface RowSettingsSlice {
  motionMode: string | null;
  motionIntensity: number | null;
  motionCurve: string | null;
  motionVary: boolean | null;
  transitionStyle: string | null;
  transitionDuration: number | null;
  musicMood: string | null;
  musicDucking: boolean | null;
  musicDuckingIntensity: string | null;
  /** Slides only — the brand-kit accent (the slides ONE-accent knob). */
  brandAccent?: string | null;
}

export interface RowPlaybookResolution {
  ok: boolean;
  code:
    | "resolved"
    | "unknown_playbook"
    | "unknown_version"
    | "retired"
    | "unsupported_lane"
    | "invalid_scope"
    | "invalid_project"
    | "invalid_record";
  message?: string;
  playbook?: { id: string; version: string; name: string };
  /** The proposed row patch (pure output — the caller persists it through
   *  the EXISTING PATCH gates; the resolver never writes). Only CHANGED
   *  columns appear; absent columns stay untouched. */
  proposed?: Partial<Record<CompositorRowField | "brandAccent", unknown>>;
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
   *  proposed output (sha256 over canonical JSON, wbresr1- prefixed — the
   *  row twin of the doc resolvers' hashes). The apply transaction
   *  re-verifies it. */
  resolutionHash?: string;
  /** The receipt meta the apply should persist alongside the patch
   *  (playbook block + field provenance). The appliedAt timestamp is NOT
   *  set here — the apply stamps it at save time, keeping the resolution
   *  itself pure and clock-free. */
  meta?: WhiteboardDocMeta;
}

/** The resolver's input (the doc resolvers' signature, row-typed). */
export interface ResolveRowPlaybookInput {
  /** The CURRENT row settings slice (already read by the caller). */
  row: RowSettingsSlice;
  playbookId: string;
  playbookVersion: string;
  /** The lane the caller claims for this row (classic | story | character
   *  | slides) — the resolver verifies the row SEATS the lane's adapter. */
  lane: string;
  applyScope: PlaybookApplyScope;
  /** Creator overrides of playbook defaults (explicit authored writes). */
  overrides?: PlaybookOverrides;
  /** The receipt's existing provenance map (absent on legacy rows — every
   *  existing value then rides the conservative derivation). */
  provenance?: WhiteboardProvenanceMap;
}

// ---------------------------------------------------------------------------
// Origin derivation — explicit receipt first, conservative derivation second.
// ---------------------------------------------------------------------------

/** The row columns the resolver owns (compositor + the slides accent). */
const ROW_COLUMNS = [
  "motionMode",
  "motionIntensity",
  "motionCurve",
  "motionVary",
  "transitionStyle",
  "transitionDuration",
  "musicMood",
  "musicDucking",
  "musicDuckingIntensity",
] as const;

function columnToPath(column: CompositorRowField | "brandAccent"): string | null {
  for (const [path, col] of Object.entries({ ...COMPOSITOR_PATH_TO_COLUMN, ...SLIDES_PATH_TO_COLUMN })) {
    if (col === column) return path;
  }
  return null;
}

/** Derive the current origin of one row knob. */
function originOfRowKnob(
  column: CompositorRowField | "brandAccent",
  row: RowSettingsSlice,
  provenance: WhiteboardProvenanceMap | undefined
): ProvenanceOrigin {
  const path = columnToPath(column);
  const explicit = path ? provenance?.[path] : undefined;
  const current = row[column];
  // A NULL cell IS the lane default ("null = follow Settings") — there is
  // no value to preserve, so null ALWAYS rides system_default, even when a
  // receipt stamps an authored CLEAR (clearing is how a creator returns a
  // knob to the house default; a direction may then bind it). Explicit
  // provenance decides only for PRESENT values.
  if (current === null || current === undefined) return "system_default";
  if (explicit) return explicit;
  // Present = SOMEONE chose it (create body, an editor pick, or a playbook
  // stamp) — ambiguous without a receipt, so it is preserved.
  return "unknown_legacy";
}

// ---------------------------------------------------------------------------
// Helpers (the doc resolvers' own shapes, mirrored).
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
  code: RowPlaybookResolution["code"],
  message: string
): RowPlaybookResolution {
  return { ok: false, code, message };
}

// ---------------------------------------------------------------------------
// The resolver.
// ---------------------------------------------------------------------------

export function resolveRowPlaybook(
  input: ResolveRowPlaybookInput
): RowPlaybookResolution {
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

  // 2. The adapter translation — the LANE the caller claims must be one
  //    this resolver serves, and the record must declare it.
  const lane = input.lane;
  const isSlides = lane === "slides";
  const isCompositor = (COMPOSITOR_LANES as readonly string[]).includes(lane);
  if (!isSlides && !isCompositor) {
    return failure(
      "unsupported_lane",
      `Lane "${lane}" has no row-level playbook adapter — the doc lanes (whiteboard, graphics2d) resolve through their own apply paths.`
    );
  }
  if (!record.lanes.includes(lane as RowPlaybookLane)) {
    return failure(
      "unsupported_lane",
      `Playbook "${record.id}" does not declare the ${lane} lane (declares: ${record.lanes.join(", ")}).`
    );
  }
  const adapted = isSlides ? adaptPlaybookForSlides(record) : adaptPlaybookForCompositor(record);
  if (!adapted.ok) {
    return {
      ok: false,
      code: "unsupported_lane",
      message: `The ${lane} adapter refuses playbook "${record.id}": ${adapted.errors
        .map((e) => `${e.path} — ${e.reason}`)
        .join("; ")}`,
    };
  }
  const proposal = adapted.proposal;
  const adapterVersion = isSlides ? SLIDES_ADAPTER_VERSION : COMPOSITOR_ADAPTER_VERSION;

  // 3. Scope validation — the row knobs are PROJECT-WIDE; selected-scenes
  //    has nothing to scope onto (typed refusal, never a silent widening).
  const scope: PlaybookApplyScope = input.applyScope;
  if (scope === "selected-scenes") {
    return failure(
      "invalid_scope",
      "The compositor/slides settings are project-wide row knobs — selected-scenes scope has nothing to scope onto. Use unmodified-only (the safe default) or all-scenes (the explicit broad restyle)."
    );
  }
  if (scope === "all-scenes") {
    warnings.push(
      "All-scenes scope restyles ambiguous legacy row values (creator-authored values still stay preserved). This is the explicit broad-restyle path."
    );
  }

  // 4. Creator overrides — validated against the adapter's vocabulary;
  //    an invalid override is a typed failure (never silently dropped).
  const overridePaths = isSlides
    ? Object.keys(SLIDES_PATH_TO_COLUMN)
    : Object.keys(COMPOSITOR_PATH_TO_COLUMN);
  const overrides: PlaybookOverrides = {};
  const overrideErrors: string[] = [];
  for (const [path, raw] of Object.entries(input.overrides ?? {})) {
    if (!overridePaths.includes(path)) {
      overrideErrors.push(
        `"${path}" is not an overridable ${lane} setting (${overridePaths.join(", ")}).`
      );
      continue;
    }
    const v = isSlides ? validateSlidesOverride(path, raw) : validateCompositorOverride(path, raw);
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
  // column writes they produce live in changes[]).
  const overrideEcho = Object.entries(overrides)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([path, value]) => ({ path, value }));

  // 5. The resolution walk — one knob at a time, precedence-ordered.
  const sink: ChangeSink = {
    changes: [],
    preserved: [],
    provenance: { ...(input.provenance ?? {}) },
  };
  const conflicts: PlaybookConflict[] = [];
  const enforced: { path: string; value: unknown; reason: string }[] = [];
  const proposed: Partial<Record<CompositorRowField | "brandAccent", unknown>> = {};

  const columns: (CompositorRowField | "brandAccent")[] = isSlides
    ? [...ROW_COLUMNS, "brandAccent"]
    : [...ROW_COLUMNS];

  for (const column of columns) {
    const path = columnToPath(column);
    if (!path) continue; // brandAccent on the compositor family — not owned

    const overrideValue = overrides[path];
    const currentValue = input.row[column] ?? null;
    const currentOrigin = originOfRowKnob(column, input.row, input.provenance);
    const defaultValue = proposal[column];

    if (overrideValue !== undefined) {
      // The creator's explicit choice IS an authored write (precedence
      // tier 3) — it lands over every origin. The value is already
      // vocabulary-checked (validate*Override), so the write is the
      // law-checked narrowing, not a guess.
      recordChange(sink, path, currentValue, overrideValue, "authored");
      proposed[column] = overrideValue;
      enforced.push({
        path,
        value: overrideValue,
        reason: "The creator's explicit choice applied (an override is an authored write).",
      });
      continue;
    }

    // The hard-constraint knob: a row that already carries a DIFFERENT
    // value conflicts under EVERY scope (block-with-corrective-action) —
    // the direction IS its signature setting. A matching value is
    // enforced; a NULL row (the lane default) lets the binding land.
    const hc = record.settings.hardConstraints.find((h) => h.path === path);
    if (hc && currentValue !== null && currentValue !== defaultValue) {
      conflicts.push({
        path,
        reason: `This video already carries ${JSON.stringify(currentValue)} on "${path}"; "${record.direction.name}" is bound to ${JSON.stringify(defaultValue)}.`,
        corrective:
          hc.corrective ??
          "Clear the setting (the null pick restores the built-in default) before applying this direction, or skip the playbook.",
      });
      continue;
    }

    if (defaultValue === undefined) continue; // the record binds nothing here

    if (currentValue === defaultValue) {
      enforced.push({
        path,
        value: defaultValue,
        reason: "Already satisfied — the row rides the direction's value.",
      });
      // The value already matches; record the ownership honestly so a
      // re-resolution stays idempotent (no change row, no write).
      if (currentOrigin === "system_default") sink.provenance[path] = "playbook_default";
      continue;
    }

    const mayLand =
      scope === "all-scenes"
        ? currentOrigin !== "authored"
        : currentOrigin === "system_default" || currentOrigin === "playbook_default";
    if (mayLand) {
      recordChange(sink, path, currentValue, defaultValue, "playbook_default");
      proposed[column] = defaultValue;
      if (hc) {
        enforced.push({
          path,
          value: defaultValue,
          reason: "The direction's binding applied (the row carried no pick on the bound knob).",
        });
      }
    } else {
      recordPreservation(sink, path, currentValue, currentOrigin);
    }
  }

  // A conflicted resolution still resolves — it carries NO proposed writes
  // (the caller sees the conflicts and the corrective actions, never a
  // partial apply), but it IS a deterministic identity the apply path can
  // recognize and refuse (the conflicts ride the hash, like the doc twins).
  const conflicted = conflicts.length > 0;

  // 6. Advisory + unsupported echo (honest visibility; never applied).
  const advisory = record.settings.advisory.map((a) => ({ ...a }));
  const unsupported = record.settings.unsupported.map((u) => ({ ...u }));

  // 7. Determinism — the resolution hash over the full identity + output.
  const hashInput = {
    playbookId: record.id,
    playbookVersion: record.version,
    adapterVersion,
    lane,
    applyScope: scope,
    overrides: Object.keys(overrides).length > 0 ? overrides : undefined,
    currentRow: input.row,
    proposed,
    conflicts,
  };
  const resolutionHash = `wbresr1-${sha256Hex(canonicalStringify(hashInput))}`;

  // 8. The receipt meta the apply should persist (appliedAt at apply time).
  const meta: WhiteboardDocMeta = {
    playbook: {
      id: record.id,
      version: record.version,
      scope,
      resolutionHash,
      adapterVersion,
    },
    provenance: sink.provenance,
  };

  return {
    ok: true,
    code: "resolved",
    playbook: { id: record.id, version: record.version, name: record.direction.name },
    proposed: conflicted ? {} : proposed,
    changes: conflicted ? [] : sortChanges(sink.changes),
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
