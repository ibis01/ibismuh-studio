// compiled-stroke-ir.ts — THE COMPILED STROKE IR (Whiteboard lane, M1 of the
// selective internal-redesign program; audit: docs/whiteboard/m0-stroke-architecture-audit-2026-12-11.md).
//
// DrawableIr v1 unified the lane's drawable knowledge at ELEMENT granularity
// (one <path> element = one node). This module compiles the SAME inputs
// (WhiteboardAsset + ExtractedAsset) one level deeper — the level the pen
// actually works at:
//
//   * STROKES are subpaths: a compound `d` compiles to one stroke per `M`
//     (the S67 teleport law, assets.ts:265-270, makes legal assets
//     single-subpath anyway — the compiler is robust to violations and
//     warns instead of trusting them);
//   * ROLES are data, not string matches: the suffix conventions the engine
//     consumes by id matching (`-od` overdraw, `-h` hatch, `-g<i>-<j>` glyph
//     contours, `-ul` underline — timing.ts:422-423, sketch.ts:257,
//     text-draw.ts:346) resolve to a closed StrokeRole enum HERE, once;
//   * BLOCKS give the asset semantic illustration structure (penGroup
//     blocks, per-shape fill blocks with fill-after-outline dependencies,
//     glyph-word and underline blocks, one honest main-block fallback) —
//     the M0 audit's B2 gap, prepared for M3's choreography;
//   * PROVENANCE, determinism and tamper-evidence ride the house contract:
//     canonical serialization (sorted keys, fixed precision), sha256
//     fingerprint, version-first fail-closed parsing — the SAME laws
//     DrawableIr v1 obeys (drawable-ir.ts), one law, two documents.
//
// DESIGN LAW — extend, never duplicate: this module is AROUND the engine,
// not instead of it. It imports nothing but the existing parser/flattener
// (render-kernel/svg via the ./svg shim), the canonical contract, and
// type-only references to the asset types. The timing kernel, the renderer,
// the applier and the planner are UNTOUCHED — nothing in production reads
// this document in M1 (the scheduler keeps re-deriving AssetGeometry until
// an integration case is proven and approved, M0 §6 risk 1).

import { canonicalStringify, sha256Hex } from "../canonical";
import { countPathCommands, pathSegments, totalLength } from "./svg";
import type { ExtractedAsset, WhiteboardAsset } from "./assets";
import { DRAWABLE_IR_CHECKS } from "./drawable-ir";
import type { AssetValidationReport } from "./asset-validate";

// ---------- the contract ----------

export const COMPILED_STROKE_IR_VERSION = 1;

/** The compile law's own version stamp — rides every document. */
export const STROKE_COMPILER_VERSION = "compiled-stroke-ir/1";

/** Where a stroke's geometry comes from. `authored` covers library art;
 *  `traced`/`reconstructed` mirror the asset tags the upload store stamps
 *  (asset-store.ts:236-241); derived/glyph overrides ride the id laws. */
export type StrokeSourceKind =
  | "authored"
  | "derived-sketch"
  | "glyph"
  | "traced"
  | "reconstructed";

export type StrokeRole =
  | "outline" // a stroked line — the pen's bread and butter
  | "fill-region" // filled + unstroked (the DrawableIr role law, refined)
  | "hatch" // a derived `-h` fill layer (sketch.ts hatch suffix)
  | "overdraw" // a derived `-od` retrace (sketch.ts overdraw suffix)
  | "glyph-contour" // a glyph-mode letterform contour (`-g<i>-<j>`, text-draw.ts:346)
  | "underline" // a generated `-ul` underline (text-draw.ts D3)
  | "label"; // a base stroke of an asset whose role is "label"

export type BlockKind = "element" | "fill" | "annotation" | "glyph-word";

export interface CompiledStroke {
  /** Stable stroke id: the element id when single-subpath, `<id>#<sub>` when
   *  compiled from a compound element. The element keeps its own id — the
   *  event-grammar address (eventClaimKey `key::pathId`, timing.ts:380-392)
   *  rides sourcePathId, never this composite. */
  id: string;
  /** The drawable element the stroke came from — the ONLY address the
   *  existing scheduler/applier grammar knows. */
  sourcePathId: string;
  /** 0 for single-subpath elements; the M-command index for compound ones. */
  subpathIndex: number;
  /** Ordered, flattened geometry — THE pen path. */
  points: { x: number; y: number }[];
  /** Authored point order is truth; `reversePaths` rides registration
   *  (applyReversePaths) upstream, so `reversed` here means the compiled
   *  points walk the element's tail first. */
  direction: "forward" | "reversed";
  /** True when the subpath closed (Z). */
  closed: boolean;
  /** Measured arc length (the scheduler pays for this anyway). */
  length: number;
  bbox: { x: number; y: number; w: number; h: number };
  /** Expanded command count of the ELEMENT (the E1 budget unit); a compiled
   *  compound element's split strokes share the element count. */
  commands: number;
  /** Pen-down anchor (first flattened point) — hand travel. */
  start: { x: number; y: number };
  /** Pen-up anchor (last flattened point). */
  end: { x: number; y: number };
  role: StrokeRole;
  source: StrokeSourceKind;
  /** Parent block id (see CompiledBlock). */
  blockId: string;
  /** Pen attributes, verbatim from extraction. */
  pen: { stroke?: string; strokeWidth?: number; linecap?: string; fill?: string };
  /** Index into the resolved global draw order (see drawOrder). */
  order: number;
}

export interface CompiledBlock {
  /** Stable block id: `blk-main`, `blk-<penGroup>`, `blk-fill-<baseId>`,
   *  `blk-glyph`, `blk-underline`. Deterministic per asset. */
  id: string;
  kind: BlockKind;
  /** Semantic role: the penGroup key for group blocks, else the kind name. */
  role: string;
  /** Member stroke ids in global draw order. */
  strokes: string[];
  /** Union of member stroke bounds. */
  bounds: { x: number; y: number; w: number; h: number };
  /** Block ids this block draws AFTER. For fill blocks: the element blocks
   *  whose bounds contain the fill (the fill-after-outline law carried as
   *  DATA — the same bbox-containment dependency derivation the
   *  reconstruction lane uses). Empty when no element block contains the
   *  fill (honestly dependency-free; the W3 gate flags that case too). */
  dependsOn: string[];
  /** First member's position in the resolved draw order. */
  order: number;
  /** P2B — true ONLY for penGroup-derived element blocks: the group the
   *  asset's author declared IS the authored structure ("one group, one
   *  pen"), and the choreography planner may optimize INSIDE such a block
   *  while never reordering across its boundary. Fill/glyph/underline/
   *  blk-main blocks are ENGINE-derived structure and stay unmarked — the
   *  flag is the IR's authority on what was authored, not a source-kind
   *  guess (the M1 pen-group law reads this, never `source.kind` alone).
   *  Absent = not authored (the additive-absent law: documents compiled
   *  before the flag carry no key and parse unchanged). */
  authored?: boolean;
}

export type CompileWarningCode =
  | "multi-subpath-split" // a compound `d` was split into per-M strokes
  | "rejected-elements" // elements the extractor excluded (the E11/S65 law, surfaced)
  | "incomplete-group-metadata"; // a penGroup names a member the extraction does not contain (the M1 loud-decline law)

export interface CompileWarning {
  code: CompileWarningCode;
  detail: string;
  pathId?: string;
}

export type CompiledSourceKind = "library" | "traced-upload" | "generated" | "reconstructed";

export interface CompiledAssetGeometry {
  version: number;
  assetId: string;
  viewBox: { w: number; h: number };
  strokes: CompiledStroke[];
  blocks: CompiledBlock[];
  /** The resolved global draw order as stroke ids: explicit `drawOrder` pins
   *  0..k-1 (the DrawableIr v1 law, mirrored exactly — derived elements not
   *  listed there follow document order after the explicit block), document
   *  order fills the rest; ties break by element document index then
   *  subpath index. */
  drawOrder: string[];
  source: { kind: CompiledSourceKind; ref?: string; contentHash: string };
  compilerVersion: string;
  /** sha256 over the compile laws actually applied (see COMPILE_LAWS). */
  paramsFingerprint: string;
  /** The W3 gate's receipt, passed through — the IR never re-validates. */
  validationReceipt: {
    ran: boolean;
    checksRun: string[];
    failedChecks: string[];
    findingCount: number;
  };
  /** The silent-decline channel the M0 audit's B1 demanded. */
  warnings: CompileWarning[];
  /** Text elements, verbatim from extraction. */
  texts: { id: string; content: string; x: number; y: number; size: number }[];
  /** sha256 over the canonical serialization sans fingerprint. */
  fingerprint: string;
}

// ---------- the compile laws (the params fingerprint's payload) ----------

/** The suffix/id conventions the engine already consumes by string matching,
 *  resolved here ONCE (the role law's source of truth). */
export const COMPILE_LAWS = {
  compilerVersion: STROKE_COMPILER_VERSION,
  subpathLaw: "split-at-every-M (S67 teleport law context; violations warn)",
  roleLaw:
    "suffix conventions (-od overdraw, -h hatch, -g<i>-<j> glyph-contour, -ul underline) + fill/stroke attrs + asset role label",
  orderLaw: "drawable-ir v1 resolution mirrored (explicit drawOrder pins 0..k-1, document order fills)",
  blockLaw:
    "penGroup/blk-main element blocks; fill blocks per shape (fill-region base + derived hatch) with bbox-containment dependencies (fill-after-outline as data); glyph-word; underline annotation",
  sourceLaw: "asset tags traced/reconstructed; id suffixes derived-sketch/glyph; else authored",
} as const;

const GLYPH_CONTOUR_RE = /-g\d+-\d+$/;

/** The derived-kind of an element id under the engine's own suffix laws. */
function derivedKindOf(id: string): StrokeRole | null {
  if (GLYPH_CONTOUR_RE.test(id)) return "glyph-contour";
  if (id.endsWith("-ul")) return "underline";
  if (id.endsWith("-od")) return "overdraw";
  if (id.endsWith("-h")) return "hatch";
  return null;
}

/** The base id a derived element belongs to (the same convention sketch.ts
 *  and text-draw.ts mint ids with). A base id that happens to end in
 *  `-h`/`-od`/`-ul` is indistinguishable under the EXISTING engine law
 *  (timing.ts:422-423 matches the same suffixes) — this compiler mirrors
 *  the engine's interpretation; it does not invent a stricter one. */
function basePathId(id: string): string {
  if (GLYPH_CONTOUR_RE.test(id)) return id.replace(/-g\d+-\d+$/, "");
  if (id.endsWith("-od") || id.endsWith("-ul")) return id.slice(0, -3);
  if (id.endsWith("-h")) return id.slice(0, -2);
  return id;
}

function strokeSourceOf(id: string, assetSource: StrokeSourceKind): StrokeSourceKind {
  if (id.endsWith("-od") || id.endsWith("-h")) return "derived-sketch";
  if (GLYPH_CONTOUR_RE.test(id) || id.endsWith("-ul")) return "glyph";
  return assetSource;
}

function resolveStrokeRole(
  id: string,
  attrs: { stroke?: string; fill?: string },
  asset: WhiteboardAsset,
): StrokeRole {
  const derived = derivedKindOf(id);
  if (derived) return derived;
  if (attrs.fill !== undefined && attrs.stroke === undefined) return "fill-region";
  if (asset.role === "label") return "label";
  return "outline";
}

// ---------- compilation ----------

export interface CompiledGeometryInput {
  asset: WhiteboardAsset;
  /** The caller's extraction (REQUIRED — no re-parsing; compileDrawableIr's
   *  optional default is deliberately not mirrored so the compiler can never
   *  silently diverge from the extraction the caller validated). */
  extracted: ExtractedAsset;
  sourceKind: CompiledSourceKind;
  sourceRef?: string;
  validation?: AssetValidationReport;
}

/**
 * Compile a WhiteboardAsset's extraction into the Compiled Stroke IR.
 * Fail-closed: a foreign validation receipt, an extraction for a different
 * asset, or zero drawable paths refuse to compile (the DrawableIr laws,
 * mirrored). Pure + deterministic: identical input → byte-identical
 * canonical form → identical fingerprint.
 */
export function compileStrokeGeometry(input: CompiledGeometryInput): CompiledAssetGeometry {
  const { asset, extracted, sourceKind, sourceRef, validation } = input;

  if (validation && validation.assetId !== asset.id) {
    throw new Error(
      `compiled-stroke-ir: validation report is for "${validation.assetId}", not "${asset.id}" — refusing to attach foreign receipts`,
    );
  }
  if (extracted.asset.id !== asset.id) {
    throw new Error(
      `compiled-stroke-ir: extraction is for "${extracted.asset.id}", not "${asset.id}" — refusing to compile foreign geometry`,
    );
  }
  if (extracted.paths.length === 0) {
    throw new Error(
      `compiled-stroke-ir: asset "${asset.id}" has zero drawable paths — nothing to draw, refusing to compile`,
    );
  }

  const warnings: CompileWarning[] = [];
  for (const r of extracted.rejected) {
    warnings.push({
      code: "rejected-elements",
      detail: `${r.kind} "${r.id}" excluded by the extractor: ${r.reason}${r.detail ? ` (${r.detail})` : ""}`,
      pathId: r.kind === "path" ? r.id : undefined,
    });
  }

  // P2B (M1) — the pen-group completeness audit: a penGroup naming a member
  // the extraction does not contain is an INCOMPLETE authored structure. The
  // old behavior was silent decline (the group quietly shrank); the M1 law
  // makes it LOUD here, at the compile — the one place the whole authored
  // surface is visible — so the choreography planner's diagnostics can ride
  // the same signal and no consumer ever guesses why a group lost a member.
  if (asset.penGroups) {
    const knownIds = new Set<string>([
      ...extracted.paths.map((p) => p.id),
      ...extracted.texts.map((t) => t.id),
    ]);
    for (const [group, members] of Object.entries(asset.penGroups)) {
      for (const member of members) {
        if (!knownIds.has(member)) {
          warnings.push({
            code: "incomplete-group-metadata",
            detail: `penGroup "${group}" names member "${member}", which the extraction does not contain — the authored group is incomplete and the choreography planner treats it as such`,
            pathId: member,
          });
        }
      }
    }
  }

  // The asset-level source kind (the tags the upload store stamps).
  const assetSource: StrokeSourceKind = asset.tags.includes("reconstructed")
    ? "reconstructed"
    : asset.tags.includes("traced")
      ? "traced"
      : "authored";

  // The draw-order resolution — DrawableIr v1's law, mirrored exactly
  // (drawable-ir.ts:151-162): explicit drawOrder pins 0..k-1; unlisted
  // elements follow document order after the explicit block.
  const explicit = asset.drawOrder ?? [];
  const explicitIndex = new Map(explicit.map((id, i) => [id, i]));
  const unlisted = extracted.paths.filter((p) => !explicitIndex.has(p.id));
  const fallbackStart = explicit.length;
  const elementOrderOf = (id: string): number => {
    const hit = explicitIndex.get(id);
    if (hit !== undefined) return hit;
    return fallbackStart + unlisted.findIndex((u) => u.id === id);
  };

  // penGroups: groupId → member PATH ids ("one group, one pen"). Blocks ride
  // the BASE path id so derived strokes stay with their element's block.
  const penGroupOf = (baseId: string): string | null => {
    if (!asset.penGroups) return null;
    for (const [group, members] of Object.entries(asset.penGroups)) {
      if (members.includes(baseId)) return group;
    }
    return null;
  };

  // ---- pass 1: strokes ----
  interface StrokeDraft {
    stroke: CompiledStroke; // `order` is assigned in pass 2 (init 0)
    elementOrder: number;
    docIndex: number;
    baseId: string;
  }
  const drafts: StrokeDraft[] = [];

  extracted.paths.forEach((p, docIndex) => {
    const segs = pathSegments(p.d);
    if (segs.length === 0) return; // unreachable for a budget-passing element, but never a crash
    if (segs.length > 1) {
      warnings.push({
        code: "multi-subpath-split",
        detail: `path "${p.id}" carries ${segs.length} subpaths — compiled as ${segs.length} strokes (the S67 teleport law expects single-subpath drawables)`,
        pathId: p.id,
      });
    }
    const derived = derivedKindOf(p.id);
    const baseId = derived ? basePathId(p.id) : p.id;
    const role = resolveStrokeRole(p.id, p, asset);
    const source = strokeSourceOf(p.id, assetSource);
    const elementOrder = elementOrderOf(p.id);

    segs.forEach((seg, subpathIndex) => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const pt of seg.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      if (!Number.isFinite(minX)) {
        throw new Error(`compiled-stroke-ir: path "${p.id}" of asset "${asset.id}" flattened to no points`);
      }
      const first = seg.points[0];
      const last = seg.points[seg.points.length - 1];
      const stroke: CompiledStroke = {
        id: segs.length > 1 ? `${p.id}#${subpathIndex}` : p.id,
        sourcePathId: p.id,
        subpathIndex,
        points: seg.points.map((pt) => ({ x: pt.x, y: pt.y })),
        direction: "forward", // authored point order is truth; reversePaths rode registration upstream
        closed: seg.closed,
        length: totalLength([seg]),
        bbox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
        commands: countPathCommands(p.d),
        start: { x: first.x, y: first.y },
        end: { x: last.x, y: last.y },
        role,
        source,
        blockId: "", // resolved in pass 2
        order: 0, // assigned in pass 2 (resolved draw order)
        pen: { stroke: p.stroke, strokeWidth: p.strokeWidth, linecap: p.linecap, fill: p.fill },
      };
      drafts.push({ stroke, elementOrder, docIndex, baseId });
    });
  });

  if (drafts.length === 0) {
    throw new Error(
      `compiled-stroke-ir: asset "${asset.id}" flattened to zero strokes — refusing to compile`,
    );
  }

  // ---- pass 2: resolved draw order ----
  drafts.sort(
    (a, b) => a.elementOrder - b.elementOrder || a.docIndex - b.docIndex || a.stroke.subpathIndex - b.stroke.subpathIndex,
  );
  drafts.forEach((d, i) => {
    d.stroke.order = i;
  });

  // ---- pass 3: blocks ----
  const blockOfDraft = (d: StrokeDraft): { id: string; kind: BlockKind; role: string; authored?: boolean } => {
    const role = d.stroke.role;
    if (role === "glyph-contour") return { id: "blk-glyph", kind: "glyph-word", role: "handwriting" };
    if (role === "underline") return { id: "blk-underline", kind: "annotation", role: "underline" };
    if (role === "hatch") return { id: `blk-fill-${d.baseId}`, kind: "fill", role: "fill" };
    if (role === "fill-region") return { id: `blk-fill-${d.stroke.sourcePathId}`, kind: "fill", role: "fill" };
    const group = penGroupOf(d.baseId);
    if (group) return { id: `blk-${group}`, kind: "element", role: group, authored: true };
    return { id: "blk-main", kind: "element", role: "element" };
  };

  for (const d of drafts) {
    d.stroke.blockId = blockOfDraft(d).id;
  }

  // Materialize blocks in first-member draw order (deterministic).
  const blockOrder = new Map<string, number>();
  const membersByBlock = new Map<string, string[]>();
  for (const d of drafts) {
    if (!blockOrder.has(d.stroke.blockId)) blockOrder.set(d.stroke.blockId, d.stroke.order);
    const list = membersByBlock.get(d.stroke.blockId) ?? [];
    list.push(d.stroke.id);
    membersByBlock.set(d.stroke.blockId, list);
  }
  const blockIds = [...blockOrder.keys()].sort((a, b) => (blockOrder.get(a) ?? 0) - (blockOrder.get(b) ?? 0));
  const blocks: CompiledBlock[] = blockIds.map((id) => {
    const memberIds = membersByBlock.get(id) ?? [];
    const memberStrokes = drafts.filter((d) => d.stroke.blockId === id);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const d of memberStrokes) {
      minX = Math.min(minX, d.stroke.bbox.x);
      minY = Math.min(minY, d.stroke.bbox.y);
      maxX = Math.max(maxX, d.stroke.bbox.x + d.stroke.bbox.w);
      maxY = Math.max(maxY, d.stroke.bbox.y + d.stroke.bbox.h);
    }
    const first = blockOfDraft(memberStrokes[0]);
    return {
      id,
      kind: first.kind,
      role: first.role,
      // P2B — the authored marker rides ONLY penGroup-derived blocks (the
      // flag is omitted, never false — the additive-absent serialization law).
      ...(first.authored ? { authored: true } : {}),
      strokes: memberIds,
      bounds: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
      dependsOn: [], // resolved below (fill-after-outline as data)
      order: blockOrder.get(id) ?? 0,
    };
  });

  // Fill-after-outline as data: a fill block depends on the element blocks
  // whose bounds contain the fill's own bounds (the same bbox-containment
  // dependency derivation the reconstruction lane uses), ordered by block
  // order. A fill with no containing element block is honestly
  // dependency-free — the W3 gate's fill-after-outline check flags that
  // case separately; the IR records structure, it does not re-validate.
  const EPS = 1e-6;
  const contains = (outer: CompiledBlock["bounds"], inner: CompiledBlock["bounds"]): boolean =>
    outer.x - EPS <= inner.x &&
    outer.y - EPS <= inner.y &&
    outer.x + outer.w + EPS >= inner.x + inner.w &&
    outer.y + outer.h + EPS >= inner.y + inner.h;
  const blockById = new Map(blocks.map((b) => [b.id, b] as const));
  for (const b of blocks) {
    if (b.kind !== "fill") continue;
    b.dependsOn = blocks
      .filter((e) => e.kind === "element" && contains(e.bounds, b.bounds))
      .map((e) => e.id)
      .sort((x, y) => (blockById.get(x)?.order ?? 0) - (blockById.get(y)?.order ?? 0));
  }

  const failedChecks = validation ? [...new Set(validation.findings.filter((f) => !f.ok).map((f) => f.check))] : [];

  const doc: CompiledAssetGeometry = {
    version: COMPILED_STROKE_IR_VERSION,
    assetId: asset.id,
    viewBox: { w: asset.viewBox.w, h: asset.viewBox.h },
    strokes: drafts.map((d) => d.stroke),
    blocks,
    drawOrder: drafts.map((d) => d.stroke.id),
    source: { kind: sourceKind, ref: sourceRef, contentHash: sha256Hex(asset.svg) },
    compilerVersion: STROKE_COMPILER_VERSION,
    paramsFingerprint: sha256Hex(canonicalStringify(COMPILE_LAWS)),
    validationReceipt: {
      ran: Boolean(validation),
      checksRun: validation ? [...DRAWABLE_IR_CHECKS] : [],
      failedChecks,
      findingCount: validation ? validation.findings.length : 0,
    },
    warnings,
    texts: extracted.texts.map((t) => ({ id: t.id, content: t.content, x: t.x, y: t.y, size: t.size })),
    fingerprint: "",
  };
  doc.fingerprint = computeCompiledFingerprint(doc);
  return doc;
}

// ---------- canonical serialization (the house contract, canonical.ts) ----------

/** The canonical serialization of a document WITHOUT its fingerprint field. */
export function compiledCanonicalForm(doc: CompiledAssetGeometry): string {
  const { fingerprint: _omit, ...rest } = doc;
  return canonicalStringify(rest);
}

/** Full canonical serialization INCLUDING the fingerprint (storage form).
 *  Non-finite geometry throws inside canonicalNumber — a poison document
 *  cannot be emitted. */
export function serializeCompiledGeometry(doc: CompiledAssetGeometry): string {
  return canonicalStringify(doc);
}

/** sha256 over the canonical sans-fingerprint form. */
export function computeCompiledFingerprint(doc: CompiledAssetGeometry): string {
  return sha256Hex(compiledCanonicalForm(doc));
}

// ---------- fail-closed parsing ----------

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isHex64(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
}

function fail(msg: string): never {
  throw new Error(`compiled-stroke-ir parse: ${msg}`);
}

function pointOk(p: unknown, what: string): void {
  if (typeof p !== "object" || p === null) fail(`${what} must be an object`);
  const o = p as Record<string, unknown>;
  if (!isFiniteNumber(o.x) || !isFiniteNumber(o.y)) fail(`${what}.x/.y must be finite numbers`);
}

function boxOk(b: unknown, what: string): void {
  if (typeof b !== "object" || b === null) fail(`${what} must be an object`);
  for (const k of Object.keys(b as Record<string, unknown>)) {
    if (!isFiniteNumber((b as Record<string, unknown>)[k])) fail(`${what}.${k} must be a finite number`);
  }
}

const STROKE_ROLES: readonly StrokeRole[] = [
  "outline",
  "fill-region",
  "hatch",
  "overdraw",
  "glyph-contour",
  "underline",
  "label",
];
const BLOCK_KINDS: readonly BlockKind[] = ["element", "fill", "annotation", "glyph-word"];
const SOURCE_KINDS: readonly CompiledSourceKind[] = ["library", "traced-upload", "generated", "reconstructed"];
const STROKE_SOURCES: readonly StrokeSourceKind[] = [
  "authored",
  "derived-sketch",
  "glyph",
  "traced",
  "reconstructed",
];
const WARNING_CODES: readonly CompileWarningCode[] = [
  "multi-subpath-split",
  "rejected-elements",
  "incomplete-group-metadata",
];

/** Strict shape validation for a parsed document. Version-first; every
 *  field is checked; the fingerprint runs LAST and covers the ENTIRE
 *  document (any edited byte fails the parse). */
export function validateCompiledShape(parsed: unknown): CompiledAssetGeometry {
  if (typeof parsed !== "object" || parsed === null) fail("document is not an object");
  const doc = parsed as Record<string, unknown>;
  if (doc.version !== COMPILED_STROKE_IR_VERSION) {
    fail(`unsupported version ${String(doc.version)} (this parser speaks version ${COMPILED_STROKE_IR_VERSION})`);
  }
  if (typeof doc.assetId !== "string" || doc.assetId.length === 0) fail("assetId must be a non-empty string");

  if (typeof doc.viewBox !== "object" || doc.viewBox === null) fail("viewBox must be an object");
  const vb = doc.viewBox as Record<string, unknown>;
  if (!isFiniteNumber(vb.w) || !isFiniteNumber(vb.h) || (vb.w as number) <= 0 || (vb.h as number) <= 0) {
    fail("viewBox must carry finite positive w/h");
  }

  if (!Array.isArray(doc.strokes) || doc.strokes.length === 0) fail("strokes must be a non-empty array");
  for (const raw of doc.strokes) {
    if (typeof raw !== "object" || raw === null) fail("stroke must be an object");
    const s = raw as Record<string, unknown>;
    if (typeof s.id !== "string" || s.id.length === 0) fail("stroke.id must be a non-empty string");
    if (typeof s.sourcePathId !== "string" || s.sourcePathId.length === 0) {
      fail(`stroke "${String(s.id)}".sourcePathId must be a non-empty string`);
    }
    if (!Number.isInteger(s.subpathIndex) || (s.subpathIndex as number) < 0) {
      fail(`stroke "${String(s.id)}".subpathIndex must be an integer >= 0`);
    }
    if (!Array.isArray(s.points) || s.points.length === 0) {
      fail(`stroke "${String(s.id)}".points must be a non-empty array`);
    }
    for (const pt of s.points as unknown[]) pointOk(pt, `stroke "${String(s.id)}" point`);
    if (s.direction !== "forward" && s.direction !== "reversed") {
      fail(`stroke "${String(s.id)}".direction must be "forward" or "reversed"`);
    }
    if (typeof s.closed !== "boolean") fail(`stroke "${String(s.id)}".closed must be a boolean`);
    if (!isFiniteNumber(s.length) || (s.length as number) < 0) {
      fail(`stroke "${String(s.id)}".length must be finite >= 0`);
    }
    boxOk(s.bbox, `stroke "${String(s.id)}".bbox`);
    if (!isFiniteNumber(s.commands) || (s.commands as number) < 0) {
      fail(`stroke "${String(s.id)}".commands must be finite >= 0`);
    }
    pointOk(s.start, `stroke "${String(s.id)}".start`);
    pointOk(s.end, `stroke "${String(s.id)}".end`);
    if (!STROKE_ROLES.includes(s.role as StrokeRole)) fail(`stroke "${String(s.id)}".role "${String(s.role)}" is not a known role`);
    if (!STROKE_SOURCES.includes(s.source as StrokeSourceKind)) {
      fail(`stroke "${String(s.id)}".source "${String(s.source)}" is not a known source`);
    }
    if (typeof s.blockId !== "string" || s.blockId.length === 0) {
      fail(`stroke "${String(s.id)}".blockId must be a non-empty string`);
    }
    if (typeof s.pen !== "object" || s.pen === null) fail(`stroke "${String(s.id)}".pen must be an object`);
    if (!Number.isInteger(s.order) || (s.order as number) < 0) {
      fail(`stroke "${String(s.id)}".order must be an integer >= 0`);
    }
  }

  if (!Array.isArray(doc.blocks) || doc.blocks.length === 0) fail("blocks must be a non-empty array");
  const blockIds = new Set<string>();
  for (const raw of doc.blocks) {
    if (typeof raw !== "object" || raw === null) fail("block must be an object");
    const b = raw as Record<string, unknown>;
    if (typeof b.id !== "string" || b.id.length === 0) fail("block.id must be a non-empty string");
    if (blockIds.has(b.id)) fail(`block id "${b.id}" is duplicated`);
    blockIds.add(b.id);
    if (!BLOCK_KINDS.includes(b.kind as BlockKind)) fail(`block "${String(b.id)}".kind is not a known kind`);
    if (typeof b.role !== "string" || b.role.length === 0) fail(`block "${String(b.id)}".role must be a non-empty string`);
    if (!Array.isArray(b.strokes) || b.strokes.length === 0) fail(`block "${String(b.id)}".strokes must be a non-empty array`);
    for (const sid of b.strokes as unknown[]) {
      if (typeof sid !== "string" || sid.length === 0) fail(`block "${String(b.id)}" member ids must be non-empty strings`);
    }
    boxOk(b.bounds, `block "${String(b.id)}".bounds`);
    if (!Array.isArray(b.dependsOn)) fail(`block "${String(b.id)}".dependsOn must be an array`);
    for (const dep of b.dependsOn as unknown[]) {
      if (typeof dep !== "string") fail(`block "${String(b.id)}" dependencies must be strings`);
    }
    if (!Number.isInteger(b.order) || (b.order as number) < 0) fail(`block "${String(b.id)}".order must be an integer >= 0`);
  }

  // The block graph must close: every stroke's blockId exists; every
  // dependency names an existing block; a block never depends on itself.
  const strokeBlock = new Set<string>();
  for (const raw of doc.strokes as Record<string, unknown>[]) {
    if (!blockIds.has(raw.blockId as string)) {
      fail(`stroke "${String(raw.id)}" names block "${String(raw.blockId)}", which does not exist`);
    }
    strokeBlock.add(raw.blockId as string);
  }
  for (const raw of doc.blocks as Record<string, unknown>[]) {
    for (const dep of raw.dependsOn as string[]) {
      if (!blockIds.has(dep)) fail(`block "${String(raw.id)}" depends on "${dep}", which does not exist`);
      if (dep === raw.id) fail(`block "${String(raw.id)}" depends on itself`);
    }
  }

  if (!Array.isArray(doc.drawOrder) || doc.drawOrder.length === 0) fail("drawOrder must be a non-empty array");
  const strokeIds = new Set<string>((doc.strokes as Record<string, unknown>[]).map((s) => s.id as string));
  const seen = new Set<string>();
  for (const id of doc.drawOrder as unknown[]) {
    if (typeof id !== "string" || !strokeIds.has(id)) {
      fail(`drawOrder entry "${String(id)}" is not a compiled stroke id`);
    }
    if (seen.has(id)) fail(`drawOrder entry "${String(id)}" appears twice`);
    seen.add(id);
  }
  if (seen.size !== strokeIds.size) fail("drawOrder must cover every stroke exactly once");

  if (typeof doc.source !== "object" || doc.source === null) fail("source must be an object");
  const src = doc.source as Record<string, unknown>;
  if (!SOURCE_KINDS.includes(src.kind as CompiledSourceKind)) {
    fail(`source.kind "${String(src.kind)}" is not a known source kind`);
  }
  if (!isHex64(src.contentHash)) fail("source.contentHash must be a 64-char sha256 hex string");
  if (src.ref !== undefined && typeof src.ref !== "string") fail("source.ref must be a string when present");

  if (typeof doc.compilerVersion !== "string" || doc.compilerVersion.length === 0) {
    fail("compilerVersion must be a non-empty string");
  }
  if (!isHex64(doc.paramsFingerprint)) fail("paramsFingerprint must be a 64-char sha256 hex string");

  if (typeof doc.validationReceipt !== "object" || doc.validationReceipt === null) {
    fail("validationReceipt must be an object");
  }
  const vr = doc.validationReceipt as Record<string, unknown>;
  if (typeof vr.ran !== "boolean") fail("validationReceipt.ran must be a boolean");
  if (!Array.isArray(vr.checksRun) || !Array.isArray(vr.failedChecks)) {
    fail("validationReceipt.checksRun/failedChecks must be arrays");
  }
  if (!Number.isInteger(vr.findingCount) || (vr.findingCount as number) < 0) {
    fail("validationReceipt.findingCount must be an integer >= 0");
  }

  if (!Array.isArray(doc.warnings)) fail("warnings must be an array");
  for (const raw of doc.warnings) {
    if (typeof raw !== "object" || raw === null) fail("warning must be an object");
    const w = raw as Record<string, unknown>;
    if (!WARNING_CODES.includes(w.code as CompileWarningCode)) fail(`warning.code "${String(w.code)}" is not a known code`);
    if (typeof w.detail !== "string" || w.detail.length === 0) fail("warning.detail must be a non-empty string");
    if (w.pathId !== undefined && typeof w.pathId !== "string") fail("warning.pathId must be a string when present");
  }

  if (!Array.isArray(doc.texts)) fail("texts must be an array");

  if (!isHex64(doc.fingerprint)) fail("fingerprint must be a 64-char sha256 hex string");

  return parsed as unknown as CompiledAssetGeometry;
}

/** Parse + validate + fingerprint-verify a stored document. The fingerprint
 *  check runs LAST and covers the ENTIRE document: any edited byte fails. */
export function parseCompiledGeometry(text: string): CompiledAssetGeometry {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    fail("document is not valid JSON");
  }
  const doc = validateCompiledShape(parsed);
  const expected = computeCompiledFingerprint(doc);
  if (doc.fingerprint !== expected) {
    fail(
      `fingerprint mismatch: document says ${doc.fingerprint.slice(0, 12)}…, content hashes to ${expected.slice(0, 12)}…`,
    );
  }
  return doc;
}
