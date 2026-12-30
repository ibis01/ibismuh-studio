// Settings → AI Providers: per-capability provider configuration.
//
//   GET  → current config (keys masked) + the provider registry
//          + the flat public preference map ({settings}) that the
//          content-defaults / music / voice consumers read
//   PUT  → flat body: allow-listed preferences (the legacy contract —
//          settings-view's "Save All", music-controls, voice-view) and/or
//          shared credentials (per-user zai.* rows)
//          scope "zai" → shared credentials only
//          capability → that capability's provider config
//   POST → test a capability end-to-end with optional unsaved overrides

import { isLegacyDirectSelection,canMutateLegacyLocal } from "@/lib/ibismuh/legacy-voice-selection";
import { checkLegacyDirectReady } from "@/lib/ibismuh/legacy-local-voice";
import { LocalNarrationError } from "@/lib/ibismuh/providers/story-local-tts";
import { NextRequest, NextResponse } from "next/server";
import { resetZAIClient } from "@/lib/ibismuh/ai";
import { invalidateZaiClients } from "@/lib/ibismuh/zai-client";
import {
  syncZaiConfigFile,
  ZAI_SETTING_KEYS,
} from "@/lib/ibismuh/providers/config";
import {
  deleteUserSetting,
  getUserSettings,
  setUserSettings,
} from "@/lib/ibismuh/settings";
import {
  DEFAULT_SETTINGS,
  publicSettingsMap,
} from "@/lib/ibismuh/settings-public";
import { requireUser } from "@/lib/ibismuh/tenant";
import {
  getCapability,
  saveCapability,
  publicCapability,
  maskKey,
  readLegacyZai,
  type CapabilityConfig,
} from "@/lib/ibismuh/providers/settings";
import {
  PROVIDERS_BY_CAPABILITY,
  CAPABILITY_META,
  type CapabilityId,
} from "@/lib/ibismuh/providers/registry";
import {
  DEFAULT_CHAT_MODEL,
  DEFAULT_ZAI_BASE_URL,
} from "@/lib/ibismuh/types";
import {
  validateProviderBaseUrl,
} from "@/lib/ibismuh/providers/http";
import { errorText } from "@/lib/ibismuh/redact";

const CAPABILITIES: CapabilityId[] = ["chat", "tts", "asr", "image", "video"];

// These routes read per-user data from the database and must NEVER be
// statically cached or served from a stale cache. force-dynamic + revalidate 0
// keeps Next.js from memoizing the GET across requests; the Cache-Control
// header below keeps the browser from serving a stale pre-save response after
// a save+reload (the root cause of "settings disappear after reload").
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Common no-cache headers applied to every response from this route. */
const NO_CACHE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
};

/** Stored preference rows restricted to the public allow-list (defaults merged).
 * The multi-provider rewrite (a2eabd8) dropped this read path; five UI
 * consumers (settings-view, create-view, voice-view, music-controls,
 * settings-music) still read GET {settings} — restored here. */
async function readPublicSettings(): Promise<Record<string, string>> {
  const stored = await getUserSettings(Object.keys(DEFAULT_SETTINGS));
  const rows = [...stored.entries()].map(([key, value]) => ({ key, value }));
  return publicSettingsMap(rows);
}


export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok)
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const caps: Record<string, ReturnType<typeof publicCapability>> = {};
  for (const cap of CAPABILITIES) {
    caps[cap] = publicCapability(await getCapability(cap));
  }

  const legacy = await readLegacyZai();

  return NextResponse.json({
    settings: await readPublicSettings(),
    zai: {
      provider: legacy.provider,
      baseUrl: legacy.baseUrl,
      baseUrlSaved: Boolean(legacy.baseUrl),
      hasKey: Boolean(legacy.apiKey),
      maskedKey: maskKey(legacy.apiKey),
    },
    capabilities: caps,
    meta: CAPABILITY_META,
    providers: PROVIDERS_BY_CAPABILITY,
    defaults: {
      chatModel: DEFAULT_CHAT_MODEL,
      zaiBaseUrl: DEFAULT_ZAI_BASE_URL,
    },
  }, { headers: NO_CACHE_HEADERS });
}

export async function PUT(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok)
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  try {
    const body = await req.json();

    // ---- Scope 1: flat body — allow-listed preferences + the legacy
    //      shared-credential seam (per-user zai.* preference rows).
    //      a2eabd8 kept only the credential half; every flat UI writer
    //      ("Save All" content defaults, music.*, defaultVoice) silently
    //      no-opped — the nightly s7 probe caught it (music off never
    //      landed, so the audition never refused). Both halves restored. ----
    if (body.scope === "zai" || (!body.scope && !body.capability)) {
      const credUpdates: Record<string, string> = {};
      const prefUpdates: Record<string, string> = {};
      const allowList = new Set(Object.keys(DEFAULT_SETTINGS));

      // Preference keys: the public allow-list decides (no secret ever
      // rides this path). Booleans stringify; music.trackId null/"" and any
      // other blank value CLEARS the stored row (the old law silently
      // skipped blanks, so clearing a field never persisted — the old value
      // survived the save). Now a blank clears so the default re-emerges.
      const blankKeys: string[] = [];
      for (const [key, raw] of Object.entries(body)) {
        if (
          key === "scope" ||
          key === "provider" ||
          key === "baseUrl" ||
          key === "apiKey"
        )
          continue;
        if (!allowList.has(key)) continue;
        const value =
          typeof raw === "boolean" ? String(raw) : String(raw ?? "").trim();
        if(key==="defaultStoryVoice"&&!canMutateLegacyLocal(auth.ctx.role))return NextResponse.json({error:"Editor permission required"},{status:403});
        if(key==="defaultStoryVoice"&&value){
          if(typeof raw!=="string"||raw!==value)return NextResponse.json({error:"Choose the exact installed local voice ID without whitespace"},{status:400});
          try{await checkLegacyDirectReady(value,1,"story");}
          catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Local voice unavailable"},{status:e instanceof LocalNarrationError?e.status:400});}
        }
        if(key==="defaultVoice"&&isLegacyDirectSelection(value))return NextResponse.json({error:"Use the Story-only installed local narrator preference"},{status:400});
        if (!value) {
          // Blank (empty string / null / whitespace) → clear the stored row
          // so the merged default re-emerges instead of the stale old value.
          blankKeys.push(key);
          continue;
        }
        prefUpdates[key] = value;
      }

      // Credential keys (the Settings UI's own credential save goes
      // through /api/settings/ai; this seam serves flat legacy clients
      // and the isolation probe).
      const hasCredKeys =
        body.provider !== undefined ||
        body.baseUrl !== undefined ||
        body.apiKey !== undefined;
      if (body.scope === "zai" || hasCredKeys) {
        const provider = String(body.provider ?? "").trim();
        if (provider) credUpdates["zai.provider"] = provider;

        const baseUrl = String(body.baseUrl ?? "").trim();
        if (baseUrl) {
          try {
            credUpdates[ZAI_SETTING_KEYS.baseUrl] = validateProviderBaseUrl(baseUrl);
          } catch (err) {
            return NextResponse.json(
              { error: err instanceof Error ? err.message : "Invalid base URL" },
              { status: 400 },
            );
          }
        }

        const apiKey = String(body.apiKey ?? "").trim();
        if (apiKey) credUpdates[ZAI_SETTING_KEYS.apiKey] = apiKey;
      }

      if (
        Object.keys(credUpdates).length === 0 &&
        Object.keys(prefUpdates).length === 0 &&
        blankKeys.length === 0
      ) {
        return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
      }

      if (Object.keys(credUpdates).length > 0) {
        await setUserSettings(credUpdates);
        await syncZaiConfigFile();
        resetZAIClient();
        invalidateZaiClients();
      }
      if (Object.keys(prefUpdates).length > 0) {
        await setUserSettings(prefUpdates);
      }
      // Clear blanked keys last so the merged-default re-emerges on the
      // immediate readPublicSettings() below.
      for (const key of blankKeys) {
        await deleteUserSetting(key);
      }

      const legacy = await readLegacyZai();
      return NextResponse.json({
        settings: await readPublicSettings(),
        zai: {
          provider: legacy.provider,
          baseUrl: legacy.baseUrl,
          hasKey: Boolean(legacy.apiKey),
          maskedKey: maskKey(legacy.apiKey),
        },
      }, { headers: NO_CACHE_HEADERS });
    }

    // ---- Scope 2: one capability's provider ----
    const capability = String(body.capability ?? "") as CapabilityId;
    if (!CAPABILITIES.includes(capability)) {
      return NextResponse.json(
        { error: "Unknown capability" },
        { status: 400 },
      );
    }
    const patch: Partial<CapabilityConfig> = {};
    if (body.provider !== undefined) {
      const provider = String(body.provider).trim();
      const allowed: string[] = PROVIDERS_BY_CAPABILITY[capability].map(
        (p) => p.id,
      );
      if (!allowed.includes(provider)) {
        return NextResponse.json(
          { error: `Provider "${provider}" can't handle ${capability}` },
          { status: 400 },
        );
      }
      patch.provider = provider as CapabilityConfig["provider"];
    }
    if (body.model !== undefined) patch.model = String(body.model).trim();
    if (body.visionModel !== undefined)
      patch.visionModel = String(body.visionModel).trim();
    if (body.baseUrl !== undefined) {
      try {
        patch.baseUrl = validateProviderBaseUrl(String(body.baseUrl));
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof Error ? err.message : "Invalid base URL" },
          { status: 400 },
        );
      }
    }
    // Empty key = keep the saved one (masked field stays blank in the UI).
    if (body.apiKey !== undefined) patch.apiKey = String(body.apiKey).trim();

    // "Use the same account as Script writing" — adopt the chat provider's
    // saved credentials (provider + endpoint + key) for this capability.
    if (body.copyCredsFrom) {
      const source = await getCapability(
        String(body.copyCredsFrom) as CapabilityId,
      );
      if (!source.apiKey) {
        return NextResponse.json(
          { error: "The script provider has no saved key yet — save it first" },
          { status: 400 },
        );
      }
      patch.provider = source.provider;
      patch.baseUrl = source.baseUrl ?? "";
      patch.apiKey = source.apiKey;
    }

    const saved = await saveCapability(capability, patch);
    await syncZaiConfigFile();
    resetZAIClient();
    invalidateZaiClients();
    return NextResponse.json({ capability, config: publicCapability(saved) });
  } catch (err) {
    const message = errorText(err, "Invalid request");
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/** Legacy URL deliberately shares canonical provider test admission. */
export { POST } from "./ai/route";
