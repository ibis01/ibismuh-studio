#!/usr/bin/env node
/**
 * WB-PLAYBOOKS Phase Three — the render-integration battery: the direction
 * receipt in the S117 manifest, the preflight findings, and the additive
 * honesty laws around them.
 *
 *   node --import tsx scripts/test-playbooks-render.mts
 *
 * The pins:
 *   1. MANIFEST RECEIPT — the RenderManifest carries the playbook block;
 *      parseRenderManifest round-trips it; a corrupt block is dropped
 *      (never a wrong receipt); a pre-playbook manifest parses with the
 *      block ABSENT (the additive law).
 *   2. STALENESS NEUTRALITY — compareManifest's verdict is IDENTICAL with
 *      and without the playbook block (observability never changes the
 *      staleness law).
 *   3. THE AVAILABILITY LAW — the receipt's `available` mirrors the live
 *      registry (published/deprecated resolve; unknown ids/versions and
 *      retired records do not).
 *   4. PREFLIGHT FINDINGS — a pinned direction reports pass with the
 *      live adapter named; an unknown version warns with a corrective;
 *      a legacy doc reports "unmeasured" (a check that did not execute is
 *      NEVER represented as a pass).
 *   5. THE STAMP LAW — the whiteboard job's manifest write site stamps
 *      the receipt from the RENDERED DOC's meta (source pin: the doc IS
 *      the snapshot; the stamp never invents identity).
 */

import assert from "node:assert/strict";
import fs from "node:fs";

import {
  parseRenderManifest,
  compareManifest,
  type RenderManifest,
  type AssemblyEntry,
} from "../src/lib/ibismuh/render-assembly";
import {
  playbookPreflightFindings,
  resolvePlaybookRecord,
  ADAPTER_VERSION,
} from "../src/lib/ibismuh/playbooks/registry";

let passed = 0;
function ok(cond: unknown, label: string): void {
  assert.ok(cond, label);
  passed++;
  console.log(`  ✓ ${label}`);
}

// ===========================================================================
console.log("\n◆ 1. THE MANIFEST RECEIPT — additive, tolerant, honest");
// ===========================================================================

{
  const base = {
    schema: 1,
    renderedAt: "2026-12-05T00:00:00.000Z",
    mode: "whiteboard",
    entries: [{ sceneIndex: 1, sceneId: "scene-1", source: "baseline", revisionVersion: null }],
  };
  const withPlaybook: RenderManifest = {
    ...base,
    playbook: {
      id: "warm-storyboard",
      version: "1.0.0",
      adapterVersion: ADAPTER_VERSION,
      resolutionHash: "wbres1-abc",
      available: true,
      scope: "unmodified-only",
    },
  };
  const parsed = parseRenderManifest(JSON.stringify(withPlaybook));
  ok(parsed?.playbook?.id === "warm-storyboard", "the playbook block round-trips through parse");
  ok(parsed?.playbook?.available === true && parsed?.playbook?.scope === "unmodified-only", "availability + scope round-trip");

  const legacy = parseRenderManifest(JSON.stringify(base));
  ok(legacy !== null && legacy.playbook === undefined, "a pre-playbook manifest parses with the block ABSENT");

  const corrupt = parseRenderManifest(
    JSON.stringify({ ...base, playbook: { id: 42, version: null } })
  );
  ok(corrupt !== null && corrupt.playbook === undefined, "a corrupt playbook block is DROPPED (never a wrong receipt)");
}

// ===========================================================================
console.log("\n◆ 2. STALENESS NEUTRALITY — observability never moves the law");
// ===========================================================================

{
  const entries: AssemblyEntry[] = [
    { sceneIndex: 1, sceneId: "scene-1", source: "baseline", revisionVersion: null },
  ];
  const manifestBase = {
    schema: 1 as const,
    renderedAt: "2026-12-05T00:00:00.000Z",
    mode: "whiteboard",
    entries,
  };
  const plain: RenderManifest = { ...manifestBase };
  const receipted: RenderManifest = {
    ...manifestBase,
    playbook: {
      id: "classic-ink",
      version: "1.0.0",
      adapterVersion: ADAPTER_VERSION,
      resolutionHash: "wbres1-x",
      available: true,
    },
  };
  const a = compareManifest(plain, entries);
  const b = compareManifest(receipted, entries);
  assert.deepEqual(a, b, "the staleness verdict is identical with and without the receipt");
  ok(true, "compareManifest ignores the playbook block");
}

// ===========================================================================
console.log("\n◆ 3. THE AVAILABILITY LAW — the mirror of the live registry");
// ===========================================================================

{
  const found = resolvePlaybookRecord("classic-ink", "1.0.0");
  ok(found.code === "found", "a published version resolves");
  const unknown = resolvePlaybookRecord("classic-ink", "9.9.9");
  ok(unknown.code === "unknown_version", "an unknown version does NOT resolve (available:false law)");
  const unknownId = resolvePlaybookRecord("no-such-direction", "1.0.0");
  ok(unknownId.code === "unknown_playbook", "an unknown id does NOT resolve");
}

// ===========================================================================
console.log("\n◆ 4. PREFLIGHT FINDINGS — three-state, never a fake pass");
// ===========================================================================

{
  const pinned = playbookPreflightFindings({
    id: "warm-storyboard",
    version: "1.0.0",
    adapterVersion: ADAPTER_VERSION,
  });
  ok(pinned.length === 2, "a pinned direction yields existence + adapter checks");
  ok(pinned.every((f) => f.status === "pass"), "a live pinned direction reports pass");
  ok(pinned.some((f) => f.detail.includes(ADAPTER_VERSION)), "the adapter finding names the live adapter");

  const orphan = playbookPreflightFindings({ id: "classic-ink", version: "9.9.9", adapterVersion: ADAPTER_VERSION });
  ok(orphan.length === 1 && orphan[0].status === "warning", "an orphaned version WARNS (never blocks, never passes silently)");
  ok(/re-apply a direction/.test(orphan[0].detail), "the warning carries the corrective step");

  const legacy = playbookPreflightFindings(null);
  ok(legacy.length === 1 && legacy[0].status === "unmeasured", "a legacy doc reports UNMEASURED (never a fake pass)");
}

// ===========================================================================
console.log("\n◆ 5. THE STAMP LAW — the receipt reads the RENDERED doc");
// ===========================================================================

{
  const src = fs.readFileSync("src/lib/ibismuh/video-jobs.ts", "utf8");
  ok(
    src.includes("if (doc.meta?.playbook) {") &&
      src.includes("wbManifest.playbook = {") &&
      src.includes("available: lookup.code === \"found\""),
    "the whiteboard job stamps the receipt from the doc's meta (never invented)"
  );
  ok(
    src.includes("import { resolvePlaybookRecord } from \"./playbooks/registry\";"),
    "the availability check rides the ONE registry lookup"
  );
  const manifest = fs.readFileSync("src/lib/ibismuh/render-assembly.ts", "utf8");
  ok(
    manifest.includes("playbook?: {") && manifest.includes("available: boolean;"),
    "the manifest type carries the receipt block"
  );
}

console.log(`\n✓ WB-PLAYBOOKS Phase Three render battery green — ${passed} pins`);
