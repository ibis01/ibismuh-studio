// render-kernel/gates.ts — the NEUTRAL GATE BARREL (Slice A). The render
// gates (withRenderGate, RenderGateName, budgets) already lived in a
// neutral module (../render-gates.ts) — the kernel surface re-exports them
// so every lane imports ONE kernel namespace and never a whiteboard module
// for shared plumbing. One source, two seams: the implementation stays in
// render-gates.ts (its pins are pinned THERE); this barrel is the lane-
// facing kernel surface.
export {
  withRenderGate,
  renderGateStuckError,
  renderGateFailure,
  RENDER_GATE_BUDGET_MS,
  type RenderGateName,
} from "../render-gates";
