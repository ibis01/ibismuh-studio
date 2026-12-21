// GFX-SPRINT-05 — the asset registry (Phase 4).
//
// The typed store every AssetDefinition registers into, with validation at
// the seam (an asset that fails validateAssetDefinition refuses — junk art
// never reaches the compiler), deterministic manifest export, and the
// provenance records the Phase-4 law requires ("Record original authorship
// or compatible third-party licensing").
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import { validateAssetDefinition, type ValidationIssue } from "./validation";
import type { AssetDefinition } from "./contracts";

export interface AssetManifestEntry {
  id: string;
  version: number;
  semanticTags: string[];
  anchors: string[];
  provenance: { author: string; license: string; note?: string };
  /** The viewBox, for the contact-sheet compiler. */
  viewBox: { x: number; y: number; width: number; height: number };
}

export class AssetRegistry {
  private readonly assets = new Map<string, AssetDefinition>();

  /** Register an asset. Refuses duplicates (same id, different version —
   *  bump the version instead) and invalid definitions. */
  register(def: AssetDefinition): AssetDefinition {
    if (this.assets.has(def.id)) {
      throw new Error(`AssetRegistry: asset "${def.id}" is already registered — bump its version instead`);
    }
    const issues = validateAssetDefinition(def);
    const errors = issues.filter((i) => i.severity === "error");
    if (errors.length > 0) {
      throw new Error(
        `AssetRegistry: asset "${def.id}" refused — ${errors.map((e) => `${e.code} ${e.message}`).join("; ")}`,
      );
    }
    this.assets.set(def.id, def);
    return def;
  }

  has(id: string): boolean {
    return this.assets.has(id);
  }

  get(id: string): AssetDefinition | undefined {
    return this.assets.get(id);
  }

  /** Stable-by-id asset list. */
  list(): AssetDefinition[] {
    return [...this.assets.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  size(): number {
    return this.assets.size;
  }

  /** The manifest the CompilationResult carries (deterministic order). */
  manifest(): AssetManifestEntry[] {
    return this.list().map((a) => ({
      id: a.id,
      version: a.version,
      semanticTags: [...a.semanticTags],
      anchors: a.anchors.map((n) => n.id),
      provenance: {
        author: a.provenance.author,
        license: a.provenance.license,
        ...(a.provenance.note !== undefined ? { note: a.provenance.note } : {}),
      },
      viewBox: { ...a.viewBox },
    }));
  }

  /** Registry view for the validator (id → definition). */
  view(): ReadonlyMap<string, AssetDefinition> {
    return this.assets;
  }
}

export function createAssetRegistry(): AssetRegistry {
  return new AssetRegistry();
}

/** Register many; returns the validation issues of ALL definitions
 *  (already passed through register's seam). */
export function registerAll(registry: AssetRegistry, defs: readonly AssetDefinition[]): void {
  for (const def of defs) registry.register(def);
}

export type { ValidationIssue };
