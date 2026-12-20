import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHmac } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { embedded } from "../services/api/store";
import { commerce, expire } from "../services/api/commerce";
import { accept, drain } from "../services/worker/razorpay";
import { parseMfacText } from "../services/importer/mfac";
import {
  compileSeatingPlan,
  parseSeatingPlanText,
} from "../packages/domain/seating";

test("P1+P2: Org onboarding, admin verification, staff invites, door lookup, reschedule, pause & late-capture re-reserve", async (t) => {
  const pg = new PGlite();
  const db = await embedded(pg);
  t.after(() => pg.close());

  const api = commerce(db, "k".repeat(48), false);

  // 1. Register new sabha (starts unverified)
  const created = (await api.dispatch(
    "POST",
    "/organizations",
    {
      name: "Mylapore Rasika Sabha",
      contact_email: "owner@rasika.in",
      phone: "+91 98400 12345",
    },
    "owner-1",
    "",
    { email: "owner@rasika.in" },
  )) as { id: string; verified: boolean };
  assert.equal(created.verified, false);
  const orgId = created.id;

  // Non-admin cannot verify
  await assert.rejects(
    api.dispatch(
      "POST",
      `/admin/organizations/${orgId}/verify`,
      { verified: true, paid: true },
      "owner-1",
      orgId,
      { email: "owner@rasika.in", admin: false },
    ),
  );

  // Platform admin verifies org & enables paid sales
  await api.dispatch(
    "POST",
    `/admin/organizations/${orgId}/verify`,
    { verified: true, paid: true, notes: "KYC verified" },
    "admin-1",
    orgId,
    { email: "admin@sabhahop.in", admin: true },
  );

  // 2. Invite door staff by email & accept with email check
  const inv = (await api.dispatch(
    "POST",
    "/organizer/invitations",
    { email: "door@rasika.in", role: "door" },
    "owner-1",
    orgId,
  )) as { code: string };

  // Wrong email rejected
  await assert.rejects(
    api.dispatch(
      "POST",
      "/invitations/accept",
      { code: inv.code },
      "wrong-user",
      "",
      { email: "stranger@other.in" },
    ),
  );

  // Matching email accepted
  const accepted = (await api.dispatch(
    "POST",
    "/invitations/accept",
    { code: inv.code },
    "door-1",
    "",
    { email: "door@rasika.in" },
  )) as { org: string; role: string };
  assert.equal(accepted.org, orgId);
  assert.equal(accepted.role, "door");

  // 3. Create venue with frozen layout, verify layout as admin, publish Reserved event in non-sandbox!
  const venue = (await api.dispatch(
    "POST",
    "/organizer/venues",
    { name: "Main Hall", area: "Mylapore", useDefaultLayout: true },
    "owner-1",
    orgId,
  )) as { id: string; layoutVersion: string };
  assert.ok(venue.layoutVersion);

  const ev = (await api.dispatch(
    "POST",
    "/organizer/events",
    {
      artist: "Vidwan Test Vocal",
      venue: "Main Hall",
      area: "Mylapore",
      date: "2026-12-28",
      start: 960,
      end: 1110,
      form: "Vocal",
      mode: "Reserved",
      price: 35000,
      capacity: 96,
      policy: "Full refund before entry.",
      layout_version: venue.layoutVersion,
      fee_bps: 500,
      tax_bps: 1800,
    },
    "owner-1",
    orgId,
  )) as { id: string };

  await api.dispatch(
    "POST",
    `/organizer/events/${ev.id}/review`,
    { rev: 1 },
    "owner-1",
    orgId,
  );

  // Unverified layout cannot publish Reserved in production mode
  await assert.rejects(
    api.dispatch(
      "POST",
      `/organizer/events/${ev.id}/publish`,
      { rev: 2 },
      "owner-1",
      orgId,
    ),
  );

  // Admin verifies layout -> publish succeeds
  await api.dispatch(
    "POST",
    `/admin/layouts/${venue.layoutVersion}/verify`,
    { verified: true },
    "admin-1",
    orgId,
    { admin: true },
  );
  await api.dispatch(
    "POST",
    `/organizer/events/${ev.id}/publish`,
    { rev: 2 },
    "owner-1",
    orgId,
  );

  // Assign door-1 to event
  await api.dispatch(
    "POST",
    `/organizer/events/${ev.id}/assignments`,
    { actor: "door-1" },
    "owner-1",
    orgId,
  );

  // 4. Platform pause switch blocks booking
  await api.dispatch(
    "POST",
    "/finance/controls",
    { key: "sales", paused: true, reason: "Drill" },
    "admin-1",
    orgId,
    { admin: true },
  );
  // A1 price is 60000; 5% fee = 3000; 18% GST on fee = 540 -> total = 63540
  await assert.rejects(
    api.dispatch(
      "POST",
      "/orders",
      {
        event: ev.id,
        key: randomUUID(),
        seats: ["A1"],
        qty: 1,
        amount: 63540,
      },
      "buyer-1",
      orgId,
      { email: "buyer1@example.com" },
    ),
  );
  await api.dispatch(
    "POST",
    "/finance/controls",
    { key: "sales", paused: false, reason: "Resume" },
    "admin-1",
    orgId,
    { admin: true },
  );

  // 5. Late capture after hold expires when seat is STILL FREE -> fulfills atomically!
  const sale = (await api.dispatch(
    "POST",
    "/orders",
    {
      event: ev.id,
      key: randomUUID(),
      seats: ["A1"],
      qty: 1,
      amount: 63540,
    },
    "buyer-1",
    orgId,
    { email: "buyer1@example.com", name: "Buyer One" },
  )) as { id: string; amount: number };
  assert.equal(sale.amount, 63540);

  await db(async (q) => {
    await q(
      "update sale set provider='order_late_ok', expires=now()-interval '5 minutes' where id=$1",
      [sale.id],
    );
    await expire(q);
  });

  // Deliver signed payment.captured webhook after expiry while A1 is still free
  const secret = "whsec_test_123";
  const raw = Buffer.from(
    JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_late_ok",
            order_id: "order_late_ok",
            amount: 63540,
            currency: "INR",
            status: "captured",
            captured: true,
          },
        },
      },
    }),
  );
  const sig = createHmac("sha256", secret).update(raw).digest("hex");
  await accept(db, raw, sig, "evt_late_1", secret);
  await drain(db, api.capture);

  const fetched = (await api.dispatch(
    "GET",
    `/orders/${sale.id}`,
    {},
    "buyer-1",
    orgId,
  )) as { status: string; tickets: { seat: string; token: string }[] };
  assert.equal(fetched.status, "CONFIRMED");
  assert.equal(fetched.tickets.length, 1);
  assert.equal(fetched.tickets[0].seat, "A1");

  // 6. Door staff manual order lookup (masked email) + check-in
  const lookup = (await api.dispatch(
    "GET",
    `/events/${ev.id}/lookup`,
    {},
    "door-1",
    orgId,
    { query: new URLSearchParams("q=buyer1") },
  )) as { orders: { buyer: string; tickets: { token?: string }[] }[] };
  assert.equal(lookup.orders.length, 1);
  assert.equal(lookup.orders[0].buyer, "bu***@example.com");

  const checkin = (await api.dispatch(
    "POST",
    `/events/${ev.id}/check-ins`,
    { token: fetched.tickets[0].token },
    "door-1",
    orgId,
  )) as { result: string };
  assert.equal(checkin.result, "Admit · A1");

  // 7. Reschedule queues buyer notices & writes event_revision
  await api.dispatch(
    "POST",
    `/organizer/events/${ev.id}/reschedule`,
    {
      rev: 3,
      date: "2026-12-29",
      start: 990,
      end: 1140,
      note: "Moved by 30 minutes due to rain",
    },
    "owner-1",
    orgId,
  );
  const notices = await db((q) =>
    q("select * from outbox where kind='RESCHEDULE_NOTICE' and entity=$1", [
      sale.id,
    ]),
  );
  assert.equal(notices.length, 1);
});

test("MFAC PDF text parser extracts dated concerts, normalizes Jan 1 typo, keeps end unconfirmed", () => {
  const samplePages = [
    `THE MYLAPORE FINE ARTS CLUB (REGD.)
26.12.2026 SATURDAY
9.00 AM SAARANG ARUN – Karthik Subramaniam
10.15 AM Villianur G. LALITHA (Veena) – Gopi
31.12.2026 THURSDAY
6.30 PM Papanasam ASHOK RAMANI – R.K. Shriramkumar
01.12.2026 FRIDAY
9.30 AM Lalgudi G.J.R. KRISHNAN & Lalgudi VIJAYALAKSHMI (Violin Duet) – Trichy S. Sankaran`,
  ];
  const parsed = parseMfacText(samplePages, "2026-12-19T12:00:00Z");
  assert.equal(parsed.length, 4);
  assert.equal(parsed[0].date, "2026-12-26");
  assert.equal(parsed[0].end, null);
  assert.equal(parsed[1].form, "Veena");
  assert.equal(parsed[3].date, "2027-01-01");
  assert.equal(parsed[3].area, "Mylapore");
});

test("Custom organizer auditorium seating plan compiles, publishes, returns custom inventory and books exact seats", async (t) => {
  const pg = new PGlite();
  const db = await embedded(pg);
  t.after(() => pg.close());

  const parsedPlan = parseSeatingPlanText(
    "VIP: 2x6 @ 800 (aisle 3, accessible)\nBalcony: 2x8 @ 400 (aisle 4, balcony)",
  );
  const compiled = compileSeatingPlan(parsedPlan);
  assert.equal(compiled.seats.length, 28);
  assert.equal(compiled.minPrice, 40000);
  assert.equal(compiled.seats[0].id, "A1");
  assert.equal(compiled.seats[0].accessible, true);
  assert.equal(compiled.seats[12].section, "Balcony");
  assert.ok(compiled.seats[12].y > compiled.seats[0].y + 1.5);

  const api = commerce(db, "s".repeat(48), false);
  await db(async (q) => {
    await q(
      "insert into organization(id,name,verified,paid) values('sabha-1','Karpagam Hall',true,true)",
    );
    await q("insert into membership values('org-owner','sabha-1','owner')");
  });

  const ev = (await api.dispatch(
    "POST",
    "/organizer/events",
    {
      artist: "Custom Hall Recital",
      venue: "Karpagam Auditorium",
      area: "Mylapore",
      date: "2026-12-27",
      start: 960,
      end: 1080,
      form: "Veena",
      mode: "Reserved",
      price: 40000,
      capacity: 28,
      policy: "Full refund prior to entry.",
      seating_plan: parsedPlan,
    },
    "org-owner",
    "sabha-1",
  )) as { id: string };

  await api.dispatch(
    "POST",
    `/organizer/events/${ev.id}/review`,
    { rev: 1 },
    "org-owner",
    "sabha-1",
  );
  await api.dispatch(
    "POST",
    `/organizer/events/${ev.id}/publish`,
    { rev: 2 },
    "org-owner",
    "sabha-1",
  );

  const inv = (await api.dispatch(
    "GET",
    `/events/${ev.id}/inventory`,
    {},
    "",
  )) as {
    capacity: number;
    remaining: number;
    verifiedLayout: boolean;
    seatsSpec: { id: string; price: number }[];
  };
  assert.equal(inv.capacity, 28);
  assert.equal(inv.remaining, 28);
  assert.equal(inv.verifiedLayout, true);
  assert.equal(inv.seatsSpec.length, 28);

  // Book 1 VIP seat (A2 = ₹800 = 80000) + 1 Balcony seat (C4 = ₹400 = 40000) = 120000 paise
  const sale = (await api.dispatch(
    "POST",
    "/orders",
    {
      event: ev.id,
      key: randomUUID(),
      seats: ["A2", "C4"],
      qty: 2,
      amount: 120000,
    },
    "buyer-custom",
    "sabha-1",
    { email: "buyer@example.com" },
  )) as { id: string; amount: number; status: string };
  assert.equal(sale.amount, 120000);
  assert.equal(sale.status, "RESERVED");

  // Second buyer cannot steal A2 while held
  await assert.rejects(
    api.dispatch(
      "POST",
      "/orders",
      {
        event: ev.id,
        key: randomUUID(),
        seats: ["A2"],
        qty: 1,
        amount: 80000,
      },
      "buyer-other",
      "sabha-1",
    ),
  );
});
