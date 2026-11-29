import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
// Phase 3 (task 3-c) — the responsive shell battery across the three
// playwright.config.ts projects (Desktop 1280×720, Tablet 820×1180, Mobile
// 390×844 + hasTouch). One spec, branched by the LIVE viewport, so every
// width gets the same law:
//
//   1. NO horizontal overflow — document.documentElement.scrollWidth must
//      stay inside the viewport (+5px sub-pixel tolerance, the Stage-7
//      sweep's tolerance)
//   2. the primary nav is REACHABLE — the sidebar's "Main navigation"
//      landmark on desktop (≥1024px, the shell's lg breakpoint); below it
//      the hamburger trigger must open the sheet nav
//   3. (mobile) the sheet's ACTIVE destination carries aria-current="page"
//      — the browser-level verification of the MobileNavContent a11y fix
//      (src/app/page.tsx MobileNavContent vs the desktop sidebar's law)
//
// Lean by design: one shared shell test + one mobile-only aria pin, one
// fresh account per test, self-cleaning afterwards (the mobile-sweep
// convention).

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = "shell-responsive-123";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const accounts: string[] = []; // every email this suite creates — cleaned in afterAll

async function register(request: APIRequestContext): Promise<string> {
  const email = `r3c-${RUN}-${Math.random().toString(36).slice(2, 6)}@ibismuh.test`;
  accounts.push(email);
  const res = await request.post("/api/auth/register", {
    data: { name: "Phase 3 responsive shell", email, password: PASSWORD },
  });
  expect(res.status()).toBe(201);
  const d = (await res.json()) as { verification?: { url?: string } };
  if (d.verification?.url) await request.get(d.verification.url);
  const setCookie = res.headers()["set-cookie"];
  return (Array.isArray(setCookie) ? setCookie[0] : setCookie)?.split(";")[0] ?? "";
}

/** Sign the freshly registered browser in (the AuthGate otherwise shows the
 * register/sign-in form instead of the shell). */
async function signIn(page: Page, cookie: string): Promise<void> {
  // "ibismuh_session=<token>; Path=/; ..." → the bare token (a JWT carries
  // no '=' so the slice-join is lossless even if the format grows params).
  const value = cookie.split(";")[0].split("=").slice(1).join("=");
  await page.context().addCookies([{ name: "ibismuh_session", value, url: BASE }]);
}

/** The end-state law: the suite deletes every account it created through
 *  the account's own front door (login → POST /api/account/delete). */
async function deleteAccount(request: APIRequestContext, email: string): Promise<void> {
  const login = await request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  if (!login.ok()) return; // account never landed — nothing to clean
  const cookie = ((login.headers()["set-cookie"] as string | undefined) ?? "").split(";")[0];
  if (!cookie) return;
  await request.post("/api/account/delete", {
    headers: { cookie, "Content-Type": "application/json" },
    data: { confirm: "DELETE" },
  });
}

test.describe("Phase 3 — responsive shell (three widths)", () => {
  test.afterAll(async ({ request }) => {
    for (const email of accounts) await deleteAccount(request, email);
  });

  test("shell renders without horizontal overflow and the primary nav is reachable", async ({ page, request }) => {
    await signIn(page, await register(request));
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    const width = viewport ? viewport.width : 0;

    // Law 1 — no horizontal overflow at THIS project's width.
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(width + 5);

    // Law 2 — the primary nav is reachable. One shell, two mechanisms:
    // the desktop sidebar IS the nav above the lg breakpoint; below it the
    // hamburger must open the sheet nav (the sheet's content unmounts when
    // closed and the hidden aside is display:none, so the "Main navigation"
    // landmark resolves to exactly the reachable surface at every width).
    const trigger = page.getByRole("button", { name: "Open navigation menu" });
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    if (width >= 1024) {
      await expect(nav).toBeVisible();
      await expect(trigger).toBeHidden(); // the sheet mechanism stays out of the desktop shell
    } else {
      await expect(trigger).toBeVisible();
      await trigger.click();
      await expect(nav).toBeVisible();
    }
  });

  test("(mobile) hamburger sheet nav opens with the active destination carrying aria-current", async ({ page, request }) => {
    const viewport = page.viewportSize();
    const width = viewport ? viewport.width : 0;
    test.skip(width >= 1024, "mobile/tablet-only: the sheet nav replaces the desktop sidebar");

    await signIn(page, await register(request));
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const trigger = page.getByRole("button", { name: "Open navigation menu" });
    await expect(trigger).toBeVisible();
    await trigger.click();

    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await expect(nav).toBeVisible();

    // The a11y fix under test: exactly ONE destination announces itself as
    // the current page, it is visible, focusable (the shared .tf-focusable
    // class is in its class list) and has a real label.
    const current = nav.locator('button[aria-current="page"]');
    await expect(current).toHaveCount(1);
    await expect(current).toBeVisible();
    const className = await current.getAttribute("class");
    expect(className ?? "").toContain("tf-focusable");
    const label = ((await current.textContent()) ?? "").trim();
    expect(label.length).toBeGreaterThan(0);
  });
});
