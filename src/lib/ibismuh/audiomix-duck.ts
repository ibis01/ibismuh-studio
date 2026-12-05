// The audiomix DUCKING leaf: the intensity vocabulary + guards.
//
// Extracted from audiomix.ts (Phase Six) so CLIENT-SAFE modules (the
// playbook adapters) can validate ducking intensities without importing
// the mixing engine's process surface (child_process, fs). ONE authority,
// verbatim: audiomix.ts re-exports these so every existing import keeps
// working; a drift here is a drift in the engine too.

export type DuckIntensity = "off" | "subtle" | "standard" | "strong";

export const DUCK_INTENSITIES: readonly { id: DuckIntensity; label: string; desc: string }[] = [
  { id: "off", label: "Off", desc: "Constant bed level — no ducking under narration" },
  { id: "subtle", label: "Subtle", desc: "Gentle 4-6 dB dip while the narrator speaks" },
  { id: "standard", label: "Standard", desc: "Broadcast-style duck — clear room for the voice" },
  { id: "strong", label: "Strong", desc: "Deep duck — the bed almost disappears under speech" },
];

/** The closed id set (route validation + adapter vocabulary). */
export const DUCK_IDS = new Set<string>(DUCK_INTENSITIES.map((d) => d.id));

/** Coerce anything (API body, DB row, settings) into a valid intensity. */
export function sanitizeDuckIntensity(v: unknown): DuckIntensity {
  return typeof v === "string" && DUCK_IDS.has(v) ? (v as DuckIntensity) : "standard";
}

/** Is this string a valid intensity id? (PATCH validation) */
export function isDuckIntensity(v: unknown): v is DuckIntensity {
  return typeof v === "string" && DUCK_IDS.has(v);
}
