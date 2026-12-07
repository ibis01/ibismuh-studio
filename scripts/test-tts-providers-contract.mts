#!/usr/bin/env node
/**
 * Programme V — the TTS provider contract battery (V1's wire pins).
 *
 *   node --import tsx scripts/test-tts-providers-contract.mts
 *
 * What this proves: the SIX new adapters (edge, cloudflare, google-tts,
 * azure, qwen3, piper) speak their documented wire contracts end-to-end
 * through the REAL ttsSynthesize dispatch and (for HTTP lanes) the REAL
 * providerFetch path — timeouts, headers, error mapping — not a mocked
 * adapter. What this is NOT: live-service acceptance. The fixtures are
 * loopback services shaped like the documented contracts; the live rows
 * (real Edge endpoint reachability, a real Cloudflare account's model id,
 * a live DashScope key) stay recorded as the operator's defer gates — the
 * same posture S121's VoiceStudio battery pinned.
 *
 * The contract asserted here, per lane:
 *   google-tts → POST {base}/text:synthesize, X-goog-api-key,
 *                voice {languageCode, name}, audioConfig LINEAR16@24k →
 *                base64 audioContent → RIFF WAV
 *   azure      → POST {base}/cognitiveservices/v1, Ocp-Apim-Subscription-Key,
 *                ssml+xml body (voice name + prosody rate + mstts:express-as
 *                style when an emotion rides the request), outputFormat
 *                riff-24khz-16bit-mono-pcm → RIFF WAV passthrough;
 *                YOUR-REGION placeholder → readable refusal
 *   cloudflare → POST {base}/ai/run/{model}, Bearer, {text, voice} →
 *                MP3 → decoded to the studio WAV; a JSON error envelope →
 *                a readable error (never silent garbage)
 *   qwen3      → POST {base}/services/aigc/multimodal-generation/generation,
 *                Bearer, {model, input {text, voice}} → output.audio.url →
 *                fetched through the download capability → RIFF WAV
 *   edge       → the Read-Aloud WebSocket lane (ws): speech.config + ssml
 *                frames in, Path:Audio binary frames + Path:turn.end out →
 *                MP3 → studio WAV; Sec-MS-GEC deterministic; private-host
 *                destinations refused under the operator policy
 *   piper      → rides the OpenAI-compatible lane; ids pass verbatim
 *
 * Catalog + registry pins ride here too (the archived-library law: a
 * catalog never carries invented ids; the priors lockstep stays green).
 */

process.env.IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS ??= "1";
process.env.IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST ??= "127.0.0.1";

import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  ttsSynthesize,
  voiceCatalog,
  sanitizeVoice,
  edgeSecMsGec,
  EDGE_VOICES,
  AZURE_STATIC_VOICES,
  GOOGLE_TTS_VOICES,
  QWEN_VOICES,
  CLOUDFLARE_VOICES,
} from "../src/lib/ibismuh/providers/tts";
import { pcmToWav } from "../src/lib/ibismuh/wav";
import { TTS_PROVIDERS } from "../src/lib/ibismuh/providers/registry";
import { priorsComplete } from "../src/lib/ibismuh/provider-score";
import { VOICE_TIERS } from "../src/lib/ibismuh/voice-router";

const execFileAsync = promisify(execFile);

let passed = 0;
let failed = 0;
const failures: string[] = [];

function ok(cond: unknown, msg: string): asserts cond {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${msg}`);
  } else {
    failed += 1;
    failures.push(msg);
    console.log(`  ✗ ${msg}`);
  }
}

function isRiffWav(buf: Buffer): boolean {
  return buf.length >= 44 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WAVE";
}

/** A 0.2 s 24 kHz mono sine PCM-16 buffer (LINEAR16 fixture source). */
function sinePcm(sampleRate = 24000, seconds = 0.2): Buffer {
  const samples = Math.floor(sampleRate * seconds);
  const buf = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 8000);
    buf.writeInt16LE(v, i * 2);
  }
  return buf;
}

/** A real MP3 fixture — one ffmpeg pass (the house audio toolchain). */
async function makeMp3(): Promise<Buffer> {
  const out = path.join(os.tmpdir(), `tf-contract-${Date.now().toString(36)}.mp3`);
  await execFileAsync(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=0.2", "-ar", "24000", "-ac", "1", "-b:a", "48k", out],
    { timeout: 30_000 },
  );
  const buf = fs.readFileSync(out);
  fs.rmSync(out, { force: true });
  return buf;
}

interface Fixture {
  server: http.Server;
  url: string;
  requests: { method: string; url: string; headers: http.IncomingHttpHeaders; body: Buffer }[];
}

function startFixture(
  handler: (req: http.IncomingMessage, res: http.ServerResponse, body: Buffer, fixture: Fixture) => void | Promise<void>,
): Promise<Fixture> {
  return new Promise((resolve) => {
    const requests: Fixture["requests"] = [];
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", async () => {
        const body = Buffer.concat(chunks);
        const fixture: Fixture = { server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, requests };
        requests.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body });
        try {
          await handler(req, res, body, fixture);
        } catch (err) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: String(err) }));
        }
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      resolve({ server, url, requests });
    });
  });
}

async function main() {
  console.log("== Programme V — TTS provider contract battery ==\n");
  const mp3 = await makeMp3();
  ok(mp3.length > 500, "an MP3 fixture rides ffmpeg (the house toolchain)");

  // ------------------------------------------------------------------
  // google-tts — the text:synthesize contract
  // ------------------------------------------------------------------
  console.log("\ngoogle-tts:");
  {
    const fx = await startFixture((req, res, body) => {
      const parsed = JSON.parse(body.toString("utf8")) as {
        input?: { text?: string };
        voice?: { languageCode?: string; name?: string };
        audioConfig?: { audioEncoding?: string; sampleRateHertz?: number; speakingRate?: number };
      };
      if (req.url?.includes("text:synthesize") && parsed.voice?.name === "en-US-Studio-O") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ audioContent: sinePcm().toString("base64") }));
      } else {
        res.writeHead(400);
        res.end(JSON.stringify({ error: { message: "bad request" } }));
      }
    });
    const wav = await ttsSynthesize(
      { input: "Hello from the Google Cloud TTS contract test.", voice: "en-US-Studio-O", speed: 1.1 },
      { provider: "google-tts", baseUrl: `${fx.url}/v1`, apiKey: "test-key", model: "" },
    );
    const req = fx.requests[0];
    ok(isRiffWav(wav), "LINEAR16 base64 → RIFF WAV (studio format)");
    ok(req?.headers["x-goog-api-key"] === "test-key", "the key rides X-goog-api-key (never the URL)");
    ok(req.url === "/v1/text:synthesize", `the endpoint is {base}/text:synthesize (${req.url})`);
    const sent = JSON.parse(req.body.toString("utf8")) as { voice?: { languageCode?: string }; audioConfig?: { sampleRateHertz?: number; speakingRate?: number } };
    ok(sent.voice?.languageCode === "en-US", "languageCode derives from the voice name (en-US)");
    ok(sent.audioConfig?.sampleRateHertz === 24000 && sent.audioConfig?.audioEncoding === "LINEAR16", "LINEAR16 @ 24 kHz requested");
    ok(sent.audioConfig?.speakingRate === 1.1, "the speed multiplier rides speakingRate");
    fx.server.close();
  }

  // ------------------------------------------------------------------
  // azure — the SSML contract (styles = the Director's emotion surface)
  // ------------------------------------------------------------------
  console.log("\nazure:");
  {
    const fx = await startFixture((req, res) => {
      if (req.url?.includes("/cognitiveservices/v1")) {
        res.writeHead(200, { "Content-Type": "audio/x-wav" });
        res.end(pcmToWav(sinePcm(), 24000, 1, 16));
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    const wav = await ttsSynthesize(
      { input: "A calm documentary read.", voice: "en-US-AriaNeural", speed: 0.94, emotion: "warm" },
      { provider: "azure", baseUrl: fx.url, apiKey: "az-key", model: "" },
    );
    ok(isRiffWav(wav), "riff-24khz-16bit-mono-pcm arrives as WAV (no decode pass)");
    const req = fx.requests[0];
    ok(req.headers["ocp-apim-subscription-key"] === "az-key", "the key rides Ocp-Apim-Subscription-Key");
    ok((req.headers["x-microsoft-outputformat"] ?? "").includes("riff-24khz-16bit-mono-pcm"), "the riff PCM output format is requested");
    const ssml = req.body.toString("utf8");
    ok(/<voice name=['"]en-US-AriaNeural['"]>/.test(ssml), "the voice name rides the SSML");
    ok(ssml.includes('rate="-6%"'), `the speed rides prosody rate (0.94 → -6%): ${ssml.match(/rate="[^"]+"/)?.[0]}`);
    ok(ssml.includes('style="friendly"'), "the house emotion maps to the azure style (warm → friendly)");
    fx.server.close();
  }
  {
    // The YOUR-REGION refusal — an unconfigured default must fail READABLY.
    let refused = "";
    try {
      await ttsSynthesize(
        { input: "x", voice: "en-US-AriaNeural", speed: 1 },
        { provider: "azure", baseUrl: "", apiKey: "", model: "" },
      );
    } catch (err) {
      refused = err instanceof Error ? err.message : String(err);
    }
    ok(/YOUR-REGION/.test(refused), "the placeholder region refuses with an actionable message");
  }

  // ------------------------------------------------------------------
  // cloudflare — Workers AI /ai/run/{model}; MP3 → studio WAV
  // ------------------------------------------------------------------
  console.log("\ncloudflare:");
  {
    const fx = await startFixture((req, res, body) => {
      if (req.url?.includes("/ai/run/@cf/deepgram/aura-1")) {
        const parsed = JSON.parse(body.toString("utf8")) as { text?: string; voice?: string };
        if (parsed.text && parsed.text !== "x" && parsed.voice === "angus") {
          res.writeHead(200, { "Content-Type": "audio/mpeg" });
          res.end(mp3);
          return;
        }
        // The error-envelope contract: Workers AI answers JSON on refusals —
        // a JSON body can never be MP3, so the adapter must refuse READABLY.
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ errors: [{ message: "voice not found" }] }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    const wav = await ttsSynthesize(
      { input: "Workers AI contract test.", voice: "angus", speed: 1 },
      { provider: "cloudflare", baseUrl: `${fx.url}/client/v4/accounts/ACC`, apiKey: "cf-token", model: "@cf/deepgram/aura-1" },
    );
    ok(isRiffWav(wav), "MP3 arrives → ffmpeg decodes to the studio WAV");
    const req = fx.requests[0];
    ok(req.headers.authorization === "Bearer cf-token", "the token rides Bearer");
    ok(req.url === "/client/v4/accounts/ACC/ai/run/@cf/deepgram/aura-1", `the run URL carries the model (${req.url})`);
    const sent = JSON.parse(req.body.toString("utf8")) as { text?: string; voice?: string };
    ok(sent.voice === "angus" && typeof sent.text === "string", "the body is {text, voice}");

    const errBefore = failed;
    let envelopeError = "";
    try {
      await ttsSynthesize(
        { input: "x", voice: "angus", speed: 1 },
        { provider: "cloudflare", baseUrl: `${fx.url}/client/v4/accounts/ACC`, apiKey: "cf-token", model: "@cf/deepgram/aura-1" },
      );
    } catch (err) {
      envelopeError = err instanceof Error ? err.message : String(err);
    }
    ok(envelopeError.includes("voice not found"), `a JSON error envelope → a readable error ("${envelopeError.slice(0, 60)}…")`);
    void errBefore;
    fx.server.close();
  }
  {
    let refused = "";
    try {
      await ttsSynthesize({ input: "x", voice: "angus", speed: 1 }, { provider: "cloudflare", baseUrl: "", apiKey: "", model: "" });
    } catch (err) {
      refused = err instanceof Error ? err.message : String(err);
    }
    ok(/YOUR_ACCOUNT_ID/.test(refused), "the placeholder account id refuses with an actionable message");
  }

  // ------------------------------------------------------------------
  // qwen3 — DashScope multimodal-generation → audio URL → fetch
  // ------------------------------------------------------------------
  console.log("\nqwen3:");
  {
    let audioUrl = "";
    const fx = await startFixture((req, res, body) => {
      if (req.url?.includes("multimodal-generation/generation")) {
        const parsed = JSON.parse(body.toString("utf8")) as { model?: string; input?: { text?: string; voice?: string } };
        if (parsed.model === "qwen3-tts-flash" && parsed.input?.voice === "Cherry") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ output: { audio: { url: audioUrl, expires_at: 1 } } }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ code: "InvalidParameter", message: "unknown voice" }));
        return;
      }
      if (req.url === "/audio.wav") {
        res.writeHead(200, { "Content-Type": "audio/wav" });
        res.end(pcmToWav(sinePcm(), 24000, 1, 16));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    audioUrl = `${fx.url}/audio.wav`;
    const wav = await ttsSynthesize(
      { input: "Qwen contract test.", voice: "Cherry", speed: 1 },
      { provider: "qwen3", baseUrl: `${fx.url}/api/v1`, apiKey: "dash-key", model: "qwen3-tts-flash" },
    );
    ok(isRiffWav(wav), "the returned OSS audio URL is fetched and rides as WAV");
    const req = fx.requests[0];
    ok(req.headers.authorization === "Bearer dash-key", "the DashScope key rides Bearer");
    const sent = JSON.parse(req.body.toString("utf8")) as { model?: string; input?: { voice?: string; text?: string } };
    ok(sent.model === "qwen3-tts-flash" && sent.input?.voice === "Cherry", "the body is {model, input {text, voice}}");
    fx.server.close();
  }

  // ------------------------------------------------------------------
  // edge — the Read-Aloud WebSocket lane
  // ------------------------------------------------------------------
  console.log("\nedge:");
  {
    const gec = edgeSecMsGec(1_700_000_000_000);
    ok(/^[0-9A-F]{64}$/.test(gec), `Sec-MS-GEC is a 64-hex uppercase token (${gec.slice(0, 12)}…)`);
    ok(gec === edgeSecMsGec(1_700_000_000_000 + 60_000), "the 5-minute bucket absorbs clock skew (same bucket → same token)");
    ok(edgeSecMsGec(1_700_000_000_000) !== edgeSecMsGec(1_700_000_400_000), "a different bucket mints a different token");

    const { WebSocketServer } = await import("ws");
    let sawSsml = "";
    let sawConfig = false;
    const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 }, () => {
      const addr = wss.address() as { port: number };
      void (async () => {
        try {
          const wav = await ttsSynthesize(
            { input: "Edge contract test.", voice: "en-US-AriaNeural", speed: 1 },
            { provider: "edge", baseUrl: `ws://127.0.0.1:${addr.port}`, apiKey: "", model: "" },
          );
          ok(isRiffWav(wav), "Path:Audio MP3 frames → ffmpeg decodes to the studio WAV");
          ok(sawConfig, "speech.config rode first");
          ok(sawSsml.includes("<voice name='en-US-AriaNeural'>"), "the SSML carries the voice name");
          ok(sawSsml.includes('rate="+0%"'), "the prosody rate rides the SSML");
        } catch (err) {
          ok(false, `edge lane failed: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
          wss.close();
        }
      })();
    });
    wss.on("connection", (socket) => {
      socket.on("message", (data: Buffer, isBinary: boolean) => {
        if (isBinary) return;
        const text = data.toString("utf8");
        if (text.includes("Path:speech.config")) {
          sawConfig = true;
          return;
        }
        if (text.includes("Path:ssml")) {
          sawSsml = text.split("\r\n\r\n")[1] ?? "";
          // Serve one audio frame then turn.end — the Edge shape.
          const header = Buffer.from(
            "X-RequestId:contract\r\nContent-Type:audio/mpeg\r\nPath:Audio\r\n\r\n",
            "utf8",
          );
          const frame = Buffer.alloc(2 + header.length + mp3.length);
          frame.writeUInt16BE(header.length, 0);
          header.copy(frame, 2);
          mp3.copy(frame, 2 + header.length);
          socket.send(frame, { binary: true });
          socket.send("X-Timestamp:now\r\nPath:turn.end\r\n\r\n");
        }
      });
    });
    await new Promise<void>((resolve) => wss.on("close", resolve));
  }
  {
    // The private-destination law: 10.0.0.5 is NOT on the pinned allowlist.
    let refused = "";
    try {
      await ttsSynthesize(
        { input: "x", voice: "en-US-AriaNeural", speed: 1 },
        { provider: "edge", baseUrl: "http://10.0.0.5:9999", apiKey: "", model: "" },
      );
    } catch (err) {
      refused = err instanceof Error ? err.message : String(err);
    }
    ok(/private address/.test(refused), `a private WS destination refuses under the operator policy ("${refused.slice(0, 60)}…")`);
  }

  // ------------------------------------------------------------------
  // piper — the OpenAI-compatible lane's identity law
  // ------------------------------------------------------------------
  console.log("\npiper:");
  {
    ok(sanitizeVoice("piper", "en_US-amy-medium") === "en_US-amy-medium", "the server's voice ids pass VERBATIM (the server owns the catalog)");
    ok(voiceCatalog("piper").length === 0, "piper ships NO invented static catalog (the zai fallthrough never shows studio voices)");
  }

  // ------------------------------------------------------------------
  // Catalog + registry + priors + tier pins
  // ------------------------------------------------------------------
  console.log("\ncatalogs & registry:");
  {
    for (const [name, catalog] of [
      ["edge", EDGE_VOICES],
      ["azure", AZURE_STATIC_VOICES],
      ["google-tts", GOOGLE_TTS_VOICES],
      ["qwen3", QWEN_VOICES],
      ["cloudflare", CLOUDFLARE_VOICES],
    ] as const) {
      ok(catalog.length > 0, `${name}: the static catalog carries documented ids (${catalog.length})`);
      ok(catalog.every((v) => v.id && v.label), `${name}: every row carries id + label`);
    }
    ok(sanitizeVoice("edge", "definitely-not-a-voice") === EDGE_VOICES[0].id, "an unknown edge voice lands on the catalog's first DOCUMENTED voice");
    ok(voiceCatalog("edge").some((v) => v.id.startsWith("en-NG-")), "Nigerian English is first-class in the edge catalog (S174's law)");
    ok(TTS_PROVIDERS.some((p) => p.id === "piper") && TTS_PROVIDERS.some((p) => p.id === "edge"), "the registry carries the Programme V rows");
    ok(priorsComplete(), "the priors lockstep: every registry provider (V rows included) has a priors row");
    const all = TTS_PROVIDERS.map((p) => p.id);
    ok(
      all.every((id) =>
        (VOICE_TIERS.zero as readonly string[]).includes(id) ||
        (VOICE_TIERS.freetier as readonly string[]).includes(id) ||
        (VOICE_TIERS.paid as readonly string[]).includes(id),
      ),
      "every registry provider rides a router tier",
    );
    ok((VOICE_TIERS.zero as readonly string[]).includes("piper") && (VOICE_TIERS.freetier as readonly string[]).includes("edge"), "piper is zero-cost, edge is free-tier");
  }

  // ------------------------------------------------------------------
  console.log("\n──────────────────────────────");
  console.log(`  ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.log("\nFailures:");
    for (const f of failures) console.log(`  ✗ ${f}`);
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("battery crashed:", err);
  process.exit(1);
});
