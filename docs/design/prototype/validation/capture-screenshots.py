#!/usr/bin/env python3
"""UX-02-FI-R4 WP5 — revision-bound screenshot evidence capturer.

Captures GENUINE screenshots from the ACTUAL implementation (git HEAD of
this checkout) through a real Chromium browser, and writes them plus a
retrievable, hash-verified manifest to validation/evidence/.

Every manifest entry records: exact implementation revision, route,
relevant canonical project identity, actual viewport, browser version,
interaction state, filename, capture timestamp and the SHA-256 of the
binary file. The manifest is verified by
`receipt-integrity-check.py --mode artifacts`.

No mockups, no historical reuse: every image is captured fresh by this
run from this checkout's bytes.

Usage:
  python3 capture-screenshots.py [--base-url http://127.0.0.1:8097]
      [--auto-serve] [--only id1,id2,...]
"""

import argparse
import hashlib
import json
import os
import platform
import subprocess
import sys
import time
import urllib.request

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
EV_DIR = os.path.join(SCRIPT_DIR, "evidence")
SHOTS_DIR = os.path.join(EV_DIR, "screenshots")
PORT_DEFAULT = 8097

from playwright.sync_api import sync_playwright  # noqa: E402


def git_revision():
    out = subprocess.run(["git", "rev-parse", "HEAD"], cwd=SCRIPT_DIR,
                         capture_output=True, text=True, timeout=10)
    if out.returncode == 0 and out.stdout.strip():
        return out.stdout.strip()
    raise SystemExit("ERROR: capture requires a git checkout (revision binding)")


def serve_reachable(base):
    try:
        urllib.request.urlopen(base + "/index.html", timeout=3)
        return True
    except (urllib.error.URLError, OSError):
        return False


def enc(cid):
    import urllib.parse
    return urllib.parse.quote(cid, safe="")


STARTER_SCENE_JS = """[{
  id: 'scene-1', title: 'Scene 1', durationMs: 8000,
  bg: '#0B0D12', accent: '#7568F5',
  objects: [{ id: 'obj-starter', name: 'Starter text', type: 'text', x: 40, y: 120,
              w: 360, h: 48, text: 'Your production starts here', durationMs: 2000,
              drawOrder: 0, visible: true, rotation: 0, opacity: 1 }],
  narration: ''
}]"""


class Evidence:
    def __init__(self, browser, base, revision):
        self.browser = browser
        self.base = base
        self.revision = revision
        self.entries = []

    def ctx(self, w, h):
        c = self.browser.new_context(viewport={"width": w, "height": h})
        c.route("**://fonts.googleapis.com/**", lambda r: r.abort())
        c.route("**://fonts.gstatic.com/**", lambda r: r.abort())
        return c

    def shoot(self, page, shot_id, route, viewport, project, state):
        os.makedirs(SHOTS_DIR, exist_ok=True)
        fname = shot_id + ".png"
        path = os.path.join(SHOTS_DIR, fname)
        page.wait_for_timeout(450)
        page.screenshot(path=path, type="png")
        digest = hashlib.sha256(open(path, "rb").read()).hexdigest()
        self.entries.append({
            "id": shot_id,
            "filename": fname,
            "route": route,
            "viewport": viewport,
            "canonical_project": project or "n/a",
            "browser": "chromium " + self.browser.version,
            "interaction_state": state,
            "revision": self.revision,
            "captured_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            "sha256": digest,
            "bytes": os.path.getsize(path),
        })
        print("captured %-28s %s @%s" % (shot_id, route, viewport))


def seed_project(page, lane, title):
    """Real persisted user project through the authoritative store."""
    page.goto("PLACEHOLDER")  # replaced below
    raise RuntimeError("unused")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://127.0.0.1:%d" % PORT_DEFAULT)
    ap.add_argument("--auto-serve", action="store_true")
    ap.add_argument("--only", default=None,
                    help="comma-separated shot ids to (re)capture")
    args = ap.parse_args()
    base = args.base_url.rstrip("/")
    only = set(args.only.split(",")) if args.only else None

    server = None
    if not serve_reachable(base) and args.auto_serve:
        port = int(base.rsplit(":", 1)[-1])
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        server = subprocess.Popen(
            [sys.executable, "-m", "http.server", str(port),
             "--bind", "127.0.0.1", "--directory", root],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(40):
            if serve_reachable(base):
                break
            time.sleep(0.25)

    import atexit
    if server is not None:
        atexit.register(lambda: (server.terminate(), server.wait(timeout=5)))

    if not serve_reachable(base):
        print("ERROR: prototype not reachable at %s (pass --auto-serve)" % base)
        return 1

    revision = git_revision()
    manifest = {
        "revision": revision,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "python_version": platform.python_version(),
        "platform": platform.platform(),
        "note": ("Every screenshot was captured fresh by this run from the "
                 "actual implementation bytes of revision " + revision +
                 " through real Chromium interactions. Verify with "
                 "receipt-integrity-check.py --mode artifacts."),
        "screenshots": [],
    }

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ev = Evidence(browser, base, revision)
        import urllib.parse

        def goto(ctx, path, w, h):
            page = ctx.new_page()
            page.goto(base + path, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(600)
            return page

        def want(shot_id):
            return only is None or shot_id in only

        # ---- dashboards at the four mandated viewports --------------------
        for shot_id, w, h in [("dash-desktop-1920", 1920, 1080),
                              ("dash-tablet-1024", 1024, 768),
                              ("dash-mobile-390", 390, 844),
                              ("dash-ultrawide-3440", 3440, 1440)]:
            if want(shot_id):
                ctx = ev.ctx(w, h)
                page = goto(ctx, "/dashboard.html", w, h)
                page.wait_for_function(
                    "() => window.UxState && !!document.querySelector('.project-card, [data-user-project-card]')",
                    timeout=15000)
                ev.shoot(page, shot_id, "/dashboard.html", "%dx%d" % (w, h),
                         "benchmark fixtures (read-only)",
                         "dashboard booted from the authoritative store")
                ctx.close()

        # ---- production library / creation / settings ---------------------
        if want("library-production"):
            ctx = ev.ctx(1440, 900)
            page = goto(ctx, "/ux-02/production-library.html", 1440, 900)
            page.wait_for_timeout(500)
            ev.shoot(page, "library-production", "/ux-02/production-library.html",
                     "1440x900", "library fixtures", "production library grid")
            ctx.close()
        if want("project-creation"):
            ctx = ev.ctx(1440, 900)
            page = goto(ctx, "/create-production.html", 1440, 900)
            page.click('.format-card[data-lane="whiteboard"]')
            page.wait_for_timeout(300)
            ev.shoot(page, "project-creation", "/create-production.html",
                     "1440x900", "pending draft",
                     "whiteboard format card selected (aria-pressed=true)")
            ctx.close()
        if want("settings"):
            ctx = ev.ctx(1440, 900)
            page = goto(ctx, "/ux-02/settings.html", 1440, 900)
            page.wait_for_timeout(500)
            ev.shoot(page, "settings", "/ux-02/settings.html", "1440x900",
                     "n/a", "settings page booted")
            ctx.close()

        # ---- dashboard dialogs on a real seeded user project --------------
        ctx = ev.ctx(1440, 900)
        page = goto(ctx, "/dashboard.html", 1440, 900)
        page.wait_for_function(
            "() => window.UxState && typeof UxState.createProject === 'function'",
            timeout=15000)
        cid = page.evaluate(
            """(args) => {
                const r = UxState.createProject({ lane: args.lane, title: args.title });
                if (!r.ok) throw new Error('create failed: ' + r.error);
                UxState.mutateProductionState(r.canonicalId, (st) => {
                    st.scenes = """ + STARTER_SCENE_JS + """;
                });
                return r.canonicalId;
            }""",
            {"lane": "whiteboard", "title": "Evidence Probe Production"})
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(700)
        card = page.locator('[data-user-project-card][data-project="%s"]' % cid)
        if want("rename-dialog"):
            card.wait_for(state="visible", timeout=10000)
            card.locator('button[data-lifecycle="rename"]').click()
            page.wait_for_timeout(400)
            ev.shoot(page, "rename-dialog", "/dashboard.html", "1440x900", cid,
                     "shared-WCAG rename dialog open on the seeded production")
            page.click('[data-close="projRenameModal"]')
            page.wait_for_timeout(250)
        if want("delete-confirmation"):
            card.locator('button[data-lifecycle="delete"]').click()
            page.wait_for_timeout(400)
            ev.shoot(page, "delete-confirmation", "/dashboard.html", "1440x900",
                     cid, "shared-WCAG delete confirmation open (NOT confirmed)")
            page.click('[data-close="projDeleteModal"]')
            page.wait_for_timeout(250)

        # ---- drawing studio states on the same seeded project -------------
        studio_url = ("/drawing-studio.html?lane=whiteboard&project="
                      + enc(cid))
        if want("fresh-workspace"):
            page = goto(ctx, studio_url, 1440, 900)
            page.wait_for_function(
                "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
                timeout=15000)
            ev.shoot(page, "fresh-workspace", studio_url, "1440x900", cid,
                     "fresh project-owned workspace boot (starter scene only)")
        if want("object-inserted"):
            page.click('#objInsertBtn')
            page.wait_for_timeout(400)
            ev.shoot(page, "object-inserted", studio_url, "1440x900", cid,
                     "object inserted through the toolbar (model + canvas)")
        if want("inspector-transform"):
            page.evaluate(
                "() => StudioInteractions.selectObject("
                "StudioInteractions.getSceneData(0).objects[0].id)")
            page.click('button[data-insp-tab="transform"]')
            page.wait_for_timeout(350)
            ev.shoot(page, "inspector-transform", studio_url, "1440x900", cid,
                     "functional transform inspector on the selected object")
        if want("playback-active"):
            page.click('#playBtn')
            page.wait_for_timeout(1200)
            ev.shoot(page, "playback-active", studio_url, "1440x900", cid,
                     "active playback (clock advancing, pause affordance)")
            page.click('#playBtn')  # pause again
            page.wait_for_timeout(200)
        if want("asset-placed"):
            page.click('#assetPlaceBtn')
            page.wait_for_timeout(250)
            page.click('#assetPaletteGrid button[data-asset-id="asset-sun"]')
            page.wait_for_timeout(450)
            ev.shoot(page, "asset-placed", studio_url, "1440x900", cid,
                     "palette asset placed with stable place-* id")
        ctx.close()

        # ---- AI correction review on the solar benchmark ------------------
        if want("drawing-studio") or want("ai-correction-review"):
            ctx = ev.ctx(1440, 900)
            url = ("/drawing-studio.html?lane=whiteboard&project="
                   + enc("library:p01"))
            page = goto(ctx, url, 1440, 900)
            page.wait_for_function(
                "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
                timeout=15000)
            if want("drawing-studio"):
                ev.shoot(page, "drawing-studio", url, "1440x900",
                         "shared:p01",
                         "drawing studio booted on the solar benchmark "
                         "(scene list + canvas + timeline)")
            if want("ai-correction-review"):
                page.click('#aiBtn')
                page.wait_for_timeout(400)
                ev.shoot(page, "ai-correction-review", url, "1440x900",
                         "shared:p01", "AI correction modal open (accept/reject)")
            ctx.close()

        # ---- ambiguous identity safe state --------------------------------
        if want("ambiguous-safe-state"):
            ctx = ev.ctx(1440, 900)
            url = ("/ux-02/project-overview.html?lane=classic&project="
                   + enc("user:p_nope"))
            page = goto(ctx, url, 1440, 900)
            page.wait_for_selector('[data-safe-state="true"]', timeout=10000)
            ev.shoot(page, "ambiguous-safe-state", url, "1440x900",
                     "user:p_nope (unknown)",
                     "explicit unknown-project safe state (no benchmark leak)")
            ctx.close()

        # ---- asset library: accessible dialog + dependency refusal --------
        if want("asset-library-dialog"):
            ctx = ev.ctx(1440, 900)
            page = goto(ctx, "/ux-02/asset-library.html", 1440, 900)
            page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
            page.click('button:has-text("Upload asset")')
            page.wait_for_timeout(400)
            ev.shoot(page, "asset-library-dialog", "/ux-02/asset-library.html",
                     "1440x900", "n/a",
                     "shared-WCAG upload dialog open (focus trap + inert bg)")
            ctx.close()
        if want("dependency-refusal-dialog"):
            ctx = ev.ctx(1440, 900)
            page = goto(ctx, "/dashboard.html", 1440, 900)
            page.wait_for_function(
                "() => window.UxState && typeof UxState.createProject === 'function'",
                timeout=15000)
            cid2 = page.evaluate(
                """(args) => {
                    const r = UxState.createProject({ lane: args.lane, title: args.title });
                    if (!r.ok) throw new Error('create failed: ' + r.error);
                    UxState.mutateProductionState(r.canonicalId, (st) => {
                        st.scenes = """ + STARTER_SCENE_JS + """;
                    });
                    return r.canonicalId;
                }""",
                {"lane": "whiteboard", "title": "Dependency Evidence Production"})
            url = ("/drawing-studio.html?lane=whiteboard&project=" + enc(cid2))
            page = goto(ctx, url, 1440, 900)
            page.wait_for_function(
                "() => window.StudioInteractions && StudioInteractions.sceneCount() > 0",
                timeout=15000)
            page.click('#assetPlaceBtn')
            page.wait_for_timeout(250)
            page.click('#assetPaletteGrid button[data-asset-id="asset-sun"]')
            page.wait_for_timeout(400)
            page = goto(ctx, "/ux-02/asset-library.html", 1440, 900)
            page.wait_for_selector("#assetGrid .asset-card", timeout=10000)
            page.click('#assetGrid .asset-card[data-id="a05"]')
            page.wait_for_timeout(250)
            page.click('[data-testid="asset-delete"]')
            page.wait_for_timeout(500)
            ev.shoot(page, "dependency-refusal-dialog",
                     "/ux-02/asset-library.html", "1440x900", cid2,
                     "dependency-protected deletion refusal naming the "
                     "dependent production")
            ctx.close()

        # ---- render center: base state + one simulated step ---------------
        if want("render-center"):
            ctx = ev.ctx(1440, 900)
            page = goto(ctx, "/ux-02/render-center.html", 1440, 900)
            page.wait_for_selector("#jobs-tbody tr", timeout=10000)
            ev.shoot(page, "render-center", "/ux-02/render-center.html",
                     "1440x900", "fixture render jobs",
                     "render & delivery center booted (visible simulation)")
            ctx.close()
        if want("simulated-queue-step"):
            ctx = ev.ctx(1440, 900)
            page = goto(ctx, "/ux-02/render-center.html", 1440, 900)
            page.wait_for_selector("#jobs-tbody tr", timeout=10000)
            page.click('#simTickBtn')
            page.wait_for_timeout(500)
            ev.shoot(page, "simulated-queue-step", "/ux-02/render-center.html",
                     "1440x900", "fixture render jobs",
                     "after one honest simulated queue step (queued -> rendering)")
            ctx.close()

        # ---- mobile navigation --------------------------------------------
        if want("mobile-navigation"):
            ctx = ev.ctx(390, 844)
            page = goto(ctx, "/mobile-dashboard.html", 390, 844)
            page.wait_for_timeout(700)
            ev.shoot(page, "mobile-navigation", "/mobile-dashboard.html",
                     "390x844", "benchmark fixtures",
                     "mobile dashboard navigation shell")
            ctx.close()

        browser.close()

    manifest["screenshots"] = ev.entries
    os.makedirs(EV_DIR, exist_ok=True)
    mpath = os.path.join(EV_DIR, "manifest.json")
    with open(mpath, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
    print("\nmanifest written: %s (%d screenshots, revision %s)"
          % (mpath, len(ev.entries), revision))
    return 0


if __name__ == "__main__":
    sys.exit(main())
