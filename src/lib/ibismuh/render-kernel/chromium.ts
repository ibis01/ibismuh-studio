// render-kernel/chromium.ts — THE NEUTRAL BROWSER KERNEL (Slice A of the
// multi-engine repair, plus the Slice D typed-preflight P0).
//
// Owns everything genuinely shared about the browser lifecycle:
//   * WB_CHROMIUM_LAUNCH_ARGS — the ONE launch-args source every engine's
//     chromium.launch spreads (moved verbatim from whiteboard/render.ts,
//     where the graphics, 3D, kinetic-slides, slides and rig rasterizers
//     were importing it FROM the whiteboard package — the dependency
//     inversion this kernel kills);
//   * closeBrowserTolerantly — the fault-tolerant shutdown (moved verbatim);
//   * launchRenderBrowser — NEW (Slice D P0): the TYPED browser preflight.
//     Before this slice a missing/wedged Chromium surfaced as Playwright's
//     raw "Executable doesn't exist" Error — a generic message the queue
//     surfaces to the operator with no classification and no remediation.
//     The preflight classifies the four failure shapes (executable missing,
//     launch failed, page failed) as TYPED errors carrying the remediation,
//     and every engine renders through it.
//
// The kernel owns NO lane semantics: no whiteboard strokes, no graphics
// grammar, no slide beats. It is infrastructure.
//
// Server-only: playwright is dynamically imported (the repo's pattern) so
// this module stays out of client bundles.
import fs from "node:fs";

import { log } from "../log";

/**
 * S165 — the render-farm determinism flags (the HyperFrames render-farm
 * pattern, adopted per-engine). These are the cross-machine byte-stability
 * flags: a render farm's workers are NOT the author's laptop — different
 * machines carry different display color profiles and different font
 * rasterization stacks, and both silently change every frame's bytes.
 *
 *   --force-color-profile=srgb  — pins chromium's color management to sRGB
 *     regardless of the host's ICC profile (a worker with a P3 display or a
 *     color-managed X session would otherwise rasterize shifted colors).
 *   --font-render-hinting=none  — pins text rasterization to unhinted
 *     grayscale glyphs (hinting decisions differ across FreeType builds and
 *     fontconfig configs; unhinted rendering is identical everywhere the
 *     same font files are — the glyphs.ts text stack ships its faces).
 *
 * Named separately with this provenance so the pins can hold each flag;
 * the engine launch set below spreads it.
 */
export const WB_CHROMIUM_DETERMINISM_ARGS = [
  "--force-color-profile=srgb",
  "--font-render-hinting=none",
] as const;

/**
 * THE engine chromium launch set — the one launch-args source every
 * engine's chromium.launch spreads. Composed of the container-safe pair
 * (the slides deployment contract: on a 4GB container with the 64MB
 * /dev/shm, a bare launch is SIGKILLed mid-scene by the OOM killer when
 * chromium's shared memory outgrows /dev/shm; --disable-dev-shm-usage moves
 * those segments to /tmp. --no-sandbox is the container user-namespace
 * reality) + the S165 render-farm determinism flags above.
 *
 * Slice A: moved from whiteboard/render.ts to the neutral kernel — the
 * whiteboard renderer re-exports it for compatibility; every other engine
 * imports it from HERE, never from a whiteboard module.
 */
export const WB_CHROMIUM_LAUNCH_ARGS = [
  "--no-sandbox",
  "--disable-dev-shm-usage",
  // GFX-SPRINT-03 (WP-01h) — the raster-determinism record: the threaded-
  // compositor pin (--disable-threaded-compositing) was MEASURED TO BREAK
  // page.screenshot entirely in this chromium build ("Unable to capture
  // screenshot", session-wide, even a minimal page) — it stays OUT, and
  // the capture-discipline mitigations (the compositor-flush gate + the
  // warm-up capture, graphics/render.ts) carry the race fix instead. The
  // two-render receipt per film honestly reports any residual byte
  // difference. Also measured NOT to help (one DEADLOCKS idle headless
  // captures): --run-all-compositor-stages-before-draw,
  // --disable-partial-raster, --disable-checker-imaging,
  // --force-device-scale-factor.
  ...WB_CHROMIUM_DETERMINISM_ARGS,
] as const;

// ---------------------------------------------------------------------------
// Slice D P0 — the typed browser preflight
// ---------------------------------------------------------------------------

/** The preflight failure classes. Each one is an operator-actionable truth:
 *  "executable-missing" means install/repair the browser binary;
 *  "launch-failed" means the binary exists but could not start (flags,
 *  sandbox, memory);
 *  "page-failed" means the browser ran but a page/context could not be
 *  created (rare — resource exhaustion);
 *  "ffmpeg-missing" means the assembly toolchain is absent. */
export type BrowserPreflightFailureKind =
  | "executable-missing"
  | "launch-failed"
  | "page-failed"
  | "ffmpeg-missing";

const REMEDIATION: Record<BrowserPreflightFailureKind, string> = {
  "executable-missing":
    "install the browser binary for the installed playwright version (npx playwright install chromium) and re-run the render",
  "launch-failed":
    "check the launch flags against the container (—no-sandbox is required as non-root) and available memory, then re-run",
  "page-failed":
    "the browser started but refused a page/context — check available memory and browser logs, then re-run",
  "ffmpeg-missing":
    "install ffmpeg on the worker image — renders cannot assemble without it",
};

/** The typed preflight failure. `kind` is machine-readable (the queue's
 *  failure-state classifier and the retry policy read it); `message` names
 *  the engine, the stage and the underlying cause; `remediation` is the
 *  operator-facing next step. The underlying error rides `cause` — never
 *  swallowed, never fabricated. */
export class BrowserPreflightError extends Error {
  readonly kind: BrowserPreflightFailureKind;
  readonly engine: string;
  readonly remediation: string;
  constructor(kind: BrowserPreflightFailureKind, engine: string, cause: unknown) {
    const underlying = cause instanceof Error ? cause.message : String(cause);
    super(
      `${engine} render cannot start: the browser ${kind === "ffmpeg-missing" ? "toolchain" : "runtime"} failed preflight (${kind}) — ${underlying}. Remediation: ${REMEDIATION[kind]}`,
    );
    this.name = "BrowserPreflightError";
    this.kind = kind;
    this.engine = engine;
    this.remediation = REMEDIATION[kind];
    // Node's Error cause plumbing keeps the original stack reachable.
    (this as { cause?: unknown }).cause = cause;
  }
}

export interface RenderBrowserHandle {
  browser: import("playwright").Browser;
  /** The engine label the preflight used (rides typed failures). */
  engine: string;
}

/** The typed browser preflight + launch. Throws BrowserPreflightError
 *  (executable-missing / launch-failed) instead of Playwright's raw
 *  "Executable doesn't exist" — the queue's failure state then carries an
 *  operator-actionable message instead of a generic one. The launch args
 *  are ALWAYS WB_CHROMIUM_LAUNCH_ARGS (one launch-args law, every engine). */
export async function launchRenderBrowser(engine: string): Promise<RenderBrowserHandle> {
  const { chromium } = await import("playwright");
  // Preflight 1 — the executable: playwright resolves the binary path for
  // the installed version; a missing binary (fresh image, pruned cache,
  // version mismatch) is classified BEFORE the launch so the message names
  // the install remediation instead of a launch stack trace.
  let executablePath: string;
  try {
    executablePath = chromium.executablePath();
  } catch (err) {
    throw new BrowserPreflightError("executable-missing", engine, err);
  }
  if (!executablePath || !fs.existsSync(executablePath)) {
    throw new BrowserPreflightError(
      "executable-missing",
      engine,
      new Error(`chromium executable not found at ${executablePath || "<unresolved>"}`),
    );
  }
  try {
    const browser = await chromium.launch({ headless: true, args: [...WB_CHROMIUM_LAUNCH_ARGS] });
    return { browser, engine };
  } catch (err) {
    throw new BrowserPreflightError("launch-failed", engine, err);
  }
}

/** Open a page in a preflighted browser with the typed page-failure class.
 *  The security route-abort wiring stays the CALLER's law (each engine
 *  aborts its own routes) — the kernel only classifies the failure. */
export async function newRenderPage(
  browser: import("playwright").Browser,
  engine: string,
  viewport: { width: number; height: number },
): Promise<{ context: import("playwright").BrowserContext; page: import("playwright").Page }> {
  try {
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    return { context, page };
  } catch (err) {
    throw new BrowserPreflightError("page-failed", engine, err);
  }
}

// ---------------------------------------------------------------------------
// The fault-tolerant shutdown (moved verbatim from whiteboard/render.ts —
// the Slice 2 receipt carries its provenance)
// ---------------------------------------------------------------------------

export interface TolerantCloseBrowser {
  close(): Promise<void>;
  /** Playwright's `Browser` type does not declare `process()` (it exists at
   *  runtime on chromium-launched browsers) — optional on purpose, so the
   *  real Browser passes structurally; a null result just skips the kill. */
  process?(): import("child_process").ChildProcess | null;
}

const BROWSER_CLOSE_TIMEOUT_MS = 15_000;

/** Slice 2 — the fault-tolerant browser shutdown. `finally { await
 *  browser.close() }` had two failure modes that could take a finished
 *  render down with it: a close() that REJECTS (a crashed/already-dead
 *  browser) threw out of the finally and buried the result that was
 *  already on disk, and a close() that HANGS (wedged stdio pipe) hung the
 *  worker forever. This races the graceful close against a deadline; any
 *  non-graceful outcome hard-kills the chromium child — SIGKILL on an
 *  already-exited child is a no-op, so the kill is always safe. The helper
 *  itself never throws and never hangs past the deadline. */
export async function closeBrowserTolerantly(
  browser: TolerantCloseBrowser | null | undefined,
  opts: { timeoutMs?: number; label?: string } = {},
): Promise<void> {
  if (!browser) return;
  const timeoutMs = opts.timeoutMs ?? BROWSER_CLOSE_TIMEOUT_MS;
  let graceful = false;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      browser.close().then(
        () => { graceful = true; },
        () => { graceful = false; },
      ),
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new Error("close deadline")), timeoutMs);
      }),
    ]);
  } catch {
    // The deadline won the race — the graceful close is wedged; fall
    // through to the hard kill. (close()'s own rejection never lands here:
    // it is converted to a graceful=false resolution above.)
  } finally {
    if (deadline !== undefined) clearTimeout(deadline);
  }
  if (graceful) return;
  try {
    // The child may already be gone — kill() on an exited child is a no-op.
    browser.process?.()?.kill("SIGKILL");
  } catch { /* nothing to kill */ }
  if (opts.label) {
    // Named, never silent: the breadcrumb that says the shutdown degraded
    // (the structured log line carries the lane label).
    log.child({ mod: "render-kernel", lane: opts.label }).warn(
      "browser close did not complete gracefully; the child was hard-killed",
    );
  }
}

/** The typed ffmpeg preflight (Slice D P0 — "generic error reporting when
 *  the toolchain is unavailable"). Runs `ffmpeg -version` through the
 *  zombie-aware runner and classifies absence as a typed
 *  BrowserPreflightError("ffmpeg-missing") — the render queue then reports
 *  the remediation instead of an opaque spawn ENOENT. Cheap enough to call
 *  once per render. */
export async function assertFfmpegAvailable(engine: string): Promise<void> {
  const { runProcess } = await import("../proc");
  try {
    await runProcess("ffmpeg", ["-version"], { timeoutMs: 15_000, label: `${engine}-preflight` });
  } catch (err) {
    throw new BrowserPreflightError("ffmpeg-missing", engine, err);
  }
}
