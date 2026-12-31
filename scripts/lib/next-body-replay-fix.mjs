// Temporary, byte-pinned Next.js 16.5.3 request replay repair.
// Upstream issue: https://github.com/vercel/next.js/issues/49587
// replaceRequestBody copies the replay stream's enumerable _events map over
// IncomingMessage, losing existing router/body error listeners. A disconnect
// after a complete body was replayed can then become an uncaught exception.
// Keep ONLY the original error listeners, not old data/end listeners.
// No process-level handler, log filtering, authorization change, or retry.
import {createHash, randomUUID} from "node:crypto";
import {readFileSync, writeFileSync, renameSync, statSync, rmSync} from "node:fs";
import {dirname, resolve, join} from "node:path";
import {fileURLToPath} from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const pins = [
  ["dist/server/body-streams.js", "9b0fc64dc041f5991949abba1987b469520707efbacd86a7a79edc8f281f2e3d", "1c2efdfab62c9a824e4c1f110366eb62ba2258615d283a34a42ce87448554931"],
  ["dist/esm/server/body-streams.js", "b0fc1cd81cc1235f5d1664dc7aa583676b054b1083e455097b86494c76c92fd8", "ef71f4d5f2a0b522b5bc72853d3e24597b20ef1c242f281f15615ccc7f7d3c3a"],
];
const start = "function replaceRequestBody(base, stream) {\n    for(const key in stream){";
const replacement = "function replaceRequestBody(base, stream) {\n    const originalErrorListeners = base.rawListeners('error');\n    for(const key in stream){";
const end = "        base[key] = v;\n    }\n    return base;";
const repaired = "        base[key] = v;\n    }\n    // The replay body replaces the listener map. Retain pre-existing request error handlers.\n    for (const listener of originalErrorListeners) {\n        if (!base.rawListeners('error').includes(listener)) base.on('error', listener);\n    }\n    return base;";

export function ensureNextBodyReplayFix({checkOnly=false}={}) {
  const next = join(root, "node_modules", "next");
  const pkg = JSON.parse(readFileSync(join(next, "package.json"), "utf8"));
  if (pkg.version !== "16.5.3") throw new Error("Next.js version changed; review upstream #49587 and requalify/remove the request replay repair before updating pins.");
  // Validate BOTH original or already-repaired files before touching either.
  const pending = [];
  for (const [rel, original, expected] of pins) {
    const file = join(next, rel);
    const bytes = readFileSync(file);
    const digest = hash(bytes);
    if (digest === expected) continue;
    if (digest !== original || checkOnly) throw new Error("Next.js request replay repair: unexpected or unpatched bytes at " + rel);
    const source = bytes.toString("utf8");
    if (source.split(start).length !== 2 || source.split(end).length !== 2) throw new Error("Next.js request replay repair: unexpected source shape");
    const changed = source.replace(start, replacement).replace(end, repaired);
    if (hash(changed) !== expected) throw new Error("Next.js request replay repair: patched digest mismatch");
    pending.push({file, changed});
  }
  for (const {file, changed} of pending) {
    const tmp = file + ".ibismuh-" + randomUUID();
    try {
      writeFileSync(tmp, changed, {flag:"wx",mode:statSync(file).mode & 0o777});
      renameSync(tmp,file);
    } finally {
      rmSync(tmp,{force:true});
    }
  }
  for (const [rel,, expected] of pins) {
    if (hash(readFileSync(join(next,rel))) !== expected) throw new Error("Next.js request replay repair readback failed");
  }
  return pending.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const count = ensureNextBodyReplayFix({checkOnly:process.argv.includes("--check")});
  console.log("[next-body-replay] verified pinned request listener preservation; files updated:", count);
}
