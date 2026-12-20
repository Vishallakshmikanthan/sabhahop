import { useEffect, useState, useRef } from "react";
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  AlertTriangle,
  QrCode,
  Users,
} from "lucide-react";
import { api, getSelectedOrg, setSelectedOrg, useSession } from "./client";
import {
  cash,
  when,
  times,
  type Show,
} from "../../packages/domain/model";
import {
  SEATING_PRESETS,
  type SeatingPlanSpec,
} from "../../packages/domain/seating";
import { SeatingPlanField } from "./SeatingPlanField";

type Entry = {
  id: string;
  rev: number;
  state: string;
  data: Show & { capacity: number };
};

type OrgSummary = {
  id: string;
  name: string;
  role?: string;
  verified: boolean;
  paid: boolean;
  verification_status?: string;
  contact_email?: string;
  sales_paused?: boolean;
};

type Control = {
  key: "sales" | "issuance" | "transfers";
  paused: boolean;
  reason: string;
};

type Dashboard = {
  org: string;
  events: Entry[];
  orders: {
    id: string;
    event: string;
    status: string;
    payment_status?: string;
    amount: number;
    buyer?: string;
    scans: string;
  }[];
  issues: { id?: number; entity: string; kind: string }[];
  team?: { actor: string; role: string }[];
  invitations?: {
    id: string;
    email: string;
    role: string;
    code: string;
    accepted_at?: string | null;
  }[];
  venues?: {
    id: string;
    name: string;
    area: string;
    layouts: { version: string; verified: boolean; seatCount: number }[];
  }[];
  controls?: Control[];
  reconciliations?: {
    id: string;
    matched_count: number;
    variance_paise: number;
    created_at: string;
  }[];
  auditLog?: {
    id: number;
    actor: string;
    entity: string;
    action: string;
    created_at: string;
  }[];
  name: string;
  role: string;
  verified: boolean;
  paid?: boolean;
  verificationStatus?: string;
  salesPaused?: boolean;
};

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const clock = (v: number) => new Date(v * 60000).toISOString().slice(11, 16);

function Scanner({ event }: { event: string }) {
  const [token, set] = useState(""),
    [result, msg] = useState(""),
    [active, start] = useState(false),
    [query, setQuery] = useState(""),
    [lookup, setLookup] = useState<
      {
        id: string;
        shortId: string;
        status: string;
        buyer: string;
        qty: number;
        tickets: { seat: string; state: string; token?: string }[];
      }[]
    >([]);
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

  async function searchOrders() {
    if (query.trim().length < 2) return;
    try {
      const res = await api(
        "/events/" + event + "/lookup?q=" + encodeURIComponent(query.trim()),
      );
      setLookup(res.orders || []);
      if (!res.orders?.length) msg("No matching confirmed orders.");
    } catch (e) {
      msg(e instanceof Error ? e.message : "Lookup unavailable");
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
      <details>
        <summary>Manual order lookup (QR fallback)</summary>
        <div className="row">
          <input
            placeholder="Order ID or attendee email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="outline" onClick={searchOrders}>
            Find order
          </button>
        </div>
        {lookup.map((o) => (
          <div key={o.id}>
            <small>
              {o.shortId} · {o.buyer} · {o.status}
            </small>
            {o.tickets.map((t) => (
              <div className="row" key={t.seat}>
                <span>
                  {t.seat} · {t.state}
                </span>
                {t.token && (
                  <button
                    className="outline"
                    onClick={() => check(t.token!)}
                  >
                    Admit {t.seat}
                  </button>
                )}
              </div>
            ))}
          </div>
        ))}
      </details>
    </div>
  );
}

export function Organizer({
  reload,
  requireAuth,
}: {
  reload: () => void;
  requireAuth?: () => void;
}) {
  const session = useSession();
  const isProd = !import.meta.env.DEV;
  const [orgs, setOrgs] = useState<OrgSummary[]>([]);
  const [adminOrgs, setAdminOrgs] = useState<OrgSummary[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [activeOrg, setActiveOrg] = useState(getSelectedOrg());
  const [data, set] = useState<Dashboard>(),
    [message, msg] = useState(""),
    [edit, select] = useState<Entry>(),
    [event, choose] = useState(""),
    [mode, change] = useState("RSVP"),
    [seatingPlan, setSeatingPlan] = useState<SeatingPlanSpec>(
      SEATING_PRESETS.classic,
    ),
    [layoutMode, setLayoutMode] = useState<"custom" | "saved">("custom"),
    [inviteCode, setInviteCode] = useState(""),
    [loadingOrgs, setLoadingOrgs] = useState(true);

  const d = edit?.data;

  async function loadDashboard(orgId?: string) {
    try {
      const target = orgId || activeOrg;
      const qs = target ? "?org=" + encodeURIComponent(target) : "";
      const dash = await api("/organizer/dashboard" + qs);
      set(dash);
    } catch {
      set(undefined);
    }
  }

  async function loadAll() {
    if (isProd && !session) return;
    setLoadingOrgs(true);
    try {
      const mine = await api("/organizations/mine");
      const list: OrgSummary[] = mine.orgs || [];
      setOrgs(list);
      setAdminOrgs(mine.pendingAdminOrgs || []);
      setIsAdmin(!!mine.admin);
      const chosen =
        list.find((o) => o.id === activeOrg)?.id || list[0]?.id || "";
      if (chosen) {
        setActiveOrg(chosen);
        setSelectedOrg(chosen);
        await loadDashboard(chosen);
      } else {
        set(undefined);
      }
    } catch {
      await loadDashboard();
    } finally {
      setLoadingOrgs(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [session?.idToken]);

  async function send(path: string, body: unknown, method = "POST") {
    try {
      await api(path, body, method);
      msg("Saved");
      select(undefined);
      await loadAll();
      reload();
    } catch (e) {
      msg((e as Error).message);
    }
  }

  if (isProd && !session) {
    return (
      <div className="stack">
        <h2>For Organizers</h2>
        <p>
          Sign in to register your sabha, publish Margazhi concerts, issue live
          RSVPs or Razorpay tickets, and scan QR passes at the door.
        </p>
        <button className="cta" onClick={requireAuth}>
          Sign in
        </button>
      </div>
    );
  }

  if (loadingOrgs && !data) return <p>{message || "Loading workspace…"}</p>;

  const events = (data?.events || []).filter((e) => e.id.startsWith("org-"));
  const total = (data?.orders || [])
    .filter((o) => o.status === "CONFIRMED")
    .reduce((a, b) => a + b.amount, 0);
  const totalScans = (data?.orders || []).reduce(
    (sum, o) => sum + Number(o.scans || 0),
    0,
  );
  const publishedCount = (data?.events || []).filter(
    (e) => e.state === "PUBLISHED",
  ).length;

  const verifiedLayouts = (data?.venues || []).flatMap((v) =>
    (v.layouts || []).map((l) => ({
      ...l,
      venueName: v.name,
    })),
  );

  return (
    <div className="stack">
      <div className="spread">
        <h2>Organizer workspace</h2>
        {orgs.length > 1 && (
          <select
            aria-label="Switch organization"
            value={activeOrg}
            onChange={(ev) => {
              setActiveOrg(ev.target.value);
              setSelectedOrg(ev.target.value);
              void loadDashboard(ev.target.value);
            }}
          >
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({o.role})
              </option>
            ))}
          </select>
        )}
      </div>

      {data && (
        <div>
          {data.name} · {data.role} ·{" "}
          {data.verified ? "Verified sabha" : "Verification pending"}
          {data.paid ? " · Paid ticketing enabled" : " · Free RSVP / Listing"}
          {!isProd ? " · Simulated sales only" : ""}
        </div>
      )}
      {data && (
        <div className="kpi-strip" aria-label="Organizer summary">
          <div className="kpi-card">
            <span className="kpi-label">
              <CalendarDays /> Published shows
            </span>
            <strong>{publishedCount}</strong>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">
              <BarChart3 /> Confirmed sales
            </span>
            <strong>{cash(total)}</strong>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">
              <QrCode /> Door check-ins
            </span>
            <strong>{totalScans}</strong>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">
              {data.issues.length ? <AlertTriangle /> : <CheckCircle2 />} Review
              queue
            </span>
            <strong>{data.issues.length}</strong>
          </div>
        </div>
      )}
      <strong role="status">{message}</strong>

      {!data && (
        <div className="split">
          <section className="panel stack">
            <h3>Register your Sabha</h3>
            <p>
              Create an organizer account to draft concerts, verify your hall,
              and accept live bookings on SabhaHop.
            </p>
            <form
              className="fields"
              onSubmit={(ev) => {
                ev.preventDefault();
                const f = Object.fromEntries(
                  new FormData(ev.currentTarget),
                ) as Record<string, string>;
                void send("/organizations", f);
              }}
            >
              <label>
                Sabha / Organization name
                <input name="name" required placeholder="e.g. Mylapore Rasika Sabha" />
              </label>
              <label>
                Official contact email
                <input
                  name="contact_email"
                  type="email"
                  required
                  defaultValue={session?.user.email || ""}
                />
              </label>
              <label>
                Contact phone
                <input name="phone" placeholder="+91 98400 00000" />
              </label>
              <button className="cta">Register Sabha</button>
            </form>
          </section>
          <aside className="panel stack">
            <h3>Join a team with an invite code</h3>
            <p>
              If a sabha owner invited you as manager, finance, or door staff,
              paste your invite code below.
            </p>
            <div className="row">
              <input
                placeholder="12-character invite code"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
              />
              <button
                className="outline"
                disabled={!inviteCode.trim()}
                onClick={() =>
                  void send("/invitations/accept", { code: inviteCode.trim() })
                }
              >
                Accept invite
              </button>
            </div>
          </aside>
        </div>
      )}

      {data && (
        <div className="split">
          <section className="panel stack">
            {!data.verified && (
              <p role="status">
                Your organization is pending verification. You can save drafts
                now; publishing unlocks once verified by a platform admin.
              </p>
            )}
            <h3>{edit ? "Edit draft" : "New concert"}</h3>
            <form
              key={edit?.id || "new"}
              className="fields"
              onSubmit={(ev) => {
                ev.preventDefault();
                const f = Object.fromEntries(
                  new FormData(ev.currentTarget),
                ) as Record<string, string>;
                void send(
                  "/organizer/events" + (edit ? "/" + edit.id : ""),
                  {
                    ...f,
                    rev: edit?.rev,
                    start: mins(f.start),
                    end: mins(f.end),
                    price:
                      mode === "Reserved"
                        ? Math.min(
                            ...seatingPlan.sections.map((s) => s.price),
                          ) || 35000
                        : Math.round(Number(f.price || 0) * 100),
                    capacity:
                      mode === "Reserved"
                        ? seatingPlan.sections.reduce(
                            (n, s) => n + s.rows * s.seatsPerRow,
                            0,
                          )
                        : Number(f.capacity || 96),
                    max_per_order: Number(f.max_per_order || 6),
                    layout_version:
                      mode === "Reserved" && layoutMode === "saved"
                        ? f.layout_version || undefined
                        : undefined,
                    seating_plan:
                      mode === "Reserved" && layoutMode === "custom"
                        ? seatingPlan
                        : undefined,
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
                        venue: data.name || "Lotus Sabha",
                        area: "Mylapore",
                        policy: "Cancel before entry for a full refund.",
                        form: "Vocal",
                        artist: "",
                        details: "Step-free access available at the main gate.",
                      }[k]
                    }
                  />
                </label>
              ))}
              <label>
                Date
                <input
                  name="date"
                  type="date"
                  required
                  defaultValue={d?.date || "2026-12-19"}
                />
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
                <div className="full-span stack">
                  {verifiedLayouts.length > 0 && (
                    <div className="row">
                      <button
                        type="button"
                        className={
                          layoutMode === "custom" ? "cta" : "outline"
                        }
                        onClick={() => setLayoutMode("custom")}
                      >
                        Build custom seating plan
                      </button>
                      <button
                        type="button"
                        className={
                          layoutMode === "saved" ? "cta" : "outline"
                        }
                        onClick={() => setLayoutMode("saved")}
                      >
                        Use saved hall layout
                      </button>
                    </div>
                  )}
                  {layoutMode === "saved" && verifiedLayouts.length > 0 ? (
                    <label>
                      Saved hall layout
                      <select name="layout_version" defaultValue="">
                        <option value="">
                          Default 96-seat layout (₹350 / ₹600)
                        </option>
                        {verifiedLayouts.map((l) => (
                          <option key={l.version} value={l.version}>
                            {l.venueName} · {l.version} ({l.seatCount} seats
                            {l.verified ? " · Verified" : " · Unverified"})
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <SeatingPlanField
                      value={seatingPlan}
                      onChange={setSeatingPlan}
                    />
                  )}
                </div>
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
              <label>
                Max per order
                <input
                  name="max_per_order"
                  type="number"
                  min="1"
                  max="10"
                  defaultValue={d?.maxPerOrder || 6}
                />
              </label>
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
                  {e.state === "PUBLISHED" && (
                    <button
                      onClick={() => {
                        const note = prompt(
                          "Reschedule notice for attendees (keeps same time or enter reason):",
                        );
                        if (note) {
                          void send(
                            "/organizer/events/" + e.id + "/reschedule",
                            {
                              rev: e.rev,
                              date: e.data.date,
                              start: e.data.start,
                              end: e.data.end,
                              note,
                            },
                          );
                        }
                      }}
                    >
                      Reschedule
                    </button>
                  )}
                  {e.state !== "CANCELLED" && e.state !== "COMPLETED" && (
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
                          void send("/organizer/events/" + e.id + "/" + action, {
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
            <p>
              Confirmed {cash(total)}
              {!isProd ? " · No settlement in sandbox" : " · Live Neon ledger"}
            </p>
            <button className="outline" onClick={() => void loadAll()}>
              Refresh orders
            </button>
            {data.issues.map((o) => (
              <p key={o.entity + o.kind}>
                {o.kind} · {o.entity.slice(0, 8)}
              </p>
            ))}
            {data.orders.map((o) => (
              <div key={o.id}>
                {o.id.slice(0, 8)} · {o.status} · {cash(o.amount)} · {o.scans}{" "}
                scanned{o.buyer ? " · " + o.buyer : ""}
                {!isProd && o.status === "REFUND_PENDING" && (
                  <button
                    onClick={() =>
                      void send("/orders/" + o.id + "/confirm-refund", {})
                    }
                  >
                    Confirm sandbox refund
                  </button>
                )}
              </div>
            ))}

            {data.role === "owner" && (
              <details>
                <summary>
                  <Users /> Venues, team invites & controls
                </summary>
                <div className="stack">
                  <h4>Add hall / layout</h4>
                  <form
                    className="fields"
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      const f = Object.fromEntries(
                        new FormData(ev.currentTarget),
                      ) as Record<string, string>;
                      void send("/organizer/venues", {
                        ...f,
                        useDefaultLayout: true,
                      });
                    }}
                  >
                    <label>
                      Hall name
                      <input name="name" required placeholder="Main Auditorium" />
                    </label>
                    <label>
                      Neighbourhood
                      <input name="area" required defaultValue="Mylapore" />
                    </label>
                    <button className="outline">Create venue layout</button>
                  </form>

                  <h4>Invite staff</h4>
                  <form
                    className="fields"
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      const f = Object.fromEntries(
                        new FormData(ev.currentTarget),
                      ) as Record<string, string>;
                      void send("/organizer/invitations", f);
                    }}
                  >
                    <label>
                      Staff email
                      <input name="email" type="email" required />
                    </label>
                    <label>
                      Role
                      <select name="role" defaultValue="door">
                        <option value="door">Door staff</option>
                        <option value="manager">Event manager</option>
                        <option value="finance">Finance / support</option>
                      </select>
                    </label>
                    <button className="outline">Generate invite code</button>
                  </form>
                  {(data.invitations || []).map((inv) => (
                    <small key={inv.id}>
                      {inv.email} ({inv.role}) · Code <code>{inv.code}</code>
                      {inv.accepted_at ? " · Accepted" : " · Pending"}
                    </small>
                  ))}
                </div>
              </details>
            )}
          </aside>
        </div>
      )}

      {isAdmin && (
        <section className="panel stack">
          <h3>Platform admin · Verification & safety controls</h3>
          <p>
            Approve sabha organizations for Free RSVP or Paid Razorpay sales,
            and manage emergency platform pause switches.
          </p>
          {adminOrgs.map((o) => (
            <div className="spread" key={o.id}>
              <div>
                <strong>{o.name}</strong> ({o.id}) ·{" "}
                {o.verified ? "Verified" : "Pending"}{" "}
                {o.paid ? "· Paid ON" : "· Paid OFF"}
              </div>
              <div className="row">
                {!o.verified && (
                  <button
                    className="outline"
                    onClick={() =>
                      void send("/admin/organizations/" + o.id + "/verify", {
                        verified: true,
                        paid: false,
                        notes: "Verified for RSVP",
                      })
                    }
                  >
                    Verify (Free RSVP)
                  </button>
                )}
                {!o.paid && (
                  <button
                    className="cta"
                    onClick={() =>
                      void send("/admin/organizations/" + o.id + "/verify", {
                        verified: true,
                        paid: true,
                        notes: "Verified for live paid sales",
                      })
                    }
                  >
                    Enable Paid Sales
                  </button>
                )}
              </div>
            </div>
          ))}
          {(data?.controls || []).length > 0 && (
            <div className="row">
              {data!.controls!.map((c) => (
                <button
                  key={c.key}
                  className="outline"
                  onClick={() =>
                    void send("/finance/controls", {
                      key: c.key,
                      paused: !c.paused,
                      reason: c.paused ? "Resumed by admin" : "Manual pause",
                    })
                  }
                >
                  {c.paused ? `Resume ${c.key}` : `Pause ${c.key}`}
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
