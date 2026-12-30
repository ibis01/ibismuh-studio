// Route-guard coverage pin (Phase 3, task 3-c) — the requireUser→enter() law
// and the dynamic-db-import ban, as a PURE SOURCE SCAN (no DB, no server).
//
//   npm run test:route-guards
//   node --import tsx scripts/test-route-guards.mts
//
// TWO laws are pinned for EVERY src/app/api/**/route.ts:
//
// 1. THE ENTER LAW — requireUser()/requireRole() resolve the caller's
//    TenantCtx INSIDE their own async frame; the ALS scope only reaches the
//    handler's continuation when the route calls auth.enter() right after
//    the guard (tenant.ts's requireUser doc comment is the contract). A
//    route that uses the guard's response without entering runs its
//    downstream tenant-scoped reads UNSCOPED — the exact cross-tenant class
//    R-CRIT-1 exists to kill. Every guarded route must call .enter(), or
//    carry an explicit exemption in CONTEXT_FREE_ROUTES below (the three
//    known context-free routes, verified by grep at pin time: auth/lock and
//    auth/setup are session-only browser management surfaces that never
//    touch org-scoped data, and youtube/callback authenticates through the
//    signed OAuth state token inside an explicit withCtx scope instead of
//    requireUser).
//
// 2. THE DYNAMIC-DB-IMPORT BAN — the ESLint no-restricted-imports wall
//    (eslint.config.mjs, src/app/**) reads static import declarations; a
//    `await import("@/lib/db")` slipped past it (found on the auth/lock
//    route and the diag route during the Phase-3 wall tightening — both
//    now ride the raw-db gateways). This scan makes the dynamic form a
//    first-class test failure: NO route file may dynamically import the db
//    module, by alias or by relative path. The raw client is reachable
//    ONLY through src/lib/ibismuh/raw-db/* gateways (their APPROVED
//    IMPORTERS inventories are pinned by scripts/test-tenant-registry.mts).
//
// The scan strips comments (string-aware) before matching, so prose that
// QUOTES the banned pattern (this file's own header, route doc comments)
// cannot trip the pins.

import fs from "node:fs";
import path from "node:path";
import { DRAFT_DELEGATE_PATHS, DRAFT_HANDLER_FILE, isDraftDelegate, verifyDraftDelegate } from "./lib/personal-draft-route-guard-pin.ts";

let failed = false;
let checks = 0;
function ok(cond: unknown, msg: string): asserts cond {
  checks++;
  if (cond) {
    console.log(`  ✓ ${msg}`);
  } else {
    failed = true;
    console.error(`  ✗ ${msg}`);
  }
}

/**
 * Replace comments with whitespace, keeping string/template literals
 * verbatim. Minimal scanner: line + block comments, ' " ` strings with
 * backslash escapes. Regex literals are NOT tracked (a quote inside a regex
 * body can desync string tracking for that file) — the failure mode is a
 * LOUD false positive, never a silent miss, and no current route file hits
 * it. Ban checks run on the stripped text, so prose quoting the pattern is
 * inert.
 */
function stripComments(src: string): string {
  let out = "";
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const next = i + 1 < n ? src[i + 1] : "";
    if (c === "/" && next === "/") {
      while (i < n && src[i] !== "\n") {
        out += " ";
        i++;
      }
      continue;
    }
    if (c === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < n && !(src[i] === "*" && i + 1 < n && src[i + 1] === "/")) {
        out += src[i] === "\n" ? "\n" : " ";
        i++;
      }
      out += "  ";
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      const quote = c;
      out += c;
      i++;
      while (i < n && src[i] !== quote) {
        if (src[i] === "\\" && i + 1 < n) {
          out += src[i] + src[i + 1];
          i += 2;
          continue;
        }
        out += src[i];
        i++;
      }
      out += quote;
      i++;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** Every route file under src/app/api (walked — [id] and friends included). */
function routeFiles(apiDir: string): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "route.ts") found.push(full);
    }
  };
  walk(apiDir);
  return found.sort();
}

// The explicit exemptions (the ONLY routes allowed to use a guard response
// without entering). Each entry carries its justification and the CODE
// marker the scan verifies so the list cannot silently rot:
//   · auth/lock + auth/setup — the P2-1 session-only law: both re-check
//     sessionIdFromRequest() (a Bearer caller is rejected) and operate on
//     GLOBAL auth state (Setting rows / flag file) — no org-scoped query
//     runs, so there is no tenant scope to enter.
//   · youtube/callback — authenticates with the signed OAuth state token
//     (requireUser would 401 the Google redirect) and runs its exchange
//     inside an explicit withCtx scope built from that token's uid.
const CONTEXT_FREE_ROUTES: { path: string; marker: RegExp; why: string }[] = [
  {
    path: "src/app/api/auth/lock/route.ts",
    marker: /sessionIdFromRequest/,
    why: "session-only owner lock management; global auth state only",
  },
  {
    path: "src/app/api/auth/setup/route.ts",
    marker: /sessionIdFromRequest/,
    why: "session-only first-run setup; global auth state only",
  },
  {
    path: "src/app/api/youtube/callback/route.ts",
    marker: /withCtx/,
    why: "OAuth callback; explicit withCtx scope from the signed state token",
  },
];

// The dynamic db-import ban: alias form (@/lib/db and any @/lib/db/*)
// or a relative form ending in the `db` module ("./db", "../db",
// "../../lib/db" — never "./dbx"). The raw-db GATEWAY paths
// ("@/lib/ibismuh/raw-db/system" et al.) deliberately do NOT match.
const DYNAMIC_DB_IMPORT_RE =
  /import\(\s*["'](?:@\/lib\/db(?:\/[^"']*)?|\.{1,2}\/(?:[^"']*\/)?db)["']\s*\)/;

async function main(): Promise<void> {
  const root = path.resolve(import.meta.dirname, "..");
  const apiDir = path.join(root, "src/app/api");
  const files = routeFiles(apiDir);

  console.log("◆ route guards — requireUser→enter() coverage + the dynamic-db-import ban");
  ok(files.length > 20, `route files discovered under src/app/api (${files.length} files)`);

  const exempt = new Set(CONTEXT_FREE_ROUTES.map((e) => e.path));
  let guarded = 0;
  let entered = 0;
  const violations: string[] = [];
  const factory = fs.readFileSync(path.join(root, DRAFT_HANDLER_FILE), "utf8");
  let delegates = 0;

  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    const raw = fs.readFileSync(file, "utf8");
    if (isDraftDelegate(rel)) {
      delegates++;
      guarded++;
      if (verifyDraftDelegate(rel, raw, factory)) entered++;
      else violations.push(rel);
      continue;
    }
    const src = stripComments(raw);

    const isGuarded = /\b(?:requireUser|requireRole)\b/.test(src);
    if (!isGuarded) continue;
    guarded++;

    if (/\.enter\(\s*\)/.test(src)) {
      entered++;
      continue;
    }

    const exemption = CONTEXT_FREE_ROUTES.find((e) => e.path === rel);
    if (exemption) {
      ok(exemption.marker.test(src), `${rel} — exempt (allow-list): ${exemption.why}`);
      continue;
    }
    violations.push(rel);
  }

  ok(delegates === DRAFT_DELEGATE_PATHS.length, "all three private draft delegates are checked (not context-free exemptions)");
  const known = DRAFT_DELEGATE_PATHS[0];
  const real = fs.readFileSync(path.join(root, known), "utf8");
  ok(verifyDraftDelegate(known, real, factory), "reviewed delegate and central auth/context factory accepted");
  ok(!verifyDraftDelegate("src/app/api/lookalike/route.ts", real, factory), "unknown delegate route rejected");
  ok(!verifyDraftDelegate(known, real.replace("personalDraftHandlers(STUDIO_BRIEF_KIND", "personalDraftHandlers(COMMON_CREATION_KIND"), factory), "wrong kind rejected");
  ok(!verifyDraftDelegate(known, real.replace('from "@/lib/ibismuh/personal-creation-draft-http"', 'from "./lookalike"'), factory), "look-alike factory import rejected");
  ok(!verifyDraftDelegate(known, real + "\nexport async function POST() { return null; }", factory), "extra unguarded handler rejected");
  for (const [label, from, to] of [
    ["missing authentication", "const result=await requireUser(req);", "const result={} as never;"],
    ["inverted auth", "if(!result.ok)", "if(result.ok)"],
    ["inverted role", 'if(!membership||!["owner","admin","editor"].includes(membership.role))', 'if(!membership||["owner","admin","editor"].includes(membership.role))'],
    ["unscoped tenant callback", "=>withCtx(ctx,fn)", "=>fn()"],
    ["unscoped GET", "await scope.run(read)", "await read()"],
    ["unscoped PUT", 'await scope.run(()=>save(v.expectedRevision as string|null,v.draft,v.action==="discard"))', 'await save(v.expectedRevision as string|null,v.draft,v.action==="discard")'],
    ["write scope bypass", '!timingSafeEqual(Buffer.from(v.scopeToken,"hex"),Buffer.from(scope.scopeToken,"hex"))', "false"],
  ]) {
    const mutated = factory.replace(from, to);
    ok(mutated !== factory && !verifyDraftDelegate(known, real, mutated), `delegated guard negative control: ${label}`);
  }

  ok(
    violations.length === 0,
    `every guarded route enters context directly, via the reviewed delegate, or is context-free allow-listed (${guarded} guarded routes, ${entered} entered, ${violations.length} violations)`,
  );
  for (const v of violations) {
    console.error(`    UN-ENTERED GUARD: ${v} — call auth.enter() after the guard, or justify an exemption in CONTEXT_FREE_ROUTES`);
  }

  // The allow-list itself must stay honest: every entry exists on disk and
  // still carries its justifying mechanism, and none of them has grown an
  // .enter() call (a stale exemption means the list drifted — remove the
  // entry or restore the context-free posture it documents).
  for (const e of CONTEXT_FREE_ROUTES) {
    const abs = path.join(root, e.path);
    ok(fs.existsSync(abs), `allow-list entry exists: ${e.path}`);
    if (!fs.existsSync(abs)) continue;
    const src = stripComments(fs.readFileSync(abs, "utf8"));
    ok(e.marker.test(src), `allow-list entry ${e.path} still carries its justifying mechanism (${e.why})`);
    ok(!/\.enter\(\s*\)/.test(src), `allow-list entry ${e.path} is not stale (no .enter() — the exemption is still load-bearing)`);
  }
  ok(
    files.filter((f) => {
      const rel = path.relative(root, f).split(path.sep).join("/");
      return exempt.has(rel);
    }).length === CONTEXT_FREE_ROUTES.length,
    `all ${CONTEXT_FREE_ROUTES.length} allow-listed routes are real route files`,
  );

  // The wall's bypass ban: NO route file may dynamically import the db
  // module (alias or relative). Checked on comment-stripped source.
  const bypassed = files.filter((f) => DYNAMIC_DB_IMPORT_RE.test(stripComments(fs.readFileSync(f, "utf8"))));
  ok(
    bypassed.length === 0,
    `no route file dynamically imports the db module (0 of ${files.length})`,
  );
  for (const b of bypassed) {
    console.error(`    DYNAMIC DB IMPORT: ${path.relative(root, b)} — use the tenant-scoped client (src/lib/ibismuh/tenant-db) or a raw-db/* gateway`);
  }

  if (failed) {
    console.error(`\nroute-guard battery: FAIL (${checks} checks)`);
    process.exit(1);
  }
  console.log(`\nroute-guard battery: PASS (${checks} checks)`);
}

main().catch((err) => {
  console.error("[test-route-guards] fatal:", err);
  process.exit(1);
});
