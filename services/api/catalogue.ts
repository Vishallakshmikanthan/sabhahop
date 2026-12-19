import type { Snapshot } from "../importer/academy";
import { plan, request } from "../../packages/domain/planner";
import { z } from "zod";
export function catalogue(
  method: string,
  path: string,
  params: URLSearchParams,
  body: unknown,
  data: Snapshot,
) {
  const { events, checked, stale, run, version } = data;
  if (method === "GET" && path === "/events") {
    const offset = z.coerce
        .number()
        .int()
        .nonnegative()
        .parse(params.get("offset") || 0),
      limit = z.coerce
        .number()
        .int()
        .min(1)
        .max(500)
        .parse(params.get("limit") || 50);
    const matches = events.filter((e) =>
      (["date", "venue", "admission"] as const).every(
        (k) => !params.get(k) || params.get(k) === e[k],
      ),
    );
    return {
      events: matches.slice(offset, offset + limit),
      total: matches.length,
      checked,
      stale,
      run,
      version,
    };
  }
  if (method === "GET" && /^\/events\/[^/]+$/.test(path))
    return events.find((e) => e.id === path.split("/")[2]);
  if (method === "POST" && ["/plans", "/plans/replan"].includes(path)) {
    const p = request.parse(body);
    const now = new Date(Date.now() + 19800000).toISOString();
    const today = now.slice(0, 10);
    return plan(
      events,
      p,
      p.sandbox || today < p.date
        ? 0
        : today > p.date
          ? 1440
          : Number(now.slice(11, 13)) * 60 + Number(now.slice(14, 16)),
    );
  }
}
