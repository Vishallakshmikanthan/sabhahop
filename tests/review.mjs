import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
const url = "http://127.0.0.1:" + (process.env.SANDBOX_PORT || "5198");
const folder = ".local/review";
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const p = await browser.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.setDefaultTimeout(8000);
const click = (name) =>
  p.getByRole("button", { name, exact: true }).first().click();
async function capture(name) {
  await p.evaluate(() => document.fonts.ready);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    name,
  );
  await p.screenshot({ path: folder + "/" + name + ".png" });
}
try {
  await p.goto(url);
  await p.getByLabel("Choose concert date").selectOption("2026-12-19");
  await p.waitForSelector(".hero[data-ready]");
  await p.waitForTimeout(2000);
  for (const width of [1440, 768, 390]) {
    await p.setViewportSize({ width, height: 950 });
    await p.waitForTimeout(360);
    for (const theme of ["dark", "light"]) {
      if ((await p.locator("html").getAttribute("data-theme")) !== theme)
        await click("Switch theme");
      await capture("explore-" + theme + "-" + width);
      await click("Explore concerts");
      await p.waitForTimeout(850);
      await capture("programme-" + theme + "-" + width);
      await p.locator(".card").first().click();
      await p.waitForSelector(".detail");
      await p.waitForTimeout(500);
      await capture("event-" + theme + "-" + width);
      await click("Plan this day");
      await p.getByLabel("Protect a concert").selectOption({ index: 4 });
      await click("Build my plan");
      await p.waitForSelector(".locked");
      const pin = await p.locator(".locked").boundingBox();
      await click("Simulate 30-minute delay");
      await p.waitForSelector(".replacement");
      await p.waitForTimeout(800);
      const after = await p.locator(".locked").boundingBox();
      assert.equal(
        Math.round(pin.y),
        Math.round(after.y),
        "pinned stop moved at " + width,
      );
      await capture("plan-" + theme + "-" + width);
      await click("Reset simulation");
      await p.getByLabel("From", { exact: true }).fill("13:30");
      await click("Build my plan");
      await click("Simulate 30-minute delay");
      await p.locator(".vacancy").waitFor();
      await click("Try full day");
      await click("Explore");
      await click("Seat preview Demo");
      const seat = p.locator(".seat.Available").first();
      await seat.focus();
      await p.keyboard.press("Enter");
      const id = (
        await p.locator(".Selected").getAttribute("aria-label")
      ).split(" ")[0];
      await capture("seats-" + theme + "-" + width);
      await click("3D view");
      await p.waitForSelector('.sightline[data-seat="' + id + '"]');
      await click("Compare seats");
      await p.getByLabel("Compare with", { exact: true }).selectOption("H12");
      await p.waitForSelector(".sightline[data-seat]");
      await p.waitForTimeout(450);
      await capture("comparison-" + theme + "-" + width);
      const labels = await p
        .locator(".sightline span")
        .evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect().toJSON()),
        );
      assert.equal(labels.length, 2);
      assert.ok(
        Math.hypot(
          labels[0].left - labels[1].left,
          labels[0].top - labels[1].top,
        ) > 100,
        "camera labels overlapping",
      );
      await click("Back to map");
      assert.ok(
        (await p.locator(".Selected").getAttribute("aria-label")).startsWith(
          id + " ",
        ),
      );
      await click("Seat list");
      assert.ok(
        (await p.locator(".Selected").textContent()).includes(id + " "),
      );
      await click("Back");
      await p.waitForSelector(".hero");
      await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await p.waitForTimeout(350);
      console.log(width, theme, "passed");
    }
  }
  await p.setViewportSize({ width: 1440, height: 950 });
  await p.locator(".gallery").scrollIntoViewIfNeeded();
  await p.waitForSelector(".gallery[data-ready]");
  await p.locator(".instrument-name").first().click();
  await p.waitForSelector('.gallery[data-art="veena"][data-ready]');
  await click("Rotate right");
  await p.waitForTimeout(600);
  await capture("gallery");
  await click("Browse Veena concerts");
  await p.getByRole("heading", { name: "Matching concerts" }).waitFor();
  assert.equal(await p.locator("#query").inputValue(), "Veena");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
