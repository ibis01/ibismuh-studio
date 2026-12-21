// GFX-SPRINT-05 — the semantic plan helpers (Phase 2).
//
// Thin, pure access layer over a SemanticProductionPlan: id indexes, the
// frame→ms conversion law (ONE place, Math.round at the boundary), scene
// lookup, beat ordering. The heavy checks live in validation.ts; the
// compilation lives in document-compiler.ts.
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import type { SceneSpec, SemanticBeat, SemanticEntity, SemanticProductionPlan } from "./contracts";

/** The frame→ms law: integer fps divides 1000 exactly-ish; every ms value
 *  the compiler emits is Math.round(frame · frameMs) — ONE conversion,
 *  never per-caller drift. */
export function frameMs(fps: 24 | 30): number {
  return 1000 / fps;
}

export function frameToMs(frame: number, fps: 24 | 30): number {
  return Math.round(frame * frameMs(fps));
}

export function entityIndex(plan: SemanticProductionPlan): Map<string, SemanticEntity> {
  return new Map(plan.entities.map((e) => [e.id, e]));
}

export function sceneById(plan: SemanticProductionPlan, id: string): SceneSpec | undefined {
  return plan.scenes.find((s) => s.id === id);
}

/** Beats in dependency order (Kahn's, stable by input order — the
 *  deterministic tie-break law). */
export function beatsInOrder(plan: SemanticProductionPlan): SemanticBeat[] {
  const done = new Set<string>();
  const out: SemanticBeat[] = [];
  let pending = plan.beats.slice();
  while (pending.length > 0) {
    const ready = pending.filter((b) => b.dependencies.every((d) => done.has(d)));
    if (ready.length === 0) {
      // A cycle — validation reports it; here we fail loud, never loop.
      throw new Error(`beatsInOrder: dependency cycle among [${pending.map((b) => b.id).join(", ")}]`);
    }
    for (const b of ready) {
      out.push(b);
      done.add(b.id);
    }
    pending = pending.filter((b) => !done.has(b.id));
  }
  return out;
}

/** A compact deterministic plan summary for receipts/logs. */
export function planSummary(plan: SemanticProductionPlan): {
  id: string;
  scenes: number;
  frames: number;
  seconds: number;
  entities: number;
  beats: number;
  events: number;
  labels: number;
} {
  return {
    id: plan.id,
    scenes: plan.scenes.length,
    frames: plan.frameCount,
    seconds: Math.round((plan.frameCount / plan.fps) * 100) / 100,
    entities: plan.entities.length,
    beats: plan.beats.length,
    events: plan.scenes.reduce((n, s) => n + s.events.length, 0),
    labels: plan.scenes.reduce((n, s) => n + s.labels.length, 0),
  };
}
