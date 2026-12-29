// Presentation only. The API still returns exact transport rows and keeps the
// authoritative audition contract. Group stock identities, never clone IDs.
import type { VoiceLibraryEntry } from "./voice-library";
import { directVoice } from "./providers/direct-voice-contract";

// The known Kokoro HTTP catalog uses bare stock IDs; the installed
// contract namespaces those same 13 IDs. Preserve both exact transport
// IDs for requests, only correlate this explicit registered alias for display.
export function displayVoiceId(entry: VoiceLibraryEntry): string {
  if (!entry.profileId && entry.provider === "kokoro" && entry.transport === "http") {
    const local = directVoice("kokoro", "kokoro:" + entry.voiceId);
    if (local) return local.voiceId;
  }
  return entry.voiceId;
}

export function voiceIdentity(entry: VoiceLibraryEntry): string {
  return JSON.stringify([entry.provider, displayVoiceId(entry), entry.profileId ?? null]);
}

export function voiceRoute(entry: VoiceLibraryEntry): string {
  return entry.transport ?? "provider";
}

export interface VoiceGroup {
  key: string;
  routes: VoiceLibraryEntry[];
}

export function groupVoiceLibrary(entries: readonly VoiceLibraryEntry[]): VoiceGroup[] {
  const groups = new Map<string, VoiceGroup>();
  for (const entry of entries) {
    const key = voiceIdentity(entry);
    const group = groups.get(key) ?? { key, routes: [] };
    if (!group.routes.some(route => voiceRoute(route) === voiceRoute(entry))) group.routes.push(entry);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function chooseVoiceRoute(group: VoiceGroup, chosen?: string): VoiceLibraryEntry {
  return group.routes.find(entry => voiceRoute(entry) === chosen)
    ?? group.routes.find(entry => entry.transport === "local-direct" && entry.availability === "local-configured")
    ?? group.routes.find(entry => entry.transport === "http")
    ?? group.routes[0];
}

export function matchesVoiceGroup(group: VoiceGroup, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return !needle || group.routes.some(entry =>
    entry.label.toLowerCase().includes(needle) || entry.voiceId.toLowerCase().includes(needle));
}
