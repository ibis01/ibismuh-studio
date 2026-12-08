// Type-check preflight — the 2026-12-02 review's P0.1 follow-up.
//
// WHY THIS EXISTS: when the generated Prisma client is absent (`npm ci
// --ignore-scripts`, a wiped node_modules before postinstall, a runner that
// skips lifecycle scripts), `tsc --noEmit` fails with a cascade of 60+
// opaque "@prisma/client has no exported member ..." / "Module has not been
// generated" errors and every DB-touching test suite dies underneath them.
// The one-line fix (run the install/generate) is buried in the noise. This
// preflight names it FIRST, in one line, and exits before the noise begins.
//
// WIRING: `npm run typecheck` and `npm run test` run this first (and the
// `check` chain starts with typecheck), so every local + CI entry point hits
// the clear message instead of the error cascade.
//
// Idempotent + silent on success: exits 0 with no output when the client is
// present, so script composition stays clean.

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureNextEnvDts } from "./lib/ensure-next-env.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// The typecheck gate is SELF-CONTAINED (the 2026-12-07 external review's
// P0-1): next-env.d.ts is gitignored and normally rides postinstall step 1c,
// but a raw checkout (or a runner that typechecks before any Next build, or
// a postinstall that crashed earlier on an unrelated setup step) lacks it,
// and tsc then fails on the static image imports. The same ONE law the
// postinstall runs runs here, before tsc — idempotent, silent when present.
ensureNextEnvDts(root);

// prisma-client-js (the only generator this project uses) generates to
// node_modules/.prisma/client by default; index.d.ts is what tsc reads and
// index.js is what runtime imports resolve through.
const clientDir = join(root, "node_modules", ".prisma", "client");
const markers = ["index.d.ts", "index.js"];

const present =
  existsSync(clientDir) && markers.some((m) => existsSync(join(clientDir, m)));

if (!present) {
  console.error(
    "\n[preflight] Prisma client not generated — run npm install" +
      "\n" +
      "  (postinstall generates it; to generate manually:" +
      " npx prisma generate --schema prisma/schema.prisma —" +
      " or prisma/schema.sqlite.prisma for local SQLite dev)\n"
  );
  process.exit(1);
}
process.exit(0);
