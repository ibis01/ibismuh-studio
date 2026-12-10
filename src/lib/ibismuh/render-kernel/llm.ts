// render-kernel/llm.ts — the NEUTRAL LLM-PLANNER CALL CONTRACT (Slice A).
// The PlannerCall type moved from whiteboard/llm-planner.ts: the graphics
// lane's LLM planner imported its call type FROM the whiteboard package.
// A planner-call signature is lane-neutral infrastructure (service, label,
// retry options) — the kernel owns it; whiteboard/llm-planner re-exports.
export type PlannerCall = <U>(
  service: import("../budget").AiService,
  label: string,
  fn: () => Promise<U>,
  retryOpts?: { attempts?: number; baseDelayMs?: number }
) => Promise<U>;
