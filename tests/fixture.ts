import { readFileSync } from "node:fs";
import { merge } from "../services/importer/academy";
import { plan, request } from "../packages/domain/planner";
const html = readFileSync(".local/academy.html", "utf8");
const a = merge({ events: [] }, html),
  b = merge(a, html);
console.log(b.events.length, JSON.stringify(b).length);
const events = b.events.filter((e) => e.date === "2026-12-26");
const ids = events.slice(2, 4).map((e) => e.id);
for (const delay of [undefined, ids[0]])
  console.log(
    plan(
      events,
      request.parse({
        date: "2026-12-26",
        pin: ids[1],
        previous: ids,
        delay,
        from: 700,
      }),
    ).shows.map((e) => e.artist),
  );
