"use client";

import { Copy, AlertCircle, CheckCircle2, ArrowUpRight } from "lucide-react";
import type { DraftDeckReview, DraftReviewField } from "@/lib/ibismuh/authored-slide-draft-review";
import { Button } from "@/components/ui/button";
import { duplicateSequenceReason, sequenceLimits, sequenceTiming, type AuthoredSequenceRow } from "@/lib/ibismuh/authored-slide-sequence";

const time = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

export function AuthoredSlidesSequence({ rows, narrated, disabled, onJump, onDuplicate, notice, review, onCorrect, onTitle }: {
  rows: readonly AuthoredSequenceRow[];
  narrated: boolean;
  disabled?: boolean;
  onJump: (key: number) => void;
  onDuplicate: (key: number) => void;
  notice: string;
  review: DraftDeckReview;
  onCorrect: (key: number, field: DraftReviewField) => void;
  onTitle: () => void;
}) {
  const { entries, totalMs } = sequenceTiming(rows);
  const limits = sequenceLimits(narrated);
  const overMs = Math.max(0, totalMs - limits.maxMs);
  const underMs = Math.max(0, limits.minMs - totalMs);
  return <section aria-label="Draft slide sequence" className="@container min-w-0 space-y-3 rounded-xl border border-border bg-background/50 p-3">
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h4 className="text-sm font-semibold">Sequence &amp; timing</h4>
        <p className="text-xs text-muted-foreground">Select a slide to edit its content. Copying adds a new draft slide immediately after the original.</p>
      </div>
      <p className="max-w-full rounded-md border border-border px-2 py-1 text-xs font-medium tabular-nums">
        {rows.length}/{limits.maxRows} slides · {totalMs / 1000}s / {limits.maxMs / 1000}s
      </p>
    </div>
    <p aria-live="polite" className={`text-xs ${overMs || underMs ? "text-amber-800 dark:text-amber-300" : "text-muted-foreground"}`}>
      {overMs ? `Reduce duration by ${overMs / 1000}s before saving.` : underMs ? `Add ${underMs / 1000}s to reach the ${limits.minMs / 1000}s narrated minimum.` : `${(limits.maxMs - totalMs) / 1000}s remaining in the deck budget.`}
    </p>
    <div aria-label="Draft review summary" className="min-w-0 rounded-lg border border-border bg-card/50 p-2 space-y-1">
      <p aria-live="polite" className="text-sm font-medium">Draft review · {review.clearRows}/{rows.length} slides clear{review.reminderRows ? ` · ${review.reminderRows} reminder${review.reminderRows===1?"":"s"}` : ""}</p>
      {review.titleInvalid && <Button type="button" variant="ghost" size="sm" className="h-auto min-h-8 w-full justify-start whitespace-normal break-words text-left" disabled={disabled} onClick={onTitle}><AlertCircle className="shrink-0" aria-hidden/>Enter the deck title (1–120 characters).</Button>}
      {review.deckMessages.map(message => <p key={message} className="break-words text-xs text-amber-800 dark:text-amber-300">{message}</p>)}
      <p className="break-words text-xs text-muted-foreground">Draft structure only. Not a factual, image-rights, speech-fit or render verification. Saving still uses the existing server validation.</p>
    </div>
    <ol className="grid min-w-0 gap-2 @[450px]:grid-cols-[repeat(2,minmax(0,1fr))]">
      {entries.map(({ row, index, startMs, endMs }) => {
        const reason = duplicateSequenceReason(rows, row.key, narrated, disabled);
        const status = review.rows[index];
        return <li key={row.key} className="min-w-0 rounded-lg border border-border bg-card/60 p-2 space-y-1">
          <button type="button" className="block min-w-0 w-full rounded px-1 py-1 text-left focus-visible:outline-2 focus-visible:outline-primary" aria-label={`Jump to slide ${index + 1}`} onClick={() => onJump(row.key)}>
            <span className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted-foreground tabular-nums"><span>Slide {index + 1}</span><span>{time(startMs)}–{time(endMs)} · {row.durationMs / 1000}s</span></span>
            <span className="block break-words text-sm font-medium">{row.headline.trim() || "Untitled slide"}</span>
          </button>
          <div aria-label={`Slide ${index + 1} draft checks`} className="min-w-0 space-y-1 px-1">
            <p className={`flex min-w-0 items-center gap-1 text-xs font-medium ${status.blockers.length ? "text-amber-800 dark:text-amber-300" : "text-muted-foreground"}`}>
              {status.blockers.length ? <AlertCircle className="h-4 w-4 shrink-0" aria-hidden/> : <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden/>}
              {status.blockers.length ? `${status.blockers.length} correction${status.blockers.length===1?"":"s"} needed` : "Fields complete"}
            </p>
            {status.blockers.map(issue => issue.field ? <button key={issue.code} type="button" disabled={disabled} className="flex min-h-8 w-full min-w-0 items-start gap-1 rounded px-1 py-1 text-left text-xs text-amber-900 dark:text-amber-200 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-65" aria-label={`Correct slide ${index+1}: ${issue.message}`} onClick={() => { if (issue.field) onCorrect(row.key, issue.field); }}><ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden/><span className="min-w-0 break-words">{issue.message}</span></button> : <p key={issue.code} className="break-words text-xs text-amber-800 dark:text-amber-300">{issue.message}</p>)}
            {status.reminder && <p className="break-words text-xs text-muted-foreground"><strong>Review reminder:</strong> {status.reminder.message}</p>}
          </div>
          <Button type="button" variant="outline" size="sm" className="h-auto min-h-8 w-full min-w-0 max-w-full whitespace-normal break-words text-center" aria-label={`Duplicate slide ${index + 1}`} disabled={!!reason} onClick={() => onDuplicate(row.key)}><Copy className="h-4 w-4" aria-hidden/>Duplicate · +{row.durationMs / 1000}s</Button>
          {reason && <p className="break-words text-xs text-muted-foreground">{reason}</p>}
        </li>;
      })}
    </ol>
    <p role="status" className="break-words text-xs text-muted-foreground">{notice ? `Last action: ${notice}` : "Draft sequence only. Saving does not render or approve audio; existing media rights are checked again when saving."}</p>
  </section>;
}
