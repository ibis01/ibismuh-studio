// Unlimited-SVG reconstruction lane — GEOMETRY + ANIMATION-READINESS
// CLASSIFICATION (master prompt §6 classify.ts / §8).
//
// THE HONESTY LAW (master prompt §3.5): do not assume every SVG path is a
// natural pen stroke. Every generated element receives ONE evidence-based
// status; a path is "progressive-stroke" ONLY when the existing path
// animation system can reveal its actual geometry credibly. The genuineness
// receipt downstream (timing.ts drawingGenuineness) reads the SCHEDULE, so
// a dishonest classification here cannot inflate it — but an honest one is
// still the review surface's first duty.
//
// Classification runs on the WALL'S SANITIZED FRAGMENT (the bytes that will
// actually be stored and rendered) — never on the raw output.
import { extractAsset, type WhiteboardAsset } from "../assets";
import { walkSvgElements, type WalkedElement } from "./normalize";
import type {
  GeneratedElementStatus,
  ReconstructedElementManifest,
  ReconstructedElementRole,
} from "./contract";
import type { CompoundReviewEntry, DroppedEntry } from "./normalize";

export interface ClassifyInput {
  /** The wall-admitted asset (sanitized fragment + viewBox). */
  asset: WhiteboardAsset;
  /** The normalize stage's retired fill-compounds (they never reached the
   *  fragment; they ride the manifest as compound-review entries). */
  compoundReview: CompoundReviewEntry[];
  dropped: DroppedEntry[];
}

export interface ClassifyResult {
  manifest: ReconstructedElementManifest[];
  /** Counts per status (the receipt's honest summary). */
  byStatus: Record<GeneratedElementStatus, number>;
  /** The compiled (engine-representable) element ids in candidate draw order. */
  compiledOrder: string[];
}

interface Geometry {
  commands: number;
  points: number;
  chordLength: number;
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
  closed: boolean;
}

/** Anchor-point geometry from the absolute command expansion (approximate
 *  length = control-polygon chord sum; documented as such — precise arc-length
 *  is the ENGINE's law at schedule time, not the manifest's). */
function pathGeometry(d: string): Geometry | null {
  const tokens: { c: string; a: number[] }[] = [];
  for (const m of d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g)) {
    const a = m[2].trim().length === 0 ? [] : m[2].trim().split(/[\s,]+/).map(Number);
    if (a.some((n) => !Number.isFinite(n))) return null;
    tokens.push({ c: m[1], a });
  }
  let x = 0, y = 0, sx = 0, sy = 0;
  let commands = 0, points = 0, length = 0;
  const bbox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const touch = (px: number, py: number) => {
    bbox.minX = Math.min(bbox.minX, px); bbox.maxX = Math.max(bbox.maxX, px);
    bbox.minY = Math.min(bbox.minY, py); bbox.maxY = Math.max(bbox.maxY, py);
  };
  let closed = false;
  let firstPt: { x: number; y: number } | null = null;
  let prev: { x: number; y: number } | null = null;
  for (const t of tokens) {
    const upper = t.c.toUpperCase();
    const rel = t.c !== upper && upper !== "Z";
    commands++;
    switch (upper) {
      case "M": {
        for (let i = 0; i + 1 < t.a.length; i += 2) {
          x = rel && prev ? x + t.a[i] : t.a[i];
          y = rel && prev ? y + t.a[i + 1] : t.a[i + 1];
          touch(x, y);
          if (i === 0) { sx = x; sy = y; firstPt = { x, y }; }
          points++;
          prev = { x, y };
        }
        break;
      }
      case "L": {
        for (let i = 0; i + 1 < t.a.length; i += 2) {
          x = rel && prev ? x + t.a[i] : t.a[i];
          y = rel && prev ? y + t.a[i + 1] : t.a[i + 1];
          if (prev) length += Math.hypot(x - prev.x, y - prev.y);
          touch(x, y); points++; prev = { x, y };
        }
        break;
      }
      case "H": {
        for (const n of t.a) {
          x = rel && prev ? x + n : n;
          if (prev) length += Math.abs(x - prev.x);
          touch(x, y); points++; prev = { x, y };
        }
        break;
      }
      case "V": {
        for (const n of t.a) {
          y = rel && prev ? y + n : n;
          if (prev) length += Math.abs(y - prev.y);
          touch(x, y); points++; prev = { x, y };
        }
        break;
      }
      case "C": {
        for (let i = 0; i + 5 < t.a.length; i += 6) {
          const pts: { x: number; y: number }[] = [];
          for (let j = 0; j < 6; j += 2) {
            pts.push({ x: rel && prev ? x + t.a[i + j] : t.a[i + j], y: rel && prev ? y + t.a[i + j + 1] : t.a[i + j + 1] });
          }
          if (prev) {
            let lx = prev.x, ly = prev.y;
            for (const p of pts) { length += Math.hypot(p.x - lx, p.y - ly); lx = p.x; ly = p.y; }
          }
          x = pts[2].x; y = pts[2].y;
          for (const p of pts) touch(p.x, p.y);
          points += 3; prev = { x, y };
        }
        break;
      }
      case "Q": {
        for (let i = 0; i + 3 < t.a.length; i += 4) {
          const cx = rel && prev ? x + t.a[i] : t.a[i];
          const cy = rel && prev ? y + t.a[i + 1] : t.a[i + 1];
          const ex = rel && prev ? x + t.a[i + 2] : t.a[i + 2];
          const ey = rel && prev ? y + t.a[i + 3] : t.a[i + 3];
          if (prev) {
            length += Math.hypot(cx - prev.x, cy - prev.y) + Math.hypot(ex - cx, ey - cy);
          }
          touch(cx, cy); touch(ex, ey);
          points += 2; x = ex; y = ey; prev = { x, y };
        }
        break;
      }
      case "A": {
        for (let i = 0; i + 6 < t.a.length; i += 7) {
          const ex = rel && prev ? x + t.a[i + 5] : t.a[i + 5];
          const ey = rel && prev ? y + t.a[i + 6] : t.a[i + 6];
          if (prev) length += Math.hypot(ex - prev.x, ey - prev.y) * 1.2; // chord × bulge factor
          touch(ex, ey);
          points++; x = ex; y = ey; prev = { x, y };
        }
        break;
      }
      case "Z": {
        closed = true;
        if (firstPt && prev) length += Math.hypot(firstPt.x - prev.x, firstPt.y - prev.y);
        x = sx; y = sy; prev = { x, y };
        break;
      }
    }
  }
  if (!Number.isFinite(bbox.minX)) return null;
  return { commands, points, chordLength: Math.round(length * 100) / 100, bbox, closed };
}

function bboxContains(outer: Geometry["bbox"], inner: Geometry["bbox"], margin = 4): boolean {
  return (
    outer.minX - margin <= inner.minX && outer.maxX + margin >= inner.maxX &&
    outer.minY - margin <= inner.minY && outer.maxY + margin >= inner.maxY
  );
}

const ASCII_PRINTABLE = /^[\x20-\x7E]+$/;

/** Classify one admitted candidate (§8). PURE. */
export function classifyCandidate(input: ClassifyInput): ClassifyResult {
  const { asset } = input;
  const ex = extractAsset(asset);
  const walked = walkSvgElements(asset.svg);
  const byId = new Map<string, WalkedElement>();
  for (const el of walked) if (el.attrs.id !== undefined) byId.set(el.attrs.id, el);

  interface Entry { m: ReconstructedElementManifest; geometry: Geometry | null; fill: boolean; stroke: boolean; kind: "path" | "text" }
  const entries: Entry[] = [];

  for (const p of ex.paths) {
    const el = byId.get(p.id);
    const geometry = pathGeometry(p.d);
    const evidence: string[] = [];
    let status: GeneratedElementStatus;
    let role: ReconstructedElementRole;
    let reviewRequired = false;

    // Unsupported verdicts first (the classifier re-derives what the
    // normalizer flagged — the SAME predicates, on the admitted fragment).
    if (el && !el.bakeableTransform) {
      status = "unsupported";
      role = "detail";
      evidence.push("ancestor-or-self transform chain is not translate-only — the engine cannot resolve the geometry honestly");
    } else if (el && ["clip-path", "mask", "filter"].some((k) => el.attrs[k] !== undefined)) {
      status = "unsupported";
      role = "detail";
      evidence.push("carries clip-path/mask/filter — unsupported");
    } else if (p.fill && /^url\(#/.test(p.fill)) {
      status = "unsupported";
      role = "detail";
      evidence.push(`fill references a non-gradient paint server (${p.fill}) — unsupported`);
    } else if (p.stroke && /^url\(#/.test(p.stroke)) {
      status = "unsupported";
      role = "detail";
      evidence.push(`stroke references a non-gradient paint server (${p.stroke}) — unsupported`);
    } else if (!geometry) {
      status = "unsupported";
      role = "detail";
      evidence.push("geometry could not be measured");
    } else {
      const hasFill = p.fill !== undefined && p.fill !== "none";
      const hasStroke = p.stroke !== undefined && p.stroke !== "none";
      if (hasFill && hasStroke) {
        status = "progressive-stroke";
        role = "outline";
        reviewRequired = true;
        evidence.push("stroke + fill: the stroke reveals progressively, the fill pops with it — author should confirm the composite reads as drawing");
      } else if (hasStroke) {
        status = "progressive-stroke";
        role = geometry.chordLength > 0 && geometry.chordLength < asset.viewBox.w * 0.12 ? "detail" : "outline";
        evidence.push(`open stroke geometry (${geometry.commands} commands, ~${geometry.chordLength} units) reveals along its own path`);
        if (!geometry.closed && geometry.commands <= 3 && geometry.chordLength < asset.viewBox.w * 0.1) {
          role = "detail";
        }
      } else if (hasFill) {
        status = "fill-reveal";
        role = "fill";
        evidence.push(geometry.closed ? "closed fill shape — revealed as a fill, never faked as a pen stroke" : "open path with fill — reveals as a fill");
        if (!geometry.closed) reviewRequired = true;
      } else {
        status = "fill-reveal";
        role = "fill";
        reviewRequired = true;
        evidence.push("no explicit fill/stroke — SVG's default black fill applies; revealed as a fill pending author review");
      }
    }
    entries.push({
      m: {
        id: p.id,
        groupId: el?.groupId,
        role,
        status,
        dependencies: [],
        pathIds: [p.id],
        drawOrderCandidate: 0,
        pathCommandCount: geometry?.commands ?? 0,
        flattenedPointCount: geometry?.points ?? 0,
        reviewRequired,
        evidence,
      },
      geometry,
      fill: status === "fill-reveal",
      stroke: status === "progressive-stroke",
      kind: "path",
    });
  }

  for (const t of ex.texts) {
    const ascii = ASCII_PRINTABLE.test(t.content);
    entries.push({
      m: {
        id: t.id,
        groupId: byId.get(t.id)?.groupId,
        role: "label",
        status: ascii ? "handwritten-text" : "fallback-only",
        dependencies: [],
        pathIds: [],
        drawOrderCandidate: 0,
        pathCommandCount: 0,
        flattenedPointCount: 0,
        reviewRequired: !ascii,
        evidence: [
          ascii
            ? `printable-ASCII text (${t.content.length} chars) — the glyph handwriting policy can draw it`
            : `non-ASCII text — outside the handwriting policy's coverage; fallback-only`,
        ],
      },
      geometry: null,
      fill: false,
      stroke: false,
      kind: "text",
    });
  }

  // Retired entries (never reached the fragment) ride the manifest honestly.
  for (const cr of input.compoundReview) {
    entries.push({
      m: {
        id: cr.id,
        groupId: cr.groupId,
        role: "fill",
        status: "compound-review",
        dependencies: [],
        pathIds: [],
        drawOrderCandidate: 0,
        pathCommandCount: 0,
        flattenedPointCount: 0,
        reviewRequired: true,
        evidence: [cr.reason],
      },
      geometry: null,
      fill: false,
      stroke: false,
      kind: "path",
    });
  }
  for (const dr of input.dropped) {
    entries.push({
      m: {
        id: dr.id,
        role: "detail",
        status: "rejected",
        dependencies: [],
        pathIds: [],
        drawOrderCandidate: 0,
        pathCommandCount: 0,
        flattenedPointCount: 0,
        reviewRequired: false,
        evidence: [dr.reason],
      },
      geometry: null,
      fill: false,
      stroke: false,
      kind: "path",
    });
  }

  // §8.4 — candidate draw order: outlines/detail first (document order),
  // fills after their containing strokes, labels last. ALWAYS flagged for
  // review — extraction evidence proposes, the author disposes.
  const strokes = entries.filter((e) => e.stroke && e.geometry);
  const fills = entries.filter((e) => e.fill && e.geometry);
  const labels = entries.filter((e) => e.kind === "text");
  for (const f of fills) {
    const containers = strokes.filter(
      (s) => s.geometry && f.geometry && bboxContains(s.geometry.bbox, f.geometry.bbox)
    );
    f.m.dependencies = containers.map((s) => s.m.id);
    if (containers.length > 0) f.m.evidence.push(`contained by outline ${containers.map((c) => c.m.id).join(", ")} — draws after it`);
  }
  for (const l of labels) {
    // Label → nearest stroke anchor (spatial proximity evidence).
    const t = ex.texts.find((x) => x.id === l.m.id);
    if (!t) continue;
    let best: { id: string; dist: number } | null = null;
    for (const s of strokes) {
      if (!s.geometry) continue;
      const dx = Math.max(s.geometry.bbox.minX - t.x, 0, t.x - s.geometry.bbox.maxX);
      const dy = Math.max(s.geometry.bbox.minY - t.y, 0, t.y - s.geometry.bbox.maxY);
      const dist = Math.hypot(dx, dy);
      if (best === null || dist < best.dist) best = { id: s.m.id, dist };
    }
    if (best) l.m.dependencies = [best.id];
  }
  const ordered = [...strokes, ...fills, ...labels];
  let order = 0;
  for (const e of ordered) e.m.drawOrderCandidate = order++;
  for (const e of ordered) e.m.reviewRequired = true; // the ordering itself is a proposal

  const manifest = entries.map((e) => e.m);
  const byStatus = {} as Record<GeneratedElementStatus, number>;
  for (const m of manifest) byStatus[m.status] = (byStatus[m.status] ?? 0) + 1;
  return { manifest, byStatus, compiledOrder: ordered.map((e) => e.m.id) };
}
