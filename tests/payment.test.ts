import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { embedded } from "../services/api/store";
import { commerce } from "../services/api/commerce";
import { accept, drain, reconcile } from "../services/worker/razorpay";
test("Signed webhooks, replay, out-of-order failure, mismatched amounts, reconciliation", async (t) => {
  const pg = new PGlite(),
    db = await embedded(pg);
  t.after(() => pg.close());
  const { capture } = commerce(db, "a".repeat(40));
  await db(async (q) => {
    await q("insert into organization values('x','Example',true,true)");
    await q("insert into performance values('e','x','{}',1,'PUBLISHED',1)");
    await q(
      `insert into sale values('s','guest','e','request','{"qty":1,"seats":[]}',20000,'PAYMENT_PENDING',now()+interval '1 hour','order_1')`,
    );
  });
  const secret = "sample-only";
  const send = async (
    id: string,
    amount: number,
    event = "payment.captured",
  ) => {
    const raw = Buffer.from(
      JSON.stringify({
        event,
        payload: {
          payment: {
            entity: {
              id: "pay_1",
              order_id: "order_1",
              amount,
              status: "captured",
              currency: "INR",
              captured: true,
            },
          },
        },
      }),
    );
    const signature = createHmac("sha256", secret).update(raw).digest("hex");
    await assert.rejects(accept(db, raw, signature, id, "wrong"));
    await accept(db, raw, signature, id, secret);
    await drain(db, capture);
  };
  const tickets = () => db((q) => q("select * from ticket"));
  await send("a", 100);
  assert.equal((await tickets()).length, 0);
  await send("b", 20000);
  await send("b", 20000);
  await send("c", 20000);
  await send("d", 20000, "payment.failed");
  assert.equal((await tickets()).length, 1);
  assert.deepEqual((await reconcile(db, [])).missing, ["pay_1"]);
});
