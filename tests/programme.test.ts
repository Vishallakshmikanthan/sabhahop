import test from "node:test";
import assert from "node:assert/strict";
import { demo } from "../apps/web/demo";
import { programme, admission, provenance } from "../apps/web/programme";
const date = "2026-12-31";
test("a provider state takes precedence over date and filter misses", () => {
  for (const feed of ["loading", "error", "stale", "ready"] as const) {
    assert.equal(
      programme([], date, "xyz", {}, feed).status,
      { loading: "loading", error: "error", stale: "error", ready: "empty" }[
        feed
      ],
    );
  }
  assert.equal(programme(demo, date, "xyz", {}, "stale").status, "stale");
  assert.equal(programme(demo, date, "", {}, "ready").current.length, 6);
});
test("offer another date only if it actually contains matching results", () => {
  const sparse = demo.filter((e) => e.date !== date);
  const gap = programme(sparse, date, "", {}, "ready");
  assert.equal(gap.status, "gap");
  assert.equal(gap.next, "2027-01-01");
  const empty = programme(
    sparse,
    date,
    " xyz ",
    { venue: "Lotus Sabha" },
    "ready",
  );
  assert.equal(empty.status, "filtered");
  assert.equal(empty.next, undefined);
  assert.ok(
    programme(demo, date, "  mYLaPoRe ", { venue: "Lotus Sabha" }, "ready")
      .current.length,
  );
});
test("imported schedules do not inherit demo offers", () => {
  assert.equal(
    admission({
      ...demo[0],
      source: "https://example.org",
      admission: "Unknown",
    }),
    "Check admission",
  );
  assert.equal(admission(demo[1]), "Free RSVP");
});
test("event cards distinguish published schedules, bookable shows and organizer websites", () => {
  assert.equal(
    provenance({ ...demo[0], source: "https://example.org" }, true),
    "Published schedule",
  );
  assert.equal(provenance(demo[0], true), "Book on SabhaHop");
  assert.equal(provenance(demo[0], false), "Demo preview");
  assert.equal(
    provenance({ ...demo[0], id: "org-123" }, false),
    "Book on SabhaHop",
  );
  assert.equal(
    provenance({ ...demo[0], mode: "Listing" }, true),
    "Organizer website",
  );
});
