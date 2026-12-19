import { chromium } from "playwright-core";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { once } from "node:events";
const ffmpeg = process.env.FFMPEG || "ffmpeg";
const encoders = spawnSync(ffmpeg, ["-hide_banner", "-encoders"], {
  encoding: "utf8",
});
if (!encoders.stdout?.includes("libx264 "))
  throw Error("Set FFMPEG to an encoder with libx264 support.");
mkdirSync(".local/review", { recursive: true });
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const p = await b.newPage({ viewport: { width: 1440, height: 932 } });
const url = "http://127.0.0.1:" + (process.env.SANDBOX_PORT || "5198");
// Hold just the initial model until the recorder sees the poster.
let reveal;
const ready = new Promise((resolve) => {
  reveal = resolve;
});
await p.route("**/veena.glb", async (route) => {
  await ready;
  await route.continue();
});
await p.goto(url, { waitUntil: "domcontentloaded" });
await p.evaluate(() => document.fonts.ready);
await p.waitForSelector("article");
await p.getByLabel("Choose concert date").selectOption("2026-12-19");
const proc = spawn(
  ffmpeg,
  [
    "-loglevel",
    "error",
    "-y",
    "-f",
    "image2pipe",
    "-framerate",
    "15",
    "-i",
    "-",
    "-vf",
    "fps=30",
    "-an",
    "-vcodec",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-movflags",
    "+faststart",
    ".local/review/SabhaHop.mp4",
  ],
  { stdio: ["pipe", "inherit", "inherit"] },
);
const exit = once(proc, "exit");
let stop = false;
const recording = (async () => {
  const start = Date.now();
  let i = 0;
  while (!stop) {
    const frame = await p.screenshot({ type: "jpeg", quality: 92 });
    do {
      if (!proc.stdin.write(frame)) await once(proc.stdin, "drain");
      i++;
    } while (i < (15 * (Date.now() - start)) / 1000);
    await p.waitForTimeout(Math.max(1, (1000 * i) / 15 - Date.now() + start));
  }
  proc.stdin.end();
})();
const wait = (ms) => p.waitForTimeout(ms);
const click = (name) =>
  p.getByRole("button", { name, exact: true }).first().click();
p.setDefaultTimeout(7000);
try {
  await wait(350);
  reveal();
  await p.waitForSelector(".hero[data-ready]");
  await wait(1700);
  await p.mouse.move(1130, 260, { steps: 12 });
  await wait(350);
  await click("Explore concerts");
  await wait(1250);
  await p.locator("article .save").nth(2).click();
  await wait(480);
  await p.locator("article .card").nth(2).click();
  await wait(1650);
  await click("Plan this day");
  await p.getByLabel("Protect a concert").selectOption({ index: 4 });
  await click("Build my plan");
  await wait(1800);
  await click("Simulate 30-minute delay");
  await wait(2900);
  await click("Explore");
  await wait(620);
  await click("Seat preview Demo");
  await wait(850);
  const choices = p.locator('.seat.Available[aria-label^="B"]');
  await choices.first().waitFor();
  const centre = p.locator('.seat.Available[aria-label^="B6 "]');
  const chair = (await centre.count()) ? centre : choices.first();
  const seatId = (await chair.getAttribute("aria-label")).split(" ")[0];
  await chair.click();
  await wait(700);
  await click("3D view");
  await p.waitForSelector('.sightline[data-seat="' + seatId + '"]');
  await wait(950);
  await click("Compare seats");
  await wait(2300);
  await click("Back to map");
  await wait(900);
} finally {
  stop = true;
  await recording;
  await b.close();
  if ((await exit)[0] !== 0) throw Error("Video encoding failed");
}
