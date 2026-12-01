// W-review (Phase C, the external review 2026-12-01 §2) — the blind
// review SERVICE.
//
// THE BOUNDARY (the review's own law, restated as architecture): automate
// kit creation, blinding, distribution, data collection, statistics and
// auditability — NEVER the human score itself. An LLM may triage defects
// elsewhere; nothing in this module scores a video.
//
// The review surface this module backs:
//   • Sessions are minted from an IMMUTABLE MANIFEST (the exact artifact
//     hashes, the rubric version, the runtime receipt) — the session is
//     bound to manifestHash, and the receipt later binds to the exact
//     scores counted (rawScoresHash) and the exact key unmasked (keyHash).
//   • Artifacts are OPAQUE: reviewers see a code and a clip, never an
//     aspect, a branch, a commit, a stage, a "before/after", a filename.
//     The code→truth key lives in the session row (server-side only) —
//     reviewer-facing queries never select it.
//   • Every reviewer gets a DIFFERENT deterministic presentation order
//     (permutationFor, seeded per assignment) and the SAME order on every
//     reload — the reliability precondition.
//   • Reviewers reach their sheet through a per-assignment TOKEN (no org
//     account needed — independent reviewers are the point); the row
//     stores only sha256(token) (a leaked DB never leaks review links).
//   • Submissions are versioned, never silently overwritten: an amendment
//     is a NEW version; the aggregate counts the latest, the history
//     stays queryable.
//   • Events (playback starts/completes, sheet opens, submits) are audit
//     evidence, never attention proof — the reliable evidence is the
//     independent submitted score and the immutable session record.
//   • Unmask is operator-gated (all submitted OR the deadline passed) and
//     produces the signed receipt: per-dimension means/medians/minima,
//     per-reviewer composites, below-floor counts, Krippendorff's ORDINAL
//     alpha, and the verdict law (composite ≥ 4/5 with no dimension mean
//     below the floor and ≥ 3 reviewers — alpha is a diagnostic, never an
//     eraser of a failing mean).
//
// Pure core (unit-pinned) + DB shell (the routes call the shell).

import { createHash, randomBytes } from "node:crypto";
import { db } from "../../db";
import { canonicalStringify, sha256Hex } from "../canonical";

// ---------------------------------------------------------------------------
// The frozen instrument (single source: benchmark-scenarios' pin)
// ---------------------------------------------------------------------------

/** The nine rubric dimensions — re-exported from the module the unit
 * battery freezes (one source: "the nine rubric dimensions are frozen in
 * the module"). The review SERVICE never redefines the instrument. */
import { W1_RUBRIC_DIMENSIONS } from "../whiteboard/benchmark-scenarios";
export const REVIEW_DIMENSIONS: readonly string[] = W1_RUBRIC_DIMENSIONS;

/** The rubric's scale: 1..5. */
export const REVIEW_SCORE_MIN = 1;
export const REVIEW_SCORE_MAX = 5;
/** The release gate's composite floor (the standing ≥4/5 law). */
export const REVIEW_COMPOSITE_FLOOR = 4.0;
/** The dimension-mean floor: a dimension averaging below this fails the
 * release even when the composite passes — "do not average away a
 * catastrophic defect". */
export const REVIEW_DIMENSION_FLOOR = 3.5;
/** The standing gate's minimum independent reviewers. */
export const REVIEW_MIN_REVIEWERS = 3;
/** A review note is capped (a note, not an essay). */
export const REVIEW_NOTE_MAX = 500;

// ---------------------------------------------------------------------------
// The opaque codes + the per-reviewer permutation (pure)
// ---------------------------------------------------------------------------

/** One opaque artifact code: FNV-1a over the manifest hash + index —
 * stable per manifest, revealing nothing (not order, not aspect, not
 * count-relative position: the code is minted BEFORE the permutation is
 * applied and the map is server-side). */
export function reviewOpaqueCode(manifestHash: string, index: number): string {
  let h = 0x811c9dc5;
  const s = `${manifestHash}::${index}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const fp = (h >>> 0).toString(16).padStart(8, "0");
  return `RV-${fp}`;
}

/** Deterministic per-reviewer presentation order: Fisher–Yates over
 * [0..count) driven by a string-seeded xorshift32. The same seed always
 * yields the same order (reload-stable); different seeds decorrelate.
 * (This is determinism with decorrelation, NOT crypto.) */
export function permutationFor(count: number, seed: string): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let state = (h >>> 0) || 0x9e3779b9;
  const next = (): number => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state;
  };
  for (let i = count - 1; i > 0; i--) {
    const j = next() % (i + 1);
    const t = order[i];
    order[i] = order[j];
    order[j] = t;
  }
  return order;
}

// ---------------------------------------------------------------------------
// Submission validation (pure, fail-closed)
// ---------------------------------------------------------------------------

export interface ScoreRowInput {
  artifactCode: string;
  dimension: string;
  score: number;
  note?: string | null;
}

export type SubmissionValidation =
  | { ok: true; rows: ScoreRowInput[] }
  | { ok: false; reason: string };

/** Validate a submission against the session's artifact set: EVERY
 * artifact × EVERY dimension exactly once, every score on the 1..5 scale,
 * notes capped. Fail-closed — a partial or padded submission is refused
 * whole, never trimmed into shape. */
export function validateScoreRows(
  rows: ScoreRowInput[],
  artifactCodes: string[]
): SubmissionValidation {
  if (rows.length === 0) return { ok: false, reason: "an empty submission is not a submission" };
  const expected = artifactCodes.length * REVIEW_DIMENSIONS.length;
  if (rows.length !== expected) {
    return {
      ok: false,
      reason: `expected exactly ${expected} rows (${artifactCodes.length} artifacts × ${REVIEW_DIMENSIONS.length} dimensions), received ${rows.length} — a partial submission is refused whole`,
    };
  }
  const seen = new Set<string>();
  for (const r of rows) {
    if (!artifactCodes.includes(r.artifactCode)) {
      return { ok: false, reason: `unknown artifact code "${r.artifactCode}" — not in this session` };
    }
    if (!REVIEW_DIMENSIONS.includes(r.dimension)) {
      return { ok: false, reason: `unknown dimension "${r.dimension}" — the rubric is frozen` };
    }
    if (!Number.isInteger(r.score) || r.score < REVIEW_SCORE_MIN || r.score > REVIEW_SCORE_MAX) {
      return {
        ok: false,
        reason: `score ${r.score} for ${r.artifactCode}/${r.dimension} is off the ${REVIEW_SCORE_MIN}..${REVIEW_SCORE_MAX} scale`,
      };
    }
    if (r.note != null && r.note.length > REVIEW_NOTE_MAX) {
      return { ok: false, reason: `note for ${r.artifactCode}/${r.dimension} exceeds ${REVIEW_NOTE_MAX} chars` };
    }
    const k = `${r.artifactCode}::${r.dimension}`;
    if (seen.has(k)) {
      return { ok: false, reason: `duplicate row for ${r.artifactCode}/${r.dimension}` };
    }
    seen.add(k);
  }
  return { ok: true, rows };
}

// ---------------------------------------------------------------------------
// Krippendorff's alpha — ORDINAL (interval metric) for the 1..5 scale
// ---------------------------------------------------------------------------

/**
 * Krippendorff's alpha with the INTERVAL (squared-difference) metric —
 * the ordinal-appropriate agreement statistic for 1..5 ratings (the
 * nominal alpha treats 1-vs-2 the same as 1-vs-5; the interval metric
 * weights by distance). null when not computable (< 2 pairable units).
 * Perfect agreement → 1; the conventional scale reads ≥ 0.8 as reliable.
 */
export function krippendorffAlphaOrdinal(units: (number | null)[][]): number | null {
  const pairable = units.filter((u) => u.filter((v) => v !== null && v !== undefined).length >= 2);
  if (pairable.length < 2) return null;
  let n = 0; // total coincidences
  let Do = 0; // observed disagreement (weighted squared distances)
  const marginals = new Map<number, number>();
  for (const unit of pairable) {
    const vals = unit.filter((v): v is number => v !== null && v !== undefined);
    const mu = vals.length;
    for (let i = 0; i < mu; i++) {
      marginals.set(vals[i], (marginals.get(vals[i]) ?? 0) + 1);
      for (let j = 0; j < mu; j++) {
        if (i === j) continue;
        n += 1 / (mu - 1);
        Do += (1 / (mu - 1)) * (vals[i] - vals[j]) * (vals[i] - vals[j]);
      }
    }
  }
  if (n < 2) return null;
  let totalM = 0;
  for (const c of marginals.values()) totalM += c;
  let De = 0;
  const cats = [...marginals.keys()];
  for (const a of cats) {
    for (const b of cats) {
      if (a === b) continue;
      De += ((marginals.get(a) ?? 0) * (marginals.get(b) ?? 0) * (a - b) * (a - b)) / totalM;
    }
  }
  if (De <= 0) {
    // Single-value data: zero expected disagreement. Zero observed is
    // perfect agreement (α = 1); the remaining shape is degenerate.
    return Do === 0 ? 1 : null;
  }
  return Math.round((1 - Do / De) * 10000) / 10000;
}

// ---------------------------------------------------------------------------
// The aggregation + verdict law (pure)
// ---------------------------------------------------------------------------

export interface DimensionAggregate {
  dimension: string;
  reviewers: number;
  mean: number;
  median: number;
  min: number;
  /** Scores of 1..3 (below the passing 4) — the audit's "count of scores
   * below 4". */
  belowFour: number;
  alpha: number | null;
}

export interface ReviewerComposite {
  reviewerTag: string;
  compositeMean: number;
  submissions: number; // artifact count scored
}

export interface ReviewAggregate {
  reviewers: number;
  artifacts: number;
  composite: number; // grand mean over every (reviewer, artifact, dimension)
  perDimension: DimensionAggregate[];
  perReviewer: ReviewerComposite[];
  minDimensionMean: number;
  worstDimension: string;
  alphaOverall: number | null;
  verdict: "pass" | "fail" | "pending";
  reasons: string[];
  thresholds: {
    minReviewers: number;
    compositeFloor: number;
    dimensionFloor: number;
  };
}

/**
 * aggregateReviewScores — the review's §2.3 diagnostics. Input: per
 * reviewer, the latest-version rows (one per artifact × dimension — the
 * caller normalizes versions). The verdict law: pass ONLY with
 * ≥ REVIEW_MIN_REVIEWERS, a composite ≥ the floor, and no dimension mean
 * below the dimension floor — alpha is REPORTED, never used to convert
 * disagreement into a pass. "pending" is the honest state below the
 * reviewer minimum.
 */
export function aggregateReviewScores(
  scoresByReviewer: { reviewerTag: string; scores: { artifactCode: string; dimension: string; score: number }[] }[],
  artifactCodes: string[]
): ReviewAggregate {
  const thresholds = {
    minReviewers: REVIEW_MIN_REVIEWERS,
    compositeFloor: REVIEW_COMPOSITE_FLOOR,
    dimensionFloor: REVIEW_DIMENSION_FLOOR,
  };
  const reviewers = scoresByReviewer.length;
  const all = scoresByReviewer.flatMap((r) => r.scores);
  const composite = all.length > 0 ? all.reduce((a, s) => a + s.score, 0) / all.length : 0;

  const perDimension: DimensionAggregate[] = REVIEW_DIMENSIONS.map((dimension) => {
    const rows = all.filter((s) => s.dimension === dimension);
    const sorted = rows.map((s) => s.score).sort((a, b) => a - b);
    const mean = rows.length ? rows.reduce((a, s) => a + s.score, 0) / rows.length : 0;
    const median = sorted.length
      ? sorted.length % 2 === 1
        ? sorted[(sorted.length - 1) / 2]
        : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
      : 0;
    // units for alpha: one per artifact (each reviewer's score for that
    // artifact on this dimension — null when they did not score it).
    const units = artifactCodes.map((code) =>
      scoresByReviewer.map((r) => {
        const row = r.scores.find((s) => s.artifactCode === code && s.dimension === dimension);
        return row ? row.score : null;
      })
    );
    return {
      dimension,
      reviewers,
      mean: Math.round(mean * 100) / 100,
      median,
      min: sorted.length ? sorted[0] : 0,
      belowFour: sorted.filter((s) => s < 4).length,
      alpha: krippendorffAlphaOrdinal(units),
    };
  });

  const perReviewer: ReviewerComposite[] = scoresByReviewer.map((r) => ({
    reviewerTag: r.reviewerTag,
    compositeMean: r.scores.length
      ? Math.round((r.scores.reduce((a, s) => a + s.score, 0) / r.scores.length) * 100) / 100
      : 0,
    submissions: new Set(r.scores.map((s) => s.artifactCode)).size,
  }));

  const minDim = perDimension.length
    ? perDimension.reduce((a, d) => (d.mean < a.mean ? d : a), perDimension[0])
    : null;
  // Overall alpha over artifact units with the reviewer as coder (each
  // artifact's per-reviewer mean across dimensions — whole-video read).
  const overallUnits = artifactCodes.map((code) =>
    scoresByReviewer.map((r) => {
      const rows = r.scores.filter((s) => s.artifactCode === code);
      if (rows.length === 0) return null;
      return rows.reduce((a, s) => a + s.score, 0) / rows.length;
    })
  );
  const alphaOverall = krippendorffAlphaOrdinal(overallUnits);

  const reasons: string[] = [];
  if (reviewers < REVIEW_MIN_REVIEWERS)
    reasons.push(`${reviewers} reviewer(s) submitted — the standing gate needs ${REVIEW_MIN_REVIEWERS} (pending, not failed)`);
  const failing = perDimension.filter((d) => d.mean < REVIEW_DIMENSION_FLOOR);
  if (failing.length > 0)
    reasons.push(
      `dimension(s) below the ${REVIEW_DIMENSION_FLOOR} floor: ${failing.map((d) => `${d.dimension} (${d.mean})`).join(", ")}`
    );
  if (reviewers >= REVIEW_MIN_REVIEWERS && composite < REVIEW_COMPOSITE_FLOOR)
    reasons.push(`composite ${composite.toFixed(2)} < ${REVIEW_COMPOSITE_FLOOR}`);

  const verdict: ReviewAggregate["verdict"] =
    reviewers < REVIEW_MIN_REVIEWERS
      ? "pending"
      : composite >= REVIEW_COMPOSITE_FLOOR && failing.length === 0
        ? "pass"
        : "fail";

  return {
    reviewers,
    artifacts: artifactCodes.length,
    composite: Math.round(composite * 100) / 100,
    perDimension,
    perReviewer,
    minDimensionMean: minDim ? minDim.mean : 0,
    worstDimension: minDim ? minDim.dimension : "",
    alphaOverall,
    verdict,
    reasons,
    thresholds,
  };
}

// ---------------------------------------------------------------------------
// The DB shell
// ---------------------------------------------------------------------------

export interface CreateReviewSessionInput {
  /** Operator's human label for the kit (shown to operators only). */
  label: string;
  /** One entry per clip, in the operator's TRUTH order (the order is
   * stripped before anything reviewer-facing is derived). */
  artifacts: {
    /** The truth label (aspect/commit/stage — whatever the operator
     * binds; lives ONLY in the server-side key). */
    label: string;
    storageKey: string;
    sha256: string;
    durationSec: number;
    sheetStorageKey?: string | null;
  }[];
  /** One entry per independent reviewer (a tag or an email — minted by
   * the operator). */
  reviewers: string[];
  deadlineAt?: Date | null;
  /** Free-form provenance riding the immutable manifest (commit, runtime
   * receipt path, rubric doc). */
  provenance?: Record<string, unknown>;
}

export interface CreatedReviewSession {
  sessionId: string;
  manifestHash: string;
  /** The plaintext reviewer tokens — returned ONCE (the rows store only
   * sha256). The operator distributes these links; the DB never leaks
   * them. */
  reviewerLinks: { reviewerTag: string; token: string }[];
}

export async function createReviewSession(
  input: CreateReviewSessionInput
): Promise<CreatedReviewSession> {
  if (input.artifacts.length === 0) throw new Error("a review session needs at least one artifact");
  if (input.reviewers.length === 0) throw new Error("a review session needs at least one reviewer");
  const manifest = {
    schema: 1 as const,
    label: input.label,
    rubric: { dimensions: [...REVIEW_DIMENSIONS], scale: [REVIEW_SCORE_MIN, REVIEW_SCORE_MAX] },
    artifacts: input.artifacts.map((a) => ({
      sha256: a.sha256,
      durationSec: Math.round(a.durationSec * 100) / 100,
      ...(a.sheetStorageKey ? { sheetStorageKey: a.sheetStorageKey } : {}),
    })),
    reviewers: [...input.reviewers],
    ...(input.deadlineAt ? { deadlineAt: input.deadlineAt.toISOString() } : {}),
    provenance: input.provenance ?? {},
  };
  const manifestJson = canonicalStringify(manifest);
  const manifestHash = sha256Hex(manifestJson);
  const key = input.artifacts.map((a, i) => ({
    code: reviewOpaqueCode(manifestHash, i),
    label: a.label,
    storageKey: a.storageKey,
  }));
  const reviewerLinks = input.reviewers.map((tag) => ({
    reviewerTag: tag,
    token: randomBytes(24).toString("hex"),
  }));
  const session = await db.reviewSession.create({
    data: {
      manifestHash,
      manifestJson,
      keyJson: JSON.stringify(key),
      label: input.label,
      status: "open",
      ...(input.deadlineAt ? { deadlineAt: input.deadlineAt } : {}),
      artifacts: {
        create: input.artifacts.map((a, i) => ({
          opaqueCode: reviewOpaqueCode(manifestHash, i),
          storageKey: a.storageKey,
          sha256: a.sha256,
          durationSec: Math.round(a.durationSec * 100) / 100,
          ...(a.sheetStorageKey ? { sheetStorageKey: a.sheetStorageKey } : {}),
        })),
      },
      assignments: {
        create: reviewerLinks.map((r) => ({
          reviewerTag: r.reviewerTag,
          tokenHash: sha256Hex(r.token),
          permutationSeed: `perm-${manifestHash.slice(0, 12)}-${sha256Hex(r.reviewerTag).slice(0, 8)}`,
        })),
      },
    },
  });
  return { sessionId: session.id, manifestHash, reviewerLinks };
}

export interface ReviewerView {
  sessionId: string;
  status: string;
  dimensions: readonly string[];
  instructions: string;
  deadlineAt: string | null;
  submittedAt: string | null;
  submissionVersion: number;
  /** The reviewer's artifacts in THEIR deterministic order — codes,
   * durations and route paths only (no labels, no keys, no order hints). */
  artifacts: { code: string; durationSec: number; mediaPath: string }[];
  /** The stills sheet path — present ONLY after the reviewer's second
   * completed playback of that artifact (the rubric's motion-first
   * order, enforced here, not by the client). */
  sheets: Record<string, string>;
}

export async function reviewerView(token: string): Promise<ReviewerView | null> {
  const tokenHash = sha256Hex(token);
  const assignment = await db.reviewerAssignment.findUnique({
    where: { tokenHash },
    include: {
      session: { include: { artifacts: true } },
      events: { where: { type: "playback-complete" } },
    },
  });
  if (!assignment) return null;
  const artifacts = [...assignment.session.artifacts];
  const order = permutationFor(artifacts.length, assignment.permutationSeed);
  const ordered = order.map((i) => artifacts[i]);
  const playCounts = new Map<string, number>();
  for (const e of assignment.events) {
    if (!e.artifactId) continue;
    playCounts.set(e.artifactId, (playCounts.get(e.artifactId) ?? 0) + 1);
  }
  const sheets: Record<string, string> = {};
  const orderedView: ReviewerView["artifacts"] = ordered.map((a) => {
    const mediaPath = `/api/review/media?t=${encodeURIComponent(token)}&c=${encodeURIComponent(a.opaqueCode)}`;
    if (a.sheetStorageKey && (playCounts.get(a.id) ?? 0) >= 2) {
      sheets[a.opaqueCode] = `${mediaPath}&sheet=1`;
    }
    return { code: a.opaqueCode, durationSec: a.durationSec, mediaPath };
  });
  return {
    sessionId: assignment.sessionId,
    status: assignment.session.status,
    dimensions: REVIEW_DIMENSIONS,
    instructions:
      "Watch each clip TWICE in full (sound on, fullscreen or a large player). Score every dimension 1–5 before moving to the next clip. The stills sheet unlocks after your second full watch. Judge only what you see and hear — do not discuss with other reviewers before submitting. Your submission locks on final confirm; corrections are versioned amendments, never silent edits.",
    deadlineAt: assignment.session.deadlineAt ? assignment.session.deadlineAt.toISOString() : null,
    submittedAt: assignment.submittedAt ? assignment.submittedAt.toISOString() : null,
    submissionVersion: assignment.submissionVersion,
    artifacts: orderedView,
    sheets,
  };
}

export async function recordReviewEvent(
  token: string,
  type: string,
  artifactCode?: string | null,
  metadata?: Record<string, unknown> | null
): Promise<boolean> {
  const tokenHash = sha256Hex(token);
  const assignment = await db.reviewerAssignment.findUnique({
    where: { tokenHash },
    include: { session: { include: { artifacts: true } } },
  });
  if (!assignment) return false;
  const artifact = artifactCode
    ? assignment.session.artifacts.find((a) => a.opaqueCode === artifactCode) ?? null
    : null;
  if (artifactCode && !artifact) return false;
  await db.reviewEvent.create({
    data: {
      assignmentId: assignment.id,
      artifactId: artifact?.id ?? null,
      type,
      metadataJson: metadata ? JSON.stringify(metadata) : null,
    },
  });
  return true;
}

export type SubmitResult =
  | { ok: true; version: number; submittedAt: string }
  | { ok: false; status: number; error: string };

export async function submitReview(token: string, rows: ScoreRowInput[]): Promise<SubmitResult> {
  const tokenHash = sha256Hex(token);
  const assignment = await db.reviewerAssignment.findUnique({
    where: { tokenHash },
    include: { session: { include: { artifacts: true } } },
  });
  if (!assignment) return { ok: false, status: 404, error: "unknown reviewer token" };
  if (assignment.session.status !== "open")
    return { ok: false, status: 409, error: "the session is unmasked — submissions are closed" };
  const codes = assignment.session.artifacts.map((a) => a.opaqueCode);
  const validated = validateScoreRows(rows, codes);
  if (!validated.ok) return { ok: false, status: 422, error: validated.reason };

  const version = assignment.submissionVersion + 1;
  const now = new Date();
  // Versioned amendments only: the rows of earlier versions are never
  // deleted or overwritten (the audit trail IS the submission history).
  await db.reviewScore.createMany({
    data: validated.rows.flatMap((r) => {
      // validateScoreRows already refused unknown codes; the find is the
      // honest re-lookup (guarded, never asserted).
      const artifact = assignment.session.artifacts.find((a) => a.opaqueCode === r.artifactCode);
      if (!artifact) return [];
      return [{
        assignmentId: assignment.id,
        artifactId: artifact.id,
        dimension: r.dimension,
        score: r.score,
        note: r.note ?? null,
        version,
        submittedAt: now,
      }];
    }),
  });
  await db.reviewerAssignment.update({
    where: { id: assignment.id },
    data: { submittedAt: now, submissionVersion: version },
  });
  await db.reviewEvent.create({
    data: {
      assignmentId: assignment.id,
      type: version === 1 ? "submit" : "amend",
      metadataJson: JSON.stringify({ version, rows: validated.rows.length }),
    },
  });
  return { ok: true, version, submittedAt: now.toISOString() };
}

export interface UnmaskResult {
  ok: boolean;
  status: number;
  error?: string;
  key?: { code: string; label: string; storageKey: string }[];
  aggregate?: ReviewAggregate;
  receipt?: {
    id: string;
    aggregateJson: string;
    rawScoresHash: string;
    keyHash: string;
    passed: boolean;
    signedAt: string;
  };
}

export async function unmaskReview(sessionId: string): Promise<UnmaskResult> {
  const session = await db.reviewSession.findUnique({
    where: { id: sessionId },
    include: {
      artifacts: true,
      assignments: { include: { scores: true } },
      receipts: { orderBy: { signedAt: "desc" } },
    },
  });
  if (!session) return { ok: false, status: 404, error: "unknown session" };
  if (session.status === "unmasked") {
    const receipt = session.receipts[0];
    return {
      ok: true,
      status: 200,
      key: JSON.parse(session.keyJson),
      aggregate: receipt ? (JSON.parse(receipt.aggregateJson) as ReviewAggregate) : undefined,
      receipt: receipt
        ? {
            id: receipt.id,
            aggregateJson: receipt.aggregateJson,
            rawScoresHash: receipt.rawScoresHash,
            keyHash: receipt.keyHash,
            passed: receipt.passed,
            signedAt: receipt.signedAt.toISOString(),
          }
        : undefined,
    };
  }
  // The unmask precondition: every assignment submitted OR the deadline
  // passed — the blind phase stays blind otherwise.
  const pending = session.assignments.filter((a) => a.submittedAt == null);
  const deadlinePassed = session.deadlineAt ? session.deadlineAt.getTime() <= Date.now() : false;
  if (pending.length > 0 && !deadlinePassed) {
    return {
      ok: false,
      status: 409,
      error: `${pending.length} reviewer(s) have not submitted and the deadline has not passed — the blind phase stays blind`,
    };
  }

  // Latest-version rows per (assignment, artifact, dimension).
  const byReviewer = session.assignments.map((a) => {
    const latest = new Map<string, { artifactCode: string; dimension: string; score: number }>();
    for (const row of a.scores) {
      if (row.version !== a.submissionVersion) continue;
      latest.set(`${row.artifactId}::${row.dimension}`, {
        artifactCode:
          session.artifacts.find((art) => art.id === row.artifactId)?.opaqueCode ?? row.artifactId,
        dimension: row.dimension,
        score: row.score,
      });
    }
    return { reviewerTag: a.reviewerTag, scores: [...latest.values()] };
  });
  const codes = session.artifacts.map((a) => a.opaqueCode);
  const aggregate = aggregateReviewScores(
    byReviewer.filter((r) => r.scores.length > 0),
    codes
  );
  const rawScores = canonicalStringify(
    byReviewer.map((r) => ({ reviewerTag: r.reviewerTag, scores: r.scores }))
  );
  const rawScoresHash = sha256Hex(rawScores);
  const keyHash = sha256Hex(session.keyJson);
  const receiptRow = await db.reviewReceipt.create({
    data: {
      sessionId: session.id,
      aggregateJson: JSON.stringify(aggregate),
      rawScoresHash,
      keyHash,
      passed: aggregate.verdict === "pass",
    },
  });
  await db.reviewSession.update({
    where: { id: session.id },
    data: { status: "unmasked", unmaskedAt: new Date() },
  });
  return {
    ok: true,
    status: 200,
    key: JSON.parse(session.keyJson),
    aggregate,
    receipt: {
      id: receiptRow.id,
      aggregateJson: receiptRow.aggregateJson,
      rawScoresHash,
      keyHash,
      passed: receiptRow.passed,
      signedAt: receiptRow.signedAt.toISOString(),
    },
  };
}

/** Exported for the pins: sha256 of a string (the token-hash law). */
export { sha256Hex };

// ---------------------------------------------------------------------------
// Route-facing resolvers (the routes never touch the DB directly — the
// service is the sanctioned gateway; the route files carry only HTTP
// concerns).
// ---------------------------------------------------------------------------

export interface ReviewMediaRef {
  filePath: string;
  contentType: string;
}

/** Resolve one artifact's media for a reviewer token: the stills-sheet
 * unlock law (second completed playback) and the manifest-integrity
 * check run HERE; the route streams what this returns. */
export async function resolveReviewMedia(
  token: string,
  code: string,
  wantSheet: boolean
): Promise<{ ok: true; ref: ReviewMediaRef } | { ok: false; status: number; error: string }> {
  const { materialize } = await import("../storage");
  const assignment = await db.reviewerAssignment.findUnique({
    where: { tokenHash: sha256Hex(token) },
    include: { session: { include: { artifacts: true } } },
  });
  if (!assignment) return { ok: false, status: 404, error: "unknown reviewer token" };
  const artifact = assignment.session.artifacts.find((a) => a.opaqueCode === code);
  if (!artifact) return { ok: false, status: 404, error: "unknown artifact code" };
  if (wantSheet) {
    if (!artifact.sheetStorageKey) {
      return { ok: false, status: 404, error: "this artifact carries no stills sheet" };
    }
    const completes = await db.reviewEvent.count({
      where: { assignmentId: assignment.id, artifactId: artifact.id, type: "playback-complete" },
    });
    if (completes < 2) {
      return {
        ok: false,
        status: 403,
        error: "the stills sheet unlocks after your second full watch of this clip",
      };
    }
  }
  if (wantSheet && !artifact.sheetStorageKey) {
    return { ok: false, status: 404, error: "this artifact carries no stills sheet" };
  }
  const key = wantSheet && artifact.sheetStorageKey ? artifact.sheetStorageKey : artifact.storageKey;
  let filePath: string;
  try {
    filePath = await materialize(key);
  } catch {
    return { ok: false, status: 410, error: "the clip is missing from storage" };
  }
  const fs = await import("node:fs");
  if (!fs.existsSync(filePath)) {
    return { ok: false, status: 410, error: "the clip is missing from storage" };
  }
  // Integrity: the bytes must hash to the manifest's binding — a swapped
  // file under the same key answers 410, never wrong pixels.
  if (!wantSheet && artifact.sha256) {
    const actual = createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
    if (actual !== artifact.sha256) {
      return {
        ok: false,
        status: 410,
        error: "the clip's bytes no longer match the manifest hash — the operator must re-mint the kit",
      };
    }
  }
  const contentType = wantSheet
    ? filePath.toLowerCase().endsWith(".png")
      ? "image/png"
      : "image/jpeg"
    : "video/mp4";
  return { ok: true, ref: { filePath, contentType } };
}

/** The operator's session view (org-authenticated route): state, artifact
 * count, assignment progress and recent events — NO key, NO scores while
 * the blind phase is open (the operator reading mid-phase aggregates
 * would break the blind). Post-unmask, the receipt is readable. */
export async function sessionOperatorView(sessionId: string): Promise<Record<string, unknown> | null> {
  const session = await db.reviewSession.findUnique({
    where: { id: sessionId },
    include: {
      artifacts: true,
      assignments: { include: { events: { orderBy: { at: "desc" }, take: 5 } } },
      receipts: { orderBy: { signedAt: "desc" }, take: 1 },
    },
  });
  if (!session) return null;
  return {
    id: session.id,
    label: session.label,
    status: session.status,
    manifestHash: session.manifestHash,
    createdAt: session.createdAt,
    deadlineAt: session.deadlineAt,
    unmaskedAt: session.unmaskedAt,
    artifactCount: session.artifacts.length,
    assignments: session.assignments.map((a) => ({
      id: a.id,
      reviewerTag: a.reviewerTag,
      submittedAt: a.submittedAt,
      submissionVersion: a.submissionVersion,
      recentEvents: a.events.map((e) => ({ type: e.type, at: e.at })),
    })),
    receipt: session.receipts[0]
      ? {
          aggregateJson: session.receipts[0].aggregateJson,
          rawScoresHash: session.receipts[0].rawScoresHash,
          keyHash: session.receipts[0].keyHash,
          passed: session.receipts[0].passed,
          signedAt: session.receipts[0].signedAt,
        }
      : null,
  };
}
