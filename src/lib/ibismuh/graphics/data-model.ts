// GFX-SPRINT-03 — the DATA STORYTELLING system (WP-07).
//
// ONE authoritative data model per film: every chart row, counter, callout
// number, comparison annotation and insight sentence is DERIVED from the
// declared dataset — no scene hand-types a number that the model also
// knows. The frame-level consistency test then proves the on-screen truth:
// at sampled frames, a counter's displayed value and the chart progress
// that represents the same quantity must agree (or the target value must
// be clearly distinguished from the current value).
//
// §10's viewer-facing language law is enforced by the vocabulary scanner:
//   FORBIDDEN_VIEWER_TERMS — "benchmark fixture", "data-to-pixel mapping",
//   "test values", "rendering validation", internal implementation
//   descriptions — scanned across EVERY viewer-facing string of the doc
//   (titles, narration, labels, callouts, captions) with the exact
//   finding reported. Illustrative datasets stay DISCLOSED ("illustrative
//   example data" — a viewer-facing disclosure, not an engineering term).
//
// Every data scene must carry a MEANINGFUL INSIGHT (§10): the model
// derives the comparison sentences (× ratios, deltas) from the data so
// the insight is computed, never invented.
//
// PURE — no fs, no DOM, no clock, no randomness.
import type { GraphicsDoc } from "./types";
import { counterValueAt, windowProgress } from "./choreography";

// ---------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------

export interface DataPoint { label: string; value: number; unit?: string }

/** ONE declared dataset: the film's only numeric source of truth. */
export interface DataSet {
  name: string;
  /** The disclosure line (viewer-facing; the honesty law). */
  disclosure: string;
  points: DataPoint[];
  /** Optional named single-value series (KPIs). */
  scalars?: Record<string, { value: number; unit?: string; label: string }>;
}

/** Derive a chart payload's data rows from the model (the derivation —
 *  never re-typed in the scene). */
export function chartRows(ds: DataSet, keys: string[]): { label: string; value: number; unit?: string }[] {
  return keys.map((k) => {
    const p = ds.points.find((d) => d.label === k);
    if (p === undefined) throw new Error(`chartRows: dataset "${ds.name}" has no point "${k}"`);
    return { label: p.label, value: p.value, ...(p.unit !== undefined ? { unit: p.unit } : {}) };
  });
}

/** A computed comparison insight: "Summer produces about 3× the energy of
 *  Winter" — derived, quantized, viewer-facing (no dev vocabulary). */
export function ratioSentence(ds: DataSet, highKey: string, lowKey: string, unit: string): string {
  const hi = ds.points.find((d) => d.label === highKey);
  const lo = ds.points.find((d) => d.label === lowKey);
  if (hi === undefined || lo === undefined) throw new Error(`ratioSentence: missing ${highKey}/${lowKey} in "${ds.name}"`);
  const r = lo.value === 0 ? 0 : hi.value / lo.value;
  const rounded = r >= 10 ? Math.round(r) : Math.round(r * 10) / 10;
  return `${highKey} produces about ${rounded}× the ${unit} of ${lowKey}`;
}

/** A computed sum/difference sentence ("Generated 5 = Home use 3 + …"). */
export function balanceSentence(ds: DataSet, totalKey: string, partKeys: string[]): string {
  const total = ds.points.find((d) => d.label === totalKey);
  if (total === undefined) throw new Error(`balanceSentence: missing ${totalKey} in "${ds.name}"`);
  const parts = partKeys.map((k) => {
    const p = ds.points.find((d) => d.label === k);
    if (p === undefined) throw new Error(`balanceSentence: missing ${k} in "${ds.name}"`);
    return p;
  });
  const sum = parts.reduce((s, p) => s + p.value, 0);
  if (Math.abs(sum - total.value) > 1e-9) {
    throw new Error(`balanceSentence: parts [${partKeys.join(", ")}] sum to ${sum}, but ${totalKey} is ${total.value} — the model must reconcile`);
  }
  return `${totalKey} ${total.value} = ${parts.map((p) => `${p.label} ${p.value}`).join(" + ")}`;
}

/** Monthly-series helpers (the trend scenes): peak, trough, indices. */
export function seriesStats(values: number[]): { peak: number; trough: number; peakIdx: number; troughIdx: number } {
  let peakIdx = 0, troughIdx = 0;
  values.forEach((v, i) => {
    if (v > values[peakIdx]) peakIdx = i;
    if (v < values[troughIdx]) troughIdx = i;
  });
  return {
    peak: values[peakIdx] ?? 0,
    trough: values[troughIdx] ?? 0,
    peakIdx,
    troughIdx,
  };
}

export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// ---------------------------------------------------------------------------
// The frame-consistency law (§10): counters and charts agree per frame
// ---------------------------------------------------------------------------

export interface ConsistencySpec {
  /** A counter window. */
  counter: { from: number; to: number; delayMs: number; durationMs: number };
  /** The chart window that represents the SAME quantity (its reveal
   *  progress must track the counter's value progress — or the film must
   *  label target-vs-current explicitly, which the checker ALSO accepts
   *  via `targetLabelled: true`). */
  chart?: { delayMs: number; durationMs: number };
  /** When true, the chart explicitly labels the TARGET value (the
   *  disclosure law) — agreement is then only required at completion. */
  targetLabelled?: boolean;
  /** Tolerance on the value scale (default 0.01 absolute or 1%). */
  tol?: number;
}

export interface ConsistencyFinding {
  tMs: number;
  counterValue: number;
  chartProgress: number;
  expected: number;
  delta: number;
  pass: boolean;
}

/** Sample a consistency spec at scene times and report per-frame
 *  agreement (the frame-level mathematical consistency test — pure, no
 *  rendering). The law: chartProgress(t) ≈ valueProgress(t) whenever the
 *  chart represents the counter's quantity mid-animation; at completion
 *  both are exact. */
export function verifyCounterChartConsistency(spec: ConsistencySpec, sampleMs: number[], t0 = 0): ConsistencyFinding[] {
  const tol = spec.tol ?? 0.01;
  const out: ConsistencyFinding[] = [];
  for (const tRel of sampleMs) {
    const t = t0 + tRel;
    const v = counterValueAt(t, spec.counter.from, spec.counter.to, spec.counter.delayMs, spec.counter.durationMs);
    const valueProgress = spec.counter.to === spec.counter.from ? 1 : (v - spec.counter.from) / (spec.counter.to - spec.counter.from);
    const chartProgress = spec.chart === undefined ? 1 : windowProgress(t, spec.chart.delayMs, spec.chart.durationMs);
    const delta = Math.abs(chartProgress - valueProgress);
    const complete = t >= Math.max(spec.counter.delayMs + spec.counter.durationMs, spec.chart ? spec.chart.delayMs + spec.chart.durationMs : 0);
    const pass = complete ? delta < 1e-9 : (spec.targetLabelled === true ? true : delta <= tol);
    out.push({ tMs: Math.round(t), counterValue: Math.round(v * 1000) / 1000, chartProgress: Math.round(chartProgress * 1000) / 1000, expected: Math.round(valueProgress * 1000) / 1000, delta: Math.round(delta * 1000) / 1000, pass });
  }
  return out;
}

/** The counter target-vs-current disclosure check: a scene that shows a
 *  mid-interpolation counter MUST carry the disclosure (a "target"
 *  label) or the counter must complete before any dependent visual is
 *  read. Implemented as a policy check the builder asserts. */
export function assertCounterDisclosure(hasTargetLabel: boolean, completesBeforeDependents: boolean): void {
  if (!hasTargetLabel && !completesBeforeDependents) {
    throw new Error("assertCounterDisclosure: a mid-interpolation counter needs a target-value disclosure or completion before dependents");
  }
}

// ---------------------------------------------------------------------------
// The viewer-language law (§10): no developer terminology on screen
// ---------------------------------------------------------------------------

/** The forbidden viewer-facing terms — each is an engineering concept that
 *  must never reach the audience. The scanner is case-insensitive,
 *  substring matched. */
export const FORBIDDEN_VIEWER_TERMS: readonly string[] = [
  "benchmark fixture",
  "fixture",
  "data-to-pixel",
  "data to pixel",
  "pixel mapping",
  "test value",
  "test values",
  "rendering validation",
  "validation fixture",
  "exact source values",
  "engine guarantee",
  "strict-write",
  "graphics doc",
  "fixture table",
  "the engine draws",
  "declared fixture",
];

export interface LanguageFinding {
  where: string;
  term: string;
  excerpt: string;
}

/** Scan every viewer-facing string of a doc (titles, narration, text
 *  payloads, callouts, counter units, bar labels + sources, event labels)
 *  for the forbidden vocabulary. Returns exact findings (the §10 law:
 *  nothing developer-facing reaches the audience). */
export function scanViewerLanguage(doc: GraphicsDoc): LanguageFinding[] {
  const findings: LanguageFinding[] = [];
  const hay: [string, string][] = [
    ["title", doc.title],
    ...doc.scenes.flatMap((s, si): [string, string][] => [
      [`scene ${si + 1} (${s.id}) narration`, s.narration],
      ...s.elements.flatMap((el): [string, string][] => {
        const out: [string, string][] = [];
        if (el.text?.text !== undefined) out.push([`scene ${si + 1} ${el.id} text`, el.text.text]);
        if (el.callout?.text !== undefined) out.push([`scene ${si + 1} ${el.id} callout`, el.callout.text]);
        if (el.counter?.unit !== undefined) out.push([`scene ${si + 1} ${el.id} counter unit`, el.counter.unit]);
        if (el.counter?.source !== undefined) out.push([`scene ${si + 1} ${el.id} counter source`, el.counter.source]);
        for (const [i, row] of (el.bar?.data ?? []).entries()) {
          out.push([`scene ${si + 1} ${el.id} bar row ${i}`, row.label]);
          if (row.source !== undefined) out.push([`scene ${si + 1} ${el.id} bar row ${i} source`, row.source]);
        }
        if (el.bar?.unit !== undefined) out.push([`scene ${si + 1} ${el.id} bar unit`, el.bar.unit]);
        for (const ev of s.events ?? []) {
          if (ev.label !== undefined) out.push([`scene ${si + 1} ${el.id} event`, ev.label]);
        }
        return out;
      }),
    ]),
  ];
  for (const [where, text] of hay) {
    if (text === undefined) continue;
    const lower = text.toLowerCase();
    for (const term of FORBIDDEN_VIEWER_TERMS) {
      const t = term.toLowerCase();
      let idx = lower.indexOf(t);
      while (idx >= 0) {
        findings.push({ where, term, excerpt: text.slice(Math.max(0, idx - 24), idx + term.length + 24) });
        idx = lower.indexOf(t, idx + t.length);
      }
    }
  }
  return findings;
}

/** The disclosure formatting law: the ONE viewer-facing disclosure line
 *  ("Illustrative example data" family) every data scene carries. */
export function disclosureLine(ds: DataSet): string {
  return ds.disclosure;
}
