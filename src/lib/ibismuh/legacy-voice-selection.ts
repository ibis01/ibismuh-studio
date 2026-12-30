import { DIRECT_VOICES } from "./providers/direct-voice-contract";

export type LegacyDirectScope = "story" | "script";
export const LOCAL_REPLACEMENT_REFUSAL="Installed local voices can be auditioned here, but the legacy narration/voice replacement workflow is not yet supported. Use a supported native Story or authored Slides workflow; existing audio and renders are preserved.";
export function isLegacyDirectSelection(voice: string) { return /^(kokoro|piper):/i.test(voice.trim()); }
export function legacyDirectScope(row: {format?: string | null; lane?: string | null; renderMode?: string | null; characterId?: string | null}): LegacyDirectScope | undefined {
  if (row.characterId) return undefined;
  if (row.format === "script" && (!row.lane || row.lane === "classic") && (!row.renderMode || row.renderMode === "kenburns")) return "script";
  if (row.format === "story" && (!row.lane || row.lane === "story") && ["kenburns", "stock", "animated"].includes(row.renderMode ?? "kenburns")) return "story";
  return undefined;
}
export function legacyDirectCompatible(voice: string, scope?: LegacyDirectScope) {
  return !!scope && DIRECT_VOICES.some(v => v.voiceId === voice && (scope === "story" || v.classicNarration));
}
export function canMutateLegacyLocal(role:string){return ["owner","admin","editor"].includes(role);}
