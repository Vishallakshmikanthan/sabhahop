import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowUpRight,
  Sun,
  Moon,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  MapPin,
  SlidersHorizontal,
  Armchair,
  Search,
  X,
  Menu,
  Clock3,
  UserRound,
  ChevronDown,
} from "lucide-react";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "@fontsource-variable/noto-sans-tamil/index.css";
import "./style.css";
import "./flows.css";
import {
  type Show,
  day,
  dates,
  times,
  when,
  clock,
} from "../../packages/domain/model";
import { demo } from "./demo";
import { Booking, Orders, Organizer, Planner } from "./flows";
import { api, useSaved } from "./client";

const local = import.meta.env.DEV;
const pages = local
  ? ["Explore", "My Plan", "My Tickets", "For Organizers"]
  : ["Explore", "My Plan"];
const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
function Mark() {
  return (
    <svg width="42" height="42" viewBox="-24 -24 48 48" aria-hidden="true">
      <circle r="23" fill="#ff7037" />
      <g fill="none" stroke="#281107" strokeWidth="1.45">
        {Array.from({ length: 12 }, (_, i) => (
          <ellipse
            key={i}
            cy="-9.8"
            rx="4.6"
            ry="9"
            transform={"rotate(" + 30 * i + ")"}
          />
        ))}
      </g>
      <circle r="4" fill="#24110a" />
    </svg>
  );
}
function Hero({ preview }: { preview: () => void }) {
  const hero = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = hero.current!;
    if (
      matchMedia("(prefers-reduced-motion:reduce)").matches ||
      navigator.hardwareConcurrency < 4
    )
      return;
    let frame = 0,
      x = 0,
      y = 0;
    function update() {
      frame = 0;
      el.style.setProperty("--dx", x + "px");
      el.style.setProperty("--dy", y + Math.min(22, scrollY * 0.06) + "px");
    }
    function draw() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    function move(e: PointerEvent) {
      if (e.pointerType === "mouse") {
        x = (e.clientX / innerWidth - 0.5) * 19;
        y = (e.clientY / innerHeight - 0.4) * 10;
        draw();
      }
    }
    window.addEventListener("scroll", draw);
    el.addEventListener("pointermove", move);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", draw);
      el.removeEventListener("pointermove", move);
    };
  }, []);
  return (
    <section ref={hero} className="hero">
      <div className="art">
        <img className="stage" alt="" src="/stage.webp" />
        <div className="glow" />
        <img
          className="veena"
          alt="A carved Saraswati veena under brass lamps"
          src="/veena.webp"
        />
      </div>
      <div className="intro">
        <div className="label">
          <i /> Chennai · Margazhi 2026
        </div>
        <h1>
          Take your <em>seat.</em>
        </h1>
        <p>
          Discover Carnatic concerts, plan your sabha hops,
          <br className="wide" /> and find the best seat in the house.
        </p>
        <div className="row">
          <button
            className="cta"
            onClick={() =>
              document.querySelector("#concerts")?.scrollIntoView()
            }
          >
            Explore concerts <ArrowRight />
          </button>
          <button className="secondary" onClick={preview}>
            <Armchair /> Seat preview <small>Demo</small>
          </button>
        </div>
      </div>
    </section>
  );
}
function currentPage() {
  try {
    const name = decodeURIComponent(location.hash.slice(1));
    return pages.includes(name) ? name : pages[0];
  } catch {
    return pages[0];
  }
}
function App() {
  const [page, setPage] = useState(currentPage),
    [theme, setTheme] = useSaved("theme", "dark"),
    [date, setDate] = useSaved("date", dates.includes(today) ? today : day(0)),
    [saved, save] = useSaved<string[]>("saved", []),
    [menu, toggle] = useState(""),
    [detail, show] = useState<Show | null>(null),
    [book, setBook] = useState<Show | null>(null),
    [status, message] = useState("Loading programme…"),
    [data, set] = useState<Show[]>([]),
    [q, search] = useState(""),
    [filters, filter] = useState<Record<string, string>>({}),
    [version, refresh] = useState(0);
  useEffect(() => {
    if (!menu) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector("dialog[open]"))
        toggle("");
    }
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [menu]);
  const samples = import.meta.env.DEV || import.meta.env.VITE_DEMO === "true";
  const [sample, setSample] = useSaved("demo", samples);
  const sandbox = sample && samples;
  const items = sandbox
    ? [...demo, ...data.filter((e) => e.id.startsWith("org-"))]
    : data.filter((e) => e.source);
  const go = (p: string) => {
    location.hash = encodeURIComponent(p);
    toggle("");
    show(null);
    setBook(null);
    setPage(p);
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    function back() {
      setPage(currentPage());
      show(null);
      setBook(null);
      toggle("");
    }
    back();
    window.addEventListener("hashchange", back);
    return () => window.removeEventListener("hashchange", back);
  }, []);
  useEffect(() => {
    api("/events?limit=500")
      .then((r) => {
        set(r.events);
        message(
          r.stale
            ? "Last import failed. Showing the last good programme."
            : r.events.length
              ? ""
              : "No published programme yet.",
        );
      })
      .catch(() =>
        message("Programme unavailable. Check your connection and retry."),
      );
  }, [version]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const toggleSave = (e: Show) =>
    save(
      saved.includes(e.id)
        ? saved.filter((id) => e.id !== id)
        : [...saved, e.id],
    );
  const choices = ["area", "venue", "form", "admission"] as const;
  const results = items
    .filter(
      (e) =>
        e.date === date &&
        choices.every((k) => !filters[k] || filters[k] === e[k]) &&
        [e.artist, e.form, e.venue, e.area, e.details]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase().trim()),
    )
    .sort((a, b) => a.start - b.start);
  const start = Math.max(
    0,
    Math.min(dates.length - 7, dates.indexOf(date) - 2),
  );
  const nav = (
    <>
      {pages.map((p) => (
        <button
          key={p}
          className={p === page ? "active" : ""}
          onClick={() => go(p)}
        >
          {p}
        </button>
      ))}
    </>
  );
  const selected =
    items.find((e) => e.id === "sample-" + date + "0") ||
    demo.find((e) => e.date === date)!;
  return (
    <>
      <header>
        <button className="logo" onClick={() => go(pages[0])}>
          <Mark />
          SabhaHop
        </button>
        <nav>{nav}</nav>
        <div className="tools">
          <button
            aria-label="Search concerts"
            onClick={() => {
              go(pages[0]);
              toggle("search");
              setTimeout(() => {
                document.querySelector("#concerts")?.scrollIntoView();
                document
                  .querySelector<HTMLInputElement>("#query")
                  ?.focus({ preventScroll: true });
              }, 50);
            }}
          >
            <Search />
          </button>
          <button
            aria-label="Switch theme"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </button>
          <button
            className="circle"
            aria-label="Account"
            aria-expanded={menu === "account"}
            onClick={() => toggle(menu === "account" ? "" : "account")}
          >
            <UserRound />
          </button>
          <button
            className="mobile"
            aria-label="Menu"
            aria-expanded={menu === "nav"}
            onClick={() => toggle(menu ? "" : "nav")}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
        {["account", "nav"].includes(menu) && (
          <div className="popup panel">
            {nav}
            <button
              onClick={() => document.documentElement.classList.toggle("large")}
            >
              Toggle large text
            </button>
            {samples && (
              <button
                onClick={() => {
                  setSample(!sample);
                  go("Explore");
                }}
              >
                {sandbox ? "Published programme" : "Demo catalogue"}
              </button>
            )}
          </div>
        )}
      </header>
      <main>
        {book ? (
          <Booking
            event={book}
            close={() => setBook(null)}
            tickets={() => go(pages[2])}
          />
        ) : page === pages[1] ? (
          <Planner
            key={date}
            items={items}
            saved={saved}
            save={toggleSave}
            date={date}
            change={setDate}
            open={show}
            sandbox={sandbox}
          />
        ) : page === pages[2] ? (
          <Orders />
        ) : page === pages[3] ? (
          <Organizer reload={() => refresh(version + 1)} />
        ) : (
          <>
            <Hero preview={() => setBook(selected)} />
            <section id="concerts">
              <div className="spread">
                <h2>Explore concerts</h2>
                <div className="row">
                  <label className="picker">
                    <CalendarDays />
                    {when(date, { month: "long", year: "numeric" })}
                    <ChevronDown />
                    <select
                      aria-label="Choose concert date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    >
                      {dates.map((d) => (
                        <option key={d} value={d}>
                          {when(d)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className={
                      "outline " +
                      (choices.some((k) => filters[k]) ? "active" : "")
                    }
                    aria-expanded={menu === "filters"}
                    onClick={() => toggle(menu === "filters" ? "" : "filters")}
                  >
                    <SlidersHorizontal /> Filters
                  </button>
                </div>
              </div>
              {menu === "search" && (
                <div className="row">
                  <input
                    id="query"
                    type="search"
                    aria-label="Search artist, instrument or sabha"
                    placeholder="Search artist, instrument or sabha"
                    value={q}
                    onChange={(e) => search(e.target.value)}
                  />
                  <button
                    aria-label="Clear search"
                    onClick={() => {
                      search("");
                      toggle("");
                    }}
                  >
                    <X />
                  </button>
                </div>
              )}
              {menu === "filters" && (
                <div className="filters">
                  {choices.map((k, i) => (
                    <select
                      key={k}
                      aria-label={k}
                      value={filters[k] || ""}
                      onChange={(e) =>
                        filter({ ...filters, [k]: e.target.value })
                      }
                    >
                      <option value="">
                        {
                          [
                            "All areas",
                            "All sabhas",
                            "All forms",
                            "All admissions",
                          ][i]
                        }
                      </option>
                      {[...new Set(items.map((e) => e[k]))].sort().map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  ))}
                  <button onClick={() => filter({})}>Reset</button>
                </div>
              )}
              <div className="dates">
                <button
                  className="circle"
                  disabled={date === dates[0]}
                  aria-label="Previous date"
                  onClick={() => setDate(dates[dates.indexOf(date) - 1])}
                >
                  <ChevronLeft />
                </button>
                {dates.slice(start, start + 7).map((d) => (
                  <button
                    key={d}
                    className={date === d ? "current" : ""}
                    aria-pressed={date === d}
                    onClick={() => setDate(d)}
                  >
                    <span>
                      {d === today ? "Today" : when(d, { weekday: "short" })}
                    </span>{" "}
                    {d.slice(-2)}
                  </button>
                ))}
                <button
                  aria-label="Next date"
                  className="circle"
                  disabled={date === dates.at(-1)}
                  onClick={() => setDate(dates[dates.indexOf(date) + 1])}
                >
                  <ChevronRight />
                </button>
              </div>
              <div className="spread meta">
                <span>
                  {results.length} concerts ·{" "}
                  {when(date, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}
                </span>
                {samples && (
                  <button onClick={() => setSample(!sample)}>
                    {sandbox ? "Demo programme" : "Published programme"}{" "}
                    <ChevronDown />
                  </button>
                )}
              </div>
              {q && menu !== "search" && (
                <button onClick={() => search("")}>
                  Clear search · {q}
                  <X />
                </button>
              )}
              {!sandbox && status && (
                <p>
                  {status}{" "}
                  <a
                    href="https://musicacademymadras.in/100th-annual-concerts-2026/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Academy programme ↗
                  </a>{" "}
                  · <button onClick={() => refresh(version + 1)}>Retry</button>
                </p>
              )}
              {!results.length && (
                <p>
                  No matches for this date.{" "}
                  <button
                    onClick={() => {
                      filter({});
                      search("");
                    }}
                  >
                    Clear filters
                  </button>
                </p>
              )}
              <div className="grid" key={date}>
                {results.map((e) => (
                  <article key={e.id}>
                    <button className="card" onClick={() => show(e)}>
                      <div
                        className={
                          "cover c" +
                          ([
                            "Vocal",
                            "Mridangam",
                            "Violin",
                            "Veena",
                            "Ghatam",
                          ].findIndex((k) => e.form.includes(k)) +
                            1)
                        }
                      >
                        <img
                          src={
                            "/" +
                            (e.form.includes("Violin")
                              ? "violin"
                              : e.form.includes("Mridangam")
                                ? "drum"
                                : e.form.includes("Veena")
                                  ? "veena"
                                  : e.form.includes("Ghatam")
                                    ? "pot"
                                    : "tambura") +
                            ".webp"
                          }
                          alt=""
                        />
                        <span>
                          <Clock3 />
                          {clock(e.start)}
                        </span>
                      </div>
                      <div className="copy">
                        <small>{e.form}</small>
                        <h3>{e.artist}</h3>
                        <p>
                          <MapPin />
                          {e.venue}
                        </p>
                        <div className="spread">
                          <span>{e.admission}</span>
                          <span>
                            {e.source
                              ? "Published schedule"
                              : e.id.startsWith("sample")
                                ? "Demo"
                                : "Demo organizer"}{" "}
                            <ArrowUpRight />
                          </span>
                        </div>
                      </div>
                    </button>
                    <button
                      aria-label={"Save " + e.artist}
                      aria-pressed={saved.includes(e.id)}
                      className="save"
                      onClick={() => toggleSave(e)}
                    >
                      <Bookmark
                        fill={saved.includes(e.id) ? "currentColor" : "none"}
                      />
                    </button>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
      {detail && (
        <Detail
          e={detail}
          close={() => show(null)}
          save={() => toggleSave(detail)}
          saved={saved.includes(detail.id)}
          book={() => {
            setBook(detail);
            show(null);
            scrollTo(0, 0);
          }}
        />
      )}
      <footer>
        SabhaHop · Chennai, India{" "}
        <button onClick={() => go(pages[1])}>
          My Plan <ArrowRight />
        </button>
      </footer>
    </>
  );
}
function Detail({
  e,
  close,
  save,
  saved,
  book,
}: {
  e: Show;
  close: () => void;
  save: () => void;
  saved: boolean;
  book: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="spread">
        <small>
          {e.source
            ? "Published schedule"
            : e.id.startsWith("sample")
              ? "Fictional demo"
              : "Organizer listing"}{" "}
          · {e.form}
        </small>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <h2>{e.artist}</h2>
      <p>
        {when(e.date)} · {times(e)} IST
      </p>
      <p>
        {e.venue} · {e.area} · {e.admission}
      </p>
      <p>{e.details}</p>
      <p>{e.policy}</p>
      {e.checked && <p>Checked {new Date(e.checked).toLocaleString()}</p>}
      <div className="row">
        {e.source ? (
          <a className="cta" href={e.source} target="_blank" rel="noreferrer">
            Organizer website <ArrowUpRight />
          </a>
        ) : (
          e.mode !== "Listing" && (
            <button className="cta" onClick={book}>
              {e.mode === "Reserved"
                ? "Select seats"
                : e.mode === "RSVP"
                  ? "RSVP"
                  : "Buy general admission"}
            </button>
          )
        )}
        <button className="outline" onClick={save}>
          <Bookmark />
          {saved ? "Remove from plan" : "Save to plan"}
        </button>
      </div>
    </dialog>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
