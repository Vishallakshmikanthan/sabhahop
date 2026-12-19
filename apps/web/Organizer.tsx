import { useEffect, useState, useRef } from "react";
import { api } from "./client";
import {
  dates,
  cash,
  when,
  times,
  type Show,
} from "../../packages/domain/model";
type Entry = {
  id: string;
  rev: number;
  state: string;
  data: Show & { capacity: number };
};
type Dashboard = {
  events: Entry[];
  orders: {
    id: string;
    event: string;
    status: string;
    amount: number;
    scans: string;
  }[];
  issues: { entity: string; kind: string }[];
  name: string;
  role: string;
};
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const clock = (v: number) => new Date(v * 60000).toISOString().slice(11, 16);
function Scanner({ event }: { event: string }) {
  const [token, set] = useState(""),
    [result, msg] = useState(""),
    [active, start] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  async function check(value: string) {
    start(false);
    try {
      msg(
        (await api("/events/" + event + "/check-ins", { token: value })).result,
      );
      set("");
    } catch {
      msg("Check-in failed. Retry online.");
    }
  }
  useEffect(() => {
    if (!active) return;
    let dead = false,
      stream: MediaStream | undefined,
      t: ReturnType<typeof setTimeout>;
    async function run() {
      try {
        const Detector = (window as any).BarcodeDetector;
        if (!Detector) throw Error();
        const detector = new Detector({ formats: ["qr_code"] });
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (dead) {
          stream.getTracks().forEach((x) => x.stop());
          return;
        }
        video.current!.srcObject = stream;
        await video.current!.play();
        async function read() {
          if (dead) return;
          const [code] = await detector.detect(video.current).catch(() => []);
          if (dead) return;
          if (code) await check(code.rawValue);
          else t = setTimeout(read, 280);
        }
        await read();
      } catch {
        msg("Camera scanning unavailable. Paste the manual code.");
        start(false);
      }
    }
    run();
    return () => {
      dead = true;
      clearTimeout(t);
      stream?.getTracks().forEach((x) => x.stop());
    };
  }, [active, event]);
  return (
    <div className="stack">
      <h3>Door check-in</h3>
      {active && <video muted playsInline ref={video} width="100%" />}
      <div className="row">
        <button onClick={() => start(!active)}>
          {active ? "Stop camera" : "Scan QR"}
        </button>
        <input
          placeholder="Manual entry code"
          value={token}
          onChange={(e) => set(e.target.value)}
        />
        <button
          className="outline"
          disabled={!token}
          onClick={() => check(token)}
        >
          Check in
        </button>
      </div>
      <strong role="status">{result}</strong>
    </div>
  );
}
export function Organizer({ reload }: { reload: () => void }) {
  const [data, set] = useState<Dashboard>(),
    [message, msg] = useState(""),
    [edit, select] = useState<Entry>(),
    [event, choose] = useState(""),
    [mode, change] = useState("RSVP");
  const d = edit?.data;
  function load() {
    api("/organizer/dashboard")
      .then(set)
      .catch(() => msg("Organizer workspace requires the local sandbox."));
  }
  useEffect(load, []);
  async function send(path: string, body: unknown, method = "POST") {
    try {
      await api(path, body, method);
      msg("Saved");
      select(undefined);
      load();
      reload();
    } catch (e) {
      msg((e as Error).message);
    }
  }
  if (!data) return <p>{message || "Loading workspace…"}</p>;
  const events = data.events.filter((e) => e.id.startsWith("org-"));
  const total = data.orders
    .filter((o) => o.status === "CONFIRMED")
    .reduce((a, b) => a + b.amount, 0);
  return (
    <div className="stack">
      <h2>Organizer workspace</h2>
      <div>
        {data.name} · {data.role} · Simulated sales only
      </div>
      <strong role="status">{message}</strong>
      <div className="split">
        <section className="panel stack">
          <h3>{edit ? "Edit draft" : "New concert"}</h3>
          <form
            key={edit?.id || "new"}
            className="fields"
            onSubmit={(ev) => {
              ev.preventDefault();
              const f = Object.fromEntries(
                new FormData(ev.currentTarget),
              ) as Record<string, string>;
              send(
                "/organizer/events" + (edit ? "/" + edit.id : ""),
                {
                  ...f,
                  rev: edit?.rev,
                  start: mins(f.start),
                  end: mins(f.end),
                  price:
                    mode === "Reserved"
                      ? 35000
                      : Math.round(Number(f.price || 0) * 100),
                  capacity: Number(f.capacity || 96),
                },
                edit ? "PATCH" : "POST",
              );
            }}
          >
            {(
              ["artist", "form", "venue", "area", "details", "policy"] as const
            ).map((k) => (
              <label key={k}>
                {k === "details"
                  ? "Programme and access notes"
                  : k === "policy"
                    ? "Refund policy"
                    : k}
                <input
                  name={k}
                  required
                  defaultValue={
                    d?.[k] ??
                    {
                      venue: "Lotus Sabha",
                      area: "Mylapore",
                      policy: "Cancel before entry for a full demo refund.",
                      form: "Vocal",
                      artist: "",
                      details: "Step-free access in this demo.",
                    }[k]
                  }
                />
              </label>
            ))}
            <label>
              Date
              <select name="date" defaultValue={d?.date || "2026-12-19"}>
                {dates.map((x) => (
                  <option key={x} value={x}>
                    {when(x)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Admission
              <select
                name="mode"
                value={mode}
                onChange={(e) => change(e.target.value)}
              >
                <option>Listing</option>
                <option>RSVP</option>
                <option>General</option>
                <option>Reserved</option>
              </select>
            </label>
            <label>
              From
              <input
                name="start"
                type="time"
                required
                defaultValue={clock(d?.start || 600)}
              />
            </label>
            <label>
              Until
              <input
                name="end"
                type="time"
                required
                defaultValue={clock(d?.end || 690)}
              />
            </label>
            {mode === "Reserved" ? (
              <p>Lotus demo layout · 96 seats · ₹350 / ₹600</p>
            ) : (
              <label>
                Capacity
                <input
                  name="capacity"
                  type="number"
                  min="1"
                  max="1000"
                  required
                  defaultValue={d?.capacity || 50}
                />
              </label>
            )}
            {mode === "General" && (
              <label>
                Price in INR
                <input
                  type="number"
                  min="1"
                  max="10000"
                  name="price"
                  defaultValue={(d?.price || 30000) / 100}
                />
              </label>
            )}
            <button className="cta">Save draft</button>
          </form>
          {events.map((e) => (
            <div key={e.id}>
              <small>
                {e.state} · {e.data.mode}
              </small>
              <h3>{e.data.artist}</h3>
              <p>
                {when(e.data.date)} · {times(e.data)} · {e.data.venue} ·{" "}
                {e.data.capacity} places
                <br />
                {e.data.details}
                <br />
                {e.data.policy}
              </p>
              <div className="row">
                {e.state === "DRAFT" && (
                  <button
                    onClick={() => {
                      select(e);
                      change(e.data.mode!);
                      scrollTo(0, 0);
                    }}
                  >
                    Edit
                  </button>
                )}
                {e.state !== "CANCELLED" && (
                  <button
                    className="outline"
                    onClick={() => {
                      const action =
                        e.state === "DRAFT"
                          ? "review"
                          : e.state === "REVIEW"
                            ? "publish"
                            : "cancel";
                      if (
                        action !== "cancel" ||
                        confirm("Cancel this event and queue all refunds?")
                      )
                        send("/organizer/events/" + e.id + "/" + action, {
                          rev: e.rev,
                        });
                    }}
                  >
                    {e.state === "DRAFT"
                      ? "Submit for review"
                      : e.state === "REVIEW"
                        ? "Publish"
                        : "Cancel event"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
        <aside className="panel stack">
          <label>
            Door assignment
            <select value={event} onChange={(e) => choose(e.target.value)}>
              <option value="">Choose event</option>
              {data.events
                .filter((e) => e.state === "PUBLISHED")
                .sort((a, b) => a.data.date.localeCompare(b.data.date))
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {when(e.data.date)} · {e.data.artist} · {times(e.data)}
                  </option>
                ))}
            </select>
          </label>
          {event && <Scanner key={event} event={event} />}
          <h3>Sales & refunds</h3>
          <p>Confirmed {cash(total)} · No settlement in sandbox</p>
          <button className="outline" onClick={load}>
            Refresh orders
          </button>
          {data.issues.map((o) => (
            <p key={o.entity}>
              {o.kind} · {o.entity.slice(0, 8)}
            </p>
          ))}
          {data.orders.map((o) => (
            <div key={o.id}>
              {o.id.slice(0, 8)} · {o.status} · {cash(o.amount)} · {o.scans}{" "}
              scanned
              {o.status === "REFUND_PENDING" && (
                <button
                  onClick={() =>
                    send("/orders/" + o.id + "/confirm-refund", {})
                  }
                >
                  Confirm sandbox refund
                </button>
              )}
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
