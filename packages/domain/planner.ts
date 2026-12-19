import { z } from "zod";
import type { Show } from "./model";
export const request = z
  .object({
    date: z.iso.date(),
    from: z.int().min(0).max(1440).default(0),
    to: z.int().min(0).max(1440).default(1440),
    pin: z.string().optional(),
    delay: z.string().optional(),
    previous: z.array(z.string()).max(2).default([]),
    interests: z.array(z.string()).max(100).default([]),
    admission: z.string().optional(),
    sandbox: z.boolean().default(false),
  })
  .refine(({ from, to }) => from < to, {
    message: "Choose an end time after the start time",
    path: ["to"],
  });
export type Plan = z.infer<typeof request>;
export function travel(a: Show, b: Show) {
  if (a.venue === b.venue) return 0;
  if (
    [a.area, b.area].every((x) =>
      ["Mylapore", "Alwarpet", "Royapettah"].includes(x),
    )
  )
    return a.area === b.area ? 15 : 25;
  return Infinity;
}
export function plan(events: Show[], p: Plan, now = 0) {
  const eligible = events.filter(
    (e) =>
      e.date === p.date &&
      e.end !== null &&
      (!p.admission || p.admission === e.admission),
  );
  const started = p.previous.filter((id) =>
    eligible.some((e) => e.id === id && e.start <= now),
  );
  const choices = eligible
    .map((e) =>
      e.id === p.delay
        ? {
            ...e,
            start: e.start + (started.includes(e.id) ? 0 : 30),
            end: e.end! + 30,
          }
        : e,
    )
    .filter(
      (e) =>
        e.start >= p.from &&
        e.end! <= p.to &&
        (e.start > now || started.includes(e.id) || !now),
    )
    .sort((a, b) => a.start - b.start);
  const groups = choices.flatMap((a, i) => [
    [a],
    ...choices
      .slice(i + 1)
      .filter((b) => a.end! + travel(a, b) + 15 <= b.start)
      .map((b) => [a, b]),
  ]);
  const valid = groups.filter((g) =>
    [...started, p.pin].every((id) => !id || g.some((e) => e.id === id)),
  );
  const score = (g: Show[]) =>
    g.reduce(
      (v, e) =>
        v +
        Number(p.previous.includes(e.id)) * 100000 +
        Number(p.interests.includes(e.id) || p.interests.includes(e.form)) *
          10000,
      0,
    ) +
    g.length * 1000 -
    (g.length === 2 ? travel(g[0], g[1]) : 0);
  valid.sort(
    (a, b) =>
      score(b) - score(a) ||
      a
        .map((e) => e.id)
        .join()
        .localeCompare(b.map((e) => e.id).join()),
  );
  const shows = valid[0] || [];
  return {
    shows,
    travel: shows.length === 2 ? travel(shows[0], shows[1]) : 0,
    reason:
      !shows.length && started.length
        ? "Staying at the current show conflicts with your plan. Review the pin or window."
        : !shows.length && p.pin
          ? "The pin is unavailable or outside this window. Change the pin or time."
          : !shows.length
            ? "No timed concerts fit this window."
            : shows.length === 1
              ? "Open slot. No second concert fits with the arrival buffer."
              : p.delay && !shows.some((e) => e.id === p.delay)
                ? "The 30-minute delay leaves too little time to arrive." +
                  (p.pin ? " Your pin is protected." : "")
                : "Includes 15 minutes to arrive and take your seat.",
  };
}
