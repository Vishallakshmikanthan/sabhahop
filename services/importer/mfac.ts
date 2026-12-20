import { createHash, randomUUID } from "node:crypto";
import { extractText, getDocumentProxy } from "unpdf";
import { mfac, type Show } from "../../packages/domain/model";
import type { Snapshot } from "./academy";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const utc = (date: string, m: number) =>
  new Date(Date.parse(date + "T00:00:00+05:30") + m * 60000).toISOString();

function inferForm(details: string) {
  if (/bharathanatyam/i.test(details)) return "Bharathanatyam";
  if (/tamil play|drama|presents/i.test(details)) return "Drama";
  if (/upanyasam|harikatha/i.test(details)) return "Upanyasam";
  const paren = details.match(
    /\((Veena|Violin(?:\s+Duet)?|Flute|Carnatic Guitar|Vocal(?:\s+Duet)?|Mandolin|Saxophone|Nagaswaram|Chitravina|Jalatharangam)\)/i,
  );
  if (paren) return paren[1];
  return "Vocal";
}

function extractArtist(details: string) {
  if (/^bharathanatyam/i.test(details)) {
    const m = details.match(
      /^bharathanatyam\s+(?:by\s+)?(.+?)(?:\s+disciples?\s+of|\s*$)/i,
    );
    return clean(m?.[1] || details).slice(0, 120);
  }
  const head = details.split(/\s+[–-]\s+/)[0] || details;
  return clean(head.replace(/\([^)]*\)/g, "")).slice(0, 120);
}

export function parseMfacText(pages: string[], checked: string): Show[] {
  const events: Show[] = [];
  let currentDate = "";
  let prevDay = "";
  let entryTime: { start: number } | null = null;
  let entryLines: string[] = [];

  const flush = () => {
    if (!currentDate || !entryTime || !entryLines.length) {
      entryTime = null;
      entryLines = [];
      return;
    }
    const details = clean(entryLines.join(" "));
    entryTime = null;
    entryLines = [];
    if (!details || /inauguration|conferment of titles/i.test(details)) return;
    const artist = extractArtist(details);
    if (!artist) return;
    const form = inferForm(details);
    const externalKey =
      currentDate +
      "-" +
      entryTimeStartRef +
      "-" +
      artist.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").slice(0, 40);
    const id = "mfac-" + hash(externalKey).slice(0, 24);
    if (events.some((e) => e.id === id)) return;
    events.push({
      id,
      date: currentDate,
      start: entryTimeStartRef,
      end: null,
      artist,
      details,
      form,
      admission: "Unknown",
      venue: "Mylapore Fine Arts Club",
      area: "Mylapore",
      source: mfac,
      checked,
      policy:
        "Published starting time only; end time unconfirmed. Check admission with Mylapore Fine Arts Club.",
    });
  };
  let entryTimeStartRef = 0;

  for (const page of pages) {
    const lines = page
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of lines) {
      if (
        /^THE MYLAPORE FINE ARTS CLUB/i.test(line) ||
        /^45 MUSIRI SUBRAMANIAM/i.test(line) ||
        /^75th YEAR ART FESTIVAL/i.test(line)
      )
        continue;

      const dateMatch = line.match(
        /^(\d{2})\.(\d{2})\.(202[67])\s+(MONDAY|TUESDAY|TUEDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY)/i,
      );
      if (dateMatch) {
        flush();
        const dd = dateMatch[1];
        let mm = dateMatch[2],
          yyyy = dateMatch[3];
        // Publisher typo on page 5: "01.12.2026 FRIDAY" immediately following "31.12.2026 THURSDAY"
        if (dd === "01" && mm === "12" && yyyy === "2026" && prevDay === "2026-12-31") {
          mm = "01";
          yyyy = "2027";
        }
        currentDate = `${yyyy}-${mm}-${dd}`;
        prevDay = currentDate;
        continue;
      }

      const timeMatch = line.match(
        /^(0?[1-9]|1[012])[.:]([0-5]\d)\s*(AM|PM)\s+(.+)$/i,
      );
      if (timeMatch && currentDate) {
        flush();
        const start =
          (Number(timeMatch[1]) % 12) * 60 +
          Number(timeMatch[2]) +
          (/pm/i.test(timeMatch[3]) ? 720 : 0);
        entryTime = { start };
        entryTimeStartRef = start;
        entryLines = [timeMatch[4]];
        continue;
      }

      if (entryTime) entryLines.push(line);
    }
  }
  flush();

  if (!events.length) throw Error("Empty MFAC programme");
  return events.map((e) => ({
    ...e,
    timezone: "Asia/Kolkata",
    startsAt: utc(e.date, e.start),
    endsAt: null,
  })) as Show[];
}

export async function parseMfacPdf(
  bytes: Uint8Array,
  checked = new Date().toISOString(),
) {
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  return parseMfacText(text, checked);
}

export async function syncMfac(
  old: Snapshot,
  save: (s: Snapshot) => Promise<void>,
  run = randomUUID() as string,
) {
  if (process.env.MFAC_ALLOWED !== "yes")
    throw Error("MFAC source import is disabled");
  try {
    const headers: Record<string, string> = {
      "User-Agent": "SabhaHop/1.0 (concert programme)",
    };
    if (old.etag) headers["If-None-Match"] = old.etag;
    if (old.modified) headers["If-Modified-Since"] = old.modified;
    const res = await fetch(mfac, {
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    const checked = new Date().toISOString();
    if (res.status === 304 && old.events.length) {
      const next: Snapshot = {
        ...old,
        checked,
        stale: false,
        run,
        events: old.events.map((e) => ({ ...e, checked })),
      };
      await save(next);
      return { run, count: next.events.length, version: next.version };
    }
    if (!res.ok) throw Error("MFAC PDF unavailable");
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 5_000_000) throw Error("MFAC PDF too large");
    const events = await parseMfacPdf(new Uint8Array(buf), checked);
    const next: Snapshot = {
      events,
      checked,
      stale: false,
      run,
      version: hash(buf.toString("base64")),
      etag: res.headers.get("etag") || "",
      modified: res.headers.get("last-modified") || "",
    };
    if (Buffer.byteLength(JSON.stringify(next)) > 350000)
      throw Error("MFAC snapshot too large");
    await save(next);
    return { run, count: events.length, version: next.version };
  } catch {
    await save({ ...old, run, stale: true });
    throw Error("MFAC import failed. Previous snapshot retained.");
  }
}
