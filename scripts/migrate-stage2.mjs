#!/usr/bin/env node
import { createPrisma } from "../src/lib/ibismuh/prisma-factory.mjs";

// Stage 2 — multi-user transition. Idempotent; safe to run repeatedly.
//
// WHAT IT DOES
//   1. SQLite (local dev / sandbox):
//        phase 1 (raw SQL): add nullable organizationId to the 10 content
//          tables + nullable userId on Activity/Job, backfill existing rows to
//          the bootstrap organization 'default', RENAME Setting -> LegacySetting
//          (a rename, never a drop — legacy rows survive until claimed).
//        phase 2: prisma db push — creates the new identity tables (User,
//          Organization, Membership, Session, UserSetting, YouTubeAccount,
//          ProviderCredential) and tightens organizationId to NOT NULL + FK.
//        phase 3: create the bootstrap organization 'default' row (only when
//          legacy content exists) + the partial unique index that guarantees
//          at most one owner per organization.
//   2. Postgres (production / Vercel):
//        baseline detection + prisma migrate deploy. A database with tables
//        but no _prisma_migrations history (Vercel Postgres pushed with
//        `db push` in the Stage-1 era, before the migration chain existed)
//        gets the matching prefix of the chain marked as applied via
//        `migrate resolve` (sentinel tables/columns fingerprint the schema
//        state), then `migrate deploy` applies the rest — the designed
//        upgrade path (ADD COLUMN organizationId DEFAULT 'default' + DROP
//        DEFAULT, Setting -> LegacySetting rename, bootstrap org, partial
//        index, and every later stage). Runs from postinstall on every
//        deploy: idempotent (a fully-migrated database is a no-op).
//        S60 repairs (both idempotent, both observed live on the production
//        Vercel DB): the VoiceProfile missing-table repair below, and the
//        Setting_pkey survivor — stage2's ALTER TABLE RENAME leaves the PK
//        constraint's ORIGINAL name on LegacySetting, so auth_setting's
//        CREATE TABLE "Setting" collides with it (42P07) and the chain
//        wedges on every deploy until the survivor is renamed away.
//
// WHY THE BOOTSTRAP ORG EXISTS: legacy single-user data must keep a tenant
// after the schema change. It is parked under organization 'default' until the
// first person registers AND proves the old studio password; the register
// claim flow (src/app/api/auth/register) then transfers it to their own new
// organization and migrates the LegacySetting rows (see ROADMAP Stage 2).
//
// Run it with: npm run migrate:stage2 (also called by setup:local and by
// postinstall on every install, both providers).

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const prismaBin = join(root, "node_modules", ".bin", "prisma");

// --- resolve DATABASE_URL the same way postinstall.mjs does: platform env
// var FIRST (Vercel/CI inject it there and ship no .env file), then the local
// .env file, then the SQLite fallback. Reading only .env made this script
// classify a Postgres deployment as SQLite and run PRAGMA/SQLite SQL against
// it (hard crash) — the same bug class postinstall.mjs carried until d7816e3.
let url = (process.env.DATABASE_URL || "").trim();
const envPath = join(root, ".env");
if (!url && existsSync(envPath)) {
  const m = readFileSync(envPath, "utf8").match(
    /^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/m
  );
  url = m ? m[1].trim() : "";
}
if (!url) url = "file:../db/custom.db";
// Prisma 7 resolves relative file: URLs against the CWD; the repo's one
// convention anchors them at the SCHEMA directory (restore-drill.mts and
// test-backup.mts join the same way) — '../db/custom.db' = <root>/db.
// Children get the schema-anchored ABSOLUTE form (see postinstall.mjs).
if (url.startsWith("file:") && !url.slice("file:".length).startsWith("/")) {
  url = `file:${join(root, "prisma", url.slice("file:".length))}`;
}
const isSqlite = url.startsWith("file:");

// Prisma 7 (U2): the CLI reads the datasource URL from prisma.config.ts's
// env("DATABASE_URL") — the PROCESS env only, .env is no longer auto-loaded.
// This script resolved the URL above, so EVERY CLI child gets it injected.
// The old "the caller's env already points at the right database" assumption
// broke on fresh clones/CI (no platform env var → PrismaConfigEnvError —
// five of eight CI jobs died at postinstall on 2026-11-20).
const run = (args, opts = {}) =>
  execFileSync(prismaBin, args, {
    stdio: "inherit",
    cwd: root,
    env: { ...process.env, DATABASE_URL: url },
    ...opts,
  });

const execSql = (schemaFile, sql) => {
  // Prisma 7: `db execute` no longer accepts --schema — the datasource URL
  // comes from prisma.config.ts (env DATABASE_URL), injected below from the
  // URL this script resolved. schemaFile stays in the signature for the log
  // line / future per-schema configs.
  const child = execFileSync(
    prismaBin,
    ["db", "execute", "--stdin"],
    {
      cwd: root,
      input: sql,
      stdio: ["pipe", "inherit", "inherit"],
      env: { ...process.env, DATABASE_URL: url },
    }
  );
  return child;
};

// --- content tables that gain organizationId in phase 1 ---
const TENANT_TABLES = [
  "Channel",
  "Character",
  "Video",
  "Activity",
  "ResearchSession",
  "ScheduleSlot",
  "VideoStat",
  "VoiceProfile",
  "MusicTrack",
  "Job",
];

const log = (msg) => console.log(`[migrate-stage2] ${msg}`);

// --- Postgres baseline sentinels -------------------------------------------
// Fingerprint of the schema state each migration leaves behind. Used ONLY
// when _prisma_migrations is absent (a database managed outside the chain,
// e.g. pushed with `prisma db push` before this repo grew migrations): the
// newest migration whose sentinel exists decides how much of the chain is
// marked as already applied. Keep in sync with prisma/migrations/*.
export const BASELINE_SENTINELS = [
  { migration: "000000000000_init", table: "Setting" },
  { migration: "20261101000000_stage2_multiuser", table: "User" },
  { migration: "20261101050000_stage3_queue", column: ["Job", "maxAttempts"] },
  { migration: "20261101060000_stage3b_usage_storage", table: "StorageUsage" },
  { migration: "20261101070000_stage3c_job_payload", column: ["Job", "payload"] },
  { migration: "20261101110000_stage5_director", column: ["Video", "shotList"] },
  { migration: "20261101123000_stage5_world", table: "Location" },
  { migration: "20261101140000_stage5_sources", column: ["Video", "researchSources"] },
  { migration: "20261102000000_stage6_publishing", column: ["Video", "timeline"] },
  { migration: "20261102010000_stage7_billing", table: "Plan" },
  { migration: "20261102020000_stage71_billing_integrity", table: "ProcessedWebhookEvent" },
  { migration: "20261102030000_stage72_credit_reservations", column: ["CreditLedger", "reconcilesId"] },
  // S60 — the tail sentinels. The list MUST track prisma/migrations/*; it
  // had silently stopped at stage72, so a legacy database db-push'd at any
  // newer era collided with the chain's CREATE TABLEs and wedged. Two
  // disambiguations worth knowing:
  //   • auth_setting's Setting has the same NAME as init's but a different
  //     shape — init's carried updatedAt, auth_setting's does not. An
  //     init-era fingerprint (Setting WITH updatedAt) must fall through to
  //     the init sentinel, never baseline the tail.
  //   • s40/s49 fingerprint on Video columns, the same fields the dashboard
  //     routes select — the exact columns whose absence 500s /api/videos.
  {
    migration: "20261102040000_auth_setting",
    table: "Setting",
    unlessColumn: ["Setting", "updatedAt"],
  },
  { migration: "20261104140000_s20_api_token_registry", table: "ApiToken" },
  { migration: "20261105000000_s32_spend_reservations", table: "SpendReservation" },
  { migration: "20261106000000_s40_qc_enforcement", column: ["Video", "qcOverrideAt"] },
  { migration: "20261107000000_s46_auth_attempt", table: "AuthAttempt" },
  { migration: "20261107000000_s49_content_policy", column: ["Video", "contentPolicy"] },
  // 2026-12 P1 remediation — the tail sentinels had silently stopped at s49
  // again (the exact S60 failure mode: a db-push'd CURRENT schema baselines
  // only through s49, then migrate deploy replays s67's ADD COLUMN and
  // wedges). The list now runs through the chain tail. Two migrations
  // deliberately carry NO sentinel and are safe to replay on a fully-current
  // schema (unit-pinned by the chain-coverage guard in test-unit.mts):
  //   • s_hardening_license_default — a single idempotent ALTER COLUMN SET
  //     DEFAULT; no schema artifact to fingerprint, replay is a no-op.
  //   • audit_f2_sandbox_org_backfill — guarded DO block, no-op unless
  //     exactly one Organization exists AND 'local' rows remain.
  { migration: "20261110000000_s67_whiteboard_doc", column: ["Video", "whiteboardProject"] },
  { migration: "20261110120000_s69_whiteboard_assets", table: "WhiteboardAssetUpload" },
  { migration: "20261110130000_s72_retention_report", column: ["Video", "retentionReport"] },
  { migration: "20261111000000_s88_reference_analysis", column: ["Video", "referenceAnalysis"] },
  { migration: "20261111090000_s94_scene3d", column: ["Video", "scene3d"] },
  { migration: "20261113150000_s100_job_leases", column: ["Job", "leaseToken"] },
  { migration: "20261113160000_s101_storage_reservations", table: "StorageReservation" },
  { migration: "20261114000000_s102_rate_limit_counters", table: "RateLimitCounter" },
  { migration: "20261115000000_s112_scene_revisions", table: "SceneRevision" },
  { migration: "20261116000000_s113_scene_artifacts", table: "SceneArtifact" },
  { migration: "20261117000000_s115_repair_cost_idempotency", table: "SceneRepair" },
  { migration: "20261118000000_s116_scene_recheck", column: ["SceneRevision", "recheck"] },
  { migration: "20261119000000_s117_render_manifest", column: ["Video", "renderManifest"] },
  { migration: "20261120000000_s123_graphics_doc", column: ["Video", "graphicsDoc"] },
  { migration: "20261120000000_s123_graphics_project", column: ["Video", "graphicsProject"] },
  { migration: "20261121000000_s125_character_rig", column: ["Character", "rigDoc"] },
  { migration: "20261122000000_s126_graphics_imports", table: "GraphicsImport" },
  // s_hardening_tenant_fk fingerprints on its composite UNIQUE INDEX — a
  // column/table check cannot see it (it only adds constraints), and a
  // db-push'd current schema HAS "Channel_id_organizationId_key", so
  // replaying the migration would collide on DROP CONSTRAINT/CREATE INDEX.
  {
    migration: "20261123130000_s_hardening_tenant_fk",
    index: ["Channel", "Channel_id_organizationId_key"],
  },
  { migration: "20261124000000_wb_p0_trace_meta", column: ["WhiteboardAssetUpload", "traced"] },
  // s127 — the studio tenant-composite FK. Like s_hardening_tenant_fk it is
  // constraint-only work (no table/column artifact), so it fingerprints on
  // its composite UNIQUE INDEX; a db-push'd current schema carries it (the
  // schema declares @@unique([id, organizationId]) + composite relations),
  // and replaying the migration against one would collide on the index.
  {
    migration: "20261201200000_s127_studio_tenant_composite_fk",
    index: ["StudioProject", "StudioProject_id_organizationId_key"],
  },
  // s_captions_state — the captions lane's independent completion state
  // (Phase One slice 3). A bare ALTER TABLE ADD COLUMN (non-replayable by
  // construction); a db-push'd current schema carries Video.captionsState,
  // so replaying against one would collide on the duplicate column.
  { migration: "20261204120000_s_captions_state", column: ["Video", "captionsState"] },
  // phase6_playbook_receipt — the row-lane direction receipt (WB-PLAYBOOKS
  // Phase Six). A bare ALTER TABLE ADD COLUMN (non-replayable by
  // construction); a db-push'd current schema carries Video.playbookReceipt,
  // so replaying against one would collide on the duplicate column.
  { migration: "20261205120000_phase6_playbook_receipt", column: ["Video", "playbookReceipt"] },
  // v_opening_voice_approval — the introduction system's independent voice
  // approval (Programme V). A bare ALTER TABLE ADD COLUMN (non-replayable
  // by construction); a db-push'd current schema carries
  // Video.openingVoiceApprovedAt, so replaying against one would collide
  // on the duplicate column.
  { migration: "20261207120000_v_opening_voice_approval", column: ["Video", "openingVoiceApprovedAt"] },
  // drift_reconciliation (R-12) — the studio/review/music-director families
  // join the chain (the s127 promise, enforced by the drift gate). It
  // fingerprints on ReviewReceipt: a table ONLY this migration and the
  // current schema declare, so a db-push'd CURRENT schema baselines through
  // it (already schema-shaped — the guarded form would be a no-op), while
  // an older db-push'd database falls through to its era's sentinel and
  // deploys the reconciliation normally (every statement is guarded).
  { migration: "20261209120000_drift_reconciliation", table: "ReviewReceipt" },
  // video_lane_identity (ADR 0004, multi-engine Phase 2) — the canonical
  // engine identity on the canonical surface. A bare ALTER TABLE ADD COLUMN
  // (non-replayable by construction); a db-push'd current schema carries
  // Video.lane, so replaying against one would collide on the duplicate
  // column. Nullable during transition by design — the backfill script
  // fills it idempotently.
  { migration: "20261210120000_video_lane_identity", column: ["Video", "lane"] },
  // whiteboard_workflow_stage_state (M1 slice) — the additive production
  // workflow state machine. Pure CREATE TABLEs + indexes + one FK (nothing
  // existing is touched), but the statements are unguarded, so replaying
  // against a db-push'd current schema would collide. It fingerprints on
  // WhiteboardWorkflow: a table ONLY this migration and the current schema
  // declare, so a db-push'd CURRENT schema baselines through it, while an
  // older database falls through to its era's sentinel and deploys normally.
  { migration: "20261213120000_whiteboard_workflow_stage_state", table: "WhiteboardWorkflow" },
  // PR #97 stabilization — the stateVersion/jobBindings columns. ADD COLUMNs
  // (nothing existing is touched), but the statements are unguarded, so
  // replaying against a db-push'd current schema would wedge. It fingerprints
  // on WhiteboardWorkflow.stateVersion: a column ONLY this migration and the
  // current schema declare, so a db-push'd CURRENT schema baselines through
  // it, while an older database falls through to the M1 sentinel and deploys
  // normally.
  { migration: "20261213150000_whiteboard_workflow_stabilization", column: ["WhiteboardWorkflow", "stateVersion"] },
  // A db-push schema already carrying the delivery mode must not replay ADD COLUMN.
  { migration: "20261227170000_story_caption_mode", column: ["RenderJob", "captionMode"] },
  // AU-01: last additive column in this migration. A current db-push schema
  // must baseline the approval/job snapshot and stored playback checksum;
  // the prior caption-mode schema must still deploy these ADD COLUMNs.
  { migration: "20261227183000_au01_studio_music", column: ["MusicTrack", "storageFingerprint"] },
  // TR02: private transition preview persistence is additive but not
  // replay-safe on a db-pushed schema. This new table identifies the era.
  { migration: "20261228200000_tr02_story_transition_preview", table: "StoryTransitionPreview" },
  // SL01A: last column of the atomic two-column authored-deck migration.
  // TR02-era unmanaged db-push schemas must deploy this migration normally.
  { migration: "20261229110000_sl01a_authored_slides", column: ["Video", "authoredSlideArtifactsJson"] },
  { migration: "20261229120000_sl01d_authored_slide_revisions", column: ["Video", "authoredSlideCurrentRootId"] },
  { migration: "20261229130000_sl01e1_authored_slide_narration", column: ["Video", "authoredSlideNarrationJson"] },
  { migration: "20261229140000_sl01e3_authored_slide_music", column: ["Video", "authoredSlideMusicJson"] },
  { migration: "20261229150000_sl02b_slide_direction_job_result", column: ["Job", "resultJson"] },
  { migration: "20261229160000_prov02b_account_retention", table: "ProviderSpendRetention" },
  { migration: "20261229170000_sl02j_groq_director_grant", table: "GroqDirectorGrant" },
  { migration: "20261229180000_sl02j3_groq_operator_authority", column: ["GroqDirectorGrant", "authorityJson"] },
  { migration: "20261229190000_sl02j5_groq_native_job_binding", column: ["GroqDirectorGrant", "nativeJobBindingSignature"] },
  { migration: "20261230100000_legacy_narration_take_a", table: "LegacyNarrationTake", column: ["Video", "currentLegacyNarrationTakeId"], index: ["Video", "Video_current_legacy_take_key"] },
  { migration: "20261230110000_personal_creation_drafts", table: "PersonalCreationDraft" },
  { migration: "20261230120000_legacy_narration_admission_b3a", table: "LegacyNarrationAdmission", column: ["LegacyNarrationAdmission", "reservedBytes"], index: ["LegacyNarrationAdmission", "LegacyNarrationAdmission_scope_key"] },
  { migration: "20261231164000_auth_membership_binding", table: "ApiToken", column: ["ApiToken", "organizationId"], additionalColumn: ["Session", "membershipId"], index: ["ApiToken", "ApiToken_userId_organizationId_idx"], foreignKey: ["ApiToken", "ApiToken_userId_organizationId_fkey"] },
];

/** Pure decision: given the schema fingerprint, which migration prefix must
 *  be baselined as applied? [] when nothing matches (empty/unmanaged
 *  database — deploy the whole chain). Newest sentinel wins; the chain is
 *  cumulative, so an older sentinel implies everything before it ran.
 *  hasIndex is optional so older callers (and pinned unit tests) that only
 *  fingerprint tables/columns keep working; index sentinels simply cannot
 *  match without it. */
export function decideBaselinePrefix(
  sentinels,
  hasTable,
  hasColumn,
  hasIndex = () => false,
  hasForeignKey = () => false
) {
  for (let i = sentinels.length - 1; i >= 0; i--) {
    const s = sentinels[i];
    const present = s.table
      ? hasTable(s.table) &&
        (!s.column || hasColumn(s.column[0],s.column[1])) &&
        (!s.additionalColumn || hasColumn(s.additionalColumn[0],s.additionalColumn[1])) &&
        (!s.foreignKey || hasForeignKey(s.foreignKey[0],s.foreignKey[1])) &&
        (!s.index || hasIndex(s.index[0],s.index[1])) &&
        !(s.unlessColumn && hasColumn(s.unlessColumn[0], s.unlessColumn[1]))
      : s.column
        ? hasColumn(s.column[0], s.column[1])
        : s.index
          ? hasIndex(s.index[0], s.index[1])
          : false;
    if (present) return sentinels.slice(0, i + 1).map((x) => x.migration);
  }
  return [];
}

/** Read the Postgres schema fingerprint: public tables + the sentinel
 *  (table, column, index) tuples. */
async function pgFingerprint(prisma) {
  const tables = await prisma.$queryRawUnsafe(
    `SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public'`
  );
  const tableSet = new Set(tables.map((t) => t.name));
  const wantedTables = new Set(
    BASELINE_SENTINELS.flatMap((s) => [s.column, s.unlessColumn, s.additionalColumn].filter(Boolean).map(c => c[0]))
      .filter((t) => tableSet.has(t))
  );
  const columns = new Set();
  for (const table of wantedTables) {
    const cols = await prisma.$queryRawUnsafe(
      `SELECT column_name AS name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = '${table}'`
    );
    for (const c of cols) columns.add(`${table}.${c.name}`);
  }
  // Index sentinels (unique constraints surface in pg_indexes under their
  // constraint name — e.g. "Channel_id_organizationId_key"). Only tables
  // that exist are probed; a missing table means its indexes cannot either.
  const indexTables = new Set(
    BASELINE_SENTINELS.filter((s) => s.index)
      .map((s) => s.index[0])
      .filter((t) => tableSet.has(t))
  );
  const indexes = new Set();
  for (const table of indexTables) {
    const idx = await prisma.$queryRawUnsafe(
      `SELECT indexname AS name FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = '${table}'`
    );
    for (const i of idx) indexes.add(`${table}.${i.name}`);
  }
  // Verify the auth-binding FK, not only the index and two nullable columns.
  const authBinding = await prisma.$queryRawUnsafe(
    `SELECT c.conname AS name FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_class r ON r.oid = c.confrelid
      JOIN pg_namespace rn ON rn.oid = r.relnamespace
      WHERE n.nspname = 'public' AND rn.nspname = 'public'
        AND t.relname = 'ApiToken' AND r.relname = 'Membership'
        AND c.contype = 'f' AND c.convalidated
        AND c.conname = 'ApiToken_userId_organizationId_fkey'
        AND c.confdeltype = 'c' AND c.confupdtype = 'a'
        AND (SELECT array_agg(a.attname::text ORDER BY k.ord)
          FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum) = ARRAY['userId','organizationId']
        AND (SELECT array_agg(a.attname::text ORDER BY k.ord)
          FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum = k.attnum) = ARRAY['userId','organizationId']`
  );
  return {
    hasForeignKey: (t, k) => t === "ApiToken" && authBinding.some((row) => row.name === k),
    hasTable: (t) => tableSet.has(t),
    hasColumn: (t, c) => columns.has(`${t}.${c}`),
    hasIndex: (t, i) => indexes.has(`${t}.${i}`),
  };
}

/** S61 — is the auth_setting wedge fingerprint present? (LegacySetting
 *  carries a PK still named "Setting_pkey" and no Setting table exists —
 *  the exact post-stage2, pre-auth_setting state.) Shared by the repair's
 *  guard and by postgresMigrate's clean-chain retry decision. */
async function pgWedgePresent(prisma) {
  const survivor = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS n
       FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace ns ON ns.oid = t.relnamespace
      WHERE ns.nspname = 'public' AND t.relname = 'LegacySetting'
        AND c.conname = 'Setting_pkey'`
  );
  if (Number(survivor?.[0]?.n ?? 0) === 0) return false;
  const setting = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS n FROM pg_tables
      WHERE schemaname = 'public' AND tablename = 'Setting'`
  );
  return Number(setting?.[0]?.n ?? 0) === 0;
}

/** S60 — the auth_setting wedge repair. Postgres's ALTER TABLE … RENAME TO
 * renames the table but NOT its constraints: stage2's Setting →
 * LegacySetting rename leaves a PK still named "Setting_pkey" on
 * LegacySetting. auth_setting later re-creates Setting with CONSTRAINT
 * "Setting_pkey" — the names collide (42P07) and `migrate deploy` fails on
 * EVERY deploy, retried and re-failed by the recovery loop forever
 * (observed live: ~90 rolled-back auth_setting rows on the production
 * Vercel DB, one per build since 2026-11-02 — and every full-select Video
 * query 500ing because s40/s49's columns never landed). Renaming the
 * survivor un-wedges the chain. Idempotent: the guard is exactly the
 * wedge's fingerprint (survivor present, Setting absent). */
async function pgRepairSettingPkeySurvivor(prisma) {
  if (!(await pgWedgePresent(prisma))) return;
  log('repair: renaming the surviving "Setting_pkey" constraint on LegacySetting (the auth_setting wedge)');
  execSql(
    "prisma/schema.prisma",
    `ALTER TABLE "LegacySetting" RENAME CONSTRAINT "Setting_pkey" TO "LegacySetting_pkey";`
  );
}

/** Recovery: a migration row stuck finished_at=NULL / rolled_back_at=NULL
 *  (a deploy interrupted mid-run — e.g. a cancelled build — or a genuinely
 *  failing migration) BLOCKS the whole chain: "New migrations cannot be
 *  applied before the error is recovered from". The transaction already
 *  rolled the SQL back, so resolving as rolled-back is safe and is
 *  Prisma's documented production recovery; deploy then retries it. */
async function pgResolveStuckMigrations(prisma) {
  const failed = await prisma.$queryRawUnsafe(
    `SELECT migration_name FROM "_prisma_migrations"
      WHERE "finished_at" IS NULL AND "rolled_back_at" IS NULL`
  );
  for (const row of failed) {
    log(`failed migration row detected (${row.migration_name}) — resolving as rolled back for retry`);
    run(["migrate", "resolve", "--rolled-back", String(row.migration_name), "--schema", "prisma/schema.prisma"]);
  }
}

/** Baseline + deploy for a Postgres database (see header). Drops nothing:
 *  `migrate resolve --applied` only RECORDS history; `migrate deploy`
 *  applies pending migrations from the chain. */
async function postgresMigrate(prisma) {
  // S61 — a VIRGIN database (zero public tables) deploys directly. The
  // repairs exist for PARTIAL legacy schemas; running them on an empty
  // schema CREATES a table (VoiceProfile) with no _prisma_migrations to
  // show for it — `migrate deploy` then refuses forever with P3005 ("The
  // database schema is not empty"), so a brand-new Postgres deployment
  // could never migrate. Init creates everything; nothing needs repairing.
  const tableCount = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS n FROM pg_tables WHERE schemaname = 'public'`
  );
  const virgin = Number(tableCount?.[0]?.n ?? 0) === 0;
  if (virgin) log("empty database — deploying the full chain (no repairs apply)");
  else {
    await pgRepairMissingInitTables(prisma);
    await pgRepairSettingPkeySurvivor(prisma);
  }

  const historyRows = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS n FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = '_prisma_migrations'`
  );
  const managed = Number(historyRows?.[0]?.n ?? 0) > 0;

  if (!managed) {
    const fp = await pgFingerprint(prisma);
    const prefix = decideBaselinePrefix(BASELINE_SENTINELS, fp.hasTable, fp.hasColumn, fp.hasIndex, fp.hasForeignKey);
    if (prefix.length > 0) {
      log(
        `unmanaged schema detected (newest sentinel: ${prefix[prefix.length - 1]}) — ` +
          `baselining ${prefix.length} migration(s) as applied`
      );
      for (const migration of prefix) {
        run(["migrate", "resolve", "--applied", migration, "--schema", "prisma/schema.prisma"]);
      }
    } else {
      log("empty/unfingerprinted database — the full chain will be applied");
    }
  } else {
    await pgResolveStuckMigrations(prisma);
  }

  try {
    log("running prisma migrate deploy");
    run(["migrate", "deploy", "--schema", "prisma/schema.prisma"]);
  } catch (err) {
    // S61 — on a VIRGIN database the clean chain is EXPECTED to wedge at
    // auth_setting: the survivor constraint only comes into existence when
    // stage2's rename runs MID-DEPLOY, so no pre-deploy repair could catch
    // it (this is precisely how every chain-walking Postgres got wedged).
    // The fingerprint is present NOW — repair, resolve the stuck row, and
    // redeploy once, so a fresh deployment heals within a single build
    // instead of waiting for the next one.
    if (virgin && (await pgWedgePresent(prisma))) {
      log("clean-chain deploy wedged at auth_setting (42P07) — the S60 repair fires mid-chain; redeploying");
      await pgRepairSettingPkeySurvivor(prisma);
      await pgResolveStuckMigrations(prisma);
      log("redeploying the chain after the wedge repair");
      run(["migrate", "deploy", "--schema", "prisma/schema.prisma"]);
    } else {
      throw err;
    }
  }
}

/** Pre-deploy repair for unmanaged legacy databases: the chain assumes the
 *  init schema's table set, but a legacy DB pushed from a slightly OLDER
 *  Stage-1 snapshot can be missing tables init expects (observed live: no
 *  VoiceProfile on the production Vercel DB — stage2's
 *  `ALTER TABLE "VoiceProfile" ADD COLUMN …` then fails on a missing
 *  relation, wedging the chain). Creating the missing table in init's exact
 *  shape (CREATE TABLE IF NOT EXISTS — a no-op on healthy databases) lets
 *  the unmodified chain apply cleanly. Skipped on VIRGIN databases — see
 *  postgresMigrate's virgin guard (repairing an empty schema is what
 *  produced the eternal P3005). */
async function pgRepairMissingInitTables(prisma) {
  const REPAIRS = [
    {
      table: "VoiceProfile",
      sql: `CREATE TABLE IF NOT EXISTS "VoiceProfile" (
        "id" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "provider" TEXT NOT NULL DEFAULT 'zhipu',
        "providerVoiceId" TEXT NOT NULL,
        "sourceLabel" TEXT,
        "durationSec" DOUBLE PRECISION,
        "auditionWav" TEXT,
        "sampleWav" TEXT,
        "isActive" BOOLEAN NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL,
        CONSTRAINT "VoiceProfile_pkey" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "VoiceProfile_isActive_idx" ON "VoiceProfile"("isActive");
      CREATE INDEX IF NOT EXISTS "VoiceProfile_provider_idx" ON "VoiceProfile"("provider");`,
    },
  ];
  for (const r of REPAIRS) {
    const present = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS n FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = '${r.table}'`
    );
    if (Number(present?.[0]?.n ?? 0) === 0) {
      log(`repair: creating missing legacy table ${r.table} (init shape)`);
      execSql("prisma/schema.prisma", r.sql);
    }
  }
}

async function main() {
  // Prisma 7: the client needs a driver adapter — the shared factory picks
  // better-sqlite3 vs pg per DATABASE_URL protocol (the P1012 migration).
  const prisma = createPrisma();

  try {
    if (!isSqlite) {
      log("Postgres detected — baseline detection + migrate deploy");
      await postgresMigrate(prisma);
      const orgs = await prisma.organization.count();
      log(`organizations present: ${orgs}`);
      return;
    }

    log("SQLite detected — stage 2 transition");

    // ---------- phase 1: nullable columns + backfill + rename ----------
    const videoCols = await prisma.$queryRawUnsafe(
      `PRAGMA table_info("Video")`
    );
    const hasOrgCol = videoCols.some((c) => c.name === "organizationId");
    const tables = await prisma.$queryRawUnsafe(
      `SELECT name FROM sqlite_master WHERE type='table'`
    );
    const tableNames = new Set(tables.map((t) => t.name));
    const hasSetting = tableNames.has("Setting");
    const hasLegacy = tableNames.has("LegacySetting");

    if (!hasOrgCol) {
      const statements = [];
      for (const t of TENANT_TABLES) {
        if (!tableNames.has(t)) continue; // fresh db — db push creates it outright
        statements.push(`ALTER TABLE "${t}" ADD COLUMN "organizationId" TEXT;`);
      }
      if (tableNames.has("Activity"))
        statements.push(`ALTER TABLE "Activity" ADD COLUMN "userId" TEXT;`);
      if (tableNames.has("Job"))
        statements.push(`ALTER TABLE "Job" ADD COLUMN "userId" TEXT;`);
      for (const t of TENANT_TABLES) {
        if (!tableNames.has(t)) continue;
        statements.push(
          `UPDATE "${t}" SET "organizationId" = 'default' WHERE "organizationId" IS NULL;`
        );
      }
      log(`phase 1: ${statements.length} statements (add columns + backfill)`);
      execSql("prisma/schema.sqlite.prisma", statements.join("\n"));
    } else {
      log("phase 1: organizationId already present — skipping");
    }

    if (hasSetting && !hasLegacy) {
      log("phase 1: renaming Setting -> LegacySetting (data preserved)");
      execSql("prisma/schema.sqlite.prisma", `ALTER TABLE "Setting" RENAME TO "LegacySetting";`);
    } else if (hasLegacy) {
      log("phase 1: LegacySetting already present — skipping rename");
    }

    // ---------- phase 2: db push (idempotent) ----------
    log("phase 2: prisma db push (sqlite)");
    run(["db", "push", "--schema", "prisma/schema.sqlite.prisma"]);

    // ---------- phase 3: bootstrap org + one-owner-per-org index ----------
    // Only rows still parked under 'default' count as legacy content — rows
    // owned by registered users' organizations must never re-trigger this.
    const counts = await Promise.all([
      prisma.video.count({ where: { organizationId: "default" } }),
      prisma.channel.count({ where: { organizationId: "default" } }),
      prisma.character.count({ where: { organizationId: "default" } }),
      prisma.researchSession.count({ where: { organizationId: "default" } }),
      prisma.scheduleSlot.count({ where: { organizationId: "default" } }),
      prisma.activity.count({ where: { organizationId: "default" } }),
      prisma.voiceProfile.count({ where: { organizationId: "default" } }),
      prisma.musicTrack.count({ where: { organizationId: "default" } }),
      prisma.job.count({ where: { organizationId: "default" } }),
    ]);
    const legacyContent = counts.reduce((a, b) => a + b, 0);
    if (legacyContent > 0) {
      await prisma.organization.upsert({
        where: { id: "default" },
        update: {},
        create: {
          id: "default",
          name: "Studio",
          slug: "studio",
        },
      });
      log(`phase 3: bootstrap organization 'default' ensured (${legacyContent} legacy rows parked under it)`);
    } else {
      log("phase 3: no legacy content under 'default' — bootstrap org not needed");
      // An earlier run may have created an empty 'default' org (pre-fix the
      // count included owned rows) — drop it when it is truly empty.
      const members = await prisma.membership.count({ where: { organizationId: "default" } });
      if (members === 0) {
        await prisma.organization
          .deleteMany({ where: { id: "default" } })
          .catch(() => {});
      }
    }

    execSql(
      "prisma/schema.sqlite.prisma",
      `CREATE UNIQUE INDEX IF NOT EXISTS "Membership_one_owner_per_org"
       ON "Membership"("organizationId") WHERE "role" = 'owner';`
    );
    log("phase 3: Membership_one_owner_per_org partial index ensured");
  } finally {
    await prisma.$disconnect();
  }
}

// Run as a script; the exports above (BASELINE_SENTINELS, decideBaselinePrefix)
// stay importable from the unit suite.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error("[migrate-stage2] FAILED:", err);
    process.exit(1);
  });
}
