import { createHmac, createHash, randomUUID as id } from "node:crypto";
import { z } from "zod";
import { layout, dates, type Show } from "../../packages/domain/model";
import type { Query, Row, Store } from "./store";
export class Fault extends Error {
  constructor(
    message: string,
    public code = 409,
  ) {
    super(message);
  }
}
function check(v: unknown, message = "Access denied", code = 403): asserts v {
  if (!v) throw new Fault(message, code);
}
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const text = z.string().trim().min(1).max(180);
const draft = z
  .object({
    artist: text,
    venue: text,
    area: text,
    date: z.enum(dates),
    start: z.int().min(0).max(1438),
    end: z.int().min(1).max(1439),
    form: text,
    mode: z.enum(["Listing", "RSVP", "General", "Reserved"]),
    price: z.int().min(0).max(1000000),
    capacity: z.int().min(1).max(1000),
    policy: text,
    details: z.string().max(500).default(""),
  })
  .refine(
    (d) =>
      d.start < d.end &&
      (["General", "Reserved"].includes(d.mode) ? d.price > 0 : d.price === 0),
  );
const order = z.object({
  event: text,
  key: z.uuid(),
  seats: z.array(text).max(6).default([]),
  qty: z.int().min(1).max(6),
  amount: z.int(),
});
export const audit = (
  q: Query,
  actor: string,
  entity: string,
  action: string,
  data: unknown = {},
) =>
  q("insert into audit_event(actor,entity,action,data) values($1,$2,$3,$4)", [
    actor,
    entity,
    action,
    JSON.stringify(data),
  ]);
export const queue = (
  q: Query,
  kind: string,
  entity: string,
  data: unknown = {},
) =>
  q("insert into outbox(kind,entity,data) values($1,$2,$3)", [
    kind,
    entity,
    JSON.stringify(data),
  ]);
export async function expire(q: Query) {
  await q(
    "update sale set status='EXPIRED' where status in ('RESERVED','PAYMENT_PENDING') and expires<=clock_timestamp()",
  );
}
async function inventory(q: Query, event: string) {
  const rows = await q(
    "select snapshot,status from sale where event=$1 and (status in ('CONFIRMED','REFUND_PENDING') or (status in ('RESERVED','PAYMENT_PENDING') and expires>clock_timestamp()))",
    [event],
  );
  const seats: Record<string, string> = {};
  let used = 0;
  for (const r of rows) {
    used += r.snapshot.qty;
    for (const name of r.snapshot.seats)
      seats[name] = ["RESERVED", "PAYMENT_PENDING"].includes(r.status)
        ? "Held"
        : "Sold";
  }
  return { used, seats };
}
export function commerce(db: Store, secret: string, sandbox = false) {
  check(secret.length >= 32, "Ticket signing key required");
  const token = (ticket: string) =>
    createHmac("sha256", secret).update(ticket).digest("base64url");
  async function capture(q: Query, s: Row, ref: string, amount: number) {
    if ((await q("select ref from ledger_entry where ref=$1", [ref])).length)
      return;
    const valid =
      s.amount === amount &&
      ["RESERVED", "PAYMENT_PENDING"].includes(s.status) &&
      (
        await q(
          "select expires>clock_timestamp() as valid from sale where id=$1",
          [s.id],
        )
      )[0].valid;
    await q(
      "insert into ledger_entry(ref,sale,kind,amount) values($1,$2,'CAPTURE',$3)",
      [ref, s.id, amount],
    );
    if (!valid) {
      await queue(q, "REVIEW_CAPTURE", s.id, { ref, amount });
      if (["RESERVED", "PAYMENT_PENDING", "EXPIRED"].includes(s.status))
        await q("update sale set status='REVIEW' where id=$1", [s.id]);
      return;
    }
    await q("update sale set status='CONFIRMED' where id=$1", [s.id]);
    for (let i = 0; i < s.snapshot.qty; i++) {
      const t = id();
      await q("insert into ticket values($1,$2,$3,$4,'ACTIVE')", [
        t,
        s.id,
        s.snapshot.seats[i] || "GA-" + (i + 1),
        digest(token(t)),
      ]);
    }
    await queue(q, "RECEIPT", s.id);
  }
  async function refund(
    q: Query,
    s: Row,
    actor: string,
    reason: string,
    cancel = false,
  ) {
    if (["REFUND_PENDING", "REFUNDED"].includes(s.status)) return;
    check(s.status === "CONFIRMED", "Order is not refundable", 409);
    const used = await q(
      "select id from ticket where sale=$1 and state='CHECKED_IN' for update",
      [s.id],
    );
    check(!used.length || cancel, "Scanned tickets require review", 409);
    await q("update ticket set state='VOID' where sale=$1 and state='ACTIVE'", [
      s.id,
    ]);
    await q("update sale set status='REFUND_PENDING' where id=$1", [s.id]);
    await q("insert into refund(sale,amount,reason) values($1,$2,$3)", [
      s.id,
      s.amount,
      reason,
    ]);
    await queue(q, used.length ? "REVIEW_REFUND" : "REFUND", s.id);
    await audit(q, actor, s.id, "REFUND_PENDING", { reason, amount: s.amount });
  }
  async function dispatch(
    method: string,
    path: string,
    body: Row,
    actor: string,
    org = "lotus",
  ) {
    return db(async (q) => {
      const get = method === "GET";
      if (get && path === "/published")
        return (
          await q("select data from performance where state='PUBLISHED'")
        ).map((r) => r.data as Show);
      const [, root, key, op, action] = path.split("/");
      if (get && root === "events" && op === "inventory") {
        const [event] = await q(
          "select capacity,data from performance where id=$1 and state='PUBLISHED'",
          [key],
        );
        check(event, "Event unavailable", 404);
        const stock = await inventory(q, key);
        return {
          ...stock,
          remaining: event.capacity - stock.used,
          layout: event.data.layout,
        };
      }
      check(actor, "Sign in required", 401);
      const [member] = await q(
        "select * from membership join organization on membership.org=organization.id where actor=$1 and org=$2",
        [actor, org],
      );
      const owner = member?.role === "owner",
        manager = owner || member?.role === "manager",
        finance = owner || member?.role === "finance";
      if (root === "organizer") {
        check(member);
        if (get && key === "dashboard") {
          const events = await q(
            "select * from performance where org=$1 and ($2 or id in (select event from assignment where actor=$3)) order by id",
            [org, member.role !== "door", actor],
          );
          const orders = finance
            ? await q(
                "select s.id,s.event,s.amount,s.status,(select count(*) from ticket t where t.sale=s.id and t.state='CHECKED_IN') scans from sale s join performance p on p.id=s.event where p.org=$1",
                [org],
              )
            : [];
          const issues = finance
            ? await q(
                "select o.kind,o.entity from outbox o join sale s on s.id=o.entity join performance p on p.id=s.event where p.org=$1 and o.kind like 'REVIEW%' and o.sent is null",
                [org],
              )
            : [];
          return {
            events,
            orders,
            issues,
            role: member.role,
            verified: member.verified,
            name: member.name,
          };
        }
        check(!get && manager && key === "events");
        const eid = op || "org-" + id();
        const [current] = await q(
          "select * from performance where id=$1 and org=$2 for update",
          [eid, org],
        );
        if (op)
          check(
            current && current.rev === body.rev,
            "Event changed or unavailable",
            409,
          );
        if (action === "publish" || action === "review") {
          check(
            member.verified &&
              current.state === (action === "review" ? "DRAFT" : "REVIEW"),
          );
          if (action === "publish") {
            check(owner);
            check(
              current.data.mode !== "Reserved" || sandbox,
              "A verified layout is required",
              409,
            );
            check(
              !current.data.price || (member.paid && sandbox),
              "Paid sales disabled",
              409,
            );
          }
          await q("update performance set state=$1,rev=rev+1 where id=$2", [
            action === "review" ? "REVIEW" : "PUBLISHED",
            eid,
          ]);
          await queue(q, action, eid);
        } else if (action === "cancel") {
          check(owner && current.state === "PUBLISHED");
          await q(
            "update performance set state='CANCELLED',rev=rev+1 where id=$1",
            [eid],
          );
          const sales = await q(
            "select * from sale where event=$1 for update",
            [eid],
          );
          for (const sale of sales) {
            if (sale.status === "CONFIRMED")
              await refund(q, sale, actor, "Event cancelled", true);
            if (["RESERVED", "PAYMENT_PENDING"].includes(sale.status))
              await q("update sale set status='CANCELLED' where id=$1", [
                sale.id,
              ]);
            await queue(q, "CANCEL_NOTICE", sale.id);
          }
        } else {
          check(
            !action &&
              (op
                ? method === "PATCH" && current.state === "DRAFT"
                : method === "POST"),
          );
          const d = draft.parse(body);
          const data = {
            ...d,
            id: eid,
            admission:
              d.mode === "Listing"
                ? "Unknown"
                : d.price
                  ? "Ticketed"
                  : "Non-ticketed",
            layout: d.mode === "Reserved" ? layout.version : null,
          };
          const args = [
            eid,
            org,
            JSON.stringify(data),
            d.mode === "Reserved" ? 96 : d.capacity,
          ];
          await q(
            op
              ? "update performance set data=$3,capacity=$4,rev=rev+1 where id=$1 and org=$2"
              : "insert into performance(id,org,data,capacity,state) values($1,$2,$3,$4,'DRAFT')",
            args,
          );
        }
        await audit(q, actor, eid, action || "EDIT", body);
        return { id: eid };
      }
      if (root === "orders" && get) {
        await q(
          "update sale set status='EXPIRED' where actor=$1 and status in ('RESERVED','PAYMENT_PENDING') and expires<=clock_timestamp()",
          [actor],
        );
        const orders = await q(
          "select * from sale where actor=$1 and ($2::text is null or id=$2) order by expires desc",
          [actor, key || null],
        );
        for (const s of orders) {
          s.tickets = await q(
            "select id,seat,state from ticket where sale=$1",
            [s.id],
          );
          for (const t of s.tickets)
            if (t.state === "ACTIVE") t.token = token(t.id);
        }
        if (key) check(orders.length, "Order not found", 404);
        return key ? orders[0] : orders;
      }
      check(method === "POST");
      if (root === "orders" && !key) {
        const input = order.parse(body);
        const [p] = await q(
          "select p.*,o.verified,o.paid from performance p join organization o on o.id=p.org where p.id=$1 for update of p",
          [input.event],
        );
        check(
          p?.verified &&
            p.state === "PUBLISHED" &&
            p.data.mode !== "Listing" &&
            (!p.data.price || (sandbox && p.paid)),
          "Sales closed",
          409,
        );
        const [existing] = await q(
          "select * from sale where actor=$1 and request=$2",
          [actor, input.key],
        );
        if (existing) {
          check(
            existing.event === p.id &&
              existing.amount === input.amount &&
              existing.snapshot.qty === input.qty &&
              existing.snapshot.seats.join() === input.seats.join(),
            "Key already used",
            409,
          );
          return existing;
        }
        const stock = await inventory(q, p.id);
        check(
          stock.used + input.qty <= p.capacity,
          "Not enough places left",
          409,
        );
        let amount = p.data.price * input.qty;
        if (p.data.layout) {
          check(
            p.data.layout === layout.version &&
              input.seats.length === input.qty &&
              new Set(input.seats).size === input.qty,
            "Choose distinct seats",
            400,
          );
          amount = 0;
          for (const name of input.seats) {
            const seat = layout.seats.find((a) => a.id === name);
            check(
              seat && !stock.seats[name],
              name + " unavailable. Review your selection.",
              409,
            );
            amount += seat.price;
          }
        } else check(!input.seats.length, "General admission only", 400);
        check(amount === input.amount, "Price changed. Please review.", 409);
        const snapshot = {
          show: p.data,
          layout: p.data.layout,
          seats: input.seats,
          qty: input.qty,
          fees: 0,
          tax: 0,
        };
        const [sale] = await q(
          "insert into sale values($1,$2,$3,$4,$5,$6,'RESERVED',clock_timestamp()+interval '10 minutes') returning *",
          [id(), actor, p.id, input.key, JSON.stringify(snapshot), amount],
        );
        if (!amount) {
          await capture(q, sale, "free-" + sale.id, 0);
          sale.status = "CONFIRMED";
        }
        return sale;
      }
      if (root === "orders" && key) {
        const [s] = await q(
          "select s.*,p.org from sale s join performance p on p.id=s.event where s.id=$1 for update of s",
          [key],
        );
        check(s && (s.actor === actor || (finance && org === s.org)));
        if (op === "simulate") {
          check(sandbox && s.actor === actor);
          if (body.fail) return { status: "FAILED" };
          await capture(q, s, "test-" + key, s.amount);
        } else if (op === "refunds") {
          check(sandbox || (finance && org === s.org));
          await refund(q, s, actor, text.parse(body.reason));
        } else if (op === "confirm-refund") {
          check(
            sandbox &&
              finance &&
              org === s.org &&
              s.status === "REFUND_PENDING",
          );
          await q(
            "update refund set confirmed=true,provider=$1 where sale=$2",
            ["test-refund-" + key, key],
          );
          await q("insert into ledger_entry values($1,$2,'REFUND',$3)", [
            "test-refund-" + key,
            key,
            -s.amount,
          ]);
          await q("update sale set status='REFUNDED' where id=$1", [key]);
          await audit(q, actor, key, "REFUNDED");
        } else throw new Fault("Unknown operation", 404);
        return (await q("select status from sale where id=$1", [key]))[0];
      }
      if (root === "events" && op === "check-ins") {
        const [p] = await q(
          "select * from performance where id=$1 and org=$2 for share",
          [key, org],
        );
        check(
          p &&
            (manager ||
              (member?.role === "door" &&
                (
                  await q(
                    "select 1 from assignment where actor=$1 and event=$2",
                    [actor, key],
                  )
                ).length)),
        );
        const [t] = await q(
          "select t.*,s.event from ticket t join sale s on s.id=t.sale where digest=$1 for update of t",
          [digest(text.parse(body.token))],
        );
        if (!t || t.event !== key) return { result: "Invalid or wrong event" };
        if (p.state !== "PUBLISHED" || t.state === "VOID")
          return { result: "Void" };
        if (t.state === "CHECKED_IN") return { result: "Already used" };
        await q("update ticket set state='CHECKED_IN' where id=$1", [t.id]);
        await q("insert into check_in(ticket,actor) values($1,$2)", [
          t.id,
          actor,
        ]);
        await audit(q, actor, t.id, "CHECK_IN");
        return { result: "Admit · " + t.seat };
      }
      throw new Fault("Unknown route", 404);
    });
  }
  return { dispatch, capture };
}
