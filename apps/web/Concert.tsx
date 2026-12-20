import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  Clock3,
  Eye,
  MapPin,
  Ticket,
  X,
} from "lucide-react";
import { clock, times, when, type Show } from "../../packages/domain/model";
import { admission, provenance } from "./programme";
import "./concert.css";

export const instruments = [
  {
    name: "Veena",
    art: "veena",
    caption:
      "Raised brass frets run the length of the neck, between a carved bowl and a smaller resonator.",
  },
  {
    name: "Mridangam",
    art: "drum",
    caption:
      "Tension straps lace two drumheads to a barrel-shaped wooden shell.",
  },
  {
    name: "Ghatam",
    art: "pot",
    caption:
      "Fingers, palms and wrists bring a range of tones out of this clay pot.",
  },
  {
    name: "Tambura",
    art: "tambura",
    caption:
      "Open strings stretch over a broad bridge to sustain a continuous drone.",
  },
  {
    name: "Violin",
    art: "violin",
    caption:
      "A curved waist leaves room for the bow to reach the outer strings.",
  },
];
export const mentions = (e: Show, name: string) =>
  [e.form, e.details].join(" ").toLowerCase().includes(name.toLowerCase());
export function Poster({
  event: e,
  shared = false,
}: {
  event: Show;
  shared?: boolean;
}) {
  const instrument = instruments.find((i) => mentions(e, i.name));
  const art = instrument?.art ?? "tambura";
  return (
    <div
      className={"poster poster-" + art + (e.form === "Vocal" ? " solo" : "")}
      style={{ viewTransitionName: shared ? "concert-art" : undefined }}
    >
      <div className="print" aria-hidden="true" />
      <img src={"/" + art + ".webp"} alt="" draggable={false} />
      <span className="poster-time">
        <Clock3 />
        {clock(e.start)}
      </span>
      <div className="billing">
        <small>{e.form}</small>
        <strong>{e.artist}</strong>
      </div>
    </div>
  );
}
export type ConcertActions = {
  saved: string[];
  save: (e: Show) => void;
  open: (e: Show) => void;
  quick: (e: Show) => void;
  plan: (e: Show) => void;
};
export function ConcertCard({
  event: e,
  actions: a,
}: {
  event: Show;
  actions: ConcertActions;
}) {
  const saved = a.saved.includes(e.id);
  return (
    <article className="concert">
      <button className="card" onClick={() => a.open(e)}>
        <Poster event={e} />
        <div className="card-info">
          <span>
            {when(e.date)} · {admission(e)}
          </span>
          <span>
            <MapPin />
            {e.venue}
          </span>
          <small className="card-kind">
            {provenance(e, import.meta.env.DEV)}
          </small>
        </div>
      </button>
      <button
        className="save"
        aria-label={"Save " + e.artist}
        aria-pressed={saved}
        onClick={() => a.save(e)}
      >
        <Bookmark fill={saved ? "currentColor" : "none"} />
      </button>
      <button
        className="quick"
        aria-label={"Quick look · " + e.artist}
        onClick={() => a.quick(e)}
      >
        <Eye />
        <span>Quick look</span>
      </button>
    </article>
  );
}
export function Sheet({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(ev) => {
        if (ev.target === ref.current) close();
      }}
    >
      <div className="sheet">
        <div className="spread">
          <small>{title}</small>
          <button aria-label="Close" className="circle" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function EventDetail({
  event: e,
  actions: a,
  book,
  back,
  compact = false,
}: {
  event: Show;
  actions: ConcertActions;
  book: () => void;
  back: () => void;
  compact?: boolean;
}) {
  const saved = a.saved.includes(e.id);
  const isRealOrg = e.id.startsWith("org-");
  const source = e.source
    ? new URL(e.source).hostname
    : isRealOrg
      ? e.orgName
        ? "Verified organizer · " + e.orgName
        : "Verified organizer"
      : "Fictional demo programme";
  const offer =
    e.mode === "Reserved"
      ? "Select seats"
      : e.mode === "General"
        ? "Buy general admission"
        : e.mode === "RSVP"
          ? "RSVP"
          : "";
  const canBook = !e.source && !!offer && (isRealOrg || import.meta.env.DEV);
  return (
    <>
      {!compact && (
        <button onClick={back} aria-label="Close" className="return">
          <ArrowLeft /> Back to programme
        </button>
      )}
      <section className={compact ? "detail compact" : "detail"}>
        <Poster event={e} shared={!compact} />
        <div>
          <small>{e.form}</small>
          <h2>{e.artist}</h2>
          <div className="facts">
            <div>
              <CalendarDays />
              {when(e.date)} · {times(e)} IST
            </div>
            <div>
              <MapPin />
              {e.venue} · {e.area}, Chennai
            </div>
            <div>
              <Ticket />
              {admission(e)}
              {!e.source && !isRealOrg && offer ? " · Demo only" : ""}
            </div>
          </div>
          {e.rescheduleNote && (
            <p role="status">
              <strong>Rescheduled:</strong> {e.rescheduleNote}
            </p>
          )}
          {!compact && e.details && <p>{e.details}</p>}
          {e.policy && <p>{e.policy}</p>}
          <p className="source">
            Source · {source}
            {e.checked && (
              <>
                <br />
                Last checked{" "}
                {new Date(e.checked).toLocaleString("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "Asia/Kolkata",
                })}{" "}
                IST
              </>
            )}
          </p>
          <div className="row detail-actions">
            {e.source ? (
              <a
                className="cta"
                href={e.source}
                target="_blank"
                rel="noreferrer"
              >
                Organizer website <ArrowUpRight />
              </a>
            ) : (
              canBook && (
                <button className="cta" onClick={book}>
                  {offer}
                </button>
              )
            )}
            <button
              className="outline"
              aria-pressed={saved}
              onClick={() => a.save(e)}
            >
              <Bookmark fill={saved ? "currentColor" : "none"} />
              {saved ? "Remove from plan" : "Save to plan"}
            </button>
          </div>
          {!compact && (
            <button className="plan-day" onClick={() => a.plan(e)}>
              Plan this day <ArrowRight />
            </button>
          )}
          {compact && (
            <button onClick={() => a.open(e)}>
              Full details <ArrowRight />
            </button>
          )}
        </div>
      </section>
    </>
  );
}
