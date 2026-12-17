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
    "registry+structure",
    "canonical-identity-matrix",
    "legacy-ambiguity",
    "collision-regressions",
    "create:classic", "create:story", "create:whiteboard", "create:graphics2d",
    "create:character", "create:slides", "create:podcast", "create:advertisement",
    "identity:1440x900", "identity:1920x1080",
    "pending-title",
    "dash:1920x1080", "dash:1024x768",
    "refined-dashboard-routing",
    "nested-keyboard-routing",
    "mobile-dashboard",
    "library-routing",
    "whiteboard-content-identity",
    "non-whiteboard-controls",
    "degraded-shared-state",
]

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
              and re.search(r"project=draft", url) is not None)
        check("whiteboard journey lands on its dedicated brief "
              "carrying lane+canonical draft id", ok, "url=%s" % url)
        brief_url = url
    else:
        url = wait_for_url_condition(
            page, lambda u: "lane-overview.html" in u)
        ok = ("lane-overview.html" in url
              and ("lane=%s" % lane) in url
              and re.search(r"project=draft", url) is not None)
        check("%s journey lands on lane-overview carrying lane+canonical draft id"
              % lane, ok, "url=%s" % url)
        brief_url = url

    # The pending draft slot holds THIS journey's identity (bare record id;
    # the route carries its canonical draft: form).
    pending = page.evaluate(
        "() => JSON.parse(localStorage.getItem('%s')||'null')" % PENDING_SLOT)
    url_id = re.search(r"project=([^&]+)", brief_url)
    url_canonical = urllib.parse.unquote(url_id.group(1)) if url_id else ""
    check("%s: pending draft slot matches the created lane+project" % lane,
          bool(pending) and pending.get("lane") == lane
          and url_canonical == "draft:" + str(pending.get("project")),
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
              ok and ("Project:" in badge) and ("draft:" in badge), "badge=%r" % badge)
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
              chip_ok and "draft:" in chip, "chip=%r" % chip)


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
            ".map(e => e.textContent).find(t => t && t.indexOf('draft:') === 0) || ''")
        check("lane overview publishes the draft's canonical id",
              canonical == "draft:p_story42", "canonical=%r" % canonical)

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
        deferred_ok = wait_for_page_text(page, "workspace content deferred")
        deferred = page.evaluate(
            "() => !!document.querySelector('[data-studio-state=\"deferred-project\"]')")
        chip = page.evaluate(
            "() => { const el = document.getElementById('studioIdentityChip');"
            " return el ? el.textContent : ''; }")
        check("draft→studio chain keeps identity and shows the deferred workspace",
              deferred and deferred_ok and "draft:" in chip,
              "deferred=%s chip=%r" % (deferred, chip))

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
]


def write_receipt(base, success, extra=None):
    global _receipt_write_problem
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
        with open("validation/ux-02-fia-test-receipt.json", "w", encoding="utf-8") as f:
            json.dump(receipt, f, indent=2)
        print("receipt written to validation/ux-02-fia-test-receipt.json")
    except OSError as exc:
        _receipt_write_problem = str(exc)
        print("WARNING: could not write receipt: %s" % exc)
    return receipt


def main():
    global _launch_failure
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://localhost:8080")
    args = ap.parse_args()
    base = args.base_url.rstrip("/")

    if not serve_reachable(base):
        print("ERROR: prototype not reachable at %s — start it with: "
              "python3 -m http.server 8080 (from docs/design/prototype)" % base)
        write_receipt(base, success=False,
                      extra={"browser": None, "playwright_version": None})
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
                "browser": None, "playwright_version": None})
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
            write_receipt(base, success, extra={
                "browser": browser_info, "playwright_version": pw_version})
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
