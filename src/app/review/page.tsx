"use client";

// /review?t=<token> — the REVIEWER's blind sheet (Phase C).
//
// A standalone surface (no app shell — the reviewer is independent of the
// org). The order of operations is the rubric's own law: instructions and
// the nine-dimension rubric render BEFORE any playback; one clip at a
// time; every dimension scored before the next clip unlocks; the stills
// sheet unlocks only after the second completed watch (the server
// enforces the unlock; this page only shows what the server released).
// The score is entirely the reviewer's — nothing here scores anything.

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

interface ReviewerView {
  sessionId: string;
  status: string;
  dimensions: readonly string[];
  instructions: string;
  deadlineAt: string | null;
  submittedAt: string | null;
  submissionVersion: number;
  artifacts: { code: string; durationSec: number; mediaPath: string }[];
  sheets: Record<string, string>;
}

interface ScoreDraft {
  score: number;
  note: string;
}

const SCORE_LABELS = ["1 — poor", "2 — weak", "3 — fair", "4 — good", "5 — excellent"];

export default function ReviewSheetPage() {
  // The App Router law: useSearchParams in a client page rides a Suspense
  // boundary (the static shell renders the fallback; the sheet hydrates
  // with the real token — no server/client branch, no hydration mismatch).
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-screen max-w-2xl items-center justify-center p-6 sm:p-8">
          <p className="text-neutral-500">Loading your review sheet…</p>
        </main>
      }
    >
      <ReviewSheet />
    </Suspense>
  );
}

function ReviewSheet() {
  const token = useSearchParams().get("t");
  const [view, setView] = useState<ReviewerView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [idx, setIdx] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Record<string, ScoreDraft>>>({});
  const [plays, setPlays] = useState<Record<string, number>>({});
  const [submitState, setSubmitState] = useState<"idle" | "confirm" | "sending" | "done" | "error">("idle");
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!token) return; // the missing-token case renders from the derived value
    fetch(`/api/review/view?t=${encodeURIComponent(token)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "the sheet could not load");
        return r.json() as Promise<ReviewerView>;
      })
      .then((v) => {
        setView(v);
        void fetch("/api/review/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ t: token, type: "session-open" }),
        });
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "the sheet could not load"));
  }, [token]);

  const postEvent = useCallback(
    (type: string, artifactCode: string | null, metadata?: Record<string, unknown>) => {
      if (!token) return;
      void fetch("/api/review/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ t: token, type, artifactCode, ...(metadata ? { metadata } : {}) }),
      }).catch(() => {}); // audit events are best-effort on the wire
    },
    [token]
  );

  const artifact = view?.artifacts[idx] ?? null;
  const draft = useMemo(
    () => (artifact ? drafts[artifact.code] ?? {} : {}),
    [artifact, drafts]
  );
  const allScored = useMemo(
    () =>
      artifact != null &&
      (view?.dimensions ?? []).every((d) => typeof draft[d]?.score === "number"),
    [artifact, draft, view]
  );

  const setScore = (dimension: string, score: number) => {
    if (!artifact) return;
    setDrafts((prev) => ({
      ...prev,
      [artifact.code]: {
        ...(prev[artifact.code] ?? {}),
        [dimension]: {
          score,
          note: prev[artifact.code]?.[dimension]?.note ?? "",
        },
      },
    }));
  };

  const setNote = (dimension: string, note: string) => {
    if (!artifact) return;
    setDrafts((prev) => ({
      ...prev,
      [artifact.code]: {
        ...(prev[artifact.code] ?? {}),
        [dimension]: {
          score: prev[artifact.code]?.[dimension]?.score ?? 0,
          note: note.slice(0, 500),
        },
      },
    }));
  };

  const rowsForSubmit = useCallback(() => {
    if (!view) return [];
    const rows: { artifactCode: string; dimension: string; score: number; note?: string }[] = [];
    for (const a of view.artifacts) {
      for (const d of view.dimensions) {
        const cell = drafts[a.code]?.[d];
        if (!cell || typeof cell.score !== "number") return [];
        rows.push({
          artifactCode: a.code,
          dimension: d,
          score: cell.score,
          ...(cell.note.trim() ? { note: cell.note.trim() } : {}),
        });
      }
    }
    return rows;
  }, [view, drafts]);

  const allArtifactsScored = useMemo(
    () =>
      view != null &&
      view.artifacts.every((a) =>
        view.dimensions.every((d) => typeof drafts[a.code]?.[d]?.score === "number")
      ),
    [view, drafts]
  );

  const submit = async () => {
    if (!token) return;
    setSubmitState("sending");
    try {
      const rows = rowsForSubmit();
      const res = await fetch("/api/review/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ t: token, rows }),
      });
      const body = (await res.json()) as { error?: string; version?: number; note?: string };
      if (!res.ok) throw new Error(body.error ?? "submission failed");
      setSubmitState("done");
      setSubmitMessage(
        `Submission recorded (version ${body.version}).${body.note ? " " + body.note : ""}`
      );
    } catch (e) {
      setSubmitState("error");
      setSubmitMessage(e instanceof Error ? e.message : "submission failed");
    }
  };

  if (error || !token) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-4 p-6 sm:p-8">
        {/* The reviewer is independent of the org — no app shell. The error
            state still carries the brand and the next step so the page reads
            as a designed dead-end, not a blank void (the 2026-12 layout
            review). */}
        <p className="text-sm font-semibold tracking-tight text-neutral-400">
          Ibismuh Studio · Blind review
        </p>
        <div className="w-full rounded-lg border border-red-300 bg-red-50 p-6 text-center">
          <h1 className="text-lg font-semibold text-red-800">Review link problem</h1>
          <p className="mt-2 text-sm text-red-700">
            {error ?? "This review link is incomplete — the operator's link carries a reviewer token after ?t=."}
          </p>
        </div>
        <p className="max-w-md text-center text-sm leading-6 text-neutral-500">
          Check that the link was pasted whole (it may have been wrapped or
          truncated by your messenger), or ask the operator who sent it to
          re-share your personal review link.
        </p>
      </main>
    );
  }

  if (!view) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl items-center justify-center p-6 sm:p-8">
        <p className="text-neutral-500">Loading your review sheet…</p>
      </main>
    );
  }

  if (view.status !== "open") {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center p-6 sm:p-8 text-center">
        <h1 className="text-2xl font-bold">This review session has closed</h1>
        <p className="mt-3 text-neutral-600">
          The session was unmasked — submissions are closed. Thank you for participating.
        </p>
        {view.submittedAt ? (
          <p className="mt-1 text-sm text-neutral-500">
            Your submission (version {view.submissionVersion}) is part of the record.
          </p>
        ) : null}
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Blind video review</h1>
        <p className="mt-1 text-sm text-neutral-500">
          {view.artifacts.length} clip{view.artifacts.length === 1 ? "" : "s"} · 9 dimensions · 1–5 scale
          {view.deadlineAt ? ` · deadline ${new Date(view.deadlineAt).toLocaleString()}` : ""}
        </p>
      </header>

      <section className="mb-6 rounded-lg border border-neutral-200 bg-neutral-50 p-5">
        <h2 className="font-semibold">Before you begin</h2>
        <p className="mt-2 text-sm leading-6 text-neutral-700">{view.instructions}</p>
        <ul className="mt-3 grid grid-cols-1 gap-1 text-sm text-neutral-700 sm:grid-cols-2">
          {view.dimensions.map((d) => (
            <li key={d} className="flex items-center gap-2">
              <span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full bg-neutral-400" />
              {d}
            </li>
          ))}
        </ul>
      </section>

      {view.submittedAt ? (
        <section className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 p-5">
          <h2 className="font-semibold text-emerald-800">
            Your submission is recorded (version {view.submissionVersion})
          </h2>
          <p className="mt-2 text-sm text-emerald-700">
            You may amend below — an amendment is recorded as a NEW version; the original is never
            silently changed.
          </p>
        </section>
      ) : null}

      {artifact ? (
        <section aria-label={`clip ${idx + 1} of ${view.artifacts.length}`} className="mb-8">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">
              Clip {idx + 1} of {view.artifacts.length}
            </h2>
            <span className="text-sm text-neutral-500">
              {plays[artifact.code] ?? 0} completed watch
              {(plays[artifact.code] ?? 0) === 1 ? "" : "es"}
            </span>
          </div>

          <video
            ref={videoRef}
            key={artifact.code}
            className="w-full rounded-lg border border-neutral-300 bg-black"
            controls
            preload="metadata"
            src={artifact.mediaPath}
            onPlay={() => postEvent("playback-start", artifact.code)}
            onPause={() => postEvent("pause", artifact.code)}
            onEnded={() => {
              postEvent("playback-complete", artifact.code);
              setPlays((p) => ({ ...p, [artifact.code]: (p[artifact.code] ?? 0) + 1 }));
            }}
          />

          {view.sheets[artifact.code] ? (
            <div className="mt-3">
              <button
                type="button"
                className="text-sm font-medium text-neutral-700 underline"
                onClick={() => {
                  setSheetOpen(sheetOpen === artifact.code ? null : artifact.code);
                  if (sheetOpen !== artifact.code) postEvent("sheet-open", artifact.code);
                }}
              >
                {sheetOpen === artifact.code ? "Hide stills sheet" : "Open stills sheet (unlocked)"}
              </button>
              {sheetOpen === artifact.code ? (
                // 2026-12 density law — a contact sheet can run several
                // viewports tall; it scrolls inside a bounded plane.
                <div className="mt-2 max-h-[60vh] overflow-y-auto tf-scroll-bar rounded-lg border border-neutral-300">
                  <img
                    src={view.sheets[artifact.code]}
                    alt={`Stills sheet for clip ${idx + 1}`}
                    className="block w-full"
                  />
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-3 text-xs text-neutral-400">
              The stills sheet unlocks after your second full watch.
            </p>
          )}

          {/* 2026-12 density law — nine scored dimensions stack ~1,000px of
              cards; the sheet scrolls a bounded max-h plane so the clip nav
              and the submit footer stay in reach. */}
          <div className="mt-4 max-h-[60vh] overflow-y-auto tf-scroll-bar space-y-4">
            {view.dimensions.map((d) => (
              <div key={d} className="rounded-lg border border-neutral-200 p-4">
                <fieldset>
                  <legend className="text-sm font-semibold">{d}</legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {SCORE_LABELS.map((label, i) => {
                      const value = i + 1;
                      const checked = draft[d]?.score === value;
                      return (
                        <label
                          key={value}
                          className={`cursor-pointer rounded-md border px-3 py-1.5 text-sm ${
                            checked
                              ? "border-neutral-900 bg-neutral-900 text-white"
                              : "border-neutral-300 bg-white text-neutral-700 hover:border-neutral-500"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`${artifact.code}-${d}`}
                            className="sr-only"
                            value={value}
                            checked={checked}
                            onChange={() => setScore(d, value)}
                          />
                          {label}
                        </label>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    placeholder="Optional note (timecodes welcome, e.g. 12.3s hand jumps)"
                    className="mt-3 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
                    value={draft[d]?.note ?? ""}
                    onChange={(e) => setNote(d, e.target.value)}
                    maxLength={500}
                  />
                </fieldset>
              </div>
            ))}
          </div>

          <div className="mt-5 flex items-center justify-between">
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => setIdx((i) => Math.max(0, i - 1))}
              className="rounded-md border border-neutral-300 px-4 py-2 text-sm disabled:opacity-40"
            >
              Previous clip
            </button>
            {idx < view.artifacts.length - 1 ? (
              <button
                type="button"
                disabled={!allScored}
                onClick={() => setIdx((i) => Math.min(view.artifacts.length - 1, i + 1))}
                className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
              >
                {allScored ? "Next clip" : "Score every dimension to continue"}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      <footer className="border-t border-neutral-200 pt-6">
        {submitState === "done" ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            {submitMessage}
          </div>
        ) : submitState === "confirm" ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-medium text-amber-900">
              Submit your scores for all {view.artifacts.length} clips?
            </p>
            <p className="mt-1 text-xs text-amber-800">
              You can amend afterwards — amendments are new versions, the original is preserved.
            </p>
            <div className="mt-3 flex gap-3">
              <button
                type="button"
                onClick={() => void submit()}
                className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
              >
                Confirm and submit
              </button>
              <button
                type="button"
                onClick={() => setSubmitState("idle")}
                className="rounded-md border border-neutral-300 px-4 py-2 text-sm"
              >
                Keep editing
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={!allArtifactsScored || submitState === "sending"}
            onClick={() => setSubmitState("confirm")}
            className="w-full rounded-md bg-neutral-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
          >
            {allArtifactsScored
              ? view.submittedAt
                ? "Submit amendment (new version)"
                : "Submit scores"
              : `Score every dimension on every clip to submit (${view.artifacts.length} clips × 9 dimensions)`}
          </button>
        )}
        {submitState === "error" ? (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {submitMessage}
          </div>
        ) : null}
      </footer>
    </main>
  );
}
