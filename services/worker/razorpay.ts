import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Store, Query, Row } from "../api/store";
import { Fault, queue } from "../api/commerce";

const payment = z.object({
  id: z.string(),
  order_id: z.string(),
  currency: z.string(),
  amount: z.int().positive(),
  status: z.string(),
  captured: z.boolean(),
});
const envelope = z.object({
  event: z.string(),
  payload: z.object({
    payment: z.object({ entity: payment }).optional(),
    refund: z
      .object({
        entity: z.object({
          id: z.string(),
          payment_id: z.string(),
          amount: z.int(),
          currency: z.string(),
          status: z.string(),
        }),
      })
      .optional(),
  }),
});
export async function accept(
  db: Store,
  raw: Buffer,
  signature: string,
  eventId: string,
  secret: string,
) {
  if (
    !secret ||
    !eventId ||
    !/^([a-f0-9]{64})$/i.test(signature) ||
    !timingSafeEqual(
      Buffer.from(signature, "hex"),
      createHmac("sha256", secret).update(raw).digest(),
    )
  )
    throw new Fault("Invalid webhook", 400);
  const event = envelope.parse(JSON.parse(raw.toString()));
  await db((q) =>
    q(
      "insert into webhook_inbox(id,payload) values($1,$2) on conflict do nothing",
      [eventId, JSON.stringify(event)],
    ),
  );
}
type Capture = (q: Query, s: Row, ref: string, amount: number) => Promise<void>;
export async function drain(db: Store, capture: Capture) {
  return db(async (q) => {
    const rows = await q(
      "select * from webhook_inbox where not processed order by id limit 20 for update skip locked",
    );
    for (const row of rows) {
      const { event, payload } = envelope.parse(row.payload);
      const p = payload.payment?.entity,
        r = payload.refund?.entity;
      if (event === "payment.captured" && p) {
        const [s] = await q("select * from sale where provider=$1 for update", [
          p.order_id,
        ]);
        if (!s) continue;
        if (
          p.currency !== "INR" ||
          p.status !== "captured" ||
          !p.captured ||
          s.amount !== p.amount
        )
          await queue(q, "REVIEW_MISMATCH", s.id, { ref: p.id });
        else await capture(q, s, p.id, p.amount);
      } else if (event === "refund.processed" && r) {
        const [s] = await q(
          "select s.* from sale s join ledger_entry l on l.sale=s.id where l.ref=$1 and l.kind='CAPTURE' for update of s",
          [r.payment_id],
        );
        if (!s) continue;
        if (
          r.amount !== s.amount ||
          r.status !== "processed" ||
          r.currency !== "INR" ||
          !["REFUND_PENDING", "REFUNDED"].includes(s.status)
        )
          await queue(q, "REVIEW_REFUND", s.id, { ref: r.id });
        else if (s.status === "REFUND_PENDING") {
          await q("update sale set status='REFUNDED' where id=$1", [s.id]);
          await q(
            "update refund set provider=$1,confirmed=true where sale=$2",
            [r.id, s.id],
          );
          await q(
            "insert into ledger_entry(ref,sale,kind,amount) values($1,$2,'REFUND',$3)",
            [r.id, s.id, -s.amount],
          );
          await queue(q, "REFUND_RECEIPT", s.id);
        }
      }
      await q("update webhook_inbox set processed=true where id=$1", [row.id]);
    }
    return rows.length;
  });
}
export function testGateway(db: Store, key: string, secret: string) {
  if (!key.startsWith("rzp_test_") || !secret)
    throw new Error("Test keys required");
  async function call(path: string, body: unknown) {
    const res = await fetch("https://api.razorpay.com/v1/" + path, {
      method: "POST",
      headers: {
        Authorization:
          "Basic " + Buffer.from(key + ":" + secret).toString("base64"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(9000),
      redirect: "error",
    });
    if (!res.ok) throw new Fault("Provider request needs review");
    return res.json();
  }
  return async (sale: string, actor: string) => {
    const s = await db(async (q) => {
      const [s] = await q(
        "select * from sale where id=$1 and actor=$2 and status in ('RESERVED','PAYMENT_PENDING') and expires>clock_timestamp() for update",
        [sale, actor],
      );
      if (!s || !s.amount) throw new Fault("Hold unavailable");
      if (s.provider) return s;
      if (s.status === "PAYMENT_PENDING")
        throw new Fault("Order awaiting reconciliation");
      await q("update sale set status='PAYMENT_PENDING' where id=$1", [sale]);
      return s;
    });
    if (!s.provider) {
      try {
        const result = z
          .object({
            id: z.string(),
            amount: z.literal(s.amount),
            currency: z.literal("INR"),
            receipt: z.literal(sale),
          })
          .parse(
            await call("orders", {
              amount: s.amount,
              currency: "INR",
              receipt: sale,
            }),
          );
        s.provider = result.id;
        await db((q) =>
          q("update sale set provider=$1 where id=$2", [result.id, sale]),
        );
      } catch {
        await db((q) => queue(q, "REVIEW_PROVIDER_ORDER", sale));
        throw new Fault("Provider result unknown. Do not retry this payment.");
      }
    }
    return { key, amount: s.amount, order_id: s.provider, currency: "INR" };
  };
}
export async function reconcile(
  db: Store,
  rows: { ref: string; amount: number }[],
) {
  return db(async (q) => {
    const entries = await q(
      "select * from ledger_entry where ref not like 'free-%' and ref not like 'test-%'",
    );
    const exceptions = entries.filter(
      (e) => !rows.some((r) => r.ref === e.ref && r.amount === e.amount),
    );
    for (const e of exceptions)
      await queue(q, "REVIEW_SETTLEMENT", e.sale, { ref: e.ref });
    return {
      missing: exceptions.map((e) => e.ref),
      unknown: rows.filter((r) => !entries.some((e) => e.ref === r.ref)),
    };
  });
}
