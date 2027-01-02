// S64 — the Whiteboard Engine: the renderer. chromium rasterizes, FFmpeg
// assembles — and every frame's state comes from the PURE frame plan
// (timing.ts), never from CSS animation (the determinism law).
//
// Per scene: compose the sanitized asset markup into one page-sized SVG,
// then per frame apply the plan (dash offsets, text wipes, color reveals,
// placements, hand transform, camera transform) and screenshot. Scenes
// encode from the frame sequence (+ narration VO when present), then the
// concat + the house music bed produce the final MP4.
//
// Security posture: chromium launches with ALL network routes aborted —
// the page can only ever render the markup we wrote into it; the SVG
// sanitizer is the first line, this is the second.
import fs from "node:fs";
import path from "node:path";

import type { WhiteboardAsset } from "./assets";
import { ACCENT_CARRIER_IDS, handAssetIdFor, handTrembleScaleFor, poseHandAssetIdFor, loadLibrary, type AssetRole } from "./assets";
import { handPoseSvgFor } from "./wrist-hand";
import { EngineAudioReceipt, EngineBed, EngineSfxStage, assembleEngineFinal, type NormalizationTargets } from "../audiomix";
// F-contract — the named delivery profiles: the render mixes to THE
// PROFILE's own loudness target (the plan's §F law: never one universal
// target), and the result carries the profile id the release gate verifies.
import { resolveDeliveryProfile, type DeliveryProfileId } from "./delivery-profiles";
import { ensureSfx } from "../sfx";
// W1 receipt honesty — the engine BOOKS its own cut expectation: the
// assembly is a hard concat of the per-scene encodes, so every scene
// boundary is a must-appear cut on the delivered clock (the render
// manifest carries it; runQcJob aligns the pixels to it — cut-alignment
// MEASURES for every whiteboard render instead of reporting "no timeline
// reconstruction").
import { expectedCutsForTimeline } from "../render-qc";
import type { ExpectedCuts } from "../render-qc";
// W7 — the cue planner (PURE): the SFX event mapping rides the SAME
// frame-quantized clock the tracks and the render loop read.
import { whiteboardSfxCues, type SfxCue } from "./sfx-plan";
// S67 — the compose/applier seam lives in wb-page.ts (PURE), shared with the
// editor's playback canvas — the design §5 one-source law in both directions.
import {
  composeScene,
  framePayload,
  APPLY_FRAME_FN,
} from "./wb-page";
// W4 slice 3 — the captions lane's alignment feeds the spoken-window
// schedule: per-scene VO → per-word anchors (voice-anchors.ts), the beat
// plan's INPUT. Absent anchors (no VO, no speech structure, the flag off)
// schedule exactly as before — byte-for-byte (the slice-1 hard pin).
// Slice 4 — the ladder itself lives in the ONE service both the render and
// the editor's preview consume (anchors-service.ts).
import { computeWhiteboardAnchors } from "./anchors-service";
import {
  buildGeometry,
  drawingGenuineness,
  estimateProjectFrames,
  frameAt,
  resolveCarriedInk,
  tracedSplitForScene,
  WB_RENDER_FRAME_BUDGET,
  type DrawingGenuineness,
  type FrameState,
} from "./timing";
// E-contract — the sentence-level caption cues derived from the canonical
// beat windows (one timeline, never a guessed clock) + the fail-closed
// validation the manifest publishes.
import { captionCuesForScene, validateCaptionCues, type WhiteboardCaptionCue, type CaptionValidationReport } from "./captions";
// W2 — the semantic beat compiler: the render seam schedules through the
// same beatSceneEvents the editor preview runs (the one-source law).
import { beatSceneEvents, choreographyReportOf } from "./beat-plan";
import {assertWhiteboardAudioFits} from "./audio-slot-clock";
import {PermanentJobError} from "../permanent-failure";
import type { ScheduleFeasibilityReport } from "./schedule-capacity";
// P2B — the narration-aware choreography integration: the ONE shared
// preparation seam. The render and the editor preview run the SAME function
// (same IR, same plan, same fingerprint, same receipts — preview ≡ export by
// construction); the prepared geometry decides WHAT draws next while the
// beat compiler and the timing kernel keep every WHEN law untouched.
import {
  prepareChoreographyGeometry,
  type ChoreographyScenePrepReport,
} from "./stroke-choreography";
// G2 — the camera director's PLUG: cameraless scenes adopt the
// content-directed keys here AND in the editor preview (one source,
// preview ≡ final). Author keys stay senior inside the seam.
import { carryRectFor, effectiveCameraKeys } from "./camera-director";
import type { AssetGeometry } from "./timing";
import { resolveQualityLaws, type WhiteboardQualityLaws } from "./quality-profile";
// WB-01 — the canonical production configuration + identity (the one
// resolver + the content-sensitive digest). The admission, the evidence
// and the receipt all read THIS resolution — never a second one.
import {
  admitWhiteboardProductionConfig,
  aggregateWhiteboardCapabilityEvidence,
  capabilityEvidenceForScene,
  resolveWhiteboardProductionConfig,
  type ResolvedWhiteboardProductionConfig,
  type WhiteboardCapabilityExecutionEvidence,
} from "./production-config";
import {
  computeWhiteboardProductionIdentity,
  whiteboardProductionHash,
  whiteboardRendererIdentity,
  type WhiteboardProductionIdentity,
} from "./production-identity";
// WB-03A — the registered-ink identity row (the asset-content digest binds
// the source artwork, masks and guides — spec §13).
import { registeredInkIdentityRow, guideMetaFromAsset } from "./registered-ink";
// S87 slice 3 — the engine EMITS the timeline contract: the frame plan maps
// onto whiteboard-kind clips, and the render loop + assembly read the SAME
// frame-quantized clock the tracks carry (one derivation, pinned equal —
// peer at the engine level, unified at the contract level).
import { framePlanClock, whiteboardTracks } from "./tracks";
import { planFromTracks, type CompositionPlan } from "../composition-plan";
import type { TimelineTrack } from "../timeline";
import type { AnimationEvent, BoardMode, WhiteboardProject, WhiteboardScene } from "./storyboard";
// S165 — the ready-gate named diagnostics: every awaited pipeline step
// carries a gate name + budget (page-load / compose / apply / screenshot /
// encode / probe), so a wedged render names WHICH gate is stuck.
import { withRenderGate } from "../render-gates";
// Slice 2 — the zombie-aware process runner (the graphics-lane doctrine
// ported home): THIS process launches Playwright's Chromium, which is the
// exact post-mortem setup where the runtime intermittently stops reaping
// exec'd children — a finished encode becomes a zombie, the close/exit
// events never fire, and a bare execFile promise hangs forever. Every
// ffmpeg/ffprobe seam below rides runProcess, which decides completion
// itself and SIGKILLs on the deadline.
import { runProcess } from "../proc";
// Slice A — the shared browser/VO infrastructure moved to the NEUTRAL kernel
// (render-kernel/*): the graphics, 3D, slides, kinetic-slides and rig
// rasterizers were importing it FROM this whiteboard module. This module
// re-exports the same surface for compatibility; whiteboard-internal calls
// ride the kernel directly. Nothing about the whiteboard lane's own
// semantics (strokes, hand policy, board) moved.
import {
  closeBrowserTolerantly,
  launchRenderBrowser,
  assertFfmpegAvailable,
} from "../render-kernel/chromium";
import { normalizeVoSlot } from "../render-kernel/audio";

// Slice A re-exports — the public surface is unchanged; banned lanes are
// switched to the kernel imports directly (the import-direction battery
// pins that).
export {
  WB_CHROMIUM_LAUNCH_ARGS,
  WB_CHROMIUM_DETERMINISM_ARGS,
  closeBrowserTolerantly,
  launchRenderBrowser,
  assertFfmpegAvailable,
  BrowserPreflightError,
} from "../render-kernel/chromium";
export type { TolerantCloseBrowser, BrowserPreflightFailureKind } from "../render-kernel/chromium";
export { normalizeVoSlot } from "../render-kernel/audio";
import { measureNarrationAlignment, measureSpeechOnset } from "../avsync";
import type { NarrationAlignmentEvidence } from "../avsync";

/** W7 — the per-kind mix gains for the whiteboard SFX layer. The recipes
 *  already decay fast and dark; these keep the accents UNDER the voice
 *  (the −16 LUFS window the unchanged QC gate enforces is the judge —
 *  the loudness proof rides the real battery). */
const WB_SFX_MIX_GAIN: Record<SfxCue["kind"], number> = {
  "pen-stroke": 0.35,
  "pen-stop": 0.3,
  "page-turn": 0.5,
  pop: 0.5,
};

/**
 * S76 — the VO-slot loudness contract, enforced at the engine boundary.
 *
 * The QC gate measures the final program at the house delivery target
 * (−16 LUFS, pass window LUFS_PASS_WINDOW). E10's battery passed because
 * its synthetic slots were normalized at CREATION, while the production
 * voiceover path (generateSceneVoiceovers) ships RAW TTS WAVs — the S76
 * real-TTS smoke measured a narration-only render outside the window and
 * QC failed it correctly. This engine is its own finishing chain (no
 * audiomix stage runs after renderWhiteboard), so the contract lands
 * HERE: every VO slot is measured and, when it sits outside the delivery
 * window, linear two-pass normalized to the house targets — the same
 * chain every other render kind applies at its finishing stage. In-window
 * slots pass through untouched (no double processing). Linear mode
 * preserves duration, so the frame-budget pre-flight probes the
 * normalized slot with unchanged timing. Exported for the unit pin.
 * (MD-1: the slot pass stays per-slot; the SUM now also rides the shared
 * measure-then-normalize contract inside renderWhiteboard's assembly —
 * this engine is no longer its own finishing chain for the final.)
 *
 * Slice A: the implementation moved to render-kernel/audio.ts (the
 * graphics lane was importing it FROM this whiteboard module); this
 * module re-exports it (see the header). The whiteboard engine label is
 * the kernel parameter's default — gate labels byte-identical here.
 */
// (normalizeVoSlot lives in render-kernel/audio.ts; re-exported above)

/** W7 — render one scene's SFX layer to a 48 kHz stereo PCM16 wav of the
 *  scene's exact delivered duration (concat-homogeneous with its siblings).
 *  Cue times are ABSOLUTE composition-clock ms; `sceneOffsetMs` re-bases
 *  them to the scene's own clock. Every cue rides adelay + a per-kind mix
 *  gain, amixed at normalize=0 (no hidden divider) and padded to the
 *  scene's exact length. Deterministic: same cues → same file. Exported for
 *  the stage-resumable tooling (the demo harness assembles per-scene SFX
 *  parts through THIS function — one SFX builder, never a second). */
export async function buildSceneSfxFile(
  cues: SfxCue[],
  sceneOffsetMs: number,
  durSec: number,
  outPath: string
): Promise<void> {
  const silent = async (): Promise<void> => {
    await runFfmpeg([
      "-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
      "-t", durSec.toFixed(6), "-c:a", "pcm_s16le", outPath,
    ], "sfx silent fill");
  };
  const kindPaths = new Map<string, string>();
  for (const c of cues) {
    if (kindPaths.has(c.kind)) continue;
    const p = await ensureSfx(c.kind);
    if (!p) continue; // unknown kind — skip silently (the recipe law)
    kindPaths.set(c.kind, p);
  }
  const inputs: string[] = [];
  const chains: string[] = [];
  const mixLabels: string[] = [];
  let idx = 0;
  for (const c of cues) {
    const src = kindPaths.get(c.kind);
    if (!src) continue;
    inputs.push("-i", src);
    const relMs = Math.max(0, Math.round(c.atMs - sceneOffsetMs));
    chains.push(`[${idx}:a]adelay=${relMs}:all=1,volume=${WB_SFX_MIX_GAIN[c.kind]}[c${idx}]`);
    mixLabels.push(`[c${idx}]`);
    idx++;
  }
  if (idx === 0) {
    await silent();
    return;
  }
  const filter =
    chains.join(";") + ";" +
    mixLabels.join("") +
    `amix=inputs=${idx}:normalize=0:duration=longest,apad=whole_dur=${durSec.toFixed(3)}[a]`;
  await runFfmpeg([
    ...inputs,
    "-filter_complex", filter,
    "-map", "[a]",
    "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2",
    "-t", durSec.toFixed(6),
    outPath,
  ], "sfx layer mix");
}

/**
 * S165 — the render-farm determinism flags + THE engine chromium launch
 * set: Slice A moved BOTH to render-kernel/chromium.ts (every engine's
 * rasterizer imports the same set; the graphics/3D/slides/kinetic-slides
 * and rig rasterizers no longer reach into this whiteboard module). The
 * re-exports in this file's header keep the public surface unchanged;
 * the whiteboard lane's own launch sites below spread the SAME constant
 * from the kernel import.
 */

/** W-receipt — the whiteboard lane's scene-cut calibration (the graphics
 * lane's P5 precedent, measured on THIS lane's own output): the story
 * lanes' 0.40 default exists for whole-frame imagery changes, but a
 * whiteboard seam is an ink-swap on the same paper — the outgoing ink
 * clears to a clean board while the hand and the dot-grid board persist,
 * so the cut scores FAR below 0.40 and reads as "missing" under the story
 * threshold. Measured on the W1 16:9 baseline (2026-12-01, scdet over the
 * real final): the four frame-exact seams score 0.114 / 0.034 / 0.059 /
 * 0.058 while the WORST in-scene motion (hand drawing, camera pushes,
 * duster wipes, keyword chips) stays under 0.02. The 0.025 floor — the
 * same calibrated value the graphics lane measured for its subtle-cut
 * class — separates both sides with margin: every seam above, every
 * in-scene frame below. Consumers: the W1 benchmark's QC call and the
 * production runQcJob whiteboard branch (one constant, both seams). */
export const WHITEBOARD_SCENE_CUT_THRESHOLD = 0.025;

export interface RenderWhiteboardOptions {
  outDir: string;
  /** Real narration audio per scene id (absolute or cwd-relative path). */
  voFiles?: Map<string, string>;
  /** MD-1 — the shared bed contract (audiomix.ts): the ResolvedMusic-derived
   *  track (gain/fades/ducking) or the unified drone fallback. The bed mixes
   *  through the SAME audiomix primitives the story family uses and the
   *  final is measured-then-normalized to the delivery targets before it
   *  lands — the private hardcoded bed graph is gone. */
  music?: EngineBed | null;
  /** LEGACY alias — a bare bed path compiles to the old hardcoded whiteboard
   *  law (gain 0.16 / 1.5s / 2s fades) as a track bed. Benchmark + proof
   *  tooling only; production passes the full `music` contract. */
  musicPath?: string;
  /** W4 slice 3: build per-word voice anchors from each scene's VO (the
   *  captions lane's alignment — detectSpeechRuns + the transcript cursor)
   *  and let the beat plan schedule the strokes INSIDE the spoken window.
   *  Absent/false keeps the estimator byte-for-byte; the ladder degrades
   *  (no ASR → silence-run-refined narration timing; no runs → estimator)
   *  and never fails a render. */
  asrAnchors?: boolean;
  /** F-contract — the NAMED DELIVERY PROFILE the render mixes and frames
   *  for (web-1080p | square-social | portrait-social). The profile's own
   *  loudness target/ceiling drive the VO slots + the final mix; the id
   *  rides the result + the manifest (the release gate verifies the
   *  delivered MP4 against THE PROFILE). Absent = web-1080p (the house
   *  contract — byte-identical). */
  deliveryProfile?: DeliveryProfileId;
  onProgress?: (label: string, fraction: number) => void;
  /** S69 (E9 Phase C): the video's UPLOADED assets, merged into the library
   *  by the same loadLibrary the built-ins ride — the render sees exactly
   *  what the editor validated against (one merge law, both sides). */
  uploadedAssets?: WhiteboardAsset[];
}

export interface SceneRenderResult {
  sceneId: string;
  durationMs: number;
  frames: number;
  file: string;
}

/** The contract artifacts a whiteboard render now returns alongside the
 * files: the engine-authored tracks (the frame plan in the universal
 * grammar) and the composition plan read BACK from them through the same
 * planFromTracks every engine-lane consumer uses — the two-clock pin
 * (plan ≡ delivered frames) is enforced below, and slices 4–5 consume
 * these (the legacy collapse + the acceptance battery). */
export interface WhiteboardRenderResult {
  scenes: SceneRenderResult[];
  file: string;
  /** MD-1 — the shared assembly's audio receipt: what the final actually
   *  measured (null loudness = fully silent or unmeasurable — receipted,
   *  never fabricated). */
  audio: EngineAudioReceipt;
  /** W1 — the engine's OWN cut expectation: every scene boundary is a hard
   *  cut at the frame-quantized delivered clock (the assembly concat). The
   *  job persists it on the render manifest and QC aligns the pixels to it
   *  — cut-alignment measures instead of reporting "no timeline
   *  reconstruction" (the honest-receipt law). */
  expectedCuts: ExpectedCuts;
  /** The frame plan as contract tracks (visual/audio/subtitle). */
  tracks: TimelineTrack[];
  /** The composition plan derived FROM those tracks (origin "tracks"). */
  plan: CompositionPlan;
  /** W6 — each scene's board mode in scene order (the S117 manifest
   *  records it; additive observability). */
  boardModes: BoardMode[];
  /** WB-03B-R WP6 — per-scene browser-lifecycle receipts (page recycles +
   *  sampled node RSS peak). Additive observability. */
  lifecycle: Array<{ sceneId: string; pageRecycles: number; peakRssMb: number }>;
  /** D6 (genuine-stroke directive) — each scene's drawing-genuineness
   *  receipt in scene order: what was genuinely drawn progressively vs
   *  revealed by other means (mask wipes, fades, traced remainders). A
   *  scene that only reveals reports progressiveShare 0 — loudly. */
  genuineness: DrawingGenuineness[];
  /** E-contract — the sentence-level caption cues (the canonical beat
   *  windows on the delivered clock) + their fail-closed validation. The
   *  manifest publishes both; the captions endpoint prefers the cues;
   *  the release gate reads the validation. */
  captions: { cues: WhiteboardCaptionCue[]; validation: CaptionValidationReport };
  /** F-contract — the delivery profile the render mixed and framed for. */
  deliveryProfile: DeliveryProfileId;
  /** W1N — the stitch-clock narration evidence measured on the BEDLESS
   *  base (the story lane's Phase-Twelve law, mirrored for the concat
   *  clock): per scene, the window on the delivered clock + the
   *  expectation (concatStart + the scene VO's own speech onset — the
   *  whiteboard mix starts the VO at the cut, no story-lane LEAD). Absent
   *  when no VO rode the render or any onset was unknowable — the honest
   *  skip, never a fabricated number. */
  narrationAlignment?: NarrationAlignmentEvidence | null;
  /** P2B — the per-scene choreography receipts, in scene order, present ONLY
   *  when at least one scene opted in (`strokeChoreography: true`) — a
   *  legacy project's render result stays byte-identical (the additive
   *  law). Each entry is the SAME report the editor preview's runtime info
   *  carries (the parity law): per-placement ordered/fallback receipts with
   *  named reasons, the work order, and the loud-decline warnings. A scene
   *  that did not opt in reports an empty inactive entry — the manifest
   *  shows the scene was considered, not skipped silently. */
  choreography?: ChoreographyScenePrepReport[] | null;
  /** WB-01 — THE PRODUCTION RECEIPT: the resolved configuration the render
   *  admission approved, the capabilities' configured-vs-executed
   *  accounting, and the content-sensitive production identity the artifact
   *  binds to (spec §6 + §8). Additive — a legacy consumer reads the result
   *  exactly as before. */
  production: WhiteboardProductionReceipt;
  /** WB-SPRINT-01B-R WP2 — the ACTUAL production-path per-scene capacity
   *  feasibility evidence, in scene order. Each entry carries the scene id,
   *  the actual draw-path event count the executed schedule produced, the
   *  FULL typed §6 ScheduleFeasibilityReport the render's own beat compile
   *  returned (choreographyReportOf over the SAME events the frames rode —
   *  the same geometry, anchors, asset metadata and final clocks as the
   *  executed path), and the capacity capability row's execution count (a
   *  refused window is never counted as executed). Receipts must publish
   *  THIS, not a second theoretical recomputation: the b014372 benchmark-B
   *  receipt re-derived feasibility off-path (anchors undefined, guide-less
   *  geometry) and misread properties that do not exist on the report —
   *  the delivered receipt shipped `requiredMs: null` against a real
   *  execution. Additive observability. */
  capacityFeasibilityByScene: Array<{
    sceneId: string;
    drawEventCount: number;
    feasibility: ScheduleFeasibilityReport | null;
    schedulerExecutionCount: number;
  }>;
}

/** WB-01 — the receipt bundle (see WhiteboardRenderResult.production). */
export interface WhiteboardProductionReceipt {
  config: ResolvedWhiteboardProductionConfig;
  capabilityEvidence: WhiteboardCapabilityExecutionEvidence[];
  identity: WhiteboardProductionIdentity;
  /** SHA-256 over the canonical identity — ONE digest the artifact binds
   *  to (spec §8.3's construction). */
  productionHash: string;
}

// ---------------------------------------------------------------------------
// Scene composition (the page's SVG)
// ---------------------------------------------------------------------------
// The renderer
// ---------------------------------------------------------------------------

async function runFfmpeg(args: string[], gateDetail?: string): Promise<void> {
  // Slice 2 — the zombie-aware runner (proc.ts), the graphics-lane doctrine
  // ported home. The bare execFileP here carried NO timeout and NO zombie
  // detection: a wedged encode could hang the render forever, silently.
  // runProcess decides completion itself (exit event, /proc liveness, or the
  // cross-platform probes), SIGKILLs on the 10-minute deadline, and — via
  // the encode gate — a timeout or failure still names its stage: scene
  // encode, sfx build, vo normalize, final assembly.
  await withRenderGate(
    { engine: "whiteboard", gate: "encode", detail: gateDetail },
    () => runProcess("ffmpeg", args, { timeoutMs: 10 * 60 * 1000, label: "whiteboard-encode" }),
  );
}

// Slice A: TolerantCloseBrowser + closeBrowserTolerantly moved VERBATIM to
// render-kernel/chromium.ts (the fault-tolerant shutdown is shared
// infrastructure); this module re-exports them (see the header). The
// kernel's log breadcrumb carries the caller's lane label.

/** ffprobe a media file's duration (seconds). Rides the zombie-aware
 *  runner (slice 2) — a wedged ffprobe dies at the 60s deadline instead of
 *  hanging the render, and the fail-closed null contract is unchanged. */
export async function probeDurationSec(file: string): Promise<number | null> {
  try {
    const res = await runProcess(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "json", file],
      { timeoutMs: 60_000, label: "whiteboard-probe" },
    );
    return Number(JSON.parse(res.stdout).format?.duration ?? NaN) || null;
  } catch {
    return null;
  }
}

// -------------------------------------------------------------------------
// S69 (E9 Phase C / E11 §7 gate 5) — rasterize-before-trust.
//
// Pathological-but-valid markup can parse fine and explode raster time
// (the design's exact example). The probe is the SAME renderer, not a
// separate validator: the sanitized fragment goes into a network-aborted
// chromium context at the asset's own viewBox and must produce pixels
// inside the wall-clock budget, or the upload dies with a readable error.
// -------------------------------------------------------------------------

export interface AssetRasterProbeResult {
  ok: boolean;
  ms: number;
  error?: string;
}

/** Gate 5 — rasterize a (sanitized) uploaded asset standalone under a
 * wall-clock budget (default 5 s, design §7.5). NEVER throws — the route
 * turns a not-ok into a 400 with this error. */
export async function probeAssetRasterization(
  asset: WhiteboardAsset,
  budgetMs = 5_000
): Promise<AssetRasterProbeResult> {
  const t0 = Date.now();
  // The handle lives on a holder object — a plain `let` gets flow-narrowed
  // to its null initializer across the closure boundary (TS cannot see the
  // assignment run), and the finally's close would read as `never`.
  const holder: { browser?: import("playwright").Browser } = {};
  const timer = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), budgetMs));
  const work = (async (): Promise<AssetRasterProbeResult> => {
    // P5 — the TYPED PREFLIGHT: a missing/wedged Chromium on the probe path
    // reports the executable-missing / launch-failed class with its
    // remediation (BrowserPreflightError), never Playwright's raw
    // "Executable doesn't exist" stack.
    const { browser } = await launchRenderBrowser("whiteboard");
    holder.browser = browser;
    const context = await browser.newContext({
      viewport: { width: 512, height: 512 },
      deviceScaleFactor: 1,
    });
    // Security line 2, verbatim: the probe page has no network, period.
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    const html =
      `<!doctype html><html><body style="margin:0">` +
      `<svg id="probe" xmlns="http://www.w3.org/2000/svg" width="512" height="512" ` +
      `viewBox="0 0 ${asset.viewBox.w} ${asset.viewBox.h}">` +
      `<g>${asset.svg}</g></svg></body></html>`;
    await page.setContent(html, { waitUntil: "load" });
    // Force the raster: a screenshot must come back with real pixels.
    const shot = await page.screenshot({ type: "jpeg", quality: 60 });
    if (shot.length < 64) return { ok: false, ms: Date.now() - t0, error: "the probe rasterized to nothing" };
    return { ok: true, ms: Date.now() - t0 };
  })();
  try {
    const winner = await Promise.race([work, timer]);
    if (winner === "timeout")
      return {
        ok: false,
        ms: Date.now() - t0,
        // S165 — the PROBE gate, named: the budget race above IS the
        // rasterize-before-trust probe gate; the error says so.
        error: `the raster probe gate is stuck — rasterizing this SVG exceeded the ${Math.round(budgetMs / 1000)}s budget; simplify the paths (fewer points, shallower nesting)`,
      };
    return winner;
  } catch (err) {
    return {
      ok: false,
      ms: Date.now() - t0,
      error: `the raster probe failed: ${err instanceof Error ? err.message.slice(0, 160) : String(err).slice(0, 160)}`,
    };
  } finally {
    // The race's loser must not leak a browser process: close either way —
    // tolerantly (slice 2): a hung close cannot wedge the probe (or the
    // request thread it rode in on) past the deadline.
    await closeBrowserTolerantly(holder.browser, { timeoutMs: 5_000, label: "raster-probe" });
  }
}

// ---------------------------------------------------------------------------
// P1-F (excellence) — the ONE page-setup pass. Extracted from the render
// loop verbatim so the preview-vs-final parity harness (scripts/
// wb-preview-parity.mts) can drive THE SAME setup the final render drives
// — a mirrored copy in the harness could mask setup-drift (the exact class
// the W1 baseline catch receipt warns about). One setup, two callers, the
// wb-page one-source law extended one seam outward.
// ---------------------------------------------------------------------------

export interface ScenePageSetupArgs {
  composed: ReturnType<typeof composeScene>;
  /** "placementKey::pathId" keys that opacity-fade (the traced remainder;
   *  Phase B — the legacy key IS the assetId). */
  fadeKeys: ReadonlySet<string>;
  geometry: Map<string, AssetGeometry>;
  toolHand: WhiteboardAsset;
  pointHand: WhiteboardAsset;
  restHand: WhiteboardAsset;
  /** W8 — the board duster (the carried-ink erase window's pose). */
  eraserHand: WhiteboardAsset;
  handScale: number;
  /** WB-SPRINT-01B-R6 WP-H — the no-hand presentation (style "none"): the
   *  pose groups stay empty and the hand element is stamped
   *  data-hand="none" so the applier hides it every frame. */
  handNone?: boolean;
  /** G3 — the hand's rotation-wobble scale (handTrembleScaleFor(style);
   *  absent = 1 = the legacy byte-identical breathe). The applier reads it
   *  off the hand element's data-tremble attribute. */
  handTrembleScale?: number;
  /** The premium pressure registry (spec P1): frameKey → pressure role
   *  ("outline"|"label"|"arrow"|"emphasis"|"fill"). Registered only when
   *  the project's quality laws enable pressureProfiles; absent = the
   *  applier rides the legacy breathe law (byte-identical). */
  roleRows?: [string, string][];
}

/** WB-03B-R WP6 — the intra-scene page-recycle period (frames). A 720-frame
 *  1080p scene held ONE page until the reported chromium crash at frame 684;
 *  every N frames the context is rebuilt and the (pure) compose+setup passes
 *  re-stamp an identical page — byte-identical frames, bounded memory. */
export const WB_RENDER_RECYCLE_FRAMES = 240;

/** Set up one composed scene page: defs root + the hand pose groups +
 *  dasharrays from OUR geometry (the pure module owns the truth about
 *  every stroke length) + the index maps the applier resolves through.
 *  Must finish before frame 0 applies. */
export async function setupScenePage(
  page: import("playwright").Page,
  args: ScenePageSetupArgs
): Promise<void> {
  const { composed, fadeKeys, geometry, toolHand, pointHand, restHand, eraserHand, handScale, roleRows, handTrembleScale, handNone } = args;
  // Setup pass: defs root + the hand pose groups + dasharrays from OUR
  // geometry (the pure module owns the truth about every stroke length).
  await page.evaluate(
    ({ hands, handScale, roleRows, handTrembleScale, handNone }) => {
      const board = document.getElementById("board");
      const hand = document.getElementById("hand");
      if (!board || !hand) return;
      const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
      defs.id = "defs-root";
      board.appendChild(defs);
      for (const [pose, svg] of Object.entries(hands)) {
        const el = hand.querySelector(`[data-pose="${pose}"]`);
        if (el) el.innerHTML = svg;
      }
      if (handNone) hand.setAttribute("data-hand", "none");
      hand.setAttribute("data-scale", String(handScale));
      hand.setAttribute("data-wrist-crop", String(!!hand.querySelector("[data-wrist]")));
      // G3 — the rotation-wobble scale rides the SAME element attribute seam
      // the scale rides; absent (legacy callers) = 1 = byte-identical.
      hand.setAttribute("data-tremble", String(handTrembleScale ?? 1));
      // The premium pressure registry (spec P1): frameKey → pressure role,
      // consumed by the applier's role profiles. Absent rows = the legacy
      // breathe law (the registry itself is simply not registered).
      if (roleRows) {
        (window as unknown as { __wbRole?: Map<string, string> }).__wbRole = new Map(roleRows);
      }
    },
    {
      // WB-03B-R WP1 — the pose-art swap rides THE ONE selector: style
      // "photo" stamps the photographic raster (photo-hand-raster.ts); every
      // other style stamps its asset svg verbatim. The style/side resolve
      // from the side-resolved tool hand itself (tags "photo"; the id's
      // "-l" suffix is the left mirror) — no caller changes anywhere.
      hands: {
        write: handPoseSvgFor(toolHand, toolHand.svg),
        draw: handPoseSvgFor(toolHand, toolHand.svg),
        point: handPoseSvgFor(toolHand, pointHand.svg),
        circle: handPoseSvgFor(toolHand, pointHand.svg),
        rest: handPoseSvgFor(toolHand, restHand.svg),
        erase: handPoseSvgFor(toolHand, eraserHand.svg),
      },
      handScale,
      roleRows,
      handTrembleScale,
      handNone,
    }
  );
  // Register the frame-plan-key → element-id maps the applier resolves
  // through (fresh per scene — setContent resets the JS context).
  await page.evaluate(
    ({ drawIndex, textIndex }) => {
      const w = window as unknown as {
        __wbDraw?: Map<string, string>;
        __wbText?: Map<string, string>;
      };
      w.__wbDraw = new Map(drawIndex);
      w.__wbText = new Map(textIndex);
    },
    { drawIndex: [...composed.pathEls], textIndex: [...composed.textEls] }
  );
  for (const [key, elId] of composed.pathEls) {
    // Phase B — the frame key's first segment is the PLACEMENT identity,
    // no longer the assetId when placements repeat; the compose pass
    // registered key → assetId (one derivation, never a re-parse guess).
    const pathId = key.slice(key.indexOf("::") + 2);
    const assetId = composed.pathAssetIds.get(key) ?? "";
    // P0 — the traced remainder: opacity-fade ONLY (no dash machinery —
    // the colors applier drives these elements at the completion
    // boundary). The fade keys come from the SAME tracedSplitForScene
    // derivation the schedulers used for the events (one source).
    if (fadeKeys.has(key)) {
      await page.evaluate(({ elId }) => {
        const el = document.getElementById(elId);
        if (!el) return;
        el.style.opacity = "0";
        el.dataset.fade = "1";
      }, { elId });
      continue;
    }
    const segs = geometry.get(assetId)?.paths.get(pathId);
    if (!segs) continue;
    let len = 0;
    for (const g of segs) len += g.lengths[g.lengths.length - 1] ?? 0;
    await page.evaluate(
      ({ elId, len }) => {
        const el = document.getElementById(elId);
        if (!el) return;
        el.dataset.len = String(len);
        el.setAttribute("stroke-dasharray", `${len} ${len}`);
        el.setAttribute("stroke-dashoffset", String(len));
        el.style.opacity = "0";
      },
      { elId, len }
    );
  }
  for (const [, elId] of composed.textEls) {
    await page.evaluate((elId) => {
      const el = document.getElementById(elId);
      if (el) el.style.opacity = "0";
    }, elId);
  }
}

/** WB-SPRINT-01B-R WP1 — the unresolved-required-artwork scan (PURE). For
 *  every scene placement whose assetId does not resolve in the given asset
 *  map, one `sceneId:placementId->assetId` row. Scenes with zero placements
 *  contribute nothing — a legitimately empty beat (intro/transition) is
 *  legal; CARRIED placements that cannot resolve are required artwork that
 *  the compose seam would silently skip. The production preflight refuses
 *  on a non-empty result; the transport battery pins the scan directly. */
export function whiteboardUnresolvedRequiredPlacements(
  scenes: ReadonlyArray<WhiteboardScene>,
  assets: ReadonlyMap<string, WhiteboardAsset>
): string[] {
  const rows: string[] = [];
  for (const scene of scenes) {
    for (const pl of scene.placements ?? []) {
      if (!assets.has(pl.assetId)) {
        rows.push(`${scene.id}:${pl.placementId ?? pl.assetId}->"${pl.assetId}"`);
      }
    }
  }
  return rows;
}

/** Render one whiteboard project to <outDir>/final.mp4. */
export async function renderWhiteboard(
  project: WhiteboardProject,
  opts: RenderWhiteboardOptions
): Promise<WhiteboardRenderResult> {
  // S65 (E1) pre-flight — the frame budget. Compute every scene's duration
  // the EXACT way the loop below will (explicit > VO-measured > narration
  // estimate, via the shared pure estimator), then refuse the project
  // BEFORE chromium launches: a 4GB worker must never learn about an
  // unbounded render from the OOM killer.
  const voMsBySceneId = new Map<string, number>();
  const voResolved = new Map<string, string>();
  let anyVoAudio = false;
  // MD-1 — the bed (the full contract when given; the legacy alias compiles
  // to the old hardcoded law for the benchmark tooling that still passes a
  // bare path). Everything below reads THIS value only.
  const bed: EngineBed | null = opts.music ?? (opts.musicPath
    ? {
        kind: "track",
        filePath: opts.musicPath,
        gain: 0.16,
        fadeInSec: 1.5,
        fadeOutSec: 2,
        duckIntensity: "standard",
        why: "legacy bed path (benchmark)",
      }
    : null);
  // F-contract — resolve the delivery profile FIRST (absent = the house
  // web-1080p contract; the profile's targets drive the VO slots + the
  // final mix; the id rides the result). Unknown id = a loud refusal.
  const delivery = resolveDeliveryProfile(opts.deliveryProfile ?? "web-1080p");
  if (!delivery) throw new Error(`unknown delivery profile "${String(opts.deliveryProfile)}"`);
  const audioTargets: NormalizationTargets = {
    integratedLUFS: delivery.audio.integratedLUFS,
    truePeakDBTP: delivery.audio.truePeakDBTP,
    lra: 11,
  };
  const voNormDir = path.join(opts.outDir, "vo-norm");
  for (const scene of project.scenes) {
    const voRaw = opts.voFiles?.get(scene.id) ?? null;
    if (!voRaw) continue;
    anyVoAudio = true;
    const voPath = await normalizeVoSlot(voRaw, voNormDir, scene.id, audioTargets, delivery.audio.lufsWindow);
    voResolved.set(scene.id, voPath);
    const voDurSec = await probeDurationSec(voPath);
    if (voDurSec === null || voDurSec<=0) throw new PermanentJobError(`Scene ${scene.id} has no measurable normalized narration; refusing to render audio without its clock.`);
    voMsBySceneId.set(scene.id, voDurSec * 1000);
  }
  // WB-P3 — the ink floors ride the pre-flight: the geometry builds BEFORE
  // the estimator (it did, later in the loop's setup — hoisted here; pure
  // over the library), so the delivered clocks honor the scheduler's own
  // minimal completing window and the cut never truncates a mid-draw
  // stroke (the delivered-frame receipt that founded the law).
  // The merged library loads BEFORE the pre-flight now: the ink floors ride
  // the estimator, which needs the geometry (WB-P3). The load is pure over
  // the uploads; the loop below reads the SAME instance.
  const lib = loadLibrary(opts.uploadedAssets ?? []);
  // WB-01 — THE RENDER ADMISSION (spec §7.9): the canonical resolver runs
  // ONCE here; a config whose diagnostics carry an ERROR refuses the
  // render before any launch (invalid professional configuration cannot
  // silently degrade — spec §5.3). Legacy projects resolve clean by
  // construction (absent stamps → legacy-compatibility, byte-identical).
  // Everything downstream reads the ADMISSION's resolution — the laws the
  // render executes are the laws the receipt records (one source).
  const productionConfig: ResolvedWhiteboardProductionConfig = resolveWhiteboardProductionConfig(project);
  const productionAdmission = admitWhiteboardProductionConfig(productionConfig);
  if (!productionAdmission.ok) {
    throw new Error(
      `whiteboard render admission refused the production configuration — ${productionAdmission.errors.join(" · ")} (production-config.ts is the contract; fix the project in the Studio)`
    );
  }
  const productionLaws: WhiteboardQualityLaws = productionConfig.effectiveQualityLaws;
  // WB-01 — the asset-content rows for the production identity: the FULL
  // path `d` content of every extracted asset (built-ins + uploads + the
  // hand family), document order preserved (spec §8.2 — geometry,
  // draw order and hand artwork all bind). The renderer never mutates the
  // library; the rows are a pure read.
  // WB-03A — for a registered-ink asset the extracted paths ARE the guide
  // geometry (the drawable-unit law), and the row additionally binds the
  // FULL registered-ink document (source artwork hash + masks + guides +
  // the renderer version — spec §13: changing the artwork or the guides
  // invalidates the production hash).
  const productionAssetRows = [...lib.extracted.entries()].map(([id, ex]) => {
    const ri = lib.assets.get(id)?.registeredInk;
    return {
      assetId: id,
      paths: ex.paths.map((p) => ({ pathId: p.id, d: p.d })),
      ...(ri ? { registeredInk: registeredInkIdentityRow(ri) } : {}),
    };
  });
  const preflightGeometry = buildGeometry(
    // WB-03B-S — the registered-ink guide metadata rides the geometry (the
    // capacity scheduler's semantic vocabulary) — the SAME enrichment the
    // editor preview builds (the parity law).
    [...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths, guides: guideMetaFromAsset(ex.asset) }))
  );
  assertWhiteboardAudioFits(project,voMsBySceneId,preflightGeometry);
  const { totalFrames, sceneMs, scenePauseMs } = estimateProjectFrames(project, voMsBySceneId, preflightGeometry);
  if (totalFrames > WB_RENDER_FRAME_BUDGET) {
    throw new Error(
      `whiteboard project exceeds the render frame budget: ${totalFrames} frames ` +
        `(~${(sceneMs.reduce((a, b) => a + b, 0) / 1000).toFixed(0)}s at ${project.fps}fps) ` +
        `against the ${WB_RENDER_FRAME_BUDGET}-frame wall (18 min at 24fps) — split the project or shorten scenes`
    );
  }
  // WB-SPRINT-01B-R WP1 — THE UNRESOLVED-REQUIRED-ARTWORK PREFLIGHT (still
  // pre-launch: after the S65 resource wall, before the anchors and any
  // browser). The compose seam (wb-page.ts composeScene) renders every
  // placement that resolves and SILENTLY SKIPS the ones that do not
  // (`if (!asset) continue;`) — a placement naming an asset the library
  // does not carry therefore vanishes without a diagnostic, and a scene
  // built entirely of such placements delivers a clean white board riding
  // a green receipt (the b014372 benchmark-B defect class: 1,524 delivered
  // frames measured mean luma 254.51/255 — no ink, no hand, no diagnostic
  // anywhere). The distinction the law requires: a scene with ZERO
  // placements is a legitimately empty beat (an intro, a transition —
  // allowed); a scene CARRYING placements that cannot resolve holds
  // required artwork, and required artwork must never disappear silently.
  const unresolved = whiteboardUnresolvedRequiredPlacements(project.scenes, lib.assets);
  if (unresolved.length > 0) {
    throw new Error(
      `whiteboard render preflight: unresolved required placements — ${unresolved.join(" · ")} — ` +
        `the scenes' placements name assets the render library does not carry (uploadedAssets omitted, ` +
        `or an id that is neither a built-in nor a supplied upload). Required artwork must never ` +
        `disappear silently: the compose seam skips unknown asset ids, so the delivered board would be ` +
        `empty while the receipt stays green. Supply the validated upload collection via opts.uploadedAssets, ` +
        `or remove the placements.`
    );
  }

  // W4 slice 3 — the voice anchors: for every voiced scene, the captions
  // lane's alignment (speech runs + the chunk cursor) becomes per-word
  // spans the beat plan schedules inside. Built BEFORE chromium launches
  // (the pre-flight owns every clock the loop reads); the ladder never
  // throws — a scene that degrades just stays on the estimator.
  // Slice 4 — the ladder rides the ONE service (anchors-service.ts): the
  // editor's preview consumes the SAME computation through the anchors
  // endpoint, so the spoken-window schedule the editor shows is the one
  // the MP4 delivers (preview ≡ final, no forked second ladder).
  const anchorsBySceneId = await computeWhiteboardAnchors(
    project,
    { voResolved, voMsBySceneId, sceneMs },
    Boolean(opts.asrAnchors),
  );

  // S87 slice 3 — COMPOSE THROUGH THE CONTRACT. The frame plan maps onto
  // whiteboard-kind clips (the universal grammar), and the plan is read
  // back from those tracks through the same planFromTracks the compositor
  // lane uses. The loop and the assembly below read the frame-quantized
  // clock the tracks carry — one derivation, so the delivered cut and the
  // contract projection cannot disagree (a null plan here is an engine
  // bug: we JUST derived the tracks from a validated project + the
  // estimator's clamped durations; it is not a user-fixable state).
  // A-contract — the clock and the tracks ride the ABSOLUTE spans (the
  // scheduling clock + the authored pause-before-next): the pause renders
  // as real frames (the parked hand on the finished board), while the
  // scheduler below keeps the BASE clock (a pause never stretches strokes).
  const sceneTotalsMs = sceneMs.map((ms, i) => ms + scenePauseMs[i]);
  const clock = framePlanClock(sceneTotalsMs, project.fps);
  // W1 — book the cuts: the concat list assembles sceneFiles IN ORDER and
  // every boundary is a style-"cut" (zero-debt) boundary, so the offsets
  // are the frame-quantized cumulative delivered seconds — the SAME clock
  // the tracks and the assembly assert ride. Pure + cheap; the expectation
  // is booked even for a single scene (empty cuts: any detected cut is
  // then a genuine continuity break, the qc.ts contract).
  const expectedCuts = expectedCutsForTimeline(
    clock.scenes.map((s) => s.deliveredSec),
    clock.scenes.slice(1).map(() => ({ style: "cut" as const, durationSec: 0 }))
  );
  const tracks = whiteboardTracks(project, sceneTotalsMs, {
    voSceneIds: voResolved.keys(),
    musicOn: bed != null,
  });
  const plan = planFromTracks({ tracks }, project.scenes.length);
  if (!plan) {
    throw new Error(
      "the whiteboard frame plan failed the timeline contract — an engine bug, not a project problem"
    );
  }

  // W2 — the matcher's vocabulary: every asset's tags, built once per
  // render (uploads ride their manifest tags; built-ins their palette).
  const assetTags = new Map<string, string[]>(
    [...lib.assets.values()].map((a) => [a.id, a.tags])
  );
  // S147 — the matcher's extended vocabulary: the assets' alts + role (the
  // effects' phrase scoring rides the same build the tags ride).
  // D4 — durWeight joins the SAME map: the beat compiler and the fill-law
  // fallback read the authored speed weights from it (absent → ×1).
  // WB-P2-E — accent joins too: whether the asset's strokes carry the pack's
  // SECONDARY palette (the punchline law's supply side, ONE registry).
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number; accent?: boolean }>(
    [...lib.assets.values()].map((a) => [
      a.id,
      { alts: a.alts, role: a.role, durWeight: a.durWeight, accent: ACCENT_CARRIER_IDS.has(a.id) },
    ])
  );
  // D6 — the library's glyph-mode assets (their draw_path events are
  // handwriting contours, counted as genuine strokes AND handwriting).
  const glyphAssets = new Set(
    [...lib.assets.values()]
      // WB-04a — the handwriting accounting: glyph-OUTLINE contours AND
      // Hershey centerline strokes are both genuine stroke drawing —
      // counted in BOTH genuineness numbers (the D6 law).
      .filter((a) => a.textMode === "glyph" || a.textMode === "hand")
      .map((a) => a.id)
  );
  // WB-P3 — the geometry was built at the pre-flight (the ink floors rode
  // it); the loop reads the SAME map (one build, one truth). P2B: this is
  // the BASE map — an opted-in scene binds the scene's own `geometry` name
  // to the prepared map inside the loop (the pin law's literal truth).
  const baseGeometry = preflightGeometry;
  // W7 — the pose selector's vocabulary: the W3 role metadata per asset
  // (the hand's pose rides the ACTIVE stroke's asset role).
  const assetRoles = new Map<string, AssetRole>();
  for (const a of lib.assets.values()) {
    if (a.role) assetRoles.set(a.id, a.role);
  }
  // W7 — the hand family: the project's style + side picks the tool hand
  // (per-asset left mirrors); the pose sub-assets ride alongside. G3 — the
  // pose assets resolve PER STYLE (the photo family traced its own
  // point/rest/erase hands); every other style keeps the W7 vector ids.
  // WB-SPRINT-01B-R6 WP-H — style "none" (the no-hand presentation) skips
  // the family entirely: the page's pose groups stay EMPTY and the hand
  // element is stamped data-hand="none" (the applier hides it every frame).
  // The plan's follow math is untouched — a presentation choice, not a
  // renderer fork.
  const noHand = project.hand.style === "none";
  const toolHand = noHand ? null : lib.assets.get(handAssetIdFor(project.hand.style, project.hand.side));
  const pointHand = noHand ? null : lib.assets.get(poseHandAssetIdFor("point", project.hand.style, project.hand.side));
  const restHand = noHand ? null : lib.assets.get(poseHandAssetIdFor("rest", project.hand.style, project.hand.side));
  const eraserHand = noHand ? null : lib.assets.get(poseHandAssetIdFor("erase", project.hand.style, project.hand.side));
  if (!noHand && (!toolHand || !pointHand || !restHand || !eraserHand)) {
    throw new Error("the hand family is missing from the library");
  }
  // WP-H — the no-hand sentinel: an empty hand asset (the pose groups stay
  // empty; the applier hides the agent by the data-hand="none" stamp).
  const NONE_HAND: WhiteboardAsset = { id: "hand-none", svg: "", viewBox: { w: 140, h: 170 }, tags: ["hand"] };

  fs.mkdirSync(opts.outDir, { recursive: true });
  // P5 — THE TYPED PREFLIGHT PAIR, once per render, BEFORE any launch:
  // (1) the ffmpeg toolchain (assembly without ffmpeg is an opaque spawn
  // ENOENT mid-render — now a named ffmpeg-missing receipt with the install
  // remediation), (2) the browser itself — executable discovery FIRST
  // (a missing binary names the install step, not a launch stack trace),
  // then the launch under the ONE kernel launch-args law.
  await assertFfmpegAvailable("whiteboard");
  const { browser } = await launchRenderBrowser("whiteboard");

  const sceneFiles: SceneRenderResult[] = [];
  // W7 — the per-scene schedules (the SFX cue planner reads them after the
  // loop; the frame plan itself is untouched — SFX never affects frames).
  const eventsByScene: AnimationEvent[][] = [];
  // D6 — the per-scene genuineness receipts, collected in scene order.
  const genuinenessByScene: DrawingGenuineness[] = [];
  // WB-01 — the per-scene capability evidence rows (folded into the
  // render receipt below — the configured-vs-executed accounting).
  const capabilityRowsByScene: WhiteboardCapabilityExecutionEvidence[][] = [];
  // WB-SPRINT-01B-R WP2 — the per-scene ACTUAL capacity feasibility
  // evidence (the executed path's own typed §6 report + draw-event count +
  // the capability row's honest execution count) — collected in scene
  // order and returned on the result (the receipt publishes what RAN).
  const capacityFeasibilityRows: Array<{
    sceneId: string;
    drawEventCount: number;
    feasibility: ScheduleFeasibilityReport | null;
    schedulerExecutionCount: number;
  }> = [];
  // P2B — the per-scene choreography receipts, collected in scene order.
  let anyChoreography = false;
  const choreographyByScene: ChoreographyScenePrepReport[] = [];
  // WP6 — per-scene browser-lifecycle receipt: the intra-scene page
  // recycles + the sampled node RSS peak (MB). Additive observability.
  const lifecycleByScene: Array<{ sceneId: string; pageRecycles: number; peakRssMb: number }> = [];
  try {
    for (let si = 0; si < project.scenes.length; si++) {
      const scene = project.scenes[si];
      // Pre-flight already probed every VO and computed the durations the
      // estimator returned — reuse them so budget and render agree by
      // construction (never re-probe, never diverge). S87 slice 3: the
      // frames/delivered seconds come from the SHARED frame-quantized clock
      // (the same derivation the contract tracks carry) — the numbers are
      // identical to the old inline math by construction (frameCount), and
      // the clock is now the one source both the render and the contract
      // read.
      const durationMs = sceneMs[si];
      // P2B — THE PREPARATION SEAM (the integration milestone): when the
      // scene opts in, the Compiled Stroke IR's planned order is applied
      // through the shared `prepareChoreographyGeometry` — the SAME function
      // the editor preview runs (the parity law). The prepared map then
      // BINDS the scene's geometry name: every consumer below (the beat
      // compiler, the traced split, the carry, the camera, the compose
      // setup) reads THE scene's geometry, which when opted in IS the
      // prepared map. `beatSceneEvents` stays the only production entry —
      // the planner decides WHAT draws next; the timing kernel owns WHEN.
      // The pre-flight estimator above rides the base geometry: a
      // within-placement reorder changes neither the gap multiset nor the
      // weight multiset, so every derived clock is provably order-
      // insensitive for this transformation (the R2 proof, pinned by the
      // integration battery's estimator-equivalence check).
      const prep =
        scene.strokeChoreography === true
          ? prepareChoreographyGeometry({ scene, geometry: baseGeometry, extractedByAsset: lib.extracted, assetsByAsset: lib.assets })
          : null;
      // The prepared map BINDS the scene's `geometry` name — every consumer
      // below (the beat compiler, the traced split, the carry, the camera,
      // the compose setup, the frame applier) reads THE scene's geometry,
      // which when opted in IS the prepared map. The W2/W4/W6/W7 source
      // pins' one-source statement stays literally true.
      const geometry = prep ? prep.geometry : baseGeometry;
      anyChoreography = anyChoreography || prep !== null;
      choreographyByScene.push(
        prep?.report ?? {
          sceneId: scene.id,
          active: false,
          placements: [],
          workOrder: [],
          fallbackKeys: [],
          warnings: [],
          plans: {},
        },
      );
      // W2 — the semantic beat schedule: the scene's draws ride the
      // narration's sentences (the same beatSceneEvents the editor preview
      // runs — the one-source law). Explicit events stay senior inside;
      // a degenerate plan falls back to the fill law byte-for-byte.
      // W4 slice 3 — voiced scenes with sane anchors ride the SPOKEN
      // window (the strokes land on the words that introduce them);
      // anchorless scenes keep the estimator byte-for-byte.
      // WB-01 — the beat compiler's laws: the project's OWN stamp resolution
      // (resolveQualityLaws — the registry's one resolver) rides the compile,
      // byte-identical to the pre-WB-01 call. The ADMISSION's resolution is
      // pinned equal to this set (battery D2) and feeds the camera seam +
      // the evidence + the receipt below — one arithmetic, two consumers.
      // WP5 (Issue #120 defect 1) — the §6 feasibility verdict rides the
      // receipt's capability row (a refused window is never counted as
      // "executed"): the report travels with the events array through the
      // parallel choreography report map (the issue's own suggested shape —
      // the literal one-source call shape the W2/W4 source pins hold).
      const events = beatSceneEvents(scene, durationMs, geometry, assetTags, anchorsBySceneId.get(scene.id), assetMeta, resolveQualityLaws(project.qualityProfile), { fps: project.fps });
      const capacityFeasibility = choreographyReportOf(events);
      // G14 — the carry rect: the accumulated board this scene inherits
      // (resolved BEFORE the camera so the director can open on it). One
      // source with the editor preview (carryRectFor) — preview ≡ final.
      const prevScene = si > 0 ? project.scenes[si - 1] : null;
      const carryRect = carryRectFor(scene, prevScene, geometry);
      // G2 — the scene's EFFECTIVE camera: author keys stay senior; a
      // cameraless scene with a multi-beat story adopts the content-directed
      // keys (the same resolution the editor preview runs — preview ≡ final).
      // The keys ride frameAt's override; declined scenes stay cameraless
      // and keep the drift fallback byte-for-byte.
      // WB-01 — the resolved laws ride the seam NOW: the director
      // implements cameraArrivalHold/cameraDistanceTravel but NO production
      // call site ever passed them — the Phase 0 audit's configured-but-
      // never-executed finding. The SAME wiring lands in wb-canvas.
      const camKeys = effectiveCameraKeys(scene, project.width, project.height, durationMs, geometry, events, { assetTags, carryRect, laws: productionLaws });
      // WB-01 — the scene's capability evidence: derived PURELY from the
      // data this scene's execution already produced (the events, the
      // camera keys, the placements) — no second execution, no per-frame
      // logging (spec §6). The receipt states what RAN, not what was
      // merely configured.
      capabilityRowsByScene.push(
        capabilityEvidenceForScene(scene, durationMs, events, camKeys, productionConfig, capacityFeasibility)
      );
      // WB-SPRINT-01B-R WP2 — the executed path's own evidence: the draw
      // count the schedule ACTUALLY produced, the typed report the render's
      // beat compile returned, and the capacity row's honest execution
      // count (refused ⇒ 0 — the aggregate cannot read as executed).
      const capacityRow = capabilityRowsByScene[capabilityRowsByScene.length - 1].find(
        (r) => r.capabilityId === "capacityAwareScheduling"
      );
      capacityFeasibilityRows.push({
        sceneId: scene.id,
        drawEventCount: events.filter((e) => e.type === "draw_path").length,
        feasibility: capacityFeasibility,
        schedulerExecutionCount: capacityRow?.executionCount ?? 0,
      });
      eventsByScene.push(events);
      // P0 — the traced-remainder fade keys: the SAME tracedSplitForScene
      // derivation the scheduler just used (one source) — the setup pass
      // pre-hides these paths with the opacity marker the applier's fade
      // reads. Null split → empty set → byte-identical setup.
      const tracedSplit = tracedSplitForScene(scene, geometry, assetTags, durationMs, anchorsBySceneId.get(scene.id));
      const fadeKeys = new Set(tracedSplit?.remainder ?? []);
      // D6 — this scene's drawing-genuineness receipt (the no-false-success
      // law: the result STATES what was drawn progressively vs revealed).
      genuinenessByScene.push(drawingGenuineness(events, { glyphAssets, remainderKeys: fadeKeys }));
      const frames = clock.scenes[si].frames;
      // W6 — the carry plan: a continuous scene inherits the PREVIOUS
      // scene's ink, resolved as DATA at the previous scene's own clock
      // (the estimator's clamped value — the same one the frame budget
      // and the tracks read). The carried ink rides the same compose and
      // the same frame maps; clean scenes resolve null and take today's
      // path byte-for-byte. (prevScene/carryRect were resolved BEFORE the
      // camera — G14.)
      const carryPlan =
        prevScene && scene.board?.mode === "continuous"
          ? resolveCarriedInk(prevScene, sceneMs[si - 1], scene.board)
          : null;

      // Per-scene page recycling (the S75 E10 receipt): ONE page held across
      // the whole project grew until the 4GB worker's OOM killer fired —
      // two separate runs died mid-project (scene 2 frame 230/378, then
      // scene 4 frame 1/332) with no JS trace. A fresh context per scene
      // hands chromium's memory back at every scene boundary; the browser
      // itself (the expensive launch) is reused.
      //
      // WB-03B-R WP6 — INTRA-SCENE recycling: a single long scene (720
      // frames at 1080p) still OOMs the page — the reported crash was at
      // frame 684 of 720. Every WB_RENDER_RECYCLE_FRAMES the context is
      // rebuilt and the compose+setup passes re-run. DETERMINISM: both
      // passes are pure over (scene, project, geometry) — the re-stamped
      // page is pixel-identical to the one it replaces (the same law the
      // preview≡export parity harness pins), so the recycled frames are
      // byte-identical to a no-recycle run; the batteries pin it.
      let context = await browser.newContext({
        viewport: { width: project.width, height: project.height },
        deviceScaleFactor: 1,
      });
      // Security line 2: the page has no network, period.
      await context.route("**/*", (route) => route.abort());
      let page = await context.newPage();
      let pageRecycles = 0;
      let peakRss = process.memoryUsage().rss;
      const apply = async (frame: FrameState): Promise<void> => {
        await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(frame, project.width, project.height))})`);
      };
      try {
        opts.onProgress?.(`scene ${si + 1}/${project.scenes.length} ("${scene.id}"): composing`, si / project.scenes.length);
      const sceneTag = `scene ${si + 1} ("${scene.id}")`;
      // The compose gate: the setup pass (defs root + the hand pose groups
      // + dasharrays from OUR geometry + the index maps the applier
      // resolves through) must finish before frame 0 applies — the ONE
      // shared setup the P1-F parity harness also drives. PURE over
      // (scene, project, geometry) — the recycle re-runs it verbatim.
      const stampPage = async (): Promise<void> => {
        const composed = composeScene(scene, project, lib.assets, carryPlan);
        await withRenderGate(
          { engine: "whiteboard", gate: "page-load", detail: `${sceneTag} (page ${pageRecycles + 1})` },
          () => page.setContent(composed.html, { waitUntil: "load" }),
        );
        await withRenderGate(
          { engine: "whiteboard", gate: "compose", detail: `${sceneTag} setup pass` },
          () =>
            setupScenePage(page, {
              composed,
              fadeKeys,
              geometry,
              toolHand: toolHand ?? NONE_HAND,
              pointHand: pointHand ?? NONE_HAND,
              restHand: restHand ?? NONE_HAND,
              eraserHand: eraserHand ?? NONE_HAND,
              handScale: project.hand.scale,
              handNone: noHand,
              // G3 — the hand's rotation-wobble scale (photo = 0.35: a steady
              // scribe hand; every other style = 1 = the legacy breathe).
              handTrembleScale: handTrembleScaleFor(project.hand.style),
              // The premium pressure registry (spec P1): built from the SAME
              // assetRoles the plan's hand poses ride — one role source, two
              // consumers. Empty unless the project's laws enable pressure.
              ...(productionLaws.pressureProfiles
                ? { roleRows: [...composed.pathAssetIds].map(([key, assetId]) => {
                    const r = assetRoles?.get(assetId);
                    return [key, r === "label" ? "label" : r === "arrow" ? "arrow" : r === "emphasis" ? "emphasis" : r === "fill" ? "fill" : "outline"] as [string, string];
                  }) }
                : {}),
            }),
        ); // — the compose gate closes here
      };
      await stampPage();

      const framesDir = path.join(opts.outDir, `scene-${si + 1}-frames`);
      fs.mkdirSync(framesDir, { recursive: true });
      for (let f = 0; f < frames; f++) {
        if (f > 0 && f % WB_RENDER_RECYCLE_FRAMES === 0) {
          // WP6 — hand the page's chromium memory back mid-scene, then
          // re-stamp an identical page (pure compose+setup — byte-identical).
          await context.close().catch(() => {});
          pageRecycles++;
          context = await browser.newContext({
            viewport: { width: project.width, height: project.height },
            deviceScaleFactor: 1,
          });
          await context.route("**/*", (route) => route.abort());
          page = await context.newPage();
          await stampPage();
        }
        const tMs = (f / project.fps) * 1000;
        const frameDetail = `${sceneTag} frame ${f}`;
        await withRenderGate(
          { engine: "whiteboard", gate: "apply", detail: frameDetail },
          () => apply(frameAt(project, scene, events, geometry, tMs, carryPlan, assetRoles, camKeys)),
        );
        await withRenderGate(
          { engine: "whiteboard", gate: "screenshot", detail: frameDetail },
          () =>
            page.screenshot({
              path: path.join(framesDir, `f${String(f).padStart(5, "0")}.jpg`),
              type: "jpeg",
              quality: 92,
              clip: { x: 0, y: 0, width: project.width, height: project.height },
            }),
        );
        if (f % 24 === 0) {
          const rss = process.memoryUsage().rss;
          if (rss > peakRss) peakRss = rss;
          opts.onProgress?.(
            `${sceneTag}: frame ${f + 1}/${frames}`,
            (si + (f + 1) / frames) / project.scenes.length,
          );
        }
      }

      lifecycleByScene.push({
        sceneId: scene.id,
        pageRecycles,
        peakRssMb: Math.round((peakRss / (1024 * 1024)) * 10) / 10,
      });

      // Encode the scene: frames (+ VO when present). Music joins at assembly.
      // voResolved carries the LOUDNESS-CONTRACT slots — see normalizeVoSlot.
      const voPath = voResolved.get(scene.id) ?? null;
      // S87 slice 5 (the acceptance battery's find): when ANY scene carries
      // VO, EVERY scene file must carry an audio stream — the concat
      // demuxer is stream-homogeneous, and a silent scene ahead of a
      // voiced one left [0:a] matching no streams at the amix seam (a
      // mixed-VO project — a user voicing scenes 2..n of n — crashed the
      // assembly). VO-less scenes fill with anullsrc under the same
      // apad/-t bounds; a FULLY silent project keeps today's video-only
      // shape (the silent-draft law unchanged).
      const silentFill = !voPath && anyVoAudio;
      const sceneFile = path.join(opts.outDir, `scene-${si + 1}.mp4`);
      const durSec = clock.scenes[si].deliveredSec;
      const args: string[] = [
        "-y",
        "-framerate", String(project.fps),
        "-i", path.join(framesDir, "f%05d.jpg"),
      ];
      if (voPath) args.push("-i", voPath);
      else if (silentFill) args.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");
      args.push(
        "-filter_complex", "[0:v]format=yuv420p[v]",
        "-map", "[v]",
        // apad (not -shortest): the VO must PAD to the scene duration so the
        // estimator's 350ms tail survives as the last stroke's hold. -shortest
        // truncated the video to the VO and ate the tail — the S75 E10
        // receipt: 1623 budgeted frames, 1578 delivered (every scene 9
        // frames short; the pre-flight frame budget lied by construction).
        // Use sample-exact lossless intermediates. Concatenating AAC slots
        // adds encoder priming at every boundary. Encode AAC once at delivery.
        ...((voPath || silentFill) ? ["-map", "1:a", "-c:a", "alac", "-ar", "48000", "-ac", "2",
          "-af", `aresample=48000,apad,atrim=end_sample=${Math.round(durSec * 48000)}`] : []),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "19",
        "-t", durSec.toFixed(6),
        sceneFile,
      );
      await runFfmpeg(args, `${sceneTag} encode`);
      fs.rmSync(framesDir, { recursive: true, force: true });
      sceneFiles.push({ sceneId: scene.id, durationMs: sceneTotalsMs[si], frames, file: sceneFile });
      } finally {
        // The scene's chromium memory goes back to the OS here — the
        // recycling that keeps the 4GB worker alive across the project.
        await context.close().catch(() => {});
      }
    }

    // Final assembly: concat + the music bed (or stream copy when silent).
    // S87 slice 3 — the assembly total reads the shared clock (the exact
    // sum of delivered per-scene seconds) and the CONTRACT assert holds the
    // plan to it: if anyone ever edits the loop math away from the clock,
    // the render refuses here instead of shipping a desynced projection.
    const finalFile = path.join(opts.outDir, "final.mp4");
    const totalSec = clock.scenes.reduce((a, s) => a + s.deliveredSec, 0);
    if (Math.abs(plan.totalSec - Math.round(totalSec * 100) / 100) > 0.001) {
      throw new Error(
        "the whiteboard assembly clock diverged from the timeline contract — an engine bug, not a project problem"
      );
    }
    const listFile = path.join(opts.outDir, "concat.txt");
    fs.writeFileSync(listFile, sceneFiles.map((s) => `file '${path.resolve(s.file)}'`).join("\n") + "\n");

    // W1N — the stitch-clock narration evidence, measured BEFORE the bed
    // rides (the story lane's law: the final's ducked bed makes onset
    // detection on the mixed artifact unreliable — the base is the ONLY
    // honest measurement point). The whiteboard's VO starts at the scene
    // cut (no LEAD_SEC — the encode maps the VO at scene start), so the
    // expectation per scene is concatStart + the scene WAV's own onset.
    // Any unknowable onset (missing/non-speech WAV) skips the evidence
    // entirely — the check is not emitted, never fabricated.
    let narrationAlignment: NarrationAlignmentEvidence | null = null;
    if (anyVoAudio) {
      try {
        const onsets = await Promise.all(
          clock.scenes.map(async (_cs, i) => {
            const voPath = voResolved.get(project.scenes[i].id);
            return voPath ? await measureSpeechOnset(voPath) : null;
          })
        );
        if (onsets.every((o) => o != null)) {
          let start = 0;
          const windows = clock.scenes.map((cs, i) => {
            const w = {
              startSec: Math.round(start * 1000) / 1000,
              durSec: Math.round(cs.deliveredSec * 1000) / 1000,
              expectedOnsetSec: Math.round((start + (onsets[i] as number)) * 1000) / 1000,
            };
            start += cs.deliveredSec;
            return w;
          });
          const basePath = path.join(opts.outDir, "vo-base.wav");
          await runFfmpeg([
            "-y", "-v", "error",
            "-f", "concat", "-safe", "0",
            "-i", listFile,
            "-vn", "-c:a", "pcm_s16le",
            basePath,
          ], "vo base concat (alignment evidence)");
          narrationAlignment = await measureNarrationAlignment({ basePath, windows });
        }
      } catch {
        narrationAlignment = null; // the honest skip — never a dead render
      }
    }

    // W7 — the SFX layer (project.sfxOn, decision §10.4): the cue plan is
    // PURE over the SAME clock the picture used; the layer assembles per
    // scene (the amix graph's wall), concats, and rides the final mix
    // under the unchanged contract. Audio-only — frames never depend on it.
    let sfxFile: string | null = null;
    if (project.sfxOn) {
      const { cues, startMsByScene } = whiteboardSfxCues(project, clock, eventsByScene);
      const sfxDir = path.join(opts.outDir, "sfx");
      fs.mkdirSync(sfxDir, { recursive: true });
      const parts: string[] = [];
      for (let i = 0; i < project.scenes.length; i++) {
        const part = path.join(sfxDir, `sfx-${i + 1}.wav`);
        await buildSceneSfxFile(
          cues.filter((c) => c.sceneIndex === i),
          startMsByScene[i],
          clock.scenes[i].deliveredSec,
          part
        );
        parts.push(part);
      }
      sfxFile = path.join(opts.outDir, "sfx.wav");
      // -y: a re-render into an outDir that still carries the previous
      // run's sfx.wav must NOT wedge on ffmpeg's interactive overwrite
      // prompt (the runner never feeds stdin — the wedged-concat receipt
      // from the demo assemble re-run). Every other ffmpeg arg list in
      // this file already leads with -y; this one now does too.
      await runFfmpeg([
        "-y",
        ...parts.flatMap((p) => ["-i", p]),
        "-filter_complex", `concat=n=${parts.length}:v=0:a=1[a]`,
        "-map", "[a]", "-c:a", "pcm_s16le",
        sfxFile,
      ], "sfx layer concat");
    }
    // MD-1 — the shared engine bed contract. The SFX stage (W7) rides as an
    // extra amix input AFTER the bed (music keeps input 1 — the story
    // contract's slot; the SFX label moves when the bed is absent), and the
    // final mix flows through the SAME assembleEngineFinal contract the
    // graphics lane rides: the resolved gain/fades/ducking from the shared
    // audiomix primitives, then measure-then-normalize to −16 LUFS / −1 dBTP
    // before the final lands. Nothing to mix keeps the concat stream-copy.
    const sfxLabel = bed ? "[2:a]" : "[1:a]";
    const sfxStage: EngineSfxStage | null = sfxFile
      ? { inputArgs: ["-i", sfxFile], chains: [], labels: [sfxLabel] }
      : null;
    const audio = await assembleEngineFinal({
      concatList: listFile,
      finalFile,
      totalSec,
      bed,
      hasVo: anyVoAudio,
      sfx: sfxStage,
      targets: audioTargets,
      runFfmpeg,
    });
    // E-contract — the sentence-level CAPTION cues: derived from the
    // CANONICAL beat windows (the same sentence slices the drawing beats
    // ride; voiced scenes ride their measured word anchors) and stitched
    // onto the DELIVERED clock (the frame-quantized scene starts). Never a
    // separate guessed clock. The fail-closed validation rides the result
    // (bounds + monotonic + overlap screens; the manifest publishes it).
    const captionCues = project.scenes.flatMap((scene, i) => {
      const sceneStartMs = clock.scenes[i].startSec * 1000;
      return captionCuesForScene(scene, sceneTotalsMs[i], anchorsBySceneId.get(scene.id)).map((c) => ({
        id: c.id,
        sceneId: scene.id,
        text: c.text,
        startSec: Math.round(sceneStartMs + c.startMs) / 1000,
        durationSec: Math.round(Math.max(0.4, c.endMs - c.startMs)) / 1000,
      }));
    });
    const captionValidation = validateCaptionCues(captionCues, { durationSec: totalSec });
    // WB-01 — THE PRODUCTION RECEIPT (spec §6 + §8): the resolved
    // configuration, the folded capability evidence, and the content-
    // sensitive production identity bound to THIS render.
    const productionIdentity: WhiteboardProductionIdentity = computeWhiteboardProductionIdentity({
      project,
      resolvedConfig: productionConfig,
      assetRows: productionAssetRows,
      rendererIdentity: whiteboardRendererIdentity(),
    });
    return {
      scenes: sceneFiles,
      file: finalFile,
      tracks,
      plan,
      expectedCuts,
      boardModes: project.scenes.map((s) => s.board?.mode ?? "clean"),
      genuineness: genuinenessByScene,
      audio,
      narrationAlignment,
      captions: { cues: captionCues, validation: captionValidation },
      /** F-contract — the delivery profile the render mixed and framed for. */
      deliveryProfile: delivery.id,
      // P2B — the choreography receipts: present ONLY when a scene opted in
      // (the additive law — a legacy project's result shape is unchanged).
      choreography: anyChoreography ? choreographyByScene : null,
      // WB-01 — the production receipt: the config that RAN, the laws'
      // configured-vs-executed accounting, and the artifact's production
      // identity (the mp4 binds to this digest — reproduction.md pins it).
      production: {
        config: productionConfig,
        capabilityEvidence: aggregateWhiteboardCapabilityEvidence(capabilityRowsByScene.flat()),
        identity: productionIdentity,
        productionHash: whiteboardProductionHash(productionIdentity),
      },
      // WB-SPRINT-01B-R WP2 — the per-scene ACTUAL feasibility evidence
      // (the executed path's own typed reports, in scene order).
      capacityFeasibilityByScene: capacityFeasibilityRows,
      // WP6 — the browser-lifecycle receipt (additive observability).
      lifecycle: lifecycleByScene,
    };
  } finally {
    // Slice 2 — the tolerant shutdown: by the time this finally runs the
    // render result is already computed and on disk; a hung or rejecting
    // close must never bury it (the pre-slice failure mode) or wedge the
    // worker forever.
    await closeBrowserTolerantly(browser, { label: "whiteboard-render" });
  }
}