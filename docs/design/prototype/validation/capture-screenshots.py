#!/usr/bin/env python3
"""Capture all UX-02 screenshots required by the assignment.

Outputs:
  /home/z/my-project/download/ibismuh-studio-prototype/screenshots/ux-02-c/
    01-refined-dashboard-1440.png        ... 10-help-1440.png        (10 × 1440×900 dark)
    11-render-center-light-1440.png      (light mode variant)
    12-settings-light-1440.png           (light mode variant)
    13-refined-dashboard-tablet-1024.png (tablet reflow)
    14-refined-dashboard-mobile-390.png  (mobile reflow)
    15-project-overview-ultrawide-3440.png (ultrawide)
    16-render-center-mobile-390.png      (mobile reflow of a data-dense page)
"""
import os
import hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path("/home/z/my-project/download/ibismuh-studio-prototype")
OUT = ROOT / "screenshots" / "ux-02-c"
OUT.mkdir(parents=True, exist_ok=True)

# (page_rel, output_name, viewport_w, viewport_h, theme, wait_selector)
DARK_1440 = [
    ("ux-02/refined-dashboard.html",  "01-refined-dashboard-1440.png",        1440, 900, "dark"),
    ("ux-02/production-library.html", "02-production-library-1440.png",       1440, 900, "dark"),
    ("ux-02/project-overview.html",   "03-project-overview-1440.png",         1440, 900, "dark"),
    ("ux-02/asset-library.html",      "04-asset-library-1440.png",            1440, 900, "dark"),
    ("ux-02/render-center.html",      "05-render-center-1440.png",            1440, 900, "dark"),
    ("ux-02/activity-center.html",    "06-activity-center-1440.png",          1440, 900, "dark"),
    ("ux-02/settings.html",           "07-settings-1440.png",                 1440, 900, "dark"),
    ("ux-02/providers.html",          "08-providers-1440.png",                1440, 900, "dark"),
    ("ux-02/usage-billing.html",      "09-usage-billing-1440.png",            1440, 900, "dark"),
    ("ux-02/help.html",               "10-help-1440.png",                     1440, 900, "dark"),
]
VARIANTS = [
    ("ux-02/render-center.html",      "11-render-center-light-1440.png",      1440, 900, "light"),
    ("ux-02/settings.html",           "12-settings-light-1440.png",           1440, 900, "light"),
    ("ux-02/refined-dashboard.html",  "13-refined-dashboard-tablet-1024.png", 1024, 768, "dark"),
    ("ux-02/refined-dashboard.html",  "14-refined-dashboard-mobile-390.png",  390,  844, "dark"),
    ("ux-02/project-overview.html",   "15-project-overview-ultrawide-3440.png", 3440, 1440, "dark"),
    ("ux-02/render-center.html",      "16-render-center-mobile-390.png",      390,  844, "dark"),
]

def file_url(rel):
    return "file://" + str(ROOT / rel)

def shoot(browser, page_rel, out_name, w, h, theme):
    ctx = browser.new_context(
        viewport={"width": w, "height": h},
        device_scale_factor=1,
    )
    if theme == "light":
        ctx.add_init_script("localStorage.setItem('ibismuh-ux02-theme','light');")
    page = ctx.new_page()
    page.goto(file_url(page_rel), wait_until="domcontentloaded", timeout=20000)
    try:
        page.wait_for_function("() => document.querySelectorAll('[data-lucide]').length === 0", timeout=5000)
    except Exception:
        pass
    try:
        page.evaluate("document.fonts.ready")
    except Exception:
        pass
    page.wait_for_timeout(250)
    out_path = OUT / out_name
    page.screenshot(path=str(out_path), full_page=False)
    ctx.close()
    # compute sha256
    h_ = hashlib.sha256(out_path.read_bytes()).hexdigest()
    size = out_path.stat().st_size
    print(f"  {out_name}  {w}×{h} {theme}  {size:>8} bytes  sha256={h_[:16]}")
    return {"file": out_name, "path": str(out_path), "width": w, "height": h, "theme": theme, "sha256": h_, "size": size}

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])
        print("=== UX-02 dark 1440×900 ===")
        manifest = []
        for page_rel, out, w, h, theme in DARK_1440:
            manifest.append(shoot(browser, page_rel, out, w, h, theme))
        print("\n=== Variants (light / tablet / mobile / ultrawide) ===")
        for page_rel, out, w, h, theme in VARIANTS:
            manifest.append(shoot(browser, page_rel, out, w, h, theme))
        browser.close()
    # write manifest
    import json
    manifest_path = OUT / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2))
    print(f"\nManifest: {manifest_path}")
    print(f"Total screenshots: {len(manifest)}")

if __name__ == "__main__":
    main()
