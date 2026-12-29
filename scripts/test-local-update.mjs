// Disposable real SQLite regression, through the same npm setup/push commands.
// No real data, provider credentials, network calls, or render jobs.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { backupExistingSqlite } from "./lib/sqlite-local-update.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
test("local update preserves projects, refuses stale boot and destructive push", {timeout: 240000}, async () => {
  const scratch = mkdtempSync(join(tmpdir(), "studio-update-test-"));
  const file = join(scratch, "fixture.db");
  const env = { ...process.env, DATABASE_URL: `file:${file}`, NODE_ENV: "development", VERCEL: "", VERCEL_ENV: "", FLY_MACHINE_ID: "" };
  const backups = [];
  function run(command, args, extra = {}) {
    const r = spawnSync(command, args, {cwd:root, env: {...env,...extra}, encoding:"utf8", timeout:120000});
    const output = (r.stdout ?? "") + (r.stderr ?? "");
    for (const line of output.split(/\r?\n/)) {
      const prefix = "[local-db] Private verified backup: ";
      if (line.startsWith(prefix)) backups.push(line.slice(prefix.length));
    }
    if (r.error) throw r.error;
    return {status:r.status,output};
  }
  const preflight = () => run(process.execPath, ["scripts/preflight-local-dev.mjs"]);
  const prisma = join(root, "node_modules", ".bin", "prisma");
  let db;
  try {
    assert.equal(preflight().status, 1, "absent database rejected");
    assert.equal(existsSync(file), false, "startup did not create a database");
    const seed = run(prisma, ["db", "push", "--schema", "prisma/schema.sqlite.prisma"]);
    assert.equal(seed.status, 0, seed.output);
    db = new DatabaseSync(file);
    db.exec("PRAGMA journal_mode=WAL; INSERT INTO Organization(id,name,slug,createdAt,updatedAt) VALUES ('fixture-org','Fictional studio','fixture-slug',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP); INSERT INTO Video(id,organizationId,title,topic,niche,createdAt,updatedAt) VALUES ('fixture-video','fixture-org','Keep me','Fictional topic','test',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP); DROP TABLE StoryTransitionPreview;");
    const before = readFileSync(file);
    const stale = preflight();
    assert.equal(stale.status, 1, stale.output);
    assert.match(stale.output, /npm run setup:local/);
    assert.deepEqual(readFileSync(file), before, "read-only startup did not modify main SQLite file");
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='StoryTransitionPreview'").get(), undefined);
    // Exercise the backup with committed WAL while the connection is open.
    // Close all connections before a schema update, as required for real use.
    const walBackup = await backupExistingSqlite(root, env.DATABASE_URL);
    backups.push(walBackup);
    const walCopy = new DatabaseSync(walBackup, {readOnly:true});
    assert.equal(walCopy.prepare("SELECT title FROM Video WHERE id='fixture-video'").get().title, "Keep me");
    walCopy.close();
    db.close();
    db = null;
    const update = run("npm", ["run", "setup:local"]);
    assert.equal(update.status, 0, update.output);
    assert.equal(backups.length, 2);
    const copy = new DatabaseSync(backups[1], {readOnly:true});
    try {
      assert.equal(copy.prepare("SELECT title FROM Video WHERE id='fixture-video'").get().title, "Keep me");
      assert.equal(copy.prepare("SELECT name FROM sqlite_master WHERE name='StoryTransitionPreview'").get(), undefined);
      if (process.platform !== "win32") {
        assert.equal(statSync(backups[1]).mode & 0o777, 0o600);
        assert.equal(statSync(dirname(backups[1])).mode & 0o777, 0o700);
      }
    } finally {copy.close();}
    assert.equal(preflight().status, 0, "updated database and generated client allow startup");
    db = new DatabaseSync(file);
    assert.equal(db.prepare("SELECT title FROM Video WHERE id='fixture-video'").get().title, "Keep me");
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='StoryTransitionPreview'").get().name, "StoryTransitionPreview");
    db.exec("CREATE TABLE DataThatMustSurvive (value TEXT); INSERT INTO DataThatMustSurvive VALUES ('preserve');");
    db.close();
    db = null;
    const denied = run("npm", ["run", "db:push"]);
    assert.notEqual(denied.status, 0, "destructive schema push refused by Prisma");
    db = new DatabaseSync(file);
    assert.equal(db.prepare("SELECT value FROM DataThatMustSurvive").get().value, "preserve");
    assert.equal(backups.length, 3);
    // Local setup rejects PG before generation or connecting: fictional invalid host.
    const pg = run("npm", ["run", "setup:local"], {DATABASE_URL:"postgresql://invalid.invalid/fixture"});
    assert.notEqual(pg.status, 0, pg.output);
    assert.match(pg.output, /Refusing local setup/);
    assert.equal(run(process.execPath, ["scripts/preflight-local-dev.mjs"], {DATABASE_URL:"postgresql://invalid.invalid/fixture"}).status, 0);
  } finally {
    db?.close();
    rmSync(scratch,{recursive:true,force:true});
    for (const file of backups) rmSync(dirname(file), {recursive:true,force:true});
  }
});
