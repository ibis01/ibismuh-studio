// test-lane-column-precedence.mts — THE LANE IDENTITY BATTERY (Phase 2 of
// the multi-engine repair).
//
// THE LAW: the persisted lane column is AUTHORITATIVE whenever present.
// renderMode is an execution hint and MAY be shared by multiple lanes —
// the advertisement and podcast engines compile to GraphicsDoc on the
// graphics renderer's shared execution, so all three lanes carry the
// story+graphics pair. Identity is NEVER inferred from render mode alone:
// a row whose renderMode is "graphics" is graphics2d, advertisement, OR
// podcast — only the column (or, for legacy rows, the auditable backfill
// label table) decides.
//
// Pins the decision points across the paths the audit mapped:
//   persistence/backfill   — deriveLaneForBackfill (labeled, rationaled);
//   queue/render dispatch  — engineLaneOf (the execution hint admits the
//                            whole shared pair; identity stays in the column);
//   render admission       — resolveRowLane column-first (Slice B's gate);
//   legacy ambiguity       — resolveLaneFromRow's explicit ambiguous shape
//                            (never a silent Ken Burns default);
//   contracts              — the three shared-pair lanes carry DISTINCT
//                            planners/QC profiles despite ONE renderMode.
//
// Run: npm run test:lane-column-precedence   (pure — CI step)

import assert from "node:assert/strict";
import {
  resolveRowLane,
  resolveLaneFromRow,
  deriveLaneForBackfill,
  LANE_CONTRACTS,
} from "../src/lib/ibismuh/lane-contracts";
import { engineLaneOf } from "../src/lib/ibismuh/engine-retry";
import { validateGraphicsDocForLane, type LanePayloadVerdict } from "../src/lib/ibismuh/lane-payload";
import type { GraphicsDoc } from "../src/lib/ibismuh/graphics/types";

let passed = 0;
let failed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}\n    ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ---------- column precedence ----------

await test("THE COLUMN WINS: an advertisement row (renderMode 'graphics') resolves advertisement, never graphics2d", () => {
  const row = resolveRowLane("advertisement", "story", "graphics");
  assert.equal(row.status, "resolved");
  if (row.status !== "resolved") return;
  assert.equal(row.lane.type, "advertisement");
  assert.equal(row.source, "column");
});

await test("THE COLUMN WINS: a podcast row on the shared pair resolves podcast", () => {
  const row = resolveRowLane("podcast", "story", "graphics");
  assert.equal(row.status, "resolved");
  if (row.status !== "resolved") return;
  assert.equal(row.lane.type, "podcast");
  assert.equal(row.source, "column");
});

await test("THE COLUMN WINS over a DIFFERENT derived lane: a columned graphics2d row stays graphics2d", () => {
  const row = resolveRowLane("graphics2d", "story", "graphics");
  assert.equal(row.status, "resolved");
  if (row.status !== "resolved") return;
  assert.equal(row.lane.type, "graphics2d");
  assert.equal(row.source, "column");
});

await test("an UNKNOWN column value FAILS CLOSED — never re-derived over a persisted identity", () => {
  const row = resolveRowLane("3d-cinema", "story", "graphics");
  assert.equal(row.status, "unknown");
  if (row.status !== "unknown") return;
  assert.match(row.message, /refusing to re-derive over a persisted identity/);
});

await test("a NULL column derives honestly (source: derived)", () => {
  const row = resolveRowLane(null, "story", "whiteboard");
  assert.equal(row.status, "resolved");
  if (row.status !== "resolved") return;
  assert.equal(row.lane.type, "whiteboard");
  assert.equal(row.source, "derived");
});

// ---------- the shared-pair ambiguity, named ----------

await test("the shared pair is AMBIGUOUS by derivation: story+graphics names all three candidates", () => {
  const row = resolveLaneFromRow("story", "graphics");
  assert.equal(row.status, "ambiguous");
  if (row.status !== "ambiguous") return;
  assert.deepEqual([...row.candidates].sort(), ["advertisement", "graphics2d", "podcast"]);
  assert.match(row.message, /no silent Ken Burns default/);
});

await test("the backfill label table derives story+graphics → graphics2d WITH the written rationale", () => {
  const d = deriveLaneForBackfill("story", "graphics");
  assert.equal(d.status, "ambiguous-labeled");
  if (d.status !== "ambiguous-labeled") return;
  assert.equal(d.lane, "graphics2d");
  assert.ok(d.rationale.includes("advertisement") && d.rationale.includes("podcast"),
    "the rationale names the newer lanes the pair predates");
});

await test("the backfill label table derives story+kenburns → story WITH the written rationale", () => {
  const d = deriveLaneForBackfill("story", "kenburns");
  assert.equal(d.status, "ambiguous-labeled");
  if (d.status !== "ambiguous-labeled") return;
  assert.equal(d.lane, "story");
  assert.ok(d.rationale.includes("character"), "the rationale names the co-owning lane");
});

await test("an UNLABELLED ambiguity derives NOTHING (no silent inference)", () => {
  // story+animated is a single-candidate pair today — craft the unknown
  // case through a pair no lane pins: format "story", renderMode "x".
  const d = deriveLaneForBackfill("story", "nonexistent-mode");
  assert.equal(d.status, "unknown");
  if (d.status !== "unknown") return;
  assert.ok(d.message.length > 0, "the refusal carries its message");
});

// ---------- the execution hint vs identity split ----------

await test("the EXECUTION hint admits the whole shared pair: engineLaneOf('graphics') is 'graphics' for all three lanes", () => {
  // The renderer choice is legitimately shared; the identity is not.
  assert.equal(engineLaneOf("graphics"), "graphics");
  assert.equal(engineLaneOf("whiteboard"), "whiteboard");
  assert.equal(engineLaneOf("kenburns"), null);
});

await test("the three shared-pair lanes keep DISTINCT contracts despite ONE renderMode", () => {
  const g = LANE_CONTRACTS.graphics2d;
  const a = LANE_CONTRACTS.advertisement;
  const p = LANE_CONTRACTS.podcast;
  // Same execution hint — and the SAME queue job kind, by design: the
  // shared substrate renders through ONE handler; identity lives in the
  // column, not in a duplicated job kind.
  assert.equal(g.renderMode, a.renderMode);
  assert.equal(a.renderMode, p.renderMode);
  assert.equal(g.queueJobKind, a.queueJobKind);
  assert.equal(a.queueJobKind, p.queueJobKind);
  // Different identity fields — the fields that must NEVER be inferred
  // from the shared mode:
  assert.notEqual(g.planner, a.planner);
  assert.notEqual(g.planner, p.planner);
  assert.notEqual(a.planner, p.planner);
  assert.notEqual(g.qcProfile, a.qcProfile, "the ad's QC family is its own");
  assert.notEqual(a.qcProfile, p.qcProfile, "the podcast's QC family is its own");
  assert.notEqual(g.analyticsId, a.analyticsId, "dashboards read the lane, never the renderMode");
  assert.notEqual(a.analyticsId, p.analyticsId, "the ad and podcast analytics identities are their own");
  // Each engine versions INDEPENDENTLY (equal today by coincidence, not
  // by coupling): the versions are honest semver strings.
  assert.match(a.engineVersion, /^\d+\.\d+\.\d+$/);
  assert.match(p.engineVersion, /^\d+\.\d+\.\d+$/);
});

// ---------- the admission seam rides the column ----------

function docWith(scenes: Array<Record<string, unknown>>): GraphicsDoc {
  return { version: 1, title: "t", width: 1920, height: 1080, fps: 30, scenes: scenes as never } as GraphicsDoc;
}

await test("render admission judges by the COLUMN-resolved lane: the same doc, different laws", () => {
  const unsourcedCounter = docWith([
    {
      id: "g1", narration: "n", background: "#ffffff",
      elements: [{ id: "e1", kind: "counter", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, counter: { from: 0, to: 42 } }],
    },
  ]);
  // A columned ADVERTISEMENT row: the counter honesty wall applies.
  const adRow = resolveRowLane("advertisement", "story", "graphics");
  assert.equal(adRow.status, "resolved");
  if (adRow.status !== "resolved") return;
  const adVerdict: LanePayloadVerdict = validateGraphicsDocForLane(adRow.lane.type, unsourcedCounter);
  assert.equal(adVerdict.ok, false);
  if (!adVerdict.ok) assert.equal(adVerdict.rejections[0].code, "advertisement-counter-law-violation");
  // The same doc on a columned GRAPHICS2D row: the base law only.
  const gRow = resolveRowLane("graphics2d", "story", "graphics");
  assert.equal(gRow.status, "resolved");
  if (gRow.status !== "resolved") return;
  const gVerdict = validateGraphicsDocForLane(gRow.lane.type, unsourcedCounter);
  assert.equal(gVerdict.ok, true);
  // A LEGACY row (column null) falls to the base law — the ambiguity is
  // named at the call site (Slice B's refusal message), never re-derived.
  const legacy = resolveRowLane(null, "story", "graphics");
  assert.equal(legacy.status, "ambiguous");
});

console.log(`\nlane-column-precedence: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
