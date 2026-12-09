#!/usr/bin/env node
// Chunked runner over the repo's `check` chain: runs batteries [from,to]
// (1-based, inclusive), records PASS/FAIL + seconds per battery to
// /tmp/check-results.txt, prints failures and the last completed index.
// Usage: node scripts/run-check-chunk.mts 1 30
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const chain = pkg.scripts.check.split(" && ").map((s) => s.replace(/^npm run /, "").trim());
const from = Number(process.argv[2] ?? 1);
const to = Number(process.argv[3] ?? chain.length);
console.log(`chain length ${chain.length}; running ${from}..${to}`);

let lastDone = 0;
for (let i = from; i <= Math.min(to, chain.length); i++) {
  const name = chain[i - 1];
  const t0 = Date.now();
  let ok = true;
  try {
    execSync(`npm run --silent ${name} > /tmp/chunk-last.log 2>&1`, { stdio: "ignore", timeout: 480000 });
  } catch {
    ok = false;
  }
  const dt = ((Date.now() - t0) / 1000).toFixed(1);
  const line = `${ok ? "PASS" : "FAIL"} ${String(dt).padStart(7)}s  ${name}`;
  execSync(`echo '${line.replace(/'/g, "")}' >> /tmp/check-results.txt`, { stdio: "ignore" });
  console.log(line);
  if (!ok) {
    const tail = execSync("tail -40 /tmp/chunk-last.log 2>/dev/null || true").toString();
    console.log(`--- FAIL OUTPUT (${name}) ---\n${tail}\n--- END ---`);
  }
  lastDone = i;
}
console.log(`LAST_COMPLETED=${lastDone}`);
