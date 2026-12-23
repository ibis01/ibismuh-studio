import { serializeGraphicsProject, type GraphicsDoc } from "./graphics/types";

type Planner = "advertisement" | "podcast";
type Aspect = "16:9" | "9:16" | "1:1";

// Keep editable source outside the render document. A generic graphics
// rewrite deliberately drops it since those edits can invalidate the plan.
export function writePlannedGraphics<T>(rev: number, doc: GraphicsDoc, lane: Planner, aspect: Aspect, brief: T) {
  const envelope = serializeGraphicsProject({ rev, doc });
  return envelope.slice(0, -1) + ',"editor":' + JSON.stringify({ lane, aspect, brief }) + "}";
}

export function readEditorBrief<T>(raw: string | null, lane: Planner, parse: (value: unknown) => T) {
  if (!raw) return null;
  try {
    const editor = JSON.parse(raw)?.editor;
    if (editor?.lane !== lane || !["16:9", "9:16", "1:1"].includes(editor.aspect)) return null;
    return { aspect: editor.aspect as Aspect, brief: parse(editor.brief) };
  } catch {
    // A legacy project or unreadable brief must not break playback.
    return null;
  }
}
