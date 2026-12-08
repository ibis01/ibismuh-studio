// W1-B — the blind review pipeline (the external review's centerpiece).
//
// The genuineness directive's honesty law ends at the machine: no AI proxy
// scores a render's QUALITY — only a blind human gate can. Until this
// module, the gate existed as a sentence in a receipt ("human blind gate
// stays PENDING") with no machinery behind it. This is the machinery:
//
//   1. THE PACKAGE   — a blind review is built from a render's scene clips,
//      with EVERY engine tell stripped (the blind law: the judge never sees
//      scene ids, asset names, genuineness receipts, progressiveShare, or
//      even the scene ORDER the engine drew them in — items are keyed by a
//      deterministic opaque fingerprint and the presentation order is
//      scrambled deterministically).
//   2. THE VOTES     — one judge, one criterion, one clip, one verdict
//      ("pass" | "fail" | "flag"), optionally a note. Fail-closed
//      validation: an unknown criterion, unknown verdict, or unknown item
//      key is refused with a reason — never silently recorded.
//   3. THE AGGREGATION — per criterion: judge count, pass rate (flags
//      excluded from the denominator but reported), and INTER-RATER
//      RELIABILITY via Krippendorff's alpha (nominal metric, the canonical
//      coincidence-matrix algorithm). The review doc named the statistic;
//      alpha is what separates "the judges agree the render is bad" from
//      "the judges disagree with each other" — the two need opposite
//      responses (re-render vs re-brief).
//   4. THE VERDICT   — per criterion and overall, with the thresholds made
//      law: alpha ≥ 0.667 (Krippendorff's own floor for tentative
//      conclusions), pass rate ≥ 0.8, ≥ 3 judges. BELOW the judge floor or
//      a non-computable alpha is "pending" — a state the receipt can print,
//      never a fabricated pass.
//
// PURE: no fs, no clock, no randomness, no node: imports — the module is
// unit-pinnable and client-safe. The CLI (scripts/wb-blind-review.mts)
// owns the files and the ffmpeg clip cutting.

// ---------------------------------------------------------------------------
// The criteria vocabulary (closed set)
// ---------------------------------------------------------------------------

export interface BlindCriterion {
  id: string;
  /** The judge-facing prompt — what a "pass" means for THIS criterion. */
  prompt: string;
}

export const BLIND_CRITERIA: readonly BlindCriterion[] = [
  {
    id: "drawing-authenticity",
    prompt:
      "Does the drawing appear GENUINELY drawn stroke by stroke (an ink front following a pen), rather than an image being revealed through a mask, wipe, or fade?",
  },
  {
    id: "hand-behavior",
    prompt:
      "Does the hand behave like a real artist's — following the ink front, lifting between strokes, traveling to the next stroke, and parking OFF the artwork when done (never frozen on top of drawn ink)?",
  },
  {
    id: "text-legibility",
    prompt:
      "Is all text comfortably readable at the final size — inside the frame, not clipped at the edges, not crushed into the scene's margin?",
  },
  {
    id: "camera-intent",
    prompt:
      "Do camera moves read as DELIBERATE framing decisions (zooming to what the narration introduces, resting while strokes land), rather than constant purposeless drift?",
  },
  {
    id: "board-continuity",
    prompt:
      "Do the transitions between scenes/boards feel intentional (pan, carried ink, clean swap) rather than a mechanical default eraser wipe every time?",
  },
  {
    id: "audio-visual-sync",
    prompt:
      "Do the strokes and beats land ON the narration — the picture introduces what the voice is saying, roughly when it says it?",
  },
  {
    id: "overall-craft",
    prompt:
      "Taken as a whole, could this clip pass as a professionally produced whiteboard explainer (VideoScribe/Doodly class)?",
  },
] as const;

const CRITERION_IDS = new Set(BLIND_CRITERIA.map((c) => c.id));

/** Resolve a criterion id — unknown → null (the validator's refusal). */
export function resolveBlindCriterion(id: string): BlindCriterion | null {
  return CRITERION_IDS.has(id) ? (BLIND_CRITERIA.find((c) => c.id === id) ?? null) : null;
}

// ---------------------------------------------------------------------------
// The opaque key — the blind law's address space
// ---------------------------------------------------------------------------

/** The house FNV-1a 32-bit digest (the choreography/planner family's
 *  primitive, restated leaf-locally so this module stays pure and
 *  import-free). 8 lowercase hex chars. */
export function blindFingerprint(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

// ---------------------------------------------------------------------------
// The blind package
// ---------------------------------------------------------------------------

export interface BlindItem {
  /** The OPAQUE key — `item-<fingerprint>`; judges vote by this and learn
   *  nothing else. The builder's private sceneKey→itemKey map rides the
   *  LOCAL result only (never serialized into the judge sheet). */
  key: string;
  /** The clip file the judge watches (path relative to the package root). */
  clipPath: string;
  durationSec: number;
}

export interface BlindReviewPackage {
  schema: 1;
  /** The opaque SUBJECT key (fingerprint of the render receipt's identity)
   *  — votes bind to a subject without naming it. */
  subject: string;
  createdAt: string;
  criteria: BlindCriterion[];
  instructions: string;
  /** Deterministically scrambled presentation order (the scene index is
   *  NOT recoverable from the order). */
  items: BlindItem[];
}

export interface BlindPackageInput {
  /** A stable subject identity string (e.g. the receipt's project title +
   *  final file name). Hashed — never shown to judges. */
  subjectIdentity: string;
  /** One entry per scene clip, in SCENE order (stripped before serialize). */
  scenes: { sceneKey: string; clipPath: string; durationSec: number }[];
  createdAt: string;
}

export interface BlindPackageBuildResult {
  /** The judge-facing package (opaque keys, scrambled order, no scene ids). */
  pkg: BlindReviewPackage;
  /** The PRIVATE mapping (itemKey → sceneKey) — the builder's side sheet so
   *  the operator can later translate verdicts back to scenes. Never shown
   *  to a judge; serialized separately by the CLI if the operator wants it. */
  privateMap: { itemKey: string; sceneKey: string }[];
}

/**
 * buildBlindReviewPackage — strip + key + scramble. The scramble is
 * deterministic (sort by fingerprint) so the same scenes always produce
 * the same package; a judge who reruns the build learns nothing new, and
 * two judges see the SAME sheet (the reliability precondition).
 */
export function buildBlindReviewPackage(input: BlindPackageInput): BlindPackageBuildResult {
  const subject = `subject-${blindFingerprint(input.subjectIdentity)}`;
  const keyed = input.scenes.map((s) => ({
    sceneKey: s.sceneKey,
    item: {
      key: `item-${blindFingerprint(`${subject}::${s.sceneKey}`)}`,
      clipPath: s.clipPath,
      durationSec: Math.round(s.durationSec * 100) / 100,
    } satisfies BlindItem,
  }));
  const items = [...keyed]
    .map((k) => k.item)
    .sort((a, b) => a.key.localeCompare(b.key)); // deterministic scramble
  return {
    pkg: {
      schema: 1,
      subject,
      createdAt: input.createdAt,
      criteria: [...BLIND_CRITERIA],
      instructions:
        "Watch each clip in full. For every criterion below, judge ONLY what you see and hear — verdict 'pass' when the criterion holds, 'fail' when it visibly does not, 'flag' when you cannot tell (unclear, too short, ambiguous). Do not discuss with other judges before voting.",
      items,
    },
    privateMap: keyed.map((k) => ({ itemKey: k.item.key, sceneKey: k.sceneKey })),
  };
}

// ---------------------------------------------------------------------------
// The votes — fail-closed validation
// ---------------------------------------------------------------------------

export type BlindVerdict = "pass" | "fail" | "flag";

export interface BlindVote {
  itemKey: string;
  judgeId: string;
  criterion: string;
  verdict: BlindVerdict;
  /** The 1–5 quality score (the VideoScribe/Doodly-standards spec's blind
   *  gate: "score hand realism, stroke authenticity, pacing, … from 1 to
   *  5; the release threshold is at least 4/5 on every category"). OPTIONAL
   *  — the binary verdict law stays untouched when scores are absent (the
   *  additive law: existing kits and receipts keep their shape). */
  score?: number;
  note?: string;
  recordedAt: string;
}

/** A validated vote with its refusals surfaced (never silently dropped). */
export type VoteValidation =
  | { ok: true; vote: BlindVote }
  | { ok: false; reason: string };

/** validateBlindVote — fail-closed against the package. The vote MUST name
 *  a package item, a known criterion, and a known verdict; empty judge ids
 *  are refused (an anonymous vote is an unauditable vote). The note is
 *  optional and capped (a review note, not an essay). */
export function validateBlindVote(vote: BlindVote, pkg: BlindReviewPackage): VoteValidation {
  if (!pkg.items.some((i) => i.key === vote.itemKey)) {
    return { ok: false, reason: `unknown item key "${vote.itemKey}" — not in package ${pkg.subject}` };
  }
  if (typeof vote.judgeId !== "string" || vote.judgeId.trim().length === 0) {
    return { ok: false, reason: "empty judgeId — an anonymous vote is not recordable" };
  }
  if (resolveBlindCriterion(vote.criterion) === null) {
    return {
      ok: false,
      reason: `unknown criterion "${vote.criterion}" — the closed set: ${BLIND_CRITERIA.map((c) => c.id).join(", ")}`,
    };
  }
  if (vote.verdict !== "pass" && vote.verdict !== "fail" && vote.verdict !== "flag") {
    return { ok: false, reason: `unknown verdict "${String(vote.verdict)}" — pass | fail | flag` };
  }
  // The 1–5 score (the spec's blind gate): optional, integer, in range —
  // refused, never clamped (a 6 is not a 5; a junk score is not a verdict).
  if (vote.score !== undefined && (!Number.isInteger(vote.score) || vote.score < 1 || vote.score > 5)) {
    return { ok: false, reason: `score ${String(vote.score)} — an optional integer 1..5` };
  }
  if (vote.note !== undefined && (typeof vote.note !== "string" || vote.note.length > 600)) {
    return { ok: false, reason: "note must be a string of at most 600 chars" };
  }
  if (typeof vote.recordedAt !== "string" || vote.recordedAt.length === 0) {
    return { ok: false, reason: "recordedAt must be an ISO timestamp string" };
  }
  return {
    ok: true,
    vote: {
      itemKey: vote.itemKey,
      judgeId: vote.judgeId.trim(),
      criterion: vote.criterion,
      verdict: vote.verdict,
      ...(vote.score !== undefined ? { score: vote.score } : {}),
      ...(vote.note !== undefined && vote.note.trim().length > 0 ? { note: vote.note.trim().slice(0, 600) } : {}),
      recordedAt: vote.recordedAt,
    },
  };
}

/** Validate a batch — returns the accepted votes AND every refusal with its
 *  reason (the no-silent-drop law). */
export function validateBlindVotes(votes: BlindVote[], pkg: BlindReviewPackage): {
  accepted: BlindVote[];
  refused: { vote: BlindVote; reason: string }[];
} {
  const accepted: BlindVote[] = [];
  const refused: { vote: BlindVote; reason: string }[] = [];
  for (const v of votes) {
    const r = validateBlindVote(v, pkg);
    if (r.ok) accepted.push(r.vote);
    else refused.push({ vote: v, reason: r.reason });
  }
  return { accepted, refused };
}

// ---------------------------------------------------------------------------
// Krippendorff's alpha (nominal metric, canonical coincidence-matrix form)
// ---------------------------------------------------------------------------

/**
 * krippendorffAlphaNominal — α = 1 − D_o / D_e over the UNITS×JUDGES
 * reliability data. `units` carries each unit's judgments (null = missing —
 * the real blind-review shape: not every judge scores every item). Units
 * with fewer than 2 judgments are not pairable and drop out (Krippendorff's
 * own rule); the function returns null when alpha is NOT COMPUTABLE — fewer
 * than 2 pairable units, or a degenerate single-category dataset carrying
 * observed disagreement (impossible shape — never a guessed number).
 *
 * Algorithm (Krippendorff's nominal metric, coincidence-matrix form):
 *   - coincidence matrix m[c][k]: for each pairable unit with m judgments,
 *     every ORDERED pair (a,b), a≠b, adds 1/(m−1) to m[a][b];
 *   - D_o = Σ_{c≠k} m[c][k]  (observed disagreement);
 *   - n = Σ m[c][k];  row_n[c] = Σ_k m[c][k];
 *   - D_e = Σ_{c≠k} row_n[c]·row_n[k] / n  (expected disagreement under
 *     chance pairing of the pooled marginals);
 *   - α = 1 − D_o / D_e.
 * Perfect agreement ⇒ D_o = 0 ⇒ α = 1. Chance agreement ⇒ α = 0.
 *
 * The divisor-n form is pinned by a checkable identity: for two raters,
 * nominal alpha must coincide with Scott's pi EXACTLY (Krippendorff's own
 * stated relationship). The n−1 variant breaks that identity (0.444 vs
 * pi's 0.333 on the canonical 2-rater example) — divisor n reproduces it
 * (0.333). Total disagreement on every unit lands α ≤ 0 (the chaos case
 * yields −0.5); a single pairable unit or a single-category dataset with
 * observed disagreement is not computable → null (never a fabricated
 * number); a single-category dataset with ZERO observed disagreement is
 * perfect agreement → 1 (the conventional limit).
 */
export function krippendorffAlphaNominal(units: (string | null)[][]): number | null {
  const pairable = units.filter((u) => u.filter((v) => v !== null && v !== undefined).length >= 2);
  if (pairable.length < 2) return null;
  const m = new Map<string, Map<string, number>>();
  const bump = (c: string, k: string, w: number): void => {
    let row = m.get(c);
    if (!row) {
      row = new Map();
      m.set(c, row);
    }
    row.set(k, (row.get(k) ?? 0) + w);
  };
  for (const unit of pairable) {
    const vals = unit.filter((v): v is string => v !== null && v !== undefined);
    const mu = vals.length;
    for (let i = 0; i < mu; i++) {
      for (let j = 0; j < mu; j++) {
        if (i === j) continue;
        bump(vals[i], vals[j], 1 / (mu - 1));
      }
    }
  }
  // Total coincidences + observed disagreement (off-diagonal mass).
  let n = 0;
  let Do = 0;
  for (const [c, row] of m) {
    for (const [k, w] of row) {
      n += w;
      if (c !== k) Do += w;
    }
  }
  if (n < 2) return null;
  // Expected disagreement from the pooled marginals.
  const rowN = new Map<string, number>();
  for (const [c, row] of m) {
    let s = 0;
    for (const w of row.values()) s += w;
    rowN.set(c, s);
  }
  const categories = [...rowN.keys()];
  let De = 0;
  for (let a = 0; a < categories.length; a++) {
    for (let b = 0; b < categories.length; b++) {
      if (a === b) continue;
      const ca = categories[a];
      const cb = categories[b];
      De += ((rowN.get(ca) ?? 0) * (rowN.get(cb) ?? 0)) / n;
    }
  }
  if (De <= 0) {
    // Single-category data: zero expected disagreement. Zero OBSERVED
    // disagreement is perfect agreement — α = 1 (the conventional limit);
    // observed disagreement with a single category is impossible, so the
    // remaining shape is a degenerate input — null, never a guess.
    return Do === 0 ? 1 : null;
  }
  return Math.round((1 - Do / De) * 10000) / 10000;
}

// ---------------------------------------------------------------------------
// The aggregation
// ---------------------------------------------------------------------------

export const BLIND_MIN_JUDGES = 3;
/** Krippendorff's own floor for TENTATIVE conclusions — below it, the
 *  judges' disagreement says more than their verdicts. */
export const BLIND_ALPHA_FLOOR = 0.667;
/** A criterion passes blind review at this pass rate or better. */
export const BLIND_PASS_RATE = 0.8;
/** The 1–5 score floor (the spec's release threshold: "at least 4/5 on
 *  every category and overall"). A criterion that carries NO scores rides
 *  the binary gate alone (the additive law); scores present ⇒ the mean is
 *  held to this floor. */
export const BLIND_SCORE_FLOOR = 4;

export interface CriterionAggregate {
  criterion: string;
  judges: number;
  passCount: number;
  failCount: number;
  flagCount: number;
  /** pass / (pass + fail) — flags are reported, not silently counted as
   *  either. null when no decisive votes exist. */
  passRate: number | null;
  /** Krippendorff's alpha over item×judge verdicts (pass/fail/flag as
   *  nominal categories) — null when not computable. */
  alpha: number | null;
  verdict: "pass" | "failed" | "pending";
  reason: string;
  /** The 1–5 score gate (the spec's blind gate): the mean of the votes'
   *  optional scores — null when no scores were recorded. */
  meanScore: number | null;
  /** "pass" (mean ≥ BLIND_SCORE_FLOOR) | "failed" | "pending" (no scores). */
  scoreVerdict: "pass" | "failed" | "pending";
}

export interface BlindReviewReceipt {
  subject: string;
  votesCounted: number;
  votesRefused: number;
  judges: number;
  perCriterion: CriterionAggregate[];
  /** pass — every criterion's verdict is "pass"; failed — at least one
   *  "failed"; pending — the human gate has not yet produced enough
   *  reliable agreement (the honest state until it does). The 1–5 score
   *  gate rides the SAME overall: a failed score mean fails the receipt
   *  even when the binary verdicts pass (the spec's "premium that loses
   *  on hand realism must not ship as the default" law). */
  overall: "pass" | "failed" | "pending";
  /** The 1–5 score axis: "pass" when every scored criterion holds ≥ the
   *  floor; "failed" when any scored criterion is below it; "pending"
   *  when no scores were recorded (the additive law — binary kits keep
   *  their shape). */
  scoreOverall: "pass" | "failed" | "pending";
  thresholds: { minJudges: number; alphaFloor: number; passRate: number; scoreFloor: number };
}

/**
 * aggregateBlindVotes — the gate's arithmetic. Units for alpha are the
 * PACKAGE's items (a judge who votes a subset still contributes: their
 * unvoted items ride as null, the missing-data law).
 */
export function aggregateBlindVotes(
  accepted: BlindVote[],
  pkg: BlindReviewPackage,
  refusedCount = 0
): BlindReviewReceipt {
  const judges = new Set(accepted.map((v) => v.judgeId));
  const perCriterion: CriterionAggregate[] = BLIND_CRITERIA.map((c) => {
    const votes = accepted.filter((v) => v.criterion === c.id);
    const passCount = votes.filter((v) => v.verdict === "pass").length;
    const failCount = votes.filter((v) => v.verdict === "fail").length;
    const flagCount = votes.filter((v) => v.verdict === "flag").length;
    const decisive = passCount + failCount;
    const passRate = decisive > 0 ? Math.round((passCount / decisive) * 10000) / 10000 : null;
    // The reliability unit set: every package item, each carrying the
    // judges' verdicts for THIS criterion (null = no vote from that judge).
    const units = pkg.items.map((item) =>
      judges.size === 0
        ? []
        : [...judges].map((j) => {
            const v = votes.find((x) => x.judgeId === j && x.itemKey === item.key);
            return v ? (v.verdict as string) : null;
          })
    );
    const alpha = krippendorffAlphaNominal(units);
    let verdict: CriterionAggregate["verdict"] = "pending";
    let reason: string;
    if (judges.size < BLIND_MIN_JUDGES) {
      reason = `only ${judges.size} judge${judges.size === 1 ? "" : "s"} so far — the gate needs ${BLIND_MIN_JUDGES}`;
    } else if (passRate === null) {
      reason = "no decisive votes (all flags) — nothing to judge";
    } else if (alpha === null) {
      reason = "alpha not computable from this vote shape (too few pairable units or a single verdict category) — reliability unknown, verdict stays pending";
    } else if (alpha < BLIND_ALPHA_FLOOR) {
      verdict = "failed";
      reason = `judges disagree (α ${alpha} < ${BLIND_ALPHA_FLOOR}) — re-brief the judges before trusting any verdict`;
    } else if (passRate < BLIND_PASS_RATE) {
      verdict = "failed";
      reason = `agreed but unfavorable (pass rate ${passRate} < ${BLIND_PASS_RATE}, α ${alpha}) — the criterion genuinely fails`;
    } else {
      verdict = "pass";
      reason = `pass rate ${passRate} ≥ ${BLIND_PASS_RATE} at α ${alpha} ≥ ${BLIND_ALPHA_FLOOR} across ${judges.size} judges`;
    }
    // The 1–5 score gate (the spec's blind gate): additive — absent scores
    // leave the criterion "pending" on the score axis while the binary
    // verdict stands untouched.
    const scores = votes.map((v) => v.score).filter((s): s is number => typeof s === "number");
    const meanScore = scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100 : null;
    const scoreVerdict: CriterionAggregate["scoreVerdict"] =
      meanScore === null ? "pending" : meanScore >= BLIND_SCORE_FLOOR ? "pass" : "failed";
    return {
      criterion: c.id,
      judges: judges.size,
      passCount,
      failCount,
      flagCount,
      passRate,
      alpha,
      verdict,
      reason,
      meanScore,
      scoreVerdict,
    };
  });
  const scoreOverall = perCriterion.some((c) => c.scoreVerdict === "failed")
    ? "failed"
    : perCriterion.some((c) => c.scoreVerdict === "pass") && perCriterion.every((c) => c.scoreVerdict !== "pending")
      ? "pass"
      : "pending";
  // The overall rides BOTH axes: a binary failure or a below-floor score
  // mean fails the receipt. A scoreless kit (scoreOverall "pending" — no
  // 1–5 votes recorded at all) keeps the LEGACY binary semantics exactly
  // (the additive law: existing kits' verdicts never move because scores
  // were absent).
  // TS2367 fix (d961a04 landed on main with its CI still in flight; the
  // pure-main worktree typecheck at exit 2 is the receipt): the
  // `scoreOverall !== "failed"` guard here was VACUOUS — line 500's first
  // ternary arm already returns "failed" when scoreOverall is "failed", so
  // on this arm scoreOverall is narrowed to "pass" | "pending" and the
  // comparison had no overlap. Removing the dead guard changes nothing
  // behaviourally: every path that could fail still fails at line 500.
  const overall =
    perCriterion.some((c) => c.verdict === "failed") || scoreOverall === "failed"
      ? "failed"
      : perCriterion.every((c) => c.verdict === "pass")
        ? "pass"
        : "pending";
  return {
    subject: pkg.subject,
    votesCounted: accepted.length,
    votesRefused: refusedCount,
    judges: judges.size,
    perCriterion,
    overall,
    scoreOverall,
    thresholds: { minJudges: BLIND_MIN_JUDGES, alphaFloor: BLIND_ALPHA_FLOOR, passRate: BLIND_PASS_RATE, scoreFloor: BLIND_SCORE_FLOOR },
  };
}
