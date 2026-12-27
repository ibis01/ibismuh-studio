// AU-01: shared, explicit approved background-audio contract. Never auto pin.
export type StudioDuckIntensity = "off" | "subtle" | "standard" | "strong";
export type StudioMusicControls = {
    mode: "off" | "track";
    trackId: string | null;
    volume: number;
    fadeInSec: number;
    fadeOutSec: number;
    duckIntensity: StudioDuckIntensity;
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
};
export const STUDIO_MUSIC_OFF: StudioMusicSelection = Object.freeze({ mode: "off", trackId: null, volume: 0.25, fadeInSec: 1.5, fadeOutSec: 2.5, duckIntensity: "standard", fingerprint: null });
