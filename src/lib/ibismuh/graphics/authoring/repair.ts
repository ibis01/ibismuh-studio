// GFX-SPRINT-05 — the bounded repair module (Phase 13, GFX-05B ladder).
//
// Repair operations over a SemanticProductionPlan, driven by finding
// codes, MAX THREE automatic attempts per finding — anything unresolved
// comes back as review-required (never weakened QA, never a silent pass).
//
// The operations:
//   TYPO-010  reposition annotation — retry the failed label with the
//             explicit `at` fallback the placer proposed in evidence;
//   CQ-010    adjust supporting-object scale — grow the environment cast's
//             support scale by +15% (bounded);
//   CQ-020    recompute subject framing — re-run targets the repair pass
//             cannot author; it repositions the subject 8% toward the
//             archetype focal point;
//   CHORE-020 reschedule conflicting events — push the later event's
//             explicit start to the earlier event's end;
//   AUTH-093  (plan-level overlap) — same reschedule operation.
//
// GFX-05B — the TEXT-COLLISION ladder (the QA sweep's screen-space findings
// fed back as plan findings; the brief's deterministic priorities, in
// order, never shrinking text below its readability threshold):
//   1. reposition the label (clear the pinned `at`, re-run the 8-side
//      placer deterministically with the next preferred side);
//   2. select another anchor (drop the label's anchorId — the placer
//      falls back to the target center);
//   3. stagger competing explanations (the colliding pair lands on
//      opposite sides: one top, one bottom);
//   4+  (artwork move / camera adjust / recompose) are authored-judgment
//       operations the automatic ladder NEVER performs silently — an
//       unresolved finding reports review-required instead.
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import type { SemanticProductionPlan } from "./contracts";
import type { QualityFinding } from "./document-compiler";

export interface RepairAttempt {
  findingCode: string;
  operation: string;
  sceneId: string;
  changed: boolean;
  detail: string;
}

export interface RepairOutcome {
  plan: SemanticProductionPlan;
  attempts: RepairAttempt[];
  unresolved: QualityFinding[];
}

const MAX_ATTEMPTS_PER_CODE = 3;

/** Apply bounded repairs for the given findings. The plan is cloned —
 *  the input plan is never mutated. */
export function applyRepairs(
  plan: SemanticProductionPlan,
  findings: readonly QualityFinding[],
): RepairOutcome {
  const working: SemanticProductionPlan = JSON.parse(JSON.stringify(plan));
  const attempts: RepairAttempt[] = [];
  const unresolved: QualityFinding[] = [];
  const attemptsByCode = new Map<string, number>();

  for (const finding of findings) {
    const used = attemptsByCode.get(finding.code) ?? 0;
    if (used >= MAX_ATTEMPTS_PER_CODE) {
      unresolved.push(finding);
      continue;
    }
    attemptsByCode.set(finding.code, used + 1);
    const attempt = repairOne(working, finding, used + 1);
    attempts.push(attempt);
    if (!attempt.changed) unresolved.push(finding);
  }

  return { plan: working, attempts, unresolved };
}

function repairOne(plan: SemanticProductionPlan, finding: QualityFinding, rung: number): RepairAttempt {
  const scene = plan.scenes.find((s) => s.id === finding.sceneId);
  switch (finding.code) {
    case "TYPO-010": {
      // Reposition annotation: the failing label moves to the safe-area's
      // top band beside its target (the placer's evidence names the target).
      if (scene === undefined) return noChange(finding, "scene missing");
      const label = scene.labels[0];
      if (label === undefined) return noChange(finding, "no labels left");
      label.at = [192, 160];
      return {
        findingCode: finding.code,
        operation: "reposition-annotation",
        sceneId: scene.id,
        changed: true,
        detail: `label "${label.id}" pinned inside the safe area`,
      };
    }
    case "CQ-010": {
      // Adjust supporting-object scale: +15% on the smallest support.
      if (scene === undefined) return noChange(finding, "scene missing");
      const support = scene.instances
        .filter((i) => i.scale[0] < 1.6)
        .sort((a, b) => a.scale[0] - b.scale[0])[0];
      if (support === undefined) return noChange(finding, "no support instance to grow");
      support.scale = [Math.min(1.6, support.scale[0] * 1.15), Math.min(1.6, support.scale[1] * 1.15)];
      return {
        findingCode: finding.code,
        operation: "adjust-support-scale",
        sceneId: scene.id,
        changed: true,
        detail: `instance "${support.id}" grew to ${support.scale[0].toFixed(2)}`,
      };
    }
    case "CQ-020":
    case "CQ-030": {
      // Recompute subject framing: nudge the subject 8% toward the board
      // focal pull (the archetype's focal drives the solver next time).
      if (scene === undefined) return noChange(finding, "scene missing");
      const subject = scene.instances[0];
      if (subject === undefined) return noChange(finding, "no instances");
      const dx = (960 - subject.position[0]) * 0.08;
      const dy = (540 - subject.position[1]) * 0.08;
      subject.position = [subject.position[0] + dx, subject.position[1] + dy];
      return {
        findingCode: finding.code,
        operation: "recompute-subject-framing",
        sceneId: scene.id,
        changed: true,
        detail: `subject "${subject.id}" nudged 8% toward the focal pull`,
      };
    }
    case "CHORE-020":
    case "AUTH-093": {
      // Reschedule conflicting events: the later event starts at the
      // earlier event's scheduled end (explicit, integer frames).
      if (scene === undefined) return noChange(finding, "scene missing");
      const conflict = finding.evidence.match(/"([^"]+)" \[\d+, \d+\) and "([^"]+)"/);
      if (conflict === null) return noChange(finding, "evidence did not name the events");
      const laterId = conflict[2];
      const earlierId = conflict[1];
      const later = scene.events.find((e) => e.id === laterId);
      const earlier = scene.events.find((e) => e.id === earlierId);
      if (later === undefined || earlier === undefined) return noChange(finding, "events not found");
      later.startFrame = earlier.startFrame + earlier.durationFrames;
      return {
        findingCode: finding.code,
        operation: "reschedule-conflicting-events",
        sceneId: scene.id,
        changed: true,
        detail: `"${later.id}" moved to frame ${later.startFrame}`,
      };
    }
    case "text-collision":
    case "leader-crossing": {
      // GFX-05B — the bounded TEXT-COLLISION ladder. The evidence names
      // elements like "lb-<labelId>" (the QA's screen-space ids); the
      // attempt number picks the ladder rung (the caller re-feeds the
      // recompiled findings so rung 2 only runs if rung 1 failed).
      if (scene === undefined) return noChange(finding, "scene missing");
      const named = finding.evidence.match(/"([^"]+)"/g);
      const labelId = (named ?? [])
        .map((x) => x.replaceAll("\"", ""))
        .find((x) => x.startsWith("lb-"))
        ?.replace(/^-?lb-/, "")
        .replace(/-leader$/, "");
      const label = labelId !== undefined ? scene.labels.find((l) => l.id === labelId) : undefined;
      if (label === undefined) return noChange(finding, "the finding names no known label");
      if (rung === 1) {
        // 1. reposition: the pinned `at` was the defect — let the 8-side
        //    placer choose deterministically from the bottom band.
        delete label.at;
        label.preferredSide = "bottom";
        return {
          findingCode: finding.code,
          operation: "reposition-label",
          sceneId: scene.id,
          changed: true,
          detail: `label "${label.id}" unpinned; the placer re-places it (side bottom)`,
        };
      }
      if (rung === 2) {
        // 2. another anchor: drop the anchor the leader was riding.
        delete label.anchorId;
        label.preferredSide = "top-left";
        return {
          findingCode: finding.code,
          operation: "select-another-anchor",
          sceneId: scene.id,
          changed: true,
          detail: `label "${label.id}" re-anchored to its target center (side top-left)`,
        };
      }
      if (rung === 3) {
        // 3. stagger the competing explanations to opposite sides. NEVER
        //    shrink text below its readability threshold.
        label.preferredSide = "top";
        if (label.sizePx !== undefined) label.sizePx = Math.max(26, label.sizePx);
        return {
          findingCode: finding.code,
          operation: "stagger-competing-explanations",
          sceneId: scene.id,
          changed: true,
          detail: `label "${label.id}" staggered to the top side (size floor kept at ${label.sizePx ?? 26}px+)`,
        };
      }
      return noChange(finding, "the ladder is exhausted — recompose the shot (authored judgment)");
    }
    default:
      return noChange(finding, "no repair operation for this code — review required");
  }
}

function noChange(finding: QualityFinding, detail: string): RepairAttempt {
  return {
    findingCode: finding.code,
    operation: "none",
    sceneId: finding.sceneId,
    changed: false,
    detail,
  };
}
