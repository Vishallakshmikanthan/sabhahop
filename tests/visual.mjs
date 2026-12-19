import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
mkdirSync(".local", { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ reducedMotion: "reduce" });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(10000);
  if (!process.env.URL)
    await p.route("**/*", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.startsWith("/api"))
        return route.fulfill({ json: { events: [] } });
      return route
        .fulfill({
          path: "apps/web/dist" + (path === "/" ? "/index.html" : path),
        })
        .catch(() => route.abort());
    });
  await p.goto(process.env.URL || "http://localhost:5198");
  await p.getByRole("heading", { name: "Explore concerts" }).waitFor();
  if (process.env.URL) await p.waitForSelector("article");
  await p.evaluate(() => document.fonts.ready);
  for (const width of [1440, 768, 390]) {
    await p.setViewportSize({ width, height: 950 });
    await p.screenshot({ path: ".local/" + width + ".png" });
    if (
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    )
      throw Error("overflow " + width);
  }
  assert.equal(await p.locator(".hero canvas").count(), 0);
  if (!process.env.URL) {
    await p.getByText("No published programme yet.").waitFor();
    await p.getByRole("button", { name: "Seat preview Demo" }).click();
    await p.getByText("Illustrative demo only. Booking is disabled.").waitFor();
    await p.locator(".seat.Preview").first().click();
    assert.equal(await p.locator(".seat.Selected").count(), 1);
    assert.equal(
      await p.getByRole("button", { name: "Hold and continue" }).count(),
      0,
    );
    assert.equal(
      await p.getByRole("button", { name: "Confirm free RSVP" }).count(),
      0,
    );
  }
  await p.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage denied", "SecurityError");
      },
    });
  });
  await p.goto((process.env.URL || "http://localhost:5198") + "/#%zz");
  await p.reload();
  await p.getByRole("heading", { name: "Explore concerts" }).waitFor();
  await p.getByRole("button", { name: "Switch theme" }).click();
  await p.locator('html[data-theme="light"]').waitFor();
  const filters = p.getByRole("button", { name: "Filters", exact: true });
  await filters.click();
  await p.getByLabel("admission", { exact: true }).waitFor();
  await p.keyboard.press("Escape");
  await p.getByLabel("admission", { exact: true }).waitFor({ state: "hidden" });
  assert.equal(await filters.getAttribute("aria-expanded"), "false");
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
