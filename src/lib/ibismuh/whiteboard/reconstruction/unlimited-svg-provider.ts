// Unlimited-SVG reconstruction lane — the FIRST PROVIDER BACKEND
// (master prompt §6.1 unlimited-svg-provider.ts).
//
// THE DEPLOYMENT BOUNDARY (master prompt §3.7/§3.8, non-negotiable 7/8):
// this adapter NEVER loads model weights, NEVER runs inference, and NEVER
// imports GPU machinery. It is a thin HTTP client to an EXTERNAL, OPTIONAL
// inference worker (the Phase 7 deployment — Transformers or vLLM serving
// `baidu/Unlimited-SVG`, per the published inference recipes). Only the
// queue handler invokes `reconstruct()` (worker process); the web route
// uses only the config pre-flight (`resolveReconstructionProvider`), which
// reads configuration and never performs inference.
//
// Availability law: the provider exists only when
// IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT is configured. Unconfigured ⇒
// resolveReconstructionProvider() returns null ⇒ new reconstruction jobs
// fail clearly. NOTHING ELSE changes: approved assets are ordinary library
// assets and keep rendering (master prompt §3.9, gate 3).
//
// Cache-key law (Phase 7 contract, documented): worker-side caches MUST key
// on {sourceHash, modelRevision, inference settings, preprocessing version,
// normalizerVersion} — all five (master prompt §11). The adapter forwards
// the source hash so the worker can honor that law.
import { createHash } from "node:crypto";
import {
  ProviderUnavailableError,
  RECONSTRUCTION_MODEL_ID,
  RECONSTRUCTION_PREPROCESS,
  WB_RECON_RAW_MAX_BYTES,
  type ProviderCapabilities,
  type ReconstructionInput,
  type ReconstructionOptions,
  type ReconstructionResult,
  type SvgReconstructionProvider,
} from "./contract";

export interface ReconstructionEndpointConfig {
  baseUrl: string;
  token?: string;
  timeoutMs: number;
}

/** The worker endpoint contract (Phase 7 seam):
 *   POST {baseUrl}/v1/reconstruct
 *        { imageBase64, mime, sourceSha256, temperature?, maxTokens?, modelRevision? }
 *   200 → { svgText, modelRevision?, tokenCount?, latencyMs?, peakVramMb? }
 *   4xx/5xx → { error } (readable)
 * The worker owns warm loading, bounded concurrency, VRAM monitoring and
 * its own cache — this client only speaks the request/response shape. */
export function readReconstructionEndpoint(): ReconstructionEndpointConfig | null {
  const baseUrl = process.env.IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT?.trim();
  if (!baseUrl) return null;
  const token = process.env.IBISMUH_STUDIO_RECONSTRUCTION_TOKEN?.trim() || undefined;
  const timeoutMs = Number(process.env.IBISMUH_STUDIO_RECONSTRUCTION_TIMEOUT_MS ?? 600_000);
  return { baseUrl: baseUrl.replace(/\/+$/, ""), token, timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 600_000 };
}

/** The provider seam resolver — the ONE place the lane asks for a backend.
 *  Returns null (NOT a throw) when unconfigured: availability is a config
 *  fact the caller renders honestly. */
export function resolveReconstructionProvider(): SvgReconstructionProvider | null {
  const cfg = readReconstructionEndpoint();
  return cfg ? createUnlimitedSvgProvider(cfg) : null;
}

export function createUnlimitedSvgProvider(cfg: ReconstructionEndpointConfig): SvgReconstructionProvider {
  const id = "unlimited-svg";
  return {
    id,
    async capabilities(): Promise<ProviderCapabilities> {
      return {
        id,
        model: RECONSTRUCTION_MODEL_ID,
        preprocess: {
          longEdge: RECONSTRUCTION_PREPROCESS.longEdge,
          alphaPolicy: "composited-white",
          padBackground: RECONSTRUCTION_PREPROCESS.padBackground,
        },
        maxInputBytes: 8 * 1024 * 1024,
        maxOutputBytes: WB_RECON_RAW_MAX_BYTES,
        available: true,
      };
    },
    async reconstruct(input: ReconstructionInput, options: ReconstructionOptions): Promise<ReconstructionResult> {
      const started = Date.now();
      const sourceSha256 = createHash("sha256").update(input.image).digest("hex");
      let res: Response;
      try {
        res = await fetch(`${cfg.baseUrl}/v1/reconstruct`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(cfg.token ? { authorization: `Bearer ${cfg.token}` } : {}),
          },
          body: JSON.stringify({
            imageBase64: input.image.toString("base64"),
            mime: input.mime,
            sourceSha256,
            temperature: options.temperature,
            maxTokens: options.maxTokens,
            modelRevision: options.modelRevision,
          }),
          signal: AbortSignal.timeout(cfg.timeoutMs),
        });
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new ProviderUnavailableError(`the reconstruction worker could not be reached — ${reason}`);
      }
      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 300);
        throw new ProviderUnavailableError(
          `the reconstruction worker refused the job (HTTP ${res.status})${detail ? ` — ${detail}` : ""}`
        );
      }
      // The response cap mirrors the raw-output law: a worker reply beyond
      // the raw wall is refused, not truncated (fail-closed, §7.3).
      const text = await res.text();
      if (Buffer.byteLength(text, "utf8") > WB_RECON_RAW_MAX_BYTES) {
        throw new ProviderUnavailableError("the reconstruction worker's response exceeds the raw-output wall");
      }
      let payload: {
        svgText?: string;
        modelRevision?: string;
        tokenCount?: number;
        latencyMs?: number;
        peakVramMb?: number;
        error?: string;
      };
      try {
        payload = JSON.parse(text) as typeof payload;
      } catch {
        throw new ProviderUnavailableError("the reconstruction worker returned a malformed response");
      }
      if (payload.error || typeof payload.svgText !== "string" || payload.svgText.length === 0) {
        return {
          svgText: null,
          receipt: {
            providerId: id,
            model: RECONSTRUCTION_MODEL_ID,
            modelRevision: payload.modelRevision ?? options.modelRevision,
            temperature: options.temperature,
            maxTokens: options.maxTokens,
            preprocessing: {
              inputWidth: 0,
              inputHeight: 0,
              paddedSize: RECONSTRUCTION_PREPROCESS.longEdge,
              alphaPolicy: "composited-white",
            },
            rawOutputHash: createHash("sha256").update("").digest("hex"),
            rawBytes: 0,
            tokenCount: payload.tokenCount,
            latencyMs: payload.latencyMs ?? Date.now() - started,
            peakVramMb: payload.peakVramMb,
            implementation: "external-worker",
            completedAt: new Date().toISOString(),
          },
          error: payload.error ?? "the worker produced no SVG output",
        };
      }
      const receipt = {
        providerId: id,
        model: RECONSTRUCTION_MODEL_ID,
        modelRevision: payload.modelRevision ?? options.modelRevision,
        temperature: options.temperature,
        maxTokens: options.maxTokens,
        preprocessing: {
          inputWidth: 0,
          inputHeight: 0,
          paddedSize: RECONSTRUCTION_PREPROCESS.longEdge,
          alphaPolicy: "composited-white" as const,
        },
        rawOutputHash: createHash("sha256").update(payload.svgText).digest("hex"),
        rawBytes: Buffer.byteLength(payload.svgText, "utf8"),
        tokenCount: payload.tokenCount,
        latencyMs: payload.latencyMs ?? Date.now() - started,
        peakVramMb: payload.peakVramMb,
        implementation: "external-worker" as const,
        completedAt: new Date().toISOString(),
      };
      return { svgText: payload.svgText, receipt };
    },
  };
}
