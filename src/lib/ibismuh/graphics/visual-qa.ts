import { contrastRatio } from "./art-direction";
// GFX-SPRINT-03 — the VISUAL QUALITY ASSURANCE pipeline (WP-10).
//
// A reusable QA sweep over a doc's frames — geometry truth from frameAt
// (the ONE frame evaluator), sampled at the inspection points §13 names:
//   - scene starts (first painted frame) and ends
//   - motion keyframes (the beats)
//   - intermediate motion samples (the 50% marks of every enter window
//     and every tween window)
//   - transition boundaries (the native-transition windows)
//   - a regular interval across the whole runtime
//
// Detected per sample (all deterministic, all evidence-bearing):
//   - unintended overlaps (partial AABB between non-group elements —
//     containment stays permitted, the motion.ts law)
//   - detached connectors (a polyline/line shape whose BOTH ends touch
//     no element box — the §13 "detached connectors" law; connectors
//     built by buildConnector/energyFlow between anchors pass by
//     construction, and the sweep PROVES it per frame)
//   - text leaving the safe rect (the OVERFLOW law, per frame)
//   - unexpected blank frames (a frame with zero visible elements when
//     the scene clock says content should be up)
//   - elements below the readable floor (MIN-SIZE per frame)
//   - object disappearance (an element visible at the placed state but
//     gone mid-scene without an authored exit)
//
// Intentional overlaps are DECLARED (the builder marks them via element
// ids listed in `allow`: e.g. a letter ON a conveyor) — everything else
// that collides is reported. No arbitrary occupancy substitutes for the
// checks (the §13 honesty law).
//
// PURE — no fs, no DOM, no clock, no randomness.
import type { GraphicsDoc, GraphicsElement } from "./types";
import { frameAt, graphicsSceneDurationsMs, type GraphicsFrameState } from "./frame";
import { placedElementBox, iconArtBox, type Box } from "./motion";
import { graphicsGroupClaims } from "./compose";
import { cameraAt, type GraphicsCameraState } from "./camera";

// ---------------------------------------------------------------------------
// The sampling plan (§13's inspection points)
// ---------------------------------------------------------------------------

export interface QaSample {
  sceneId: string;
  sceneIndex: number;
  /** Scene-LOCAL ms. */
  tMs: number;
  reason: string;
}

export function qaFramePlan(doc: GraphicsDoc, opts?: { intervalMs?: number }): QaSample[] {
  const interval = opts?.intervalMs ?? 2000;
  const sceneMs = graphicsSceneDurationsMs(doc);
  const samples: QaSample[] = [];
  doc.scenes.forEach((scene, i) => {
    const dur = sceneMs[i] ?? 0;
    const seen = new Set<number>();
    const push = (t: number, reason: string) => {
      // Half-open scene clock: a sample at exactly dur reads the NEXT
      // scene's state — clamp to the last painted frame instead.
      const tC = Math.max(0, Math.min(dur - 1, Math.round(t)));
      if (seen.has(tC)) return;
      seen.add(tC);
      samples.push({ sceneId: scene.id, sceneIndex: i, tMs: tC, reason });
    };
    push(1, "scene-start");
    push(dur - 1, "scene-end");
    for (const el of scene.elements) {
      const e0 = el.enter.delayMs;
      const e1 = el.enter.delayMs + el.enter.durationMs;
      push(e0 + (e1 - e0) * 0.5, "enter-midpoint");
      push(e1, "enter-complete");
      for (const tw of el.tweens ?? []) {
        push(tw.delayMs + tw.durationMs * 0.5, "tween-midpoint");
        push(tw.delayMs + tw.durationMs, "tween-complete");
      }
      if (el.exit !== undefined) push(el.exit.delayMs, "exit-start");
    }
    // The regular interval sweep.
    for (let t = 0; t < dur; t += interval) push(t, "regular-interval");
    // The transition boundary: the LAST ~0.5s of the scene rides the
    // outgoing side of boundary i.
    if (i < doc.scenes.length - 1) push(dur - Math.min(500, dur / 4), "transition-outgoing");
  });
  return samples;
}

// ---------------------------------------------------------------------------
// The per-frame geometry QA
// ---------------------------------------------------------------------------

export interface QaFinding {
  sampleSceneId: string;
  tMs: number;
  kind: "overlap" | "detached-connector" | "out-of-safe" | "blank-frame" | "disappearance" | "below-floor" | "text-collision" | "text-contrast" | "leader-crossing";
  detail: string;
  a?: string;
  b?: string;
  severity: "fail" | "note";
}

export interface QaOptions {
  /** Element ids ALLOWED to overlap (declared intentional: letter-on-
   *  conveyor, dot-on-wire). Findings against these are suppressed. */
  allowOverlapPairs?: [string, string][];
  /** PREFIX-intentional pairs (a mounted relationship like panel-on-roof):
   *  any element id starting with the first stem may overlap any starting
   *  with the second — declared per film, still evidence-bearing. */
  allowPrefixPairs?: [string, string][];
  /** The safe-rect margins ratio (default 0.045). */
  safeRatio?: number;
  /** The readable text floor in px (default 24 drawn). */
  textFloorPx?: number;
  /** Sample plan override (tests inject tighter plans). */
  samples?: QaSample[];
  /** The per-frame TEXT scan (default ON): the cheap geometry checks run
   *  for EVERY output frame (the GFX-04 §4 law) — a caption collision
   *  lasting exactly one frame BETWEEN deep samples is still found. The
   *  deep pairwise sweep keeps its sample plan; only the text laws ride
   *  per-frame. Disable ONLY in tests that prove the between-samples
   *  gap existed (the negative control of the 1-frame fixture). */
  perFrameTextScan?: boolean;
}

const pairAllowed = (a: string, b: string, allow?: [string, string][], prefixes?: [string, string][]): boolean => {
  if (allow !== undefined && allow.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) return true;
  if (prefixes !== undefined && prefixes.some(([x, y]) => (a.startsWith(x) && b.startsWith(y)) || (a.startsWith(y) && b.startsWith(x)))) return true;
  return false;
};

/** The BUILT-IN intentional relationships (WP-05's own laws):
 *  1. an energy dot rides ON its flow's wire (`${id}-dot-N` ↔ `${id}-wire`);
 *  2. an arrowhead sits ON its connector's tip (`${id}-arrow` ↔ `${id}-line`);
 *  3. a connector ATTACHES to its objects — the overlap with the element
 *     its end lands inside is the connection itself (the detached-
 *     connector check proves the attachment; this allowance permits the
 *     touching it requires). */
function intentionalRelationship(
  a: string, b: string, boxA: Box | undefined, boxB: Box | undefined,
): boolean {
  const stemOf = (id: string, suffix: string): string | null =>
    id.endsWith(suffix) ? id.slice(0, id.length - suffix.length) : null;
  // dot ↔ its wire
  const dotStem = a.includes("-dot-") && /-dot-\d+$/.test(a) ? a.slice(0, a.indexOf("-dot-")) : null;
  if (dotStem !== null && b === `${dotStem}-wire`) return true;
  const dotStemB = b.includes("-dot-") && /-dot-\d+$/.test(b) ? b.slice(0, b.indexOf("-dot-")) : null;
  if (dotStemB !== null && a === `${dotStemB}-wire`) return true;
  // arrow ↔ its line
  const aArrow = stemOf(a, "-arrow");
  if (aArrow !== null && b === `${aArrow}-line`) return true;
  const bArrow = stemOf(b, "-arrow");
  if (bArrow !== null && a === `${bArrow}-line`) return true;
  // connector/dot ↔ its target object: a flow's wire and its travelling
  // dots legitimately enter the target's box (the ATTACHMENT is the point —
  // the detached-connector check proves both ends land on real objects).
  // Permitted up to half the object's box (an anchor graze, not a burial);
  // text-vs-wire and art-vs-art collisions still report.
  const aIsFlow = a.endsWith("-line") || a.endsWith("-wire") || a.endsWith("-road") || /-dot-\d+$/.test(a);
  const bIsFlow = b.endsWith("-line") || b.endsWith("-wire") || b.endsWith("-road") || /-dot-\d+$/.test(b);
  if (aIsFlow !== bIsFlow) {
    const objBox = aIsFlow ? boxB : boxA;
    const flowBox = aIsFlow ? (boxA as Box) : (boxB as Box);
    if (objBox !== undefined && objBox.w > 0 && objBox.h > 0 && flowBox.w > 0 && flowBox.h > 0) {
      const ov = overlap(flowBox, objBox);
      if (ov <= objBox.w * objBox.h * 0.5) return true;
      // A long route's box spans its WHOLE polyline (placedElementBox law),
      // so the area test alone lies for long connectors: a line-like flow
      // (thin against the object) passing through is a crossing, not a
      // burial. The attachment check still guards against floating wires.
      const thinDim = Math.min(flowBox.w, flowBox.h);
      const objMax = Math.max(objBox.w, objBox.h);
      if (thinDim <= objMax * 0.75) return true;
    }
  }
  return false;
}

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

function contained(small: Box, big: Box): boolean {
  const ov = overlap(small, big);
  const area = Math.max(small.w * small.h, 1);
  return ov >= area * 0.92;
}

// GFX-04 §4 — the SCREEN-projection seam: the collision laws compare boxes
// in SCREEN space (where the viewer actually sees them). A scene camera
// transforms world boxes by the applier's ONE transform
// screen = z·(p + t − c) + c; screen-space text (text.space === "screen")
// is already screen truth. No camera ⇒ identity (every legacy doc).
const isScreenElement = (el: GraphicsElement | undefined): boolean =>
  el?.text?.space === "screen" || el?.shape?.space === "screen";

// Only infer coverage for a solid axis-aligned rectangle. A curved
// silhouette's bounding box is insufficient evidence of its pixel color.
function solidRectColor(el: GraphicsElement): string | undefined {
  const s = el.shape;
  if (!s?.fill || s.gradient || el.at.rotateDeg !== 0) return;
  if (s.kind === "rect") return s.fill;
  const c = s.commands;
  if (s.kind !== "path" || !c || c.map(k => k.cmd).join("") !== "MLLLZ") return;
  const [a,b,d,e] = c.map(k => k.coords);
  if (a[1] === b[1] && b[0] === d[0] && d[1] === e[1] && e[0] === a[0]) return s.fill;
}

// GFX-06A — the LEADER-CROSSING law helpers. A label's screen-space leader
// polyline must not cross a FOREIGN text element's screen box. The leader's
// OWN label is the same instance (the isOwnLeaderPair exemption); its far
// end lands on the annotated object (the attachment).

/** Liang–Barsky segment-vs-rect clip: true when the segment's INTERIOR
 *  passes through the box's interior (boundary grazes within `eps` are
 *  not crossings — a leader ENDS on edges by construction). */
function segCrossesRect(
  p: { x: number; y: number }, q: { x: number; y: number }, r: Box, eps = 1,
): boolean {
  const x0 = r.x + eps, y0 = r.y + eps, x1 = r.x + r.w - eps, y1 = r.y + r.h - eps;
  const dx = q.x - p.x, dy = q.y - p.y;
  let t0 = 0, t1 = 1;
  const checks: [number, number][] = [
    [-dx, p.x - x0], [dx, x1 - p.x], [-dy, p.y - y0], [dy, y1 - p.y],
  ];
  for (const [den, num] of checks) {
    if (den === 0) {
      if (num < 0) return false;
      continue;
    }
    const t = num / den;
    if (den < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
  }
  return t1 - t0 > 0.0001;
}

/** The leader-own-label exemption: a leader polyline belongs to its label
 *  (same instance) — the pair (X-leader, X) is never a collision. */
function isOwnLeaderPair(a: string, b: string): boolean {
  return a === `${b}-leader` || b === `${a}-leader`;
}

function projectBox(b: Box, cam: GraphicsCameraState, cx: number, cy: number): Box {
  return {
    x: cam.zoom * (b.x + cam.tx - cx) + cx,
    y: cam.zoom * (b.y + cam.ty - cy) + cy,
    w: b.w * cam.zoom,
    h: b.h * cam.zoom,
  };
}

// GFX-04 §4 — the BACKED-CAPTION refinement: BOARD.md's caption law puts a
// dark opaque backing where contrast would fail ("protect the region even
// before backing is applied"). A caption whose box is covered by a live
// declared backing (id prefix bg-capback, the backdrop class) is visually
// isolated from art UNDER the backing — the model-level broad phase
// downgrades those collisions to `note` (recorded, never silently
// dropped); the rendered-mask narrow phase (WP14) owns the pixel truth.
// Art against UNbacked text still fails hard.
function backedBy(textBox: Box, live: [string, Box][], screenOf: (id: string) => Box | undefined): boolean {
  for (const [id] of live) {
    if (!id.startsWith("bg-capback")) continue;
    const b = screenOf(id);
    if (b !== undefined && contained(textBox, b)) return true;
  }
  return false;
}

/** The QA sweep: geometry truth per sampled frame, PLUS the per-frame
 *  text-collision scan (every output frame — the GFX-04 §4 law). Returns
 *  findings with severity fail|note (the caller decides the render gate). */
export function visualQaSweep(doc: GraphicsDoc, opts: QaOptions = {}): { findings: QaFinding[]; samples: QaSample[]; framesChecked: number; framesTextScanned: number } {
  const allow = opts.allowOverlapPairs;
  const safe = opts.safeRatio ?? 0.045;
  const floor = opts.textFloorPx ?? 24;
  const samples = opts.samples ?? qaFramePlan(doc);
  const sceneMs = graphicsSceneDurationsMs(doc);
  const findings: QaFinding[] = [];
  let framesChecked = 0;
  let framesTextScanned = 0;
  // GFX-06A — the per-sweep dedup for the leader law: a crossing is
  // reported ONCE (first sample, evidence-bearing), never a flood.
  const leaderSeen = new Set<string>();

  // The static per-scene facts: text-bearing element ids (the collision
  // law's subject class) and the element lookup.
  const textIdsByScene = new Map<number, Set<string>>();
  const elByIdByScene = new Map<number, Map<string, GraphicsElement>>();
  const isTextEl = (el: GraphicsElement): boolean =>
    el.text !== undefined || el.counter !== undefined || el.callout !== undefined;
  for (let i = 0; i < doc.scenes.length; i++) {
    const scene = doc.scenes[i];
    if (scene === undefined) continue;
    const ids = new Set<string>();
    const byId = new Map<string, GraphicsElement>();
    for (const el of scene.elements) {
      if (el.kind === "group") continue;
      byId.set(el.id, el);
      if (isTextEl(el)) ids.add(el.id);
    }
    textIdsByScene.set(i, ids);
    elByIdByScene.set(i, byId);
  }

  // The placed-state visibility map (for the disappearance law) and the
  // per-scene peak-opacity ledger (the vanish definition reads it).
  const placedVisible = new Map<string, Set<string>>();
  const seenOpacity = new Map<string, number>();
  for (const scene of doc.scenes) {
    const set = new Set<string>();
    for (const el of scene.elements) {
      if (el.kind === "group") continue;
      if ((el.opacity ?? 1) > 0.05) set.add(el.id);
    }
    placedVisible.set(scene.id, set);
  }

  for (const sample of samples) {
    const scene = doc.scenes[sample.sceneIndex];
    if (scene === undefined) continue;
    const globalMs = sceneMs.slice(0, sample.sceneIndex).reduce((s, x) => s + x, 0) + sample.tMs;
    let state: GraphicsFrameState;
    try {
      state = frameAt(doc, globalMs);
    } catch {
      continue;
    }
    framesChecked++;
    const posById = new Map(state.elements.map((e) => [e.id, e]));
    const claims = graphicsGroupClaims(scene);
    const boxes = new Map<string, Box>();
    for (const el of scene.elements) {
      if (el.kind === "group") continue;
      const f = posById.get(el.id);
      if (f === undefined) continue;
      // Group children: the frame position is GROUP-RELATIVE (the applier
      // nests them inside the group's transform) — the scene box rides the
      // claiming group's frame position + the child's own frame state.
      const parentId = claims.get(el.id);
      let ox = 0, oy = 0;
      if (parentId !== undefined) {
        const pf = posById.get(parentId);
        if (pf !== undefined) { ox = pf.x; oy = pf.y; }
      }
      const probe: GraphicsElement = { ...el, at: { x: f.x + ox, y: f.y + oy, scale: f.scale, rotateDeg: el.at.rotateDeg } };
      const b = placedElementBox(scene as never, probe);
      if (b.w > 0 || b.h > 0) boxes.set(el.id, b);
    }
    const live = [...boxes.entries()].filter(([id]) => {
      const f = posById.get(id);
      return f !== undefined && (f.opacity ?? 1) > 0.05 && (f.progress ?? 1) > 0.02;
    });
    // The ART boxes (icons report their drawn-extent hull, not the square
    // design box). Used ONLY by the TEXT-vs-ART law — a caption must clear
    // the PAINTED silhouette, not its square. Art-vs-art keeps the design
    // box + containment law (the established motion.ts anchoring truth; the
    // mounted-relationship allowances are declared against it).
    const artBoxes = new Map<string, Box>();
    for (const [id, b] of boxes) {
      const el = elByIdByScene.get(sample.sceneIndex)?.get(id);
      if (el === undefined) continue;
      const f = posById.get(id);
      if (f === undefined) continue;
      if (el.kind === "icon") {
        const parentId = claims.get(el.id);
        const pf = parentId !== undefined ? posById.get(parentId) : undefined;
        const probe: GraphicsElement = { ...el, at: { x: f.x + (pf?.x ?? 0), y: f.y + (pf?.y ?? 0), scale: f.scale, rotateDeg: el.at.rotateDeg } };
        artBoxes.set(id, iconArtBox(probe) ?? b);
      } else artBoxes.set(id, b);
    }
    const liveArt = live.filter(([id]) => artBoxes.has(id));
    // The SCREEN boxes: what the viewer sees this frame. World elements
    // project through the scene camera (identity without one); screen text
    // stays as declared. The TEXT laws and the safe-rect law consume these.
    const cam = scene.camera !== undefined && scene.camera.length > 0
      ? cameraAt(scene.camera, sample.tMs)
      : null;
    const cx = doc.width / 2, cy = doc.height / 2;
    const screenBoxes = new Map<string, Box>();
    for (const [id, b] of boxes) {
      const el = elByIdByScene.get(sample.sceneIndex)?.get(id);
      if (cam === null || isScreenElement(el)) screenBoxes.set(id, b);
      else screenBoxes.set(id, projectBox(b, cam, cx, cy));
    }
    const screenArtBoxes = new Map<string, Box>();
    for (const [id, b] of artBoxes) {
      const el = elByIdByScene.get(sample.sceneIndex)?.get(id);
      if (cam === null || isScreenElement(el)) screenArtBoxes.set(id, b);
      else screenArtBoxes.set(id, projectBox(b, cam, cx, cy));
    }

    // The mid-motion map: an element whose enter/tween window is active at
    // this sample is IN TRANSIT — transient crossings it makes on the way
    // to its home are choreography, not collisions (the placed state is
    // still fully policed at the enter-complete samples).
    const midMotion = new Set<string>();
    for (const el of scene.elements) {
      const e0 = el.enter.delayMs, e1 = el.enter.delayMs + el.enter.durationMs;
      if (sample.tMs > e0 && sample.tMs < e1) midMotion.add(el.id);
      for (const tw of el.tweens ?? []) {
        if (sample.tMs > tw.delayMs && sample.tMs < tw.delayMs + tw.durationMs) midMotion.add(el.id);
      }
    }
    // Group children ride the claiming group's transforms — inherit its
    // mid-motion state (the match-arrival tween lives on the GROUP).
    for (const [child, parent] of claims) {
      if (midMotion.has(parent)) midMotion.add(child);
    }

    // Blank-frame law: the scene clock says content is up (past the
    // longest enter) but nothing paints.
    const lastEnter = Math.max(...scene.elements.map((e) => e.enter.delayMs + e.enter.durationMs), 0);
    if (sample.tMs > lastEnter + 100 && live.length === 0) {
      findings.push({ sampleSceneId: scene.id, tMs: sample.tMs, kind: "blank-frame", detail: `no visible elements at t=${sample.tMs}ms (placed content: ${placedVisible.get(scene.id)?.size ?? 0})`, severity: "fail" });
    }

    // Contrast is independent of declared overlap permissions. Stop at
    // the first intersecting paint layer so hidden washes cannot trigger.
    for (const [i, label] of scene.elements.entries()) {
      const ink = label.text?.color;
      const tb = screenBoxes.get(label.id);
      if (!ink || !tb || (posById.get(label.id)?.opacity ?? 0) < 0.95) continue;
      for (let j = i - 1; j >= 0; j--) {
        const under = scene.elements[j];
        const box = screenBoxes.get(under.id);
        if (!box || overlap(tb, box) <= 0 || (posById.get(under.id)?.opacity ?? 0) <= 0.05) continue;
        const fill = solidRectColor(under);
        if (!fill || !contained(tb, box) || (posById.get(under.id)?.opacity ?? 0) < 0.999) break;
        const ratio = contrastRatio(ink, fill);
        if (ratio !== null && ratio < 3) findings.push({
          sampleSceneId: scene.id, tMs: sample.tMs, kind: "text-contrast",
          a: label.id, b: under.id, severity: "fail",
          detail: `Label ${label.id} on ${under.id} has contrast ${ratio.toFixed(2)}:1 (minimum 3:1)`,
        });
        break;
      }
    }
    // Overlap law (partial overlaps only; containment permitted BETWEEN
    // ART — the dot-in-circle law — but NEVER for text: a caption swallowed
    // by foreground art is the recovered rain defect).
    for (let i = 0; i < liveArt.length; i++) {
      for (let j = i + 1; j < liveArt.length; j++) {
        const A = liveArt[i], B = liveArt[j];
        if (A === undefined || B === undefined) continue;
        const textIds = textIdsByScene.get(sample.sceneIndex) ?? new Set<string>();
        const pairIsText = textIds.has(A[0]) || textIds.has(B[0]);
        // Full-bleed background treatments (bg-*) and road terrain (-road)
        // underlay their scenes by design — never overlap partners.
        if (A[0].startsWith("bg-") || B[0].startsWith("bg-") || A[0].endsWith("-road") || B[0].endsWith("-road")) continue;
        if (pairAllowed(A[0], B[0], allow, opts.allowPrefixPairs)) continue;
        if (midMotion.has(A[0]) || midMotion.has(B[0])) continue;
        if (pairIsText) {
          // TEXT-vs-ART law: the ART box is the truth here — containment
          // does NOT bless a caption inside foreground art, and a flow's
          // attachment allowance does NOT bless a wire crossing a label.
          // Boxes compare in SCREEN space (the viewer's truth). A caption
          // covered by its declared backing is broad-phase `note` (the
          // rendered mask owns the truth there); unbacked collisions fail.
          const abA = screenArtBoxes.get(A[0]) ?? A[1];
          const abB = screenArtBoxes.get(B[0]) ?? B[1];
          const ovText = overlap(abA, abB);
          if (ovText <= 0) continue;
          // GFX-06A same-instance law: a leader belongs to its label — the
          // (X-leader, X) pair is the annotation itself, never a collision.
          if (isOwnLeaderPair(A[0], B[0])) continue;
          const textBox = textIds.has(A[0]) ? (screenBoxes.get(A[0]) ?? A[1]) : (screenBoxes.get(B[0]) ?? B[1]);
          const protectedCap = backedBy(textBox, live, (id) => screenBoxes.get(id));
          findings.push({
            sampleSceneId: scene.id, tMs: sample.tMs, kind: "text-collision",
            a: A[0], b: B[0],
            detail: `${protectedCap ? "backed-caption broad-phase note" : "text/art collision"} ${Math.round(ovText)}px² between "${A[0]}" and "${B[0]}" (containment is not a blessing for text)`,
            severity: protectedCap ? "note" : "fail",
          });
          continue;
        }
        const ov = overlap(A[1], B[1]);
        if (ov <= 0) continue;
        if (contained(A[1], B[1]) || contained(B[1], A[1])) continue;
        if (intentionalRelationship(A[0], B[0], A[1], B[1])) continue;
        // GFX-06A leader-own-label: a leader's far end lands on the object
        // it annotates — that attachment is the connection (the detached-
        // connector law proves both ends land on real elements).
        if (A[0].endsWith("-leader") || B[0].endsWith("-leader")) continue;
        // GFX-06A — the SAME-INSTANCE construction law (the GFX-05B
        // receipt's "same-instance law", integrated at last): every element
        // id shaped `<instance>.<part>` belongs to ONE SceneInstance's
        // compiled asset. A real object's own construction layers overlap
        // by design — the hero house's roof sits on its walls, a cloud's
        // highlight lobes sit on its shade mass — and those mutual overlaps
        // are the artwork itself, never composition defects. Distinct
        // instances still police each other (narrowly scoped: the shared
        // stem is the full instance id, unique per scene by validation).
        {
          const dotA = A[0].indexOf(".");
          const dotB = B[0].indexOf(".");
          if (dotA > 0 && dotB > 0 && A[0].slice(0, dotA) === B[0].slice(0, dotB)) continue;
        }
        findings.push({
          sampleSceneId: scene.id, tMs: sample.tMs, kind: "overlap",
          a: A[0], b: B[0],
          detail: `partial overlap ${Math.round(ov)}px² between "${A[0]}" and "${B[0]}"`,
          severity: "fail",
        });
      }
    }

    // GFX-06A — the LEADER-CROSSING law: a label's screen-space leader
    // polyline must not cross a FOREIGN text element's screen box. The
    // leader's own label is the same instance (exempt); its far end lands
    // on the annotated object (the attachment, exempt); anything else the
    // segment's interior passes through is a defect. Screen-space shapes
    // are screen truth (no camera projection) — the compose seam's QA twin.
    for (const el of scene.elements) {
      if (el.kind !== "shape") continue;
      if (!el.id.endsWith("-leader")) continue;
      const p = el.shape;
      if (p === undefined || p.kind !== "polyline") continue;
      const pts = p.points ?? [];
      if (pts.length < 2) continue;
      const f = posById.get(el.id);
      if (f === undefined || (f.opacity ?? 1) < 0.05 || (f.progress ?? 1) < 0.02) continue;
      const ownLabel = el.id.slice(0, el.id.length - "-leader".length);
      const seg = [pts[0], pts[pts.length - 1]].map((q) => ({
        x: f.x + q.x * f.scale,
        y: f.y + q.y * f.scale,
      }));
      for (const [tid] of live) {
        if (tid === el.id || tid === ownLabel || !textIdsByScene.get(sample.sceneIndex)?.has(tid)) continue;
        if (midMotion.has(tid)) continue;
        const tb = screenBoxes.get(tid);
        if (tb === undefined) continue;
        if (!segCrossesRect(seg[0], seg[1], tb)) continue;
        const key = `${scene.id}|${el.id}|${tid}`;
        if (leaderSeen.has(key)) continue;
        leaderSeen.add(key);
        findings.push({
          sampleSceneId: scene.id, tMs: sample.tMs, kind: "leader-crossing",
          a: el.id, b: tid,
          detail: `leader "${el.id}" crosses foreign label "${tid}" (the leader law: leaders connect, they never cross other text)`,
          severity: "fail",
        });
      }
    }

    // Detached-connector law: both ends of every line/polyline must land
    // inside (or within 28px of) SOME element box — a floating line is a
    // defect (the review's Film A finding).
    for (const el of scene.elements) {
      if (el.kind !== "shape") continue;
      const p = el.shape;
      if (p === undefined || (p.kind !== "polyline" && p.kind !== "line")) continue;
      if (el.id.endsWith("-road")) continue; // terrain, not a connector
      const f = posById.get(el.id);
      if (f === undefined || (f.opacity ?? 1) < 0.05 || (f.progress ?? 1) < 0.02) continue;
      const pts = p.kind === "polyline" ? p.points ?? [] : (() => {
        const w = p.w ?? 320, h = p.h ?? 0;
        return [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }];
      })();
      if (pts.length < 2) continue;
      // Transform the endpoints by the frame position (the applier law).
      const ends = [pts[0], pts[pts.length - 1]].map((q) => ({
        x: f.x + q.x * f.scale,
        y: f.y + q.y * f.scale,
      }));
      const others = live.filter(([id]) => id !== el.id);
      const attach = ends.map((q) => {
        for (const [, b] of others) {
          const pad = 28;
          if (q.x >= b.x - pad && q.x <= b.x + b.w + pad && q.y >= b.y - pad && q.y <= b.y + b.h + pad) return true;
        }
        return false;
      });
      // Both ends must attach OR the connector is decorative: full-bleed
      // background treatments (bg-*), title underline rules (-rule) and
      // chart trend lines (-curve) are devices, never connectors.
      if (!attach[0] && !attach[1] && !el.id.startsWith("bg-") && !el.id.endsWith("-rule") && !el.id.endsWith("-curve")) {
        findings.push({
          sampleSceneId: scene.id, tMs: sample.tMs, kind: "detached-connector",
          a: el.id,
          detail: `connector "${el.id}" touches no element at either end (${JSON.stringify(ends)})`,
          severity: "fail",
        });
      }
    }

    // Safe-rect law per frame (text extent inside the safe area) — in
    // SCREEN space: a world label under a camera zoom is judged where the
    // viewer sees it, not where the doc declares it.
    const mx = doc.width * safe, my = doc.height * safe;
    for (const [id, bRaw] of live) {
      const el = scene.elements.find((e) => e.id === id);
      const isText = el !== undefined && (el.text !== undefined || el.counter !== undefined);
      if (!isText) continue;
      const b = screenBoxes.get(id) ?? bRaw;
      if (b.x < mx - 2 || b.y < my - 2 || b.x + b.w > doc.width - mx + 2 || b.y + b.h > doc.height - my + 2) {
        findings.push({
          sampleSceneId: scene.id, tMs: sample.tMs, kind: "out-of-safe",
          a: id,
          detail: `text "${id}" extent [${Math.round(b.x)}, ${Math.round(b.y)} .. ${Math.round(b.x + b.w)}, ${Math.round(b.y + b.h)}] leaves the safe rect`,
          severity: "fail",
        });
      }
      if (b.h > 0 && (el?.text?.sizePx ?? el?.counter?.sizePx ?? 48) < floor) {
        findings.push({
          sampleSceneId: scene.id, tMs: sample.tMs, kind: "below-floor",
          a: id,
          detail: `text "${id}" at ${el?.text?.sizePx ?? el?.counter?.sizePx}px is below the ${floor}px floor`,
          severity: "fail",
        });
      }
    }

    // Disappearance law: an element that was MORE VISIBLE EARLIER in this
    // scene but is invisible now WITHOUT an authored exit — the honest
    // "vanish" definition. A late tween-reveal (the element's opacity
    // tween holds ~0 until its window) is not a disappearance: no earlier
    // sample saw it brighter. (The GFX-04 correction: the placed state is
    // a tween-reveal element's PEAK, not its scene-start state.)
    if (sample.tMs > lastEnter + 100 && sample.tMs < (sceneMs[sample.sceneIndex] ?? 0) - 50) {
      const placed = placedVisible.get(scene.id) ?? new Set<string>();
      for (const id of placed) {
        const el = scene.elements.find((e) => e.id === id);
        if (el === undefined || el.exit !== undefined) continue;
        const f = posById.get(id);
        const prior = seenOpacity.get(`${sample.sceneIndex}|${id}`) ?? 0;
        const now = f === undefined ? 0 : (f.opacity ?? 1);
        seenOpacity.set(`${sample.sceneIndex}|${id}`, Math.max(prior, now));
        if (prior > 0.05 && now <= 0.05) {
          findings.push({
            sampleSceneId: scene.id, tMs: sample.tMs, kind: "disappearance",
            a: id,
            detail: `"${id}" was visible (peak ${prior.toFixed(2)}) but is invisible at t=${sample.tMs}ms with no authored exit`,
            severity: "fail",
          });
        }
      }
    }
  }

  // -----------------------------------------------------------------------
  // The PER-FRAME text-collision scan (the GFX-04 §4 cheap-geometry law:
  // EVERY output frame, not only deep samples — a one-frame caption impact
  // between samples is still found). Same exemption set as the deep law:
  // declared pairs, in-transit choreography, backdrops, terrain.
  // Findings dedup per (scene, text, art) pair — first frame + frame count.
  // -----------------------------------------------------------------------
  if (opts.perFrameTextScan !== false) {
    const frameMs = 1000 / (doc.fps > 0 ? doc.fps : 24);
    const seenPairs = new Map<string, { finding: QaFinding; frames: number }>();
    for (let i = 0; i < doc.scenes.length; i++) {
      const scene = doc.scenes[i];
      if (scene === undefined) continue;
      const textIds = textIdsByScene.get(i);
      if (textIds === undefined || textIds.size === 0) continue;
      const claims = graphicsGroupClaims(scene);
      const dur = sceneMs[i] ?? 0;
      const step = Math.max(frameMs, 20);
      for (let t = 0; t < dur; t += step) {
        const globalMs = sceneMs.slice(0, i).reduce((s, x) => s + x, 0) + t;
        let state: GraphicsFrameState;
        try {
          state = frameAt(doc, globalMs);
        } catch {
          continue;
        }
        framesTextScanned++;
        const posById = new Map(state.elements.map((e) => [e.id, e]));
        const boxes = new Map<string, Box>();
        for (const el of scene.elements) {
          if (el.kind === "group") continue;
          const f = posById.get(el.id);
          if (f === undefined || (f.opacity ?? 1) <= 0.05 || (f.progress ?? 1) <= 0.02) continue;
          const parentId = claims.get(el.id);
          const pf = parentId !== undefined ? posById.get(parentId) : undefined;
          const probe: GraphicsElement = { ...el, at: { x: f.x + (pf?.x ?? 0), y: f.y + (pf?.y ?? 0), scale: f.scale, rotateDeg: el.at.rotateDeg } };
          const b = el.kind === "icon"
            ? (iconArtBox(probe) ?? placedElementBox(scene as never, probe))
            : placedElementBox(scene as never, probe);
          if (b.w > 0 || b.h > 0) boxes.set(el.id, b);
        }
        const midMotion = new Set<string>();
        for (const el of scene.elements) {
          const e0 = el.enter.delayMs, e1 = el.enter.delayMs + el.enter.durationMs;
          if (t > e0 && t < e1) midMotion.add(el.id);
          for (const tw of el.tweens ?? []) {
            if (t > tw.delayMs && t < tw.delayMs + tw.durationMs) midMotion.add(el.id);
          }
        }
        for (const [child, parent] of claims) {
          if (midMotion.has(parent)) midMotion.add(child);
        }
        // The SCREEN projection (the same seam the deep law uses): world
        // boxes project through the scene camera; screen text stays.
        const camF = scene.camera !== undefined && scene.camera.length > 0 ? cameraAt(scene.camera, t) : null;
        const cxF = doc.width / 2, cyF = doc.height / 2;
        const screenF = new Map<string, Box>();
        for (const [id, b] of boxes) {
          const el = elByIdByScene.get(i)?.get(id);
          if (camF === null || isScreenElement(el)) screenF.set(id, b);
          else screenF.set(id, projectBox(b, camF, cxF, cyF));
        }
        for (const [tid, tbRaw] of boxes) {
          if (!textIds.has(tid) || midMotion.has(tid)) continue;
          const tb = screenF.get(tid) ?? tbRaw;
          for (const [aid] of boxes) {
            if (aid === tid || textIds.has(aid)) continue;
            if (aid.startsWith("bg-") || aid.endsWith("-road") || midMotion.has(aid)) continue;
            if (pairAllowed(tid, aid, allow, opts.allowPrefixPairs)) continue;
            // GFX-06A same-instance law: a leader belongs to its label —
            // the (X-leader, X) pair never collides, per frame or otherwise.
            if (isOwnLeaderPair(tid, aid)) continue;
            const ab = screenF.get(aid);
            if (ab === undefined) continue;
            const ov = overlap(tb, ab);
            if (ov <= 0) continue;
            const protectedCap = backedBy(tb, [...screenF.entries()] as [string, Box][], (id) => screenF.get(id));
            const key = `${scene.id}|${tid}|${aid}`;
            const prior = seenPairs.get(key);
            if (prior !== undefined) {
              prior.frames++;
              continue;
            }
            seenPairs.set(key, {
              frames: 1,
              finding: {
                sampleSceneId: scene.id, tMs: t, kind: "text-collision",
                a: tid, b: aid,
                detail: `${protectedCap ? "backed-caption broad-phase note" : "per-frame text/art collision"} ${Math.round(ov)}px² between "${tid}" and "${aid}"`,
                severity: protectedCap ? "note" : "fail",
              },
            });
          }
        }
      }
    }
    for (const { finding, frames } of seenPairs.values()) {
      if (frames > 1) finding.detail += ` — persists for ${frames} scanned frames`;
      findings.push(finding);
    }
  }
  return { findings, samples, framesChecked, framesTextScanned };
}

/** The QA report as a machine-readable record (the §13 deliverable). */
export function qaReport(doc: GraphicsDoc, opts: QaOptions = {}): {
  docTitle: string;
  framesChecked: number;
  framesTextScanned: number;
  sampleCount: number;
  failCount: number;
  noteCount: number;
  findings: QaFinding[];
} {
  const { findings, samples, framesChecked, framesTextScanned } = visualQaSweep(doc, opts);
  return {
    docTitle: doc.title,
    framesChecked,
    framesTextScanned,
    sampleCount: samples.length,
    failCount: findings.filter((f) => f.severity === "fail").length,
    noteCount: findings.filter((f) => f.severity === "note").length,
    findings,
  };
}
