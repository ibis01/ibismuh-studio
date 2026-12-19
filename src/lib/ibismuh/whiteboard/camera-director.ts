// W5 — the content-driven camera director (S120 §3 W5).
//
// The whiteboard camera has ONE motion source today: the permanent
// Lissajous drift (timing.ts cameraDrift) — load-bearing for the QC
// frozen-frame/static-shot lenses, but blind to CONTENT: the viewport
// wanders the same Lissajous whether the board shows one label or a
// four-beat diagram. This module is the content-driven director: focus
// rects derived from the BEAT PLAN (W2's planner — one planner, two
// consumers), framing before each beat's first stroke, eased travel
// between rects, rest at every stroke onset.
//
// The demotion law (the drift tension, landed in the SAME slice): the
// drift becomes the NO-CAMERA-KEYS fallback only — a scene carrying
// camera keys (the director's or the author's) rides them with NO drift;
// a cameraless scene keeps today's behavior byte-for-byte (the W1
// baseline pin). The pen-tip truth is architectural: the hand lives
// INSIDE the camera group (wb-page), so the tip tracks its path point
// under any camera motion — the S64 drift receipts proved it.
//
// Pure: no fs, no DOM, no clock. Deterministic: same scene in → same
// keys out, byte-identical (the suite pins the double-run).
import { planBeats, type PlanBeatsOptions } from "./beat-plan";
import { groupsForBeat } from "./semantic-groups";
import type { AnimationEvent, CameraEvent, WhiteboardScene } from "./storyboard";
import { eventPlacementKey, placementKey } from "./storyboard";
import type { AssetGeometry } from "./timing";

/** Travel floor: a reframe shorter than this reads as a jump-cut. The
 *  studio's own key UI inserts 800ms travels — manual keys clear it. */
export const CAMERA_MIN_TRAVEL_MS = 420;

// The premium travel derivation (spec step 6): a move's duration reads at
// its own magnitude — base + per-1000-units of center distance + per-0.3
// of scale change — clamped to the same 1400ms ceiling the legacy law
// rides, and always ≥ the min-travel floor.
export const CAMERA_TRAVEL_BASE_MS = 520;
export const CAMERA_TRAVEL_PER_1000_UNITS = 420;
export const CAMERA_TRAVEL_PER_ZOOM_MS = 900;
export const CAMERA_TRAVEL_MAX_MS = 1400;
/** The post-arrival hold: the camera settles this long before the beat's
 *  pen lands (the "stable during active writing" law's arrival side). */
export const CAMERA_POST_ARRIVAL_MS = 300;

/** The zoom-speed wall: |Δscale| per second of travel. A full 1→1.6
 *  punch needs ≥ 1.5s — fast enough to feel deliberate, slow enough to
 *  track. */
export const CAMERA_MAX_ZOOM_PER_SEC = 0.4;

/** The safe margin (scene units) the viewport must keep inside the board:
 *  the world painted behind the board is 3W×3H (wb-page), so the REAL
 *  wall is the board's own edge with breathing room. */
export const CAMERA_SAFE_MARGIN = 24;

/** Zoom clamps: the director only zooms IN (the board fills the frame at
 *  scale 1; beyond 1.6 the strokes get too wide for the pen aesthetic). */
export const CAMERA_SCALE_MIN = 1;
export const CAMERA_SCALE_MAX = 1.6;

/** Focus-rect padding: a fraction of the rect's larger side (min floor),
 *  so ink never touches the viewport edge. G10/G11 (2026-12-01): was
 *  0.18/40 — the padded union landed near full-board span, the framing
 *  clamped to ~scale 1.0, and the round-7 frame audit read the boards as
 *  "content in one small cluster, 60-80% dead space". 0.10/32 keeps ink
 *  off the edge with genre-typical tightness — the content fills the
 *  frame at rest. */
export const CAMERA_RECT_PAD_RATIO = 0.1;
export const CAMERA_RECT_PAD_MIN = 32;

export interface CameraFocusRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The beat plan's shape, narrowed to what the director reads. Phase B —
 *  `placementKeys` is the placement-identity addressing (the camera frames
 *  INSTANCES; the legacy key IS the assetId). `id`/`phrase` are the beat's
 *  stable id and its spoken text — the DECLARED semantic layer (the
 *  semanticGroups metadata's beatId binding, the 2026-12-07 external
 *  review's P1-1) addresses the camera through them. */
interface DirectedBeat {
  id: string;
  phrase: string;
  assetIds: string[];
  placementKeys: string[];
  startMs: number;
  endMs: number;
}

/** The transformed bounding box of one PLACED INSTANCE (sampled through the
 *  real flattened geometry — the same points the pen rides). Phase B — the
 *  instance is addressed by its placement key; the geometry rides the
 *  placement's own assetId. */
function assetBBox(
  scene: WhiteboardScene,
  placementKeyStr: string,
  geometry: Map<string, AssetGeometry>
): CameraFocusRect | null {
  const pl = scene.placements.find((p) => placementKey(p) === placementKeyStr);
  const geo = pl ? geometry.get(pl.assetId) : undefined;
  if (!pl || !geo) return null;
  const base = pl.placement;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const segs of geo.paths.values()) {
    for (const seg of segs) {
      for (const pt of seg.points) {
        const cos = Math.cos((base.rotateDeg * Math.PI) / 180);
        const sin = Math.sin((base.rotateDeg * Math.PI) / 180);
        const sx = pt.x * base.scale;
        const sy = pt.y * base.scale;
        const x = base.x + sx * cos - sy * sin;
        const y = base.y + sx * sin + sy * cos;
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
  }
  if (!Number.isFinite(x0)) return null;
  return { x0, y0, x1, y1 };
}

function unionRect(a: CameraFocusRect | null, b: CameraFocusRect | null): CameraFocusRect | null {
  if (!a) return b;
  if (!b) return a;
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}

/** THE DECLARED LAYER (the review's P1-1 — "the camera holds the narrated
 *  group"): a cluster whose semanticGroups metadata names this beat IS the
 *  beat's subject — the camera frames the DECLARED claim's bounds, not the
 *  schedule's inference. The binding is deterministic, two laws, both from
 *  the metadata's own beatId field:
 *    1. EXACT — meta.beatId equals the plan's stable beat id (`beat-3`);
 *    2. PHRASE — the declared label appears as a WHOLE WORD (case-
 *       insensitive) in the beat's spoken phrase. The recipe layer authors
 *       content labels ("system" on the transport board, "stages" on the
 *       process lane) — the same word the narrator says when the cluster
 *       is the subject. No randomness, no clock, no fuzzy scores: a fixed
 *       text predicate, evaluated per beat in plan order.
 *  A group binding SEVERAL beats (its label spoken twice) rides each beat
 *  that speaks it — the declared claim stays framed while it is the
 *  subject, whatever the schedule's window split says.
 *
 *  Bounds ride the director's own geometric truth: the members' placed,
 *  transformed bboxes sampled through the REAL flattened geometry (the
 *  same points the pen rides — assetBBox), never an approximate viewBox.
 *  Returns null when no group declares the beat or no member resolves —
 *  the caller falls back to the schedule's inference, and a scene without
 *  semantic metadata behaves BYTE-IDENTICALLY to the pre-wiring law (the
 *  additive law — every existing pin is the regression proof). PURE. */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function declaredRectForBeat(
  scene: WhiteboardScene,
  beat: { id: string; phrase: string },
  geometry: Map<string, AssetGeometry>
): CameraFocusRect | null {
  const entries = Object.entries(scene.semanticGroups ?? {});
  if (entries.length === 0) return null;
  const exact = groupsForBeat(scene, beat.id).map((g) => g.key);
  const exactSet = new Set(exact);
  const byPhrase: string[] = [];
  for (const [key, meta] of entries) {
    if (exactSet.has(key) || meta.beatId === undefined) continue;
    // Whole-word, case-insensitive, bounded by the id charset — a fixed
    // text predicate, never a similarity score.
    if (new RegExp(`\\b${escapeRegExp(meta.beatId)}\\b`, "i").test(beat.phrase)) byPhrase.push(key);
  }
  const declaredKeys = [...exact, ...byPhrase];
  if (declaredKeys.length === 0) return null;
  // The members' identity keys (the metadata's roster — validated against
  // the scene's placements by the validator, but read fail-closed here:
  // an unresolvable member simply contributes nothing).
  const memberKeys = new Set<string>();
  for (const gk of declaredKeys) {
    const meta = scene.semanticGroups?.[gk];
    if (!meta) continue;
    for (const m of meta.members) memberKeys.add(m);
  }
  let u: CameraFocusRect | null = null;
  for (const k of memberKeys) u = unionRect(u, assetBBox(scene, k, geometry));
  return u;
}

/** WB-03B §10 — exported so an AUTHORED camera sequence (the benchmark's
 *  directed arm) frames its regions through the director's OWN padding law
 *  (one pad derivation — the authored keys and the derived keys agree by
 *  construction). Pure. */
export function padRect(r: CameraFocusRect): CameraFocusRect {
  const pad = Math.max(CAMERA_RECT_PAD_MIN, CAMERA_RECT_PAD_RATIO * Math.max(r.x1 - r.x0, r.y1 - r.y0));
  return { x0: r.x0 - pad, y0: r.y0 - pad, x1: r.x1 + pad, y1: r.y1 + pad };
}

/** The framing one focus rect demands: viewport (W/s × H/s) contains the
 *  rect, center clamped so the viewport stays inside the board. */
export function framingFor(rect: CameraFocusRect, width: number, height: number): { cx: number; cy: number; scale: number } {
  const w = Math.max(1, rect.x1 - rect.x0);
  const h = Math.max(1, rect.y1 - rect.y0);
  const scale = Math.min(CAMERA_SCALE_MAX, Math.max(CAMERA_SCALE_MIN, Math.min(width / w, height / h)));
  const halfW = width / (2 * scale);
  const halfH = height / (2 * scale);
  const cx = Math.min(Math.max((rect.x0 + rect.x1) / 2, halfW), width - halfW);
  const cy = Math.min(Math.max((rect.y0 + rect.y1) / 2, halfH), height - halfH);
  return { cx: Math.round(cx * 1000) / 1000, cy: Math.round(cy * 1000) / 1000, scale: Math.round(scale * 1000) / 1000 };
}

/** Each beat's stroke ONSET: the earliest pen event whose asset the beat
 *  owns. The camera must rest by then (the stable writing window). */
function beatOnsets(beats: DirectedBeat[], events: AnimationEvent[]): number[] {
  // Phase B — the owner map is keyed by PLACEMENT identity (an event's
  // address); the legacy key IS the assetId.
  const owner = new Map<string, number>();
  beats.forEach((b, i) => {
    for (const k of b.placementKeys) if (!owner.has(k)) owner.set(k, i);
  });
  const onsets = beats.map(() => Number.POSITIVE_INFINITY);
  for (const e of events) {
    if (e.type !== "draw_path" && e.type !== "write_text") continue;
    const beat = owner.get(eventPlacementKey(e));
    if (beat === undefined) continue;
    if (e.startMs < onsets[beat]) onsets[beat] = e.startMs;
  }
  return onsets;
}

/** Every stroke onset, sorted — the travel windows may not CONTAIN one
 *  (the onset-stability policy the director obeys by construction). */
function penOnsets(events: AnimationEvent[]): number[] {
  return events
    .filter((e) => e.type === "draw_path" || e.type === "write_text")
    .map((e) => e.startMs)
    .sort((a, b) => a - b);
}

/** directCamera — the beat plan → CameraEvent[]. Returns [] when the
 *  scene has no content-driven story to frame (≤1 beat): the drift
 *  fallback stays (the demotion law). Keys[0] frames beat 0 from the
 *  scene's first frame; every later key's travel COMPLETES by its beat's
 *  stroke onset (the camera rests when the pen lands).
 *
 *  G14 — `carryRect`: the accumulated board a continuous scene inherits
 *  (render/preview compute it through carryRectFor). When present, the
 *  scene OPENS on the carry-union framing (the cut lands on the whole
 *  accumulated board — not a decapitated slice of it) and pushes to the
 *  content framing over a long eased window: the genre's signature
 *  accumulate-then-push move. The push rides the G8 carve-out class
 *  (Δ ≤ 0.25, ≥ 2400ms), so onset-stability holds by construction. */
export function directCamera(
  scene: WhiteboardScene,
  width: number,
  height: number,
  durationMs: number,
  geometry: Map<string, AssetGeometry>,
  events: AnimationEvent[],
  opts?: Omit<PlanBeatsOptions, "durationMs" | "geometry"> & { carryRect?: CameraFocusRect | null }
): CameraEvent[] {
  if (!(durationMs > 0)) return [];
  const carryRect = opts?.carryRect ?? null;
  const beats = planBeats(scene, { durationMs, geometry, ...opts }) as DirectedBeat[];
  if (beats.length === 0) return [];
  // G3 (2026-11-30) — the single-beat adoption. Pre-G3 these scenes
  // returned [] and rode the blind drift at FULL-FRAME: one small icon
  // centered in a 1920×1080 void — the frame audit's "sparse board"
  // reading (defect #2/#5 compound: the content never fills the frame,
  // and the camera never acknowledges it). Now a one-beat scene gets
  // exactly ONE framing key — the beat's own union rect through the SAME
  // pad/framing/containment law the multi-beat keys ride, placed at t=0
  // with no travel. The decline survives ONLY for scenes with no drawable
  // geometry to frame (rect null): those keep the drift fallback
  // byte-for-byte. cameraAt's keyed lane adds the content-anchored breath,
  // so the QC motion floor is unchanged (breath ≡ the calibrated drift).
  if (beats.length === 1) {
    // P1-1 — the declared layer rides the single-beat path too: a cluster
    // that DECLARES itself this beat's subject frames instead of the
    // schedule's inference (the declared claim wins; null = inference,
    // byte-identical).
    let solo: CameraFocusRect | null = declaredRectForBeat(scene, beats[0], geometry);
    if (!solo) for (const k of beats[0].placementKeys) solo = unionRect(solo, assetBBox(scene, k, geometry));
    if (!solo) return [];
    const f = framingFor(padRect(solo), width, height);
    // G14 — the carry opening: frame the ACCUMULATED board (carry ∪
    // content), then push. The wide scale never sits below f−0.25 (the
    // carve-out bound) — when the carry union is tighter than that, its
    // own framing wins and the push is correspondingly gentler.
    let wideScale: number | null = null;
    let wideCx = 0;
    let wideCy = 0;
    if (carryRect) {
      const carryUnion = unionRect(carryRect, solo);
      const carryF = carryUnion ? framingFor(padRect(carryUnion), width, height) : null;
      if (carryF) {
        wideScale = Math.max(CAMERA_SCALE_MIN, Math.round(Math.max(carryF.scale, f.scale - 0.25) * 1000) / 1000);
        const halfW = width / (2 * wideScale);
        const halfH = height / (2 * wideScale);
        wideCx = Math.min(Math.max(carryF.cx, halfW), width - halfW);
        wideCy = Math.min(Math.max(carryF.cy, halfH), height - halfH);
      }
    }
    // G8 — the SLOW PUSH-IN. G3's single static key framed the content but
    // never MOVED — three consecutive frame audits read it as "static
    // camera, the fix did not land": a reframe at t=0 is invisible in
    // playback, and the genre's device is the gradual push while the hand
    // draws. When the framing meaningfully zooms (scale > 1.12) and the
    // scene has room (≥ 4s with ≥ 2.65s of push window), the scene opens
    // slightly wider and pushes to the content framing over a long eased
    // window — a ≤ 0.18-scale move, exempt from onset-stability under the
    // G8 carve-out. A carry opening replaces the −0.18 wide key (the
    // accumulated board IS the wide framing). Short scenes or near-flat
    // framings keep the G3 single key byte-for-byte.
    const opensWide = wideScale !== null ? wideScale < f.scale - 0.02 : f.scale > 1.12;
    if (opensWide && durationMs >= 4000) {
      const ws =
        wideScale ?? Math.max(CAMERA_SCALE_MIN, Math.round((f.scale - 0.18) * 1000) / 1000);
      const halfW = width / (2 * ws);
      const halfH = height / (2 * ws);
      const cxw = Math.min(Math.max(wideScale !== null ? wideCx : f.cx, halfW), width - halfW);
      const cyw = Math.min(Math.max(wideScale !== null ? wideCy : f.cy, halfH), height - halfH);
      const travelStart = Math.min(1500, Math.round(durationMs * 0.25));
      const room = durationMs - travelStart - 250;
      if (room >= 2400) {
        return [
          { cx: Math.round(cxw * 1000) / 1000, cy: Math.round(cyw * 1000) / 1000, scale: ws, startMs: 0, durationMs: 0 },
          { ...f, startMs: travelStart, durationMs: Math.min(Math.max(2400, Math.round(durationMs * 0.5)), room) },
        ];
      }
    }
    return [{ ...f, startMs: 0, durationMs: 0 }];
  }

  const rects: (CameraFocusRect | null)[] = beats.map((b) => {
    // P1-1 — the declared layer first: the beat's own semanticGroups
    // binding (exact id or the phrase-word law) frames the DECLARED claim;
    // null falls back to the schedule's inference (the placement union),
    // keeping every groupless scene byte-identical (the additive law).
    const declared = declaredRectForBeat(scene, b, geometry);
    if (declared) return declared;
    let u: CameraFocusRect | null = null;
    for (const k of b.placementKeys) u = unionRect(u, assetBBox(scene, k, geometry));
    return u; // RAW (unpadded) — the pad is applied once, at framing time
  });
  // A beat with no drawable geometry cannot frame — it inherits nothing
  // and the director skips a key for it (the previous framing holds).
  const framings = rects.map((r) => (r ? framingFor(padRect(r), width, height) : null));
  const onsets = beatOnsets(beats, events);
  const strokes = penOnsets(events);

  // The director walks the beats: travel to a beat's framing when the
  // schedule gives the move room (no stroke onset inside the travel — the
  // policy the validator runs), MERGE the beat's rect into the resting
  // framing when it does not. Merging is the honest answer to W2's
  // interleaved windows (a tight beat's min-clamped strokes spill past
  // its window into the next beat's airtime): the camera frames the
  // WHOLE composition instead of panning blind or drifting. `curRect`
  // tracks the RAW (unpadded) union — the pad is applied once, at
  // framing time, so a merge never double-pads.
  const keys: CameraEvent[] = [];
  let restAt = 0; // the time the camera came to rest (travel completed)
  let rest: { cx: number; cy: number; scale: number } | null = null;
  let curRect: CameraFocusRect | null = null;
  for (let i = 0; i < beats.length; i++) {
    const rect = rects[i];
    const f = framings[i];
    if (!f || !rect) continue;
    if (keys.length === 0) {
      // G14 — the carry opening on the multi-beat path: the cut lands on
      // the ACCUMULATED board (carry ∪ beat 0), then the camera pushes to
      // beat 0's framing over the G8 carve-out window. Without the room
      // for a legal push, the beat-0 framing stands (today's behavior).
      let opened = false;
      if (carryRect && durationMs >= 4000) {
        const carryUnion = unionRect(carryRect, rect);
        const carryF = carryUnion ? framingFor(padRect(carryUnion), width, height) : null;
        const wideScale =
          carryF !== null
            ? Math.max(CAMERA_SCALE_MIN, Math.round(Math.max(carryF.scale, f.scale - 0.25) * 1000) / 1000)
            : null;
        if (wideScale !== null && wideScale < f.scale - 0.02 && carryF !== null) {
          const travelStart = Math.min(1500, Math.round(durationMs * 0.25));
          const room = durationMs - travelStart - 250;
          if (room >= 2400) {
            const halfW = width / (2 * wideScale);
            const halfH = height / (2 * wideScale);
            const cxw = Math.min(Math.max(carryF.cx, halfW), width - halfW);
            const cyw = Math.min(Math.max(carryF.cy, halfH), height - halfH);
            const pushMs = Math.min(Math.max(2400, Math.round(durationMs * 0.5)), room);
            keys.push({ cx: Math.round(cxw * 1000) / 1000, cy: Math.round(cyw * 1000) / 1000, scale: wideScale, startMs: 0, durationMs: 0 });
            keys.push({ ...f, startMs: travelStart, durationMs: pushMs });
            restAt = travelStart + pushMs;
            rest = f;
            curRect = rect;
            opened = true;
          }
        }
      }
      if (!opened) {
        keys.push({ ...f, startMs: 0, durationMs: 0 });
        restAt = 0;
        rest = f;
        curRect = rect;
      }
      continue;
    }
    if (rest && f.cx === rest.cx && f.cy === rest.cy && f.scale === rest.scale) continue; // same framing — no travel
    const onset = Number.isFinite(onsets[i]) ? onsets[i] : beats[i].startMs;
    // The travel may not CONTAIN a stroke onset (the eye locks onto the
    // pen landing on a settled frame) — so it starts at/after the latest
    // stroke onset before this beat's own.
    let lower = restAt;
    for (const o of strokes) {
      if (o < onset) lower = Math.max(lower, o);
      else break;
    }
    const available = onset - lower;
    if (available >= (CAMERA_MIN_TRAVEL_MS * 2) / 3) {
      // The premium travel laws (spec step 6): the duration DERIVES from
      // the move's own distance + scale change (a reframe reads at its
      // own magnitude, not at whatever window happens to exist), and the
      // arrival completes a POST-ARRIVAL HOLD before the beat's pen lands
      // (the camera settles, THEN the writing starts — never both).
      // Absent laws ⇒ the legacy available-window cap + rest-at-onset
      // (byte-identical).
      const laws = opts?.laws;
      const dist = rest ? Math.hypot(rest.cx - f.cx, rest.cy - f.cy) : 0;
      const zoom = rest ? Math.abs(rest.scale - f.scale) : 0;
      const derived = Math.round(
        Math.max(CAMERA_MIN_TRAVEL_MS, Math.min(CAMERA_TRAVEL_MAX_MS, CAMERA_TRAVEL_BASE_MS + (dist / 1000) * CAMERA_TRAVEL_PER_1000_UNITS + (zoom / 0.3) * CAMERA_TRAVEL_PER_ZOOM_MS))
      );
      const hold = laws?.cameraArrivalHold === true ? CAMERA_POST_ARRIVAL_MS : 0;
      const travel = laws?.cameraDistanceTravel === true ? derived : Math.min(available, 1400);
      let startMs = Math.round(onset - travel);
      if (hold > 0 && available >= travel + hold + 200) {
        // Room for a settled arrival: the move ends `hold` before the
        // stroke onset (the camera rests while the hand approaches).
        startMs = Math.round(onset - travel - hold);
      }
      keys.push({ ...f, startMs, durationMs: Math.max(1, travel) });
      restAt = onset;
      rest = f;
      curRect = rect;
    } else if (curRect) {
      // No room to travel with composure — the beat joins the resting
      // framing: re-frame the last key to the union rect. The camera then
      // holds a composition that shows BOTH subjects while they interleave.
      const mergedRect = unionRect(curRect, rect);
      if (!mergedRect) continue;
      curRect = mergedRect;
      const merged = framingFor(padRect(curRect), width, height);
      const last = keys[keys.length - 1];
      keys[keys.length - 1] = { ...merged, startMs: last.startMs, durationMs: last.durationMs };
      rest = merged;
    }
  }
  // The closing move (the drift tension's answer, landed in the same
  // slice): a directed scene's static tail (the final-idea hold beyond
  // the last stroke) was previously kept alive by the demoted drift —
  // freezedetect fires on a >1s still frame. The director breathes the
  // camera OUT over the tail: a slow, bounded settle to a slightly wider
  // framing. Content-driven (the framing widens to give the finished
  // board its air), speed-policied, and it ends before the scene does.
  if (keys.length > 0 && rest && curRect) {
    let lastPenEnd = 0;
    for (const e of events) {
      if (e.type === "draw_path" || e.type === "write_text") {
        const end = e.startMs + e.durationMs;
        if (end > lastPenEnd) lastPenEnd = end;
      }
    }
    const tail = durationMs - lastPenEnd;
    if (tail >= 1400) {
      // Widen the composition ~6% around its center — the finished board
      // gets its air, the motion stays gentle and bounded.
      const grow = 1.06;
      const cx = (curRect.x0 + curRect.x1) / 2;
      const cy = (curRect.y0 + curRect.y1) / 2;
      const wider = framingFor(
        {
          x0: cx - (cx - curRect.x0) * grow,
          y0: cy - (cy - curRect.y0) * grow,
          x1: cx + (curRect.x1 - cx) * grow,
          y1: cy + (curRect.y1 - cy) * grow,
        },
        width,
        height
      );
      if (wider.scale !== rest.scale || wider.cx !== rest.cx || wider.cy !== rest.cy) {
        const startMs = lastPenEnd + 300;
        // The settle spans the WHOLE remaining tail (minus a 200ms landing
        // pad): a capped move would leave a >1s static stretch after it —
        // the exact freezedetect trip the drift used to cover. The speed
        // wall (0.4/s) is the real bound; a 3.5s tail settles at ~0.02/s.
        const closeDur = durationMs - 200 - startMs;
        if (closeDur >= CAMERA_MIN_TRAVEL_MS) {
          keys.push({ ...wider, startMs, durationMs: closeDur });
        }
      }
    }
  }
  return keys;
}

// ---------------------------------------------------------------------------
// The policy set — pure checks the validator consumes (invalid keys are a
// validation ERROR, never a silent clamp) and the proof script re-runs as
// receipts.
// ---------------------------------------------------------------------------

export interface CameraViolation {
  policy: "min-travel" | "zoom-speed" | "containment" | "onset-stability";
  reason: string;
  keyIndex?: number;
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Every travel (a key that MOVES the camera) must give the eye time. */
function checkMinTravel(keys: CameraEvent[]): CameraViolation[] {
  const out: CameraViolation[] = [];
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    const prev = keys[i - 1];
    const moves = k.cx !== prev.cx || k.cy !== prev.cy || k.scale !== prev.scale;
    if (moves && k.durationMs < 120) {
      out.push({
        policy: "min-travel",
        reason: `camera key ${i} travels for only ${k.durationMs}ms — below the 120ms floor (a jump-cut, not a move)`,
        keyIndex: i,
      });
    }
  }
  return out;
}

/** Bounded zoom speed — the drawing stays watchable while the camera works. */
function checkZoomSpeed(keys: CameraEvent[]): CameraViolation[] {
  const out: CameraViolation[] = [];
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    const prev = keys[i - 1];
    const ds = Math.abs(k.scale - prev.scale);
    const sec = k.durationMs / 1000;
    if (sec > 0 && ds / sec > CAMERA_MAX_ZOOM_PER_SEC) {
      out.push({
        policy: "zoom-speed",
        reason: `camera key ${i} zooms ${r3(ds)} in ${k.durationMs}ms — ${r3(ds / sec)}/s exceeds the ${CAMERA_MAX_ZOOM_PER_SEC}/s wall`,
        keyIndex: i,
      });
    }
  }
  return out;
}

/** The viewport must stay on the painted board (with its safe margin). */
function checkContainment(keys: CameraEvent[], width: number, height: number): CameraViolation[] {
  const out: CameraViolation[] = [];
  for (const [i, k] of keys.entries()) {
    const halfW = width / (2 * k.scale);
    const halfH = height / (2 * k.scale);
    const m = CAMERA_SAFE_MARGIN;
    if (
      k.cx - halfW < -m || k.cx + halfW > width + m ||
      k.cy - halfH < -m || k.cy + halfH > height + m
    ) {
      out.push({
        policy: "containment",
        reason: `camera key ${i} viewport (center ${r3(k.cx)},${r3(k.cy)} @${r3(k.scale)}) leaves the board's safe margins`,
        keyIndex: i,
      });
    }
  }
  return out;
}

/** Stable writing windows: a TRAVEL must not be in flight when a stroke
 *  starts — the eye locks onto the pen landing on a settled frame. Keys
 *  that hold the previous framing (no movement) are at rest by
 *  definition and never violate. */
function checkOnsetStability(keys: CameraEvent[], events: AnimationEvent[]): CameraViolation[] {
  const out: CameraViolation[] = [];
  const onsets = events
    .filter((e): e is Extract<AnimationEvent, { type: "draw_path" | "write_text" }> =>
      e.type === "draw_path" || e.type === "write_text")
    .map((e) => e.startMs);
  for (const onset of onsets) {
    for (const [i, k] of keys.entries()) {
      if (i === 0) continue; // the origin key never travels
      const prev = keys[i - 1];
      const moves = k.cx !== prev.cx || k.cy !== prev.cy || k.scale !== prev.scale;
      if (!moves || k.durationMs <= 0) continue; // at rest — nothing in flight
      // G8 carve-out — the SLOW PUSH: a travel whose zoom delta is ≤ 0.25
      // and whose duration is ≥ 2400ms is exempt. The frame audit's third
      // strike ("I want to SEE the zoom") killed the total ban: real scribe
      // video pushes in slowly WHILE the hand draws — the genre's primary
      // storytelling device — and a ≤ 0.25-scale eased move over ≥ 2.4s does
      // not break pen-landing legibility (the pen's screen-space drift from
      // a 0.25 push is ~1.5px/frame at 24fps, under the hand tremble's own
      // amplitude). Snappy travels (the authored-key case the law was
      // written for) remain fully bound.
      const slowPush = Math.abs(k.scale - prev.scale) <= 0.25 && k.durationMs >= 2400;
      if (slowPush) continue;
      if (k.startMs < onset && onset < k.startMs + k.durationMs) {
        out.push({
          policy: "onset-stability",
          reason: `a stroke starts at ${onset}ms while camera key ${i} is still traveling (${k.startMs}..${k.startMs + k.durationMs}ms) — the camera must rest before the pen lands`,
          keyIndex: i,
        });
      }
    }
  }
  return out;
}

/** The whole policy set in one call — what the validator runs. */
export function cameraPolicies(
  keys: CameraEvent[],
  events: AnimationEvent[],
  width: number,
  height: number
): CameraViolation[] {
  if (keys.length === 0) return [];
  return [
    ...checkMinTravel(keys),
    ...checkZoomSpeed(keys),
    ...checkContainment(keys, width, height),
    ...checkOnsetStability(keys, events),
  ];
}

// ---------------------------------------------------------------------------
// G2 (whiteboard/2D breakthrough directive, 2026-11-30) — the PLUG.
//
// directCamera was built and pinned in W5 but never had a render-path
// consumer: the planner emitted a static center key, the flagship demo
// passed `camera: []`, and every default render rode the blind drift —
// the frame audit's #5 whiteboard defect ("no camera continuity: static
// full-frame shots with hard teleport cuts; the board never links its
// elements with a move"). This seam is the plug: the renderer AND the
// editor preview both resolve a scene's EFFECTIVE camera through it (one
// source, preview ≡ final), passing the result to frameAt's cameraKeys
// override. Author keys stay SENIOR — an authored camera is never
// rewritten; the director only adopts a cameraless scene, and only when
// the beat plan gives it a story to frame (>1 beat with geometry).
// Declined scenes return [] and ride the drift fallback byte-for-byte.
// ---------------------------------------------------------------------------

/** The scene's EFFECTIVE camera keys — the one seam the render path and
 *  the editor preview both call. PURE: (scene, geometry, events, duration)
 *  → keys, deterministic, so a re-render and a preview agree frame-for-frame. */
export function effectiveCameraKeys(
  scene: WhiteboardScene,
  width: number,
  height: number,
  durationMs: number,
  geometry: Map<string, AssetGeometry>,
  events: AnimationEvent[],
  opts?: Omit<PlanBeatsOptions, "durationMs" | "geometry"> & { carryRect?: CameraFocusRect | null }
): CameraEvent[] {
  if (scene.camera.length > 0) return scene.camera;
  return directCamera(scene, width, height, durationMs, geometry, events, opts);
}

/** G14 — the accumulated board a continuous scene inherits, as a focus
 *  rect: the union of the PREVIOUS scene's carried placements, sampled
 *  through the same geometry the pen rides. Pure; null when the scene
 *  carries nothing (clean scenes and openers). The carry list honors the
 *  board policy's own matching law (a name matches a placement key first,
 *  else any placement of that assetId; absent/empty = every placement). */
export function carryRectFor(
  scene: WhiteboardScene,
  prevScene: WhiteboardScene | null,
  geometry: Map<string, AssetGeometry>
): CameraFocusRect | null {
  if (!prevScene || scene.board?.mode !== "continuous") return null;
  const wanted = scene.board?.carryPlacements;
  let rect: CameraFocusRect | null = null;
  for (const p of prevScene.placements) {
    if (wanted && wanted.length > 0) {
      const key = placementKey(p);
      if (!wanted.includes(key) && !wanted.includes(p.assetId)) continue;
    }
    rect = unionRect(rect, assetBBox(prevScene, placementKey(p), geometry));
  }
  return rect;
}
