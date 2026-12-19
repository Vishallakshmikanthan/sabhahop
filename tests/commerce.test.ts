import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { embedded, postgres } from "../services/api/store";
import { Pool } from "pg";
import { readFileSync } from "node:fs";
import { commerce, expire } from "../services/api/commerce";
import { randomUUID } from "node:crypto";
test("Transactional ticket lifecycle", async (t) => {
  const pool = process.env.TEST_DATABASE_URL
    ? new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 6 })
    : null;
  const pg = pool ? null : new PGlite();
  if (pool) await pool.query(readFileSync("db/001.sql", "utf8"));
  const db = pool ? postgres(pool) : await embedded(pg!);
  t.after(async () => {
    if (pool) await pool.end();
    else await pg!.close();
  });
  const api = commerce(db, "x".repeat(32), true);
  async function dispatch(...args: Parameters<typeof api.dispatch>) {
    const result = await api.dispatch(...args);
    assert(!Array.isArray(result));
    return result;
  }
  await db(async (q) => {
    await q(
      "insert into organization values('lotus','A',true,true),('b','B',false,false)",
    );
    await q(
      "insert into membership values('staff','lotus','owner'),('other','b','owner')",
    );
  });
  const post = (path: string, body = {}, actor = "staff", org = "lotus") =>
    dispatch("POST", path, body, actor, org);
  const draft = {
    date: "2026-12-20",
    artist: "Duo",
    area: "Mylapore",
    form: "Vocal",
    venue: "Test",
    mode: "RSVP",
    start: 710,
    end: 810,
    price: 0,
    capacity: 1,
    policy: "Demo",
  };
  const root = "/organizer/events";
  async function publish(fields = {}) {
    const { id } = await post(root, { ...draft, ...fields });
    await post(root + "/" + id + "/review", { rev: 1 });
    await post(root + "/" + id + "/publish", { rev: 2 });
    return id;
  }
  await t.test(
    "Unverified, cross-tenant and imported sales blocked",
    async () => {
      const { id } = await post(root, draft, "other", "b");
      await assert.rejects(
        post(root + "/" + id + "/review", { rev: 1 }, "other", "b"),
      );
      await assert.rejects(post(root + "/" + id + "/review", { rev: 1 }));
      await assert.rejects(
        post("/orders", {
          event: "ma-imported",
          amount: 0,
          key: randomUUID(),
          qty: 1,
        }),
      );
    },
  );
  const event = await publish();
  const input = { event, amount: 0, key: randomUUID(), qty: 1 };
  const race = await Promise.allSettled([
    post("/orders", input, "one"),
    post("/orders", { ...input, key: randomUUID() }, "two"),
  ]);
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  const win = race.find((x) => x.status === "fulfilled")!.value;
  const read = () => dispatch("GET", "/orders/" + win.id, {}, win.actor);
  await t.test("Replay, private orders, scanner race", async () => {
    assert.equal(
      (await post("/orders", { ...input, key: win.request }, win.actor)).id,
      win.id,
    );
    await assert.rejects(
      dispatch("GET", "/orders/" + win.id, {}, "other", "b"),
    );
    const { token } = (await read()).tickets[0];
    const scan = () => post("/events/" + event + "/check-ins", { token });
    const results = await Promise.all([scan(), scan()]);
    assert.equal(results.filter((r) => r.result === "Already used").length, 1);
    await assert.rejects(
      post("/orders/" + win.id + "/refunds", { reason: "late" }),
    );
  });
  const hall = await publish({ mode: "Reserved", price: 35000 });
  const hold = (seats: string[]) =>
    post("/orders", {
      event: hall,
      amount: seats.length * 60000,
      qty: seats.length,
      seats,
      key: randomUUID(),
    });
  const s = await hold(["A3"]);
  const route = "/orders/" + s.id;
  await t.test(
    "Atomic multi-seat, failed, repeated payment and cancellation",
    async () => {
      await assert.rejects(hold(["A1", "A3"]));
      await post(route + "/simulate", { fail: true });
      assert.equal(
        (await dispatch("GET", route, {}, "staff")).tickets.length,
        0,
      );
      await Promise.all([post(route + "/simulate"), post(route + "/simulate")]);
      const r = await dispatch("GET", route, {}, "staff");
      assert.equal(r.tickets.length, 1);
      await post(route + "/refunds", { reason: "Test" });
      assert.equal(
        (
          await post("/events/" + hall + "/check-ins", {
            token: r.tickets[0].token,
          })
        ).result,
        "Void",
      );
      await post(route + "/confirm-refund");
      assert.equal(
        (await dispatch("GET", route, {}, "staff")).status,
        "REFUNDED",
      );
    },
  );
  await t.test(
    "Expired and resold seat cannot issue on late capture",
    async () => {
      const old = await hold(["A1"]);
      await db(async (q) => {
        await q(
          "update sale set expires=now()-interval '2 minutes' where id=$1",
          [old.id],
        );
        await expire(q);
      });
      const next = await hold(["A1"]);
      assert.equal(
        (await post("/orders/" + old.id + "/simulate")).status,
        "REVIEW",
      );
      assert.equal(
        (await post("/orders/" + next.id + "/simulate")).status,
        "CONFIRMED",
      );
      await post(root + "/" + hall + "/cancel", { rev: 3 });
      assert.equal(
        (await dispatch("GET", "/orders/" + next.id, {}, "staff")).status,
        "REFUND_PENDING",
      );
      await assert.rejects(hold(["A2"]));
    },
  );
});
