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
  captured: z.boolean().optional().default(false),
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
    dispute: z
      .object({
        entity: z.object({
          id: z.string(),
          payment_id: z.string(),
          amount: z.int(),
          currency: z.string().optional(),
          status: z.string().optional(),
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
        r = payload.refund?.entity,
        d = payload.dispute?.entity;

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
        ) {
          await queue(q, "REVIEW_MISMATCH", s.id, { ref: p.id });
        } else {
          await capture(q, s, p.id, p.amount);
        }
      } else if (event === "payment.failed" && p) {
        const [s] = await q("select * from sale where provider=$1 for update", [
          p.order_id,
        ]);
        if (s) {
          await q(
            "insert into provider_payment(id,sale,provider_order_id,amount,currency,status,raw) values($1,$2,$3,$4,$5,'failed',$6) on conflict do nothing",
            [p.id, s.id, p.order_id, p.amount, p.currency, JSON.stringify(p)],
          );
          if (["RESERVED", "PAYMENT_PENDING"].includes(s.status)) {
            await q("update sale set payment_status='FAILED' where id=$1", [
              s.id,
            ]);
          }
        }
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
        ) {
          await queue(q, "REVIEW_REFUND", s.id, { ref: r.id });
        } else if (s.status === "REFUND_PENDING") {
          await q(
            "update sale set status='REFUNDED',payment_status='REFUNDED' where id=$1",
            [s.id],
          );
          await q(
            "update refund set provider=$1,confirmed=true,status='CONFIRMED',confirmed_at=now() where sale=$2",
            [r.id, s.id],
          );
          await q(
            "insert into ledger_entry(ref,sale,kind,amount) values($1,$2,'REFUND',$3) on conflict do nothing",
            [r.id, s.id, -s.amount],
          );
          await queue(q, "REFUND_RECEIPT", s.id);
        }
      } else if (event === "refund.failed" && r) {
        const [s] = await q(
          "select s.* from sale s join ledger_entry l on l.sale=s.id where l.ref=$1 and l.kind='CAPTURE' for update of s",
          [r.payment_id],
        );
        if (s) {
          await q("update refund set status='FAILED' where sale=$1", [s.id]);
          await queue(q, "REVIEW_REFUND", s.id, { ref: r.id, failed: true });
        }
      } else if (event === "payment.dispute.created" && d) {
        const [s] = await q(
          "select s.* from sale s join ledger_entry l on l.sale=s.id where l.ref=$1 and l.kind='CAPTURE' for update of s",
          [d.payment_id],
        );
        if (s) {
          await q("update sale set payment_status='DISPUTED' where id=$1", [
            s.id,
          ]);
          await queue(q, "REVIEW_DISPUTE", s.id, {
            dispute: d.id,
            amount: d.amount,
          });
        }
      }
      await q("update webhook_inbox set processed=true where id=$1", [row.id]);
    }
    return rows.length;
  });
}

export function razorpayClient(
  db: Store,
  key: string,
  secret: string,
  mode: "test" | "live" = "test",
) {
  const expectedPrefix = mode === "live" ? "rzp_live_" : "rzp_test_";
  if (!key.startsWith(expectedPrefix) || !secret)
    throw new Error(`Razorpay ${mode} key (${expectedPrefix}*) and secret required`);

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
    if (!res.ok) throw new Fault("Provider request needs review", 502);
    return res.json();
  }

  async function createSession(sale: string, actor: string) {
    const s = await db(async (q) => {
      const [row] = await q(
        "select * from sale where id=$1 and actor=$2 and status in ('RESERVED','PAYMENT_PENDING') and expires>clock_timestamp() for update",
        [sale, actor],
      );
      if (!row || !row.amount) throw new Fault("Hold unavailable", 409);
      if (row.provider) return row;
      if (row.status === "PAYMENT_PENDING")
        throw new Fault("Order awaiting reconciliation", 409);
      await q("update sale set status='PAYMENT_PENDING' where id=$1", [sale]);
      return row;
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
        throw new Fault(
          "Provider result unknown. Do not retry this payment.",
          502,
        );
      }
    }
    return {
      key,
      mode,
      amount: s.amount,
      order_id: s.provider,
      currency: "INR",
    };
  }

  async function createRefund(
    paymentId: string,
    amount: number,
    reason: string,
    saleId: string,
  ) {
    const res = z
      .object({ id: z.string(), status: z.string() })
      .parse(
        await call(`payments/${encodeURIComponent(paymentId)}/refund`, {
          amount,
          notes: { sale_id: saleId, reason: reason.slice(0, 200) },
          receipt: `ref-${saleId}`.slice(0, 40),
        }),
      );
    return res;
  }

  return { createSession, createRefund, mode };
}

export function testGateway(db: Store, key: string, secret: string) {
  return razorpayClient(db, key, secret, "test").createSession;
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
