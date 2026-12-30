// AU-01: shared, explicit approved background-audio contract. Never auto pin.
export const SPEECH_FIRST_MIX_RECIPE = "speech-first-v1" as const;
export type StudioMixRecipe = typeof SPEECH_FIRST_MIX_RECIPE;
export type StudioDuckIntensity = "off" | "subtle" | "standard" | "strong";
export type StudioMusicCue = {
    firstBeatId: string;
    trackId: string;
    volume: number;
    mood: string;
    energy: "low" | "medium" | "high";
};
export type StudioMusicRegion = { beatId: string; label: string; startSample: number; endSample: number };
export type StudioMusicControls = {
    mode: "off" | "track" | "cues";
    cues?: StudioMusicCue[];
    trackId: string | null;
    volume: number;
    fadeInSec: number;
    fadeOutSec: number;
    duckIntensity: StudioDuckIntensity;
    /** Explicit Story single-bed opt-in; absence retains legacy exact behavior. */
    mixRecipe?: StudioMixRecipe;
};
export type StudioMusicSelection = StudioMusicControls & {
    fingerprint: string | null;
};
export type StudioMusicTrack = {
    id: string;
    name: string;
    moods: string[];
    genre: string | null;
    durationSec: number;
    licenseType: string;
    attributionText: string | null;
    previewUrl: string;
    reasons: string[];
};
export type StudioMusicState = {
    selection: StudioMusicSelection;
    tracks: StudioMusicTrack[];
    narrationReady: boolean;
    policyAllowsMusic: boolean;
    stale: boolean;
    regions: StudioMusicRegion[];
};
export const STUDIO_MUSIC_OFF: StudioMusicSelection = Object.freeze({ mode: "off", trackId: null, volume: 0.25, fadeInSec: 1.5, fadeOutSec: 2.5, duckIntensity: "standard", fingerprint: null });
