import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 390, height: 850 } });
  p.setDefaultTimeout(8500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 160));
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const visible = (t) => p.getByText(t, { exact: false }).first().waitFor();
  const snap = async (name) => {
    await p.screenshot({ path: ".local/" + name + ".png" });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      name,
    );
  };
  await p.goto("http://127.0.0.1:" + (process.env.SANDBOX_PORT || "5198"));
  await p.getByLabel("Choose concert date").selectOption("2026-12-19");
  await click("Switch theme");
  await snap("light");
  await click("Seat preview Demo");
  await p
    .waitForResponse((r) => r.url().includes("inventory"), { timeout: 1000 })
    .catch(() => {});
  await click("Seat list");
  await p.locator(".seat.Available").first().click();
  await click("3D view");
  await p.waitForSelector(".sightline[data-seat]");
  await p.waitForTimeout(900);
  await snap("hall");
  await click("Next");
  await click("Back to map");
  await snap("seats");
  await click("Hold and continue");
  await click("Test failure");
  await visible("Payment failed");
  await p.getByText("Simulate payment").click();
  await visible("Manual entry code");
  await snap("tickets");
  await click("Explore");
  await p.locator(".rail").first().locator(".card").nth(4).click();
  await click("Buy general admission");
  await p.getByLabel("Places", { exact: true }).selectOption("2");
  await click("Hold and continue");
  await visible("Simulate payment · ₹600");
  await p.getByText("Simulate payment").click();
  await visible("2 places");
  await click("Menu");
  await click("My Plan");
  await p.getByLabel("Protect a concert").selectOption({ index: 4 });
  await click("Build my plan");
  await click("Simulate 30-minute delay");
  await visible("After · simulated");
  await snap("plan");
  await click("Menu");
  await click("For Organizers");
  await visible("New concert");
  await snap("organizer");
  assert.deepEqual(errors, []);
  console.log("Browser journey passed");
} catch (e) {
  await b.contexts()[0].pages()[0].screenshot({ path: ".local/error.png" });
  throw e;
} finally {
  await b.close();
}
