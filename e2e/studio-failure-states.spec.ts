import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// P2 (external current-main audit) — the /studio failure-state law and the
// whiteboard keyboard loop, driven at the REAL surfaces:
//
//   1. a failed project-LIST fetch must surface a retryable error — never a
//      false "No projects yet" empty state (whose lane grid prompts the user
//      into accidental duplicate creation);
//   2. a failed selected-project fetch must surface a retryable error — never
//      an eternal "loading project…" spinner;
//   3. the retry control actually recovers the workspace once the API answers;
//   4. the whiteboard studio's keyboard loop — the pointer-first canvas's
//      equivalent inspector path: the placement select chooses an instance,
//      arrow keys nudge it, Ctrl/Cmd+Z undoes, Ctrl/Cmd+S saves — exercised
//      keyboard-only at desktop AND a narrow viewport.
//
// Failures are simulated CLIENT-side (page.route interception) so the shared
// dev server this config boots stays healthy for the rest of the battery.
// Cleanup end-state law (studio-preview's pattern): every account deletes
// itself afterAll through its own front door.

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = "fail-state-pass-123";
const TITLE = `Failure probe ${RUN}`;
const accounts: string[] = [];

async function register(request: APIRequestContext, email: string): Promise<string> {
  accounts.push(email);
  const res = await request.post("/api/auth/register", {
    data: { name: "Failure State Probe", email, password: PASSWORD },
  });
  expect(res.status(), "registration must succeed").toBe(201);
  const d = (await res.json()) as { verification?: { url?: string } };
  if (d.verification?.url) {
    const v = await request.get(d.verification.url);
    expect(v.status()).toBeLessThan(300);
  }
  const setCookie = res.headers()["set-cookie"];
  expect(setCookie, "registration must set a session cookie").toBeTruthy();
  const pair = (Array.isArray(setCookie) ? setCookie[0] : setCookie)?.split(";")[0] ?? "";
  expect(pair.startsWith("ibismuh_session=")).toBe(true);
  return pair.slice("ibismuh_session=".length);
}

async function signIn(page: Page, sessionValue: string): Promise<void> {
  await page.context().addCookies([
    { name: "ibismuh_session", value: sessionValue, domain: "localhost", path: "/" },
  ]);
}

function sessionHeader(sessionValue: string): Record<string, string> {
  return { cookie: `ibismuh_session=${sessionValue}` };
}

/** Keep THIS spec's incidental music-picker fetches from consuming the
 *  harness's one-shot music seed (create-types.stubIncidentalMusic's exact
 *  precedent): the workspace tuning grid mounts MusicPickerCard, and an
 *  empty library makes the CLIENT auto-seed — a full ffmpeg synthesis pass
 *  under THIS probe's org that the teardown deletes. This spec does not
 *  test music; the stub keeps the real auto-seed behavior with the specs
 *  that own it (integrity.spec.ts). */
function stubIncidentalMusic(page: Page): Promise<void> {
  return page.route("**/api/music**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tracks: [], settings: null, needsSeed: false }) }),
  ).then(() => undefined);
}

function handAuthoredWhiteboard(title: string) {
  // The S68 shape: validator-clean, library assets ("spark" / "heart-main")
  // placed, empty animation lists (the engine's fill law schedules draws).
  return {
    title,
    width: 1920,
    height: 1080,
    fps: 24,
    hand: { style: "marker", scale: 1 },
    scenes: [
      {
        id: "scene-1",
        narration: "A short keyboard probe beat.",
        background: "#ffffff",
        placements: [
          { assetId: "spark", placement: { x: 760, y: 360, scale: 2, rotateDeg: 0 }, order: 0 },
        ],
        animations: [],
        camera: [{ cx: 960, cy: 540, scale: 1, startMs: 0, durationMs: 0 }],
      },
      {
        id: "scene-2",
        narration: "The second beat closes the probe.",
        background: "#f8f5ee",
        placements: [
          { assetId: "heart-main", placement: { x: 800, y: 340, scale: 2, rotateDeg: 0 }, order: 0 },
        ],
        animations: [],
        camera: [{ cx: 960, cy: 540, scale: 1, startMs: 0, durationMs: 0 }],
      },
    ],
  };
}

test.afterAll(async ({ request }) => {
  for (const email of accounts) {
    const login = await request.post("/api/auth/login", { data: { email, password: PASSWORD } });
    if (!login.ok()) continue; // account never landed — nothing to clean
    const cookie = ((login.headers()["set-cookie"] as string | undefined) ?? "").split(";")[0];
    if (!cookie) continue;
    await request.post("/api/account/delete", {
      headers: { cookie, "Content-Type": "application/json" },
      data: { confirm: "DELETE" },
    });
  }
});

// ---------------------------------------------------------------------------
// 1-3 — the /studio failure states (the P2 priority UX finding)
// ---------------------------------------------------------------------------

test.describe("studio failure states — retryable errors, never false-empty or eternal loading", () => {
  let session = "";
  let projectId = "";

  test.beforeAll(async ({ request }) => {
    session = await register(request, `fail-state-${RUN}@ibismuh.test`);
    const res = await request.post("/api/projects", {
      headers: { ...sessionHeader(session), "Content-Type": "application/json" },
      data: { lane: "classic", title: TITLE, topic: "failure state probe topic" },
    });
    expect(res.status(), "project creation must succeed").toBe(201);
    projectId = ((await res.json()) as { project: { id: string } }).project.id;
    expect(projectId).toBeTruthy();
  });

  test("a failed project-LIST fetch shows a retryable error — never 'No projects yet'", async ({ page }) => {
    await signIn(page, session);
    await page.route("**/api/projects", (route) => {
      if (route.request().method() === "GET") {
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "forced list outage" }),
        });
      }
      return route.continue();
    });
    await page.goto("/studio");

    // THE error state, not the empty state:
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Couldn't load your projects" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry loading your projects" })).toBeVisible();

    // The false-empty guard: the lane grid (the duplicate-creation prompt)
    // must not appear — the failure is not an empty account.
    await expect(page.getByText("No projects yet")).toHaveCount(0);
    await expect(page.getByText("Six lanes, one production workspace")).toHaveCount(0);
  });

  test("a failed selected-project fetch shows a retryable error — never an eternal loading spinner", async ({ page }) => {
    await signIn(page, session);
    await page.route(`**/api/projects/${projectId}`, (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "forced detail outage" }),
      })
    );
    await page.goto("/studio");

    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Couldn't load this project" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry loading this project" })).toBeVisible();

    // Not the eternal "loading project…" the audit called out:
    await expect(page.getByText("loading project…")).toHaveCount(0);
    // Selection preserved + no duplicate-creation prompt:
    await expect(page.getByText("No projects yet")).toHaveCount(0);
    await expect(page.getByText("Six lanes, one production workspace")).toHaveCount(0);
    // The nav rail still names the project — the selection survived.
    await expect(page.getByText(TITLE).first()).toBeVisible();
  });

  test("retry recovers into the workspace once the API answers again", async ({ page }) => {
    await signIn(page, session);
    // Count-based outage: the first TWO detail GETs fail (the initial attempt
    // + the query client's one automatic retry), every later GET passes
    // through — no closure-flag races with when the page fires requests.
    let detailGets = 0;
    await page.route(`**/api/projects/${projectId}`, (route) => {
      if (route.request().method() !== "GET") return route.continue();
      detailGets += 1;
      if (detailGets <= 2) {
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "forced detail outage" }),
        });
      }
      return route.continue();
    });
    await page.goto("/studio");

    await expect(page.getByRole("heading", { name: "Couldn't load this project" })).toBeVisible();

    // The retry is the third GET — it passes through and lands the workspace.
    await page.getByRole("button", { name: "Retry loading this project" }).click();

    // The DETAIL error branch is gone (scoped to its heading — the loaded
    // workspace legitimately carries other live regions) and the tabs render.
    await expect(page.getByRole("heading", { name: "Couldn't load this project" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Couldn't load your projects" })).toHaveCount(0);
    await expect(page.getByLabel("Workspace tabs")).toBeVisible();
    expect(detailGets).toBeGreaterThanOrEqual(3);
  });
});

// ---------------------------------------------------------------------------
// 4 — the whiteboard keyboard loop (the pointer-first canvas's equivalent path)
// ---------------------------------------------------------------------------

test.describe("whiteboard keyboard loop — select, nudge, undo, save from the keyboard", () => {
  let session = "";
  let videoId = "";

  test.beforeAll(async ({ request }) => {
    session = await register(request, `wb-kbd-${RUN}@ibismuh.test`);
    const createRes = await request.post("/api/videos", {
      headers: { ...sessionHeader(session), "Content-Type": "application/json" },
      data: {
        topic: `keyboard probe ${RUN}`,
        niche: "Motivation",
        format: "story",
        renderMode: "whiteboard",
      },
    });
    expect(createRes.status(), "video creation must succeed").toBeLessThan(300);
    videoId = ((await createRes.json()) as { video: { id: string } }).video.id;

    const put = await request.put(`/api/videos/${videoId}/whiteboard`, {
      headers: { ...sessionHeader(session), "Content-Type": "application/json" },
      data: { project: handAuthoredWhiteboard("keyboard probe") },
    });
    expect(put.status(), "the hand-authored board must land").toBeLessThan(300);
  });

  async function openWhiteboardStudio(page: Page): Promise<void> {
    await signIn(page, session);
    await stubIncidentalMusic(page);
    await page.goto(`/#/workspace/${videoId}`);
    // The workspace deep link lands on the Director area for a fresh video.
    // The Whiteboard Studio owns the storyboard area; its editor panels (and
    // the keyboard path under test) render once "Edit board" is toggled.
    // The tab speaks the LANE's language (88a59a50's studioLabel map —
    // story: "Storyboard", whiteboard: "Drawing studio", graphics: "Motion
    // studio"…), so the whiteboard lane's tab is the Drawing studio.
    await page.getByRole("tab", { name: "Drawing studio" }).click();
    await page.getByRole("button", { name: "Edit board" }).click();
    await page.locator("#wb-placement-select").waitFor({ state: "visible", timeout: 30_000 });
  }

  test("keyboard-only select → nudge → undo → save (desktop)", async ({ page }) => {
    await openWhiteboardStudio(page);

    // 1. SELECT — focus the placement select and pick with the keyboard
    //    (ArrowDown moves a closed native select to its first option).
    const select = page.locator("#wb-placement-select");
    await select.focus();
    await page.keyboard.press("ArrowDown");
    await expect(select).toHaveValue(/spark/);

    // 2. FOCUS FOLLOWS SELECTION — the sink (a non-input) takes focus so the
    //    arrows reach the nudge loop.
    const sink = page.getByLabel("Placement keyboard focus");
    await expect(sink).toBeFocused();

    // 3. NUDGE — the inspector's x mirrors the placement: 760 → +10 → 770.
    const xInput = page.getByLabel("Placement x");
    await expect(xInput).toHaveValue("760");
    await page.keyboard.press("ArrowRight");
    await expect(xInput).toHaveValue("770");
    // Shift = the 1 px fine step: 770 → 769.
    await page.keyboard.press("Shift+ArrowLeft");
    await expect(xInput).toHaveValue("769");

    // 4. UNDO — each nudge pushed its own undo step: the first Ctrl/Cmd+Z
    //    reverts the fine nudge (769 → 770), the second reverts the coarse
    //    one (770 → 760, the original doc).
    await page.keyboard.press("Control+z");
    await expect(xInput).toHaveValue("770");
    await page.keyboard.press("Control+z");
    await expect(xInput).toHaveValue("760");

    // 5. SAVE — nudge again, then Ctrl/Cmd+S; the save control settles to
    //    its clean "Saved" label once the PUT lands.
    await page.keyboard.press("ArrowRight");
    await expect(xInput).toHaveValue("770");
    await page.keyboard.press("Control+s");
    await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible({
      timeout: 20_000,
    });
  });

  test("the same keyboard loop works at a narrow viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openWhiteboardStudio(page);

    const select = page.locator("#wb-placement-select");
    await select.focus();
    await page.keyboard.press("ArrowDown");
    await expect(select).toHaveValue(/heart-main|spark/);

    const sink = page.getByLabel("Placement keyboard focus");
    await expect(sink).toBeFocused();

    const yInput = page.getByLabel("Placement y");
    const before = Number(await yInput.inputValue());
    await page.keyboard.press("ArrowDown");
    await expect(yInput).toHaveValue(String(before + 10));
  });
});
