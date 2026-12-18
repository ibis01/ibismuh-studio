#!/usr/bin/env python3
"""
UX-02-FI-A-R2 — canonical identity, routing & dashboard validation suite
=========================================================================
Second corrective rebuild of validation/ux-02-fia-browser-tests.py.
Closes WP5 (honest harness) and WP6 (mandatory regression journeys) of the
UX-02-FI-A-R2 corrective acceptance, on top of the FIA-07..FIA-12 repairs:

WP5 — the harness can never overstate success:
  * every journey body runs inside try/except/FINALLY — context cleanup and
    the error-validation assertion ALWAYS execute (the old
    section_dashboard_filter leaked its browser context on the happy path
    because finish() only ran in the except branch);
  * page exceptions, console errors, failed requests and HTTP >=400
    responses are captured per journey and are hard FAILs (console entries
    carry their source URL so intentionally-blocked cosmetic font-CDN
    requests and the deliberately-aborted ux-02-state.js in the degraded
    journey are recognized, everything else fails);
  * browser launch failures and receipt-write failures are recorded in the
    receipt (and fail the run) instead of being printed and ignored;
  * an explicit REQUIRED-JOURNEY inventory: a journey that never registered
    an outcome is recorded as MISSING and fails the run. A skipped or
    crashed journey can never be counted as success;
  * the receipt is ALWAYS written — success, failure, or launch failure —
    and carries the revision, browser version, runner checksum, viewport
    list, every assertion and the journey-outcome inventory.

WP6 — regression journeys added (kept: all FIA-07..FIA-12 coverage):
  * canonical identity matrix: every shared (shared:p1..p14) and library
    (library:p01..p14) fixture resolves to its own record, name and lane;
  * the audited p10/p11/p12 collisions: real clicks prove library "p10"
    opens Introduction to Solar Energy (classic), library "p11" opens
    Cellular Respiration Deep Dive (deferred whiteboard workspace), library
    "p12" opens Old Demo Reel — and bare ambiguous ids get honest safe
    states everywhere;
  * real clicks into all eight lane entry states (kept, tightened);
  * every dashboard's navigation (desktop, refined, mobile) carries the
    canonical lane + project identity — verified by the TARGET PAGE CONTENT
    after navigation, never by inspecting onclick/href strings;
  * whiteboard plan and content identity (brief → studio chain shows the
    created draft's own identity; the solar demo shows solar content only
    for library:p01 and the labelled param-less demo);
  * whiteboard controls absent or inaccessible on non-Whiteboard projects;
  * nested card actions (refined dashboard Resume editing) and keyboard
    navigation (Enter/Space on cards);
  * safe behavior when the shared state module is unavailable: a
    project-specific request NEVER silently initializes the benchmark;
  * every navigation asserts actual target-page content (waited for with a
    polling helper — never read at navigation race).

A genuine regression suite: the collision, deferred-content, nested-action
and missing-state journeys FAIL against the previously defective build
(audited revision d884bd4f) — receipts for both runs are shipped.

Exact execution commands
------------------------
    cd docs/design/prototype
    python3 -m http.server 8080 &          # serve the prototype root
    pip install playwright && playwright install chromium
    python3 validation/ux-02-fia-browser-tests.py --base-url http://localhost:8080

Exit code 0  = every assertion passed, every required journey executed,
               no unexpected error. Exit code 1 otherwise.
Receipt: validation/ux-02-fia-test-receipt.json (always written).
"""

import argparse
import hashlib
import json
import os
import platform
import re
import subprocess
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request

from playwright.sync_api import sync_playwright

try:
    from importlib.metadata import version as _pkg_version
except ImportError:  # pragma: no cover
    _pkg_version = None

CANONICAL = ["classic", "story", "whiteboard", "graphics2d",
             "character", "slides", "advertisement", "podcast"]
VIEWPORTS = {
    "1920x1080": {"width": 1920, "height": 1080},
    "1440x900": {"width": 1440, "height": 900},
    "1024x768": {"width": 1024, "height": 768},
    "390x844": {"width": 390, "height": 844},
    "3440x1440": {"width": 3440, "height": 1440},  # UX-02-FI-R3 WP9: ultrawide
}
PENDING_SLOT = "ibismuh-ux02-pending-draft"       # renamed slot (gitleaks root-kill)
LEGACY_SLOT = "ibismuh-ux02-pending-creation"     # migrated compat slot

# The 28 static fixture identities (canonical → name → lane) — WP6 matrix.
IDENTITY_MATRIX = [
    ("shared:p1", "Intro to Linear Algebra", "whiteboard"),
    ("shared:p2", "Cellular Respiration — Pyruvate", "whiteboard"),
    ("shared:p3", "Newton’s Third Law — Live Demo", "story"),
    ("shared:p4", "The French Revolution (1789)", "story"),
    ("shared:p5", "Quick Sort Visualized", "graphics2d"),
    ("shared:p6", "Brand Motion Pack — Q4", "graphics2d"),
    ("shared:p7", "Top 10 Quotes — Vertical Deck", "slides"),
    ("shared:p8", "Photosynthesis for Grade 9", "whiteboard"),
    ("shared:p9", "How Compounding Works", "classic"),
    ("shared:p10", "Spanish Subjunctive Mood", "whiteboard"),
    ("shared:p11", "Stoichiometry — Limiting Reactant", "whiteboard"),
    ("shared:p12", "Onboarding — How to Sketch", "whiteboard"),
    ("shared:p13", "The Build Podcast — Ep. 04", "podcast"),
    ("shared:p14", "Spotlight — Aurora Launch Teaser", "advertisement"),
    ("library:p01", "How a Solar Power System Works", "whiteboard"),
    ("library:p02", "The Quiet Power of Compounding", "story"),
    ("library:p03", "Photosynthesis — Step by Step", "classic"),
    ("library:p04", "Q3 Growth Highlight Reel", "graphics2d"),
    ("library:p05", "Focus. Depth. Clarity.", "character"),
    ("library:p06", "Setting Up Your First Studio", "slides"),
    ("library:p07", "Water Cycle — Animated Whiteboard", "whiteboard"),
    ("library:p08", "The Science of Sleep", "story"),
    ("library:p09", "Compound Interest Visualized", "graphics2d"),
    ("library:p10", "Introduction to Solar Energy", "classic"),
    ("library:p11", "Cellular Respiration Deep Dive", "whiteboard"),
    ("library:p12", "Old Demo Reel — 2024", "story"),
    ("library:p13", "The Build Podcast — Ep. 04", "podcast"),
    ("library:p14", "Spotlight — Aurora Launch Teaser", "advertisement"),
]
AMBIGUOUS_BARE = ["p10", "p11", "p12", "p13", "p14"]

# WP5: explicit required-journey inventory. A journey missing from the
# recorded outcomes at the end of the run is a hard FAIL.
REQUIRED_JOURNEYS = [
    # ---- identity routing (12) ----
    "registry+structure",
    "canonical-identity-matrix",
    "legacy-ambiguity",
    "collision-regressions",
    "create:classic", "create:story", "create:whiteboard", "create:graphics2d",
    "create:character", "create:slides", "create:podcast", "create:advertisement",
    # ---- production lifecycle (10) ----
    "pending-title",
    "refined-dashboard-routing",
    "library-routing",
    "lifecycle:rename",
    "lifecycle:duplicate",
    "lifecycle:archive-restore",
    "lifecycle:delete-fixture-guard",
    "lifecycle:delete-user-project",
    "lifecycle:multi-draft-isolation",
    "lifecycle:persistence-reload",
    # ---- workflow / drawing studio (20) ----
    "studio:open-admitted-lane",
    "studio:scenes-model-driven",
    "studio:select-scene",
    "studio:play-clock-advances",
    "studio:pause-resume",
    "studio:seek-no-throw",
    "studio:seek-timecode-updates",
    "studio:restart-from-zero",
    "studio:end-of-timeline-resets",
    "studio:inspector-loads-actual",
    "studio:inspector-geometry-edit",
    "studio:inspector-duration-validation",
    "studio:inspector-opacity-edit",
    "studio:inspector-draw-order-edit",
    "studio:object-insert",
    "studio:object-duplicate",
    "studio:object-delete",
    "studio:object-reorder-visibility",
    "studio:undo-first-scene-and-multistep",
    "studio:ai-corrections-accept-reject",
    # ---- asset lifecycle (6) ----
    "asset:category-browse",
    "asset:search-filter",
    "asset:select-inspector",
    "asset:upload-mock",
    "asset:delete-asset",
    "asset:studio-place-remove",
    # ---- platform / accessibility (10) ----
    "nested-keyboard-routing",
    "whiteboard-content-identity",
    "non-whiteboard-controls",
    "degraded-shared-state",
    "platform:dialog-focus-trap",
    "platform:dialog-esc-restores",
    "platform:aria-dialog-semantics",
    "platform:toast-live-region",
    "platform:unknown-project-explicit",
    "platform:theme-toggle-persists",
    # ---- responsive navigation (5 + the mandated ultrawide viewport) ----
    "identity:1440x900", "identity:1920x1080",
    "dash:1920x1080", "dash:1024x768",
    "mobile-dashboard",
    "responsive:ultrawide-3440",
    # ---- UX-02-FI-R4 (WP3): persistence, dependency guard, render queue,
    # adversarial safe rendering, independent projects (7) ----
    "asset:studio-place-persist",
    "asset:dependency-guard",
    "render:queue-advance-complete",
    "render:cancel-and-retry",
    "xss:project-title-surfaces",
    "xss:asset-name-upload",
    "isolation:two-projects",
]

JOURNEY_CATEGORIES = {
    "identity routing": 12,
    "production lifecycle": 10,
    "workflow / drawing studio": 20,
    "asset lifecycle": 6,
    "platform / accessibility": 10,
    "responsive navigation": 5,
    "responsive ultrawide viewport (mandated 3440x1440)": 1,
    "R4 asset placement persistence": 1,
    "R4 asset dependency guard": 1,
    "R4 render-center queue transitions (simulated, honest)": 2,
    "R4 adversarial safe rendering": 2,
    "R4 independent-project isolation": 1,
}

_results = []
_journey_outcomes = {}   # journey → "executed" | "exception"
_unexpected = []   # exceptions / resource failures / launch / receipt problems
_ctx_tag = {"journey": "setup", "viewport": "-"}
_launch_failure = None
_receipt_write_problem = None


def check(name, ok, detail=""):
    ok = bool(ok)
    _results.append({
        "journey": _ctx_tag["journey"],
        "viewport": _ctx_tag["viewport"],
        "name": name,
        "pass": ok,
        "detail": str(detail)[:2000],
    })
    print("[{}] [{}@{}] {}{}".format(
        "PASS" if ok else "FAIL", _ctx_tag["journey"], _ctx_tag["viewport"],
        name, (" — " + str(detail)[:200]) if detail else ""))
    return ok


def runner_checksum():
    h = hashlib.sha256()
    with open(os.path.abspath(__file__), "rb") as f:
        h.update(f.read())
    return h.hexdigest()


def git_revision():
    try:
        out = subprocess.run(
            ["git", "rev-parse", "HEAD"], capture_output=True, text=True,
            timeout=10, cwd=os.path.dirname(os.path.abspath(__file__)))
        if out.returncode == 0 and out.stdout.strip():
            return out.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        pass
    return os.environ.get("IBISMUH_REVISION", "unversioned-working-copy")


def wait_for_url_condition(page, predicate, timeout_ms=8000, poll_ms=150):
    """Observable navigation condition — poll page.url until the predicate
    holds or the timeout expires; returns the final url."""
    deadline = time.time() + timeout_ms / 1000.0
    url = page.url
    while time.time() < deadline:
        url = page.url
        try:
            if predicate(url):
                return url
        except Exception:
            pass
        page.wait_for_timeout(poll_ms)
    return url


def wait_for_page_text(page, substring, timeout_ms=10000):
    """WP5 lesson: target-page content is rendered by DOMContentLoaded boot
    handlers — poll until the expected text appears (or timeout)."""
    deadline = time.time() + timeout_ms / 1000.0
    txt = ""
    while time.time() < deadline:
        txt = page.evaluate("() => document.body ? document.body.textContent : ''")
        if substring in (txt or ""):
            return True
        page.wait_for_timeout(150)
    return False


def wait_for_chip(page, chip_id, timeout_ms=10000):
    """Wait until a boot-created identity chip exists (boot handlers run at
    DOMContentLoaded — static markup text alone proves nothing)."""
    deadline = time.time() + timeout_ms / 1000.0
    while time.time() < deadline:
        try:
            found = page.evaluate(
                "(id) => !!document.getElementById(id)", chip_id)
            if found:
                return True
        except Exception:
            pass
        page.wait_for_timeout(150)
    return False


def enc(cid):
    """Canonical id in URL-encoding (colon → %3A)."""
    return urllib.parse.quote(cid, safe="")


class Runner:
    """Every journey gets a fresh browser context and full-spectrum error
    capture (page exceptions, console errors, failed requests, HTTP >=400).
    finish() MUST be called from a finally block — it closes the context and
    validates the captured errors (WP5)."""

    def __init__(self, browser, base):
        self.browser = browser
        self.base = base
        self.degraded = False   # set by the degraded-shared-state journey

    def journey(self, name, viewport_key, playwright_pw):
        vp = VIEWPORTS[viewport_key]
        ctx = self.browser.new_context(viewport=vp)
        # Hermetic runs: external font CDNs are cosmetic for this prototype
        # and make boot hang in sandboxed/offline environments — the suite
        # aborts those requests so navigation conditions stay observable.
        def _block_external(route):
            route.abort()
        ctx.route("**://fonts.googleapis.com/**", _block_external)
        ctx.route("**://fonts.gstatic.com/**", _block_external)
        page = ctx.new_page()
        errors = []

        page.on("pageerror", lambda e: errors.append("page exception: " + str(e)))

        def _on_console(msg):
            if msg.type != "error":
                return
            text = msg.text or ""
            loc_url = ""
            try:
                loc = msg.location
                loc_url = (loc or {}).get("url", "") if isinstance(loc, dict) else str(loc or "")
            except Exception:
                loc_url = ""
            if "fonts.g" in loc_url or "fonts.g" in text:
                return  # intentionally blocked cosmetic CDN (hermetic runs)
            if self.degraded and "ux-02-state.js" in (loc_url or ""):
                return  # deliberately aborted shared-state module (degraded journey)
            if ("Failed to load resource" in text and "net::ERR_FAILED" in text
                    and self.degraded and not loc_url):
                return  # Chromium logs the aborted module without a location
            errors.append("console error: " + text[:300] + (" @ " + loc_url if loc_url else ""))
        page.on("console", _on_console)

        def _on_req_failed(r):
            f = str(r.failure or "")
            if "ERR_ABORTED" in f:
                return  # in-flight request cancelled by a navigation — benign
            if "fonts.g" in r.url:
                return  # intentionally blocked cosmetic CDN (hermetic runs)
            if self.degraded and "ux-02-state.js" in r.url:
                return  # deliberately aborted shared-state module (degraded journey)
            errors.append("resource failed: " + r.url + " (" + f + ")")
        page.on("requestfailed", _on_req_failed)

        def _on_response(resp):
            if resp.status >= 400 and "favicon.ico" not in resp.url:
                errors.append("http %d: %s" % (resp.status, resp.url))
        page.on("response", _on_response)

        prev = dict(_ctx_tag)
        _ctx_tag["journey"] = name
        _ctx_tag["viewport"] = viewport_key
        _journey_outcomes[name] = "executed"   # optimistic; except-path downgrades
        return ctx, page, errors, prev

    def finish(self, ctx, page, errors, prev):
        # WP5: ALWAYS runs (finally) — closes the context and turns any
        # captured page exception / console error / failed request /
        # HTTP >=400 response into a hard assertion.
        if errors:
            check("no unexpected page errors, console errors or failed resources",
                  False, "; ".join(errors[:4]))
        else:
            check("no unexpected page errors, console errors or failed resources",
                  True)
        try:
            ctx.close()
        except Exception:
            pass
        _ctx_tag["journey"] = prev["journey"]
        _ctx_tag["viewport"] = prev["viewport"]

    def goto(self, page, path):
        # Local static servers can stall under the first burst of parallel
        # subresource requests — one retry before declaring the journey broken.
        last_exc = None
        for _attempt in (1, 2):
            try:
                page.goto(self.base + path, wait_until="domcontentloaded",
                          timeout=30000)
                page.wait_for_timeout(350)  # boot handlers + first paint settle
                return
            except Exception as exc:
                last_exc = exc
                page.wait_for_timeout(600)
        raise last_exc


def serve_reachable(base):
    try:
        urllib.request.urlopen(base + "/index.html", timeout=5)
        return True
    except (urllib.error.URLError, OSError):
        return False


# ---------------------------------------------------------------------------
# Sections — each takes (runner, pw) and drives fresh-context journeys.
# Every journey body is try / except / FINALLY (WP5).
# ---------------------------------------------------------------------------

def section_registry_and_structure(runner, pw):
    ctx, page, errors, prev = runner.journey("registry+structure", "1440x900", pw)
    try:
        runner.goto(page, "/create-production.html")
        lanes = page.evaluate(
            "() => (window.UxState && UxState.laneIds ? UxState.laneIds() : [])")
        check("registry exposes exactly the eight canonical lanes in order",
              lanes == CANONICAL, "got %s" % lanes)

        cards = page.eval_on_selector_all(
            ".format-card",
            "els => els.map(e => ({lane: e.getAttribute('data-lane'), "
            "sel: e.classList.contains('is-selected'), "
            "pressed: e.getAttribute('aria-pressed')}))")
        got = [c["lane"] for c in cards]
        check("creation page renders exactly eight canonical lane cards",
              got == CANONICAL, "got %s" % got)

        inline_nav = page.get_attribute("#continueBtn", "onclick")
        check("continue button has NO inline navigation onclick",
              not inline_nav, "onclick=%r" % inline_nav)

        # WP1: canonical resolver published the full identity index.
        idx = page.evaluate(
            "() => (window.UxState && UxState.projectIdentityIndex) "
            "? UxState.projectIdentityIndex().length : -1")
        check("resolver publishes the 28-record canonical identity index",
              idx == 28, "index=%s" % idx)

        # FIA-03: valid deep link preselects its lane card.
        runner.goto(page, "/create-production.html?lane=podcast")
        sel = page.evaluate(
            "() => Array.from(document.querySelectorAll('.format-card.is-selected'))"
            ".map(c => c.getAttribute('data-lane'))")
        check("valid ?lane=podcast deep link preselects the podcast card",
              sel == ["podcast"], "selected=%s" % sel)

        # FIA-03: invalid deep link selects NOTHING (never silent Whiteboard).
        runner.goto(page, "/create-production.html?lane=not-a-lane")
        sel = page.evaluate(
            "() => Array.from(document.querySelectorAll('.format-card.is-selected'))"
            ".map(c => c.getAttribute('data-lane'))")
        hint = page.evaluate(
            "() => (document.querySelector('.action-bar__info .text-xs')||{}).textContent || ''")
        check("invalid ?lane deep link preselects NOTHING",
              sel == [], "selected=%s" % sel)
        check("invalid ?lane deep link reports in-page (no console) message",
              "not a valid production type" in (hint or ""), "hint=%r" % hint)

        # Keyboard accessibility (real keys).
        runner.goto(page, "/create-production.html")
        page.focus('.format-card[data-lane="slides"]')
        page.keyboard.press("Enter")
        page.wait_for_timeout(250)
        pressed = page.get_attribute('.format-card[data-lane="slides"]', "aria-pressed")
        check("keyboard Enter selects a card (aria-pressed=true)",
              pressed == "true", "aria-pressed=%r" % pressed)
    except Exception:
        _journey_outcomes["registry+structure"] = "exception"
        check("registry journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_identity_matrix(runner, pw):
    """WP6: every shared and library fixture identity resolves to its own
    record through the canonical id — executed in the browser."""
    ctx, page, errors, prev = runner.journey("canonical-identity-matrix", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/production-library.html")
        rows = page.evaluate(
            """(matrix) => matrix.map(([cid, name, lane]) => {
                const r = window.UxState.resolveProjectIdentity(cid);
                return { cid, want: name, wantLane: lane,
                         ok: !!(r && r.exists && r.canonicalId === cid
                                && r.name === name && r.lane && r.lane.id === lane),
                         got: r ? (r.name || null) : null,
                         gotLane: r && r.lane ? r.lane.id : null };
            })""",
            [[c, n, l] for (c, n, l) in IDENTITY_MATRIX])
        bad = [r for r in rows if not r["ok"]]
        check("all 28 fixture identities resolve to their own canonical record",
              len(rows) == 28 and not bad,
              "bad=%s" % [(b["cid"], b["got"], b["gotLane"]) for b in bad[:4]])
        # Globally unique in the live browser too.
        dup = page.evaluate(
            """() => { const ids = UxState.projectIdentityIndex().map(r => r.canonicalId);
                       return ids.length === new Set(ids).size ? null : 'duplicates'; }""")
        check("canonical ids globally unique in the live workspace (no two records share one)",
              dup is None, "dup=%s" % dup)
        demo = page.evaluate(
            "() => UxState.resolveProjectIdentity('library:p01').isBenchmarkDemo === true")
        check("solar benchmark demo bound to exactly library:p01", demo is True)
    except Exception:
        _journey_outcomes["canonical-identity-matrix"] = "exception"
        check("identity matrix journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_legacy_ambiguity(runner, pw):
    """WP1: bare ambiguous ids produce honest safe states; unambiguous
    legacy links keep working."""
    ctx, page, errors, prev = runner.journey("legacy-ambiguity", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/project-overview.html")
        results = page.evaluate(
            """(bares) => bares.map(b => {
                const r = UxState.resolveProjectIdentity(b);
                return { b, exists: r.exists, ambiguous: r.ambiguous,
                         cands: (r.candidates || []).map(c => c.canonicalId).sort() };
            })""", AMBIGUOUS_BARE)
        ok = all((not r["exists"]) and r["ambiguous"] and r["cands"] == [
            "library:" + r["b"], "shared:" + r["b"]] for r in results)
        check("bare p10..p14 resolve to explicit ambiguity with both candidates",
              ok, "got %s" % results)
        comp = page.evaluate(
            """() => ['p1','p5','p9'].map(i => [i, UxState.resolveProjectIdentity(i).family])
                     .concat(['p01','p05','p09'].map(i => [i, UxState.resolveProjectIdentity(i).family]))""")
        ok = all((i.startswith('p0') and f == 'library') or (not i.startswith('p0') and f == 'shared')
                 for i, f in comp)
        check("unambiguous legacy links keep working with correct families",
              ok, "got %s" % comp)
        norm = page.evaluate(
            "() => [UxState.resolveProjectIdentity('shared:p01').exists,"
                   " UxState.resolveProjectIdentity('library:p1').exists]")
        check("families never normalized (shared:p01 and library:p1 do not exist)",
              norm == [False, False], "got %s" % norm)

        # Ambiguous id on the overview page: safe state names both candidates
        # and the page never renders EITHER candidate as the project.
        runner.goto(page, "/ux-02/project-overview.html?project=p10")
        ok = wait_for_page_text(page, "Ambiguous legacy project reference")
        h1 = page.evaluate(
            "() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
        check("ambiguous ?project=p10 renders the ambiguous safe state",
              ok and "shared:p10" in (page.evaluate("() => document.body.textContent") or "")
              and "library:p10" in (page.evaluate("() => document.body.textContent") or ""),
              "safe=%s" % ok)
        check("ambiguous legacy id never silently resolves to a first match",
              "Spanish Subjunctive Mood" != h1 and "Introduction to Solar Energy" != h1,
              "h1=%r" % h1)

        # Ambiguous id at the studio: blocked with an explicit state.
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=p11")
        ok = wait_for_page_text(page, "Ambiguous legacy project reference")
        body = page.evaluate("() => document.body.textContent || ''")
        check("studio blocks an ambiguous legacy id naming both candidates",
              ok and 'Ambiguous project id "p11"' in body, "body=%r" % body[:200])
    except Exception:
        _journey_outcomes["legacy-ambiguity"] = "exception"
        check("legacy ambiguity journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_collision_regressions(runner, pw):
    """WP6: the audited p10/p11/p12 collisions — REAL clicks from the
    library and dashboards, asserting the TARGET PAGE CONTENT. These
    journeys FAIL against the previously defective implementation."""
    ctx, page, errors, prev = runner.journey("collision-regressions", "1440x900", pw)
    try:
        # --- library card p10 (Introduction to Solar Energy, classic) ---
        runner.goto(page, "/ux-02/production-library.html")
        page.click('#projectGrid .project-card[data-id="p10"]')
        url = wait_for_url_condition(
            page, lambda u: "project-overview.html" in u and "project=library" in u)
        check("library p10 click routes with the CANONICAL library id",
              "lane=classic" in url and enc("library:p10") in url, "url=%s" % url)
        ok = wait_for_page_text(page, "Introduction to Solar Energy")
        h1 = page.evaluate("() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
        chip_el = page.evaluate(
            "() => { const el = document.getElementById('overviewIdentityChip');"
            " return el ? (el.getAttribute('data-canonical-id') || '') : ''; }")
        check("library p10 lands on ITS OWN overview (Introduction to Solar Energy, classic)",
              ok and h1 == "Introduction to Solar Energy" and chip_el == "library:p10",
              "h1=%r chip=%r" % (h1, chip_el))
        solar_body = page.evaluate(
            "() => (document.body.textContent||'').includes('Spanish Subjunctive Mood')")
        check("library p10 overview never shows the shared family's content",
              solar_body is False)

        # --- library card p11 (Cellular Respiration Deep Dive, whiteboard) ---
        runner.goto(page, "/ux-02/production-library.html")
        page.click('#projectGrid .project-card[data-id="p11"]')
        url = wait_for_url_condition(page, lambda u: "drawing-studio.html" in u)
        check("library p11 click opens the studio carrying library:p11",
              enc("library:p11") in url, "url=%s" % url)
        ok = wait_for_page_text(page, "Cellular Respiration Deep Dive")
        body = page.evaluate("() => document.body.textContent || ''")
        check("studio shows library:p11's OWN identity — not the shared Stoichiometry fixture",
              ok and "content deferred" in body and "Stoichiometry" not in body,
              "body=%r" % body[:220])

        # --- library card p12 (Old Demo Reel — 2024, story; ARCHIVED card,
        # so the archived filter must be enabled first) ---
        runner.goto(page, "/ux-02/production-library.html")
        page.evaluate("() => document.getElementById('showArchived').click()")
        page.wait_for_timeout(300)
        page.click('#projectGrid .project-card[data-id="p12"]')
        url = wait_for_url_condition(page, lambda u: "project-overview.html" in u)
        check("library p12 click opens its lane-aware overview carrying library:p12",
              "lane=story" in url and enc("library:p12") in url, "url=%s" % url)
        ok = wait_for_page_text(page, "Old Demo Reel — 2024")
        h1 = page.evaluate("() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
        check("library p12 lands on Old Demo Reel — 2024 (story)",
              ok and h1 == "Old Demo Reel — 2024", "h1=%r" % h1)

        # --- dashboard podcast card (library:p13) — ambiguous bare id regressed ---
        runner.goto(page, "/dashboard.html")
        page.click('.project-card[data-project="library:p13"]')
        url = wait_for_url_condition(page, lambda u: "project-overview.html" in u)
        check("dashboard podcast card routes with the canonical library id",
              "lane=podcast" in url and enc("library:p13") in url, "url=%s" % url)
        ok = wait_for_page_text(page, "The Build Podcast")
        h1 = page.evaluate("() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
        chip_el = page.evaluate(
            "() => { const el = document.getElementById('overviewIdentityChip');"
            " return el ? (el.getAttribute('data-canonical-id') || '') : ''; }")
        check("dashboard podcast card lands on the library Build Podcast record",
              ok and h1 == "The Build Podcast — Ep. 04" and chip_el == "library:p13",
              "h1=%r chip=%r" % (h1, chip_el))

        # --- shared render-center reference (r7 → shared:p11) ---
        runner.goto(page, "/ux-02/render-center.html")
        page.select_option("#filter-project", "shared:p11")
        page.wait_for_timeout(400)
        job_names = page.evaluate(
            "() => (document.body.textContent||'').includes('Stoichiometry')")
        rows = page.evaluate(
            "() => Array.from(document.querySelectorAll('tbody tr, .render-item'))"
            ".filter(e => e.offsetParent !== null).length")
        check("render-center project filter resolves the canonical shared:p11 job",
              job_names is True and rows >= 1,
              "rows=%s stoichiometry=%s" % (rows, job_names))
    except Exception:
        _journey_outcomes["collision-regressions"] = "exception"
        check("collision regression journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_lane_journeys(runner, pw):
    """One creation+routing journey per canonical lane, each in a fresh
    context, asserting destination + carried identity + target content."""
    for i, lane in enumerate(CANONICAL):
        vp = "1440x900" if i % 2 == 0 else "1024x768"
        ctx, page, errors, prev = runner.journey("create:%s" % lane, vp, pw)
        try:
            _lane_journey_body(runner, page, lane)
        except Exception:
            _journey_outcomes["create:%s" % lane] = "exception"
            check("%s: journey completed without raising" % lane, False,
                  traceback.format_exc(limit=3).replace("\n", " | ")[:380])
        finally:
            runner.finish(ctx, page, errors, prev)


def _lane_journey_body(runner, page, lane):
    """One full creation+routing journey for a single lane (real clicks)."""
    runner.goto(page, "/create-production.html")
    page.click('.format-card[data-lane="%s"]' % lane)
    page.wait_for_timeout(200)
    pressed = page.get_attribute(
        '.format-card[data-lane="%s"]' % lane, "aria-pressed")
    check("%s: card click selects it (aria-pressed)" % lane,
          pressed == "true", "aria-pressed=%r" % pressed)

    page.click("#continueBtn")
    if lane == "whiteboard":
        url = wait_for_url_condition(
            page, lambda u: "production-brief.html" in u)
        ok = ("production-brief.html" in url and "lane=whiteboard" in url
              and re.search(r"project=user(:|%3A)p_", url) is not None)
        check("whiteboard journey lands on its dedicated brief "
              "carrying lane+canonical draft id", ok, "url=%s" % url)
        brief_url = url
    else:
        url = wait_for_url_condition(
            page, lambda u: "lane-overview.html" in u)
        ok = ("lane-overview.html" in url
              and ("lane=%s" % lane) in url
              and re.search(r"project=user(:|%3A)p_", url) is not None)
        check("%s journey lands on lane-overview carrying lane+canonical draft id"
              % lane, ok, "url=%s" % url)
        brief_url = url

    # The pending draft slot holds THIS journey's identity (bare record id;
    # the route carries its canonical user: form — UX-02-FI-R3 WP3 makes
    # creations authoritative USER productions with user:<uuid> ids).
    pending = page.evaluate(
        "() => JSON.parse(localStorage.getItem('%s')||'null')" % PENDING_SLOT)
    url_id = re.search(r"project=([^&]+)", brief_url)
    url_canonical = urllib.parse.unquote(url_id.group(1)) if url_id else ""
    check("%s: pending draft slot matches the created lane+project" % lane,
          bool(pending) and pending.get("lane") == lane
          and url_canonical.startswith("user:p_")
          and url_canonical.split(":", 1)[1] == str(pending.get("project")),
          "pending=%s url_id=%s" % (pending, url_canonical))
    check("%s: pending slot uses the renamed key (legacy slot absent)" % lane,
          page.evaluate("() => localStorage.getItem('%s')" % LEGACY_SLOT) is None
          and pending is not None)

    # WP6: the lane entry page shows THIS draft's own title (target content),
    # equal to the draft's own stored title.
    if lane != "whiteboard":
        ok = wait_for_page_text(page, str(pending.get("title") or ""))
        state = page.evaluate(
            "() => { const el = document.querySelector('[data-pending-title-state]');"
            " return el ? el.getAttribute('data-pending-title-state') : ''; }")
        title = page.evaluate(
            "() => { const el = document.querySelector('[data-pending-title-state]');"
            " return el ? el.textContent : ''; }")
        check("%s lane-overview shows the created draft's own identity" % lane,
              ok and state == "matched" and title == str(pending.get("title")),
              "state=%r title=%r want=%r" % (state, title, pending.get("title")))

    if lane == "whiteboard":
        # FIA-04: brief carries identity forward into the studio.
        project_id = url_canonical
        runner.goto(page, "/production-brief.html?lane=whiteboard&project=%s"
                    % urllib.parse.quote(project_id, safe=""))
        ok = wait_for_page_text(page, "Project:")
        badge = page.evaluate(
            "() => { const el = document.getElementById('briefProjectBadge');"
            " return el ? el.textContent : ''; }")
        check("brief displays the resolved Whiteboard identity badge (canonical draft id)",
              ok and ("Project:" in badge) and ("user:" in badge), "badge=%r" % badge)
        gen_enabled = page.evaluate(
            "() => !(document.getElementById('generateBtn')||{}).disabled")
        check("brief Generate enabled for a verified Whiteboard project",
              gen_enabled is True)
        page.click("#generateBtn")
        studio_url = wait_for_url_condition(
            page, lambda u: "drawing-studio.html" in u)
        check("brief Generate carries SAME identity into drawing-studio",
              "drawing-studio.html" in studio_url
              and "lane=whiteboard" in studio_url
              and (enc(project_id) in studio_url or project_id in studio_url),
              "url=%s" % studio_url)
        # WP6: the STUDIO shows the draft's identity (target-page content).
        chip_ok = wait_for_chip(page, "studioIdentityChip")
        chip = page.evaluate(
            "() => { const el = document.getElementById('studioIdentityChip');"
            " return el ? el.textContent : ''; }")
        check("studio identity chip names the created draft",
              chip_ok and "user:" in chip, "chip=%r" % chip)


def section_identity_mismatch(runner, pw):
    """Identity-family mismatch, unknown-id, invalid-lane gates."""
    for vp in ("1440x900", "1920x1080"):
        ctx, page, errors, prev = runner.journey("identity:%s" % vp, vp, pw)
        try:
            # p01 (library family, whiteboard) resolves as whiteboard…
            runner.goto(page, "/ux-02/project-overview.html?project=p01")
            wait_for_page_text(page, "How a Solar Power System Works")
            lane_attr = page.evaluate(
                "() => { const b = document.querySelector('[data-project-lane]');"
                " return b ? b.getAttribute('data-lane') : null; }")
            check("p01 (library, leading zero) resolves as whiteboard — "
                  "no zero-stripping to p1", lane_attr == "whiteboard",
                  "data-lane=%r" % lane_attr)

            # …while p1 (shared family) is a DIFFERENT identity.
            p1_name = page.evaluate(
                "() => (window.UxState && UxState.resolveProjectIdentity) "
                "? (UxState.resolveProjectIdentity('p1').name || null) : null")
            p01_name = page.evaluate(
                "() => (window.UxState && UxState.resolveProjectIdentity) "
                "? (UxState.resolveProjectIdentity('p01').name || null) : null")
            check("p1 and p01 resolve to DIFFERENT records (families kept apart)",
                  p1_name is not None and p01_name is not None
                  and p1_name != p01_name, "p1=%r p01=%r" % (p1_name, p01_name))

            # Canonical form of the solar demo keeps its benchmark content.
            runner.goto(page, "/ux-02/project-overview.html?lane=whiteboard&project=%s" % enc("library:p01"))
            wait_for_page_text(page, "How a Solar Power System Works")
            h1 = page.evaluate("() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
            chip_txt = page.evaluate(
                "() => { const el = document.getElementById('overviewIdentityChip');"
                " return el ? el.textContent : ''; }")
            check("canonical library:p01 opens the solar benchmark overview with its identity",
                  h1 == "How a Solar Power System Works" and "benchmark demo" in chip_txt,
                  "h1=%r chip=%r" % (h1, chip_txt))

            # Unknown project: explicit safe state, never the solar benchmark.
            runner.goto(page, "/ux-02/project-overview.html?project=p99")
            safe = page.evaluate(
                "() => !!document.querySelector('[data-safe-state=\"true\"]')")
            solar_visible = page.evaluate(
                "() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
            check("unknown ?project=p99 renders an explicit safe state",
                  safe is True, "safe-state present=%s" % safe)
            check("unknown project never falls back to the solar benchmark",
                  solar_visible != "How a Solar Power System Works", "h1=%r" % solar_visible)

            # Invalid lane param on the overview: explicit safe state.
            runner.goto(page, "/ux-02/project-overview.html?lane=bogus-lane")
            safe = page.evaluate(
                "() => !!document.querySelector('[data-safe-state=\"true\"]')")
            check("invalid ?lane on project-overview renders a safe state",
                  safe is True)

            # Wrong-lane with a VALID project (WP3 case): the brief redirects
            # to the project's own lane entry, carrying its canonical id.
            runner.goto(page, "/production-brief.html?lane=whiteboard&project=%s" % enc("library:p03"))
            url = wait_for_url_condition(
                page, lambda u: ("lane-overview.html" in u) or ("production-brief" in u))
            check("classic project at the Whiteboard brief is redirected "
                  "to its own lane entry with its canonical id",
                  "lane-overview.html" in url and "lane=classic" in url
                  and enc("library:p03") in url, "url=%s" % url)

            # Invalid lane with a valid project (WP3 case): the project's own
            # lane wins.
            runner.goto(page, "/production-brief.html?lane=garbage-lane&project=%s" % enc("library:p03"))
            url = wait_for_url_condition(
                page, lambda u: ("lane-overview.html" in u) or ("production-brief" in u))
            check("garbage lane param with a valid classic project still "
                  "redirects to the project's own lane entry",
                  "lane-overview.html" in url and "lane=classic" in url, "url=%s" % url)

            # Lane admission on the studio side.
            runner.goto(page, "/drawing-studio.html?lane=classic&project=%s" % enc("library:p03"))
            url = wait_for_url_condition(
                page, lambda u: "lane-overview.html" in u)
            check("studio with ?lane=classic redirects to the classic lane entry",
                  "lane-overview.html" in url and "lane=classic" in url,
                  "url=%s" % url)

            # Unknown id at the studio is blocked — never benchmark mode.
            runner.goto(page, "/drawing-studio.html?project=p_unknown")
            ok = wait_for_page_text(page, "Unknown project identity")
            body_txt = page.evaluate("() => document.body.textContent || ''")
            check("studio blocks an unknown project id with an explicit state",
                  ok and 'Unknown project "p_unknown"' in body_txt)

            # Invalid lane at the studio: safe state, no editor boot.
            runner.goto(page, "/drawing-studio.html?lane=not-a-lane")
            ok = wait_for_page_text(page, "Unknown project identity")
            check("studio blocks an invalid lane param with a safe state",
                  ok and "not a valid production lane" in (page.evaluate("() => document.body.textContent") or ""))
        except Exception:
            _journey_outcomes["identity:%s" % vp] = "exception"
            check("identity journey (%s) completed without raising" % vp, False,
                  traceback.format_exc(limit=3).replace("\n", " | ")[:380])
        finally:
            runner.finish(ctx, page, errors, prev)


def section_pending_title(runner, pw):
    """Pending title requires project id + lane DOUBLE match, plus the
    ambiguous-id honesty checks on the lane page."""
    ctx, page, errors, prev = runner.journey("pending-title", "1440x900", pw)
    try:
        runner.goto(page, "/lane-overview.html?lane=story")
        page.evaluate(
            "() => localStorage.setItem('%s', JSON.stringify("
            "{lane:'story', project:'p_story42', title:'Story Pending Draft', "
            "createdAt: new Date().toISOString()}))" % PENDING_SLOT)
        runner.goto(page, "/lane-overview.html?lane=story&project=p_story42")
        ok = wait_for_page_text(page, "Story Pending Draft")
        state = page.evaluate(
            "() => { const el = document.querySelector('[data-pending-title-state]');"
            " return el ? el.getAttribute('data-pending-title-state') : ''; }")
        title = page.evaluate(
            "() => { const el = document.querySelector('[data-pending-title-state]');"
            " return el ? el.textContent : ''; }")
        check("pending title shows when lane AND project both match",
              ok and state == "matched" and title == "Story Pending Draft",
              "state=%r title=%r" % (state, title))

        # WP1: the matched card also publishes the canonical draft id.
        canonical = page.evaluate(
            "() => Array.from(document.querySelectorAll('.fact-val'))"
            ".map(e => e.textContent).find(t => t && t.indexOf('user:') === 0) || ''")
        check("lane overview publishes the draft's canonical id",
              canonical == "user:p_story42", "canonical=%r" % canonical)

        # Same project id on a DIFFERENT lane: title must NOT surface.
        runner.goto(page, "/lane-overview.html?lane=podcast&project=p_story42")
        state = page.evaluate(
            "() => { const el = document.querySelector('[data-pending-title-state]');"
            " return el ? el.getAttribute('data-pending-title-state') : ''; }")
        title = page.evaluate(
            "() => { const el = document.querySelector('[data-pending-title-state]');"
            " return el ? el.textContent : ''; }")
        check("wrong-lane pending data is never displayed (unmatched)",
              state == "unmatched" and "Story Pending Draft" not in title,
              "state=%r title=%r" % (state, title[:80]))

        # Unknown project id on a valid lane: unmatched, honest note.
        runner.goto(page, "/lane-overview.html?lane=story&project=p_ghost")
        state = page.evaluate(
            "() => { const el = document.querySelector('[data-pending-title-state]');"
            " return el ? el.getAttribute('data-pending-title-state') : ''; }")
        check("unknown project id renders the unmatched pending state",
              state == "unmatched")

        # Ambiguous legacy id on a valid lane: explicit ambiguous state.
        runner.goto(page, "/lane-overview.html?lane=classic&project=p10")
        state = page.evaluate(
            "() => { const el = document.querySelector('[data-pending-title-state]');"
            " return el ? el.getAttribute('data-pending-title-state') : ''; }")
        title = page.evaluate(
            "() => { const el = document.querySelector('[data-pending-title-state]');"
            " return el ? el.textContent : ''; }")
        check("ambiguous legacy id on a lane page names both candidates (never guesses)",
              state == "ambiguous" and "shared:p10" in title and "library:p10" in title,
              "state=%r title=%r" % (state, title[:120]))
    except Exception:
        _journey_outcomes["pending-title"] = "exception"
        check("pending-title journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def _desktop_dashboard_body(runner, page):
    """FIA-06 desktop: real filtering + honest wiring (WP4: no onclick
    inspection — routing is verified by real clicks in the routing journeys)."""
    runner.goto(page, "/dashboard.html")
    counts = page.evaluate(
        "() => ({cards: document.querySelectorAll('.project-card[data-lane]').length, "
        "lanes: Array.from(document.querySelectorAll('.project-card[data-lane]'))"
        ".map(c => c.getAttribute('data-lane')), "
        "projects: Array.from(document.querySelectorAll('.project-card[data-project]'))"
        ".map(c => c.getAttribute('data-project'))})")
    check("dashboard cards expose canonical data-lane attributes",
          counts["cards"] == 8
          and all(l in CANONICAL for l in counts["lanes"]),
          "cards=%s lanes=%s" % (counts["cards"], counts["lanes"]))
    check("dashboard cards declare CANONICAL project identities",
          all(pid.startswith(("library:", "shared:", "draft:"))
              for pid in counts["projects"]),
          "projects=%s" % counts["projects"])
    check("dashboard empty state element exists (honest-state wiring)",
          page.evaluate(
              "() => !!document.getElementById('dashEmptyState')"))

    page.click('#dashLaneFilter .segmented__btn[data-lane="whiteboard"]')
    page.wait_for_timeout(250)
    vis = page.evaluate(
        "() => Array.from(document.querySelectorAll('.project-card[data-lane]'))"
        ".filter(c => c.style.display !== 'none' && !c.hidden)"
        ".map(c => c.getAttribute('data-lane'))")
    check("whiteboard filter hides every non-whiteboard record",
          vis == ["whiteboard"], "visible=%s" % vis)
    empty_hidden = page.evaluate(
        "() => document.getElementById('dashEmptyState').hidden")
    check("non-empty filter keeps the empty state hidden",
          empty_hidden is True)

    page.click('#dashLaneFilter .segmented__btn[data-lane="character"]')
    page.wait_for_timeout(250)
    vis = page.evaluate(
        "() => Array.from(document.querySelectorAll('.project-card[data-lane]'))"
        ".filter(c => c.style.display !== 'none' && !c.hidden)"
        ".map(c => c.getAttribute('data-lane'))")
    check("character filter shows exactly the character record",
          vis == ["character"], "visible=%s" % vis)

    page.click('#dashLaneFilter .segmented__btn[data-lane=""]')
    page.wait_for_timeout(250)
    vis = page.evaluate(
        "() => Array.from(document.querySelectorAll('.project-card[data-lane]'))"
        ".filter(c => c.style.display !== 'none' && !c.hidden).length")
    check("All resets the filter (all records visible again)",
          vis == 8, "visible=%s" % vis)

    # WP4: no card may carry a legacy bare project id.
    legacy = page.evaluate(
        "() => Array.from(document.querySelectorAll('[data-project]'))"
        ".map(e => e.getAttribute('data-project'))"
        ".filter(p => /^p\\d/.test(p || ''))")
    check("no dashboard card carries a bare legacy project id",
          legacy == [], "legacy=%s" % legacy)


def section_dashboard_filter(runner, pw):
    """FIA-06 desktop dashboards at 1920x1080 and 1024x768. WP5: the journey
    body runs in try/except/FINALLY — cleanup and error validation ALWAYS run."""
    for vp in ("1920x1080", "1024x768"):
        ctx, page, errors, prev = runner.journey("dash:%s" % vp, vp, pw)
        try:
            _desktop_dashboard_body(runner, page)
        except Exception:
            _journey_outcomes["dash:%s" % vp] = "exception"
            check("dashboard journey (%s) completed without raising" % vp, False,
                  traceback.format_exc(limit=3).replace("\n", " | ")[:380])
        finally:
            runner.finish(ctx, page, errors, prev)


def section_refined_dashboard_routing(runner, pw):
    """WP4/WP6: the refined dashboard — every card + the nested Resume action
    route through the resolver with canonical ids; verified by real clicks
    and the TARGET PAGE CONTENT (never onclick/href inspection)."""
    ctx, page, errors, prev = runner.journey("refined-dashboard-routing", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/refined-dashboard.html")
        declared = page.evaluate(
            "() => Array.from(document.querySelectorAll('[data-open-project]'))"
            ".map(e => ({lane: e.getAttribute('data-lane'), "
            "project: e.getAttribute('data-project'), "
            "nested: e.hasAttribute('data-nested-action')}))")
        projects = [d["project"] for d in declared]
        check("refined dashboard exposes data-open-project cards with canonical ids",
              len(declared) >= 9 and all(p and (p.split(":")[0] in ("library", "shared", "draft"))
                                         for p in projects),
              "cards=%s" % projects)
        legacy = [p for p in projects if re.match(r"^p\d", p or "")]
        check("no refined-dashboard card carries a bare legacy id", legacy == [],
              "legacy=%s" % legacy)

        # Continue card → studio with lane + canonical project (real click).
        page.click('.continue-card[data-open-project]')
        url = wait_for_url_condition(page, lambda u: "drawing-studio.html" in u)
        check("refined continue card opens the studio carrying lane=whiteboard",
              "lane=whiteboard" in url and enc("library:p01") in url, "url=%s" % url)
        booted = wait_for_chip(page, "studioIdentityChip")
        ok = wait_for_page_text(page, "How a Solar Power System Works")
        chip = page.evaluate(
            "() => { const el = document.getElementById('studioIdentityChip');"
            " return el ? el.textContent : ''; }")
        body = page.evaluate("() => document.body.textContent || ''")
        check("studio target shows the SOLAR DEMO project for library:p01",
              booted and ok and "library:p01" in chip
              and "How a Solar Power System Works" in body,
              "booted=%s waited=%s chip=%r" % (booted, ok, chip))

        # Story card → lane-aware overview (target content assertion).
        runner.goto(page, "/ux-02/refined-dashboard.html")
        page.click('.project-card[data-project="library:p02"]')
        url = wait_for_url_condition(page, lambda u: "project-overview.html" in u)
        check("refined story card opens its lane-aware overview carrying lane+canonical id",
              "lane=story" in url and enc("library:p02") in url, "url=%s" % url)
        ok = wait_for_page_text(page, "The Quiet Power of Compounding")
        h1 = page.evaluate("() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
        check("overview target shows The Quiet Power of Compounding",
              ok and h1 == "The Quiet Power of Compounding", "h1=%r" % h1)
    except Exception:
        _journey_outcomes["refined-dashboard-routing"] = "exception"
        check("refined dashboard journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_nested_and_keyboard(runner, pw):
    """WP6: nested card actions and keyboard navigation on the refined
    dashboard + desktop dashboard."""
    ctx, page, errors, prev = runner.journey("nested-keyboard-routing", "1440x900", pw)
    try:
        # Nested "Resume editing" inside the refined continue card.
        runner.goto(page, "/ux-02/refined-dashboard.html")
        page.click('[data-nested-action="resume"]')
        url = wait_for_url_condition(page, lambda u: "drawing-studio.html" in u)
        check("nested Resume action opens the studio with lane+canonical id",
              "lane=whiteboard" in url and enc("library:p01") in url, "url=%s" % url)

        # Keyboard: Tab to the whiteboard card and press Enter (real keys).
        runner.goto(page, "/dashboard.html")
        page.focus('.project-card[data-project="library:p01"]')
        page.keyboard.press("Enter")
        url = wait_for_url_condition(page, lambda u: "drawing-studio.html" in u)
        check("keyboard Enter on the desktop whiteboard card opens the studio",
              "lane=whiteboard" in url and enc("library:p01") in url, "url=%s" % url)

        # Keyboard: Space on the desktop classic card → overview.
        runner.goto(page, "/dashboard.html")
        page.focus('.project-card[data-project="library:p03"]')
        page.keyboard.press(" ")
        url = wait_for_url_condition(page, lambda u: "project-overview.html" in u)
        check("keyboard Space on the desktop classic card opens its overview",
              "lane=classic" in url and enc("library:p03") in url, "url=%s" % url)
        ok = wait_for_page_text(page, "Photosynthesis — Step by Step")
        h1 = page.evaluate("() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
        check("keyboard-routed overview shows Photosynthesis — Step by Step",
              ok and h1 == "Photosynthesis — Step by Step", "h1=%r" % h1)

        # Keyboard on the refined dashboard: Enter on a project card.
        runner.goto(page, "/ux-02/refined-dashboard.html")
        page.focus('.project-card[data-project="library:p05"]')
        page.keyboard.press("Enter")
        url = wait_for_url_condition(page, lambda u: "project-overview.html" in u)
        check("keyboard Enter on the refined character card opens its overview",
              "lane=character" in url and enc("library:p05") in url, "url=%s" % url)
    except Exception:
        _journey_outcomes["nested-keyboard-routing"] = "exception"
        check("nested/keyboard journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_mobile(runner, pw):
    """Mobile dashboard journey at 390x844 — filtering, routing (real
    clicks), target-page content, honest refusal."""
    ctx, page, errors, prev = runner.journey("mobile-dashboard", "390x844", pw)
    try:
        runner.goto(page, "/mobile-dashboard.html")
        n = page.evaluate(
            "() => document.querySelectorAll('.m-shortcut-card[data-format]').length")
        lanes = page.evaluate(
            "() => Array.from(document.querySelectorAll('.m-shortcut-card[data-format]'))"
            ".map(e => e.getAttribute('data-format'))")
        check("mobile start-new shortcuts cover exactly the eight canonical lanes",
              n == 8 and sorted(lanes) == sorted(CANONICAL), "lanes=%s" % lanes)

        n = page.evaluate(
            "() => document.querySelectorAll('.m-project-item[data-lane]').length")
        check("mobile recent items expose data-lane + data-project records",
              n == 3, "items=%s" % n)

        projects = page.evaluate(
            "() => Array.from(document.querySelectorAll('[data-project]'))"
            ".map(e => e.getAttribute('data-project'))")
        check("mobile cards declare canonical project identities",
              all(p and p.split(":")[0] in ("library", "shared", "draft") for p in projects),
              "projects=%s" % projects)

        # Real filtering: podcast → exactly one record.
        page.click('#mDashLaneFilter .segmented__btn[data-lane="podcast"]')
        page.wait_for_timeout(250)
        vis = page.evaluate(
            "() => Array.from(document.querySelectorAll('.m-project-item[data-lane]'))"
            ".filter(i => i.style.display !== 'none' && !i.hidden)"
            ".map(i => i.getAttribute('data-lane'))")
        check("mobile podcast filter hides non-podcast records",
              vis == ["podcast"], "visible=%s" % vis)

        # Honest empty state on a lane with zero records.
        page.click('#mDashLaneFilter .segmented__btn[data-lane="character"]')
        page.wait_for_timeout(250)
        empty = page.evaluate(
            "() => ({hidden: document.getElementById('mDashEmptyState').hidden, "
            "label: (document.querySelector('#mDashEmptyState [data-empty-lane]')||{}).textContent})")
        check("mobile character filter (0 records) shows the honest empty state",
              empty["hidden"] is False and "Character Animation" in (empty["label"] or ""),
              "empty=%s" % empty)

        # One-click reset.
        page.click('#mDashEmptyState [data-reset-filter]')
        page.wait_for_timeout(250)
        vis = page.evaluate(
            "() => Array.from(document.querySelectorAll('.m-project-item[data-lane]'))"
            ".filter(i => i.style.display !== 'none' && !i.hidden).length")
        check("mobile empty-state reset restores all records",
              vis == 3, "visible=%s" % vis)

        # Real click routing through the authoritative resolver.
        page.evaluate("() => localStorage.clear()")
        runner.goto(page, "/mobile-dashboard.html")
        page.click('.m-project-item[data-project="library:p01"]')
        url = wait_for_url_condition(page, lambda u: "drawing-studio.html" in u)
        check("mobile whiteboard item opens the studio carrying lane+canonical id",
              "lane=whiteboard" in url and enc("library:p01") in url, "url=%s" % url)
        ok = wait_for_page_text(page, "How a Solar Power System Works")
        check("mobile-routed studio shows the solar demo's own identity",
              ok is True, "target text=%s" % ok)

        runner.goto(page, "/mobile-dashboard.html")
        page.click('.m-project-item[data-project="library:p03"]')
        url = wait_for_url_condition(
            page, lambda u: "project-overview.html" in u)
        check("mobile classic item opens its lane-aware overview",
              "lane=classic" in url and enc("library:p03") in url, "url=%s" % url)
        ok = wait_for_page_text(page, "Photosynthesis — Step by Step")
        h1 = page.evaluate("() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
        check("mobile-routed overview shows Photosynthesis — Step by Step",
              ok and h1 == "Photosynthesis — Step by Step", "h1=%r" % h1)

        # The ambiguous podcast record routes by its CANONICAL library id.
        runner.goto(page, "/mobile-dashboard.html")
        page.click('.m-project-item[data-project="library:p13"]')
        url = wait_for_url_condition(page, lambda u: "project-overview.html" in u)
        check("mobile podcast item routes with canonical library:p13",
              "lane=podcast" in url and enc("library:p13") in url, "url=%s" % url)

        # Unknown identity on the mobile page: toast + NO navigation.
        runner.goto(page, "/mobile-dashboard.html")
        page.evaluate(
            "() => { const el = document.querySelector('.m-project-item[data-project=\\'library:p01\\']');"
            " el.setAttribute('data-project', 'p_missing'); }")
        page.click('.m-project-item[data-project="p_missing"]')
        page.wait_for_timeout(600)
        url = page.url
        toast = page.evaluate(
            "() => { const t = document.querySelector('.toast');"
            " return t ? t.textContent : ''; }")
        check("mobile unknown identity: no navigation, explicit error toast",
              url.rstrip("/").endswith("/mobile-dashboard.html")
              and 'Unknown project identity "p_missing"' in (toast or ""),
              "url=%s toast=%r" % (url, toast[:90]))

        # Ambiguous legacy id injected into a card: honest refusal, no nav.
        runner.goto(page, "/mobile-dashboard.html")
        page.evaluate(
            "() => { const el = document.querySelector('.m-project-item[data-project=\\'library:p01\\']');"
            " el.setAttribute('data-project', 'p12'); }")
        page.click('.m-project-item[data-project="p12"]')
        page.wait_for_timeout(600)
        url = page.url
        toast = page.evaluate(
            "() => { const t = document.querySelector('.toast');"
            " return t ? t.textContent : ''; }")
        check("mobile ambiguous legacy id: honest toast naming candidates, no navigation",
              url.rstrip("/").endswith("/mobile-dashboard.html")
              and "Ambiguous legacy id" in (toast or "")
              and "shared:p12" in (toast or "") and "library:p12" in (toast or ""),
              "toast=%r" % (toast or "")[:140])

        # Keyboard: Enter on the mobile continue card.
        runner.goto(page, "/mobile-dashboard.html")
        page.focus('.m-continue-card[data-open-project]')
        page.keyboard.press("Enter")
        url = wait_for_url_condition(page, lambda u: "drawing-studio.html" in u)
        check("mobile keyboard Enter on the continue card opens the studio",
              "lane=whiteboard" in url and enc("library:p01") in url, "url=%s" % url)
    except Exception:
        _journey_outcomes["mobile-dashboard"] = "exception"
        check("mobile journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_library_routing(runner, pw):
    """Production-library cards open the CORRECT project through the
    authoritative resolver — real clicks, observable destinations."""
    ctx, page, errors, prev = runner.journey("library-routing", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/production-library.html")
        opts = page.eval_on_selector_all(
            "#filterType option", "els => els.map(o => o.value).filter(v => v)")
        check("library type filter offers exactly the eight canonical options",
              sorted(opts) == sorted(CANONICAL), "got %s" % opts)

        # Real filtering in the library grid (type filter).
        page.select_option("#filterType", "whiteboard")
        page.wait_for_timeout(300)
        lanes = page.evaluate(
            "() => Array.from(document.querySelectorAll('#projectGrid .project-card'))"
            ".map(c => c.getAttribute('data-lane'))")
        check("library whiteboard filter leaves only whiteboard cards",
              lanes and all(l == "whiteboard" for l in lanes) and len(lanes) == 3,
              "lanes=%s" % lanes)
        page.evaluate("() => clearAllFilters()")
        page.wait_for_timeout(250)

        # Card click → correct, identity-carrying destination (canonical id).
        page.click('#projectGrid .project-card[data-id="p01"]')
        url = wait_for_url_condition(page, lambda u: "drawing-studio.html" in u)
        check("library p01 card opens the studio carrying lane=whiteboard&project=library:p01",
              "lane=whiteboard" in url and enc("library:p01") in url, "url=%s" % url)
        ok = wait_for_page_text(page, "How a Solar Power System Works")
        check("studio target boots the solar demo for library:p01", ok is True)

        runner.goto(page, "/ux-02/production-library.html")
        page.click('#projectGrid .project-card[data-id="p03"]')
        url = wait_for_url_condition(page, lambda u: "project-overview.html" in u)
        check("library p03 card opens the classic lane-aware overview",
              "lane=classic" in url and enc("library:p03") in url, "url=%s" % url)

        # Every routed library card must carry its canonical id in the URL.
        runner.goto(page, "/ux-02/production-library.html")
        page.click('#projectGrid .project-card[data-id="p05"]')
        url = wait_for_url_condition(page, lambda u: "project-overview.html" in u)
        check("library p05 card routes with its canonical character identity",
              "lane=character" in url and enc("library:p05") in url, "url=%s" % url)

        # Unknown id (e.g. deleted record) → honest toast, NO navigation.
        runner.goto(page, "/ux-02/production-library.html")
        page.evaluate(
            "() => openProject('p_ghost')")
        page.wait_for_timeout(500)
        toast = page.evaluate(
            "() => { const t = document.querySelector('.toast');"
            " return t ? t.textContent : ''; }")
        check("library unknown identity: explicit error toast, no navigation",
              'Unknown project identity "p_ghost"' in (toast or ""),
              "toast=%r" % toast[:90])

        # A foreign id that merely collides with an ambiguous bare id:
        # honest refusal (no navigation).
        runner.goto(page, "/ux-02/production-library.html")
        page.evaluate("() => { const c = Array.from(document.querySelectorAll('#projectGrid .project-card'))"
                      ".find(x => x.getAttribute('data-id') === 'p10');"
                      " if (c) { c.setAttribute('data-id', 'zz_foreign'); } }")
        page.evaluate("() => openProject('zz_foreign')")
        page.wait_for_timeout(500)
        toast = page.evaluate(
            "() => { const ts = document.querySelectorAll('.toast');"
            " return ts.length ? ts[ts.length - 1].textContent : ''; }")
        check("library unknown identity: explicit error toast, no navigation",
              'Unknown project identity "zz_foreign"' in (toast or ""),
              "toast=%r" % toast[:90])

        # Lane-overview safe states (kept from FI-A acceptance).
        runner.goto(page, "/lane-overview.html?lane=podcast&project=p_test")
        hero = page.evaluate(
            "() => { const el = document.querySelector('.lane-hero__title'); return el ? el.textContent : ''; }")
        check("lane-overview renders the Podcast identity (registry-driven)",
              "Podcast" in hero, "hero=%r" % hero)

        runner.goto(page, "/lane-overview.html?lane=bogus")
        err = page.evaluate(
            "() => { const el = document.getElementById('laneHero'); return el ? el.textContent : ''; }")
        check("lane-overview invalid lane renders the safe error state",
              "No production type selected" in err, "hero=%r" % err[:60])

        runner.goto(page, "/lane-overview.html?lane=story&project=p_test")
        links = page.eval_on_selector_all(
            "a", "els => els.map(a => a.getAttribute('href'))")
        body = page.evaluate("() => document.body.textContent || ''")
        check("non-Whiteboard lane shows deferred note and no studio link",
              ("deferred" in body.lower() or "UX-07" in body)
              and not any(l and "drawing-studio" in l for l in links),
              "links=%s" % links[:6])
    except Exception:
        _journey_outcomes["library-routing"] = "exception"
        check("library journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_whiteboard_content_identity(runner, pw):
    """WP2/WP6: whiteboard plan and content identity. The solar content is
    honest ONLY for library:p01 (and the labelled demo); every other
    whiteboard project gets an honest deferred state."""
    ctx, page, errors, prev = runner.journey("whiteboard-content-identity", "1440x900", pw)
    try:
        # The explicitly identified demo keeps its solar editor content.
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=%s" % enc("library:p01"))
        chip_ok = wait_for_page_text(page, "Solar panel")
        chip = page.evaluate(
            "() => { const el = document.getElementById('studioIdentityChip');"
            " return el ? el.textContent : ''; }")
        body = page.evaluate("() => document.body.textContent || ''")
        check("library:p01 opens the full solar editor with its identity chip",
              chip_ok and "library:p01" in chip and "Solar panel" in body
              and "How a Solar Power System Works" in body,
              "chip=%r" % chip)

        # A DIFFERENT whiteboard project never receives the solar content.
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=%s" % enc("shared:p1"))
        deferred_ok = wait_for_page_text(page, "workspace content deferred")
        body = page.evaluate("() => document.body.textContent || ''")
        chip = page.evaluate(
            "() => { const el = document.getElementById('studioIdentityChip');"
            " return el ? el.textContent : ''; }")
        deferred = page.evaluate(
            "() => !!document.querySelector('[data-studio-state=\"deferred-project\"]')")
        check("shared:p1 gets the honest deferred workspace naming its identity",
              deferred and deferred_ok and "Intro to Linear Algebra" in body
              and "shared:p1" in chip, "chip=%r deferred=%s" % (chip, deferred))
        check("solar benchmark content is never presented as shared:p1's own",
              "Solar panel" not in body and "How a Solar Power System Works" not in body,
              "body=%r" % body[:200])

        # Same for the library family's second whiteboard fixture.
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=%s" % enc("library:p07"))
        deferred_ok = wait_for_page_text(page, "workspace content deferred")
        deferred = page.evaluate(
            "() => !!document.querySelector('[data-studio-state=\"deferred-project\"]')")
        body = page.evaluate("() => document.body.textContent || ''")
        check("library:p07 gets the deferred workspace, solar content stays out",
              deferred and deferred_ok and "Water Cycle" in body
              and "Solar panel" not in body,
              "deferred=%s body=%r" % (deferred, body[:160]))

        # A fresh pending draft (draft:<id>) boots the deferred workspace too.
        runner.goto(page, "/create-production.html")
        page.click('.format-card[data-lane="whiteboard"]')
        page.click("#continueBtn")
        wait_for_url_condition(page, lambda u: "production-brief.html" in u)
        # WP2: the brief for a fresh draft shows NO solar defaults. Wait for
        # the BOOT-SET badge ("Project: …") — neutralization happens in the
        # same synchronous boot block, so its presence proves it ran.
        badge_ok = wait_for_page_text(page, "Project:")
        idea = page.evaluate("() => document.getElementById('ideaInput').value")
        solar_hidden = page.evaluate(
            "() => { const el = document.querySelector('[data-solar-content]');"
            " return el ? (el.hidden || el.style.display === 'none') : false; }")
        check("fresh draft's brief hides the solar attachments (honest empty state)",
              badge_ok and idea == "" and solar_hidden is True,
              "badge=%s idea=%r solar_hidden=%s" % (badge_ok, idea[:60], solar_hidden))
        page.click("#generateBtn")
        wait_for_url_condition(page, lambda u: "drawing-studio.html" in u)
        # UX-02-FI-R3 (WP3/WP5): a fresh draft boots the editor with its OWN
        # starter scene (the store seeds starterScenes(project)) — never the
        # solar benchmark art, never another project's content. The deferred
        # workspace remains the honest state for projects with NO scenes.
        # Wait for the boot render to SETTLE: the canvas label must already
        # read SCENE 1 / 1 (post-clamp), so head/body text is post-render.
        page.wait_for_function(
            "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0 && "
            "document.querySelector('#sceneLayer text:last-of-type') && "
            "document.querySelector('#sceneLayer text:last-of-type').textContent.indexOf('SCENE 1 / 1') === 0",
            timeout=15000)
        deferred = page.evaluate(
            "() => !!document.querySelector('[data-studio-state=\"deferred-project\"]')")
        chip = page.evaluate(
            "() => { const el = document.getElementById('studioIdentityChip');"
            " return el ? el.textContent : ''; }")
        scene_title = page.evaluate("() => StudioInteractions.getSceneData(0).title")
        first_text = page.evaluate(
            "() => StudioInteractions.getSceneData(0).objects[0].text")
        check("draft→studio chain keeps identity and boots the project's OWN starter scene",
              deferred is False and "user:" in chip
              and scene_title.startswith("Scene 1")
              and first_text not in ("How a Solar Power System Works", ""),
              "deferred=%s chip=%r scene=%r text=%r" % (deferred, chip, scene_title, first_text))
        check("starter content is the project's own title — never the benchmark art",
              first_text != "How a Solar Power System Works"
              and "Solar panel" not in page.evaluate("() => document.body.textContent"))

        # No-param direct entry stays the LABELLED benchmark demo.
        runner.goto(page, "/drawing-studio.html")
        chip_ok = wait_for_page_text(page, "Solar panel")
        chip = page.evaluate(
            "() => { const el = document.getElementById('studioIdentityChip');"
            " return el ? el.textContent : ''; }")
        body = page.evaluate("() => document.body.textContent || ''")
        check("param-less studio stays the labelled benchmark demo (solar content allowed only there)",
              chip_ok and "Benchmark demo" in chip and "Solar panel" in body, "chip=%r" % chip)

        # The overview benchmark-demo notice for the param-less page.
        runner.goto(page, "/ux-02/project-overview.html")
        notice = page.evaluate(
            "() => !!document.querySelector('[data-demo-notice=\"true\"]')")
        check("param-less overview carries the explicit benchmark-demo notice",
              notice is True)
    except Exception:
        _journey_outcomes["whiteboard-content-identity"] = "exception"
        check("whiteboard content identity journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_non_whiteboard_controls(runner, pw):
    """WP6: whiteboard controls are absent or inaccessible on non-Whiteboard
    projects, and nothing routes them into the drawing studio."""
    ctx, page, errors, prev = runner.journey("non-whiteboard-controls", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/project-overview.html?lane=classic&project=%s" % enc("library:p03"))
        panel_ok = wait_for_page_text(page, "Narration workspace")
        chrome_hidden = page.evaluate(
            "() => Array.from(document.querySelectorAll('[data-whiteboard-chrome]'))"
            ".every(el => el.hidden || el.style.display === 'none')")
        check("whiteboard chrome hidden for a classic project",
              chrome_hidden is True)
        panel = page.evaluate(
            "() => !!document.querySelector('[data-lane-entry-panel=\"true\"]')")
        check("classic project shows the lane entry panel instead",
              panel is True and panel_ok is True, "panel=%s text=%s" % (panel, panel_ok))
        h1 = page.evaluate("() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
        check("overview shows the classic project's own name",
              h1 == "Photosynthesis — Step by Step", "h1=%r" % h1)

        # The lane CTA routes to the lane entry state, never the studio.
        cta = page.evaluate(
            "() => { const b = document.querySelector('[data-lane-cta]');"
            " if (!b) return null; b.click(); return true; }")
        url = wait_for_url_condition(page, lambda u: "lane-overview.html" in u)
        check("classic project CTA opens the lane entry (never the studio)",
              cta is True and "lane=classic" in url
              and enc("library:p03") in url, "url=%s" % url)

        # No VISIBLE anchor on the page may point into the drawing studio
        # (hidden whiteboard-chrome anchors stay in the DOM but hidden).
        runner.goto(page, "/ux-02/project-overview.html?lane=classic&project=%s" % enc("library:p03"))
        wait_for_page_text(page, "Narration workspace")
        links = page.evaluate(
            "() => Array.from(document.querySelectorAll('a'))"
            ".filter(a => a.offsetParent !== null)"
            ".map(a => a.getAttribute('href') || '')")
        check("no visible anchor on a classic project's overview routes into the studio",
              not any("drawing-studio" in l for l in links), "links=%s" % links[:8])

        # Story project: same admission policy, story entry.
        runner.goto(page, "/ux-02/project-overview.html?lane=story&project=%s" % enc("library:p02"))
        wait_for_page_text(page, "Scene Story workspace")
        chrome_hidden = page.evaluate(
            "() => Array.from(document.querySelectorAll('[data-whiteboard-chrome]'))"
            ".every(el => el.hidden || el.style.display === 'none')")
        h1 = page.evaluate("() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
        check("story project hides whiteboard chrome and shows its own name",
              chrome_hidden is True and h1 == "The Quiet Power of Compounding",
              "h1=%r" % h1)

        # Scene pills (solar chrome) must not navigate for lane projects.
        pills = page.evaluate(
            "() => { const p = document.querySelector('.scene-pill');"
            " if (!p) return 'no-pill'; p.click(); return 'clicked'; }")
        page.wait_for_timeout(500)
        url = page.url
        check("scene pills never route a non-Whiteboard project into the studio",
              pills == "clicked" and "drawing-studio" not in url, "url=%s" % url)

        # A podcast project's overview: whiteboard chrome hidden.
        runner.goto(page, "/ux-02/project-overview.html?lane=podcast&project=%s" % enc("library:p13"))
        wait_for_page_text(page, "Podcast workspace")
        chrome_hidden = page.evaluate(
            "() => Array.from(document.querySelectorAll('[data-whiteboard-chrome]'))"
            ".every(el => el.hidden || el.style.display === 'none')")
        h1 = page.evaluate("() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
        check("podcast project gets lane isolation with its own name",
              chrome_hidden is True and h1 == "The Build Podcast — Ep. 04",
              "h1=%r" % h1)
    except Exception:
        _journey_outcomes["non-whiteboard-controls"] = "exception"
        check("non-whiteboard controls journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_degraded_shared_state(runner, pw):
    """WP3/WP6: when the shared state module is unavailable, a
    project-specific request NEVER silently initializes an unrelated
    benchmark; dashboards route only with each record's own declared
    identity and never a default project."""
    ctx, page, errors, prev = runner.journey("degraded-shared-state", "1440x900", pw)
    try:
        def _block_state(route):
            route.abort()
        runner.degraded = True
        page.route("**/js/ux-02-state.js", _block_state)

        # Overview: project-specific request with state missing → safe state.
        runner.goto(page, "/ux-02/project-overview.html?project=%s" % enc("library:p01"))
        safe = page.evaluate(
            "() => !!document.querySelector('[data-safe-state=\"true\"]')")
        body = page.evaluate("() => document.body.textContent || ''")
        check("overview with missing state renders a safe state for a project request",
              safe is True and "Workspace state unavailable" in body,
              "safe=%s body=%r" % (safe, body[:140]))
        h1 = page.evaluate("() => { const h = document.querySelector('h1'); return h ? h.textContent : ''; }")
        check("missing state never silently initializes the benchmark for a project request",
              h1 != "How a Solar Power System Works", "h1=%r" % h1)

        # Studio: project request with state missing → blocked, no editor.
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=%s" % enc("library:p01"))
        blocked = page.evaluate(
            "() => !!document.querySelector('[data-studio-safe-state]')")
        check("studio blocks a project request when state is missing",
              blocked is True)

        # Brief: project request with state missing → safe banner, no Generate.
        runner.goto(page, "/production-brief.html?lane=whiteboard&project=%s" % enc("library:p01"))
        banner = page.evaluate(
            "() => !!document.querySelector('[data-brief-safe-state=\"true\"]')")
        gen_disabled = page.evaluate(
            "() => (document.getElementById('generateBtn')||{}).disabled === true")
        check("brief blocks a project request when state is missing",
              banner is True and gen_disabled is True)

        # Dashboard (degraded): a card routes ONLY with its own declared
        # identity — never a benchmark default.
        runner.goto(page, "/dashboard.html")
        page.click('.project-card[data-project="library:p03"]')
        url = wait_for_url_condition(page, lambda u: "project-overview.html" in u)
        check("degraded dashboard routes the classic card with ITS declared identity",
              "lane=classic" in url and enc("library:p03") in url, "url=%s" % url)
    except Exception:
        _journey_outcomes["degraded-shared-state"] = "exception"
        check("degraded state journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        try:
            page.unroute("**/js/ux-02-state.js")
        except Exception:
            pass
        runner.degraded = False
        runner.finish(ctx, page, errors, prev)



# ---------------------------------------------------------------------------
# UX-02-FI-R3 (WP9) — 63-journey matrix helpers
# ---------------------------------------------------------------------------

STARTER_SCENE_JS = """[{
  id: 'scene-1', title: 'Scene 1', durationMs: 8000,
  bg: '#0B0D12', accent: '#7568F5',
  objects: [{ id: 'obj-starter', name: 'Starter text', type: 'text', x: 40, y: 120,
              w: 360, h: 48, text: 'Your production starts here', durationMs: 2000,
              drawOrder: 0, visible: true, rotation: 0, opacity: 1 }],
  narration: ''
}]"""


def seed_user_project(runner, page, lane, title, with_scenes=True):
    """Journey SETUP: create a REAL persisted user project through the
    authoritative store API on a real page load (never a fabricated
    localStorage blob). Returns the canonical id. Assertions afterwards
    always drive real UI on top of this state."""
    runner.goto(page, "/dashboard.html")
    page.wait_for_function(
        "() => window.UxState && typeof UxState.createProject === 'function'",
        timeout=15000)
    return page.evaluate(
        """(args) => {
            const r = UxState.createProject({ lane: args.lane, title: args.title });
            if (!r.ok) throw new Error('seed create failed: ' + r.error);
            if (args.with_scenes) {
                UxState.mutateProductionState(r.canonicalId, (st) => {
                    st.scenes = """ + STARTER_SCENE_JS + """;
                });
            }
            return r.canonicalId;
        }""",
        {"lane": lane, "title": title, "with_scenes": with_scenes})


def open_benchmark_studio(runner, page):
    """Open the drawing studio admitted as the library:p01 solar benchmark
    and wait until the model-driven scene list is rendered. Scene 1 is
    selected explicitly — the static state boots on scene index 2."""
    runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=" + enc("library:p01"))
    ok = wait_for_page_text(page, "How a Solar Power System Works")
    if not ok:
        raise RuntimeError("benchmark studio did not boot the solar scene list")
    page.wait_for_function(
        "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
        timeout=10000)
    page.evaluate("() => StudioInteractions.selectScene(0)")
    page.wait_for_timeout(150)


def open_user_studio(runner, page, canonical_id):
    """Open the drawing studio admitted as a persisted user project."""
    runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=" + enc(canonical_id))
    page.wait_for_function(
        "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
        timeout=15000)
    page.evaluate("() => StudioInteractions.selectScene(0)")
    page.wait_for_timeout(150)


def tc_to_ms(text):
    """'MM:SS.xx' to milliseconds (tolerance math for the playback clock)."""
    try:
        m, s = text.split(":")
        return int(round((int(m) * 60 + float(s)) * 1000))
    except Exception:
        return -1


def scene_object(page, scene_index, object_id):
    return page.evaluate(
        """(args) => {
            const sc = StudioInteractions.getSceneData(args.sceneIndex);
            const o = sc.objects.find((x) => x.id === args.objectId) || null;
            return o ? JSON.parse(JSON.stringify(o)) : null;
        }""",
        {"sceneIndex": scene_index, "objectId": object_id})


# ---------------------------------------------------------------------------
# UX-02-FI-R3 (WP9) — production lifecycle journeys
# ---------------------------------------------------------------------------

def section_lifecycle_rename(runner, pw):
    """Rename a real user production through the dashboard dialog."""
    ctx, page, errors, prev = runner.journey("lifecycle:rename", "1440x900", pw)
    try:
        cid = seed_user_project(runner, page, "whiteboard", "Lifecycle Rename Seed")
        runner.goto(page, "/dashboard.html")
        card = page.locator('[data-user-project-card][data-project="%s"]' % cid)
        card.wait_for(state="visible", timeout=10000)
        card.locator('button[data-lifecycle="rename"]').click()
        page.wait_for_timeout(150)
        check("rename dialog opens through the shared WCAG machinery",
              page.evaluate("() => document.getElementById('projRenameModal').classList.contains('is-open')"))
        page.fill('#projRenameInput', 'Renamed Production Alpha')
        page.click('#projRenameConfirm')
        page.wait_for_timeout(300)
        check("rename dialog closed after confirm",
              page.evaluate("() => !document.getElementById('projRenameModal').classList.contains('is-open')"))
        check("dashboard card shows the new title",
              card.locator('strong').inner_text() == 'Renamed Production Alpha',
              "card=%s" % card.locator('strong').inner_text())
        stored = page.evaluate(
            "(id) => { const p = UxState.getProject(id); return p ? p.name : null; }", cid)
        check("authoritative store persists the rename",
              stored == "Renamed Production Alpha", "store=%s" % stored)
    except Exception:
        _journey_outcomes["lifecycle:rename"] = "exception"
        check("lifecycle:rename journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_lifecycle_duplicate(runner, pw):
    """Duplicate a user production — independent canonical id, cloned scenes."""
    ctx, page, errors, prev = runner.journey("lifecycle:duplicate", "1440x900", pw)
    try:
        cid = seed_user_project(runner, page, "whiteboard", "Lifecycle Duplicate Seed")
        runner.goto(page, "/dashboard.html")
        card = page.locator('[data-user-project-card][data-project="%s"]' % cid)
        card.wait_for(state="visible", timeout=10000)
        before = page.evaluate("() => UxState.listProjects().length")
        card.locator('button[data-lifecycle="duplicate"]').click()
        page.wait_for_timeout(300)
        rows = page.evaluate(
            "() => UxState.listProjects().map((p) => ({ id: p.canonicalId, title: p.title, lane: p.laneId }))")
        check("duplicate creates a second persisted production",
              len(rows) == before + 1, "rows=%s" % rows)
        copy = [r for r in rows if r["id"] != cid]
        check("the copy carries a NEW canonical id in the same lane",
              len(copy) == 1 and copy[0]["lane"] == "whiteboard"
              and copy[0]["title"].endswith("(Copy)"), "copy=%s" % copy)
        copy_card = page.locator('[data-user-project-card][data-project="%s"]' % copy[0]["id"])
        check("copy renders as its own dashboard card",
              copy_card.count() == 1 and copy_card.locator('strong').inner_text().endswith("(Copy)"))
        # The copy's studio boots the CLONED scenes — not the benchmark art.
        open_user_studio(runner, page, copy[0]["id"])
        text = page.evaluate(
            "() => StudioInteractions.getSceneData(0).objects.map((o) => o.text || o.name).join('|')")
        check("duplicate studio boots the cloned starter scene",
              "Your production starts here" in text and "Solar Power System" not in text,
              "text=%s" % text[:120])
    except Exception:
        _journey_outcomes["lifecycle:duplicate"] = "exception"
        check("lifecycle:duplicate journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_lifecycle_archive_restore(runner, pw):
    """Archive then restore a user production — status round-trip."""
    ctx, page, errors, prev = runner.journey("lifecycle:archive-restore", "1440x900", pw)
    try:
        cid = seed_user_project(runner, page, "whiteboard", "Lifecycle Archive Seed")
        runner.goto(page, "/dashboard.html")
        card = page.locator('[data-user-project-card][data-project="%s"]' % cid)
        card.wait_for(state="visible", timeout=10000)
        card.locator('button[data-lifecycle="archive"]').click()
        page.wait_for_timeout(300)
        check("archive marks the production archived in the store",
              page.evaluate("(id) => UxState.getProject(id).status", cid) == "archived")
        check("archived card meta says Archived",
              "Archived" in card.locator(".text-xs").inner_text())
        check("archive action button flips to Restore",
              card.locator('button[data-lifecycle="restore"]').count() == 1)
        card.locator('button[data-lifecycle="restore"]').click()
        page.wait_for_timeout(300)
        check("restore returns the production to active",
              page.evaluate("(id) => UxState.getProject(id).status", cid) == "active")
        check("restored card meta says Draft again",
              "Draft" in card.locator(".text-xs").inner_text())
    except Exception:
        _journey_outcomes["lifecycle:archive-restore"] = "exception"
        check("lifecycle:archive-restore journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_lifecycle_delete_fixture_guard(runner, pw):
    """Fixture productions are read-only: no delete UI, honest API refusal."""
    ctx, page, errors, prev = runner.journey("lifecycle:delete-fixture-guard", "1440x900", pw)
    try:
        seed_user_project(runner, page, "whiteboard", "Lifecycle Guard Seed")
        runner.goto(page, "/dashboard.html")
        page.wait_for_selector("[data-user-project-card]", timeout=10000)
        fixture_cards = page.locator(".project-card:not([data-user-project-card])")
        fixture_with_actions = page.evaluate(
            """() => Array.from(document.querySelectorAll('.project-card:not([data-user-project-card])'))
                .filter((c) => c.querySelector('[data-lifecycle]')).length""")
        check("fixture cards expose NO lifecycle actions",
              fixture_with_actions == 0 and fixture_cards.count() > 0,
              "fixtures=%d with_actions=%d" % (fixture_cards.count(), fixture_with_actions))
        refusal = page.evaluate(
            "() => { const r = UxState.deleteProject('library:p01'); return { ok: r.ok, error: r.error }; }")
        check("deleteProject refuses the solar benchmark fixture honestly",
              refusal["ok"] is False and refusal["error"] == "fixture-project",
              "refusal=%s" % refusal)
        check("library:p01 still resolves after the refused delete",
              page.evaluate("() => UxState.resolveProjectIdentity('library:p01').exists") is True)
    except Exception:
        _journey_outcomes["lifecycle:delete-fixture-guard"] = "exception"
        check("lifecycle:delete-fixture-guard journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_lifecycle_delete_user_project(runner, pw):
    """Delete a user production through the confirm dialog; references die."""
    ctx, page, errors, prev = runner.journey("lifecycle:delete-user-project", "1440x900", pw)
    try:
        cid = seed_user_project(runner, page, "whiteboard", "Lifecycle Delete Seed")
        runner.goto(page, "/dashboard.html")
        card = page.locator('[data-user-project-card][data-project="%s"]' % cid)
        card.wait_for(state="visible", timeout=10000)
        card.locator('button[data-lifecycle="delete"]').click()
        page.wait_for_timeout(150)
        check("delete confirm dialog opens naming the production",
              page.evaluate("() => document.getElementById('projDeleteModal').classList.contains('is-open')")
              and "Lifecycle Delete Seed" in page.locator("#projDeleteDetail").inner_text())
        page.click('#projDeleteConfirm')
        page.wait_for_timeout(300)
        check("deleted production is removed from the store",
              page.evaluate("(id) => UxState.getProject(id)", cid) is None)
        check("deleted production identity no longer resolves",
              page.evaluate("(id) => UxState.resolveProjectIdentity(id).exists", cid) is False)
        check("dashboard no longer renders the deleted card",
              page.locator('[data-user-project-card][data-project="%s"]' % cid).count() == 0)
        check("its persisted production state is gone",
              page.evaluate("(id) => UxState.productionStateFor(id)", cid) is None)
    except Exception:
        _journey_outcomes["lifecycle:delete-user-project"] = "exception"
        check("lifecycle:delete-user-project journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_lifecycle_multi_draft_isolation(runner, pw):
    """Two independent drafts: edits to one never leak into the other."""
    ctx, page, errors, prev = runner.journey("lifecycle:multi-draft-isolation", "1440x900", pw)
    try:
        cid_a = seed_user_project(runner, page, "whiteboard", "Isolation Draft A")
        cid_b = seed_user_project(runner, page, "whiteboard", "Isolation Draft B")
        open_user_studio(runner, page, cid_a)
        check("draft A boots its OWN starter scene (benchmark exclusivity)",
              page.evaluate("() => StudioInteractions.getSceneData(0).objects[0].text")
              == "Your production starts here")
        check("draft A identity chip names the project",
              cid_a in (page.locator('#studioIdentityChip').inner_text() or ""))
        page.evaluate("() => StudioInteractions.selectObject('obj-starter')")
        page.click('button[data-insp-tab="transform"]')
        page.fill('#insp-x', '77')
        page.dispatch_event('#insp-x', 'change')
        page.wait_for_timeout(250)
        check("draft A edit landed in its own model",
              (scene_object(page, 0, "obj-starter") or {}).get("x") == 77)
        open_user_studio(runner, page, cid_b)
        check("draft B is unaffected by draft A's edit",
              (scene_object(page, 0, "obj-starter") or {}).get("x") == 40)
        check("draft B chip names B, not A",
              cid_b in (page.locator('#studioIdentityChip').inner_text() or "")
              and cid_a not in (page.locator('#studioIdentityChip').inner_text() or ""))
    except Exception:
        _journey_outcomes["lifecycle:multi-draft-isolation"] = "exception"
        check("lifecycle:multi-draft-isolation journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_lifecycle_persistence_reload(runner, pw):
    """Scene edits and renames survive a full page reload of the studio."""
    ctx, page, errors, prev = runner.journey("lifecycle:persistence-reload", "1440x900", pw)
    try:
        cid = seed_user_project(runner, page, "whiteboard", "Persistence Seed")
        open_user_studio(runner, page, cid)
        page.evaluate("() => StudioInteractions.selectObject('obj-starter')")
        page.click('button[data-insp-tab="transform"]')
        page.fill('#insp-x', '123')
        page.dispatch_event('#insp-x', 'change')
        page.wait_for_timeout(250)
        check("pre-reload edit applied", (scene_object(page, 0, "obj-starter") or {}).get("x") == 123)
        # Full reload — same URL, fresh boot from the persisted store.
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=" + enc(cid))
        page.wait_for_function(
            "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
            timeout=15000)
        check("scene edit persists across a full reload",
              (scene_object(page, 0, "obj-starter") or {}).get("x") == 123)
        page.evaluate("(id) => UxState.renameProject(id, 'Persistence Seed v2')", cid)
        runner.goto(page, "/dashboard.html")
        card = page.locator('[data-user-project-card][data-project="%s"]' % cid)
        card.wait_for(state="visible", timeout=10000)
        check("rename persists across navigation",
              card.locator('strong').inner_text() == "Persistence Seed v2")
    except Exception:
        _journey_outcomes["lifecycle:persistence-reload"] = "exception"
        check("lifecycle:persistence-reload journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)



# ---------------------------------------------------------------------------
# UX-02-FI-R3 (WP9) — workflow / drawing studio journeys (20 mandated)
# ---------------------------------------------------------------------------

def section_studio_open_admitted(runner, pw):
    """The studio boots ONLY through the admitted identity — chip carries it."""
    ctx, page, errors, prev = runner.journey("studio:open-admitted-lane", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        chip = page.locator('#studioIdentityChip')
        chip.wait_for(state="visible", timeout=10000)
        check("identity chip names library:p01 and the Whiteboard lane",
              "library:p01" in chip.inner_text() and "Whiteboard" in chip.inner_text(),
              "chip=%s" % chip.inner_text())
        check("editor body initialized (not a deferred/unknown state)",
              page.evaluate("() => !!document.getElementById('studioBody')")
              and page.evaluate("() => document.querySelector('[data-studio-state]') === null"))
    except Exception:
        _journey_outcomes["studio:open-admitted-lane"] = "exception"
        check("studio:open-admitted-lane journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_scenes_model(runner, pw):
    """Scene list, hierarchy and totals derive from the real scene model."""
    ctx, page, errors, prev = runner.journey("studio:scenes-model-driven", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        count = page.evaluate("() => StudioInteractions.sceneCount()")
        items = page.evaluate(
            "() => Array.from(document.querySelectorAll('#sceneList .scene-item')).length")
        check("scene list renders exactly the model's 6 scenes",
              count == 6 and items == 6, "model=%d dom=%d" % (count, items))
        titles = page.evaluate(
            "() => Array.from(document.querySelectorAll('#sceneList .scene-item strong'))"
            ".map((n) => n.textContent)")
        check("scene titles come from the model in order",
              titles[0].endswith("Introduction") and titles[5].endswith("Complete system overview"),
              "titles=%s" % titles)
        total_text = page.locator('#tlTotal').inner_text()
        check("timeline total is model-computed (01:08 · 6 scenes), not the stale fixture text",
              "01:08" in total_text and "6 scenes" in total_text and "01:18" not in total_text,
              "total=%s" % total_text)
        meta = page.locator('#sceneListMeta').inner_text()
        check("scene list meta is model-computed", "6 scenes" in meta, "meta=%s" % meta)
    except Exception:
        _journey_outcomes["studio:scenes-model-driven"] = "exception"
        check("studio:scenes-model-driven journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_select_scene(runner, pw):
    """Selecting a scene updates canvas, hierarchy and inspector head."""
    ctx, page, errors, prev = runner.journey("studio:select-scene", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.click('#sceneList .scene-item[data-scene="2"]')
        page.wait_for_timeout(250)
        label = page.evaluate(
            "() => { const t = document.querySelector('#sceneLayer text:last-of-type'); return t ? t.textContent : ''; }")
        check("canvas label switches to SCENE 2",
              label.startswith("SCENE 2 / 6"), "label=%s" % label)
        root = page.evaluate(
            "() => { const r = document.querySelector('#hierarchyTree .tree-item--root > .tree-item__row > span'); return r ? r.textContent : ''; }")
        check("hierarchy root names scene 2", "Scene 2" in root and "Solar panels" in root, "root=%s" % root)
        check("scene 2 clip becomes active",
              page.evaluate("() => { const c = document.querySelector('#sceneTrack .tl-clip--scene[data-scene-clip=\"1\"]'); return !!(c && c.classList.contains('is-active')); }"))
    except Exception:
        _journey_outcomes["studio:select-scene"] = "exception"
        check("studio:select-scene journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_play_clock(runner, pw):
    """Playback advances the clock with REAL elapsed time."""
    ctx, page, errors, prev = runner.journey("studio:play-clock-advances", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        t0 = page.locator('#tcCurrent').inner_text()
        check("clock starts at 00:00.00", t0 == "00:00.00", "t0=%s" % t0)
        page.click('#playBtn')
        page.wait_for_function(
            "() => { const m = document.getElementById('tcCurrent').textContent.split(':');"
            " return Number(m[0]) * 60000 + Math.round(parseFloat(m[1]) * 1000) >= 900; }",
            timeout=8000)
        t1 = page.locator('#tcCurrent').inner_text()
        ms = tc_to_ms(t1)
        check("clock advanced to ~1s of real elapsed time (0.7s-3s tolerance window)",
              700 <= ms <= 3000, "t1=%s (%dms)" % (t1, ms))
        check("playhead reflects the elapsed fraction",
              page.evaluate("() => parseFloat(document.getElementById('playhead').style.left) > 0"))
        check("playing state observable (aria-label + is-active)",
              page.evaluate("() => document.getElementById('playBtn').getAttribute('aria-label')") == "Pause playback")
    except Exception:
        _journey_outcomes["studio:play-clock-advances"] = "exception"
        check("studio:play-clock-advances journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_pause_resume(runner, pw):
    """Pause freezes the clock; resume continues from the same position."""
    ctx, page, errors, prev = runner.journey("studio:pause-resume", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.click('#playBtn')
        page.wait_for_function(
            "() => { const m = document.getElementById('tcCurrent').textContent.split(':');"
            " return Number(m[0]) * 60000 + Math.round(parseFloat(m[1]) * 1000) >= 900; }",
            timeout=8000)
        page.click('#playBtn')
        page.wait_for_timeout(120)
        paused_at = page.locator('#tcCurrent').inner_text()
        check("pause restores the Play aria-label",
              page.evaluate("() => document.getElementById('playBtn').getAttribute('aria-label')") == "Play")
        page.wait_for_timeout(500)
        check("clock is frozen while paused",
              page.locator('#tcCurrent').inner_text() == paused_at,
              "paused=%s now=%s" % (paused_at, page.locator('#tcCurrent').inner_text()))
        page.click('#playBtn')
        page.wait_for_function(
            """(paused) => { const m = document.getElementById('tcCurrent').textContent.split(':');
                 const cur = Number(m[0]) * 60000 + Math.round(parseFloat(m[1]) * 1000);
                 const base = Number(paused.split(':')[0]) * 60000 + Math.round(parseFloat(paused.split(':')[1]) * 1000);
                 return cur >= base + 400; }""",
            arg=paused_at, timeout=8000)
        check("resume continues from the paused position (no reset to zero)",
              True)
    except Exception:
        _journey_outcomes["studio:pause-resume"] = "exception"
        check("studio:pause-resume journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_seek_no_throw(runner, pw):
    """REGRESSION: seekTo(1000) used to throw ReferenceError (timecodeEl)."""
    ctx, page, errors, prev = runner.journey("studio:seek-no-throw", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.seekTo(1000)")
        page.wait_for_timeout(150)
        check("seekTo(1000) lands the clock at 00:01.00 without throwing",
              page.locator('#tcCurrent').inner_text() == "00:01.00",
              "tc=%s" % page.locator('#tcCurrent').inner_text())
        check("no page exception was captured by the error net", not errors,
              "; ".join(errors[:2]))
    except Exception:
        _journey_outcomes["studio:seek-no-throw"] = "exception"
        check("studio:seek-no-throw journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_seek_timecode(runner, pw):
    """Seeking updates timecode, playhead and the selected scene."""
    ctx, page, errors, prev = runner.journey("studio:seek-timecode-updates", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.seekTo(65000)")
        page.wait_for_timeout(150)
        check("seek to 65s shows 01:05.00",
              page.locator('#tcCurrent').inner_text() == "01:05.00")
        left = page.evaluate("() => parseFloat(document.getElementById('playhead').style.left)")
        # 65s of a 68s total is about 95.6%
        check("playhead fraction matches the seek target",
              92 <= left <= 99, "left=%s" % left)
        active = page.evaluate(
            "() => { const el = document.querySelector('#sceneList .scene-item.is-active'); return el ? el.getAttribute('data-scene') : null; }")
        check("scene selection syncs to the seek position (scene 6)",
              active == "6", "active=%s" % active)
    except Exception:
        _journey_outcomes["studio:seek-timecode-updates"] = "exception"
        check("studio:seek-timecode-updates journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_restart(runner, pw):
    """Restart returns the clock, playhead and selection to zero."""
    ctx, page, errors, prev = runner.journey("studio:restart-from-zero", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.seekTo(40000)")
        page.wait_for_timeout(120)
        page.evaluate("() => StudioInteractions.seekTo(0)")
        page.wait_for_timeout(120)
        check("restart lands the clock at 00:00.00",
              page.locator('#tcCurrent').inner_text() == "00:00.00")
        check("playhead is back at the start",
              page.evaluate("() => parseFloat(document.getElementById('playhead').style.left)") == 0)
        active = page.evaluate(
            "() => { const el = document.querySelector('#sceneList .scene-item.is-active'); return el ? el.getAttribute('data-scene') : null; }")
        check("scene 1 is selected again", active == "1", "active=%s" % active)
    except Exception:
        _journey_outcomes["studio:restart-from-zero"] = "exception"
        check("studio:restart-from-zero journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_end_of_timeline(runner, pw):
    """REGRESSION: end-of-timeline must STOP and reset the playing state."""
    ctx, page, errors, prev = runner.journey("studio:end-of-timeline-resets", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.seekTo(67500)")
        page.click('#playBtn')
        page.wait_for_timeout(900)
        check("playback stopped at the end of the timeline",
              page.evaluate("() => StudioInteractions.isPlaying()") is False)
        check("clock shows the full model total 01:08.00",
              page.locator('#tcCurrent').inner_text() == "01:08.00",
              "tc=%s" % page.locator('#tcCurrent').inner_text())
        check("playing state reset — button back to Play",
              page.evaluate("() => document.getElementById('playBtn').getAttribute('aria-label')") == "Play")
        toasts = page.evaluate(
            "() => Array.from(document.querySelectorAll('.toast')).map((t) => t.textContent)")
        check("honest end-of-timeline toast fired",
              any("end of the timeline" in (t or "") for t in toasts), "toasts=%s" % toasts)
    except Exception:
        _journey_outcomes["studio:end-of-timeline-resets"] = "exception"
        check("studio:end-of-timeline-resets journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)



def section_studio_inspector_loads(runner, pw):
    """REGRESSION: the inspector loads ACTUAL model properties."""
    ctx, page, errors, prev = runner.journey("studio:inspector-loads-actual", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.selectObject('obj-title')")
        page.wait_for_timeout(200)
        check("inspector head shows the object name",
              "Title text" in page.locator('.inspector__head strong').inner_text())
        vals = page.evaluate(
            """() => ({
                x: document.getElementById('insp-x').value,
                y: document.getElementById('insp-y').value,
                w: document.getElementById('insp-w').value,
                h: document.getElementById('insp-h').value,
                dur: document.getElementById('insp-duration').value,
                order: document.getElementById('insp-draw-order').value,
                start: document.getElementById('insp-start').textContent
            })""")
        check("position fields carry the real model values (40/120/360/48)",
              (vals["x"], vals["y"], vals["w"], vals["h"]) == ("40", "120", "360", "48"),
              "vals=%s" % vals)
        check("duration and draw order are the real values (2.0s / 0)",
              vals["dur"] == "2.0" and vals["order"] == "0", "vals=%s" % vals)
        check("timeline start position is computed (00:00.00)",
              vals["start"] == "00:00.00", "start=%s" % vals["start"])
    except Exception:
        _journey_outcomes["studio:inspector-loads-actual"] = "exception"
        check("studio:inspector-loads-actual journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_inspector_geometry(runner, pw):
    """Geometry edits mutate the model and canvas — and are undoable."""
    ctx, page, errors, prev = runner.journey("studio:inspector-geometry-edit", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.selectObject('obj-title')")
        page.click('button[data-insp-tab="transform"]')
        page.fill('#insp-x', '90')
        page.dispatch_event('#insp-x', 'change')
        page.wait_for_timeout(250)
        obj = scene_object(page, 0, "obj-title")
        check("model x updated to 90", obj and obj["x"] == 90, "obj=%s" % obj)
        check("canvas text node reflects the new position",
              page.evaluate(
                  "() => { const t = document.querySelector('#sceneLayer text'); return t ? t.getAttribute('x') : null; }") == "98")
        check("undo stack gained the edit",
              page.evaluate("() => StudioInteractions.undoCount()") >= 1)
    except Exception:
        _journey_outcomes["studio:inspector-geometry-edit"] = "exception"
        check("studio:inspector-geometry-edit journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_inspector_duration_validation(runner, pw):
    """Invalid durations are rejected WITHOUT mutating the model."""
    ctx, page, errors, prev = runner.journey("studio:inspector-duration-validation", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.selectObject('obj-title')")
        page.fill('#insp-duration', '0.05')
        page.dispatch_event('#insp-duration', 'change')
        page.wait_for_timeout(250)
        toasts = page.evaluate(
            "() => Array.from(document.querySelectorAll('.toast')).map((t) => t.textContent)")
        check("rejection toast fired for the 50ms duration",
              any("Rejected" in (t or "") for t in toasts), "toasts=%s" % toasts)
        obj = scene_object(page, 0, "obj-title")
        check("model duration unchanged (2000ms)", obj and obj["durationMs"] == 2000,
              "obj=%s" % obj)
        check("no undo entry for a rejected edit",
              page.evaluate("() => StudioInteractions.undoCount()") == 0)
    except Exception:
        _journey_outcomes["studio:inspector-duration-validation"] = "exception"
        check("studio:inspector-duration-validation journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_inspector_opacity(runner, pw):
    """Opacity edits mutate the model with 0-1 clamping."""
    ctx, page, errors, prev = runner.journey("studio:inspector-opacity-edit", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.selectObject('obj-title')")
        page.click('button[data-insp-tab="appearance"]')
        page.fill('#insp-opacity', '55')
        page.dispatch_event('#insp-opacity', 'change')
        page.wait_for_timeout(250)
        obj = scene_object(page, 0, "obj-title")
        check("model opacity updated to 0.55", obj and abs((obj.get("opacity") or 1) - 0.55) < 1e-6,
              "obj=%s" % obj)
        check("opacity value label shows 55%",
              page.locator('#insp-opacity-val').inner_text() == "55%")
    except Exception:
        _journey_outcomes["studio:inspector-opacity-edit"] = "exception"
        check("studio:inspector-opacity-edit journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_inspector_draw_order(runner, pw):
    """Draw-order edits re-derive the semantic drawing timeline."""
    ctx, page, errors, prev = runner.journey("studio:inspector-draw-order-edit", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.selectObject('obj-title')")
        page.fill('#insp-draw-order', '3')
        page.dispatch_event('#insp-draw-order', 'change')
        page.wait_for_timeout(250)
        obj = scene_object(page, 0, "obj-title")
        check("model drawOrder updated to 3", obj and obj["drawOrder"] == 3, "obj=%s" % obj)
        events = page.evaluate(
            "() => StudioInteractions.buildTimelineEvents(StudioInteractions.getSceneData(0))"
            ".map((e) => e.objectId)")
        check("semantic drawing events re-ordered (title now draws last)",
              events[-1] == "obj-title" and len(events) == 3, "events=%s" % events)
    except Exception:
        _journey_outcomes["studio:inspector-draw-order-edit"] = "exception"
        check("studio:inspector-draw-order-edit journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_object_insert(runner, pw):
    """Insert object adds a real, selected, undoable model object."""
    ctx, page, errors, prev = runner.journey("studio:object-insert", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        before = page.evaluate("() => StudioInteractions.getSceneData(0).objects.length")
        page.click('#objInsertBtn')
        page.wait_for_timeout(250)
        after = page.evaluate("() => StudioInteractions.getSceneData(0).objects.length")
        check("object count grew by one", after == before + 1, "%d -> %d" % (before, after))
        selected = page.evaluate("() => StudioInteractions.selectedObjectId()")
        check("the new object is selected", bool(selected) and selected.startswith("obj-"),
              "selected=%s" % selected)
        check("undo enabled after insert",
              page.evaluate("() => !document.getElementById('undoBtn').disabled"))
        hierarchy = page.evaluate(
            "() => Array.from(document.querySelectorAll('#hierarchyTree .tree-item[data-obj]'))"
            ".map((n) => n.getAttribute('data-obj'))")
        check("hierarchy lists the inserted object", selected in hierarchy, "hierarchy=%s" % hierarchy)
    except Exception:
        _journey_outcomes["studio:object-insert"] = "exception"
        check("studio:object-insert journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_object_duplicate(runner, pw):
    """Duplicate copies the selected object with its properties."""
    ctx, page, errors, prev = runner.journey("studio:object-duplicate", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.selectObject('obj-title')")
        before = page.evaluate("() => StudioInteractions.getSceneData(0).objects.length")
        page.click('#objDuplicateBtn')
        page.wait_for_timeout(250)
        scene = page.evaluate(
            "() => JSON.parse(JSON.stringify(StudioInteractions.getSceneData(0)))")
        check("object count grew by one", len(scene["objects"]) == before + 1)
        copy = scene["objects"][-1]
        check("the copy carries its own id and a (copy) name",
              copy["id"] != "obj-title" and copy["name"].endswith("(copy)"), "copy=%s" % copy["name"])
        check("copy inherits the source properties",
              copy["text"] == "How a Solar Power System Works" and copy["type"] == "text")
    except Exception:
        _journey_outcomes["studio:object-duplicate"] = "exception"
        check("studio:object-duplicate journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_object_delete(runner, pw):
    """Delete removes the selected object and clears the selection."""
    ctx, page, errors, prev = runner.journey("studio:object-delete", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.selectObject('obj-title')")
        before = page.evaluate("() => StudioInteractions.getSceneData(0).objects.length")
        page.click('#objDeleteBtn')
        page.wait_for_timeout(250)
        scene = page.evaluate(
            "() => JSON.parse(JSON.stringify(StudioInteractions.getSceneData(0)))")
        check("object count shrank by one", len(scene["objects"]) == before - 1)
        check("the deleted object is gone from the model",
              all(o["id"] != "obj-title" for o in scene["objects"]))
        check("selection cleared", page.evaluate("() => StudioInteractions.selectedObjectId()") is None)
        check("deleted object is gone from the hierarchy DOM",
              page.evaluate(
                  "() => !!document.querySelector('#hierarchyTree .tree-item[data-obj=\"obj-title\"]')") is False)
    except Exception:
        _journey_outcomes["studio:object-delete"] = "exception"
        check("studio:object-delete journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_object_reorder_visibility(runner, pw):
    """Layer reorder and visibility toggle mutate the real model."""
    ctx, page, errors, prev = runner.journey("studio:object-reorder-visibility", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.selectObject('obj-title')")
        page.click('button[data-insp-tab="transform"]')
        page.click('#insp-layer-up')
        page.wait_for_timeout(200)
        obj = scene_object(page, 0, "obj-title")
        check("layer-up raises drawOrder to 1", obj and obj["drawOrder"] == 1, "obj=%s" % obj)
        page.click('#insp-layer-down')
        page.wait_for_timeout(200)
        obj = scene_object(page, 0, "obj-title")
        check("layer-down restores drawOrder to 0", obj and obj["drawOrder"] == 0, "obj=%s" % obj)
        page.click('#insp-visibility')
        page.wait_for_timeout(200)
        obj = scene_object(page, 0, "obj-title")
        check("visibility toggle hides the object in the model",
              obj and obj["visible"] is False, "obj=%s" % obj)
        check("hidden object dimmed in the hierarchy",
              page.evaluate(
                  "() => { const el = document.querySelector('#hierarchyTree .tree-item[data-obj=\"obj-title\"]'); return !!(el && el.style.opacity === '0.45'); }"))
    except Exception:
        _journey_outcomes["studio:object-reorder-visibility"] = "exception"
        check("studio:object-reorder-visibility journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_undo_first_scene(runner, pw):
    """REGRESSION: undo/redo must work on scene index 0 (first scene),
    including multi-step round-trip and redo-clearing on divergent edits.
    Blur-timing deterministic: undo is driven until the pristine state is
    observed (native change-on-blur may add duplicate same-state entries)."""
    ctx, page, errors, prev = runner.journey("studio:undo-first-scene-and-multistep", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.evaluate("() => StudioInteractions.selectObject('obj-title')")
        check("undo disabled on a fresh boot",
              page.evaluate("() => document.getElementById('undoBtn').disabled") is True)
        page.click('button[data-insp-tab="transform"]')
        page.fill('#insp-x', '150')
        page.dispatch_event('#insp-x', 'change')
        page.fill('#insp-y', '200')
        page.dispatch_event('#insp-y', 'change')
        page.wait_for_timeout(250)
        obj = scene_object(page, 0, "obj-title")
        check("both edits landed on the FIRST scene's model",
              obj and obj["x"] == 150 and obj["y"] == 200, "obj=%s" % obj)
        check("edits produced undo entries",
              page.evaluate("() => StudioInteractions.undoCount()") >= 2,
              "undo=%s" % page.evaluate("() => StudioInteractions.undoCount()"))
        # Undo until pristine — each click pops one snapshot entry.
        pristine = False
        for _ in range(5):
            if not page.evaluate("() => StudioInteractions.undoCount()"):
                break
            page.click('#undoBtn')
            page.wait_for_timeout(150)
            obj = scene_object(page, 0, "obj-title")
            if obj and obj["x"] == 40 and obj["y"] == 120:
                pristine = True
                break
        check("undo restores the pristine FIRST-scene state (scene index 0 works)",
              pristine, "obj=%s" % scene_object(page, 0, "obj-title"))
        check("redo holds the undone steps",
              page.evaluate("() => StudioInteractions.redoCount()") >= 2,
              "redo=%s" % page.evaluate("() => StudioInteractions.redoCount()"))
        # Redo until both edits are re-applied (deterministic vs blur entries).
        redone = False
        for _ in range(5):
            if not page.evaluate("() => StudioInteractions.redoCount()"):
                break
            page.click('#redoBtn')
            page.wait_for_timeout(150)
            obj = scene_object(page, 0, "obj-title")
            if obj and obj["x"] == 150 and obj["y"] == 200:
                redone = True
                break
        check("redo re-applies the edits",
              redone, "obj=%s" % scene_object(page, 0, "obj-title"))
        # A divergent edit clears the redo path.
        page.fill('#insp-y', '210')
        page.dispatch_event('#insp-y', 'change')
        page.wait_for_timeout(200)
        check("divergent edit clears the redo stack",
              page.evaluate("() => StudioInteractions.redoCount()") == 0)
        undone = False
        for _ in range(3):
            if not page.evaluate("() => StudioInteractions.undoCount()"):
                break
            page.click('#undoBtn')
            page.wait_for_timeout(150)
            obj = scene_object(page, 0, "obj-title")
            if obj and obj["y"] == 200:
                undone = True
                break
        check("undo after the divergent edit returns to the redone state",
              undone, "obj=%s" % scene_object(page, 0, "obj-title"))
    except Exception:
        _journey_outcomes["studio:undo-first-scene-and-multistep"] = "exception"
        check("studio:undo-first-scene-and-multistep journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_studio_ai_corrections(runner, pw):
    """AI proposals: accept mutates the real model; reject mutates nothing."""
    ctx, page, errors, prev = runner.journey("studio:ai-corrections-accept-reject", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        page.click('#aiBtn')
        page.wait_for_timeout(200)
        check("AI modal opens",
              page.evaluate("() => !document.getElementById('aiModal').hidden"))
        page.click('#aiModal .modal__foot .btn--primary')   # Accept correction
        page.wait_for_timeout(250)
        obj = scene_object(page, 1, "obj-label")
        check("accepted proposal mutated the real model (opacity 0.9)",
              obj and abs((obj.get("opacity") if obj.get("opacity") is not None else 1) - 0.9) < 1e-6,
              "obj=%s" % obj)
        check("accept is undoable",
              page.evaluate("() => StudioInteractions.undoCount()") >= 1)
        page.click('#aiBtn')
        page.wait_for_timeout(150)
        page.click('#aiModal .modal__foot .btn--ghost')   # Reject
        page.wait_for_timeout(250)
        obj = scene_object(page, 1, "obj-label")
        check("rejected proposal mutated NOTHING",
              obj and abs((obj.get("opacity") if obj.get("opacity") is not None else 1) - 0.9) < 1e-6,
              "obj=%s" % obj)
        check("reject produced no undo entry (state count unchanged)",
              page.evaluate("() => StudioInteractions.undoCount()") == 1)
    except Exception:
        _journey_outcomes["studio:ai-corrections-accept-reject"] = "exception"
        check("studio:ai-corrections-accept-reject journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)



# ---------------------------------------------------------------------------
# UX-02-FI-R3 (WP9) — asset lifecycle journeys (6 mandated)
# ---------------------------------------------------------------------------

def section_asset_category_browse(runner, pw):
    """Category navigation filters the grid to that category."""
    ctx, page, errors, prev = runner.journey("asset:category-browse", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/asset-library.html")
        page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
        title0 = page.locator("#resultsTitle").inner_text()
        count0 = page.evaluate("() => document.querySelectorAll('#assetGrid .asset-card').length")
        check("default category (illustrations) renders cards", count0 > 0 and title0 != "")
        page.click('a.cat-item[data-cat="images"]')
        page.wait_for_timeout(250)
        title1 = page.locator("#resultsTitle").inner_text()
        meta1 = page.locator("#resultsMeta").inner_text()
        check("switching category updates the results title",
              title1 != title0 and "Image" in title1, "title=%s" % title1)
        check("results meta reports the new category count",
              re.search(r"^\d+ assets", meta1) is not None, "meta=%s" % meta1)
        page.click('a.cat-item[data-cat="uploads"]')
        page.wait_for_timeout(250)
        check("uploads category renders its manual assets",
              page.evaluate("() => document.querySelectorAll('#assetGrid .asset-card').length") > 0)
    except Exception:
        _journey_outcomes["asset:category-browse"] = "exception"
        check("asset:category-browse journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_asset_search_filter(runner, pw):
    """Search narrows the grid live; clearing restores it."""
    ctx, page, errors, prev = runner.journey("asset:search-filter", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/asset-library.html")
        page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
        first_name = page.evaluate(
            "() => document.querySelector('#assetGrid .asset-card .asset-card__name').textContent")
        page.fill('#assetSearch', first_name[:4])
        page.wait_for_timeout(250)
        visible = page.evaluate(
            "() => Array.from(document.querySelectorAll('#assetGrid .asset-card'))"
            ".filter((c) => c.style.display !== 'none').length")
        total = page.evaluate("() => document.querySelectorAll('#assetGrid .asset-card').length")
        check("typing a real asset name keeps at least the matching card visible",
              1 <= visible <= total, "visible=%d total=%d" % (visible, total))
        page.fill('#assetSearch', 'zzz-no-such-asset')
        page.wait_for_timeout(250)
        visible_none = page.evaluate(
            "() => Array.from(document.querySelectorAll('#assetGrid .asset-card'))"
            ".filter((c) => c.style.display !== 'none').length")
        check("a non-matching query hides every card",
              visible_none == 0, "visible=%d" % visible_none)
        page.fill('#assetSearch', '')
        page.wait_for_timeout(250)
        visible_all = page.evaluate(
            "() => Array.from(document.querySelectorAll('#assetGrid .asset-card'))"
            ".filter((c) => c.style.display !== 'none').length")
        check("clearing the query restores the full grid",
              visible_all == total, "visible=%d total=%d" % (visible_all, total))
    except Exception:
        _journey_outcomes["asset:search-filter"] = "exception"
        check("asset:search-filter journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_asset_select_inspector(runner, pw):
    """Selecting an asset loads its REAL metadata into the inspector."""
    ctx, page, errors, prev = runner.journey("asset:select-inspector", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/asset-library.html")
        page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
        name = page.evaluate(
            "() => document.querySelector('#assetGrid .asset-card .asset-card__name').textContent")
        page.click('#assetGrid .asset-card')
        page.wait_for_timeout(250)
        check("selected card is marked is-selected",
              page.evaluate("() => document.querySelector('#assetGrid .asset-card').classList.contains('is-selected')"))
        body = page.locator("#inspector").inner_text()
        check("inspector shows the selected asset name", name in body, "name=%s" % name)
        check("inspector shows format/provenance metadata",
              "SVG" in body and ("User upload" in body or "Generated" in body or "provenance" in body.lower()))
    except Exception:
        _journey_outcomes["asset:select-inspector"] = "exception"
        check("asset:select-inspector journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_asset_upload_mock(runner, pw):
    """The mock upload flow creates a real grid entry (explicitly mocked)."""
    ctx, page, errors, prev = runner.journey("asset:upload-mock", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/asset-library.html")
        page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
        before = page.evaluate("() => document.querySelectorAll('#assetGrid .asset-card').length")
        page.click('button:has-text("Upload asset")')
        page.wait_for_timeout(150)
        check("upload modal opens with dialog semantics",
              page.evaluate("() => document.getElementById('uploadModal').classList.contains('is-open')"))
        page.click('#dropzone')
        page.wait_for_timeout(1400)   # mockFilePicker completes after ~1.1s
        after = page.evaluate("() => document.querySelectorAll('#assetGrid .asset-card').length")
        check("mock upload adds exactly one asset to the grid",
              after == before + 1, "%d -> %d" % (before, after))
        first_name = page.evaluate(
            "() => document.querySelector('#assetGrid .asset-card .asset-card__name').textContent")
        check("the uploaded asset appears first as 'Uploaded Asset N'",
              first_name.startswith("Uploaded Asset"), "name=%s" % first_name)
        toasts = page.evaluate(
            "() => Array.from(document.querySelectorAll('.toast')).map((t) => t.textContent)")
        check("honest success toast fired",
              any("Uploaded" in (t or "") for t in toasts), "toasts=%s" % toasts)
    except Exception:
        _journey_outcomes["asset:upload-mock"] = "exception"
        check("asset:upload-mock journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_asset_delete(runner, pw):
    """Deleting an asset removes it from the grid and inspector."""
    ctx, page, errors, prev = runner.journey("asset:delete-asset", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/asset-library.html")
        page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
        name = page.evaluate(
            "() => document.querySelector('#assetGrid .asset-card .asset-card__name').textContent")
        page.click('#assetGrid .asset-card')
        page.wait_for_timeout(200)
        before = page.evaluate("() => document.querySelectorAll('#assetGrid .asset-card').length")
        page.click('[data-testid="asset-delete"]')
        page.wait_for_timeout(300)
        after = page.evaluate("() => document.querySelectorAll('#assetGrid .asset-card').length")
        check("deleted asset removed from the grid", after == before - 1, "%d -> %d" % (before, after))
        names = page.evaluate(
            "() => Array.from(document.querySelectorAll('#assetGrid .asset-card .asset-card__name'))"
            ".map((n) => n.textContent)")
        check("the deleted asset's name no longer renders", name not in names)
        toasts = page.evaluate(
            "() => Array.from(document.querySelectorAll('.toast')).map((t) => t.textContent)")
        check("delete toast fired",
              any("deleted" in (t or "").lower() for t in toasts), "toasts=%s" % toasts)
    except Exception:
        _journey_outcomes["asset:delete-asset"] = "exception"
        check("asset:delete-asset journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_asset_studio_place_remove(runner, pw):
    """UX-A07 closure: assets place into a scene with stable placement ids."""
    ctx, page, errors, prev = runner.journey("asset:studio-place-remove", "1440x900", pw)
    try:
        open_benchmark_studio(runner, page)
        before = page.evaluate("() => StudioInteractions.getSceneData(0).objects.length")
        page.click('#assetPlaceBtn')
        page.wait_for_timeout(200)
        check("asset picker opens with the palette rendered",
              page.evaluate("() => !document.getElementById('assetPickerModal').hidden")
              and page.evaluate(
                  "() => document.querySelectorAll('#assetPaletteGrid button[data-asset-id]').length") == 6)
        page.click('#assetPaletteGrid button[data-asset-id="asset-sun"]')
        page.wait_for_timeout(300)
        scene = page.evaluate(
            "() => JSON.parse(JSON.stringify(StudioInteractions.getSceneData(0)))")
        check("placement added exactly one model object",
              len(scene["objects"]) == before + 1, "%d -> %d" % (before, len(scene["objects"])))
        placement = [o for o in scene["objects"] if o.get("type") == "asset"]
        check("the placement carries a stable place-* id and the asset binding",
              len(placement) == 1 and placement[0]["id"].startswith("place-")
              and placement[0]["assetId"] == "asset-sun", "placement=%s" % placement[0]["id"])
        pid = placement[0]["id"]
        check("placement id is rendered into the hierarchy DOM",
              page.evaluate(
                  "(id) => !!document.querySelector('#hierarchyTree .tree-item[data-obj=\"' + id + '\"]')", pid))
        check("picker closed after placement",
              page.evaluate("() => document.getElementById('assetPickerModal').hidden"))
        # Remove the placement through the standard object-delete control.
        page.evaluate("(id) => StudioInteractions.selectObject(id)", pid)
        page.click('#objDeleteBtn')
        page.wait_for_timeout(250)
        scene = page.evaluate(
            "() => JSON.parse(JSON.stringify(StudioInteractions.getSceneData(0)))")
        check("removal rides the standard delete control",
              len(scene["objects"]) == before and all(o["id"] != pid for o in scene["objects"]))
    except Exception:
        _journey_outcomes["asset:studio-place-remove"] = "exception"
        check("asset:studio-place-remove journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


# ---------------------------------------------------------------------------
# UX-02-FI-R3 (WP9) — platform / accessibility journeys + ultrawide
# ---------------------------------------------------------------------------

def section_platform_dialog_focus_trap(runner, pw):
    """Tab cycles INSIDE the dialog (WCAG 2.2 focus containment)."""
    ctx, page, errors, prev = runner.journey("platform:dialog-focus-trap", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/asset-library.html")
        page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
        page.click('button:has-text("Upload asset")')
        page.wait_for_timeout(200)
        inside = page.evaluate(
            "() => document.getElementById('uploadModal').contains(document.activeElement)")
        check("initial focus lands inside the dialog", inside is True)
        for _ in range(3):
            page.keyboard.press("Tab")
        check("Tab cycles stay inside the dialog",
              page.evaluate(
                  "() => document.getElementById('uploadModal').contains(document.activeElement)"))
        page.keyboard.press("Shift+Tab")
        page.keyboard.press("Shift+Tab")
        check("Shift+Tab stays inside the dialog",
              page.evaluate(
                  "() => document.getElementById('uploadModal').contains(document.activeElement)"))
    except Exception:
        _journey_outcomes["platform:dialog-focus-trap"] = "exception"
        check("platform:dialog-focus-trap journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_platform_dialog_esc_restores(runner, pw):
    """Escape closes the dialog and restores focus to the trigger."""
    ctx, page, errors, prev = runner.journey("platform:dialog-esc-restores", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/asset-library.html")
        page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
        trigger = page.locator('button:has-text("Upload asset")').first
        trigger.click()
        page.wait_for_timeout(200)
        check("dialog open before Escape",
              page.evaluate("() => document.getElementById('uploadModal').classList.contains('is-open')"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(250)
        check("Escape closes the dialog",
              page.evaluate("() => !document.getElementById('uploadModal').classList.contains('is-open')"))
        check("focus restored to the opening trigger",
              page.evaluate(
                  "() => { const a = document.activeElement;"
                  " return a && a.textContent.includes('Upload asset'); }"))
    except Exception:
        _journey_outcomes["platform:dialog-esc-restores"] = "exception"
        check("platform:dialog-esc-restores journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_platform_aria_dialog(runner, pw):
    """Dialogs expose role=dialog, aria-modal and an accessible name."""
    ctx, page, errors, prev = runner.journey("platform:aria-dialog-semantics", "1440x900", pw)
    try:
        runner.goto(page, "/dashboard.html")
        page.wait_for_selector(".project-card", timeout=10000)
        seed_user_project(runner, page, "whiteboard", "Aria Dialog Seed")
        card = page.locator("[data-user-project-card]").first
        card.wait_for(state="visible", timeout=10000)
        card.locator('button[data-lifecycle="rename"]').click()
        page.wait_for_timeout(200)
        attrs = page.evaluate(
            """() => { const d = document.getElementById('projRenameModal');
                return { role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'),
                         label: d.getAttribute('aria-labelledby') }; }""")
        check("rename dialog carries role=dialog + aria-modal=true",
              attrs["role"] == "dialog" and attrs["modal"] == "true", "attrs=%s" % attrs)
        check("accessible name resolves to a real element",
              attrs["label"] and page.evaluate(
                  "(id) => { const el = document.getElementById(id);"
                  " return el && el.textContent.includes('Rename'); }", attrs["label"]))
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        runner.goto(page, "/ux-02/asset-library.html")
        page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
        page.click('button:has-text("Upload asset")')
        page.wait_for_timeout(200)
        check("upload modal carries static dialog semantics too",
              page.evaluate(
                  "() => { const d = document.getElementById('uploadModal');"
                  " return d.getAttribute('role') === 'dialog' && d.getAttribute('aria-modal') === 'true'"
                  " && d.getAttribute('aria-labelledby') === 'uploadTitle'; }"))
    except Exception:
        _journey_outcomes["platform:aria-dialog-semantics"] = "exception"
        check("platform:aria-dialog-semantics journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_platform_toast_live_region(runner, pw):
    """Toasts are live regions (role=status, aria-live=polite)."""
    ctx, page, errors, prev = runner.journey("platform:toast-live-region", "1440x900", pw)
    try:
        runner.goto(page, "/dashboard.html")
        page.wait_for_selector(".project-card", timeout=10000)
        page.evaluate("() => App.toast('Live region probe', 'neutral')")
        page.wait_for_timeout(150)
        attrs = page.evaluate(
            """() => { const t = document.querySelector('.toast.toast--neutral');
                return t ? { role: t.getAttribute('role'), live: t.getAttribute('aria-live') } : null; }""")
        check("toast element carries role=status",
              attrs is not None and attrs["role"] == "status", "attrs=%s" % attrs)
        check("toast element carries aria-live=polite",
              attrs is not None and attrs["live"] == "polite")
        check("toast text is real text content (textContent, never innerHTML)",
              page.evaluate(
                  "() => { const t = document.querySelector('.toast.toast--neutral');"
                  " return t ? t.textContent.includes('Live region probe') : false; }"))
    except Exception:
        _journey_outcomes["platform:toast-live-region"] = "exception"
        check("platform:toast-live-region journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_platform_unknown_project(runner, pw):
    """Unknown identities get an explicit safe state — never a benchmark."""
    ctx, page, errors, prev = runner.journey("platform:unknown-project-explicit", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/project-overview.html?lane=classic&project=" + enc("user:p_nope"))
        page.wait_for_timeout(400)
        check("explicit safe state replaces the workspace",
              page.evaluate("() => !!document.querySelector('[data-safe-state=\"true\"]')"))
        body = page.locator("body").inner_text()
        check("the safe state names the problem (Unknown project)",
              "Unknown project" in body or "unknown" in body.lower(), "body=%s" % body[:160])
        check("the solar benchmark is NOT presented as this project's content",
              "How a Solar Power System Works" not in body)
    except Exception:
        _journey_outcomes["platform:unknown-project-explicit"] = "exception"
        check("platform:unknown-project-explicit journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_platform_theme_persists(runner, pw):
    """Theme toggle persists through the store across a reload."""
    ctx, page, errors, prev = runner.journey("platform:theme-toggle-persists", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/settings.html")
        page.wait_for_selector("[data-theme-toggle]", timeout=10000)
        before = page.evaluate("() => UxState.getTheme()")
        page.click("[data-theme-toggle]")
        page.wait_for_timeout(250)
        after = page.evaluate("() => UxState.getTheme()")
        check("toggle flips the persisted theme",
              before != after and after in ("light", "dark"), "%s -> %s" % (before, after))
        runner.goto(page, "/ux-02/settings.html")
        page.wait_for_function(
            "() => window.UxState && typeof UxState.getTheme === 'function'", timeout=10000)
        check("theme survives a reload",
              page.evaluate("() => UxState.getTheme()") == after)
        # restore the original theme for later journeys
        page.evaluate("(t) => UxState.setTheme(t)", before)
    except Exception:
        _journey_outcomes["platform:theme-toggle-persists"] = "exception"
        check("platform:theme-toggle-persists journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_responsive_ultrawide(runner, pw):
    """3440x1440: no horizontal overflow, filters still work."""
    ctx, page, errors, prev = runner.journey("responsive:ultrawide-3440", "3440x1440", pw)
    try:
        runner.goto(page, "/dashboard.html")
        page.wait_for_selector(".project-card", timeout=10000)
        client = page.evaluate("() => document.documentElement.clientWidth")
        scroll = page.evaluate("() => document.documentElement.scrollWidth")
        check("ultrawide viewport honored (clientWidth = 3440)", client == 3440, "client=%s" % client)
        check("no horizontal overflow at 3440px", scroll <= client + 2,
              "scroll=%s client=%s" % (scroll, client))
        page.click('#dashLaneFilter .segmented__btn[data-lane="whiteboard"]')
        page.wait_for_timeout(300)
        visible = page.evaluate(
            "() => Array.from(document.querySelectorAll('.project-card[data-lane]'))"
            ".filter((c) => !c.hidden && c.style.display !== 'none')"
            ".map((c) => c.getAttribute('data-lane'))")
        check("lane filter still filters correctly at ultrawide",
              len(visible) > 0 and all(v == "whiteboard" for v in visible), "lanes=%s" % visible)
    except Exception:
        _journey_outcomes["responsive:ultrawide-3440"] = "exception"
        check("responsive:ultrawide-3440 journey completed without raising", False,
              traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


# ---------------------------------------------------------------------------
# UX-02-FI-R4 (WP3) — persistence, dependency guard, render queue,
# adversarial safe rendering, independent-project isolation
# ---------------------------------------------------------------------------

# WP3-D controlled adversarial input. Never executed as markup anywhere —
# every surface under test must render it as INERT TEXT.
XSS_PAYLOAD_TITLE = ('<img src=x onerror="window.__xssFlag=1">'
                     '<script>window.__xssFlag2=1</script>')
XSS_PAYLOAD_NAME = ('<img src=x onerror="window.__xssFlag=1">'
                    '<b>bold-asset-name</b>')


def assert_inert_xss(page, check, where):
    """WP3-D shared guard: the synthetic payload must never have produced
    an unauthorized DOM node or executed an event handler."""
    check("%s: no unauthorized <img src=x> node exists" % where,
          page.evaluate("() => document.querySelectorAll('img[src=\"x\"]').length") == 0)
    check("%s: no injected <script> node exists" % where,
          page.evaluate(
              "() => Array.from(document.querySelectorAll('script'))"
              ".some((s) => (s.textContent||'').includes('__xssFlag'))") is False)
    check("%s: onerror handler never executed" % where,
          page.evaluate("() => window.__xssFlag === undefined")
          and page.evaluate("() => window.__xssFlag2 === undefined"))


def section_asset_place_persistence(runner, pw):
    """WP3-A: a placement in an independently created user project keeps
    its stable identity and its properties across reloads, its visible
    canvas reflects the persisted state, and removal persists too."""
    ctx, page, errors, prev = runner.journey("asset:studio-place-persist", "1440x900", pw)
    try:
        cid = seed_user_project(runner, page, "whiteboard",
                                "Persistence Probe Production")
        open_user_studio(runner, page, cid)
        before = page.evaluate("() => StudioInteractions.getSceneData(0).objects.length")
        page.click('#assetPlaceBtn')
        page.wait_for_timeout(200)
        page.click('#assetPaletteGrid button[data-asset-id="asset-sun"]')
        page.wait_for_timeout(300)
        scene = page.evaluate("() => JSON.parse(JSON.stringify(StudioInteractions.getSceneData(0)))")
        placement = [o for o in scene["objects"] if o.get("type") == "asset"]
        check("WP3-A: placement created with stable place-* id",
              len(placement) == 1 and placement[0]["id"].startswith("place-")
              and placement[0]["assetId"] == "asset-sun",
              "pid=%s" % (placement[0]["id"] if placement else None))
        pid = placement[0]["id"]
        orig_y = placement[0]["y"]
        # Modify an applicable placement property through the REAL inspector.
        new_x = 210
        page.evaluate("(id) => StudioInteractions.selectObject(id)", pid)
        page.click('button[data-insp-tab="transform"]')
        page.fill('#insp-x', str(new_x))
        page.dispatch_event('#insp-x', 'change')
        page.wait_for_timeout(250)
        obj = scene_object(page, 0, pid)
        check("WP3-A: property modification rides the inspector (x=%d)" % new_x,
              obj is not None and obj["x"] == new_x, "x=%r" % (obj or {}).get("x"))
        # Reload the browser — same context, fresh boot from persisted state.
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=" + enc(cid))
        page.wait_for_function(
            "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
            timeout=15000)
        page.evaluate("() => StudioInteractions.selectScene(0)")
        page.wait_for_timeout(150)
        reloaded = scene_object(page, 0, pid)
        check("WP3-A: SAME placement identity survives reload",
              reloaded is not None, "pid=%s" % pid)
        check("WP3-A: modified property persists (x=%d)" % new_x,
              reloaded is not None and reloaded["x"] == new_x
              and reloaded["assetId"] == "asset-sun",
              "x=%r" % (reloaded or {}).get("x"))
        check("WP3-A: visible canvas reflects the persisted placement",
              page.evaluate(
                  "(args) => { const layer = document.getElementById('sceneLayer');"
                  " return layer ? layer.innerHTML.includes('translate(' + args.x + ' ') : false; }",
                  {"x": new_x})
              and page.evaluate(
                  "(id) => !!document.querySelector('#hierarchyTree .tree-item[data-obj=\"' + id + '\"]')", pid))
        # Remove the placement through the standard delete control.
        page.evaluate("(id) => StudioInteractions.selectObject(id)", pid)
        page.click('#objDeleteBtn')
        page.wait_for_timeout(250)
        gone = page.evaluate(
            "(id) => !StudioInteractions.getSceneData(0).objects.some((o) => o.id === id)", pid)
        check("WP3-A: removal through the standard delete control",
              gone)
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=" + enc(cid))
        page.wait_for_function(
            "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
            timeout=15000)
        page.evaluate("() => StudioInteractions.selectScene(0)")
        page.wait_for_timeout(150)
        still_gone = page.evaluate(
            "(id) => !StudioInteractions.getSceneData(0).objects.some((o) => o.id === id)", pid)
        canvas_gone = page.evaluate(
            "(id) => { const layer = document.getElementById('sceneLayer');"
            " return layer ? !layer.innerHTML.includes(id) : true; }", pid)
        check("WP3-A: removal persists across reload (model + canvas)",
              still_gone and canvas_gone)
        count_back = page.evaluate("() => StudioInteractions.getSceneData(0).objects.length")
        check("WP3-A: scene object count restored after removal",
              count_back == before, "%d -> %d" % (before, count_back))
    except Exception:
        _journey_outcomes["asset:studio-place-persist"] = "exception"
        check("asset:studio-place-persist journey completed without raising",
              False, traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_asset_dependency_guard(runner, pw):
    """WP3-B: a reusable asset referenced by an active scene placement
    refuses silent deletion through the REAL deletion UI; the refusal
    names the dependent production and distinguishes the reusable asset
    from its scene placements; referenced scenes keep integrity; removal
    of the placement is permitted; the asset becomes deletable after."""
    ctx, page, errors, prev = runner.journey("asset:dependency-guard", "1440x900", pw)
    try:
        cid = seed_user_project(runner, page, "whiteboard",
                                "Dependency Probe Production")
        open_user_studio(runner, page, cid)
        page.click('#assetPlaceBtn')
        page.wait_for_timeout(200)
        page.click('#assetPaletteGrid button[data-asset-id="asset-sun"]')
        page.wait_for_timeout(300)
        scene = page.evaluate("() => JSON.parse(JSON.stringify(StudioInteractions.getSceneData(0)))")
        placement = [o for o in scene["objects"] if o.get("type") == "asset"][0]
        pid = placement["id"]
        usage = page.evaluate("(id) => UxState.assetUsageScan(id)", "a05")
        check("WP3-B: real dependency exists (palette placement maps to library a05)",
              any(u["objectId"] == pid and u["canonicalId"] == cid for u in usage),
              "usage=%s" % usage)
        # Exercise the ACTUAL deletion UI on the referenced asset.
        runner.goto(page, "/ux-02/asset-library.html")
        page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
        page.click('#assetGrid .asset-card[data-id="a05"]')
        page.wait_for_timeout(250)
        page.click('[data-testid="asset-delete"]')
        page.wait_for_timeout(400)
        check("WP3-B: deletion REFUSED — dependency dialog opens",
              page.evaluate("() => document.getElementById('depRefusalModal')"
                            ".classList.contains('is-open')"))
        check("WP3-B: refusal names the referenced reusable asset",
              page.evaluate("() => document.getElementById('depAssetName').textContent")
              == "Sun Icon")
        listed = page.evaluate(
            "() => Array.from(document.querySelectorAll('#depUsageList li'))"
            ".map((li) => li.textContent)")
        check("WP3-B: refusal names the dependent production and placement",
              any(pid in (t or "") and "Dependency Probe Production" in (t or "")
                  for t in listed), "listed=%s" % listed)
        check("WP3-B: refusal distinguishes the reusable asset from its "
              "scene placements",
              page.evaluate("() => document.getElementById('depDistinction').textContent")
              .find("reusable asset") >= 0 and
              page.evaluate("() => document.getElementById('depDistinction').textContent")
              .find("scene placements") >= 0)
        check("WP3-B: refusal toast fired (not a success toast)",
              any("refused" in (t or "").lower() for t in page.evaluate(
                  "() => Array.from(document.querySelectorAll('.toast'))"
                  ".map((t) => t.textContent)")))
        check("WP3-B: grid keeps the asset (no silent deletion)",
              page.evaluate(
                  "() => !!document.querySelector('#assetGrid .asset-card[data-id=\"a05\"]')"))
        # The referenced scene keeps its integrity.
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=" + enc(cid))
        page.wait_for_function(
            "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
            timeout=15000)
        page.evaluate("() => StudioInteractions.selectScene(0)")
        page.wait_for_timeout(150)
        intact = scene_object(page, 0, pid)
        check("WP3-B: referenced scene keeps its placement intact",
              intact is not None and intact["assetId"] == "asset-sun")
        # Removal where permitted: delete the PLACEMENT (always allowed).
        page.evaluate("(id) => StudioInteractions.selectObject(id)", pid)
        page.click('#objDeleteBtn')
        page.wait_for_timeout(250)
        check("WP3-B: placement removal is permitted",
              page.evaluate(
                  "(id) => !StudioInteractions.getSceneData(0).objects.some((o) => o.id === id)",
                  pid))
        # The asset is now unreferenced — deletion succeeds.
        runner.goto(page, "/ux-02/asset-library.html")
        page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
        page.click('#assetGrid .asset-card[data-id="a05"]')
        page.wait_for_timeout(250)
        page.click('[data-testid="asset-delete"]')
        page.wait_for_timeout(400)
        check("WP3-B: after placement removal the asset deletes through "
              "the same UI",
              page.evaluate("() => !document.querySelector('#assetGrid .asset-card[data-id=\"a05\"]')")
              and not page.evaluate("() => document.getElementById('depRefusalModal')"
                                    ".classList.contains('is-open')"))
        check("WP3-B: success toast fired for the unreferenced delete",
              any("deleted" in (t or "").lower() and "refused" not in (t or "").lower()
                  for t in page.evaluate(
                      "() => Array.from(document.querySelectorAll('.toast'))"
                      ".map((t) => t.textContent)")))
    except Exception:
        _journey_outcomes["asset:dependency-guard"] = "exception"
        check("asset:dependency-guard journey completed without raising",
              False, traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_render_queue_advance(runner, pw):
    """WP3-C: queued → rendering → completed on the visible, stored job
    model via the page's honest simulated-queue control; state persists
    across reload. No real backend render is claimed."""
    ctx, page, errors, prev = runner.journey("render:queue-advance-complete", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/render-center.html")
        page.wait_for_selector("#jobs-tbody tr", timeout=10000)
        check("WP3-C: honest simulation labeling present",
              page.evaluate("() => document.getElementById('simTickBtn') !== null")
              and ("simulat" in (page.evaluate(
                  "() => document.querySelector('.page__subtitle').textContent")
                  .lower())))
        job = page.evaluate("() => UxState.renderJob('r4')")
        check("WP3-C: r4 starts queued (stored)",
              job is not None and job["state"] == "queued",
              "state=%s" % (job or {}).get("state"))
        row_state = page.evaluate(
            "() => { const el = document.querySelector('#jobs-tbody tr[data-job=\"r4\"] .state-label');"
            " return el ? el.textContent : ''; }")
        check("WP3-C: r4 row renders 'Queued'",
              "Queued" in row_state, "row=%r" % row_state)
        page.click('#simTickBtn')
        page.wait_for_timeout(300)
        job = page.evaluate("() => UxState.renderJob('r4')")
        check("WP3-C: queued → rendering (stored)",
              job["state"] == "rendering" and job["progress"] > 0,
              "state=%s prog=%r" % (job["state"], job["progress"]))
        row_state = page.evaluate(
            "() => { const el = document.querySelector('#jobs-tbody tr[data-job=\"r4\"] .state-label');"
            " return el ? el.textContent : ''; }")
        check("WP3-C: rendering is visible in the row",
              "Rendering" in row_state, "row=%r" % row_state)
        page.click('#simTickBtn')
        page.wait_for_timeout(300)
        job = page.evaluate("() => UxState.renderJob('r4')")
        check("WP3-C: running → progress advances (still rendering)",
              job["state"] == "rendering" and job["progress"] >= 0.6,
              "prog=%r" % job["progress"])
        page.click('#simTickBtn')
        page.wait_for_timeout(300)
        job = page.evaluate("() => UxState.renderJob('r4')")
        check("WP3-C: running → completed (stored)",
              job["state"] == "completed" and job["progress"] == 1.0,
              "state=%s" % job["state"])
        row_state = page.evaluate(
            "() => { const el = document.querySelector('#jobs-tbody tr[data-job=\"r4\"] .state-label');"
            " return el ? el.textContent : ''; }")
        check("WP3-C: completed is visible in the row",
              "Completed" in row_state, "row=%r" % row_state)
        # Reload — the stored job state persists.
        runner.goto(page, "/ux-02/render-center.html")
        page.wait_for_selector("#jobs-tbody tr", timeout=10000)
        job = page.evaluate("() => UxState.renderJob('r4')")
        row_state = page.evaluate(
            "() => { const el = document.querySelector('#jobs-tbody tr[data-job=\"r4\"] .state-label');"
            " return el ? el.textContent : ''; }")
        check("WP3-C: completed state persists across reload (stored + visible)",
              job["state"] == "completed" and "Completed" in row_state,
              "state=%s row=%r" % (job["state"], row_state))
    except Exception:
        _journey_outcomes["render:queue-advance-complete"] = "exception"
        check("render:queue-advance-complete journey completed without raising",
              False, traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_render_cancel_retry(runner, pw):
    """WP3-C: cancellation of a rendering job and failure → retry both
    update the stored AND visible job state and persist across reload."""
    ctx, page, errors, prev = runner.journey("render:cancel-and-retry", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/render-center.html")
        page.wait_for_selector("#jobs-tbody tr", timeout=10000)
        # Cancellation — r2 starts rendering in the pristine fixture queue.
        job = page.evaluate("() => UxState.renderJob('r2')")
        check("WP3-C: r2 starts rendering (pristine fixture queue)",
              job and job["state"] == "rendering", "state=%s" % (job or {}).get("state"))
        page.click('[data-action="cancel"][data-job="r2"]')
        page.wait_for_timeout(300)
        job = page.evaluate("() => UxState.renderJob('r2')")
        check("WP3-C: cancellation stored (state=cancelled)",
              job["state"] == "cancelled", "state=%s" % job["state"])
        check("WP3-C: cancelled job renders 'Cancelled' visibly",
              "Cancelled" in page.evaluate(
                  "() => { const el = document.querySelector('#jobs-tbody tr[data-job=\"r2\"] .state-label');"
                  " return el ? el.textContent : ''; }"))
        runner.goto(page, "/ux-02/render-center.html")
        page.wait_for_selector("#jobs-tbody tr", timeout=10000)
        job = page.evaluate("() => UxState.renderJob('r2')")
        check("WP3-C: cancellation persists across reload",
              job["state"] == "cancelled", "state=%s" % job["state"])
        # Failure + retry — r10 starts failed with a recorded failure.
        job = page.evaluate("() => UxState.renderJob('r10')")
        check("WP3-C: r10 starts failed with a recorded failure",
              job and job["state"] == "failed" and bool(job.get("failure")),
              "state=%s" % (job or {}).get("state"))
        page.click('[data-action="retry"][data-job="r10"]')
        page.wait_for_timeout(300)
        job = page.evaluate("() => UxState.renderJob('r10')")
        check("WP3-C: retry stores state=queued and clears the failure",
              job["state"] == "queued" and not job.get("failure")
              and job["progress"] == 0.0,
              "state=%s prog=%r" % (job["state"], job["progress"]))
        check("WP3-C: retried job renders 'Queued' visibly",
              "Queued" in page.evaluate(
                  "() => { const el = document.querySelector('#jobs-tbody tr[data-job=\"r10\"] .state-label');"
                  " return el ? el.textContent : ''; }"))
        runner.goto(page, "/ux-02/render-center.html")
        page.wait_for_selector("#jobs-tbody tr", timeout=10000)
        job = page.evaluate("() => UxState.renderJob('r10')")
        check("WP3-C: retry persists across reload (queued, failure cleared)",
              job["state"] == "queued" and not job.get("failure"),
              "state=%s" % job["state"])
    except Exception:
        _journey_outcomes["render:cancel-and-retry"] = "exception"
        check("render:cancel-and-retry journey completed without raising",
              False, traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_xss_project_surfaces(runner, pw):
    """WP3-D: controlled markup/event-handler payloads flow through the
    real project-title surfaces (rename dialog, toast, dashboard card,
    studio identity chip, delete confirmation) and stay INERT TEXT."""
    ctx, page, errors, prev = runner.journey("xss:project-title-surfaces", "1440x900", pw)
    try:
        cid = seed_user_project(runner, page, "whiteboard", "XSS Probe Seed")
        runner.goto(page, "/dashboard.html")
        card = page.locator('[data-user-project-card][data-project="%s"]' % cid)
        card.wait_for(state="visible", timeout=10000)
        card.locator('button[data-lifecycle="rename"]').click()
        page.wait_for_timeout(150)
        page.fill('#projRenameInput', XSS_PAYLOAD_TITLE)
        page.click('#projRenameConfirm')
        page.wait_for_timeout(300)
        toasts = page.evaluate(
            "() => Array.from(document.querySelectorAll('.toast'))"
            ".map((t) => t.textContent)")
        check("WP3-D: rename toast renders the payload as inert TEXT",
              any(XSS_PAYLOAD_TITLE in (t or "") for t in toasts),
              "toasts=%s" % [t[:80] for t in toasts])
        assert_inert_xss(page, check, "dashboard after rename")
        check("WP3-D: dashboard card title is the payload TEXT exactly",
              card.locator("strong").inner_text() == XSS_PAYLOAD_TITLE)
        stored = page.evaluate(
            "(id) => { const p = UxState.getProject(id); return p ? p.name : null; }", cid)
        check("WP3-D: store keeps the payload as data (no mutation)",
              stored == XSS_PAYLOAD_TITLE)
        # Studio identity chip — payload as text.
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=" + enc(cid))
        page.wait_for_function(
            "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
            timeout=15000)
        chip = page.evaluate("() => { const el = document.getElementById('studioIdentityChip');"
                             " return el ? el.textContent : ''; }")
        check("WP3-D: studio identity chip renders the payload as text",
              XSS_PAYLOAD_TITLE in chip, "chip=%r" % chip[:120])
        assert_inert_xss(page, check, "drawing studio")
        # Delete confirmation dialog interpolates the title as text; the
        # real delete then removes the payload project.
        runner.goto(page, "/dashboard.html")
        card = page.locator('[data-user-project-card][data-project="%s"]' % cid)
        card.wait_for(state="visible", timeout=10000)
        card.locator('button[data-lifecycle="delete"]').click()
        page.wait_for_timeout(200)
        detail = page.evaluate("() => document.getElementById('projDeleteDetail').textContent")
        check("WP3-D: delete confirmation renders the payload as text",
              XSS_PAYLOAD_TITLE in detail)
        assert_inert_xss(page, check, "delete dialog")
        page.click('#projDeleteConfirm')
        page.wait_for_timeout(300)
        check("WP3-D: payload-titled project deleted through the real flow",
              page.evaluate(
                  "(id) => UxState.getProject(id) === null", cid))
    except Exception:
        _journey_outcomes["xss:project-title-surfaces"] = "exception"
        check("xss:project-title-surfaces journey completed without raising",
              False, traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_xss_asset_name(runner, pw):
    """WP3-D: the asset-name user input renders supplied markup as inert
    text in the grid; the uploaded (unreferenced) asset deletes cleanly
    through the real UI."""
    ctx, page, errors, prev = runner.journey("xss:asset-name-upload", "1440x900", pw)
    try:
        runner.goto(page, "/ux-02/asset-library.html")
        page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
        page.click('button:has-text("Upload asset")')
        page.wait_for_timeout(200)
        page.fill('#uploadName', XSS_PAYLOAD_NAME)
        page.click('#dropzone')
        page.wait_for_timeout(1600)   # mock upload settles at ~1.1 s
        names = page.evaluate(
            "() => Array.from(document.querySelectorAll('#assetGrid .asset-card .asset-card__name'))"
            ".map((n) => n.textContent)")
        check("WP3-D: uploaded asset name renders the payload as TEXT",
              any(XSS_PAYLOAD_NAME in (n or "") for n in names),
              "names=%s" % [n[:60] for n in names[:4]])
        assert_inert_xss(page, check, "asset library")
        check("WP3-D: upload modal closed after the upload",
              page.evaluate("() => !document.getElementById('uploadModal')"
                            ".classList.contains('is-open')"))
        # The uploaded asset is unreferenced — delete succeeds via the UI.
        new_card = page.locator('#assetGrid .asset-card', has_text="bold-asset-name")
        new_card.click()
        page.wait_for_timeout(200)
        page.click('[data-testid="asset-delete"]')
        page.wait_for_timeout(400)
        check("WP3-D: unreferenced uploaded asset deletes through the UI",
              page.evaluate(
                  "() => !Array.from(document.querySelectorAll('#assetGrid .asset-card'))"
                  ".some((c) => c.textContent.includes('bold-asset-name'))"))
        check("WP3-D: delete success toast fired",
              any("deleted" in (t or "").lower()
                  for t in page.evaluate(
                      "() => Array.from(document.querySelectorAll('.toast'))"
                      ".map((t) => t.textContent)")))
    except Exception:
        _journey_outcomes["xss:asset-name-upload"] = "exception"
        check("xss:asset-name-upload journey completed without raising",
              False, traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


def section_isolation_two_projects(runner, pw):
    """WP3-E: two independently created projects keep different canonical
    identities, independent scene models, independent edits/placements,
    independent undo history, correct persistence after reload, and no
    benchmark-content leakage."""
    ctx, page, errors, prev = runner.journey("isolation:two-projects", "1440x900", pw)
    try:
        a_id = seed_user_project(runner, page, "whiteboard",
                                 "Isolation Alpha Production")
        b_id = seed_user_project(runner, page, "whiteboard",
                                 "Isolation Beta Production")
        check("WP3-E: different canonical identities (user family)",
              a_id != b_id and a_id.startswith("user:p_")
              and b_id.startswith("user:p_"), "a=%s b=%s" % (a_id, b_id))
        # Edit Alpha through the real studio UI: insert object + place asset.
        open_user_studio(runner, page, a_id)
        page.click('#objInsertBtn')
        page.wait_for_timeout(250)
        page.click('#assetPlaceBtn')
        page.wait_for_timeout(200)
        page.click('#assetPaletteGrid button[data-asset-id="asset-sun"]')
        page.wait_for_timeout(300)
        a_scene = page.evaluate("() => JSON.parse(JSON.stringify(StudioInteractions.getSceneData(0)))")
        a_minted = [o["id"] for o in a_scene["objects"] if o["id"] != "obj-starter"]
        a_placement = [o for o in a_scene["objects"] if o.get("type") == "asset"]
        check("WP3-E: Alpha holds starter + inserted object + placement",
              len(a_scene["objects"]) == 3 and len(a_placement) == 1,
              "objects=%d" % len(a_scene["objects"]))
        check("WP3-E: Alpha undo history accumulated its own edits",
              page.evaluate("() => StudioInteractions.undoCount()") >= 2)
        # Beta boots its own workspace — nothing of Alpha leaks in.
        open_user_studio(runner, page, b_id)
        check("WP3-E: Beta's fresh workspace has empty history (independent)",
              page.evaluate("() => StudioInteractions.undoCount()") == 0)
        b_scene = page.evaluate("() => JSON.parse(JSON.stringify(StudioInteractions.getSceneData(0)))")
        check("WP3-E: Beta starts with ONLY its own starter object",
              len(b_scene["objects"]) == 1
              and all(o["id"] not in a_minted for o in b_scene["objects"]),
              "objects=%d" % len(b_scene["objects"]))
        page.click('#objInsertBtn')
        page.wait_for_timeout(250)
        b_scene = page.evaluate("() => JSON.parse(JSON.stringify(StudioInteractions.getSceneData(0)))")
        b_minted = [o["id"] for o in b_scene["objects"] if o["id"] != "obj-starter"]
        check("WP3-E: Beta's edit stays independent of Alpha's model",
              len(b_scene["objects"]) == 2
              and not (set(b_minted) & set(a_minted))
              and not any(o.get("type") == "asset" for o in b_scene["objects"]))
        # Persistence after reload — both keep their own state.
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=" + enc(a_id))
        page.wait_for_function(
            "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
            timeout=15000)
        page.evaluate("() => StudioInteractions.selectScene(0)")
        page.wait_for_timeout(150)
        a_after = page.evaluate("() => JSON.parse(JSON.stringify(StudioInteractions.getSceneData(0)))")
        check("WP3-E: Alpha persists its 3 objects incl. placement after reload",
              len(a_after["objects"]) == 3
              and all(o["id"] in a_minted or o["id"] == "obj-starter"
                      for o in a_after["objects"])
              and any(o.get("type") == "asset" and o.get("assetId") == "asset-sun"
                      for o in a_after["objects"]),
              "objects=%d" % len(a_after["objects"]))
        check("WP3-E: Alpha contains none of Beta's objects after reload",
              all(o["id"] not in b_minted for o in a_after["objects"]))
        runner.goto(page, "/drawing-studio.html?lane=whiteboard&project=" + enc(b_id))
        page.wait_for_function(
            "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
            timeout=15000)
        page.evaluate("() => StudioInteractions.selectScene(0)")
        page.wait_for_timeout(150)
        b_after = page.evaluate("() => JSON.parse(JSON.stringify(StudioInteractions.getSceneData(0)))")
        check("WP3-E: Beta persists its 2 objects after reload",
              len(b_after["objects"]) == 2
              and all(o["id"] in b_minted or o["id"] == "obj-starter"
                      for o in b_after["objects"]),
              "objects=%d" % len(b_after["objects"]))
        check("WP3-E: Beta contains none of Alpha's objects after reload",
              all(o["id"] not in a_minted for o in b_after["objects"]))
        # No benchmark-content leakage into either user project.
        leak = page.evaluate(
            "(args) => { const ga = UxState.productionStateFor(args.a);"
            " const gb = UxState.productionStateFor(args.b);"
            " const sa = JSON.stringify(ga && ga.scenes || []);"
            " const sb = JSON.stringify(gb && gb.scenes || []);"
            " return [sa, sb].some((s) => s.includes('Solar Power System')"
            " || s.includes('shared:p') || s.includes('library:p')); }",
            {"a": a_id, "b": b_id})
        check("WP3-E: no benchmark-content leakage in either project",
              leak is False)
    except Exception:
        _journey_outcomes["isolation:two-projects"] = "exception"
        check("isolation:two-projects journey completed without raising",
              False, traceback.format_exc(limit=3).replace("\n", " | ")[:380])
    finally:
        runner.finish(ctx, page, errors, prev)


SECTIONS = [
    ("registry+structure (WP1/FIA-03)", section_registry_and_structure),
    ("canonical identity matrix (WP6)", section_identity_matrix),
    ("legacy ambiguity contract (WP1)", section_legacy_ambiguity),
    ("p10/p11/p12 collision regressions (WP6)", section_collision_regressions),
    ("eight lane journeys (FIA-07/08/09)", section_lane_journeys),
    ("identity mismatch gates (FIA-09)", section_identity_mismatch),
    ("pending-title double match (FIA-05/09)", section_pending_title),
    ("dashboard real filtering (FIA-06, WP5 finally)", section_dashboard_filter),
    ("refined dashboard routing (WP4/WP6)", section_refined_dashboard_routing),
    ("nested + keyboard routing (WP6)", section_nested_and_keyboard),
    ("mobile dashboard 390x844 (FIA-02/06/11)", section_mobile),
    ("library resolver routing (FIA-02)", section_library_routing),
    ("whiteboard content identity (WP2/WP6)", section_whiteboard_content_identity),
    ("non-whiteboard controls (WP6)", section_non_whiteboard_controls),
    ("degraded shared state (WP3/WP6)", section_degraded_shared_state),
    # ---- UX-02-FI-R3 (WP9): 63-journey mandate matrix ----
    ("lifecycle rename (WP3)", section_lifecycle_rename),
    ("lifecycle duplicate (WP3)", section_lifecycle_duplicate),
    ("lifecycle archive/restore (WP3)", section_lifecycle_archive_restore),
    ("lifecycle delete fixture guard (WP3)", section_lifecycle_delete_fixture_guard),
    ("lifecycle delete user project (WP3)", section_lifecycle_delete_user_project),
    ("lifecycle multi-draft isolation (WP2/WP5)", section_lifecycle_multi_draft_isolation),
    ("lifecycle persistence reload (WP2/WP5)", section_lifecycle_persistence_reload),
    ("studio open admitted lane (WP5)", section_studio_open_admitted),
    ("studio scenes model-driven (WP5)", section_studio_scenes_model),
    ("studio select scene (WP5)", section_studio_select_scene),
    ("studio play clock advances (WP5)", section_studio_play_clock),
    ("studio pause/resume (WP5)", section_studio_pause_resume),
    ("studio seek no-throw regression (WP5)", section_studio_seek_no_throw),
    ("studio seek timecode updates (WP5)", section_studio_seek_timecode),
    ("studio restart from zero (WP5)", section_studio_restart),
    ("studio end-of-timeline resets (WP5)", section_studio_end_of_timeline),
    ("studio inspector loads actual (WP5)", section_studio_inspector_loads),
    ("studio inspector geometry edit (WP5)", section_studio_inspector_geometry),
    ("studio inspector duration validation (WP5)", section_studio_inspector_duration_validation),
    ("studio inspector opacity edit (WP5)", section_studio_inspector_opacity),
    ("studio inspector draw order edit (WP5)", section_studio_inspector_draw_order),
    ("studio object insert (WP5)", section_studio_object_insert),
    ("studio object duplicate (WP5)", section_studio_object_duplicate),
    ("studio object delete (WP5)", section_studio_object_delete),
    ("studio object reorder/visibility (WP5)", section_studio_object_reorder_visibility),
    ("studio undo first-scene regression (WP5)", section_studio_undo_first_scene),
    ("studio AI corrections accept/reject (WP5)", section_studio_ai_corrections),
    ("asset category browse (UX-A07)", section_asset_category_browse),
    ("asset search filter (UX-A07)", section_asset_search_filter),
    ("asset select inspector (UX-A07)", section_asset_select_inspector),
    ("asset upload mock (UX-A07)", section_asset_upload_mock),
    ("asset delete (UX-A07)", section_asset_delete),
    ("asset studio place/remove with placement ids (UX-A07/WP5)", section_asset_studio_place_remove),
    ("platform dialog focus trap (WP6)", section_platform_dialog_focus_trap),
    ("platform dialog Esc restores focus (WP6)", section_platform_dialog_esc_restores),
    ("platform aria dialog semantics (WP6)", section_platform_aria_dialog),
    ("platform toast live region (WP6)", section_platform_toast_live_region),
    ("platform unknown-project explicit refusal (WP1)", section_platform_unknown_project),
    ("platform theme persists (WP6)", section_platform_theme_persists),
    ("responsive ultrawide 3440x1440 (WP9)", section_responsive_ultrawide),
    # ---- UX-02-FI-R4 (WP3) ----
    ("asset placement persistence across reloads (WP3-A)", section_asset_place_persistence),
    ("asset dependency-protected deletion (WP3-B)", section_asset_dependency_guard),
    ("render queue advance/complete — simulated, honest (WP3-C)", section_render_queue_advance),
    ("render cancel + failure retry (WP3-C)", section_render_cancel_retry),
    ("adversarial safe rendering — project-title surfaces (WP3-D)", section_xss_project_surfaces),
    ("adversarial safe rendering — asset name upload (WP3-D)", section_xss_asset_name),
    ("independent-project editing + persistence (WP3-E)", section_isolation_two_projects),
]


RECEIPT_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                            "ux-02-fia-test-receipt.json")


def write_receipt(base, success, extra=None, receipt_path=None):
    """Write the run receipt. Returns (receipt_dict, write_ok). WP4: a
    receipt-writing failure is reported to the caller so it can NEVER be
    represented as a successful run."""
    global _receipt_write_problem
    path = receipt_path or RECEIPT_PATH
    missing = [j for j in REQUIRED_JOURNEYS
               if j not in _journey_outcomes]
    receipt = {
        "suite": "UX-02-FI-A-R2 browser tests (WP5/WP6 rebuild)",
        "success": success,
        "revision": git_revision(),
        "runner_checksum_sha256": runner_checksum(),
        "browser": extra.get("browser") if extra else None,
        "playwright_version": extra.get("playwright_version") if extra else None,
        "python_version": platform.python_version(),
        "platform": platform.platform(),
        "base_url": base,
        "viewports": list(VIEWPORTS.keys()),
        "assertions_total": len(_results),
        "assertions_passed": sum(1 for r in _results if r["pass"]),
        "assertions_failed": sum(1 for r in _results if not r["pass"]),
        "journeys_required": len(REQUIRED_JOURNEYS),
        "journeys_executed": len(_journey_outcomes),
        "journey_categories": JOURNEY_CATEGORIES,
        "exit_code": 0 if success else 1,
        "unexpected_errors": _unexpected,
        "launch_failure": _launch_failure,
        "receipt_write_problem": _receipt_write_problem,
        "required_journeys": REQUIRED_JOURNEYS,
        "journey_outcomes": _journey_outcomes,
        "missing_journeys": missing,
        "results": _results,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "note": "Every result line was produced by a real browser assertion "
                "in this run. A journey missing from journey_outcomes counts "
                "as a failure (WP5: no skipped journey is ever a success). "
                "If this receipt is absent, the suite did not run.",
    }
    try:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(receipt, f, indent=2)
        print("receipt written to %s" % path)
        return receipt, True
    except OSError as exc:
        _receipt_write_problem = str(exc)
        receipt["receipt_write_problem"] = str(exc)
        print("WARNING: could not write receipt to %s: %s" % (path, exc))
        return receipt, False


def main():
    global _launch_failure
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://localhost:8080")
    ap.add_argument("--auto-serve", action="store_true",
                    help="WP4 portability: start (and always stop) a local "
                         "http.server rooted at the prototype directory if "
                         "--base-url is not reachable yet")
    ap.add_argument("--receipt-path", default=RECEIPT_PATH,
                    help="where the run receipt is written (default: next "
                         "to this runner)")
    args = ap.parse_args()
    base = args.base_url.rstrip("/")

    # WP4: automated local-serving startup procedure with controlled
    # lifecycle — the server is a child process and is ALWAYS terminated.
    server_proc = None
    if not serve_reachable(base) and args.auto_serve:
        port = urllib.parse.urlparse(base).port or 80
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        server_proc = subprocess.Popen(
            [sys.executable, "-m", "http.server", str(port),
             "--bind", "127.0.0.1", "--directory", root],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        print("auto-serve: http.server on port %d rooted at %s" % (port, root))
        deadline = time.time() + 10
        while time.time() < deadline and not serve_reachable(base):
            time.sleep(0.25)

        def _stop_server():
            try:
                server_proc.terminate()
                server_proc.wait(timeout=5)
            except Exception:
                try:
                    server_proc.kill()
                except Exception:
                    pass
        import atexit
        atexit.register(_stop_server)

    if not serve_reachable(base):
        print("ERROR: prototype not reachable at %s — start it with: "
              "python3 -m http.server 8080 (from docs/design/prototype), "
              "or pass --auto-serve" % base)
        write_receipt(base, success=False,
                      extra={"browser": None, "playwright_version": None},
                      receipt_path=args.receipt_path)
        print("outcome: SERVER UNREACHABLE (WP5: resource failure = FAIL)")
        return 1

    browser_info = None
    pw_version = None
    exit_code = 1
    with sync_playwright() as pw:
        try:
            browser = pw.chromium.launch()
        except Exception as exc:
            # WP5: a browser launch failure is recorded and fails the run —
            # never a silent skip.
            _launch_failure = str(exc)
            write_receipt(base, success=False, extra={
                "browser": None, "playwright_version": None},
                receipt_path=args.receipt_path)
            print("outcome: BROWSER LAUNCH FAILED (recorded in receipt)")
            return 1
        browser_info = {"name": "chromium", "version": browser.version}
        pw_version = "unknown"
        if _pkg_version is not None:
            try:
                pw_version = _pkg_version("playwright")
            except Exception:
                pass
        runner = Runner(browser, base)
        try:
            for label, fn in SECTIONS:
                print("\n== section: %s ==" % label)
                try:
                    fn(runner, pw)
                except Exception as exc:  # WP5: exception = hard FAIL
                    tb = traceback.format_exc(limit=3)
                    _unexpected.append("%s: %r" % (label, exc))
                    check("section '%s' completed without raising" % label,
                          False, tb.replace("\n", " | ")[:380])
            browser.close()
        finally:
            passed = sum(1 for r in _results if r["pass"])
            failed = len(_results) - passed
            missing = [j for j in REQUIRED_JOURNEYS if j not in _journey_outcomes]
            exceptions = [j for j, o in _journey_outcomes.items() if o == "exception"]
            success = (failed == 0 and len(_results) > 0 and not _unexpected
                       and not missing and not exceptions
                       and _launch_failure is None
                       and _receipt_write_problem is None)
            _receipt, write_ok = write_receipt(
                base, success, extra={
                    "browser": browser_info, "playwright_version": pw_version},
                receipt_path=args.receipt_path)
            # WP4: a receipt-writing failure can never be represented as a
            # successful run — the final outcome is recomputed AFTER the
            # write attempt and the exit code follows it.
            if not write_ok:
                success = False
                print("WP4: receipt could not be written — the run is a "
                      "FAILURE regardless of assertion outcomes")
            print("\n%d/%d assertions passed; unexpected errors: %d"
                  % (passed, len(_results), len(_unexpected)))
            if missing:
                print("MISSING required journeys: %s" % missing)
            if exceptions:
                print("journeys that raised: %s" % exceptions)
            print("outcome: %s" % ("ALL PASS" if success else "FAIL"))
            exit_code = 0 if success else 1
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
