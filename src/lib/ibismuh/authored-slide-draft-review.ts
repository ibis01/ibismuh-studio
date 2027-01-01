// Browser-only structural review of the current UNSAVED creator fields.
// Never verifies facts, asset rights, narration fit, rendering or approval.
import { sequenceLimits, type AuthoredSequenceRow } from "./authored-slide-sequence";

export type DraftReviewField = "headline" | "narration" | "layout" | "duration" | "image" | "source"
  | `step:${number}` | `bar-label:${number}` | `bar-value:${number}`;
export interface DraftReviewIssue {
  code: string;
  message: string;
  field: DraftReviewField | null;
}
export interface DraftRowReview {
  key: number;
  blockers: DraftReviewIssue[];
  reminder: DraftReviewIssue | null;
}
export interface DraftDeckReview {
  titleInvalid: boolean;
  deckMessages: string[];
  rows: DraftRowReview[];
  clearRows: number;
  reminderRows: number;
  blocked: boolean;
}

function validText(value: string, max: number) {
  const text = value.trim();
  // Same single-line text restriction as the server's authored source parser.
  return text.length > 0 && text.length <= max && !Array.from(text).some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127);
}
function positiveDecimal(value: string) {
  const n = Number(value);
  return value.trim() !== "" && Number.isFinite(n) && n > 0 && String(n).length <= 14 && !String(n).includes("e");
}
const comparableHeadline = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

export function reviewDraftSlides(topic: string, rows: readonly AuthoredSequenceRow[], narrated: boolean, shortDuration=false): DraftDeckReview {
  const limits = sequenceLimits(narrated,shortDuration);
  const titleInvalid = !validText(topic, 120);
  const total = rows.reduce((sum, row) => sum + row.durationMs, 0);
  const deckMessages: string[] = [];
  if (rows.length < limits.minRows) deckMessages.push(`Add ${limits.minRows - rows.length} slide(s) to reach the ${limits.minRows}-slide minimum.`);
  if (rows.length > limits.maxRows) deckMessages.push(`Remove ${rows.length - limits.maxRows} slide(s) to meet the ${limits.maxRows}-slide maximum.`);
  if (Number.isFinite(total) && total < limits.minMs) deckMessages.push(`Add ${(limits.minMs - total) / 1000}s using the slide duration controls.`);
  if (Number.isFinite(total) && total > limits.maxMs) deckMessages.push(`Reduce the deck by ${(total - limits.maxMs) / 1000}s using the duration controls.`);

  const reviewRows = rows.map((row, index): DraftRowReview => {
    const blockers: DraftReviewIssue[] = [];
    const add = (code: string, message: string, field: DraftReviewField | null) => blockers.push({code, message, field});
    if (!validText(row.headline, 80)) add("headline", "Enter a single-line headline (1–80 characters).", "headline");
    if (narrated && !validText(row.narration, 250)) add("narration", "Enter the spoken text in one paragraph (1–250 characters).", "narration");
    if (index === 0 && row.layout !== "statement" && row.layout !== "photo")
      add("opener", "The opening slide must be a statement or photo.", "layout");
    if (!Number.isSafeInteger(row.durationMs) || row.durationMs % 1000 !== 0 || row.durationMs < limits.minSlideMs || row.durationMs > limits.maxSlideMs)
      add("duration", `Choose ${limits.minSlideMs / 1000}–${limits.maxSlideMs / 1000} whole seconds.`, "duration");
    if (row.imageBusy) add("image-busy", "Wait for the image operation to finish.", null);
    else if (row.layout === "photo" && !row.image) add("photo", "Choose or upload a photo.", "image");
    if (row.layout === "steps") {
      if (row.steps.length < 2 || row.steps.length > 4) add("steps-count", "Use 2–4 process steps.", "layout");
      row.steps.forEach((step, i) => {
        if (!validText(step, 32)) add(`step:${i}`, `Enter step ${i + 1} (1–32 characters).`, `step:${i}`);
      });
    }
    if (row.layout === "bars") {
      if (row.bars.length < 2 || row.bars.length > 4) add("bars-count", "Use 2–4 comparison values.", "layout");
      row.bars.forEach((bar, i) => {
        if (!validText(bar.label, 28)) add(`bar-label:${i}`, `Enter comparison label ${i + 1} (1–28 characters).`, `bar-label:${i}`);
        if (!positiveDecimal(bar.value)) add(`bar-value:${i}`, `Enter a positive bounded decimal for value ${i + 1}.`, `bar-value:${i}`);
      });
      if (row.bars.length && row.bars.every(bar => positiveDecimal(bar.value))) {
        const max = Math.max(...row.bars.map(bar => Number(bar.value)));
        const tooSmall = row.bars.findIndex(bar => Number(bar.value) / max < .04);
        if (tooSmall >= 0) add("bar-ratio", "The smallest value must be at least 4% of the largest; use another design if the scale cannot represent your real data.", `bar-value:${tooSmall}`);
      }
      if (row.source.trim() && !validText(row.source, 80)) add("source", "Use a single-line source note up to 80 characters.", "source");
    }
    // Exact adjacent headline + layout reuse only; intentional repetition is
    // allowed. This is neither a creative quality score nor a semantic check.
    const prior = rows[index - 1];
    const reminder = prior && validText(row.headline, 80) && row.layout === prior.layout
      && comparableHeadline(row.headline) === comparableHeadline(prior.headline)
      ? {code: "repeat", message: "Same headline and design as the previous slide. Review whether the repeat is intentional.", field: "headline" as const}
      : null;
    return {key: row.key, blockers, reminder};
  });
  const clearRows = reviewRows.filter(row => row.blockers.length === 0).length;
  return {
    titleInvalid, deckMessages, rows: reviewRows, clearRows,
    reminderRows: reviewRows.filter(row => row.reminder !== null).length,
    blocked: titleInvalid || deckMessages.length > 0 || clearRows !== rows.length,
  };
}

// Evidence-only editorial comparison for UNSAVED fields. The revision label
// belongs to the editor, not the server's signed revision/CAS. It never
// grants approval, saves a revision, or applies a suggested change.
export type DraftEditSeverity = "BLOCK" | "WARNING" | "STYLE";
export interface DraftEditFinding extends DraftReviewIssue {
  severity: DraftEditSeverity;
  sceneKey: number | null;
  evidence: "structural" | "literal-source-change" | "exact-repeat";
  comparison?: { before: string; after: string };
}
export interface DraftNarrationSnapshot {
  revision: string;
  rows: readonly Pick<AuthoredSequenceRow, "key" | "narration">[];
}

function distinctSceneKeys(rows: readonly Pick<AuthoredSequenceRow, "key">[]) {
  return rows.every(row => Number.isSafeInteger(row.key))
    && new Set(rows.map(row => row.key)).size === rows.length;
}
const narrativeText = (text: string) => text.trim().replace(/\s+/g, " ");
const programText = (rows: DraftNarrationSnapshot["rows"]) => rows.map(row => narrativeText(row.narration)).filter(Boolean).join(" ");

/** Recompute from current editor fields after every change; never retain a
 * finding as an approval. Source comparison is optional and literal only:
 * edited words may be valid corrections, so they are warnings, not blockers.
 * Measured narration fit, rights and semantic accuracy remain unverified
 * here; the existing server validation remains authoritative. */
export function reviewDraftEdits(topic: string, rows: readonly AuthoredSequenceRow[], narrated: boolean,
  revision: string, baseline?: DraftNarrationSnapshot, shortDuration=false) {
  if (!revision.trim() || !distinctSceneKeys(rows)) throw new Error("Review requires a current editor revision and distinct slide keys.");
  const structural = reviewDraftSlides(topic, rows, narrated,shortDuration);
  const findings: DraftEditFinding[] = [];
  if (structural.titleInvalid) findings.push({severity:"BLOCK",sceneKey:null,evidence:"structural",code:"title",message:"Enter a valid deck title.",field:null});
  structural.deckMessages.forEach(message => findings.push({severity:"BLOCK",sceneKey:null,evidence:"structural",code:"deck",message,field:null}));
  for (const row of structural.rows) {
    row.blockers.forEach(issue => findings.push({...issue,severity:"BLOCK",sceneKey:row.key,evidence:"structural"}));
    if (row.reminder) findings.push({...row.reminder,severity:"STYLE",sceneKey:row.key,evidence:"exact-repeat"});
  }
  const baselineUsable = !!baseline && baseline.revision.trim() !== "" && distinctSceneKeys(baseline.rows);
  const sourceCompared = narrated && baselineUsable;
  if (sourceCompared && baseline && programText(rows) !== programText(baseline.rows)) {
    const before = new Map(baseline.rows.map(row => [row.key, narrativeText(row.narration)]));
    const after = new Map(rows.map(row => [row.key, narrativeText(row.narration)]));
    let rowChanges = 0;
    for (const [key, text] of after) {
      const prior = before.get(key) ?? "";
      if (text === prior) continue;
      rowChanges++;
      findings.push({severity:"WARNING",sceneKey:key,evidence:"literal-source-change",code:"source-words-changed",field:"narration",
        message:"Spoken text differs from the earlier editor snapshot. Review the original meaning and timing; a deliberate correction is allowed.",
        comparison:{before:prior,after:text}});
    }
    for (const [key, text] of before) {
      if (after.has(key) || !text) continue;
      rowChanges++;
      findings.push({severity:"WARNING",sceneKey:null,evidence:"literal-source-change",code:"source-slide-removed",field:null,
        message:"Spoken text from an earlier slide is no longer in its original slide. Review the full explanation before saving.",
        comparison:{before:text,after:""}});
    }
    if (rowChanges === 0) findings.push({severity:"WARNING",sceneKey:null,evidence:"literal-source-change",code:"source-order-changed",field:null,
      message:"The order of the spoken text changed. Review whether the new sequence preserves the intended explanation.",
      comparison:{before:programText(baseline.rows),after:programText(rows)}});
  }
  return {revision, baselineRevision:sourceCompared && baseline ? baseline.revision : null,
    findings, blocked:structural.blocked, sourceCompared, measuredNarrationFit:"unverified" as const,
    assetRights:"unverified" as const, semanticAccuracy:"unverified" as const};
}
