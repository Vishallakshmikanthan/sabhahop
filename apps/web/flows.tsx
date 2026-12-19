import { useEffect, useState } from "react";
import { ArrowLeft, Armchair } from "lucide-react";
import { api } from "./client";
import {
  layout,
  cash,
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
  id: string;
  amount: number;
  expires: string;
  status: string;
  snapshot: { show: Show; seats: string[]; qty: number };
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
export function Orders() {
  const [orders, set] = useState<Order[]>([]),
    [message, msg] = useState("Loading passes…");
  function load() {
    api("/orders")
      .then((r) => {
        set(r);
        msg(r.length ? "" : "No bookings yet. Try the demo hall from Explore.");
      })
      .catch((e) => msg(errorText(e)));
  }
  useEffect(load, []);
  return (
    <>
      <div className="spread">
        <h2>My Tickets</h2>
        <button className="outline" onClick={load}>
          Refresh
        </button>
      </div>
      <p>Sandbox · No real admission or charges.</p>
      <p role="status">{message}</p>
      <div className="grid">
        {orders.map((o) => {
          const e = o.snapshot.show;
          return (
            <section key={o.id} className="panel pass">
              <small>
                {o.status.replaceAll("_", " ")} · {cash(o.amount)}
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
                      <p>Present once at the demo door.</p>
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
                        "Cancel the entire demo order and void these passes?",
                      )
                    )
                      try {
                        await api("/orders/" + o.id + "/refunds", {
                          reason: "Customer cancellation",
                        });
                        load();
                      } catch (e) {
                        msg(errorText(e));
                      }
                  }}
                >
                  Cancel booking
                </button>
              )}
              {o.status === "RESERVED" && (
                <button
                  onClick={() =>
                    api("/orders/" + o.id + "/simulate", {})
                      .then(load)
                      .catch((e) => msg(errorText(e)))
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
}: {
  event: Show;
  close: () => void;
  tickets: () => void;
}) {
  const [mode, view] = useState("Map"),
    [selection, pick] = useState<Seat[]>([]),
    [focus, look] = useState(layout.seats[41]),
    [qty, count] = useState(1),
    [stock, set] = useState<{
      seats: Record<string, string>;
      remaining: number;
    }>(),
    [message, msg] = useState(""),
    [busy, wait] = useState(false),
    [sale, reserve] = useState<Order>(),
    [now, time] = useState(Date.now()),
    [key, renew] = useState(crypto.randomUUID());
  const assigned = e.mode === "Reserved",
    amount = assigned
      ? selection.reduce((a, b) => a + b.price, 0)
      : qty * e.price!;
  const remaining = sale
    ? Math.max(0, Math.ceil((Date.parse(sale.expires) - now) / 1000))
    : 0;
  async function load() {
    try {
      const s = await api("/events/" + e.id + "/inventory");
      if (assigned && s.layout !== layout.version)
        throw Error("Layout mismatch");
      set(s);
      pick((a) => a.filter((t) => !s.seats[t.id]));
    } catch {
      set(undefined);
      msg("Inventory unavailable. You can still preview the fictional hall.");
    }
  }
  useEffect(() => {
    if (import.meta.env.DEV) void load();
    else msg("Illustrative demo only. Booking is disabled.");
  }, [e.id]);
  useEffect(() => {
    if (sale) {
      const t = setInterval(() => time(Date.now()), 1000);
      return () => clearInterval(t);
    }
  }, [sale]);
  function select(s: Seat) {
    look(s);
    if (stock?.seats[s.id] || busy) return;
    if (selection.length === 6 && !selection.includes(s)) {
      msg("Choose up to six places. Remove one to change seats.");
      return;
    }
    if (stock) msg("");
    renew(crypto.randomUUID());
    if (selection.includes(s)) pick(selection.filter((x) => x !== s));
    else if (selection.length < 6) pick([...selection, s]);
  }
  async function checkout(fail = false) {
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
      } else if (sale.gateway) {
        const session = await api("/payments/session", { id: sale.id });
        const win = window as any;
        if (!win.Razorpay)
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://checkout.razorpay.com/v1/checkout.js";
            script.onload = () => resolve();
            script.onerror = () => reject(Error("Test checkout unavailable."));
            document.head.append(script);
          });
        new win.Razorpay({
          ...session,
          name: "SabhaHop TEST",
          handler: () => {
            msg("Payment pending server verification. Refresh My Tickets.");
            tickets();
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
  return (
    <>
      <button onClick={close}>
        <ArrowLeft />
        Back
      </button>
      <h2>{e.artist}</h2>
      <p>
        {when(e.date)} · {times(e)} · {e.venue} ·{" "}
        {assigned ? "Illustrative hall · Demo only" : "Fictional demo"}
      </p>
      <div className="split booking">
        <section className="panel stack">
          {sale ? (
            <>
              <h3>Demo checkout</h3>
              <p>No money will move. Your seats are reserved for</p>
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
                    {sale.gateway ? "Razorpay test" : "Simulate payment"} ·{" "}
                    {cash(amount)}
                  </button>
                  {!sale.gateway && (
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
                  onChange={(e) => {
                    count(+e.target.value);
                    renew(crypto.randomUUID());
                  }}
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              {stock && <p>{stock.remaining} remaining</p>}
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
              {qty} × {cash(e.price!)}
            </p>
          )}
          <div className="fees">Fees and taxes · ₹0</div>
          <strong>
            Total · {cash(amount)}
            <span className="mobile-total">
              {assigned && selection.length
                ? selection.map((s) => s.id).join(", ") + " · "
                : ""}
              Demo only
            </span>
          </strong>
          <p className="policy">{e.policy}</p>
          {!sale && import.meta.env.DEV && (
            <button
              className="cta"
              disabled={
                !stock ||
                busy ||
                (assigned ? !selection.length : qty > stock.remaining)
              }
              onClick={() => checkout()}
            >
              {busy
                ? "Checking…"
                : assigned || amount
                  ? "Hold and continue"
                  : "Confirm free RSVP"}
            </button>
          )}
          <div role="status">{message}</div>
          {import.meta.env.DEV && !stock && message && (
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
