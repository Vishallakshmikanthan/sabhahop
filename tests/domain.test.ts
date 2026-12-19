import test from "node:test";
import assert from "node:assert/strict";
import {
  parse,
  merge,
  sync,
  type Snapshot,
} from "../services/importer/academy";
import { plan, request } from "../packages/domain/planner";
import { catalogue } from "../services/api/catalogue";
import { dates, when } from "../packages/domain/model";
function enableTestImport(t: import("node:test").TestContext) {
  const previous = process.env.ACADEMY_ALLOWED;
  process.env.ACADEMY_ALLOWED = "yes";
  t.after(() => {
    if (previous === undefined) delete process.env.ACADEMY_ALLOWED;
    else process.env.ACADEMY_ALLOWED = previous;
  });
}
const row = (at = "01:30 PM to 03:30 PM") =>
  "<tr><td>" + at + " (Non-ticketed)</td><td>Duo (Vocal)</td></tr>";
const html = (r = row()) =>
  dates
    .map(
      (d) =>
        "<h3>" +
        when(d, { month: "short" }) +
        " " +
        Number(d.slice(-2)) +
        ", " +
        d.slice(0, 4) +
        '</h3><table class="custom-table-awards"><tbody>' +
        r +
        "</tbody></table>",
    )
    .join("");
const a = merge({ events: [] }, html());
test("Stable import, UTC, pagination, no source commerce", () => {
  const b = merge(a, html(row("01:35 PM to 03:30 PM")));
  assert.deepEqual(
    a.events.map((e) => e.id),
    b.events.map((e) => e.id),
  );
  assert.equal((a.events[0] as any).startsAt, "2026-12-15T08:00:00.000Z");
  assert.equal(a.events[0].mode, undefined);
  assert.deepEqual(
    (
      catalogue(
        "GET",
        "/events",
        new URLSearchParams("offset=3&limit=2"),
        {},
        a,
      ) as Snapshot
    ).events,
    a.events.slice(3, 5),
  );
});
test("Reject partial, malformed and duplicate programmes", () => {
  for (const body of [
    "",
    html(row() + row()),
    html(row("nonsense")),
    html().replace("Dec 15", "xxx"),
  ])
    assert.throws(() => merge(a, body));
});
test("Failed parse preserves last snapshot and marks stale", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("bad"));
  enableTestImport(t);
  let next = a;
  await assert.rejects(
    sync(a, async (s) => {
      next = s;
    }),
  );
  assert.equal(next.stale, true);
  assert.deepEqual(next.events, a.events);
});
const base = a.events[0],
  shows = [
    { ...base, id: "early", start: 705, end: 795 },
    { ...base, id: "duo" },
    { ...base, id: "pin", start: 960, end: 1110 },
    { ...parse(html(row("03:00 PM")), "")[0], id: "unknown" },
  ];
const opts = request.parse({
  date: base.date,
  pin: "pin",
  previous: ["duo", "pin"],
});
test("Delay retains pin, excludes unknown end, respects exact buffer and current show", () => {
  const delayed = { ...opts, delay: "duo" };
  assert.deepEqual(
    plan(shows, opts).shows.map((e) => e.id),
    ["duo", "pin"],
  );
  assert.deepEqual(
    plan(shows, delayed).shows.map((e) => e.id),
    ["early", "pin"],
  );
  assert.equal(plan(shows.slice(1), delayed).shows.length, 1);
  assert.equal(plan(shows, { ...opts, to: 1109 }).shows.length, 0);
  assert.equal(plan(shows, delayed, 850).shows.length, 0);
  for (const diff of [0, 1]) {
    const other = {
      ...shows[1],
      venue: "Other",
      area: "Mylapore",
      end: 920 + diff,
    };
    assert.equal(plan([other, shows[2]], opts).shows.length, 2 - diff);
  }
});
test("Reject empty or reversed planning windows", () => {
  for (const to of [719, 720])
    assert.equal(
      request.safeParse({ date: base.date, from: 720, to }).success,
      false,
    );
});
test("Plan selection is stable across source row order", () => {
  const a = { ...shows[1], id: "A" },
    b = { ...a, id: "B" };
  for (const list of [
    [a, b],
    [b, a],
  ])
    assert.equal(
      plan(list, request.parse({ date: base.date })).shows[0].id,
      "A",
    );
});
test("Unsupported transfers cannot enter an automatic plan", () => {
  const other = { ...shows[2], area: "Unsurveyed", venue: "Other hall" };
  assert.deepEqual(
    plan([shows[1], other], opts).shows.map((e) => e.id),
    ["pin"],
  );
});
test("Catalogue filters apply before pagination and detail reads use stable IDs", () => {
  const other = {
    ...base,
    id: "other",
    venue: "Other hall",
    admission: "Ticketed",
  };
  const snapshot = { events: [base, other] };
  const query = new URLSearchParams({
    date: base.date,
    venue: other.venue,
    admission: other.admission,
    limit: "1",
  });
  const result = catalogue("GET", "/events", query, {}, snapshot);
  assert.ok(result && "events" in result);
  assert.equal(result.total, 1);
  assert.deepEqual(result.events, [other]);
  assert.equal(catalogue("GET", "/events/other", query, {}, snapshot), other);
  assert.equal(
    catalogue("GET", "/events/missing", query, {}, snapshot),
    undefined,
  );
  for (const invalid of ["limit=501", "offset=-1", "limit=0", "offset=1.5"])
    assert.throws(() =>
      catalogue("GET", "/events", new URLSearchParams(invalid), {}, snapshot),
    );
});
test("A conditional 304 refreshes timestamps without replacing identities", async (t) => {
  enableTestImport(t);
  const previous = {
    ...a,
    stale: true,
    etag: '"v1"',
    modified: "Sat, 19 Dec 2026 08:00:00 GMT",
    checked: "old",
  };
  let headers = new Headers();
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      headers = new Headers(init.headers);
      return new Response(null, { status: 304 });
    },
  );
  let next: Snapshot = previous;
  await sync(
    previous,
    async (s) => {
      next = s;
    },
    "run-304",
  );
  assert.equal(headers.get("if-none-match"), previous.etag);
  assert.equal(headers.get("if-modified-since"), previous.modified);
  assert.equal(next.stale, false);
  assert.notEqual(next.checked, "old");
  assert.equal(next.version, a.version);
  assert.ok(
    next.events.every(
      (e, i) => e.id === a.events[i].id && e.checked === next.checked,
    ),
  );
  assert.equal(next.run, "run-304");
});
