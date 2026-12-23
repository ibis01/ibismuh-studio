// GFX-SPRINT-05 — the flagship benchmark assembly.
//
// The ONE public way to build the flagship: plan + style bible + registry,
// through compileVisualProduction — never a custom render path (the
// Phase-14 integration law).
// ---------------------------------------------------------------------------
import { compileVisualProduction, type CompilationResult } from "../../document-compiler";
import { defaultArtDirection } from "../../style-bible";
import { solarBenchmarkRegistry } from "../../assets";
import { solarBenchmarkPlan } from "./plan";
import type { SemanticProductionPlan } from "../../contracts";
import type { ArtDirectionSpec } from "../../contracts";
import type { AssetRegistry } from "../../asset-registry";

export interface FlagshipProduction {
  plan: SemanticProductionPlan;
  style: ArtDirectionSpec;
  registry: AssetRegistry;
}

/** The plan + style + registry triple (pure; registry is fresh each call). */
export function buildSolarFlagship(): FlagshipProduction {
  const registry = solarBenchmarkRegistry();
  return {
    plan: solarBenchmarkPlan(registry),
    style: defaultArtDirection(),
    registry,
  };
}

/** Compile the flagship through the PUBLIC entry point. */
export function compileSolarFlagship(): CompilationResult {
  const { plan, style, registry } = buildSolarFlagship();
  return compileVisualProduction(plan, style, registry);
}
