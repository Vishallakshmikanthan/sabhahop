import { createHmac, createHash, randomUUID as id, randomBytes } from "node:crypto";
import { z } from "zod";
import { layout, type Show, type Seat } from "../../packages/domain/model";
import {
  compileSeatingPlan,
  seatingPlanSchema,
} from "../../packages/domain/seating";
import type { Query, Row, Store } from "./store";

export class Fault extends Error {
  constructor(
    message: string,
    public code = 409,
  ) {
    super(message);
  }
}

export type DispatchContext = {
  email?: string;
  name?: string;
  admin?: boolean;
  query?: URLSearchParams;
};

export type CommerceOptions = {
  onCatalogueDirty?: () => Promise<void>;
  dispatchRefund?: (
    paymentId: string,
    amount: number,
    reason: string,
    saleId: string,
  ) => Promise<{ id: string; status: string } | null>;
};

function check(v: unknown, message = "Access denied", code = 403): asserts v {
  if (!v) throw new Fault(message, code);
}

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");

function maskEmail(email: string) {
  const [user, domain] = (email || "").split("@");
  if (!user || !domain) return "Guest";
  return user.slice(0, 2) + "***@" + domain;
}

const text = z.string().trim().min(1).max(180);
const draft = z
  .object({
    artist: text,
    venue: text,
    area: text,
    date: z.iso.date(),
    start: z.int().min(0).max(1438),
    end: z.int().min(1).max(1439),
    form: text,
    mode: z.enum(["Listing", "RSVP", "General", "Reserved"]),
    price: z.int().min(0).max(1000000),
    capacity: z.int().min(1).max(1000),
    policy: text,
    details: z.string().max(500).default(""),
    venue_id: z.string().max(80).optional(),
    layout_version: z.string().max(80).optional(),
    seating_plan: seatingPlanSchema.optional(),
    max_per_order: z.int().min(1).max(10).default(6),
    fee_bps: z.int().min(0).max(2000).default(0),
    tax_bps: z.int().min(0).max(3000).default(0),
    sale_starts_at: z.string().nullable().optional(),
    sale_ends_at: z.string().nullable().optional(),
  })
  .refine(
    (d) =>
      d.start < d.end &&
      (["General", "Reserved"].includes(d.mode) ? d.price > 0 : d.price === 0),
  );

const rescheduleSchema = z
  .object({
    rev: z.int().min(1),
    date: z.iso.date(),
    start: z.int().min(0).max(1438),
    end: z.int().min(1).max(1439),
    venue: text.optional(),
    area: text.optional(),
    note: text,
  })
  .refine((d) => d.start < d.end);

const orgCreateSchema = z.object({
  name: text,
  contact_email: z.string().trim().email(),
  phone: z.string().trim().max(40).default(""),
});

const inviteSchema = z.object({
  email: z.string().trim().email(),
  role: z.enum(["manager", "finance", "door"]),
});

const venueSchema = z.object({
  name: text,
  area: text,
  address: z.string().trim().max(240).default(""),
  useDefaultLayout: z.boolean().default(true),
  seats: z
    .array(
      z.object({
        id: text,
        row: z.string().min(1).max(4),
        x: z.number(),
        y: z.number(),
        z: z.number(),
        accessible: z.boolean().default(false),
        section: text,
        price: z.int().min(100).max(1000000),
      }),
    )
    .optional(),
  stage: z.tuple([z.number(), z.number(), z.number()]).optional(),
});

const order = z.object({
  event: text,
  key: z.uuid(),
  seats: z.array(text).max(10).default([]),
  qty: z.int().min(1).max(10),
  amount: z.int().min(0),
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

async function isPaused(q: Query, key: "sales" | "issuance" | "transfers") {
  const rows = await q("select paused from platform_control where key=$1", [
    key,
  ]);
  return !!rows[0]?.paused;
}

async function resolveLayout(
  q: Query,
  version: string | null | undefined,
): Promise<{
  version: string;
  verified: boolean;
  stage: number[];
  seats: Seat[];
} | null> {
  if (!version) return null;
  const [custom] = await q(
    "select version,verified,stage,seats from venue_layout_version where version=$1",
    [version],
  );
  if (custom) {
    return {
      version: custom.version,
      verified: !!custom.verified,
      stage: custom.stage,
      seats: custom.seats,
    };
  }
  if (version === layout.version) {
    return {
      version: layout.version,
      verified: layout.verified,
      stage: layout.stage,
      seats: layout.seats,
    };
  }
  return null;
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
    for (const name of r.snapshot.seats || [])
      seats[name] = ["RESERVED", "PAYMENT_PENDING"].includes(r.status)
        ? "Held"
        : "Sold";
  }
  return { used, seats };
}

function computeTotals(subtotal: number, feeBps: number, taxBps: number) {
  const platformFee = Math.round((subtotal * (feeBps || 0)) / 10000);
  const tax = Math.round((platformFee * (taxBps || 0)) / 10000);
  return { subtotal, platformFee, tax, total: subtotal + platformFee + tax };
}

export function commerce(
  db: Store,
  secret: string,
  sandbox = false,
  options: CommerceOptions = {},
) {
  check(secret.length >= 32, "Ticket signing key required");
  const token = (ticket: string) =>
    createHmac("sha256", secret).update(ticket).digest("base64url");

  async function capture(q: Query, s: Row, ref: string, amount: number) {
    if ((await q("select ref from ledger_entry where ref=$1", [ref])).length)
      return;
    await q(
      "insert into provider_payment(id,sale,provider_order_id,amount,currency,status,raw) values($1,$2,$3,$4,'INR','captured',$5) on conflict do nothing",
      [ref, s.id, s.provider || null, amount, JSON.stringify({ ref, amount })],
    );
    await q(
      "insert into ledger_entry(ref,sale,kind,amount) values($1,$2,'CAPTURE',$3)",
      [ref, s.id, amount],
    );

    const issuancePaused = await isPaused(q, "issuance");
    const amountMatches = s.amount === amount;
    const holdUnexpired =
      ["RESERVED", "PAYMENT_PENDING"].includes(s.status) &&
      (
        await q(
          "select expires>clock_timestamp() as valid from sale where id=$1",
          [s.id],
        )
      )[0].valid;

    let canFulfill = amountMatches && !issuancePaused && holdUnexpired;

    // Late capture after hold expired: lock event inventory atomically and
    // fulfill only if stock/seats are still free and policy permits; otherwise REVIEW.
    if (
      amountMatches &&
      !issuancePaused &&
      !holdUnexpired &&
      ["RESERVED", "PAYMENT_PENDING", "EXPIRED"].includes(s.status)
    ) {
      const [p] = await q(
        "select p.*,o.sales_paused from performance p join organization o on o.id=p.org where p.id=$1 for update of p",
        [s.event],
      );
      if (p && p.state === "PUBLISHED" && !p.sales_paused) {
        const stock = await inventory(q, p.id);
        const seats: string[] = s.snapshot.seats || [];
        const seatsFree = seats.every((name) => !stock.seats[name]);
        if (stock.used + s.snapshot.qty <= p.capacity && seatsFree) {
          canFulfill = true;
        }
      }
    }

    if (!canFulfill) {
      await queue(q, "REVIEW_CAPTURE", s.id, { ref, amount });
      if (["RESERVED", "PAYMENT_PENDING", "EXPIRED"].includes(s.status)) {
        await q(
          "update sale set status='REVIEW',payment_status='CAPTURED',provider_payment_id=$2 where id=$1",
          [s.id, ref],
        );
      }
      return;
    }

    await q(
      "update sale set status='CONFIRMED',payment_status='CAPTURED',provider_payment_id=$2 where id=$1",
      [s.id, ref],
    );
    for (let i = 0; i < s.snapshot.qty; i++) {
      const t = id();
      await q("insert into ticket values($1,$2,$3,$4,'ACTIVE')", [
        t,
        s.id,
        s.snapshot.seats[i] || "GA-" + (i + 1),
        digest(token(t)),
      ]);
    }
    await queue(q, "RECEIPT", s.id, { ref, amount });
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
    const isFree = s.amount === 0;
    if (isFree) {
      await q(
        "update sale set status='REFUNDED',payment_status='REFUNDED' where id=$1",
        [s.id],
      );
      await q(
        "insert into refund(sale,amount,reason,confirmed,actor,status,confirmed_at) values($1,0,$2,true,$3,'CONFIRMED',now()) on conflict (sale) do nothing",
        [s.id, reason, actor],
      );
      await audit(q, actor, s.id, "RSVP_CANCELLED", { reason });
      return;
    }
    await q("update sale set status='REFUND_PENDING' where id=$1", [s.id]);
    await q(
      "insert into refund(sale,amount,reason,actor,status) values($1,$2,$3,$4,'PENDING') on conflict (sale) do nothing",
      [s.id, s.amount, reason, actor],
    );
    await queue(q, used.length ? "REVIEW_REFUND" : "REFUND", s.id, {
      paymentId: s.provider_payment_id,
      amount: s.amount,
      reason,
    });
    await audit(q, actor, s.id, "REFUND_PENDING", { reason, amount: s.amount });
  }

  async function dispatch(
    method: string,
    path: string,
    body: Row,
    actor: string,
    org = "lotus",
    ctx: DispatchContext = {},
  ) {
    let catalogueDirty = false;
    const pendingRefund: {
      value: {
        saleId: string;
        paymentId: string;
        amount: number;
        reason: string;
      } | null;
    } = { value: null };

    const result = await db(async (q) => {
      const get = method === "GET";
      if (get && path === "/published") {
        const rows = await q(
          "select p.data,p.capacity,p.max_per_order,p.fee_bps,p.tax_bps,p.sale_starts_at,p.sale_ends_at,p.reschedule_note,p.org,o.name as org_name,v.verified as layout_verified from performance p join organization o on o.id=p.org left join venue_layout_version v on v.version=p.layout_version where p.state='PUBLISHED' and o.verified=true",
        );
        return rows.map((r) => ({
          ...(r.data as Show),
          org: r.org,
          orgName: r.org_name,
          verifiedLayout: !!r.layout_verified,
          maxPerOrder: r.max_per_order ?? 6,
          feeBps: r.fee_bps ?? 0,
          taxBps: r.tax_bps ?? 0,
          saleStartsAt: r.sale_starts_at
            ? new Date(r.sale_starts_at).toISOString()
            : null,
          saleEndsAt: r.sale_ends_at
            ? new Date(r.sale_ends_at).toISOString()
            : null,
          rescheduleNote: r.reschedule_note || "",
        }));
      }

      const [, root, key, op, action] = path.split("/");

      if (get && root === "events" && op === "inventory") {
        const [event] = await q(
          "select p.capacity,p.data,p.layout_version,p.sale_starts_at,p.sale_ends_at,p.max_per_order,p.fee_bps,p.tax_bps,o.sales_paused,o.verified,o.paid from performance p join organization o on o.id=p.org where p.id=$1 and p.state='PUBLISHED'",
          [key],
        );
        check(event, "Event unavailable", 404);
        const stock = await inventory(q, key);
        const layoutDef = await resolveLayout(
          q,
          event.layout_version || event.data.layout,
        );
        const salesPaused =
          event.sales_paused || (await isPaused(q, "sales"));
        const now = Date.now();
        const startsAt = event.sale_starts_at
          ? Date.parse(event.sale_starts_at)
          : null;
        const endsAt = event.sale_ends_at
          ? Date.parse(event.sale_ends_at)
          : null;
        const remaining = Math.max(0, event.capacity - stock.used);
        let ticketingStatus = "OPEN";
        if (event.data.mode === "Listing") ticketingStatus = "LISTING_ONLY";
        else if (salesPaused || !event.verified) ticketingStatus = "PAUSED";
        else if (event.data.price > 0 && !event.paid)
          ticketingStatus = "CLOSED";
        else if (startsAt && now < startsAt) ticketingStatus = "NOT_STARTED";
        else if (endsAt && now > endsAt) ticketingStatus = "ENDED";
        else if (remaining <= 0) ticketingStatus = "SOLD_OUT";

        return {
          ...stock,
          capacity: event.capacity,
          remaining,
          layout: layoutDef?.version ?? event.data.layout ?? null,
          verifiedLayout: !!layoutDef?.verified,
          stage: layoutDef?.stage ?? null,
          seatsSpec: layoutDef?.seats ?? null,
          ticketingStatus,
          maxPerOrder: event.max_per_order ?? 6,
          feeBps: event.fee_bps ?? 0,
          taxBps: event.tax_bps ?? 0,
          saleStartsAt: event.sale_starts_at
            ? new Date(event.sale_starts_at).toISOString()
            : null,
          saleEndsAt: event.sale_ends_at
            ? new Date(event.sale_ends_at).toISOString()
            : null,
        };
      }

      check(actor, "Sign in required", 401);

      // Organization discovery & registration (for any authenticated user)
      if (root === "organizations") {
        if (get && key === "mine") {
          const orgs = await q(
            "select o.*,m.role from membership m join organization o on o.id=m.org where m.actor=$1 order by o.created_at asc, o.id asc",
            [actor],
          );
          const pendingAdminOrgs = ctx.admin
            ? await q(
                "select * from organization order by verified asc, created_at desc",
              )
            : [];
          const controls = await q(
            "select key,paused,reason,updated_at from platform_control order by key",
          );
          return { orgs, pendingAdminOrgs, admin: !!ctx.admin, controls };
        }
        if (method === "POST" && !key) {
          const input = orgCreateSchema.parse(body);
          const orgId = "org-" + id().slice(0, 8);
          await q(
            "insert into organization(id,name,verified,paid,contact_email,phone,verification_status) values($1,$2,false,false,$3,$4,'PENDING')",
            [orgId, input.name, input.contact_email, input.phone],
          );
          await q("insert into membership(actor,org,role) values($1,$2,'owner')", [
            actor,
            orgId,
          ]);
          await audit(q, actor, orgId, "ORG_CREATED", input);
          return { id: orgId, name: input.name, verified: false, paid: false };
        }
      }

      // Accept staff invitation (for any authenticated user)
      if (root === "invitations" && key === "accept" && method === "POST") {
        const code = text.parse(body.code).toUpperCase();
        const [inv] = await q(
          "select * from invitation where code=$1 for update",
          [code],
        );
        check(inv && !inv.accepted_by, "Invitation invalid or already used", 404);
        const unexpired = (
          await q("select expires_at>clock_timestamp() as ok from invitation where id=$1", [
            inv.id,
          ])
        )[0].ok;
        check(unexpired, "Invitation expired", 409);
        if (ctx.email) {
          check(
            ctx.email.toLowerCase() === inv.email.toLowerCase(),
            "Invitation belongs to a different email address",
            403,
          );
        }
        await q(
          "insert into membership(actor,org,role) values($1,$2,$3) on conflict(actor,org) do update set role=excluded.role",
          [actor, inv.org, inv.role],
        );
        await q(
          "update invitation set accepted_by=$2,accepted_at=now() where id=$1",
          [inv.id, actor],
        );
        await audit(q, actor, inv.org, "INVITATION_ACCEPTED", {
          role: inv.role,
        });
        return { org: inv.org, role: inv.role };
      }

      // Platform admin endpoints
      if (root === "admin") {
        check(ctx.admin, "Platform admin access required", 403);
        if (method === "POST" && key === "organizations" && action === "verify") {
          const verified = body.verified !== false;
          const paid = !!body.paid && verified;
          const notes = String(body.notes || "").slice(0, 300);
          const rows = await q(
            "update organization set verified=$2,paid=$3,verification_status=$4,verification_notes=$5,verified_by=$6,verified_at=now() where id=$1 returning *",
            [
              op,
              verified,
              paid,
              verified ? "VERIFIED" : "SUSPENDED",
              notes,
              ctx.email || actor,
            ],
          );
          check(rows.length, "Organization not found", 404);
          await audit(q, actor, op, "ORG_VERIFIED", { verified, paid, notes });
          catalogueDirty = true;
          return rows[0];
        }
        if (method === "POST" && key === "layouts" && action === "verify") {
          const verified = body.verified !== false;
          const rows = await q(
            "update venue_layout_version set verified=$2 where version=$1 returning version,verified",
            [op, verified],
          );
          check(rows.length, "Layout version not found", 404);
          await audit(q, actor, op, "LAYOUT_VERIFIED", { verified });
          return rows[0];
        }
      }

      // Resolve membership for selected org (or fallback to user's first org if default 'lotus' not joined)
      let activeOrg = org;
      let [member] = await q(
        "select m.*,o.name,o.verified,o.paid,o.sales_paused,o.verification_status,o.contact_email from membership m join organization o on m.org=o.id where m.actor=$1 and m.org=$2",
        [actor, activeOrg],
      );
      if (!member && org === "lotus") {
        const first = await q(
          "select m.*,o.name,o.verified,o.paid,o.sales_paused,o.verification_status,o.contact_email from membership m join organization o on m.org=o.id where m.actor=$1 order by o.created_at asc limit 1",
          [actor],
        );
        if (first.length) {
          member = first[0];
          activeOrg = member.org;
        }
      }

      const owner = member?.role === "owner",
        manager = owner || member?.role === "manager",
        finance = owner || member?.role === "finance";

      // Finance & platform control endpoints
      if (root === "finance") {
        if (method === "POST" && key === "controls") {
          check(ctx.admin || finance, "Finance or admin access required", 403);
          const controlKey = z
            .enum(["sales", "issuance", "transfers"])
            .parse(body.key);
          const paused = !!body.paused;
          const reason = String(body.reason || "").slice(0, 240);
          await q(
            "insert into platform_control(key,paused,reason,updated_by,updated_at) values($1,$2,$3,$4,now()) on conflict(key) do update set paused=$2,reason=$3,updated_by=$4,updated_at=now()",
            [controlKey, paused, reason, ctx.email || actor],
          );
          await audit(q, actor, controlKey, "CONTROL_UPDATED", {
            paused,
            reason,
          });
          return { key: controlKey, paused, reason };
        }
        if (method === "POST" && key === "reconcile") {
          check(finance, "Finance access required", 403);
          const rows = z
            .array(z.object({ ref: text, amount: z.int() }))
            .parse(body.rows || []);
          const entries = await q(
            "select l.* from ledger_entry l join sale s on s.id=l.sale join performance p on p.id=s.event where p.org=$1 and l.ref not like 'free-%' and l.ref not like 'test-%'",
            [activeOrg],
          );
          const missing = entries.filter(
            (e) => !rows.some((r) => r.ref === e.ref && r.amount === e.amount),
          );
          const unknown = rows.filter(
            (r) => !entries.some((e) => e.ref === r.ref),
          );
          const matchedCount = entries.length - missing.length;
          const variancePaise =
            missing.reduce((a, b) => a + b.amount, 0) -
            unknown.reduce((a, b) => a + b.amount, 0);
          for (const e of missing)
            await queue(q, "REVIEW_SETTLEMENT", e.sale, { ref: e.ref });
          const runId = "rec-" + id().slice(0, 8);
          await q(
            "insert into reconciliation_run(id,actor,matched_count,missing,unknown,variance_paise) values($1,$2,$3,$4,$5,$6)",
            [
              runId,
              ctx.email || actor,
              matchedCount,
              JSON.stringify(missing.map((e) => e.ref)),
              JSON.stringify(unknown),
              variancePaise,
            ],
          );
          await audit(q, actor, runId, "RECONCILE", {
            matchedCount,
            missing: missing.length,
            unknown: unknown.length,
            variancePaise,
          });
          return {
            id: runId,
            matchedCount,
            missing: missing.map((e) => e.ref),
            unknown,
            variancePaise,
          };
        }
      }

      if (root === "organizer") {
        check(member);
        if (get && key === "dashboard") {
          const events = await q(
            "select * from performance where org=$1 and ($2 or id in (select event from assignment where actor=$3)) order by updated_at desc nulls last, id asc",
            [activeOrg, member.role !== "door", actor],
          );
          const orders = finance
            ? await q(
                "select s.id,s.event,s.amount,s.subtotal,s.platform_fee,s.tax,s.status,s.payment_status,s.buyer_email,s.created_at,(select count(*) from ticket t where t.sale=s.id and t.state='CHECKED_IN') scans from sale s join performance p on p.id=s.event where p.org=$1 order by s.created_at desc nulls last",
                [activeOrg],
              )
            : [];
          const issues = finance
            ? await q(
                "select o.id,o.kind,o.entity,o.data,o.created as created_at from outbox o join sale s on s.id=o.entity join performance p on p.id=s.event where p.org=$1 and o.kind like 'REVIEW%' and o.sent is null order by o.id desc",
                [activeOrg],
              )
            : [];
          const team = manager
            ? await q(
                "select actor,role from membership where org=$1 order by role,actor",
                [activeOrg],
              )
            : [];
          const invitations = owner
            ? await q(
                "select id,email,role,code,expires_at,accepted_at from invitation where org=$1 order by created_at desc limit 20",
                [activeOrg],
              )
            : [];
          const venues = manager
            ? await q(
                "select v.*, (select coalesce(json_agg(json_build_object('version',l.version,'verified',l.verified,'seatCount',jsonb_array_length(l.seats))), '[]'::json) from venue_layout_version l where l.venue_id=v.id) as layouts from venue v where v.org=$1 order by v.created_at desc",
                [activeOrg],
              )
            : [];
          const controls = finance
            ? await q(
                "select key,paused,reason,updated_at from platform_control order by key",
              )
            : [];
          const reconciliations = finance
            ? await q(
                "select * from reconciliation_run order by created_at desc limit 10",
              )
            : [];
          const auditLog = finance
            ? await q(
                "select id,actor,entity,action,created as created_at from audit_event order by id desc limit 25",
                [],
              )
            : [];
          return {
            org: activeOrg,
            events,
            orders: orders.map((o) => ({
              ...o,
              buyer: maskEmail(o.buyer_email || ""),
              buyer_email: undefined,
            })),
            issues,
            team,
            invitations,
            venues,
            controls,
            reconciliations,
            auditLog,
            role: member.role,
            verified: member.verified,
            paid: member.paid,
            verificationStatus: member.verification_status,
            salesPaused: !!member.sales_paused,
            name: member.name,
          };
        }

        // Staff invitations
        if (method === "POST" && key === "invitations") {
          check(owner, "Only organization owners can invite staff", 403);
          const input = inviteSchema.parse(body);
          const invId = "inv-" + id().slice(0, 8);
          const code = randomBytes(6).toString("hex").toUpperCase();
          await q(
            "insert into invitation(id,org,email,role,code,invited_by,expires_at) values($1,$2,$3,$4,$5,$6,now()+interval '7 days')",
            [invId, activeOrg, input.email.toLowerCase(), input.role, code, actor],
          );
          await audit(q, actor, invId, "STAFF_INVITED", input);
          return { id: invId, code, email: input.email, role: input.role };
        }

        // Venues & frozen layout versions
        if (method === "POST" && key === "venues") {
          check(manager, "Manager or owner required", 403);
          const input = venueSchema.parse(body);
          const venueId = "ven-" + id().slice(0, 8);
          await q(
            "insert into venue(id,org,name,area,address) values($1,$2,$3,$4,$5)",
            [venueId, activeOrg, input.name, input.area, input.address],
          );
          const version =
            venueId + "-v1";
          const seatsData =
            input.seats && input.seats.length
              ? input.seats
              : input.useDefaultLayout
                ? layout.seats
                : [];
          if (seatsData.length) {
            await q(
              "insert into venue_layout_version(version,venue_id,org,verified,stage,seats,created_by) values($1,$2,$3,$4,$5,$6,$7)",
              [
                version,
                venueId,
                activeOrg,
                !!sandbox || !!ctx.admin,
                JSON.stringify(input.stage || layout.stage),
                JSON.stringify(seatsData),
                actor,
              ],
            );
          }
          await audit(q, actor, venueId, "VENUE_CREATED", {
            name: input.name,
            version: seatsData.length ? version : null,
          });
          return {
            id: venueId,
            name: input.name,
            layoutVersion: seatsData.length ? version : null,
          };
        }

        // Pause/resume organization sales
        if (method === "POST" && key === "pause") {
          check(owner, "Only organization owner can pause sales", 403);
          const paused = !!body.paused;
          await q("update organization set sales_paused=$2 where id=$1", [
            activeOrg,
            paused,
          ]);
          await audit(q, actor, activeOrg, "ORG_SALES_PAUSED", { paused });
          return { org: activeOrg, salesPaused: paused };
        }

        // Door staff event assignments
        if (
          method === "POST" &&
          key === "events" &&
          op &&
          action === "assignments"
        ) {
          check(manager, "Manager or owner required", 403);
          const staffActor = text.parse(body.actor);
          const [ev] = await q(
            "select id from performance where id=$1 and org=$2",
            [op, activeOrg],
          );
          check(ev, "Event not found", 404);
          const [staff] = await q(
            "select role from membership where actor=$1 and org=$2",
            [staffActor, activeOrg],
          );
          check(staff, "User is not a member of this organization", 404);
          await q(
            "insert into assignment(actor,event) values($1,$2) on conflict do nothing",
            [staffActor, op],
          );
          await audit(q, actor, op, "DOOR_ASSIGNED", { staffActor });
          return { event: op, actor: staffActor };
        }

        // Event CRUD & lifecycle
        check(!get && manager && key === "events");
        const eid = op || "org-" + id();
        const [current] = await q(
          "select * from performance where id=$1 and org=$2 for update",
          [eid, activeOrg],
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
            if (current.data.mode === "Reserved") {
              const layoutDef = await resolveLayout(
                q,
                current.layout_version || current.data.layout,
              );
              check(
                sandbox || !!layoutDef?.verified,
                "A verified layout is required",
                409,
              );
            }
            check(
              !current.data.price || member.paid,
              "Paid sales require organizer payout approval",
              409,
            );
          }
          const nextState = action === "review" ? "REVIEW" : "PUBLISHED";
          await q(
            "update performance set state=$1,rev=rev+1,updated_at=now() where id=$2",
            [nextState, eid],
          );
          await q(
            "insert into event_revision(event,rev,actor,snapshot,change_summary) values($1,$2,$3,$4,$5)",
            [eid, current.rev + 1, actor, JSON.stringify(current.data), nextState],
          );
          await queue(q, action === "publish" ? "CATALOGUE_SYNC" : action, eid);
          if (action === "publish") catalogueDirty = true;
        } else if (action === "reschedule") {
          check(owner && current.state === "PUBLISHED");
          const input = rescheduleSchema.parse(body);
          const nextData = {
            ...current.data,
            date: input.date,
            start: input.start,
            end: input.end,
            venue: input.venue || current.data.venue,
            area: input.area || current.data.area,
            rescheduleNote: input.note,
          };
          await q(
            "update performance set data=$2,reschedule_note=$3,rev=rev+1,updated_at=now() where id=$1",
            [eid, JSON.stringify(nextData), input.note],
          );
          await q(
            "insert into event_revision(event,rev,actor,snapshot,change_summary) values($1,$2,$3,$4,$5)",
            [
              eid,
              current.rev + 1,
              actor,
              JSON.stringify(nextData),
              "RESCHEDULED: " + input.note,
            ],
          );
          const sales = await q(
            "select id from sale where event=$1 and status='CONFIRMED'",
            [eid],
          );
          for (const sale of sales)
            await queue(q, "RESCHEDULE_NOTICE", sale.id, { note: input.note });
          await queue(q, "CATALOGUE_SYNC", eid);
          catalogueDirty = true;
        } else if (action === "complete") {
          check(owner && current.state === "PUBLISHED");
          await q(
            "update performance set state='COMPLETED',rev=rev+1,updated_at=now() where id=$1",
            [eid],
          );
          await q(
            "insert into event_revision(event,rev,actor,snapshot,change_summary) values($1,$2,$3,$4,'COMPLETED')",
            [eid, current.rev + 1, actor, JSON.stringify(current.data)],
          );
          await queue(q, "CATALOGUE_SYNC", eid);
          catalogueDirty = true;
        } else if (action === "cancel") {
          check(owner && current.state === "PUBLISHED");
          await q(
            "update performance set state='CANCELLED',rev=rev+1,updated_at=now() where id=$1",
            [eid],
          );
          await q(
            "insert into event_revision(event,rev,actor,snapshot,change_summary) values($1,$2,$3,$4,'CANCELLED')",
            [eid, current.rev + 1, actor, JSON.stringify(current.data)],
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
          await queue(q, "CATALOGUE_SYNC", eid);
          catalogueDirty = true;
        } else {
          check(
            !action &&
              (op
                ? method === "PATCH" && current.state === "DRAFT"
                : method === "POST"),
          );
          const d = draft.parse(body);
          let chosenLayout: string | null = null;
          let chosenVenueId: string | null = d.venue_id || null;
          let resolvedCapacity = d.capacity;
          let resolvedPrice = d.price;
          if (d.mode === "Reserved") {
            if (d.seating_plan) {
              const compiled = compileSeatingPlan(d.seating_plan);
              if (!chosenVenueId) {
                const [existingVenue] = await q(
                  "select id from venue where org=$1 and name=$2 limit 1",
                  [activeOrg, d.venue],
                );
                if (existingVenue) {
                  chosenVenueId = existingVenue.id;
                } else {
                  chosenVenueId = "ven-" + id().slice(0, 8);
                  await q(
                    "insert into venue(id,org,name,area,address) values($1,$2,$3,$4,'')",
                    [chosenVenueId, activeOrg, d.venue, d.area],
                  );
                }
              }
              chosenLayout = "plan-" + id().slice(0, 8);
              await q(
                "insert into venue_layout_version(version,venue_id,org,verified,stage,seats,created_by) values($1,$2,$3,$4,$5,$6,$7)",
                [
                  chosenLayout,
                  chosenVenueId,
                  activeOrg,
                  !!member.verified || !!sandbox || !!ctx.admin,
                  JSON.stringify(compiled.stage),
                  JSON.stringify(compiled.seats),
                  actor,
                ],
              );
              resolvedCapacity = compiled.seats.length;
              resolvedPrice = compiled.minPrice;
            } else {
              const ver = d.layout_version || layout.version;
              const layoutDef = await resolveLayout(q, ver);
              check(layoutDef, "Unknown venue layout version", 400);
              chosenLayout = layoutDef.version;
              resolvedCapacity = layoutDef.seats.length;
              resolvedPrice = Math.min(...layoutDef.seats.map((s) => s.price));
            }
          }
          const data = {
            artist: d.artist,
            venue: d.venue,
            area: d.area,
            date: d.date,
            start: d.start,
            end: d.end,
            form: d.form,
            mode: d.mode,
            price: resolvedPrice,
            capacity: resolvedCapacity,
            policy: d.policy,
            details: d.details,
            id: eid,
            org: activeOrg,
            admission:
              d.mode === "Listing"
                ? "Unknown"
                : resolvedPrice
                  ? "Ticketed"
                  : "Non-ticketed",
            layout: chosenLayout,
          };
          if (op) {
            await q(
              "update performance set data=$3,capacity=$4,venue_id=$5,layout_version=$6,max_per_order=$7,fee_bps=$8,tax_bps=$9,sale_starts_at=$10,sale_ends_at=$11,rev=rev+1,updated_at=now() where id=$1 and org=$2",
              [
                eid,
                activeOrg,
                JSON.stringify(data),
                resolvedCapacity,
                chosenVenueId,
                chosenLayout,
                d.max_per_order,
                d.fee_bps,
                d.tax_bps,
                d.sale_starts_at || null,
                d.sale_ends_at || null,
              ],
            );
          } else {
            await q(
              "insert into performance(id,org,data,capacity,state,venue_id,layout_version,max_per_order,fee_bps,tax_bps,sale_starts_at,sale_ends_at) values($1,$2,$3,$4,'DRAFT',$5,$6,$7,$8,$9,$10,$11)",
              [
                eid,
                activeOrg,
                JSON.stringify(data),
                resolvedCapacity,
                chosenVenueId,
                chosenLayout,
                d.max_per_order,
                d.fee_bps,
                d.tax_bps,
                d.sale_starts_at || null,
                d.sale_ends_at || null,
              ],
            );
          }
          await q(
            "insert into event_revision(event,rev,actor,snapshot,change_summary) values($1,$2,$3,$4,$5)",
            [
              eid,
              op ? current.rev + 1 : 1,
              actor,
              JSON.stringify(data),
              op ? "DRAFT_UPDATED" : "DRAFT_CREATED",
            ],
          );
        }
        await audit(q, actor, eid, action || "EDIT", body);
        return { id: eid };
      }

      // Door staff manual order lookup (fallback when QR/camera fails)
      if (get && root === "events" && op === "lookup") {
        const [p] = await q(
          "select * from performance where id=$1 and org=$2 for share",
          [key, activeOrg],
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
        const term = (ctx.query?.get("q") || "").trim().toLowerCase();
        check(term.length >= 2, "Enter at least 2 characters to look up", 400);
        const sales = await q(
          "select id,status,buyer_email,buyer_name,snapshot from sale where event=$1 and status in ('CONFIRMED','REFUND_PENDING','REFUNDED') and (lower(id) like $2 or lower(coalesce(buyer_email,'')) like $2 or lower(coalesce(buyer_name,'')) like $2) order by created_at desc limit 15",
          [key, `%${term}%`],
        );
        const results = [];
        for (const s of sales) {
          const tickets = await q(
            "select id,seat,state from ticket where sale=$1 order by seat",
            [s.id],
          );
          results.push({
            id: s.id,
            shortId: s.id.slice(0, 8),
            status: s.status,
            buyer: maskEmail(s.buyer_email || ""),
            qty: s.snapshot.qty,
            tickets: tickets.map((t) => ({
              seat: t.seat,
              state: t.state,
              token: t.state === "ACTIVE" ? token(t.id) : undefined,
            })),
          });
        }
        await audit(q, actor, key, "DOOR_LOOKUP", { count: results.length });
        return { orders: results };
      }

      if (root === "orders" && get) {
        await q(
          "update sale set status='EXPIRED' where actor=$1 and status in ('RESERVED','PAYMENT_PENDING') and expires<=clock_timestamp()",
          [actor],
        );
        const orders = await q(
          "select * from sale where actor=$1 and ($2::text is null or id=$2) order by created_at desc nulls last, expires desc",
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
        check(
          !(await isPaused(q, "sales")),
          "Ticket sales are temporarily paused.",
          503,
        );
        const [p] = await q(
          "select p.*,o.verified,o.paid,o.sales_paused from performance p join organization o on o.id=p.org where p.id=$1 for update of p",
          [input.event],
        );
        check(
          p?.verified &&
            !p.sales_paused &&
            p.state === "PUBLISHED" &&
            p.data.mode !== "Listing" &&
            (!p.data.price || p.paid),
          "Sales closed",
          409,
        );
        const now = Date.now();
        if (p.sale_starts_at && now < Date.parse(p.sale_starts_at))
          throw new Fault("Ticket sales have not opened yet.", 409);
        if (p.sale_ends_at && now > Date.parse(p.sale_ends_at))
          throw new Fault("Ticket sales have ended.", 409);
        check(
          input.qty <= (p.max_per_order || 6),
          `Maximum ${p.max_per_order || 6} places per order.`,
          400,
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
        let subtotal = p.data.price * input.qty;
        const layoutVersion = p.layout_version || p.data.layout;
        if (layoutVersion) {
          const layoutDef = await resolveLayout(q, layoutVersion);
          check(
            layoutDef &&
              input.seats.length === input.qty &&
              new Set(input.seats).size === input.qty,
            "Choose distinct seats",
            400,
          );
          subtotal = 0;
          for (const name of input.seats) {
            const seat = layoutDef.seats.find((a) => a.id === name);
            check(
              seat && !stock.seats[name],
              name + " unavailable. Review your selection.",
              409,
            );
            subtotal += seat.price;
          }
        } else check(!input.seats.length, "General admission only", 400);

        const totals = computeTotals(subtotal, p.fee_bps || 0, p.tax_bps || 0);
        check(
          totals.total === input.amount,
          "Price changed. Please review.",
          409,
        );
        const snapshot = {
          show: p.data,
          layout: layoutVersion || null,
          seats: input.seats,
          qty: input.qty,
          subtotal: totals.subtotal,
          fees: totals.platformFee,
          tax: totals.tax,
          policy: p.data.policy,
        };
        const [sale] = await q(
          "insert into sale(id,actor,event,request,snapshot,amount,status,expires,buyer_email,buyer_name,subtotal,platform_fee,tax,payment_status) values($1,$2,$3,$4,$5,$6,'RESERVED',clock_timestamp()+interval '10 minutes',$7,$8,$9,$10,$11,$12) returning *",
          [
            id(),
            actor,
            p.id,
            input.key,
            JSON.stringify(snapshot),
            totals.total,
            ctx.email || "",
            ctx.name || "",
            totals.subtotal,
            totals.platformFee,
            totals.tax,
            totals.total === 0 ? "CAPTURED" : "PENDING",
          ],
        );
        if (!totals.total) {
          await capture(q, sale, "free-" + sale.id, 0);
          sale.status = "CONFIRMED";
          sale.payment_status = "CAPTURED";
        }
        return sale;
      }

      if (root === "orders" && key) {
        const [s] = await q(
          "select s.*,p.org from sale s join performance p on p.id=s.event where s.id=$1 for update of s",
          [key],
        );
        check(s && (s.actor === actor || (finance && activeOrg === s.org)));
        if (op === "simulate") {
          check(sandbox && s.actor === actor);
          if (body.fail) {
            await q("update sale set payment_status='FAILED' where id=$1", [
              key,
            ]);
            return { status: "FAILED" };
          }
          await capture(q, s, "test-" + key, s.amount);
        } else if (op === "refunds") {
          check(
            sandbox || s.actor === actor || (finance && activeOrg === s.org),
          );
          const reason = text.parse(body.reason);
          await refund(q, s, actor, reason);
          if (
            s.amount > 0 &&
            s.provider_payment_id &&
            !s.provider_payment_id.startsWith("free-") &&
            !s.provider_payment_id.startsWith("test-") &&
            options.dispatchRefund
          ) {
            pendingRefund.value = {
              saleId: s.id,
              paymentId: s.provider_payment_id,
              amount: s.amount,
              reason,
            };
          }
        } else if (op === "confirm-refund") {
          check(
            sandbox &&
              finance &&
              activeOrg === s.org &&
              s.status === "REFUND_PENDING",
          );
          await q(
            "update refund set confirmed=true,status='CONFIRMED',provider=$1,confirmed_at=now() where sale=$2",
            ["test-refund-" + key, key],
          );
          await q("insert into ledger_entry values($1,$2,'REFUND',$3)", [
            "test-refund-" + key,
            key,
            -s.amount,
          ]);
          await q(
            "update sale set status='REFUNDED',payment_status='REFUNDED' where id=$1",
            [key],
          );
          await audit(q, actor, key, "REFUNDED");
        } else throw new Fault("Unknown operation", 404);
        return (await q("select status,payment_status from sale where id=$1", [key]))[0];
      }

      if (root === "events" && op === "check-ins") {
        const [p] = await q(
          "select * from performance where id=$1 and org=$2 for share",
          [key, activeOrg],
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

    if (pendingRefund.value && options.dispatchRefund) {
      const pr = pendingRefund.value;
      try {
        const out = await options.dispatchRefund(
          pr.paymentId,
          pr.amount,
          pr.reason,
          pr.saleId,
        );
        if (out?.id) {
          await db((q) =>
            q("update refund set provider=$1 where sale=$2 and provider is null", [
              out.id,
              pr.saleId,
            ]),
          );
        }
      } catch {
        await db((q) =>
          queue(q, "REVIEW_REFUND", pr.saleId, {
            error: "Provider refund dispatch failed",
          }),
        );
      }
    }

    if (catalogueDirty && options.onCatalogueDirty) {
      await options.onCatalogueDirty().catch((e) => {
        console.error("Catalogue projection deferred to outbox:", (e as Error).message);
      });
    }

    return result;
  }

  return { dispatch, capture };
}
