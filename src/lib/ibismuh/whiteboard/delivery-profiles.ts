// delivery-profiles.ts — F-contract: the NAMED DELIVERY PROFILES (the
// milestone plan's §F) and the ffprobe conformance screen the release gate
// rides.
//
// The law: NO ONE UNIVERSAL TARGET. Each profile declares its own raster
// dimensions, display aspect, FPS policy, codec/profile/pixel format,
// audio shape, loudness target + true-peak ceiling + pass window, caption
// requirements, safe-area band, and QC severity. The house −16 LUFS mix
// stays the whiteboard engine's own contract; a profile that ships louder
// (the social placements) declares its own target and the release gate
// measures against THE PROFILE'S window — never a silent global.
//
// PURE + deterministic. No process surface here (the gate script owns the
// ffprobe invocation and feeds the JSON in).

/** The closed profile roster. */
export type DeliveryProfileId = "web-1080p" | "square-social" | "portrait-social";

export interface WhiteboardDeliveryProfile {
  id: DeliveryProfileId;
  label: string;
  aspect: "16:9" | "1:1" | "9:16";
  width: number;
  height: number;
  /** The FPS values the profile admits (the export clock is authoritative
   *  as frameIndex / rational FPS — the profile bounds which rationals). */
  fps: readonly number[];
  video: {
    codec: "h264";
    /** The expected codec profile string (ffprobe reports e.g. "High"). */
    profileName: string;
    pixelFormat: "yuv420p";
    crf: number;
    preset: string;
  };
  audio: {
    codec: "aac";
    sampleRateHz: number;
    channels: number;
    channelLayout: "stereo";
    bitrateKbps: number;
    /** THIS PROFILE's loudness target (LUFS) — deliberately not universal. */
    integratedLUFS: number;
    /** THIS PROFILE's true-peak ceiling (dBTP). */
    truePeakDBTP: number;
    /** The loudness-range warning bound (LU). */
    lraWarn: number;
    /** The integrated-loudness PASS WINDOW around the target. */
    lufsWindow: readonly [number, number];
  };
  captions: { required: boolean; formats: readonly ("srt" | "vtt")[] };
  safeArea: { bandFraction: number };
}

export const DELIVERY_PROFILE_IDS: readonly DeliveryProfileId[] = [
  "web-1080p",
  "square-social",
  "portrait-social",
];

/** The HOUSE target — named as a profile, not a hidden global (the plan's
 *  §E/§F law: the existing −16 LUFS engine contract IS web-1080p's). */
export const DELIVERY_PROFILES: Record<DeliveryProfileId, WhiteboardDeliveryProfile> = {
  "web-1080p": {
    id: "web-1080p",
    label: "Web 1080p landscape (the house target)",
    aspect: "16:9",
    width: 1920,
    height: 1080,
    fps: [24, 30],
    video: { codec: "h264", profileName: "High", pixelFormat: "yuv420p", crf: 19, preset: "veryfast" },
    audio: {
      codec: "aac", sampleRateHz: 48000, channels: 2, channelLayout: "stereo", bitrateKbps: 160,
      integratedLUFS: -16, truePeakDBTP: -1.0, lraWarn: 18, lufsWindow: [-19.5, -13.0],
    },
    captions: { required: true, formats: ["srt", "vtt"] },
    safeArea: { bandFraction: 0.06 },
  },
  "square-social": {
    id: "square-social",
    label: "Square social 1080 (the feed placements — louder mix declared)",
    aspect: "1:1",
    width: 1080,
    height: 1080,
    fps: [24, 30],
    video: { codec: "h264", profileName: "High", pixelFormat: "yuv420p", crf: 19, preset: "veryfast" },
    audio: {
      codec: "aac", sampleRateHz: 48000, channels: 2, channelLayout: "stereo", bitrateKbps: 160,
      integratedLUFS: -14, truePeakDBTP: -1.0, lraWarn: 18, lufsWindow: [-17.5, -11.0],
    },
    captions: { required: true, formats: ["srt", "vtt"] },
    safeArea: { bandFraction: 0.06 },
  },
  "portrait-social": {
    id: "portrait-social",
    label: "Portrait social 1080×1920 (the vertical placements — louder mix declared)",
    aspect: "9:16",
    width: 1080,
    height: 1920,
    fps: [24, 30],
    video: { codec: "h264", profileName: "High", pixelFormat: "yuv420p", crf: 19, preset: "veryfast" },
    audio: {
      codec: "aac", sampleRateHz: 48000, channels: 2, channelLayout: "stereo", bitrateKbps: 160,
      integratedLUFS: -14, truePeakDBTP: -1.0, lraWarn: 18, lufsWindow: [-17.5, -11.0],
    },
    captions: { required: true, formats: ["srt", "vtt"] },
    safeArea: { bandFraction: 0.06 },
  },
};

/** Resolve a profile id; null when it names nothing (fail-closed — the
 *  release gate refuses an unknown profile rather than assuming one). */
export function resolveDeliveryProfile(id: string | null | undefined): WhiteboardDeliveryProfile | null {
  if (!id) return null;
  return (DELIVERY_PROFILES as Record<string, WhiteboardDeliveryProfile>)[id] ?? null;
}

// ---------- the ffprobe conformance screen ----------

/** The slice of the ffprobe JSON the screen reads (only what it needs). */
export interface DeliveryProbe {
  streams: {
    codec_type: string;
    codec_name: string;
    profile?: string;
    width?: number;
    height?: number;
    sample_aspect_ratio?: string;
    display_aspect_ratio?: string;
    avg_frame_rate?: string;
    nb_frames?: string | number;
    pix_fmt?: string;
    sample_rate?: string;
    channels?: number;
    channel_layout?: string;
    duration?: string;
  }[];
  format?: { duration?: string; format_name?: string };
}

/** The conformance verdicts: one check per declared field, fail-closed on
 *  mismatch. `expectedFrames` (when supplied) pins the frame count; the
 *  DAR tolerance is the house ±0.02 the QC aspect lens rides. */
export function profileConformance(
  probe: DeliveryProbe,
  profile: WhiteboardDeliveryProfile,
  expectedFrames?: number
): { ok: boolean; field: string; expected: string; actual: string }[] {
  const checks: { ok: boolean; field: string; expected: string; actual: string }[] = [];
  const push = (ok: boolean, field: string, expected: string | number, actual: string | number | undefined) =>
    checks.push({ ok, field, expected: String(expected), actual: String(actual ?? "missing") });

  const v = probe.streams.find((s) => s.codec_type === "video");
  const a = probe.streams.find((s) => s.codec_type === "audio");

  push(v?.width === profile.width, "video.width", profile.width, v?.width);
  push(v?.height === profile.height, "video.height", profile.height, v?.height);
  push(v?.codec_name === profile.video.codec, "video.codec", profile.video.codec, v?.codec_name);
  push((v?.profile ?? "") === profile.video.profileName, "video.profile", profile.video.profileName, v?.profile);
  // The yuvj420p alias: the deprecated full-range NAME for the same 4:2:0
  // planar layout (JPEG-sourced encodes carry the range tag through the
  // mux's format=yuv420p). The screen accepts the alias — the layout is
  // the contract, the range tag is recorded — and never silently renames it.
  const pixOk =
    v?.pix_fmt === profile.video.pixelFormat ||
    v?.pix_fmt === profile.video.pixelFormat.replace("yuv", "yuvj");
  push(pixOk, "video.pixelFormat", profile.video.pixelFormat, v?.pix_fmt);

  // The display aspect (from the actual raster — the crop/stretch screen's
  // structural half; the content-level lens stays the QC battery's).
  if (v?.width && v?.height) {
    const dar = v.width / v.height;
    const want = profile.width / profile.height;
    push(Math.abs(dar - want) <= 0.02, "video.displayAspect", want.toFixed(4), dar.toFixed(4));
  }
  // FPS: parse "30000/1001" or "24/1" rationals — the export clock's law.
  if (v?.avg_frame_rate) {
    const [num, den] = v.avg_frame_rate.split("/").map(Number);
    const fps = den > 0 ? num / den : NaN;
    push(
      Number.isFinite(fps) && profile.fps.some((f) => Math.abs(fps - f) < 0.01),
      "video.fps",
      profile.fps.join("|"),
      v.avg_frame_rate
    );
  } else {
    push(false, "video.fps", profile.fps.join("|"), "missing");
  }
  if (expectedFrames !== undefined && v?.nb_frames !== undefined) {
    push(Number(v.nb_frames) === expectedFrames, "video.nb_frames", expectedFrames, v.nb_frames);
  }

  if (profile.audio.channels > 0) {
    push(a?.codec_name === profile.audio.codec, "audio.codec", profile.audio.codec, a?.codec_name);
    push(Number(a?.sample_rate ?? NaN) === profile.audio.sampleRateHz, "audio.sampleRate", profile.audio.sampleRateHz, a?.sample_rate);
    push(a?.channels === profile.audio.channels, "audio.channels", profile.audio.channels, a?.channels);
    push((a?.channel_layout ?? "") === profile.audio.channelLayout, "audio.channelLayout", profile.audio.channelLayout, a?.channel_layout);
  }

  return checks;
}

/** The loudness verdict against THE PROFILE's own window/ceiling. */
export function profileLoudnessVerdict(
  profile: WhiteboardDeliveryProfile,
  measured: { integratedLUFS: number | null; truePeakDBTP: number | null; lra: number | null }
): { ok: boolean; failures: string[]; warnings: string[] } {
  const failures: string[] = [];
  const warnings: string[] = [];
  const [lo, hi] = profile.audio.lufsWindow;
  if (measured.integratedLUFS === null) {
    failures.push(`integrated loudness unmeasurable (profile ${profile.id} window ${lo}..${hi} LUFS)`);
  } else if (measured.integratedLUFS < lo || measured.integratedLUFS > hi) {
    failures.push(`integrated ${measured.integratedLUFS.toFixed(1)} LUFS outside the ${profile.id} window ${lo}..${hi}`);
  }
  if (measured.truePeakDBTP === null) {
    failures.push("true peak unmeasurable");
  } else if (measured.truePeakDBTP > profile.audio.truePeakDBTP + 0.2) {
    failures.push(`true peak ${measured.truePeakDBTP.toFixed(1)} dBTP above the ${profile.id} ceiling ${profile.audio.truePeakDBTP}`);
  }
  if (measured.lra !== null && measured.lra > profile.audio.lraWarn) {
    warnings.push(`loudness range ${measured.lra.toFixed(1)} LU above the ${profile.id} warn bound ${profile.audio.lraWarn}`);
  }
  return { ok: failures.length === 0, failures, warnings };
}
