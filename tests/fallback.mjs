import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--disable-webgl"],
});
try {
  const p = await b.newPage({
    viewport: { width: 768, height: 970 },
    reducedMotion: "reduce",
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  p.setDefaultTimeout(8000);
  await p.goto("http://127.0.0.1:" + (process.env.SANDBOX_PORT || "5198"));
  await click("Seat preview Demo");
  await click("3D view");
  await p.getByText("3D unavailable.", { exact: false }).waitFor();
  await click("Seat list");
  const first = p.locator(".seat.Available").first();
  await first.focus();
  await p.keyboard.press("Enter");
  assert.equal(await p.locator(".Selected").count(), 1);
  await click("Hold and continue");
  await click("Test failure");
  await p.getByText("Payment failed.", { exact: false }).waitFor();
  await click("Back");
  await click("Menu");
  await click("For Organizers");
  const name = "Test recital " + Date.now();
  await p.getByLabel("artist", { exact: true }).fill(name);
  await click("Save draft");
  const draft = p
    .locator(".page")
    .getByText(name, { exact: true })
    .locator("..");
  await draft.getByText("Submit for review").click();
  await draft.getByText("Publish", { exact: true }).click();
  await draft.getByText("PUBLISHED", { exact: false }).waitFor();
  await click("Menu");
  await click("Explore");
  await p.getByLabel("Choose concert date").selectOption("2026-12-19");
  await p.getByText(name, { exact: true }).click();
  await click("RSVP");
  await click("Confirm free RSVP");
  await p.locator(".pass").getByText(name, { exact: true }).waitFor();
  const token = await p.locator(".pass code").first().textContent();
  await click("Menu");
  await click("For Organizers");
  const option = await p
    .locator("option")
    .filter({ hasText: name })
    .first()
    .getAttribute("value");
  await p.getByLabel("Door assignment").selectOption(option);
  for (const expected of ["Admit", "Already used"]) {
    await p.getByPlaceholder("Manual entry code").fill(token);
    await click("Check in");
    await p.getByText(expected, { exact: false }).first().waitFor();
  }
  await p.once("dialog", (dialog) => dialog.accept());
  await draft.getByText("Cancel event").click();
  await draft.getByText("CANCELLED", { exact: false }).waitFor();
  console.log("No-WebGL keyboard checkout, draft, RSVP and door passed");
} catch (e) {
  await b
    .contexts()[0]
    .pages()[0]
    .screenshot({ path: ".local/fallback-error.png" });
  throw e;
} finally {
  await b.close();
}
