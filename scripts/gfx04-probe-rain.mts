// GFX-SPRINT-04 — the rain/caption failure-reason probe (ENGINE.md §1 step 1:
// "Capture the actual failure reason"). Runs the recovered sweep against the
// recovered rain document at the defect window (film frames 456..480 = 19..20s
// = scene r3 local 4000..5000ms) and prints, per frame: live boxes, overlap,
// and WHICH exemption path (if any) suppressed the finding.
import { frameAt, graphicsSceneDurationsMs } from "../src/lib/ibismuh/graphics/frame";
import { placedElementBox } from "../src/lib/ibismuh/graphics/motion";
import { graphicsGroupClaims } from "../src/lib/ibismuh/graphics/compose";
import { visualQaSweep, qaFramePlan } from "../src/lib/ibismuh/graphics/visual-qa";
import { installGraphicsFontMetrics } from "../src/lib/ibismuh/graphics/font-metrics";
import { buildFilmRain } from "./gfx-sprint03-films2";

installGraphicsFontMetrics();
const doc = buildFilmRain();
const sceneMs = graphicsSceneDurationsMs(doc);
console.log("scene durations:", sceneMs, "total", sceneMs.reduce((a, b) => a + b, 0));

const r3 = doc.scenes[2];
console.log("r3 elements:", r3.elements.map((e) => `${e.id}:${e.kind}`).join(", "));

function boxAt(globalMs: number, ids: string[]) {
  const state = frameAt(doc, globalMs);
  const pos = new Map(state.elements.map((e) => [e.id, e]));
  const claims = graphicsGroupClaims(r3);
  const out: Record<string, string> = {};
  for (const el of r3.elements) {
    if (!ids.includes(el.id) && !ids.some((i) => i.startsWith(el.id))) continue;
    const f = pos.get(el.id);
    if (f === undefined) { out[el.id] = "absent"; continue; }
    const parentId = claims.get(el.id);
    const pf = parentId !== undefined ? pos.get(parentId) : undefined;
    const probe = { ...el, at: { x: f.x + (pf?.x ?? 0), y: f.y + (pf?.y ?? 0), scale: f.scale, rotateDeg: el.at.rotateDeg } };
    const b = placedElementBox(r3 as never, probe);
    out[el.id] = `box=[${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}x${Math.round(b.h)}] op=${(f.opacity ?? 1).toFixed(2)} pr=${(f.progress ?? 1).toFixed(2)}`;
  }
  return out;
}

// The defect window: film 19..20s = global 19000..20000. Also sweep neighbors.
for (const g of [18600, 19000, 19500, 20000, 20500, 21000]) {
  console.log(`\n-- film t=${g}ms (r3 local ${g - 15000})`);
  console.log(JSON.stringify(boxAt(g, ["r3-mtn", "r3-cap", "r3-river", "r3-rain"])));
}

// Overlap math at the worst sample (r3 local 6000 = film 21000 — caption fully settled).
const state = frameAt(doc, 21000);
const pos = new Map(state.elements.map((e) => [e.id, e]));
const mtn = placedElementBox(r3 as never, { ...(r3.elements.find((e) => e.id === "r3-mtn") as never), at: { ...(pos.get("r3-mtn") as never) } } as never);
const cap = placedElementBox(r3 as never, { ...(r3.elements.find((e) => e.id === "r3-cap") as never), at: { ...(pos.get("r3-cap") as never) } } as never);
const ox = Math.min(mtn.x + mtn.w, cap.x + cap.w) - Math.max(mtn.x, cap.x);
const oy = Math.min(mtn.y + mtn.h, cap.y + cap.h) - Math.max(mtn.y, cap.y);
console.log(`\nmountain box [${mtn.x},${mtn.y} ${mtn.w}x${mtn.h}] caption box [${cap.x},${cap.y} ${cap.w}x${cap.h}]`);
console.log(`raw intersection ${Math.round(ox)}x${Math.round(oy)} = ${ox > 0 && oy > 0 ? Math.round(ox * oy) : 0}px²`);

// Would the recovered sweep report it? Dense per-frame samples across r3.
const dense: ReturnType<typeof qaFramePlan> = [];
for (let t = 0; t < 7000; t += 41) dense.push({ sceneId: "r3", sceneIndex: 2, tMs: t, reason: "probe-dense" });
const sweep = visualQaSweep(doc, { samples: dense });
console.log(`\nsweep dense r3: framesChecked=${sweep.framesChecked} fails=${sweep.findings.filter((f) => f.severity === "fail").length}`);
for (const f of sweep.findings.filter((f) => f.severity === "fail").slice(0, 8)) console.log(`  [${f.kind}] t=${f.tMs} ${f.a} vs ${f.b ?? "-"}: ${f.detail}`);
