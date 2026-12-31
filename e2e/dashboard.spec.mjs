import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
test.use({
  launchOptions: { executablePath: process.env.AWAKEN_CHROMIUM },
  reducedMotion: "reduce",
});
const hour = 3600000;
test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((e) => e.message)).toEqual([]);
});
const results = (name, statuses) => ({
  name,
  type: "Health API",
  managed: false,
  rows: statuses.map((status, i) => ({
    name,
    status,
    source: "Scheduled",
    ms: 230 + i * 73,
    at: Date.now() - (statuses.length - i) * hour,
    attempt: 1,
  })),
});
const status = () => ({
  started: Date.now(),
  projects: [
    results("CampDeliver", ["OK", "OK", "OK"]),
    results("Second_project_with_a_long_name", ["OK", "HTTP 503", "HTTP 503"]),
  ],
});
async function open(page, model = status()) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("https://awaken.test/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/status")
      return model.outage ? route.abort() : route.fulfill({ json: model });
    if (path === "/api/manage") {
      const valid =
        route.request().headers().authorization === "Bearer correct";
      return route.fulfill({
        status: valid ? 200 : 401,
        json: valid ? model : { error: "Invalid access key" },
      });
    }
    const file = path === "/" ? "/index.html" : path;
    const contentType = {
      ".html": "text/html",
      ".css": "text/css",
      ".mjs": "application/javascript",
      ".svg": "image/svg+xml",
      ".woff2": "font/woff2",
    }[extname(file)];
    return route.fulfill({
      contentType,
      body: await readFile(new URL("../public" + file, import.meta.url)),
    });
  });
  await page.goto("https://awaken.test/");
  await expect(page.locator("#view")).toHaveAttribute("aria-busy", "false");
  await page.evaluate(() => document.fonts.ready);
  expect(errors).toEqual([]);
  return errors;
}
for (const width of [320, 375, 768, 1024, 1440]) {
  test("all tabs fit at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 810 });
    const errors = await open(page);
    for (const name of ["Overview", "History", "Alerts"]) {
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page.locator("h1")).toHaveText(name);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
    expect(errors).toEqual([]);
  });
}
test("filters, charts, deep links and theme persist", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Success rate" }).click();
  await page.selectOption("#days", "30");
  await expect(page.locator(".bucket")).toHaveCount(30);
  await page.locator("#theme").click();
  await page.locator("button.project").first().click();
  await page.getByText("View project history").click();
  await expect(page.locator(".log")).toHaveCount(3);
  await page.selectOption("#outcome", "bad");
  await expect(page.getByText("No matching checks")).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("h1")).toHaveText("History");
});
test("stale data, recovery, empty history and offline refresh", async ({
  page,
}) => {
  const s = status();
  s.projects.pop();
  s.projects[0].rows.forEach((r) => (r.at -= 12 * hour));
  await open(page, s);
  await expect(page.getByText("Stale")).toBeVisible();
  s.outage = true;
  await page.locator("#refresh").click();
  await expect(page.locator("#notice")).toBeVisible();
  await expect(page.getByText("Showing saved results")).toBeVisible();
  s.outage = false;
  s.projects[0].rows = [];
  await page.locator("#refresh").click();
  await expect(page.getByText("Awaiting first check")).toBeVisible();
  s.projects = status().projects.slice(0, 1);
  await page.locator("#refresh").click();
  await expect(page.getByText("All systems operational")).toBeVisible();
});
test("owner gate rejects the wrong key, unlocks, and locks again", async ({
  page,
}) => {
  await open(page);
  await page.getByText("Add project").click();
  await expect(page.locator("#owner")).toBeFocused();
  await page.fill("#owner", "incorrect");
  await page.getByText("Unlock").click();
  await expect(page.getByText("Invalid access key")).toBeVisible();
  await page.fill("#owner", "correct");
  await page.getByText("Unlock").click();
  await expect(page.locator("#ref")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("Monitor settings").click();
  await page.getByText("Lock owner access").click();
  await page.getByText("Run checks").click();
  await expect(page.locator("#owner")).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "correct",
  );
});
test("first load offline then reconnect, empty portfolio and late scheduler", async ({
  page,
}) => {
  const s = { started: Date.now(), projects: [], outage: true };
  await open(page, s);
  await expect(page.getByText("Dashboard unavailable")).toBeVisible();
  s.outage = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText("No projects yet")).toBeVisible();
  s.projects = status().projects.slice(0, 1);
  s.started -= 13 * hour;
  await page.locator("#refresh").click();
  await expect(page.getByText("Scheduled checks overdue")).toBeVisible();
});
