import { DIRECT_VOICES } from "./providers/direct-voice-contract";

export type LegacyDirectScope = "story" | "script";
export function isLegacyDirectSelection(voice: string) { return /^(kokoro|piper):/i.test(voice); }
export function legacyDirectScope(row: {format?: string | null; lane?: string | null; renderMode?: string | null; characterId?: string | null}): LegacyDirectScope | undefined {
  if (row.characterId) return undefined;
  if (row.format === "script" && (!row.lane || row.lane === "classic") && (!row.renderMode || row.renderMode === "kenburns")) return "script";
  if (row.format === "story" && (!row.lane || row.lane === "story") && ["kenburns", "stock", "animated"].includes(row.renderMode ?? "kenburns")) return "story";
  return undefined;
}
export function legacyDirectCompatible(voice: string, scope?: LegacyDirectScope) {
  return !!scope && DIRECT_VOICES.some(v => v.voiceId === voice && (scope === "story" || v.classicNarration));
}
