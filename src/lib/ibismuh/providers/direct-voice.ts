import { access, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { directVoice } from "./direct-voice-contract";
import { LocalNarrationError, localNarrationIdentity, synthesizeLocalNarrationParts } from "./story-local-tts";

export const DIRECT_VOICE_SAMPLE = "This is how I would narrate your story — clear, steady, and easy to follow.";

/** Presence only. The child validates hashes/packages and decoded audio on
 * every actual audition; no stale or cross-host health claim from a GET. */
export async function directVoiceAvailability(provider: string, voiceId: string): Promise<"local-configured" | "local-unavailable"> {
  if (process.platform === "win32") return "local-unavailable";
  const voice = directVoice(provider, voiceId);
  const python = process.env.IBISMUH_LOCAL_TTS_PYTHON;
  const dir = process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
  if (!voice || !python || !isAbsolute(python) || !dir || !isAbsolute(dir)) return "local-unavailable";
  try {
    await access(python, constants.X_OK);
    if (!(await stat(python)).isFile() || !(await stat(dir)).isDirectory()) return "local-unavailable";
    for (const file of voice.files) {
      const info = await stat(resolve(dir, file));
      if (!info.isFile() || info.size === 0) return "local-unavailable";
    }
    return "local-configured";
  } catch { return "local-unavailable"; }
}

/** No provider config, aiCall retries, caller paths, or fallback. */
export async function auditionDirectVoice(opts: { provider: string; voiceId: string; text?: string; speed?: number; signal?: AbortSignal }) {
  if (process.platform === "win32") throw new LocalNarrationError("The pinned local worker currently requires a supported Linux runtime; use a reviewed Linux/WSL2 setup rather than native Windows", 503);
  if (!directVoice(opts.provider, opts.voiceId)) throw new LocalNarrationError("Choose an exact supported local voice (Michael or Joe)", 400);
  if (opts.speed !== undefined && opts.speed !== 1) throw new LocalNarrationError("Direct local audition uses the pinned voice's native pace", 400);
  const text = opts.text?.trim() || DIRECT_VOICE_SAMPLE;
  if (text.length > 300) throw new LocalNarrationError("Local voice audition is limited to 300 characters", 400);
  const batch = await synthesizeLocalNarrationParts([text], opts.voiceId, { signal: opts.signal, audition: true });
  const part = batch.parts[0];
  const identity = localNarrationIdentity(opts.voiceId);
  if (!part || !identity) throw new LocalNarrationError("Local voice returned no measured audition");
  return { part, identity, modelLoadMs: batch.modelLoadMs, synthMs: batch.partWallMs[0], maxRssKiB: batch.maxRssKiB };
}
