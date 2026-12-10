#!/usr/bin/env node
// backfill-video-lane.mts — ADR 0004 (multi-engine Phase 2 / S2): derive the
// canonical `Video.lane` for every row that predates the column, idempotently
// and auditable. The derivation LAW is registry-pure
// (deriveLaneForBackfill in src/lib/ibismuh/lane-contracts.ts — battery-pinned
// by scripts/test-video-lanes.mts); this script is only the DB wrapper:
//
//   resolved pair          -> lane = the resolved lane
//   ambiguous story+kenburns -> lane = "story" + the ADR rationale recorded
//   unknown pair           -> lane stays NULL, the row lands in the receipt
//                             for a human decision (never guessed)
//   row already set        -> skipped untouched (idempotent re-runs)
//
// Every decision (and every skip) is recorded in a JSON receipt under
// docs/baselines/ so the mapping is auditable next to the row ids it
// touched. Run: node --import tsx scripts/backfill-video-lane.mts [--dry]
// Requires DATABASE_URL (the datasource law: one URL resolution path).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { db } from "../src/lib/db";
import { deriveLaneForBackfill } from "../src/lib/ibismuh/lane-contracts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const dry = process.argv.includes("--dry");

if (!process.env.DATABASE_URL) {
  console.error("[backfill-video-lane] DATABASE_URL is not set — the datasource law resolves exactly one URL from the environment.");
  process.exit(1);
}

interface Decision {
  videoId: string;
  format: string;
  renderMode: string;
  decision: "resolved" | "ambiguous-labeled" | "unknown" | "already-set" | "unchanged-unknown";
  lane: string | null;
  rationale?: string;
  message?: string;
}

const decisions: Decision[] = [];

const videos = await db.video.findMany({
  select: { id: true, lane: true, format: true, renderMode: true },
  orderBy: { createdAt: "asc" },
});

for (const v of videos) {
  if (v.lane) {
    decisions.push({ videoId: v.id, format: v.format, renderMode: v.renderMode, decision: "already-set", lane: v.lane });
    continue;
  }
  const derived = deriveLaneForBackfill(v.format, v.renderMode);
  if (derived.status === "unknown") {
    decisions.push({ videoId: v.id, format: v.format, renderMode: v.renderMode, decision: "unchanged-unknown", lane: null, message: derived.message });
    continue;
  }
  decisions.push({
    videoId: v.id,
    format: v.format,
    renderMode: v.renderMode,
    decision: derived.status,
    lane: derived.lane,
    ...(derived.status === "ambiguous-labeled" ? { rationale: derived.rationale } : {}),
  });
  if (!dry) {
    await db.video.update({ where: { id: v.id }, data: { lane: derived.lane } });
  }
}

const set = decisions.filter((d) => d.decision === "resolved" || d.decision === "ambiguous-labeled").length;
const ambiguous = decisions.filter((d) => d.decision === "ambiguous-labeled").length;
const unknown = decisions.filter((d) => d.decision === "unchanged-unknown").length;
const already = decisions.filter((d) => d.decision === "already-set").length;

console.log(`[backfill-video-lane] rows: ${videos.length} — set: ${set} (ambiguous-labeled: ${ambiguous}), already-set: ${already}, left NULL (unknown pair, human decision): ${unknown}${dry ? " — DRY RUN, nothing written" : ""}`);

if (!dry) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const out = path.join(root, "docs", "baselines", `video-lane-backfill-${stamp}.json`);
  const receipt = {
    schema: "video-lane-backfill/1",
    generatedAt: new Date().toISOString(),
    law: "ADR 0004 — deriveLaneForBackfill (registry-pure, battery-pinned)",
    totals: { rows: videos.length, set, ambiguousLabeled: ambiguous, alreadySet: already, leftNullUnknown: unknown },
    decisions,
  };
  fs.writeFileSync(out, JSON.stringify(receipt, null, 2) + "\n");
  console.log(`[backfill-video-lane] receipt: docs/baselines/${path.basename(out)}`);
}

await db.$disconnect();
process.exit(0);
