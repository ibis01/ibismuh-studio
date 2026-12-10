// whiteboard/preview-clock.ts — the compatibility shim (Slice A). The W9
// PreviewClock moved VERBATIM to the neutral kernel
// (render-kernel/frame-clock.ts): the wall-clock pacing law is lane-neutral
// infrastructure. This shim keeps the whiteboard studio client and the
// preview-clock battery byte-identical.
export {
  PreviewClock,
  PREVIEW_STALL_GAP_MS,
  type PreviewClockOptions,
  type PreviewTickResult,
} from "../render-kernel/frame-clock";
