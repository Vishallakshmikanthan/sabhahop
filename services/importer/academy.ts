import { load } from "cheerio";
import { createHash, randomUUID } from "node:crypto";
import { academy, dates, type Show } from "../../packages/domain/model";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const clean = (s: string) => s.trim().replace(/\s+/g, " ");
const utc = (date: string, m: number) =>
  new Date(Date.parse(date + "T00:00:00+05:30") + m * 60000).toISOString();
export function parse(html: string, checked: string) {
  const $ = load(html),
    events: Show[] = [];
  let date = "";
  const seen = new Set<string>();
  $("h3,table.custom-table-awards").each((_, node) => {
    const el = $(node);
    if (el.is("h3")) {
      const m = clean(el.text()).match(
        /(Dec|Jan) (\d+)(?:st|nd|th|rd)?, (202[67])/,
      );
      date = m
        ? m[3] +
          "-" +
          (m[1] === "Dec" ? "12" : "01") +
          "-" +
          m[2].padStart(2, "0")
        : "";
      return;
    }
    if (!dates.includes(date) || seen.has(date))
      throw Error("Unexpected programme date");
    seen.add(date);
    const rows = el.find("tbody tr");
    if (!rows.length) throw Error("Empty day");
    rows.each((_, row) => {
      const cols = $(row).find("td"),
        raw = clean(cols.eq(0).text()),
        details = clean(cols.eq(1).text());
      if (cols.length !== 2 || !details) throw Error("Invalid concert row");
      const m = raw.match(
        /^(0?[1-9]|1[012])[.:]([0-5]\d)\s*(AM|PM)(?:\s*to\s*(0?[1-9]|1[012])[.:]([0-5]\d)\s*(AM|PM))?\s*(?:\((Non-ticketed|Ticketed)\))?$/i,
      );
      if (!m) throw Error("Unrecognized programme time: " + raw);
      const minutes = (i: number) =>
        (Number(m[i]) % 12) * 60 +
        Number(m[i + 1]) +
        (/pm/i.test(m[i + 2]) ? 720 : 0);
      const start = minutes(1),
        end = m[4] ? minutes(4) : null;
      if (end !== null && end <= start) throw Error("Invalid range");
      if (/inauguration|awards? ceremony/i.test(details)) return;
      const artist = details.split("(")[0].trim(),
        form = details.match(/\(([^)]+)\)/)?.[1] || "Concert";
      const externalKey =
        date + "-" + artist.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
      const id = "ma-" + hash(externalKey).slice(0, 24);
      if (!artist || events.some((e) => e.id === id))
        throw Error("Duplicate or ambiguous source identity");
      const admission = m[7] || "Unknown";
      const event = {
        id,
        externalKey,
        date,
        start,
        end,
        artist,
        details,
        form,
        admission,
        venue: "The Music Academy",
        area: "Royapettah",
        source: academy,
        checked,
        timezone: "Asia/Kolkata",
        startsAt: utc(date, start),
        endsAt: end ? utc(date, end) : null,
        policy:
          admission === "Ticketed" && [960, 1125].includes(start)
            ? "The Academy lists one ticket for both evening concerts. Check terms with the organizer."
            : "",
      };
      events.push(event);
    });
  });
  if (!events.length) throw Error("Empty programme");
  return events;
}
export type Snapshot = {
  version?: string;
  events: Show[];
  checked?: string;
  stale?: boolean;
  etag?: string;
  modified?: string;
  run?: string;
};
export function merge(
  old: Snapshot,
  html: string,
  checked = new Date().toISOString(),
): Snapshot {
  const events = parse(html, checked);
  if (
    dates.some((d) => !events.some((e) => e.date === d)) ||
    old.events.some((a) => !events.some((b) => b.id === a.id))
  )
    throw Error("Missing day or listing requires review");
  return { events, checked, version: hash(html) };
}
async function download(old: Snapshot) {
  const headers: Record<string, string> = {
    "User-Agent": "SabhaHop/1.0 (concert programme)",
  };
  if (old.etag) headers["If-None-Match"] = old.etag;
  if (old.modified) headers["If-Modified-Since"] = old.modified;
  for (let n = 0; n < 3; n++) {
    const res = await fetch(academy, {
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (!res || res.status >= 500) {
      await res?.body?.cancel();
      if (n < 2) await new Promise((r) => setTimeout(r, 500 * 2 ** n));
      continue;
    }
    const checked = new Date().toISOString();
    if (res.status === 304 && old.events.length)
      return {
        ...old,
        checked,
        stale: false,
        events: old.events.map((e) => ({ ...e, checked })),
      };
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      throw Error("Publisher unavailable");
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += c.length;
      if (size > 2000000) throw Error("Programme too large");
      chunks.push(Buffer.from(c));
    }
    return {
      ...merge(old, Buffer.concat(chunks).toString(), checked),
      etag: res.headers.get("etag") || "",
      modified: res.headers.get("last-modified") || "",
    };
  }
  throw Error("Publisher timed out");
}
export async function sync(
  old: Snapshot,
  save: (s: Snapshot) => Promise<void>,
  run = randomUUID() as string,
) {
  if (process.env.ACADEMY_ALLOWED !== "yes")
    throw Error("Record source permission before enabling import");
  let next: Snapshot;
  try {
    next = await download(old);
    if (Buffer.byteLength(JSON.stringify(next)) > 350000)
      throw Error("Review size");
  } catch {
    await save({ ...old, run, stale: true });
    throw Error("Import failed. Previous catalogue retained for review.");
  }
  await save({ ...next, run });
  return { run, count: next.events.length, version: next.version };
}
