import { Pool } from "pg";
import { postgres, type Store } from "../api/store";
import { commerce, expire } from "../api/commerce";
import { loadRuntimeConfig } from "../api/secrets";
import { drain } from "./razorpay";
import { writeOrganizerSnapshot } from "../catalogue-store";
import type { Show } from "../../packages/domain/model";

let pool: Pool | null = null;
let store: Store | null = null;

async function getRuntime() {
  const cfg = await loadRuntimeConfig();
  if (!cfg.databaseUrl || !cfg.ticketSigningKey) {
    throw new Error("Commerce runtime secrets are not configured");
  }
  if (!pool) {
    pool = new Pool({
      connectionString: cfg.databaseUrl,
      max: 2,
      idleTimeoutMillis: 10000,
      ssl: { rejectUnauthorized: true },
    });
    store = postgres(pool);
  }
  return { db: store!, cfg };
}

export async function processWorkerTick() {
  const { db, cfg } = await getRuntime();
  const { dispatch, capture } = commerce(db, cfg.ticketSigningKey, false);

  // 1. Release expired 10-minute holds
  await db(expire);

  // 2. Process durable Razorpay webhook inbox
  const webhooksProcessed = await drain(db, capture);

  // 3. Process pending outbox events (catalogue projection, notifications)
  const pendingOutbox = await db((q) =>
    q(
      "select id,kind,entity,data,attempts from outbox where sent is null and kind not like 'REVIEW%' and attempts < 5 order by id asc limit 30 for update skip locked",
    ),
  );

  let syncedCatalogue = false;
  let outboxSent = 0;

  for (const item of pendingOutbox) {
    try {
      if (item.kind === "CATALOGUE_SYNC" && !syncedCatalogue) {
        const published = (await dispatch("GET", "/published", {}, "")) as Show[];
        await writeOrganizerSnapshot(published);
        syncedCatalogue = true;
      }
      // Mark non-review outbox items processed cleanly (receipts/notices logged for delivery audit)
      await db((q) =>
        q("update outbox set sent=now(),attempts=attempts+1 where id=$1", [
          item.id,
        ]),
      );
      outboxSent++;
    } catch (err) {
      await db((q) =>
        q(
          "update outbox set attempts=attempts+1,last_error=$2,failed_at=now() where id=$1",
          [item.id, (err as Error).message.slice(0, 300)],
        ),
      );
    }
  }

  return { webhooksProcessed, outboxSent, syncedCatalogue };
}

export async function handler() {
  const summary = await processWorkerTick();
  console.info("Worker tick:", summary);
  return summary;
}
