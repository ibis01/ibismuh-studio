// test-whiteboard-workflow-ui.mts — the workflow panel's stabilization-state
// pins (pure, no DB, no DOM — the repo's source-scan convention).
//
// Priority 7 of the PR #97 stabilization: the workflow must be READABLE and
// trustworthy. These tests pin the load-bearing source lines of
// workflow-panel.tsx so the classes cannot regress silently:
//
//   A. SERVER-AUTHORITATIVE CLIENT — the panel never supplies artifact
//      metadata or provider provenance (no extraArtifacts, no fallback note;
//      the scaffold handler re-reads the authoritative state instead of
//      recording), and the fallback request is a bare `fallback: true`.
//   B. STATE COMMUNICATION — saving/saved/failed live in an aria-live status;
//      the conflict (wb_workflow_conflict) shows recovery UI with an explicit
//      reload, never a silent overwrite; errors carry role="alert"; stage
//      actions disable while busy (no full-page loading).
//   C. HONEST LABELS — the automatic run is labelled a "safe subset — not
//      complete Automatic production"; fallbacks say "deterministic fallback";
//      the approved / rendered / ready-for-review / production-approved
//      distinctions are stated; a failed QC links to the review stage's
//      BLOCKED behavior; the last-valid-output preservation is stated.
//   D. ACCESSIBLE OPERATION — the stage strip is a labelled nav; every primary
//      action is a real <button type="button">; the status chip carries its
//      stage status text.
//
// Run: npm run test:whiteboard-workflow-ui   (pure — reads sources only)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const panelPath = path.join(root, "src", "components", "ibismuh", "whiteboard", "workflow-panel.tsx");
const panel = fs.readFileSync(panelPath, "utf8");

let passed = 0;
let failed = 0;
let suite = "";

function ok(name: string, cond: boolean, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ [${suite}] ${name}`);
  } else {
    failed++;
    console.log(`  ✗ [${suite}] ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function suiteStart(name: string): void {
  suite = name;
  console.log(`\n${name}`);
}

// ===========================================================================

suiteStart("§A the server-authoritative client");

ok("record-run NEVER carries client artifact metadata (no extraArtifacts anywhere in the panel)",
  !panel.includes("extraArtifacts"));
ok("the audio fallback request is the bare contract request (fallback: true — no client note)",
  panel.includes('stage: "audio", fallback: true') && !panel.includes("No TTS provider ran"));
ok("the visuals scaffold handler re-reads the authoritative state instead of recording",
  panel.includes("await refresh();") && !panel.includes('act("record-run", { stage: "visuals"'));
ok("the conflict response is detected by its stable code",
  panel.includes('"wb_workflow_conflict"'));

suiteStart("§B the state communication");

ok("saving/saved/failed ride an aria-live polite status (no false success before the server confirms)",
  panel.includes("Saving…") && panel.includes("Saved") && panel.includes("Save failed") &&
  panel.includes('aria-live="polite"') && panel.includes('role="status"'));
ok("the view is only updated when the SERVER confirmed (res.ok && res.data.workflow)",
  panel.includes("res.ok && res.data.workflow !== undefined"));
ok("the conflict shows recovery UI: the project changed, nothing was overwritten, an explicit reload",
  panel.includes("changed in another session") && panel.includes("nothing was overwritten") &&
  panel.includes("Reload the current state"));
ok("errors surface through role=alert (never silent)",
  panel.includes('role="alert"'));
ok("stage actions disable while busy (per-action busy label, no full-page loading state)",
  (panel.match(/disabled=\{busyLabel !== null\}/g) ?? []).length >= 5);
ok("a lost job is reported honestly (the panel never fakes completion)",
  panel.includes("is still rendering") || panel.includes("still running"));

suiteStart("§C the honest labels");

ok("the automatic run is labelled a safe subset — not complete Automatic production",
  panel.includes("safe subset — not complete") && panel.includes("Approval-free staged execution"));
ok("fallbacks are labelled deterministic (never provider-backed quality)",
  panel.includes("deterministic fallback") || panel.includes("deterministic draft"));
ok("approved / rendered / ready-for-review / production-approved distinctions are stated",
  panel.includes("<strong>approved</strong>") && panel.includes("<strong>rendered</strong>") &&
  panel.includes("<strong>ready for review</strong>") && panel.includes("Production approved"));
ok("a failed QC links to the review stage's BLOCKED behavior",
  panel.includes("records this stage BLOCKED"));
ok("the last valid render's preservation is stated at the render action",
  panel.includes("last valid render is preserved") || panel.includes("The last valid render is preserved"));
ok("the completed first draft hands off to user review",
  panel.includes("waiting for your review"));

suiteStart("§D accessible operation");

ok("the stage strip is a labelled navigation",
  panel.includes('aria-label="Production stages"'));
ok("the stage chips expose the machine's status text",
  panel.includes("rt.status.replace(/_/g, \" \")"));
ok("every primary action is a real button (keyboard operable)",
  (panel.match(/<button/g) ?? []).length >= 12 && !panel.includes("<div className=\"rounded-md bg-neutral-900"));
ok("the workflow section carries an accessible name",
  panel.includes('aria-label="Whiteboard production workflow"'));
ok("the stage strip chip label is the compliant 12px floor (the typography law)",
  !panel.includes("text-[10px]") && !panel.includes("text-[11px]") && !panel.includes("text-[9px]"));

console.log(`\n--- summary ---`);
console.log(`passed: ${passed}  failed: ${failed}`);
if (failed > 0) process.exit(1);
