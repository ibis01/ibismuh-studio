// The WHITEBOARD QUALITY PROFILES — the versioned quality-policy layer the
// VideoScribe/Doodly-standards spec (docs/whiteboard/, 2026-12) names as its
// implementation step 1: "Add the premium profile schema and versioned
// quality-policy object without changing legacy output."
//
// THE SHAPE: a quality profile is a CLOSED set of drawing-performance LAWS
// (tangent-aware hand orientation, pose-family wrist response, phased pen-up
// travel, ink-aware tail parking, contact shadow, payload-safe occlusion,
// role pressure profiles, handwriting variants, micro-pauses, minor-prop
// fast reveal, camera arrival holds + distance-derived travel, rhetorical
// accents). Each law rides an EXISTING seam (timing.ts handAt/frameAt, the
// wb-page applier, the beat compiler, the camera director) — no second
// timeline, no second compositor, no parallel hand engine (the spec's
// preserve-the-one-source-law rule).
//
// THE ADDITIVE LAW (the `motion` field precedent, storyboard.ts): a project
// WITHOUT `qualityProfile` resolves to every law OFF — the legacy frame
// plan, byte for byte. The profile id is a STAMP on the project (like the
// P5 visual-profile stamp); the laws are read at plan/compose time through
// resolveQualityLaws.
//
// THE HONEST CONTRACT: an unknown profile id does NOT silently fall back —
// the validator refuses it (authored intent is honored or refused, never
// silently degraded), while resolveQualityLaws treats unknown as legacy-off
// so a stale id can never half-enable laws.
//
// THE VERSION STAMPS: every profile carries the policy version plus the
// sub-law versions (timing law, hand library, camera policy) and the caller
// can record the asset-manifest hash + output dimensions alongside (see
// WhiteboardQualityRecord) — the spec's explainability requirement: a
// quality change is attributable, and regression triage stays separate from
// creative iteration.

/** The quality-policy version — bump when any law's ARITHMETIC changes
 *  (the qc-policy.ts QC_POLICY_VERSION discipline). */
export const WB_QUALITY_POLICY_VERSION = "wbq-v1";

/** Sub-law versions — pinned so a frame change is attributable to the layer
 *  that moved (the spec's profile-record fields). */
export const WB_TIMING_LAW_VERSION = "timing-naturalist-v1";
/** WB-03B-R WP1 — the photo style's ART swapped to the photographic raster
 *  (photo-hand-raster.ts, sha-pinned there); the follow math, poses, tremble
 *  and scale laws are untouched. A frame-moving change → the version moves
 *  → every production identity moves with it. */
export const WB_HAND_LIBRARY_VERSION = "hand-library-g3-photo-v1";
export const WB_CAMERA_POLICY_VERSION = "camera-policy-g8-v1";

/** The closed law set. Every field defaults to false (legacy) — a profile
 *  is a list of what it TURNS ON, nothing else. */
export interface WhiteboardQualityLaws {
  /** Stable neighborhood tangent + curvature-aware smoothing for the hand
   *  orientation (timing.ts stableStrokeAngle). */
  tangentOrientation: boolean;
  /** Orientation-class pose families: the wrist response (gain/clamp) is
   *  selected from the tangent class + curvature, not one global gain. */
  poseFamilies: boolean;
  /** Phased pen-up travel: anticipation lift → eased arc → braking →
   *  settle (timing.ts travel block). */
  easedTravel: boolean;
  /** The tail park point avoids the finished/carried ink bounds. */
  inkAwarePark: boolean;
  /** The hand's contact shadow (a depth cue under the hand, over ink). */
  contactShadow: boolean;
  /** Pen-up travel and parking avoid freshly revealed payload rectangles
   *  (key words, marks, focal faces). */
  payloadOcclusion: boolean;
  /** Role-aware pressure/width profiles in the page applier (replaces the
   *  single breathe constant for premium projects). */
  pressureProfiles: boolean;
  /** Handwriting variants: deterministic per-occurrence baseline drift,
   *  kerning jitter and glyph rotation on glyph-outline text (compose
   *  time), bounded inside the legibility budget. */
  glyphVariants: boolean;
  /** Budgeted micro-pauses at meaningful points (the beat compiler). */
  microPauses: boolean;
  /** Minor props (un-targeted emphasis/fill decor) compress their draw
   *  share so they never consume the narration payload's window. */
  minorPropFastReveal: boolean;
  /** Every camera move keeps a post-arrival pause before the beat's pen
   *  lands (camera-director.ts). */
  cameraArrivalHold: boolean;
  /** Camera travel duration derives from distance + scale change (not the
   *  flat available-window cap). */
  cameraDistanceTravel: boolean;
  /** Rhetorical accents: the beat compiler's mark choice reads the
   *  rhetorical field (claim → check, mechanism/comparison → arrow) under
   *  the one-accent-per-scene budget. */
  rhetoricalAccents: boolean;
  // ---- WB-03B — professional hand realism, drawing choreography and
  // ---- camera direction. Additive laws (default off; legacy byte-identical).
  /** Natural drawing velocity (WB-03B §5): the curvature-aware,
   *  acceleration-constrained distance-to-time law. ONE evaluation feeds
   *  the ink front (dash/reveal masks), the reveal and the hand — the
   *  lockstep law survives because every consumer reads the same LUT.
   *  Off = the S139 sine penProgress (byte-identical). */
  naturalVelocity: boolean;
  /** Connected-pen flow (WB-03B §6): strokes that share a tip (junction
   *  within the connected epsilon) keep CONTACT — no pen lift, no
   *  re-acceleration — and the hand ships a `phase` field (the measurable
   *  ENTER/APPROACH/CONTACT/DRAW/LIFT/TRAVEL/EXIT/HIDDEN state machine).
   *  Off = the W7 travel block verbatim (byte-identical). */
  connectedPenFlow: boolean;
  /** Fill-guide sweep choreography (WB-03B §9): fill guides ride the
   *  sweep velocity profile (steadier, broader) so color appears through
   *  convincing marker sweeps — never an abrupt object appearance, never
   *  outside the certified reveal. Off = fill guides ride the outline
   *  profile (byte-identical). */
  fillSweeps: boolean;
  /** Hand exit (WB-03B §11): the tail hand leaves the board after the
   *  final authorized stroke — lift, glide out, HIDE — and the finished
   *  artwork holds with no stationary hand. Off = the P0-A on-board park
   *  (byte-identical). */
  handExit: boolean;
  /** Capacity-aware semantic scheduling (WB-03B-S): the beat compiler's
   *  fill rides the §3 capacity estimate + the §4 ordered negotiation
   *  (merge continuous guides → eliminate pen-ups → redistribute across
   *  windows → scene slack → pauses → authorized clock extension → typed
   *  conflict) instead of the weight-fit + 30 ms floor compression. The
   *  schedule emits the §6 feasibility contract alongside the events.
   *  Requires naturalVelocity (the ONE LUT). Off = the legacy fit
   *  arithmetic byte-for-byte. */
  capacityAwareScheduling: boolean;
}

export type WhiteboardQualityLawName = keyof WhiteboardQualityLaws;

/** The closed profile ids. `legacy` exists so a caller can name the OFF set
 *  explicitly (receipts, kits); absence still means legacy. */
export const WHITEBOARD_QUALITY_PROFILE_IDS = [
  "whiteboard-legacy-v1",
  "whiteboard-standard-v1",
  "whiteboard-premium-v1",
  // WB-03B — the drawing-performance tiers (the milestone's own arms; the
  // pre-existing tiers keep their exact law sets so the premium meaning,
  // the professional-creation lane and every frozen baseline stay put).
  "whiteboard-wb03b-performance-v1",
  "whiteboard-wb03b-directed-v1",
  // WB-03B-S — the capacity-aware semantic scheduler tier (the directed
  // production laws + the §3/§4/§6 capacity negotiation).
  "whiteboard-wb03bs-capacity-v1",
] as const;

export type WhiteboardQualityProfileId = (typeof WHITEBOARD_QUALITY_PROFILE_IDS)[number];

export interface WhiteboardQualityProfileMeta {
  id: WhiteboardQualityProfileId;
  /** The policy version this profile's law set was authored against. */
  version: string;
  /** What the profile is FOR (one line, honest scope). */
  description: string;
  laws: WhiteboardQualityLaws;
  /** The sub-law version stamps (timing / hand library / camera policy). */
  versions: {
    timing: string;
    hand: string;
    camera: string;
  };
}

const OFF: WhiteboardQualityLaws = {
  tangentOrientation: false,
  poseFamilies: false,
  easedTravel: false,
  inkAwarePark: false,
  contactShadow: false,
  payloadOcclusion: false,
  pressureProfiles: false,
  glyphVariants: false,
  microPauses: false,
  minorPropFastReveal: false,
  cameraArrivalHold: false,
  cameraDistanceTravel: false,
  rhetoricalAccents: false,
  naturalVelocity: false,
  connectedPenFlow: false,
  fillSweeps: false,
  handExit: false,
  capacityAwareScheduling: false,
};

function laws(on: Partial<WhiteboardQualityLaws>): WhiteboardQualityLaws {
  return { ...OFF, ...on };
}

const VERSIONS = {
  timing: WB_TIMING_LAW_VERSION,
  hand: WB_HAND_LIBRARY_VERSION,
  camera: WB_CAMERA_POLICY_VERSION,
} as const;

export const WHITEBOARD_QUALITY_PROFILES: Record<
  WhiteboardQualityProfileId,
  WhiteboardQualityProfileMeta
> = {
  "whiteboard-legacy-v1": {
    id: "whiteboard-legacy-v1",
    version: WB_QUALITY_POLICY_VERSION,
    description:
      "The frozen house behavior — every premium law off; the byte-identical baseline the blind kit scores against.",
    laws: OFF,
    versions: VERSIONS,
  },
  "whiteboard-standard-v1": {
    id: "whiteboard-standard-v1",
    version: WB_QUALITY_POLICY_VERSION,
    description:
      "The low-risk tier: ink-aware parking, contact shadow and arrival holds only — no line-geometry, glyph or timing change.",
    laws: laws({
      inkAwarePark: true,
      contactShadow: true,
      cameraArrivalHold: true,
    }),
    versions: VERSIONS,
  },
  "whiteboard-premium-v1": {
    id: "whiteboard-premium-v1",
    version: WB_QUALITY_POLICY_VERSION,
    description:
      "The full drawing-performance tier: tangent-aware orientation, pose families, phased travel, ink-aware parking, contact shadow, payload occlusion, role pressure, glyph variants, micro-pauses, minor-prop reveal, camera arrival holds + distance travel, rhetorical accents.",
    laws: laws({
      tangentOrientation: true,
      poseFamilies: true,
      easedTravel: true,
      inkAwarePark: true,
      contactShadow: true,
      payloadOcclusion: true,
      pressureProfiles: true,
      glyphVariants: true,
      microPauses: true,
      minorPropFastReveal: true,
      cameraArrivalHold: true,
      cameraDistanceTravel: true,
      rhetoricalAccents: true,
    }),
    versions: VERSIONS,
  },
  // ---- WB-03B — the two drawing-performance tiers (spec §12's arms C/D).
  // C (performance): the natural-motion laws only — velocity, pen-up flow,
  // fill sweeps, orientation. D (directed): C plus the presentation laws —
  // camera holds + distance travel, ink-aware parking, contact shadow,
  // payload occlusion and the hand exit.
  "whiteboard-wb03b-performance-v1": {
    id: "whiteboard-wb03b-performance-v1",
    version: WB_QUALITY_POLICY_VERSION,
    description:
      "WB-03B arm C — natural drawing performance: curvature-aware velocity, connected pen flow, fill sweeps, tangent orientation, pose families, phased travel, role pressure.",
    laws: laws({
      tangentOrientation: true,
      poseFamilies: true,
      easedTravel: true,
      pressureProfiles: true,
      naturalVelocity: true,
      connectedPenFlow: true,
      fillSweeps: true,
    }),
    versions: VERSIONS,
  },
  "whiteboard-wb03b-directed-v1": {
    id: "whiteboard-wb03b-directed-v1",
    version: WB_QUALITY_POLICY_VERSION,
    description:
      "WB-03B arm D — directed production: arm C plus camera arrival holds + distance travel, ink-aware parking, contact shadow, payload occlusion and the hand exit (the final presentation hides the hand).",
    laws: laws({
      tangentOrientation: true,
      poseFamilies: true,
      easedTravel: true,
      pressureProfiles: true,
      naturalVelocity: true,
      connectedPenFlow: true,
      fillSweeps: true,
      inkAwarePark: true,
      contactShadow: true,
      payloadOcclusion: true,
      cameraArrivalHold: true,
      cameraDistanceTravel: true,
      handExit: true,
    }),
    versions: VERSIONS,
  },
  "whiteboard-wb03bs-capacity-v1": {
    id: "whiteboard-wb03bs-capacity-v1",
    version: WB_QUALITY_POLICY_VERSION,
    description:
      "WB-03B-S — the capacity-aware semantic scheduler: the directed production laws plus the schedule-capacity negotiation (per-guide capacity estimate, ordered timing options, frame observability classification, the typed feasibility contract).",
    laws: laws({
      tangentOrientation: true,
      poseFamilies: true,
      easedTravel: true,
      pressureProfiles: true,
      naturalVelocity: true,
      connectedPenFlow: true,
      fillSweeps: true,
      inkAwarePark: true,
      contactShadow: true,
      payloadOcclusion: true,
      cameraArrivalHold: true,
      cameraDistanceTravel: true,
      handExit: true,
      capacityAwareScheduling: true,
    }),
    versions: VERSIONS,
  },
};

/** The WB-03B-era law names — the additive §5/§6/§9/§11 set (WB-03B) plus
 *  the WB-03B-S capacity scheduler. Exported so the registries' own battery
 *  pins the premium tier against THESE only (the P0 law set) without
 *  silently adopting the drawing-performance laws: premium's meaning stays
 *  frozen — these laws ride the dedicated tiers, never premium. */
export const WB03B_LAW_NAMES = [
  "naturalVelocity",
  "connectedPenFlow",
  "fillSweeps",
  "handExit",
  "capacityAwareScheduling",
] as const satisfies readonly (keyof WhiteboardQualityLaws)[];

/** Resolve a profile id → meta, or null when unknown (the caller decides:
 *  the VALIDATOR refuses an authored unknown; resolveQualityLaws degrades
 *  to legacy-off so a stale stamp can never half-enable laws). PURE. */
export function resolveWhiteboardQualityProfile(
  id: string | undefined | null
): WhiteboardQualityProfileMeta | null {
  if (!id) return null;
  return (WHITEBOARD_QUALITY_PROFILES as Record<string, WhiteboardQualityProfileMeta | undefined>)[id] ?? null;
}

/** The law set a project RIDES: absent or unknown stamp → every law off
 *  (byte-identical legacy). The ONE resolver every seam consumes. PURE. */
export function resolveQualityLaws(
  qualityProfile: string | undefined | null
): WhiteboardQualityLaws {
  const meta = resolveWhiteboardQualityProfile(qualityProfile);
  return meta ? { ...meta.laws } : { ...OFF };
}

// ---------------------------------------------------------------------------
// The quality record — the spec's explainability fields, computable at
// render/planner time and written into receipts (pure; the caller owns IO).
// ---------------------------------------------------------------------------

export interface WhiteboardQualityRecord {
  profile: WhiteboardQualityProfileId | "unprofiled";
  policyVersion: string;
  timingLawVersion: string;
  handLibraryVersion: string;
  cameraPolicyVersion: string;
  /** FNV-1a (hex) over the sorted asset manifest — the asset-manifest hash
   *  the spec requires on every quality record. */
  assetManifestHash: string;
  width: number;
  height: number;
  fps: number;
  /** The law names that are ON — the receipt shows the toggle, not just
   *  the id (triage reads the delta, not a lookup). */
  lawsOn: WhiteboardQualityLawName[];
}

/** FNV-1a 32-bit, hex — the house fingerprint pattern (storyboard.ts's
 *  eventFingerprint). PURE + dependency-free so any lane can hash. */
export function fnv1aHex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** The asset-manifest fingerprint: stable across map iteration orders —
 *  sorted ids, and per asset the sorted path ids + lengths (the geometry
 *  the pen rides), so any asset or stroke change moves the hash. PURE. */
export function assetManifestHash(
  assets: Iterable<{ id: string; paths: Iterable<{ id: string; length: number }> }>
): string {
  const rows: string[] = [];
  for (const a of assets) {
    const paths = [...a.paths]
      .map((p) => `${p.id}:${Math.round(p.length * 100) / 100}`)
      .sort()
      .join("|");
    rows.push(`${a.id}#${paths}`);
  }
  return fnv1aHex(rows.sort().join("\n"));
}

/** Build the quality record for one render. PURE — the caller supplies the
 *  geometry rows (buildGeometry's map) and the project's own dims. */
export function buildWhiteboardQualityRecord(
  qualityProfile: string | undefined | null,
  geometry: Map<string, { paths: Map<string, { lengths: number[] }[]> }> | null,
  dims: { width: number; height: number; fps: number }
): WhiteboardQualityRecord {
  const meta = resolveWhiteboardQualityProfile(qualityProfile);
  const manifest = geometry
    ? assetManifestHash(
        [...geometry.entries()].map(([id, geo]) => ({
          id,
          paths: [...geo.paths.entries()].map(([pid, segs]) => ({
            id: pid,
            length: segs.reduce((acc, s) => acc + (s.lengths[s.lengths.length - 1] ?? 0), 0),
          })),
        }))
      )
    : "no-geometry";
  const laws = meta ? meta.laws : OFF;
  return {
    profile: meta ? meta.id : "unprofiled",
    policyVersion: meta ? meta.version : WB_QUALITY_POLICY_VERSION,
    timingLawVersion: VERSIONS.timing,
    handLibraryVersion: VERSIONS.hand,
    cameraPolicyVersion: VERSIONS.camera,
    assetManifestHash: manifest,
    width: dims.width,
    height: dims.height,
    fps: dims.fps,
    lawsOn: (Object.keys(laws) as WhiteboardQualityLawName[]).filter((k) => laws[k]),
  };
}
