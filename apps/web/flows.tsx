import { useEffect, useState, lazy, Suspense } from "react";
import { ArrowLeft, Check, Armchair } from "lucide-react";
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
const Sightline = lazy(() => import("./Sightline"));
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
    [section, area] = useState("All"),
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
      set(s);
      pick((a) => a.filter((t) => !s.seats[t.id]));
    } catch {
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
    if (stock?.seats[s.id]) return;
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
  const state = (s: Seat) =>
    stock?.seats[s.id] || (selection.includes(s) ? "Selected" : "Available");
  const chairs = layout.seats.filter(
    (s) => section === "All" || s.section === section,
  );
  const pos = chairs.indexOf(focus);
  return (
    <>
      <button onClick={close}>
        <ArrowLeft />
        Back
      </button>
      <h2>{e.artist}</h2>
      <p>
        {when(e.date)} · {times(e)} · {e.venue} · Fictional demo
      </p>
      <div className="split">
        <section className="panel stack">
          {sale ? (
            <>
              <h3>Demo checkout</h3>
              <p>No money will move. Your seats are reserved for</p>
              <h2>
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
            <>
              <div className="spread">
                <div className="row">
                  {["Map", "Seat list", "3D view"].map((t) => (
                    <button
                      key={t}
                      aria-pressed={mode === t}
                      className={mode === t ? "active" : ""}
                      onClick={() => view(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Section"
                  value={section}
                  onChange={(ev) => {
                    area(ev.target.value);
                    look(
                      layout.seats.find(
                        (s) =>
                          ev.target.value === "All" ||
                          s.section === ev.target.value,
                      )!,
                    );
                  }}
                >
                  <option>All</option>
                  <option>Front</option>
                  <option>Rear</option>
                </select>
              </div>
              {mode === "3D view" ? (
                <>
                  <small>
                    Illustrative sightline · {focus.id} · {cash(focus.price)}
                  </small>
                  <Suspense fallback={<p>Loading hall…</p>}>
                    <Sightline seat={focus} />
                  </Suspense>
                  <div className="spread">
                    <button
                      disabled={pos <= 0}
                      onClick={() => look(chairs[pos - 1])}
                    >
                      Previous
                    </button>
                    <button
                      className="outline"
                      disabled={!!stock?.seats[focus.id]}
                      onClick={() => select(focus)}
                    >
                      {selection.includes(focus)
                        ? "Remove"
                        : stock?.seats[focus.id] || "Select"}{" "}
                      {focus.id}
                    </button>
                    <button
                      disabled={pos === chairs.length - 1}
                      onClick={() => look(chairs[pos + 1])}
                    >
                      Next
                    </button>
                  </div>
                  <button onClick={() => view("Map")}>Back to map</button>
                </>
              ) : (
                <>
                  <div className="stage-label">STAGE</div>
                  <div className={mode === "Map" ? "seats" : "seatlist"}>
                    {chairs.map((s, i) => (
                      <button
                        key={s.id}
                        aria-label={[
                          s.id,
                          state(s),
                          s.accessible ? "Wheelchair space" : "",
                          cash(s.price),
                        ].join(" ")}
                        disabled={!!stock?.seats[s.id]}
                        aria-pressed={selection.includes(s)}
                        onClick={() => select(s)}
                        className={
                          state(s) + " seat " + (i % 12 === 5 ? "aisle" : "")
                        }
                      >
                        {mode === "Map" ? (
                          stock?.seats[s.id] === "Sold" ? (
                            "×"
                          ) : stock?.seats[s.id] ? (
                            "◷"
                          ) : selection.includes(s) ? (
                            <Check />
                          ) : s.accessible ? (
                            "♿"
                          ) : (
                            s.id
                          )
                        ) : (
                          [
                            s.id,
                            cash(s.price),
                            state(s),
                            s.accessible ? "Wheelchair space" : "",
                          ].join(" · ")
                        )}
                      </button>
                    ))}
                  </div>
                  <p>✓ Selected · ◷ Held · × Sold · ♿ Wheelchair space</p>
                </>
              )}
              <p>Front A–D ₹600 · Rear E–H ₹350 · Up to six seats</p>
            </>
          ) : (
            <>
              <h3>General admission</h3>
              <label>
                Places
                <select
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
              <p>{stock?.remaining} remaining</p>
            </>
          )}
        </section>
        <aside className="panel stack">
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
              <p>Choose your seats to continue.</p>
            )
          ) : (
            <p>
              {qty} × {cash(e.price!)}
            </p>
          )}
          <div>Fees and taxes · ₹0</div>
          <strong>Total · {cash(amount)}</strong>
          <p>{e.policy}</p>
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
                : amount
                  ? "Hold and continue"
                  : "Confirm free RSVP"}
            </button>
          )}
          <div role="status">{message}</div>
        </aside>
      </div>
    </>
  );
}
