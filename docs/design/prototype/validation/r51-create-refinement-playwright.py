#!/usr/bin/env python3
# ==========================================================================
# R5.1 companion Playwright test — "Create a production" thumbnail refinement.
#
# Scope (R5.1 assignment §5): a SMALL companion suite that keeps the frozen
# R4 runner (validation/ux-02-fia-browser-tests.py, 71 journeys / 453 checks)
# byte-unchanged while adding focused coverage for the new behavior:
#
#   1. all 8 card-to-file mappings (canonical lane -> supplied WebP)
#   2. all 8 card-to-route mappings (lane-aware Continue routing)
#   3. successful image decoding (832x468) + eager/lazy policy + empty alt
#   4. keyboard navigation + visible focus (WCAG 2.4.7)
#   5. selection semantics (aria-pressed, violet outline, check badge NOT
#      overlapping the thumbnail)
#   6. no duplicate live announcements on selection (toast removed in R5.1)
#   7. reduced motion (hover transition neutralized)
#   8. image-failure resilience (frame keeps 16:9, layout preserved)
#   9. footer clearance (last row + keyboard focus reachable above the sticky
#      Continue bar) and responsive columns at the five governed viewports
#  10. actual screenshots at 390/1024/1440/1920/3440 incl. Whiteboard and 2D
#      selected states + keyboard focus
#
# The governed suite's viewport set is reused: 390x844, 1024x768, 1440x900,
# 1920x1080, 3440x1440.
#
# Usage:
#   python3 validation/r51-create-refinement-playwright.py \
#       [--out validation/evidence/r51] [--revision <sha>] [--base-url URL]
#
# Exit 0 = all checks passed. New receipts are bound to --revision in the
# manifest written next to the screenshots (old manifests stay untouched).
# ==========================================================================

import argparse
import hashlib
import http.server
import json
import os
import socketserver
import sys
import threading


from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # prototype/
VIEWPORTS = [(390, 844), (1024, 768), (1440, 900), (1920, 1080), (3440, 1440)]
LANE_TO_FILE = {
    "classic": "narration.webp",
    "story": "scene-story.webp",
    "whiteboard": "whiteboard.webp",
    "graphics2d": "motion-graphics.webp",
    "character": "character-animation.webp",
    "slides": "keynote-slides.webp",
    "advertisement": "advertisement.webp",
    "podcast": "podcast.webp",
}
LANES = list(LANE_TO_FILE.keys())
EAGER_LANES = {"classic", "story", "whiteboard", "graphics2d"}

_results = []


def check(name, ok, detail=""):
    _results.append((name, bool(ok), detail))
    print(("  PASS  " if ok else "  FAIL  ") + name + ("" if ok else "  -> " + str(detail)[:170]))
    return bool(ok)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def make_server():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=ROOT, **kw)

        def log_message(self, *a):
            pass

    class Srv(socketserver.TCPServer):
        allow_reuse_address = True

    srv = Srv(("127.0.0.1", 0), Quiet)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d/" % srv.server_address[1]


def col_count(page):
    return page.evaluate(
        "() => getComputedStyle(document.getElementById('formatGrid'))"
        ".gridTemplateColumns.split(' ').length")


def run(context_factory, base, out_dir, revision):
    browser = None
    try:
        pass  # placeholder replaced below
    finally:
        pass

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = context_factory(browser, base)
        page = ctx.new_page()
        page.set_default_timeout(15000)

        # ---- 1/3. mappings, decode, alt, loading policy -------------------
        page.goto(base + "create-production.html", wait_until="networkidle")
        cards = page.evaluate(
            "() => [...document.querySelectorAll('.format-card')].map(e => {"
            " const img = e.querySelector('.format-card__thumb-img');"
            " if (!img) return {lane: e.getAttribute('data-lane'), img: null};"
            " const b = img.getBoundingClientRect();"
            " return {lane: e.getAttribute('data-lane'),"
            " src: img.getAttribute('src'), alt: img.getAttribute('alt'),"
            " w: img.getAttribute('width'), h: img.getAttribute('height'),"
            " loading: img.getAttribute('loading'),"
            " decoded: img.complete ? img.naturalWidth + 'x' + img.naturalHeight : 'incomplete',"
            " ratio: b.height ? b.width / b.height : 0}; })")
        check("exactly eight format cards render", len(cards) == 8, len(cards))
        lanes_seen = [c["lane"] for c in cards]
        check("card order matches LANE_ORDER", lanes_seen == LANES, lanes_seen)
        for c in cards:
            lane = c["lane"]
            if not check("%s: thumbnail file mapping" % lane,
                         c.get("src") == "assets/production-previews/" + LANE_TO_FILE[lane],
                         c.get("src")):
                continue
            check("%s: alt is empty (decorative, card label names it)" % lane,
                  c["alt"] == "", c["alt"])
            check("%s: explicit 832x468 dimensions" % lane,
                  c["w"] == "832" and c["h"] == "468", "%sx%s" % (c["w"], c["h"]))
            want = "eager" if lane in EAGER_LANES else "lazy"
            check("%s: loading=%s per above/below-fold policy" % (lane, want), c["loading"] == want, c["loading"])
            check("%s: decodes at 832x468" % lane, c["decoded"] == "832x468", c["decoded"])
            check("%s: frame is 16:9" % lane, abs(c["ratio"] - 16 / 9) < 0.02, round(c["ratio"], 4))

        # ---- 2. routes ------------------------------------------------------
        for lane in LANES:
            page.goto(base + "create-production.html", wait_until="load")
            page.click('.format-card[data-lane="%s"]' % lane)
            page.click("#continueBtn")
            page.wait_for_url(lambda u, ln=lane: ("production-brief.html" if ln == "whiteboard"
                                                  else "lane-overview.html") in u, timeout=15000)
            url = page.url
            want_path = "production-brief.html" if lane == "whiteboard" else "lane-overview.html"
            ok = want_path in url and ("lane=%s" % lane) in url
            check("%s: Continue routes to %s with lane param" % (lane, want_path), ok, url[:120])
            # prevent double navigation: a second Continue press must not change the URL again
            if lane == "whiteboard":
                before = page.url
                page.evaluate("() => { const b = document.getElementById('continueBtn'); if (b) b.click(); }")
                page.wait_for_timeout(350)
                check("whiteboard: repeat Continue press does not re-navigate",
                      page.url == before, "%s -> %s" % (before[:80], page.url[:80]))

        # ---- 4/5/6/7. selection, focus, announcements, reduced motion ------
        page.goto(base + "create-production.html", wait_until="networkidle")
        page.click('.format-card[data-lane="whiteboard"]')
        page.wait_for_timeout(500)  # let the border-color transition settle
        pressed = page.get_attribute('.format-card[data-lane="whiteboard"]', "aria-pressed")
        check("whiteboard: aria-pressed=true after click", pressed == "true", pressed)
        border = page.evaluate(
            "() => getComputedStyle(document.querySelector('.format-card[data-lane=\\'whiteboard\\']')).borderColor")
        check("selected outline is violet (#7568F5)", "rgb(117, 104, 245)" in border, border)
        shadow = page.evaluate(
            "() => getComputedStyle(document.querySelector('.format-card[data-lane=\\'whiteboard\\']')).boxShadow")
        check("selected state carries the violet ring", "rgb(117, 104, 245)" in shadow, shadow[:90])
        badge = page.eval_on_selector(
            '.format-card[data-lane="whiteboard"] .format-card__check',
            "e => { const b = e.getBoundingClientRect(); const t = e.closest('.format-card')"
                  ".querySelector('.format-card__thumb').getBoundingClientRect();"
                  " return {below: b.top >= t.bottom - 2, shown: b.width > 0 && b.height > 0}; }")
        check("checkmark badge renders BELOW the thumbnail (image unobstructed)",
              badge["shown"] and badge["below"], badge)
        page.wait_for_timeout(450)
        toast = page.evaluate("() => document.querySelectorAll('.toast').length")
        check("no duplicate live announcement (toast) on selection", toast == 0, toast)
        page.screenshot(path=os.path.join(out_dir, "create-1440-whiteboard-selected.png"), full_page=True)

        page.goto(base + "create-production.html", wait_until="networkidle")
        page.click('.format-card[data-lane="graphics2d"]')
        page.wait_for_timeout(500)
        pressed = page.get_attribute('.format-card[data-lane="graphics2d"]', "aria-pressed")
        check("2D Motion Graphics: aria-pressed=true after click", pressed == "true", pressed)
        page.screenshot(path=os.path.join(out_dir, "create-1440-2d-selected.png"), full_page=True)

        # keyboard: real Tab focus (focus-visible) + arrows move selection
        page.goto(base + "create-production.html", wait_until="networkidle")
        page.focus("#formatSearch")
        for _ in range(14):
            page.keyboard.press("Tab")
            focused = page.evaluate("() => (document.activeElement.className || '')")
            if "format-card" in focused:
                break
        focused_lane = page.evaluate(
            "() => document.activeElement.getAttribute('data-lane') || ''")
        check("keyboard Tab reaches a format card", focused_lane in LANES, focused_lane)
        outline = page.evaluate(
            "() => { const s = getComputedStyle(document.activeElement);"
            " return s.outlineStyle + ' ' + s.outlineWidth; }")
        check("keyboard focus shows a visible outline", "solid" in outline and "2px" in outline, outline)
        page.keyboard.press("Enter")
        page.wait_for_timeout(120)
        pressed = page.evaluate(
            "() => document.activeElement.getAttribute('aria-pressed')")
        check("keyboard Enter selects the focused card", pressed == "true", pressed)
        first = page.evaluate("() => document.activeElement.getAttribute('data-lane')")
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(120)
        second = page.evaluate("() => document.activeElement.getAttribute('data-lane')")
        check("ArrowRight moves focus+selection to the next card",
              LANES.index(second) == (LANES.index(first) + 1) % 8, "%s -> %s" % (first, second))
        page.screenshot(path=os.path.join(out_dir, "create-1440-focus-visible.png"), full_page=False)

        # reduced motion: hover transition duration collapses to ~0
        rctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        rpage = rctx.new_page()
        rpage.goto(base + "create-production.html", wait_until="networkidle")
        dur = rpage.evaluate(
            "() => getComputedStyle(document.querySelector('.format-card')).transitionDuration")
        check("reduced motion: card transition durations neutralized",
              all(float(d.strip().rstrip('s')) <= 0.02 for d in dur.split(",")), dur)
        rpage.hover('.format-card[data-lane="podcast"]')
        rpage.wait_for_timeout(80)
        shadow_hover = rpage.evaluate(
            "() => getComputedStyle(document.querySelector('.format-card[data-lane=\\'podcast\\']')).boxShadow")
        check("hover effect remains subtle (shadow, no heavy overlay)", "none" not in shadow_hover,
              shadow_hover[:90])
        rctx.close()

        # ---- 8. image failure resilience -----------------------------------
        page.goto(base + "create-production.html", wait_until="load")
        page.route("**/production-previews/narration.webp", lambda route: route.abort())
        page.goto(base + "create-production.html", wait_until="load")
        info = page.evaluate(
            "() => { const cards = [...document.querySelectorAll('.format-card')];"
            " const t = cards[0].querySelector('.format-card__thumb').getBoundingClientRect();"
            " const m = document.querySelector('.main');"
            " return {n: cards.length, ratio: t.width / t.height,"
            " overflow: m.scrollWidth <= m.clientWidth}; }")
        check("image failure: all 8 cards still render", info["n"] == 8, info["n"])
        check("image failure: thumb keeps its 16:9 frame", abs(info["ratio"] - 16 / 9) < 0.02, info["ratio"])
        check("image failure: no horizontal overflow", info["overflow"] is True, info["overflow"])
        page.unroute("**/production-previews/narration.webp")

        # ---- 9/10. viewports: columns, footer clearance, screenshots -------
        for w, h in VIEWPORTS:
            vctx = browser.new_context(viewport={"width": w, "height": h})
            vp = vctx.new_page()
            vp.goto(base + "create-production.html", wait_until="networkidle")
            cols = col_count(vp)
            if w <= 620:
                want_cols = 1
            elif w <= 1280:
                want_cols = (2, 3)
            else:
                want_cols = (4,)
            ok = cols in (want_cols if isinstance(want_cols, tuple) else (want_cols,))
            check("viewport %dx%d: grid columns=%s" % (w, h, cols), ok, "expected %s" % (want_cols,))
            grid_w = vp.evaluate(
                "() => document.getElementById('formatGrid').getBoundingClientRect().width")
            if w >= 3440:
                check("viewport 3440: grid constrained to the content area (<=1280px)",
                      grid_w <= 1280 + 1, grid_w)
            minfont = vp.evaluate(
                "() => { let m = 99; document.querySelectorAll('.page--create *').forEach(e => {"
                " const fs = parseFloat(getComputedStyle(e).fontSize); if (fs > 0) m = Math.min(m, fs); });"
                " return m; }")
            check("viewport %dx%d: minimum rendered font size >= 12px" % (w, h), minfont >= 12, minfont)
            # footer clearance: scroll the app's scroll container (.main — the
            # .app shell is a fixed 100vh grid) to the very bottom; the last
            # row and the sticky Continue bar must both be fully reachable.
            vp.evaluate(
                "() => { const m = document.querySelector('.main'); m.scrollTop = m.scrollHeight; }")
            vp.wait_for_timeout(150)
            clear = vp.evaluate(
                "() => { const last = [...document.querySelectorAll('.format-card')].pop().getBoundingClientRect();"
                " const bar = document.getElementById('actionBar').getBoundingClientRect();"
                " return {lastAboveBar: last.bottom <= bar.top + 1,"
                " barVisible: bar.top < innerHeight && bar.bottom > 0,"
                " noHOverflow: document.querySelector('.main').scrollWidth <= document.querySelector('.main').clientWidth}; }")
            check("viewport %dx%d: last row sits fully above the sticky bar" % (w, h),
                  clear["lastAboveBar"], clear)
            check("viewport %dx%d: Continue bar visible at scroll end" % (w, h), clear["barVisible"], clear)
            check("viewport %dx%d: no horizontal overflow" % (w, h), clear["noHOverflow"], clear)
            # keyboard focus reachable at the bottom of the page
            vp.evaluate(
                "() => [...document.querySelectorAll('.format-card')].pop().focus()")
            vp.keyboard.press("Enter")
            vp.wait_for_timeout(120)
            press = vp.evaluate("() => document.activeElement.getAttribute('aria-pressed')")
            check("viewport %dx%d: last card keyboard-focusable and selectable" % (w, h),
                  press == "true", press)
            vp.screenshot(path=os.path.join(out_dir, "create-%d.png" % w), full_page=True)
            vctx.close()

        # mobile selected state screenshot (Whiteboard at 390)
        mctx = browser.new_context(viewport={"width": 390, "height": 844})
        mp = mctx.new_page()
        mp.goto(base + "create-production.html", wait_until="networkidle")
        mp.click('.format-card[data-lane="whiteboard"]')
        mp.wait_for_timeout(150)
        mp.screenshot(path=os.path.join(out_dir, "create-390-whiteboard-selected.png"), full_page=True)
        mctx.close()

        ctx.close()
        browser.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(ROOT, "validation", "evidence", "r51"))
    ap.add_argument("--revision", default="")
    ap.add_argument("--base-url", default="")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    if args.base_url:
        base = args.base_url
        srv = None
    else:
        srv, base = make_server()

    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            version = b.version
            b.close()
        run(lambda browser, base_url: browser.new_context(viewport={"width": 1440, "height": 900}),
            base, args.out, args.revision)
    finally:
        if srv:
            srv.shutdown()

    passed = sum(1 for _, ok, _ in _results if ok)
    failed = sum(1 for _, ok, _ in _results if not ok)
    print("\nR5.1 companion Playwright test: %d passed, %d failed" % (passed, failed))
    for name, ok, detail in _results:
        if not ok:
            print("  FAILED: %s -> %s" % (name, str(detail)[:200]))

    manifest = {
        "manifest": "UX-02-FI-R5.1 companion Playwright evidence (Create a production thumbnails)",
        "revision": args.revision,
        "browser": {"name": "chromium", "version": version},
        "base_url": base,
        "viewports": ["%dx%d" % v for v in VIEWPORTS],
        "totals": {"checks": len(_results), "passed": passed, "failed": failed},
        "shots": [],
    }
    for f in sorted(os.listdir(args.out)):
        if f.endswith(".png"):
            p = os.path.join(args.out, f)
            manifest["shots"].append({
                "file": f, "sha256": sha256(p), "size": os.path.getsize(p)})
    with open(os.path.join(args.out, "r51-companion-manifest.json"), "w") as fh:
        json.dump(manifest, fh, indent=2)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
