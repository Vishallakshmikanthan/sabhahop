import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { once } from "node:events";
mkdirSync(".local", { recursive: true });
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const p = await b.newPage({ viewport: { width: 1440, height: 932 } });
const url = "http://127.0.0.1:5198";
await p.goto(url);
await p.evaluate(() => document.fonts.ready);
await p.waitForSelector("article");
await p.getByLabel("Choose concert date").selectOption("2026-12-19");
const proc = spawn(
  process.env.FFMPEG || "ffmpeg",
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
    ".local/SabhaHop.mp4",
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
  await wait(1800);
  await p.mouse.move(950, 200, { steps: 20 });
  await click("Explore concerts");
  await wait(1800);
  await p.locator("article .save").nth(2).click();
  await wait(900);
  await p.locator("article .card").nth(2).click();
  await wait(2000);
  await click("Close");
  await p.evaluate(() => scrollTo(0, 0));
  await wait(800);
  await click("My Plan");
  await p.getByLabel("Protect a concert").selectOption({ index: 4 });
  await wait(1100);
  await click("Build my plan");
  await wait(2700);
  await click("Simulate 30-minute delay");
  await wait(4200);
  await click("Explore");
  await wait(1200);
  await click("Seat preview Demo");
  await wait(1200);
  await p.locator('.seat.Available[aria-label^="C"]').nth(3).click();
  await wait(850);
  await click("3D view");
  await wait(2600);
  await click("Next");
  await wait(1000);
  await click("Next");
  await wait(1000);
  await click("Back to map");
  await wait(1100);
  await click("Hold and continue");
  await wait(2300);
  await p.getByText("Simulate payment").click();
  await wait(2800);
  await click("Explore");
  await wait(1400);
  await click("Switch theme");
  await wait(1700);
} finally {
  stop = true;
  await recording;
  await b.close();
  if ((await exit)[0] !== 0) throw Error("Video encoding failed");
}
