// whiteboard/svg.ts — the compatibility shim (Slice A). The module moved
// VERBATIM to the neutral render kernel (render-kernel/svg.ts): graphics,
// characters, advertisement and podcast were importing the whiteboard
// package for lane-neutral geometry — the kernel owns it now. The named
// re-export list is EXPLICIT on purpose: a bare `export *` compiles to a
// CJS __reExport under tsx and Node's named-export detection then sees
// nothing (the battery crash this shim fixes); explicit names keep the
// shim statically linkable from every consumer (batteries included).
export {
  // types
  type FlattenedSubpath,
  type PathCommand,
  type PathSample,
  type PathSegment,
  type Placement,
  type Point,
  // constants
  TOKENS_PER_CMD,
  // sanitizer
  sanitizeSvg,
  // path grammar + geometry
  bezierFlatPoints,
  countPathCommands,
  flattenPath,
  flattenSubpathPoints,
  fmt2,
  normalizeCommands,
  parsePathData,
  pathSegments,
  polylineD,
  rdp,
  reversePathD,
  sampleAtLength,
  totalLength,
  transformPoint,
} from "../render-kernel/svg";
