import type { ElementTween } from "./types";

// Travel measured in board pixels. A negative distance pans to the right.
export function depthPan(durationMs:number, distance:number, depth:number): ElementTween {
  if (!Number.isInteger(durationMs) || durationMs < 1 || !Number.isFinite(distance) ||
      !Number.isFinite(depth) || depth < 0 || depth > 1) throw new RangeError("Invalid layer travel");
  return {delayMs:0,durationMs,channels:[{channel:"dx",keys:[
    {tMs:0,value:0},{tMs:durationMs,value:distance*depth,ease:"glide"},
  ]}]};
}
