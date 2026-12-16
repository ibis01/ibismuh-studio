#!/usr/bin/env python3
"""
UX-02-FI-A — Eight-lane taxonomy & production routing — browser test suite
==========================================================================

STATUS: ** NOT EXECUTED ** (delivery sandbox has no persistent browser).
This file is delivered as executable, portable code per the assignment
brief. It was NEVER run in the authoring environment — no PASS results are
claimed anywhere. Run it yourself with the exact commands below and record
the receipt.

Exact execution commands
------------------------
    git clone --branch design/ux-01-cinematic-studio \
        https://github.com/ibis01/ibismuh-studio.git
    cd ibismuh-studio/docs/design/prototype
    python3 -m http.server 8080 &          # serve the prototype
    pip install playwright && playwright install chromium
    python3 validation/ux-02-fia-browser-tests.py --base-url http://localhost:8080

Exit code 0 = all 20 assertions PASS; 1 = at least one FAIL.
A JSON receipt is written to validation/ux-02-fia-test-receipt.json.

The 20 mandatory assertions (UX-02-FI-A acceptance)
----------------------------------------------------
 A1  Registry exposes exactly eight canonical lanes in LANE_ORDER order
 A2  Creation page renders exactly eight .format-card elements
 A3  Every card carries a canonical data-lane id (no legacy keys)
 A4  No content-purpose mislabel card titles ("Explainer Video",
     "Tutorial Lesson", "Kinetic Typography")
 A5  Podcast card exists          A6  Advertisement card exists
 A7  Continue button carries NO inline navigation onclick
 A8  Continue with nothing selected: NO navigation, no page error
     (the undefined `e` defect is fixed)
 A9  Whiteboard + Continue -> production-brief.html?lane=whiteboard&project=p_*
 A10 Story + Continue      -> lane-overview.html?lane=story&project=p_*
 A11 Podcast + Continue    -> lane-overview.html?lane=podcast&project=p_*
 A12 Advertisement + Continue -> lane-overview.html?lane=advertisement&project=p_*
 A13 Project ids are unique across two consecutive creations (never
     array-length-derived)
 A14 Pending creation persisted to localStorage (lane + project)
 A15 lane-overview?lane=podcast renders the Podcast identity (registry-driven)
 A16 lane-overview without/with invalid lane renders the safe error state
 A17 lane-overview non-Whiteboard lane shows the deferred (UX-07) note and
     does NOT link into drawing-studio.html
 A18 Keyboard accessibility: Tab to a card + Enter selects it (aria-pressed)
 A19 production-library filterType offers exactly the eight canonical options
 A20 Dashboards use canonical lane keys only: dashboard.html (8 shortcut
     cards), mobile-dashboard.html (8 cards), refined-dashboard.html cards
     carry canonical data-type values (no cinematic/kinetic/tutorial/
     explainer/bare-graphics keys)
"""

import argparse
import json
import sys
import time
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

CANONICAL = ["classic", "story", "whiteboard", "graphics2d",
             "character", "slides", "advertisement", "podcast"]
LEGACY = {"cinematic", "explainer", "tutorial", "kinetic", "graphics"}
MISLABELS = ["Explainer Video", "Tutorial Lesson", "Kinetic Typography"]

results = []


def check(name, ok, detail=""):
    results.append({"name": name, "pass": bool(ok), "detail": detail})
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))
    return bool(ok)


def wait_ready(page, url, timeout=15000):
    page.goto(url, wait_until="domcontentloaded", timeout=timeout)
    page.wait_for_timeout(400)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://localhost:8080")
    args = ap.parse_args()
    base = args.base_url.rstrip("/")

    # Fail fast if the server is not up (clear message, no bogus FAILs).
    try:
        urllib.request.urlopen(base + "/index.html", timeout=5)
    except (urllib.error.URLError, OSError):
        print(f"ERROR: prototype not reachable at {base} — start it with: "
              f"python3 -m http.server 8080  (from docs/design/prototype)")
        sys.exit(1)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        # ---------------- Registry (A1) ----------------
        wait_ready(page, f"{base}/create-production.html")
        lanes = page.evaluate(
            "() => (window.UxState && UxState.laneIds ? UxState.laneIds() : [])")
        check("A1 registry has exactly eight canonical lanes in order",
              lanes == CANONICAL, f"got {lanes}")

        # ---------------- Creation page (A2-A7) ----------------
        cards = page.eval_on_selector_all(
            ".format-card",
            "els => els.map(e => ({lane: e.getAttribute('data-lane'), "
            "name: (e.querySelector('.format-card__title')||{}).textContent}))")
        check("A2 creation page renders exactly eight cards", len(cards) == 8,
              f"got {len(cards)}")
        got = [c["lane"] for c in cards]
        check("A3 every card carries a canonical data-lane (no legacy keys)",
              got == CANONICAL, f"got {got}")
        titles = [ (c["name"] or "").strip() for c in cards ]
        check("A4 no content-purpose mislabel card titles",
              not any(m in t for t in titles for m in MISLABELS), f"titles={titles}")
        check("A5 Podcast card exists", "podcast" in got)
        check("A6 Advertisement card exists", "advertisement" in got)
        inline_nav = page.get_attribute("#continueBtn", "onclick")
        check("A7 continue button has NO inline navigation onclick",
              not inline_nav, f"onclick={inline_nav!r}")

        # ---------------- A8: nothing selected -> no nav, no error ----------------
        errors.clear()
        page.evaluate("() => { localStorage.clear(); }")
        page.reload(wait_until="domcontentloaded"); page.wait_for_timeout(300)
        page.evaluate(
            "() => document.querySelectorAll('.format-card.is-selected')"
            ".forEach(c => c.classList.remove('is-selected'))")
        page.click("#continueBtn")
        page.wait_for_timeout(500)
        check("A8 continue with no selection: no navigation, no page error",
              page.url.rstrip("/").endswith("/create-production.html")
              and not any("e is not defined" in e or "ReferenceError" in e
                          for e in errors),
              f"url={page.url} errors={errors[:2]}")

        # ---------------- A9-A14: lane-aware routing ----------------
        def route_for(lane):
            page.reload(wait_until="domcontentloaded"); page.wait_for_timeout(300)
            page.evaluate(f"""() => {{
                const c = document.querySelector('.format-card[data-lane=\"{lane}\"]');
                if (c) c.click();
            }}""")
            page.wait_for_timeout(150)
            page.click("#continueBtn")
            page.wait_for_timeout(700)
            return page.url

        u = route_for("whiteboard")
        check("A9 whiteboard routes to its dedicated brief",
              "production-brief.html" in u and "lane=whiteboard" in u
              and "project=p_" in u, f"url={u}")
        u = route_for("story")
        check("A10 story routes to lane-overview entry state",
              "lane-overview.html" in u and "lane=story" in u and "project=p_" in u,
              f"url={u}")
        u = route_for("podcast")
        check("A11 podcast routes to lane-overview entry state",
              "lane-overview.html" in u and "lane=podcast" in u, f"url={u}")
        u = route_for("advertisement")
        check("A12 advertisement routes to lane-overview entry state",
              "lane-overview.html" in u and "lane=advertisement" in u, f"url={u}")

        # A13: ids unique across two creations
        page.reload(wait_until="domcontentloaded"); page.wait_for_timeout(300)
        page.evaluate("() => document.querySelector('.format-card[data-lane=\"story\"]').click()")
        page.wait_for_timeout(100); page.click("#continueBtn"); page.wait_for_timeout(500)
        first_url = page.url
        page.goto(f"{base}/create-production.html", wait_until="domcontentloaded")
        page.wait_for_timeout(300)
        page.evaluate("() => document.querySelector('.format-card[data-lane=\"story\"]').click()")
        page.wait_for_timeout(100); page.click("#continueBtn"); page.wait_for_timeout(500)
        second_url = page.url
        import re as _re
        id1 = _re.search(r"project=([^&]+)", first_url)
        id2 = _re.search(r"project=([^&]+)", second_url)
        check("A13 project ids unique across two creations (not length-derived)",
              id1 and id2 and id1.group(1) != id2.group(1)
              and id1.group(1).startswith("p_"),
              f"{id1.group(1) if id1 else None} vs {id2.group(1) if id2 else None}")

        # A14: pending creation persisted
        pending = page.evaluate(
            "() => JSON.parse(localStorage.getItem('ibismuh-ux02-pending-creation')||'null')")
        check("A14 pending creation persisted (lane+project)",
              bool(pending) and pending.get("lane") == "story"
              and str(pending.get("project", "")).startswith("p_"),
              f"pending={pending}")

        # ---------------- lane-overview (A15-A17) ----------------
        wait_ready(page, f"{base}/lane-overview.html?lane=podcast&project=p_test")
        hero = page.text_content(".lane-hero__title") or ""
        check("A15 lane-overview renders the Podcast identity",
              "Podcast" in hero, f"hero={hero!r}")
        wait_ready(page, f"{base}/lane-overview.html?lane=bogus")
        err_hero = page.text_content("#laneHero") or ""
        check("A16 invalid lane renders the safe error state",
              "No production type selected" in err_hero,
              f"hero={err_hero[:60]!r}")
        wait_ready(page, f"{base}/lane-overview.html?lane=story&project=p_test")
        body = page.content()
        links = page.eval_on_selector_all("a", "els => els.map(a => a.getAttribute('href'))")
        check("A17 non-Whiteboard lane shows deferred note, no drawing-studio link",
              ("deferred" in body.lower() or "later milestone" in body)
              and not any(l and "drawing-studio" in l for l in links),
              f"deferred note + hrefs={links[:6]}")

        # ---------------- A18: keyboard accessibility ----------------
        wait_ready(page, f"{base}/create-production.html")
        page.evaluate(
            "() => document.querySelectorAll('.format-card.is-selected')"
            ".forEach(c => c.classList.remove('is-selected'))")
        page.focus(".format-card[data-lane=\"slides\"]")
        page.keyboard.press("Enter")
        page.wait_for_timeout(200)
        pressed = page.get_attribute(".format-card[data-lane=\"slides\"]", "aria-pressed")
        check("A18 keyboard Enter selects a card (aria-pressed=true)",
              pressed == "true", f"aria-pressed={pressed}")

        # ---------------- A19: library filter ----------------
        wait_ready(page, f"{base}/ux-02/production-library.html")
        opts = page.eval_on_selector_all(
            "#filterType option", "els => els.map(o => o.value).filter(v => v)")
        check("A19 library filterType offers exactly the eight canonical options",
              sorted(opts) == sorted(CANONICAL), f"got {opts}")

        # ---------------- A20: dashboards canonical keys ----------------
        wait_ready(page, f"{base}/dashboard.html")
        fmts = page.eval_on_selector_all(
            ".shortcut-card", "els => els.map(e => e.getAttribute('data-format'))")
        ok20 = len(fmts) == 8 and all(f in CANONICAL for f in fmts)
        wait_ready(page, f"{base}/mobile-dashboard.html")
        mfmts = page.eval_on_selector_all(
            ".m-shortcut-card", "els => els.map(e => e.getAttribute('data-format'))")
        ok20 = ok20 and len(mfmts) == 8 and all(f in CANONICAL for f in mfmts)
        wait_ready(page, f"{base}/ux-02/refined-dashboard.html")
        types = page.eval_on_selector_all(
            "#projectGrid .project-card",
            "els => els.map(e => e.getAttribute('data-type'))")
        ok20 = ok20 and len(types) > 0 and all(t in CANONICAL for t in types)
        check("A20 dashboards use canonical lane keys only "
              "(dashboard 8 / mobile 8 / refined cards canonical)",
              ok20, f"dashboard={fmts} mobile={mfmts} refined={types}")

        browser.close()

    passed = sum(1 for r in results if r["pass"])
    total = len(results)
    receipt = {
        "suite": "UX-02-FI-A browser tests",
        "assertions_total": total,
        "assertions_passed": passed,
        "assertions_failed": total - passed,
        "results": results,
        "base_url": base,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "note": "Generated by a real browser run when this file is executed; "
                "the delivery sandbox did NOT execute it (NOT EXECUTED)."
    }
    try:
        with open("validation/ux-02-fia-test-receipt.json", "w", encoding="utf-8") as f:
            json.dump(receipt, f, indent=2)
    except OSError:
        pass
    print(f"\n{passed}/{total} assertions passed")
    sys.exit(0 if passed == total and total == 20 else 1)


if __name__ == "__main__":
    main()
