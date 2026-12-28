"use client";

import type { TransitionStyle } from "@/lib/ibismuh/transitions";
import type { StoryTransitionPreviewDTO } from "@/lib/ibismuh/story-transition-preview-contract";

// api-client.ts — THE single place every studio fetch goes through.
//
// Typed helpers over the /api/projects surface with one error shape:
// non-ok responses are parsed as { error, detail? } and thrown as
// ApiClientError so UI code can toast `title=error, description=detail`
// without re-parsing anywhere else.

import type {
  AssetDTO,
  CreateProjectBody,
  JobDTO,
  PlanRevisionDTO,
  ProjectState,
  ProjectSummary,
  QcDTO,
  RenderActionBody,
  UpdateProjectBody,
} from "@/lib/ibismuh/api-dto";
import type { AudioReceipt } from "@/lib/ibismuh/audio-receipt";
import type { StudioMusicControls, StudioMusicState } from "@/lib/ibismuh/studio-music-contract";
import type { StudioStorySoundControls, StudioStorySoundState } from "@/lib/ibismuh/studio-sound-contract";
import type { StudioRenderStatus } from "@/lib/ibismuh/studio-render-status";

export class ApiClientError extends Error {
  status: number;
  detail?: string;
  retryAfterMs?: number;
  constructor(message: string, status: number, detail?: string, retryAfterMs?: number) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.detail = detail;
    this.retryAfterMs = retryAfterMs;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: init?.body ? { "Content-Type": "application/json", ...(init?.headers ?? {}) } : init?.headers,
    });
  } catch (err) {
    throw new ApiClientError(
      err instanceof Error ? `Network error: ${err.message}` : "Network error — the studio API did not answer",
      0,
    );
  }
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let detail: string | undefined;
    try {
      const parsed = (await res.json()) as { error?: string; detail?: string };
      if (parsed?.error) message = parsed.error;
      if (parsed?.detail) detail = parsed.detail;
    } catch {
      // non-JSON error body — keep the status-line message
    }
    const retryAfter = res.headers.get("Retry-After");
    const delay = retryAfter != null ? (/^\d+(?:\.\d+)?$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now()) : undefined;
    throw new ApiClientError(message, res.status, detail, delay !== undefined && Number.isFinite(delay) ? Math.max(0, delay) : undefined);
  }
  return (await res.json()) as T;
}

function jsonBody(body: unknown): RequestInit {
  return { method: "POST", body: JSON.stringify(body) };
}

// ---------- projects ----------

/** GET /api/projects — the route returns the bare array; tolerate a
 *  { projects: [...] } wrapper too so either contract shape works. */
export async function listProjects(): Promise<ProjectSummary[]> {
  const data = await request<ProjectSummary[] | { projects: ProjectSummary[] }>("/api/projects");
  return Array.isArray(data) ? data : data.projects;
}

export async function getProject(id: string): Promise<ProjectState> {
  return request<ProjectState>(`/api/projects/${id}`);
}

/** Dedicated authenticated scalar status poll; never cache media/project plans. */
export async function getStudioRenderStatus(id: string, signal?: AbortSignal): Promise<StudioRenderStatus> {
  return request(`/api/projects/${encodeURIComponent(id)}/render-status`, { signal, cache: "no-store", credentials: "same-origin" });
}

export async function createProject(body: CreateProjectBody): Promise<ProjectState> {
  return request<ProjectState>("/api/projects", jsonBody(body));
}

export async function updateProject(id: string, body: UpdateProjectBody): Promise<ProjectState> {
  return request<ProjectState>(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

// ---------- pipeline actions ----------

export async function compilePlan(id: string): Promise<{ planRevision: PlanRevisionDTO }> {
  return request<{ planRevision: PlanRevisionDTO }>(`/api/projects/${id}/plan`, { method: "POST" });
}

export async function generateAssets(id: string): Promise<{ assets: AssetDTO[]; planRevision: PlanRevisionDTO | null }> {
  return request<{ assets: AssetDTO[]; planRevision: PlanRevisionDTO | null }>(`/api/projects/${id}/assets`, {
    method: "POST",
  });
}

export async function generateNarration(
  id: string,
): Promise<{ audioReceipt: AudioReceipt; planRevision: PlanRevisionDTO | null; narrationAssetId: string | null }> {
  return request<{ audioReceipt: AudioReceipt; planRevision: PlanRevisionDTO | null; narrationAssetId: string | null }>(
    `/api/projects/${id}/narration`,
    { method: "POST" },
  );
}

export async function renderAction(id: string, body: RenderActionBody): Promise<{ job: JobDTO }> {
  return request<{ job: JobDTO }>(`/api/projects/${id}/render`, jsonBody(body));
}

export async function runQc(id: string): Promise<QcDTO> {
  return request<QcDTO>(`/api/projects/${id}/qc`, { method: "POST" });
}

export interface RepairResponse {
  planRevision: PlanRevisionDTO;
  changedScene: string | null;
  affectedAssets: string[];
  invalidatedStages: string[];
}

export async function repairProject(id: string, body: { op: string; sceneRef?: string; instruction: string } | {
  op: "scene-transition"; sceneRef: string; expectedPlanRevisionId: string; expectedPlanFingerprint: string;
  transition: { style: TransitionStyle; durationMs: number };
  resetLegacyBoundaries?: true;
}): Promise<RepairResponse> {
  return request<RepairResponse>(`/api/projects/${id}/repair`, jsonBody(body));
}

// ---------- explicit verified Story Smart Motion ----------
export async function setStoryMotion(id: string, body: {
  sceneRef: string;
  expectedPlanRevisionId: string;
  expectedPlanFingerprint: string;
  action: "set";
  settings: import("@/lib/ibismuh/motion").MotionSettings;
} | {
  sceneRef: string;
  expectedPlanRevisionId: string;
  expectedPlanFingerprint: string;
  action: "reset";
}): Promise<RepairResponse> {
  return request<RepairResponse>(`/api/projects/${encodeURIComponent(id)}/story-motion`, jsonBody(body));
}

// ---------- exports (downloads) ----------

async function download(path: string, fallbackName: string): Promise<void> {
  const res = await fetch(path);
  if (!res.ok) {
    let message = `Export failed (${res.status})`;
    let detail: string | undefined;
    try {
      const parsed = (await res.json()) as { error?: string; detail?: string };
      if (parsed?.error) message = parsed.error;
      if (parsed?.detail) detail = parsed.detail;
    } catch {
      // keep default message
    }
    throw new ApiClientError(message, res.status, detail);
  }
  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const name = match?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

export function exportManifest(id: string): Promise<void> {
  return download(`/api/projects/${id}/export`, `ibismuh-${id}-manifest.json`);
}

export function exportSrt(id: string): Promise<void> {
  return download(`/api/projects/${id}/export?part=srt`, `ibismuh-${id}.srt`);
}

// ---------- assets ----------

export function assetUrl(assetId: string): string {
  return `/api/assets/${assetId}`;
}

export interface StoryAssetCandidateDTO { asset: { id: string; kind?: "image" | "video"; durationMs?: number; checksum?: string }; score: number; reasons: string[]; previewUrl?: string }
export interface StoryAssetReviewDTO { sceneId: string; narration: string; match: { status: "matched" | "no-match"; reason: string; candidates: StoryAssetCandidateDTO[] }; selection: { assetId: string | null; status: string; reason: string } }
export async function getStoryAssetReviews(id: string): Promise<{ scenes: StoryAssetReviewDTO[]; contentPolicy: string }> { return request(`/api/projects/${id}/story-assets`); }
export async function decideStoryAsset(id: string, body: { sceneId: string; assetId?: string | null; action: "select" | "replace" | "approve" | "decline"; reason?: string }): Promise<unknown> { return request(`/api/projects/${id}/story-assets`, jsonBody(body)); }

// ---------- genuine saved Story boundary preview ----------
export async function getStoryTransitionPreview(id:string,sceneRef:string,signal?:AbortSignal):Promise<{preview:StoryTransitionPreviewDTO|null}> {
  return request(`/api/projects/${encodeURIComponent(id)}/transition-preview?sceneRef=${encodeURIComponent(sceneRef)}`,{signal,cache:"no-store",credentials:"same-origin"});
}
export async function requestStoryTransitionPreview(id:string,sceneRef:string,planRevisionId:string,planFingerprint:string):Promise<{preview:StoryTransitionPreviewDTO}> {
  return request(`/api/projects/${encodeURIComponent(id)}/transition-preview`,jsonBody({action:"request",sceneRef,expectedPlanRevisionId:planRevisionId,expectedPlanFingerprint:planFingerprint}));
}
export async function cancelStoryTransitionPreview(id:string,previewId:string):Promise<{preview:StoryTransitionPreviewDTO|null}> {
  return request(`/api/projects/${encodeURIComponent(id)}/transition-preview`,jsonBody({action:"cancel",previewId}));
}

// ---------- explicitly approved Story background audio ----------
export async function getStudioMusic(id: string, signal?: AbortSignal): Promise<StudioMusicState> {
  return request(`/api/projects/${encodeURIComponent(id)}/music`, { signal, cache: "no-store" });
}

export async function approveStudioMusic(id: string, controls: StudioMusicControls): Promise<StudioMusicState> {
  return request(`/api/projects/${encodeURIComponent(id)}/music`, { method: "PUT", body: JSON.stringify(controls) });
}

/** Audition only the saved approval. The server renders a bounded window of
 * the exact final normalized mix and attests the approval fingerprint. */
export async function auditionStudioMusic(id: string, fingerprint: string, signal: AbortSignal, startSec = 0): Promise<Blob> {
  const response = await fetch(`/api/projects/${encodeURIComponent(id)}/music/preview?startSec=${encodeURIComponent(startSec)}`, { signal, cache: "no-store", credentials: "same-origin" });
  if (!response.ok) {
    const error = await response.json().catch(() => null) as { error?: string; detail?: string } | null;
    throw new ApiClientError(error?.error ?? `Music audition failed (${response.status})`, response.status, error?.detail);
  }
  if (!response.headers.get("Content-Type")?.toLowerCase().startsWith("audio/wav") || response.headers.get("X-Music-Mix-Fingerprint") !== fingerprint) {
    throw new ApiClientError("Music approval changed while preparing the audition. Reload and try again.", 409);
  }
  const bytes = await response.blob();
  if (!bytes.size || bytes.size > 8 * 1024 * 1024) throw new ApiClientError("Invalid music audition audio", 502);
  return bytes;
}

// Native scene ambience. Save is the explicit user authorization; audition
// reads only the exact saved sound AND music approval fingerprints.
export async function getStudioStorySound(id: string, signal?: AbortSignal): Promise<StudioStorySoundState> {
  return request(`/api/projects/${encodeURIComponent(id)}/story-sound`, { signal, cache: "no-store" });
}
export async function approveStudioStorySound(id: string, controls: StudioStorySoundControls): Promise<StudioStorySoundState> {
  return request(`/api/projects/${encodeURIComponent(id)}/story-sound`, jsonBody(controls));
}
export async function auditionStudioStorySound(id: string, soundFingerprint: string, musicFingerprint: string | null, startSample: number, signal: AbortSignal): Promise<Blob> {
  const params = new URLSearchParams({soundFingerprint, musicFingerprint: musicFingerprint ?? "", startSample: String(startSample)});
  const response = await fetch(`/api/projects/${encodeURIComponent(id)}/story-sound/preview?${params}`, {signal, cache:"no-store",credentials:"same-origin"});
  if (!response.ok) {
    const error = await response.json().catch(() => null) as {error?:string;detail?:string}|null;
    throw new ApiClientError(error?.error ?? `Sound audition failed (${response.status})`, response.status, error?.detail);
  }
  if (!response.headers.get("Content-Type")?.startsWith("audio/wav") || response.headers.get("X-Sound-Mix-Fingerprint") !== soundFingerprint ||
      (response.headers.get("X-Music-Mix-Fingerprint") ?? "") !== (musicFingerprint ?? "")) {
    throw new ApiClientError("The audio approvals changed. Reload before auditioning.",409);
  }
  const bytes = await response.blob();
  if (!bytes.size || bytes.size > 8*1024*1024) throw new ApiClientError("Invalid sound audition audio",502);
  return bytes;
}
