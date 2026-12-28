"use client";

// studio-store.ts — the tiny cross-component transport store.
//
// The preview player owns the clock; the timeline strip, scene rail, QC
// panel, and lane workspaces all need to READ it (playhead) and sometimes
// WRITE it (seek). Lifting that through studio-app props would re-render
// the whole shell at playhead framerate — a zustand store lets only the
// playhead subscribers tick.

import { create } from "zustand";
import type { StoryTransitionPreviewDTO } from "@/lib/ibismuh/story-transition-preview-contract";

interface SeekRequest {
  ms: number;
  nonce: number;
  /** When set, the seek also selects this scene in the lane editor. */
  sceneRef?: string;
}

interface StudioTransportState {
  /** Playhead time in ms (throttled ~10fps updates from the player). */
  timeMs: number;
  setTimeMs: (ms: number) => void;

  /** Seek requests consumed by the preview player (nonce breaks identity). */
  seek: SeekRequest | null;
  requestSeek: (ms: number, sceneRef?: string) => void;
  clearSeek: () => void;

  /** The selected scene/beat ref (scene rail, QC checks, lane editor). */
  selectedSceneRef: string | null;
  setSelectedSceneRef: (ref: string | null) => void;

  /** Monotonic counter the QC panel bumps to ask the player for a WebM capture. */
  captureRequest: number;
  requestCapture: () => void;

  // Only verified ready media for the current immutable revision/scene.
  transitionPreviews: Record<string,StoryTransitionPreviewDTO>;
  setTransitionPreview: (key:string, preview:StoryTransitionPreviewDTO|null) => void;
  clearOtherTransitionPreviews: (prefix:string) => void;
  clearProjectTransitionPreviews: (projectId:string) => void;
}

export const useStudioTransport = create<StudioTransportState>((set) => ({
  timeMs: 0,
  setTimeMs: (ms) => set({ timeMs: ms }),

  seek: null,
  requestSeek: (ms, sceneRef) =>
    set((s) => ({ seek: { ms, nonce: (s.seek?.nonce ?? 0) + 1, sceneRef } })),
  clearSeek: () => set({ seek: null }),

  selectedSceneRef: null,
  setSelectedSceneRef: (ref) => set({ selectedSceneRef: ref }),

  transitionPreviews:{},
  setTransitionPreview:(key,preview)=>set(s=>{
    const next={...s.transitionPreviews};
    if(preview?.status==="ready"&&preview.artifactUrl)next[key]=preview;else delete next[key];
    return{transitionPreviews:next};
  }),
  clearOtherTransitionPreviews:prefix=>set(s=>({transitionPreviews:Object.fromEntries(Object.entries(s.transitionPreviews).filter(([key])=>key.startsWith(prefix)))})),
  clearProjectTransitionPreviews:projectId=>set(s=>({transitionPreviews:Object.fromEntries(Object.entries(s.transitionPreviews).filter(([key])=>!key.startsWith(`${projectId}:`)))})),
  captureRequest: 0,
  requestCapture: () => set((s) => ({ captureRequest: s.captureRequest + 1 })),
}));
