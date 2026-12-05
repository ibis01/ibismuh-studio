// The slides BRAND-KIT leaf: the accent sanitizer + readable-ink law.
//
// Extracted from slides.ts (Phase Six) so CLIENT-SAFE modules (the
// playbook adapters) can validate brand accents without importing the
// slides engine's server-side surface (fs, storage, providers). ONE
// authority, verbatim: slides.ts re-exports these so every existing
// import keeps working; a drift here is a drift in the engine too.

/** Normalize a user/LLM color to #rrggbb (3-digit expands); junk → null. */
export function sanitizeBrandAccent(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v.trim().toLowerCase());
  if (!m) return null;
  const hex = m[1];
  return `#${hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex}`;
}

/** Ink color that stays readable on top of a brand fill (yellow → dark, blue → white). */
export function readableInk(hex: string): string {
  const full = sanitizeBrandAccent(hex);
  if (!full) return "#0D0D0F";
  const h = full.slice(1);
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.55 ? "#0D0D0F" : "#FFFFFF";
}
