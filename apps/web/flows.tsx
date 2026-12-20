import { useEffect, useState } from "react";
import { ArrowLeft, Armchair } from "lucide-react";
import { api, useSession } from "./client";
import {
  layout,
  cash,
  type HallLayout,
  type Show,
  type Seat,
  times,
  when,
} from "../../packages/domain/model";
export { Planner } from "./Planner";
export { Organizer } from "./Organizer";
import { Hall } from "./Hall";

type Order = {
  gateway?: boolean;
  razorpayMode?: "test" | "live";
  id: string;
  amount: number;
  subtotal?: number;
  platform_fee?: number;
  tax?: number;
  expires: string;
  status: string;
  payment_status?: string;
  snapshot: {
    show: Show;
    seats: string[];
    qty: number;
    fees?: number;
    tax?: number;
  };
  tickets: { seat: string; state: string; token?: string }[];
};

const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Please retry";

function QR({ value }: { value: string }) {
  const [url, set] = useState("");
  useEffect(() => {
    import("qrcode").then((q) => q.toDataURL(value, { width: 216 })).then(set);
  }, [value]);
  return (
    <div>
      {url && <img width="216" alt="Admission QR" src={url} />}
      <details>
        <summary>Manual entry code</summary>
        <code>{value}</code>
      </details>
    </div>
  );
}

export function Orders({ requireAuth }: { requireAuth?: () => void }) {
  const session = useSession();
  const [orders, set] = useState<Order[]>([]),
    [message, msg] = useState("Loading passes…");
  const isProd = !import.meta.env.DEV;

  function load() {
    api("/orders")
      .then((r) => {
        set(r);
        msg(
          r.length
            ? ""
            : isProd
              ? "No bookings yet. Explore verified SabhaHop concerts to RSVP or book tickets."
              : "No bookings yet. Try the demo hall from Explore.",
        );
      })
      .catch((e) => msg(errorText(e)));
  }

  useEffect(() => {
    if (isProd && !session) return;
    load();
  }, [session?.idToken]);

  // Auto-poll if any order is awaiting webhook confirmation
  useEffect(() => {
    if (isProd && !session) return;
    const pending = orders.some((o) =>
      ["PAYMENT_PENDING", "REFUND_PENDING"].includes(o.status),
    );
    if (!pending) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [orders, session?.idToken]);

  if (isProd && !session) {
    return (
      <div className="stack">
        <h2>My Tickets</h2>
        <p>Sign in to view your confirmed bookings, QR passes, and refund status.</p>
        <button className="cta" onClick={requireAuth}>
          Sign in
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="spread">
        <h2>My Tickets</h2>
        <button className="outline" onClick={load}>
          Refresh
        </button>
      </div>
      <p>
        {isProd
          ? `Signed in as ${session?.user.email}. QR passes appear automatically once server payment or RSVP is confirmed.`
          : "Sandbox · No real admission or charges."}
      </p>
      <p role="status">{message}</p>
      <div className="grid">
        {orders.map((o) => {
          const e = o.snapshot.show;
          return (
            <section key={o.id} className="panel pass">
              <small>
                {o.status.replaceAll("_", " ")} · {cash(o.amount)}
                {o.payment_status && o.payment_status !== "CAPTURED"
                  ? " · Payment " + o.payment_status.replaceAll("_", " ")
                  : ""}
              </small>
              <h3>{e.artist}</h3>
              <p>
                {e.venue} · {when(e.date)}
                <br />
                {times(e)} IST
              </p>
              {o.tickets.map((t) => (
                <div key={t.seat}>
                  <strong>
                    {t.seat} · {t.state}
                  </strong>
                  {t.token && (
                    <>
                      <QR value={t.token} />
                      <p>
                        {isProd
                          ? "Present this QR once at the sabha door."
                          : "Present once at the demo door."}
                      </p>
                    </>
                  )}
                </div>
              ))}
              <p>
                Order {o.id.slice(0, 8)} · {o.snapshot.qty} places
              </p>
              {o.status === "CONFIRMED" && (
                <button
                  onClick={async () => {
                    if (
                      confirm(
                        isProd
                          ? "Cancel this booking and void these passes? Refund rules from the organizer apply."
                          : "Cancel the entire demo order and void these passes?",
                      )
                    )
                      try {
                        await api("/orders/" + o.id + "/refunds", {
                          reason: "Customer cancellation",
                        });
                        load();
                      } catch (err) {
                        msg(errorText(err));
                      }
                  }}
                >
                  Cancel booking
                </button>
              )}
              {!isProd && o.status === "RESERVED" && (
                <button
                  onClick={() =>
                    api("/orders/" + o.id + "/simulate", {})
                      .then(load)
                      .catch((err) => msg(errorText(err)))
                  }
                >
                  Complete demo checkout
                </button>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

export function Booking({
  event: e,
  close,
  tickets,
  requireAuth,
}: {
  event: Show;
  close: () => void;
  tickets: () => void;
  requireAuth?: () => void;
}) {
  const session = useSession();
  const isRealEvent = e.id.startsWith("org-");
  const canTransact = isRealEvent || import.meta.env.DEV;
  const needsSignIn = isRealEvent && !import.meta.env.DEV && !session;

  const [mode, view] = useState("Map"),
    [selection, pick] = useState<Seat[]>([]),
    [focus, look] = useState(layout.seats[41]),
    [qty, count] = useState(1),
    [stock, set] = useState<{
      seats: Record<string, string>;
      remaining: number;
      layout?: string | null;
      verifiedLayout?: boolean;
      stage?: number[] | null;
      seatsSpec?: Seat[] | null;
      ticketingStatus?: string;
      maxPerOrder?: number;
      feeBps?: number;
      taxBps?: number;
    }>(),
    [message, msg] = useState(""),
    [busy, wait] = useState(false),
    [sale, reserve] = useState<Order>(),
    [now, time] = useState(Date.now()),
    [key, renew] = useState(crypto.randomUUID());

  const activeHall: HallLayout =
    stock?.seatsSpec && stock.seatsSpec.length
      ? {
          version: stock.layout || e.layout || "custom",
          verified: !!stock.verifiedLayout,
          stage: stock.stage || layout.stage,
          seats: stock.seatsSpec,
        }
      : layout;

  useEffect(() => {
    if (!activeHall.seats.some((s) => s.id === focus.id)) {
      look(activeHall.seats[Math.floor(activeHall.seats.length / 2)] || activeHall.seats[0]);
    }
  }, [activeHall.version]);

  const assigned = e.mode === "Reserved";
  const maxPerOrder = stock?.maxPerOrder ?? e.maxPerOrder ?? 6;
  const feeBps = stock?.feeBps ?? e.feeBps ?? 0;
  const taxBps = stock?.taxBps ?? e.taxBps ?? 0;
  const subtotal = assigned
    ? selection.reduce((a, b) => a + b.price, 0)
    : qty * (e.price ?? 0);
  const platformFee = Math.round((subtotal * feeBps) / 10000);
  const tax = Math.round((platformFee * taxBps) / 10000);
  const amount = subtotal + platformFee + tax;

  const remaining = sale
    ? Math.max(0, Math.ceil((Date.parse(sale.expires) - now) / 1000))
    : 0;

  async function load() {
    try {
      const s = await api("/events/" + e.id + "/inventory");
      if (assigned && s.layout && s.layout !== layout.version && !s.seatsSpec)
        throw Error("Layout mismatch");
      set(s);
      pick((a) => a.filter((t) => !s.seats[t.id]));
    } catch {
      set(undefined);
      msg(
        isRealEvent
          ? "Live inventory temporarily unavailable. Please retry."
          : "Inventory unavailable. You can still preview the fictional hall.",
      );
    }
  }

  useEffect(() => {
    if (canTransact) {
      void load();
      const poll = setInterval(() => {
        if (!sale) void load();
      }, 10000);
      return () => clearInterval(poll);
    } else {
      msg("Illustrative demo only. Booking is disabled.");
    }
  }, [e.id, sale]);

  useEffect(() => {
    if (sale) {
      const t = setInterval(() => time(Date.now()), 1000);
      return () => clearInterval(t);
    }
  }, [sale]);

  function select(s: Seat) {
    look(s);
    if (stock?.seats[s.id] || busy) return;
    if (selection.length === maxPerOrder && !selection.includes(s)) {
      msg(`Choose up to ${maxPerOrder} places. Remove one to change seats.`);
      return;
    }
    if (stock) msg("");
    renew(crypto.randomUUID());
    if (selection.includes(s)) pick(selection.filter((x) => x !== s));
    else if (selection.length < maxPerOrder) pick([...selection, s]);
  }

  async function checkout(fail = false) {
    if (needsSignIn) {
      requireAuth?.();
      return;
    }
    wait(true);
    msg("");
    try {
      if (!sale) {
        const s = await api("/orders", {
          event: e.id,
          qty: assigned ? selection.length : qty,
          seats: selection.map((t) => t.id),
          key,
          amount,
        });
        if (s.status === "CONFIRMED") tickets();
        else {
          reserve(s);
          time(Date.now());
        }
      } else if (sale.gateway || !import.meta.env.DEV) {
        const sessionData = await api("/payments/session", { id: sale.id });
        const win = window as any;
        if (!win.Razorpay)
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://checkout.razorpay.com/v1/checkout.js";
            script.onload = () => resolve();
            script.onerror = () =>
              reject(Error("Razorpay checkout script unavailable."));
            document.head.append(script);
          });
        new win.Razorpay({
          key: sessionData.key,
          amount: sessionData.amount,
          currency: sessionData.currency,
          order_id: sessionData.order_id,
          name:
            sessionData.mode === "live" ? "SabhaHop" : "SabhaHop (Test Mode)",
          description: `${e.artist} · ${when(e.date)}`,
          prefill: session?.user
            ? { name: session.user.name, email: session.user.email }
            : undefined,
          handler: () => {
            msg(
              "Payment received — awaiting server webhook verification. Redirecting to My Tickets…",
            );
            tickets();
          },
          modal: {
            ondismiss: () => {
              msg(
                "Checkout closed. Your seats remain held until the timer expires.",
              );
            },
          },
        }).open();
      } else {
        const r = await api("/orders/" + sale.id + "/simulate", { fail });
        if (r.status === "CONFIRMED") tickets();
        else
          msg(
            r.status === "FAILED"
              ? "Payment failed. Retry while the hold is active."
              : "Check My Tickets for status · " + r.status,
          );
      }
    } catch (err) {
      msg(errorText(err));
      if (!sale) await load();
    } finally {
      wait(false);
    }
  }

  const closedStatus =
    stock?.ticketingStatus && stock.ticketingStatus !== "OPEN"
      ? stock.ticketingStatus
      : "";

  return (
    <>
      <button onClick={close}>
        <ArrowLeft />
        Back
      </button>
      <h2>{e.artist}</h2>
      <p>
        {when(e.date)} · {times(e)} · {e.venue} ·{" "}
        {isRealEvent
          ? e.orgName
            ? `Live booking · ${e.orgName}`
            : "Live booking"
          : assigned
            ? "Illustrative hall · Demo only"
            : "Fictional demo"}
      </p>
      <div className="split booking">
        <section className="panel stack">
          {sale ? (
            <>
              <h3>
                {isRealEvent && !import.meta.env.DEV
                  ? "Complete payment"
                  : "Demo checkout"}
              </h3>
              <p>
                {isRealEvent && !import.meta.env.DEV
                  ? "Your places are atomically held in PostgreSQL for"
                  : "No money will move. Your seats are reserved for"}
              </p>
              <h2 className="hold-clock">
                {remaining
                  ? Math.floor(remaining / 60) +
                    ":" +
                    String(remaining % 60).padStart(2, "0")
                  : "Hold expired"}
              </h2>
              {remaining ? (
                <div className="row">
                  <button
                    disabled={busy}
                    className="cta"
                    onClick={() => checkout()}
                  >
                    {sale.gateway || !import.meta.env.DEV
                      ? `Pay with Razorpay · ${cash(amount)}`
                      : `Simulate payment · ${cash(amount)}`}
                  </button>
                  {import.meta.env.DEV && !sale.gateway && (
                    <button disabled={busy} onClick={() => checkout(true)}>
                      Test failure
                    </button>
                  )}
                </div>
              ) : (
                <button
                  onClick={() => {
                    reserve(undefined);
                    renew(crypto.randomUUID());
                    load();
                  }}
                >
                  Check availability
                </button>
              )}
            </>
          ) : assigned ? (
            <Hall
              hall={activeHall}
              selection={selection}
              focus={focus}
              select={select}
              look={look}
              mode={mode}
              view={view}
              stock={stock?.seats}
            />
          ) : (
            <>
              <h3>{e.mode === "RSVP" ? "Free RSVP" : "General admission"}</h3>
              <label>
                Places
                <select
                  aria-label="Places"
                  disabled={busy}
                  value={qty}
                  onChange={(ev) => {
                    count(+ev.target.value);
                    renew(crypto.randomUUID());
                  }}
                >
                  {Array.from({ length: maxPerOrder }, (_, i) => i + 1).map(
                    (n) => (
                      <option key={n}>{n}</option>
                    ),
                  )}
                </select>
              </label>
              {stock && (
                <p>
                  {stock.remaining} remaining
                  {closedStatus ? ` · ${closedStatus.replaceAll("_", " ")}` : ""}
                </p>
              )}
            </>
          )}
        </section>
        <aside className={"panel stack summary" + (sale ? " checkout" : "")}>
          <h3>Order summary</h3>
          {assigned ? (
            selection.length ? (
              selection.map((s) => (
                <div className="spread" key={s.id}>
                  <button
                    disabled={!!sale}
                    onClick={() => {
                      look(s);
                      view("3D view");
                    }}
                  >
                    <Armchair />
                    {s.section} · {s.id}
                    {s.accessible ? " · Wheelchair space" : ""}
                  </button>
                  {cash(s.price)}
                </div>
              ))
            ) : (
              <p className="policy">Choose your seats to continue.</p>
            )
          ) : (
            <p className="quantity">
              {qty} × {cash(e.price ?? 0)}
            </p>
          )}
          <div className="fees">
            Fees and taxes · {cash(platformFee + tax)}
          </div>
          <strong>
            Total · {cash(amount)}
            <span className="mobile-total">
              {assigned && selection.length
                ? selection.map((s) => s.id).join(", ") + " · "
                : ""}
              {isRealEvent ? "Live" : "Demo only"}
            </span>
          </strong>
          <p className="policy">{e.policy}</p>
          {!sale && canTransact && (
            <button
              className="cta"
              disabled={
                !stock ||
                busy ||
                !!closedStatus ||
                (assigned ? !selection.length : qty > stock.remaining)
              }
              onClick={() => checkout()}
            >
              {busy
                ? "Checking…"
                : needsSignIn
                  ? "Sign in to book"
                  : assigned || amount
                    ? "Hold and continue"
                    : "Confirm free RSVP"}
            </button>
          )}
          <div role="status">{message}</div>
          {canTransact && !stock && message && (
            <button
              onClick={() => {
                msg("");
                load();
              }}
            >
              Retry
            </button>
          )}
        </aside>
      </div>
    </>
  );
}
