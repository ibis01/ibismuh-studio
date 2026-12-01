#!/usr/bin/env node
/**
 * S187 — the typecheck preflight: make the missing-prisma-client failure SAY
 * ITS NAME. Running tsc against an ungenerated client (the classic
 * `npm ci --ignore-scripts` outcome — postinstall never ran, so the client
 * was never generated or the schema never pushed) emits a cascade of
 * missing-model errors that reads as "the source has 61 errors" when the
 * source is fine and the ENVIRONMENT is missing its one precondition.
 *
 * Wired into package.json BEFORE tsc (`npm run typecheck`), so a clean
 * environment either typechecks or names the exact bootstrap step it needs.
 */
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "..", "..");
const PRISMA_PKG = join(ROOT, "node_modules", "@prisma", "client");
const CLIENT_DIR = join(ROOT, "node_modules", ".prisma", "client");

if (!existsSync(PRISMA_PKG) && !existsSync(CLIENT_DIR)) {
  console.error(
    "typecheck preflight: dependencies are not installed — run `npm ci` (or `npm install`) first.\n" +
      "Note: `npm ci --ignore-scripts` is NOT supported for a full check — it skips the\n" +
      "postinstall bootstrap (prisma generate + schema push) that typecheck depends on."
  );
  process.exit(1);
}

if (!existsSync(CLIENT_DIR)) {
  console.error(
    "typecheck preflight: the Prisma client is not generated (node_modules/.prisma/client is missing).\n" +
      "This is the `npm ci --ignore-scripts` signature — the postinstall bootstrap never ran.\n" +
      "Run a normal `npm ci` (with scripts), or `npm run db:generate`, then re-run typecheck."
  );
  process.exit(1);
}

console.log("typecheck preflight: prisma client present — ok");
