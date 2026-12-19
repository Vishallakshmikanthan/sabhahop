import { chromium } from "playwright-core";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ reducedMotion: "reduce" });
  p.on("pageerror", console.error);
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
  await p.waitForSelector("article");
  await p.evaluate(() => document.fonts.ready);
  for (const width of [1440, 768, 390]) {
    await p.setViewportSize({ width, height: 950 });
    await p.screenshot({ path: ".local/" + width + ".png" });
    if (
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    )
      throw Error("overflow " + width);
  }
} finally {
  await b.close();
}
