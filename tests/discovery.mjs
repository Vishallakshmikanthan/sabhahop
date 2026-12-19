import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const url = "http://127.0.0.1:" + (process.env.SANDBOX_PORT || "5198");
const p = await browser.newPage({
  reducedMotion: "reduce",
  viewport: { width: 1440, height: 925 },
});
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.setDefaultTimeout(5500);
const button = (name) => p.getByRole("button", { name, exact: true });
const click = (name) => button(name).first().click();
const date = p.getByLabel("Choose concert date");
try {
  await p.goto(url);
  await date.selectOption("2026-12-31");
  await click("Explore concerts");
  await click("Filters");
  await p.getByLabel("venue", { exact: true }).selectOption("Lotus Sabha");
  await click("Apply filters");
  const card = p.locator(".track .card").first();
  await card.focus();
  const y = await p.evaluate(() => scrollY);
  assert.ok(y > 0);
  await p.keyboard.press("Enter");
  await p.locator(".detail").waitFor();
  await p.goBack();
  await card.waitFor();
  assert.equal(await date.inputValue(), "2026-12-31");
  assert.equal(await p.evaluate(() => scrollY), y);
  assert.equal(
    await card.evaluate((el) => document.activeElement === el),
    true,
  );
  assert.ok(await p.locator(".chips").getByText("Lotus Sabha").isVisible());
  await p.locator(".quick").first().click();
  await p.getByRole("dialog", { name: "Quick look" }).waitFor();
  await p.keyboard.press("Escape");
  await click("Clear filters");
  await p.locator("#query").fill("missing artist");
  await p.getByText(/No concerts match/).waitFor();
  assert.equal(await p.locator(".notice").count(), 1);
  await click("Clear search");
  await click("Demo programme");
  await p.getByText("No published programme yet.").waitFor();
  assert.equal(await p.locator(".notice").count(), 1);
  assert.equal(await p.locator("article").count(), 0);
  // Use controlled responses only in this browser context. No listings are published.
  const fixture = {
    id: "ma-qa",
    date: "2027-01-01",
    artist: "Test fixture",
    start: 660,
    end: 720,
    area: "Chennai",
    venue: "Test venue",
    form: "Veena",
    admission: "Ticketed",
    source: "https://example.org/",
    checked: "2026-12-18T09:31:00Z",
  };
  let payload, release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await p.route("**/api/events?*", async (route) => {
    await gate;
    return payload
      ? route.fulfill({ json: payload })
      : route.fulfill({ status: 503, json: { error: "Sync failed" } });
  });
  await click("Retry");
  await p.getByText("Loading programme…").waitFor();
  assert.equal(await p.locator(".notice").count(), 1);
  release();
  await p.getByText(/Couldn’t sync/).waitFor();
  assert.equal(await p.locator(".notice").count(), 1);
  payload = { events: [fixture], stale: true };
  await click("Retry");
  await p.getByText(/last sync failed/).waitFor();
  assert.equal(await p.locator(".notice").count(), 1);
  payload.stale = false;
  await click("Retry");
  await p.getByText(/No concerts listed/).waitFor();
  await click("Show Fri, 1 Jan");
  assert.equal(await date.inputValue(), fixture.date);
  await p.locator(".card").first().click();
  await p.getByText(/Last checked/).waitFor();
  assert.equal(
    await p
      .getByRole("link", { name: "Organizer website" })
      .getAttribute("href"),
    fixture.source,
  );
  assert.equal(await button("Select seats").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Catalogue states, verified date recovery, drawer, filters, Back, source and offer checks passed",
  );
} finally {
  await browser.close();
}
