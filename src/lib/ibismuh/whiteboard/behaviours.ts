// behaviours.ts — the ELEMENT BEHAVIOUR COMPILER (the parity review's
// Phase 3: VideoScribe-class per-element stages — "add explicit enter/
// emphasis/exit behaviours, including fade, bounce, pulse, shake, spin,
// drag, slingshot, erase... These should compile into the existing event/
// frame-plan system rather than bypass it").
//
// THE RESEARCH ANCHOR (blog.videoscribe.co, 2026-12): VideoScribe's
// per-element model is EXACTLY three stages — an ENTRANCE (drawn / moved
// in / faded in / none), an EMPHASIS (pulse / shake / spin / ...) that
// runs after the entrance, and an EXIT (move-off / ...) after the
// emphasis — each element configured independently on the timeline. The
// vocabulary below mirrors that model (plus the Doodly-style drag
// entrance), declared as CLOSED sets the validator refuses around.
//
// THE ONE-WRITER LAW (the choreography.ts precedent): the compiler does
// NOT add a second scheduler. It takes the scene + the fill law's own
// schedule and EMITS ordinary move_object events — the engine's existing
// grammar, riding the engine's existing easeInOut placement interpolation
// (timing.ts placementAt) — which the caller writes back as EXPLICIT
// authored events. Explicit events are senior; preview and export stay
// frame-identical BY CONSTRUCTION because both consume scene.animations.
// Nothing in render.ts or timing.ts changes.
//
// THE HONEST CONTRACT: only what the event grammar can express COMPILES;
// the rest reports itself instead of lying:
//   · enter "fade" and exit "fade" → unsupported (the engine's opacity
//     lane is the traced completion fade; a general per-element opacity
//     would be a new frame-plan field — a future slice, named here).
//   · exit "erase" → unsupported at element level (erasure rides the
//     board policy's OWN erase exit — the carry plan is the writer).
//   · enter "pen-draw" → an advisory alias of the fill law's draw (the
//     pen poses already follow the W3 role metadata).
//   · easing → advisory v1: every compiled motion rides the engine's
//     single easeInOut law (the W1-calibrated motion); the field records
//     the author's intent for a future frame-plan easing slice.
//
// THE GUARDS: an emphasis never overlaps the element's ink window (the
// hand is busy drawing — a transform fighting the pen would drag wet
// ink); an entrance finishes before the element's first stroke starts
// (the same law, at the front); the exit never runs past the scene clock.
// A guard that cannot fit reports the element unsupported — the editor
// shows why, nothing half-applies.
//
// Laws (pinned by scripts/test-whiteboard-behaviours.mts):
//   · PURE — scene + schedule in, events + report out; never mutates;
//     deterministic (same inputs → the same events byte for byte).
//   · GRAMMAR — every emitted event is an ordinary AnimationEvent the
//     validator accepts (placement-addressed when the key ≠ assetId).
//   · CLOSED VOCABULARY — the four declared sets; junk refuses.
import type { Placement } from "./svg";
import { eventPlacementKey, placementKey, type AnimationEvent, type WhiteboardScene } from "./storyboard";

// ---------------------------------------------------------------------------
// The closed vocabularies (the research anchor's model, declared)
// ---------------------------------------------------------------------------

export const BEHAVIOUR_ENTER_KINDS = ["draw", "pen-draw", "fade", "move", "bounce", "drag", "none"] as const;
export type BehaviourEnterKind = (typeof BEHAVIOUR_ENTER_KINDS)[number];

export const BEHAVIOUR_EMPHASIS_KINDS = ["pulse", "shake", "spin", "bounce"] as const;
export type BehaviourEmphasisKind = (typeof BEHAVIOUR_EMPHASIS_KINDS)[number];

export const BEHAVIOUR_EXIT_KINDS = ["none", "move", "slingshot", "fade", "erase"] as const;
export type BehaviourExitKind = (typeof BEHAVIOUR_EXIT_KINDS)[number];

export const BEHAVIOUR_EASINGS = ["engine", "linear", "ease-out", "spring"] as const;
export type BehaviourEasing = (typeof BEHAVIOUR_EASINGS)[number];

/** The engine's default entrance duration (a move-in reads at ~½s). */
export const BEHAVIOUR_ENTER_DEFAULT_MS = 500;
/** The smallest entrance window that still reads (below it the compile
 *  reports unsupported instead of rushing). */
export const BEHAVIOUR_ENTER_MIN_MS = 200;
/** Emphasis starts at least this far after the element's last stroke. */
export const BEHAVIOUR_EMPHASIS_GAP_MS = 60;
/** The pulse's scale amplitude (VideoScribe's pulse reads subtle). */
export const BEHAVIOUR_PULSE_SCALE = 1.12;
/** The bounce dip's scale amplitude. */
export const BEHAVIOUR_BOUNCE_SCALE = 0.92;
/** The shake's x amplitude (scene units). */
export const BEHAVIOUR_SHAKE_DX = 10;
/** The spin's travel (one full turn — the engine interpolates rotateDeg). */
export const BEHAVIOUR_SPIN_DEG = 360;
/** The move-in offsets by kind (scene units — a third-of-a-board read). */
export const BEHAVIOUR_ENTER_OFFSET = {
  move: { dx: -220, dy: 40 },
  bounce: { dx: 0, dy: -160 },
  drag: { dx: 120, dy: 120 },
} as const;

/** One element's behaviour spec (the scene's `behaviours[key]`). */
export interface ElementBehaviourSpec {
  /** The entrance stage (default "draw" — the fill law's own behaviour). */
  enter?: BehaviourEnterKind;
  /** The entrance's duration for move/bounce/drag (default 500ms). */
  enterMs?: number;
  /** The emphasis stage: runs once, after the element's ink is down. */
  emphasis?: { kind: BehaviourEmphasisKind; startMs: number; durationMs: number };
  /** The exit stage: runs once, near the scene's end. */
  exit?: { kind: BehaviourExitKind; startMs: number; durationMs: number; to?: Placement };
  /** Advisory v1 (the engine's one motion law is easeInOut — see the
   *  honest contract above). */
  easing?: BehaviourEasing;
}

// ---------------------------------------------------------------------------
// The tolerant-shape reader (the validator's one parse)
// ---------------------------------------------------------------------------

/** The validation errors for one raw `behaviours` record against the
 *  scene's placed keys. Empty = valid. PURE. */
export function validateBehavioursShape(
  raw: unknown,
  placedKeys: ReadonlySet<string>
): { errors: string[] } {
  const errors: string[] = [];
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { errors: ["behaviours must map placement keys to behaviour records"] };
  }
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!placedKeys.has(key)) {
      errors.push(`behaviours key "${key.slice(0, 40)}" does not name a placement this scene places (a behaviour rides a real placement)`);
      continue;
    }
    const v = value as Record<string, unknown> | null;
    if (v === null || typeof v !== "object" || Array.isArray(v)) {
      errors.push(`behaviours["${key}"] must be a behaviour record`);
      continue;
    }
    if (v.enter !== undefined && !(BEHAVIOUR_ENTER_KINDS as readonly string[]).includes(v.enter as string)) {
      errors.push(`behaviours["${key}"].enter must be one of ${BEHAVIOUR_ENTER_KINDS.join(" | ")}`);
      continue;
    }
    if (v.enterMs !== undefined && (typeof v.enterMs !== "number" || !(v.enterMs > 0) || v.enterMs > 10_000)) {
      errors.push(`behaviours["${key}"].enterMs must be a duration in (0, 10000] ms`);
      continue;
    }
    if (v.emphasis !== undefined) {
      const e = v.emphasis as Record<string, unknown> | null;
      if (
        e === null ||
        typeof e !== "object" ||
        !(BEHAVIOUR_EMPHASIS_KINDS as readonly string[]).includes(e.kind as string) ||
        typeof e.startMs !== "number" ||
        e.startMs < 0 ||
        typeof e.durationMs !== "number" ||
        !(e.durationMs > 0)
      ) {
        errors.push(`behaviours["${key}"].emphasis must be { kind: ${BEHAVIOUR_EMPHASIS_KINDS.join(" | ")}, startMs ≥ 0, durationMs > 0 }`);
        continue;
      }
    }
    if (v.exit !== undefined) {
      const e = v.exit as Record<string, unknown> | null;
      const toOk = e?.to === undefined || (typeof e.to === "object" && e.to !== null &&
        typeof (e.to as Record<string, unknown>).x === "number" &&
        typeof (e.to as Record<string, unknown>).y === "number" &&
        typeof (e.to as Record<string, unknown>).scale === "number" &&
        typeof (e.to as Record<string, unknown>).rotateDeg === "number");
      if (
        e === null ||
        typeof e !== "object" ||
        !(BEHAVIOUR_EXIT_KINDS as readonly string[]).includes(e.kind as string) ||
        typeof e.startMs !== "number" ||
        e.startMs < 0 ||
        typeof e.durationMs !== "number" ||
        !(e.durationMs > 0) ||
        !toOk
      ) {
        errors.push(`behaviours["${key}"].exit must be { kind: ${BEHAVIOUR_EXIT_KINDS.join(" | ")}, startMs ≥ 0, durationMs > 0, to?: placement }`);
        continue;
      }
    }
    if (v.easing !== undefined && !(BEHAVIOUR_EASINGS as readonly string[]).includes(v.easing as string)) {
      errors.push(`behaviours["${key}"].easing must be one of ${BEHAVIOUR_EASINGS.join(" | ")}`);
      continue;
    }
  }
  return { errors };
}

// ---------------------------------------------------------------------------
// The compiler — behaviours → ordinary move_object events
// ---------------------------------------------------------------------------

export interface BehaviourCompileInput {
  scene: WhiteboardScene;
  /** The board's width/height (the off-board exit targets need them). */
  width: number;
  height: number;
  /** The EFFECTIVE scene clock (the same mapping law the render rides:
   *  measured VO > authored durationMs > estimate). */
  durationMs: number;
  /** The scene's FULL schedule (the fill law's own output — the guards
   *  read the element's ink window from it). */
  schedule: readonly AnimationEvent[];
}

export interface BehaviourCompileReport {
  /** The placement keys whose stages compiled (with what). */
  applied: { key: string; stages: string[] }[];
  /** The stages that could not compile, with the honest reason. */
  unsupported: { key: string; stage: string; reason: string }[];
  /** The easing advisory (every compiled motion rides the engine's law). */
  easingNote: string;
}

/**
 * Compile the scene's behaviour specs into ordinary move_object events.
 * Deterministic (keys iterate sorted); the emitted events ride the same
 * placement addressing the grammar already speaks (an explicit placementId
 * whenever the key differs from the assetId — the Phase B law). PURE.
 */
export function compileBehaviours(input: BehaviourCompileInput): { events: AnimationEvent[]; report: BehaviourCompileReport } {
  const report: BehaviourCompileReport = {
    applied: [],
    unsupported: [],
    easingNote:
      "every compiled motion rides the engine's single easeInOut law (timing.ts placementAt) — the easing field is the author's recorded intent for a future frame-plan easing slice",
  };
  const events: AnimationEvent[] = [];
  const specs = input.scene.behaviours ?? {};
  const placements = new Map(input.scene.placements.map((pl) => [placementKey(pl), pl] as const));
  // The ink windows: first/last pen event per placement key.
  const ink = new Map<string, { firstStart: number; lastEnd: number; hasInk: boolean }>();
  for (const e of input.schedule) {
    if (e.type !== "draw_path" && e.type !== "write_text") continue;
    const key = eventPlacementKey(e);
    const w = ink.get(key) ?? { firstStart: Number.MAX_SAFE_INTEGER, lastEnd: 0, hasInk: false };
    w.firstStart = Math.min(w.firstStart, e.startMs);
    w.lastEnd = Math.max(w.lastEnd, e.startMs + e.durationMs);
    w.hasInk = true;
    ink.set(key, w);
  }

  for (const key of Object.keys(specs).sort()) {
    const spec = specs[key];
    if (spec === undefined) continue; // unreachable: keys iterate the record
    const pl = placements.get(key);
    if (pl === undefined) {
      report.unsupported.push({ key, stage: "all", reason: "the placement is gone — the behaviour rides a real placement" });
      continue;
    }
    const stages: string[] = [];
    const addr = key === pl.assetId ? {} : { placementId: key };
    const at = (t: Placement): Placement => ({
      x: Math.round(t.x),
      y: Math.round(t.y),
      scale: Math.round(t.scale * 100) / 100,
      rotateDeg: Math.round(t.rotateDeg * 100) / 100,
    });
    const window = ink.get(key) ?? { firstStart: Number.MAX_SAFE_INTEGER, lastEnd: 0, hasInk: false };

    // --- the ENTRANCE stage ---
    const enter = spec.enter ?? "draw";
    if (enter === "move" || enter === "bounce" || enter === "drag") {
      const budget = Math.min(spec.enterMs ?? BEHAVIOUR_ENTER_DEFAULT_MS, Math.max(0, window.firstStart - BEHAVIOUR_EMPHASIS_GAP_MS));
      if (!Number.isFinite(window.firstStart) || budget < BEHAVIOUR_ENTER_MIN_MS) {
        report.unsupported.push({
          key,
          stage: `enter:${enter}`,
          reason: `the element's ink starts at ${Number.isFinite(window.firstStart) ? `${Math.round(window.firstStart)}ms` : "no ink"} — an entrance needs ${BEHAVIOUR_ENTER_MIN_MS}ms before the first stroke`,
        });
      } else {
        const off = BEHAVIOUR_ENTER_OFFSET[enter];
        void off; // the FROM offset rides entranceFromPlacement (the re-seat seam)
        events.push({
          type: "move_object",
          assetId: pl.assetId,
          ...addr,
          startMs: 0,
          durationMs: Math.round(budget),
          to: at({ x: pl.placement.x, y: pl.placement.y, scale: pl.placement.scale, rotateDeg: pl.placement.rotateDeg }),
        });
        stages.push(`enter:${enter}@0..${Math.round(budget)}ms`);
      }
    } else if (enter === "fade") {
      report.unsupported.push({ key, stage: "enter:fade", reason: "the engine's opacity lane is the traced completion fade — a general per-element fade is a named future slice" });
    } else if (enter === "pen-draw") {
      stages.push("enter:pen-draw (the fill law's draw, pen poses ride the role metadata)");
    } // "draw" and "none": the fill law's own behaviour — nothing to emit.

    // --- the EMPHASIS stage ---
    const emphasis = spec.emphasis;
    if (emphasis !== undefined) {
      if (emphasis.startMs + emphasis.durationMs > input.durationMs) {
        report.unsupported.push({ key, stage: `emphasis:${emphasis.kind}`, reason: `the emphasis runs past the scene clock (${Math.round(input.durationMs)}ms)` });
      } else if (window.hasInk && emphasis.startMs < window.lastEnd + BEHAVIOUR_EMPHASIS_GAP_MS) {
        report.unsupported.push({
          key,
          stage: `emphasis:${emphasis.kind}`,
          reason: `the emphasis would fight the element's ink (the last stroke ends ${Math.round(window.lastEnd)}ms; an emphasis waits ${BEHAVIOUR_EMPHASIS_GAP_MS}ms after)`,
        });
      } else {
        const half = Math.max(1, Math.round(emphasis.durationMs / 2));
        const mid = Math.round(emphasis.startMs + half);
        const base = { x: pl.placement.x, y: pl.placement.y, scale: pl.placement.scale, rotateDeg: pl.placement.rotateDeg };
        const pushed = (to: Placement, startMs: number, durationMs: number): void => {
          events.push({ type: "move_object", assetId: pl.assetId, ...addr, startMs, durationMs, to: at(to) });
        };
        switch (emphasis.kind) {
          case "pulse":
            pushed({ ...base, scale: base.scale * BEHAVIOUR_PULSE_SCALE }, emphasis.startMs, half);
            pushed(base, mid, emphasis.durationMs - half);
            break;
          case "bounce":
            pushed({ ...base, scale: base.scale * BEHAVIOUR_BOUNCE_SCALE }, emphasis.startMs, half);
            pushed(base, mid, emphasis.durationMs - half);
            break;
          case "shake":
            pushed({ ...base, x: base.x + BEHAVIOUR_SHAKE_DX }, emphasis.startMs, half);
            pushed(base, mid, emphasis.durationMs - half);
            break;
          case "spin":
            pushed({ ...base, rotateDeg: base.rotateDeg + BEHAVIOUR_SPIN_DEG }, emphasis.startMs, emphasis.durationMs);
            break;
        }
        stages.push(`emphasis:${emphasis.kind}@${emphasis.startMs}..${emphasis.startMs + emphasis.durationMs}ms`);
      }
    }

    // --- the EXIT stage ---
    const exit = spec.exit;
    if (exit !== undefined && exit.kind !== "none") {
      if (exit.kind === "fade") {
        report.unsupported.push({ key, stage: "exit:fade", reason: "the engine's opacity lane is the traced completion fade — a general per-element fade is a named future slice" });
      } else if (exit.kind === "erase") {
        report.unsupported.push({ key, stage: "exit:erase", reason: "erasure rides the board policy's own erase exit (the carry plan is the writer) — the element-level intent stays recorded" });
      } else if (exit.startMs + exit.durationMs > input.durationMs) {
        report.unsupported.push({ key, stage: `exit:${exit.kind}`, reason: `the exit runs past the scene clock (${Math.round(input.durationMs)}ms)` });
      } else if (window.hasInk && exit.startMs < window.lastEnd + BEHAVIOUR_EMPHASIS_GAP_MS) {
        report.unsupported.push({ key, stage: `exit:${exit.kind}`, reason: `the exit would fight the element's ink (the last stroke ends ${Math.round(window.lastEnd)}ms)` });
      } else {
        const base = { x: pl.placement.x, y: pl.placement.y, scale: pl.placement.scale, rotateDeg: pl.placement.rotateDeg };
        const target =
          exit.to ??
          // The nearest edge wins: the element leaves through its own half
          // of the board (deterministic, no authored target needed).
          {
            x: pl.placement.x > input.width / 2 ? input.width + 320 : -320,
            y: pl.placement.y > input.height / 2 ? input.height + 220 : -220,
            scale: pl.placement.scale,
            rotateDeg: pl.placement.rotateDeg,
          };
        if (exit.kind === "slingshot") {
          // The wind-up: a quick scale pop, then the launch.
          const windup = Math.max(1, Math.round(exit.durationMs * 0.25));
          events.push({ type: "move_object", assetId: pl.assetId, ...addr, startMs: exit.startMs, durationMs: windup, to: at({ ...base, scale: base.scale * BEHAVIOUR_PULSE_SCALE }) });
          events.push({ type: "move_object", assetId: pl.assetId, ...addr, startMs: exit.startMs + windup, durationMs: exit.durationMs - windup, to: at(target) });
        } else {
          events.push({ type: "move_object", assetId: pl.assetId, ...addr, startMs: exit.startMs, durationMs: exit.durationMs, to: at(target) });
        }
        stages.push(`exit:${exit.kind}@${exit.startMs}..${exit.startMs + exit.durationMs}ms`);
      }
    }

    if (stages.length > 0) report.applied.push({ key, stages });
  }
  return { events, report };
}

/**
 * The entrance's FROM re-seat: an entrance compiles a move TO the authored
 * placement, so the scene must PLACE the element at the entrance's FROM
 * offset (the engine interpolates from wherever the scene placed it). The
 * caller applies this when it accepts the compile — one placement rewrite
 * per entering element, before the first draw event (which lands after
 * the entrance by the guard law). Returns null for a key the scene does
 * not place. PURE.
 */
export function entranceFromPlacement(
  scene: WhiteboardScene,
  key: string
): { scene: WhiteboardScene; from: Placement } | null {
  const spec = scene.behaviours?.[key];
  const pl = scene.placements.find((p) => placementKey(p) === key);
  if (spec === undefined || pl === undefined) return null;
  const enter = spec.enter ?? "draw";
  if (enter !== "move" && enter !== "bounce" && enter !== "drag") return null;
  const off = BEHAVIOUR_ENTER_OFFSET[enter];
  const from: Placement = {
    x: Math.round(pl.placement.x + off.dx),
    y: Math.round(pl.placement.y + off.dy),
    scale: pl.placement.scale,
    rotateDeg: pl.placement.rotateDeg,
  };
  return {
    scene: {
      ...scene,
      placements: scene.placements.map((p) => (placementKey(p) === key ? { ...p, placement: from } : p)),
    },
    from,
  };
}
