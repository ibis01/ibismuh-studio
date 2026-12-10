#!/usr/bin/env node
// lane-registry drift law — the two surface adapters may not diverge.
//
// Phase 1.1 (post-f53b8c7) retired the copy: the six contract objects, the
// order, the closed vocabularies, and the registry-pure laws live ONCE in
// src/lib/ibismuh/lane-contracts.ts. video-lanes.ts (/videos — types.ts
// catalogs, theme-class accents, preview art) and studio-lanes.ts
// (/studio — studio-catalogs, canvas hex accents) are now THIN DERIVATIONS
// with 12 + 23 consumers reading them. This battery is still the law:
//
//   0. DERIVATION  — both adapters' LANE_REGISTRY IS lane-contracts'
//                    LANE_CONTRACTS (object identity, not a re-copy), and
//                    each UI-meta view equals the shared base plus exactly
//                    its declared surface vocabulary.
//   1. SELF-CLEAN   — each adapter's own validateLaneRegistry() passes
//                    against its own surface catalogs.
//   2. ORDER        — LANE_ORDER is identical (same six ids, same sequence).
//   3. CONTRACT     — every VideoLaneContract field agrees per lane
//                     (capabilities/repairOperations compared as sets, order
//                     free); declared lane modes (character rig/fallback)
//                     agree verbatim.
//   4. VOCABULARIES — LANE_CAPABILITY_IDS, LANE_REPAIR_OPERATIONS,
//                     HEAVY_JOB_KINDS, ENGINE_LANE_RENDER_MODES agree.
//   5. DECLARED UI  — the ONE allowed divergence is UI metadata shape
//                     (video `accent` vs studio `accentHex`); the key sets
//                     are pinned so no third field can appear silently.
//   6. VERSIONING   — the contract stamp (LANE_CONTRACT_VERSION + the
//                     canonical fingerprint) exists and is stable across a
//                     double read (Phase 1.3: plan envelopes carry it).
//   7. DOCUMENTED   — both adapters cross-reference their sibling and this
//                     battery, so the next editor meets the law first.
//
// Run: npm run test:lane-drift   (pure — no DB, no DOM; CI step)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { LANE_CAPABILITY_IDS as V_CAPS, LANE_ORDER as V_ORDER, LANE_REGISTRY as V_REG, LANE_REPAIR_OPERATIONS as V_REPAIRS, HEAVY_JOB_KINDS as V_HEAVY, ENGINE_LANE_RENDER_MODES as V_ENGINE, LANE_UI_META as V_META, validateLaneRegistry as vValidate } from "../src/lib/ibismuh/video-lanes";
import { LANE_CAPABILITY_IDS as S_CAPS, LANE_ORDER as S_ORDER, LANE_REGISTRY as S_REG, LANE_REPAIR_OPERATIONS as S_REPAIRS, HEAVY_JOB_KINDS as S_HEAVY, ENGINE_LANE_RENDER_MODES as S_ENGINE, LANE_UI_META as S_META, validateLaneRegistry as sValidate } from "../src/lib/ibismuh/studio-lanes";
import {
  LANE_CONTRACTS,
  LANE_UI_META_BASE,
  LANE_CONTRACT_VERSION,
  LANE_CONTRACT_COMPILE_FIELDS,
  LANE_CONTRACT_DECLARATION_FIELDS,
  LANE_OVERLAY_STAGES,
  LANE_OVERLAY_KINDS,
  WORKSPACE_IDS,
  WORKSPACE_COMPONENTS,
  computeLaneContractFingerprint,
  currentLaneContractStamp,
} from "../src/lib/ibismuh/lane-contracts";

let passed = 0;
let failed = 0;
const failures: string[] = [];

function ok(cond: unknown, msg?: string) {
  if (cond) return;
  throw new Error(msg ?? "assertion failed");
}

function eq(actual: unknown, expected: unknown, msg?: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) return;
  throw new Error(msg ?? `expected ${b}, got ${a}`);
}

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    const msg = e instanceof Error ? e.message : String(e);
    failures.push(msg);
    console.log(`  ✗ ${msg}`);
  }
}

const CONTRACT_FIELDS = [
  "format", "renderMode", "planVersion", "inputSchema", "planner", "renderer",
  "previewRenderer", "fallbackPolicy", "queueJobKind", "analyticsId",
  "qcProfile", "supportedAspects", "supportedFps",
] as const;

const asSet = (xs: readonly string[]) => JSON.stringify([...xs].sort());

await test("both adapters DERIVE from the single contract source (identity, not copy)", () => {
  ok(V_REG === LANE_CONTRACTS, "video-lanes LANE_REGISTRY must BE lane-contracts LANE_CONTRACTS (same object)");
  ok(S_REG === LANE_CONTRACTS, "studio-lanes LANE_REGISTRY must BE lane-contracts LANE_CONTRACTS (same object)");
});

await test("each UI-meta view is the shared base plus exactly its surface vocabulary", () => {
  for (const id of V_ORDER) {
    const base = LANE_UI_META_BASE[id];
    // The shared-truth projection: title/desc/icon AND bestFor (the
    // creation-entry "pick this when…" line) all live once in the base —
    // a surface that restates any of them is a defect.
    eq(
      {
        title: V_META[id].title,
        desc: V_META[id].desc,
        icon: V_META[id].icon,
        bestFor: V_META[id].bestFor,
      },
      base,
      `video ${id} UI meta must equal the shared base on title/desc/icon/bestFor`,
    );
    eq(
      {
        title: S_META[id].title,
        desc: S_META[id].desc,
        icon: S_META[id].icon,
        bestFor: S_META[id].bestFor,
      },
      base,
      `studio ${id} UI meta must equal the shared base on title/desc/icon/bestFor`,
    );
  }
});

await test("each registry self-validates clean", () => {
  eq(vValidate(), [], "video-lanes.ts must validate clean");
  eq(sValidate(), [], "studio-lanes.ts must validate clean");
});

await test("the lane order is identical", () => {
  eq(V_ORDER, S_ORDER, "LANE_ORDER must be the same eight ids in the same sequence");
  eq(Object.keys(V_REG).sort(), Object.keys(S_REG).sort(), "both registries must seat the same lane ids");
});

await test("every lane's contract agrees across both registries", () => {
  for (const id of V_ORDER) {
    const v = V_REG[id];
    const s = S_REG[id];
    ok(v && s, `lane ${id} must exist in both registries`);
    for (const f of CONTRACT_FIELDS) {
      eq(v[f], s[f], `lane ${id} field ${f} must agree`);
    }
    eq(asSet(v.capabilities), asSet(s.capabilities), `lane ${id} capabilities must agree as a set`);
    eq(asSet(v.repairOperations), asSet(s.repairOperations), `lane ${id} repairOperations must agree as a set`);
    eq(v.modes ?? null, s.modes ?? null, `lane ${id} declared modes must agree verbatim`);
  }
});

await test("the shared vocabularies agree", () => {
  eq([...V_CAPS].sort(), [...S_CAPS].sort(), "LANE_CAPABILITY_IDS must agree");
  eq([...V_REPAIRS].sort(), [...S_REPAIRS].sort(), "LANE_REPAIR_OPERATIONS must agree");
  eq([...V_HEAVY].sort(), [...S_HEAVY].sort(), "HEAVY_JOB_KINDS must agree");
  eq([...V_ENGINE].sort(), [...S_ENGINE].sort(), "ENGINE_LANE_RENDER_MODES must agree");
});

const here = path.dirname(fileURLToPath(import.meta.url));
const registrySource = (file: string) =>
  fs.readFileSync(path.resolve(here, "..", "src/lib/ibismuh", file), "utf8");

await test("the contract stamp exists and is stable (Phase 1.3 versioning)", () => {
  ok(Number.isInteger(LANE_CONTRACT_VERSION) && LANE_CONTRACT_VERSION >= 1, "LANE_CONTRACT_VERSION must be a positive integer");
  const s1 = currentLaneContractStamp();
  const s2 = currentLaneContractStamp();
  eq(s1, s2, "the stamp must be deterministic across reads");
  eq(s1.fingerprint, computeLaneContractFingerprint(), "the stamp's fingerprint must equal the canonical contract fingerprint");
  ok(/^[0-9a-f]{64}$/.test(s1.fingerprint), "the contract fingerprint must be sha256 hex");
});

// --- v2 laws (multi-engine master prompt Phase 1, ADR 0001 / ADR 0006) ---

await test("v2: every contract field is classified exactly once (compile vs declaration)", () => {
  // The partition is the fingerprint's fail-closed safety: a field added
  // without classification must fail HERE (and throw in the fingerprint
  // computation), not silently skip or silently enter the stamped surface.
  // `modes` is a declared-optional field (character declares it today), so
  // the pin is the UNION of lane keys — not each lane's exact key set.
  const partition = [...LANE_CONTRACT_COMPILE_FIELDS, ...LANE_CONTRACT_DECLARATION_FIELDS].sort();
  ok(new Set(partition).size === partition.length, "the compile/declaration lists must not overlap");
  const union = new Set<string>();
  for (const id of V_ORDER) {
    for (const key of Object.keys(V_REG[id])) {
      union.add(key);
      ok(partition.includes(key), `lane ${id} field "${key}" must be classified compile-relevant or declaration-only`);
    }
  }
  eq([...union].sort(), partition, "the union of lane contract keys must be exactly the classified partition");
});

await test("v2: every lane declares version, capabilities, criteria and a real workspace", () => {
  for (const id of V_ORDER) {
    const c = V_REG[id];
    ok(/^\d+\.\d+\.\d+$/.test(c.engineVersion), `lane ${id} engineVersion must be semver`);
    ok((WORKSPACE_IDS as readonly string[]).includes(c.workspace), `lane ${id} workspace must be in the closed vocabulary`);
    ok(c.qualityCriteria.length >= 1, `lane ${id} must declare at least one quality criterion (ADR 0006)`);
    const slice = [...c.capabilities.filter((cap) => cap.endsWith("-provider"))].sort();
    eq(
      [...c.engineCapabilities.requiresProvider].sort(),
      slice,
      `lane ${id} requiresProvider must equal the capabilities provider slice`,
    );
    ok(
      typeof c.engineCapabilities.nativeText === "boolean" &&
        typeof c.engineCapabilities.nativeAudio === "boolean" &&
        typeof c.engineCapabilities.deterministicWithoutProvider === "boolean",
      `lane ${id} engineCapabilities booleans must be booleans`,
    );
  }
});

await test("v2: enforced criteria point at REAL repo-resident artifacts (fs-checked)", () => {
  // ADR 0006: a criterion without an enforcing artifact is a documentation
  // bug. The battery fs-checks every reference so prose can never pose as a
  // gate, and provider-gated criteria stay honestly NOT VERIFIED.
  for (const id of V_ORDER) {
    for (const qc of V_REG[id].qualityCriteria) {
      ok(
        fs.existsSync(path.resolve(here, "..", qc.enforcedBy)),
        `lane ${id} criterion ${qc.id} enforcedBy must exist in the repo: ${qc.enforcedBy}`,
      );
      if (qc.kind === "provider-gated") {
        eq(qc.status, "not-verified", `lane ${id} criterion ${qc.id}: provider-gated stays honestly NOT VERIFIED until a live, cost-decided run`);
      } else {
        eq(qc.status, "enforced", `lane ${id} criterion ${qc.id} (${qc.kind}) must be enforced`);
      }
    }
    if (V_REG[id].engineCapabilities.deterministicWithoutProvider) {
      ok(
        V_REG[id].qualityCriteria.some((qc) => qc.kind === "battery" && qc.status === "enforced"),
        `lane ${id} declares a deterministic path — it must pin an enforced battery criterion`,
      );
    }
  }
});

await test("v2: the fingerprint matches the pinned contract surface (concrete pin)", () => {
  // THE PIN: the stamp moves when the COMPILE-RELEVANT surface moves. S4
  // (multi-engine) added the advertisement lane — a deliberate, documented
  // semantic edit that moved BOTH the fingerprint and the version (the
  // persisted stamped plans refuse parsing under the plan-envelope
  // recompile law and recompile; the six pre-S4 lanes' own compile
  // semantics are untouched, which the projection pin above still
  // guarantees declaration-additions never move the stamp).
  eq(
    currentLaneContractStamp(),
    { version: 3, fingerprint: "fb3984cd962cfc476e83cb7eaec4f5c7cfad0b53d1bfc20d2234dffb7688b9c5" },
    "the stamp must be exactly the pinned S5 contract surface (version 3, advertisement + podcast included)",
  );
});

await test("v2: overlay stages host only real lanes and their evidence exists (fs-checked)", () => {
  const seen = new Set<string>();
  for (const ov of LANE_OVERLAY_STAGES) {
    ok(!seen.has(ov.id), `overlay id ${ov.id} must be unique`);
    seen.add(ov.id);
    ok(ov.id.length > 0 && ov.label.length > 0 && ov.note.length > 0, `overlay ${ov.id} must carry label + note`);
    ok((LANE_OVERLAY_KINDS as readonly string[]).includes(ov.kind), `overlay ${ov.id} kind must be in the closed vocabulary`);
    ok(ov.hostLanes.length >= 1, `overlay ${ov.id} must host at least one lane`);
    for (const host of ov.hostLanes) {
      ok((V_ORDER as readonly string[]).includes(host), `overlay ${ov.id} host ${host} must be a REAL lane — overlays are never fake lanes`);
    }
    ok(ov.evidence.length >= 1, `overlay ${ov.id} must carry evidence`);
    for (const e of ov.evidence) {
      ok(fs.existsSync(path.resolve(here, "..", e)), `overlay ${ov.id} evidence must exist in the repo: ${e}`);
    }
  }
});

await test("v2: every workspace id maps to a REAL component file (fs-checked)", () => {
  eq(Object.keys(WORKSPACE_COMPONENTS).sort(), [...WORKSPACE_IDS].sort(), "WORKSPACE_COMPONENTS must cover exactly WORKSPACE_IDS");
  for (const [ws, comp] of Object.entries(WORKSPACE_COMPONENTS)) {
    ok(fs.existsSync(path.resolve(here, "..", comp)), `workspace ${ws} component must exist in the repo: ${comp}`);
  }
});

await test("the UI-metadata divergence stays declared-only", () => {
  // The one sanctioned divergence: LaneUiMeta accent shape (video `accent`,
  // studio `accentHex`). Pin the field sets so a third divergence cannot
  // appear silently — a new field must be added to BOTH shapes and listed
  // here, or the contract fields (law 3) must carry it instead.
  const videoKeys = [...registrySource("video-lanes.ts").matchAll(
    /^  (\w+): (?:string);$/gm,
  )].map((m) => m[1]);
  const studioKeys = [...registrySource("studio-lanes.ts").matchAll(
    /^  (\w+): (?:string);$/gm,
  )].map((m) => m[1]);
  eq(
    videoKeys.filter((k) => ["title", "desc", "icon", "accent"].includes(k)).sort(),
    ["accent", "desc", "icon", "title"],
    "video LaneUiMeta must be exactly { title, desc, icon, accent }",
  );
  eq(
    studioKeys.filter((k) => ["title", "desc", "icon", "accentHex"].includes(k)).sort(),
    ["accentHex", "desc", "icon", "title"],
    "studio LaneUiMeta must be exactly { title, desc, icon, accentHex }",
  );
});

await test("the split stays documented in both registries", () => {
  const v = registrySource("video-lanes.ts");
  const s = registrySource("studio-lanes.ts");
  ok(v.includes("studio-lanes.ts"), "video-lanes.ts must cross-reference its sibling registry");
  ok(s.includes("video-lanes.ts"), "studio-lanes.ts must cross-reference its sibling registry");
  for (const [file, text] of [["video-lanes.ts", v], ["studio-lanes.ts", s]] as const) {
    ok(
      text.includes("test-lane-registry-drift"),
      `${file} must name the drift battery so the law is discoverable from the source`,
    );
  }
});

// --- teardown -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
