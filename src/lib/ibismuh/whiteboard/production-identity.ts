// WB-01 — THE WHITEBOARD PRODUCTION IDENTITY: the versioned, content-
// sensitive integrity digest the asset-manifest fingerprint alone cannot
// provide (the WB-01 spec §2.6 + §8).
//
// WHY: the existing asset-manifest hash (quality-profile.ts) fingerprints
// asset IDS + ROUNDED PATH LENGTHS — an FNV-1a 32-bit stamp over a length
// multiset. A geometry edit that keeps every path's length (a moved
// vertex, a reordered command sequence, a changed curve's control point)
// leaves it untouched, and 32 bits collide far below production scale.
// The production identity hashes the CONTENT (full path `d` strings,
// transforms, draw order, scene configuration, camera, narration, hand
// artwork, output shape, renderer identity) under SHA-256 — so "same
// fingerprint" means "same bytes that matter", and any meaningful change
// invalidates the artifact identity (spec §8.2).
//
// THE CANONICALIZATION LAW (spec §8.1): hashing JSON only means something
// when the serialization is canonical — deterministic key ordering,
// preserved array ordering, non-finite numbers REJECTED (never silently
// stringified), optional/undefined fields skipped, volatile state excluded
// BY THE CALLER (the project schema carries no timestamps; the doc's `rev`
// and any UI-transient state live OUTSIDE the hashed payload). A schema/
// fingerprint version stamps every digest so the meaning can never drift
// silently (a v1 hash is never compared to a v2 hash).
//
// THE BACKWARD-COMPATIBILITY LAW (spec §8.3): the existing
// `assetManifestHash` keeps its exact meaning and stays on the quality
// record — existing receipts and their comparability are preserved. The
// production identity rides BESIDE it, not instead of it.
//
// PURE + dependency-light: node:crypto's SHA-256 only (the house crypto
// utility's digest — sha256Hex in crypto.ts — is the at-rest/token hash;
// this module owns the canonical-serialization digest so the canonical law
// and the hash travel together).

import { createHash } from "node:crypto";

import { resolveWhiteboardProductionConfig, type ResolvedWhiteboardProductionConfig } from "./production-config";
import type { RegisteredInkIdentityRow } from "./registered-ink";
import { WB_QUALITY_POLICY_VERSION, WB_TIMING_LAW_VERSION, WB_HAND_LIBRARY_VERSION, WB_CAMERA_POLICY_VERSION } from "./quality-profile";
import type { WhiteboardProject } from "./storyboard";

/** The fingerprint version — bump when the hashed payload's MEANING
 *  changes (a new input, a changed canonicalization rule). */
export const WB_PRODUCTION_FINGERPRINT_VERSION = 1;

/** The renderer identity stamp: the versioned identity of the execution
 *  stack whose output this digest binds (spec §8.2's renderer/evaluator
 *  version). Composed from the pinned sub-law versions the engine already
 *  carries — a frame-moving change in ANY layer moves the identity, hence
 *  every production hash. */
export function whiteboardRendererIdentity(): string {
  return [
    "whiteboard-render",
    `wbq:${WB_QUALITY_POLICY_VERSION}`,
    `timing:${WB_TIMING_LAW_VERSION}`,
    `hand:${WB_HAND_LIBRARY_VERSION}`,
    `camera:${WB_CAMERA_POLICY_VERSION}`,
    `fp:${WB_PRODUCTION_FINGERPRINT_VERSION}`,
  ].join("|");
}

// ---------------------------------------------------------------------------
// Canonical serialization (spec §8.1).
// ---------------------------------------------------------------------------

export class NonCanonicalValueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NonCanonicalValueError";
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/** Serialize a JSON-shaped value CANONICALLY:
 *  - object keys sort lexically (deterministic across insertion orders);
 *  - array order is preserved (arrays are ORDERED data);
 *  - `undefined` properties are omitted (optional fields);
 *  - numbers must be finite — NaN/±Infinity REJECT (a non-finite number
 *    has no canonical JSON form; serializing one would hide a bug);
 *  - strings/booleans/null/numbers serialize as JSON.
 *  Objects with prototypes (class instances, Maps, Dates) REJECT — the
 *  hashed payloads are plain data (spec §8.1: no assumed representations).
 *  PURE — never mutates the input. */
export function canonicalSerialize(value: unknown): string {
  const out = new StringBuilder();
  canonicalWrite(value, out);
  return out.toString();
}

class StringBuilder {
  private parts: string[] = [];
  push(s: string): void {
    this.parts.push(s);
  }
  toString(): string {
    return this.parts.join("");
  }
}

function canonicalWrite(value: unknown, out: StringBuilder): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new NonCanonicalValueError(`non-finite number ${String(value)} has no canonical form`);
    }
    out.push(jsonNumber(value));
    return;
  }
  if (value === null) {
    out.push("null");
    return;
  }
  if (typeof value === "string") {
    out.push(JSON.stringify(value));
    return;
  }
  if (typeof value === "boolean") {
    out.push(value ? "true" : "false");
    return;
  }
  if (Array.isArray(value)) {
    out.push("[");
    for (let i = 0; i < value.length; i++) {
      if (i > 0) out.push(",");
      canonicalWrite(value[i], out);
    }
    out.push("]");
    return;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort();
    out.push("{");
    for (let i = 0; i < keys.length; i++) {
      if (i > 0) out.push(",");
      out.push(JSON.stringify(keys[i]));
      out.push(":");
      canonicalWrite(value[keys[i]], out);
    }
    out.push("}");
    return;
  }
  throw new NonCanonicalValueError(
    `value of type ${typeof value} (${value === undefined ? "undefined" : (value as object)?.constructor?.name ?? "unknown"}) has no canonical JSON form`
  );
}

/** JSON number writer with a canonical bent: integral values print without
 *  a decimal tail; everything else rides JSON's own round-trip law. */
function jsonNumber(n: number): string {
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  return JSON.stringify(n);
}

/** SHA-256 over the canonical serialization — the digest every production
 *  identity input rides. PURE (the hash of the VALUE, not the object). */
export function sha256HexCanonical(value: unknown): string {
  return createHash("sha256").update(canonicalSerialize(value), "utf8").digest("hex");
}

// ---------------------------------------------------------------------------
// The asset content digest (spec §8.2 — geometry sensitivity).
// ---------------------------------------------------------------------------

/** One asset's verified content for the digest: its id, its FULL path `d`
 *  strings in document order (any command change moves the digest — the
 *  equal-length-defeat the asset-manifest hash cannot pass), and its
 *  placement transforms per scene ride the PROJECT hash, not here.
 *  WB-03A — a registered-ink asset additionally binds its FULL
 *  registered-ink document (source artwork hash + masks + guides + the
 *  renderer version): any artwork, mask or guide change invalidates the
 *  asset content digest — and with it the production hash (spec §13).
 *  ABSENT = a direct-stroke asset, byte-identical rows (the additive
 *  law). */
export interface WhiteboardAssetContentRow {
  assetId: string;
  /** Full `d` attribute strings, document order. For a registered-ink
   *  asset these are the GUIDE path data (the drawable unit law — the
   *  artwork is revealed, not stroked). */
  paths: ReadonlyArray<{ pathId: string; d: string }>;
  /** WB-03A — the registered-ink identity row when the asset carries the
   *  document (registered-ink.ts's registeredInkIdentityRow). */
  registeredInk?: RegisteredInkIdentityRow;
}

/** The asset-content hash: SHA-256 over the canonical rows — ids sorted
 *  (the manifest's own map-order law), each row's paths in document order
 *  (drawing order is meaningful, spec §8.2). PURE. */
export function whiteboardAssetContentHash(rows: ReadonlyArray<WhiteboardAssetContentRow>): string {
  const sorted = [...rows].sort((a, b) => (a.assetId < b.assetId ? -1 : a.assetId > b.assetId ? 1 : 0));
  return sha256HexCanonical(sorted);
}

// ---------------------------------------------------------------------------
// The production identity (spec §8 + §8.3's construction).
// ---------------------------------------------------------------------------

export interface WhiteboardProductionIdentity {
  fingerprintVersion: number;
  /** SHA-256 over the canonical project (geometry, narration, timing
   *  fields, camera, scene config, hand — the full creative payload). */
  projectContentHash: string;
  /** SHA-256 over the canonical RESOLVED production configuration (the
   *  same resolver the render admission ran — configuration changes move
   *  the identity, spec §8.2). */
  resolvedConfigurationHash: string;
  /** SHA-256 over the referenced assets' full path content + draw order
   *  (the geometry-sensitive digest — spec §8.2). */
  assetContentHash: string;
  /** The renderer identity stamp (whiteboardRendererIdentity). */
  rendererIdentity: string;
  /** SHA-256 over the narration audio content when real VO rode the
   *  render (the caller hashes the WAV bytes); absent = silent render. */
  audioContentHash?: string;
  output: { width: number; height: number; fps: number };
}

/** The composite production hash: SHA-256 over the canonical identity
 *  itself (spec §8.3's construction) — ONE digest a receipt can cite and
 *  a re-run can verify. */
export function whiteboardProductionHash(identity: WhiteboardProductionIdentity): string {
  return sha256HexCanonical(identity);
}

/** Compute the production identity for one render. PURE + deterministic:
 *  same project/assets/config → byte-identical identity (the battery
 *  pins it). The resolved config rides in as the admission's OWN
 *  resolution (the identity binds the config that actually ran — never a
 *  second resolution that could diverge). */
export function computeWhiteboardProductionIdentity(input: {
  project: WhiteboardProject;
  resolvedConfig: ResolvedWhiteboardProductionConfig;
  assetRows: ReadonlyArray<WhiteboardAssetContentRow>;
  rendererIdentity?: string;
  audioContentHash?: string;
}): WhiteboardProductionIdentity {
  const { project, resolvedConfig, assetRows } = input;
  const rendererIdentity = input.rendererIdentity ?? whiteboardRendererIdentity();
  return {
    fingerprintVersion: WB_PRODUCTION_FINGERPRINT_VERSION,
    projectContentHash: sha256HexCanonical(project),
    resolvedConfigurationHash: sha256HexCanonical(resolvedConfig),
    assetContentHash: whiteboardAssetContentHash(assetRows),
    rendererIdentity,
    ...(input.audioContentHash !== undefined ? { audioContentHash: input.audioContentHash } : {}),
    output: { width: project.width, height: project.height, fps: project.fps },
  };
}

/** Convenience: resolve + admit + compute in one pure step (boundaries
 *  that already resolved pass their own config — never re-resolve). */
export function computeWhiteboardProductionIdentityForProject(input: {
  project: WhiteboardProject;
  assetRows: ReadonlyArray<WhiteboardAssetContentRow>;
  rendererIdentity?: string;
  audioContentHash?: string;
  resolvedConfig?: ResolvedWhiteboardProductionConfig;
}): { identity: WhiteboardProductionIdentity; productionHash: string; config: ResolvedWhiteboardProductionConfig } {
  const config = input.resolvedConfig ?? resolveWhiteboardProductionConfig(input.project);
  const identity = computeWhiteboardProductionIdentity({
    project: input.project,
    resolvedConfig: config,
    assetRows: input.assetRows,
    ...(input.rendererIdentity !== undefined ? { rendererIdentity: input.rendererIdentity } : {}),
    ...(input.audioContentHash !== undefined ? { audioContentHash: input.audioContentHash } : {}),
  });
  return { identity, productionHash: whiteboardProductionHash(identity), config };
}
