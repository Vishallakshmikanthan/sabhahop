import { type Show, cash, when } from "../../packages/domain/model";
export const facets = ["area", "venue", "form", "admission"] as const;
export type Filters = Partial<Record<(typeof facets)[number], string>>;
export type Feed = "loading" | "error" | "stale" | "ready";
export function programme(
  shows: Show[],
  date: string,
  query: string,
  filters: Filters,
  feed: Feed,
) {
  const text = query.toLowerCase().trim();
  const filtered = !!text || facets.some((k) => filters[k]);
  const matches = shows
    .filter(
      (e) =>
        facets.every((k) => !filters[k] || filters[k] === e[k]) &&
        [e.artist, e.form, e.venue, e.area, e.details]
          .join(" ")
          .toLowerCase()
          .includes(text),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const current = matches.filter((e) => e.date === date);
  const upcoming = matches.filter((e) => e.date > date);
  const next = upcoming[0]?.date ?? matches.at(-1)?.date;
  const status =
    feed === "loading"
      ? "loading"
      : feed === "error" || (feed === "stale" && !shows.length)
        ? "error"
        : feed === "stale"
          ? "stale"
          : !shows.length
            ? "empty"
            : current.length
              ? "ready"
              : filtered
                ? "filtered"
                : "gap";
  return { matches, current, upcoming, next, filtered, status };
}
export function notice(
  status: ReturnType<typeof programme>["status"],
  date: string,
) {
  return {
    loading: "Loading programme…",
    error: "Couldn’t sync the programme. Check your connection and try again.",
    stale: "The last sync failed. Showing the last available programme.",
    empty: "No published programme yet.",
    filtered: "No concerts match your filters on " + when(date) + ".",
    gap: "No concerts listed for " + when(date) + ".",
    ready: "",
  }[status];
}
export function admission(e: Show) {
  if (e.source || !e.mode || e.mode === "Listing")
    return e.admission === "Unknown" ? "Check admission" : e.admission;
  if (e.mode === "RSVP") return "Free RSVP";
  return e.price === undefined
    ? e.admission
    : (e.mode === "Reserved" ? "From " : "") + cash(e.price);
}
export function provenance(e: Show, dev = false) {
  if (e.source) return "Published schedule";
  if (!e.mode || e.mode === "Listing") return "Organizer website";
  if (e.id.startsWith("org-")) return "Book on SabhaHop";
  return dev ? "Book on SabhaHop" : "Demo preview";
}
