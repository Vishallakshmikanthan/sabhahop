import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Landmark,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { academy, dates, when, type Show } from "../../packages/domain/model";
import {
  facets,
  programme,
  notice,
  type Feed,
  type Filters,
} from "./programme";
import {
  ConcertCard,
  Sheet,
  instruments,
  mentions,
  type ConcertActions,
} from "./Concert";
import { Gallery } from "./Gallery";
import type { SyncMeta } from "./useCatalogue";
import "./explore.css";
export const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
function Rail({
  title,
  children,
  count,
}: {
  title: string;
  children: ReactNode[];
  count: number;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [expanded, expand] = useState(false);
  const [bounds, set] = useState([true, false]);
  useLayoutEffect(() => {
    const el = track.current!;
    function check() {
      set([
        el.scrollLeft < 2,
        el.scrollWidth - el.clientWidth - el.scrollLeft < 2,
      ]);
    }
    const obs = new ResizeObserver(check);
    obs.observe(el);
    el.addEventListener("scroll", check);
    return () => {
      obs.disconnect();
      el.removeEventListener("scroll", check);
    };
  }, [count]);
  function move(n: number) {
    const el = track.current!;
    el.scrollBy({ left: n * el.clientWidth * 0.85 });
  }
  return (
    <section className="rail" aria-label={title}>
      <div className="spread rail-head">
        <h2>{title}</h2>
        <div className="row">
          <button
            className="see"
            aria-expanded={expanded}
            aria-label={(expanded ? "Collapse " : "See all ") + title}
            onClick={() => expand(!expanded)}
          >
            {expanded ? "Collapse" : "See all"} <ArrowRight />
          </button>
          {!expanded &&
            !bounds.every(Boolean) &&
            [-1, 1].map((n, i) => (
              <button
                key={n}
                className="circle"
                disabled={bounds[i]}
                aria-label={(n < 0 ? "Previous " : "Next ") + title}
                onClick={() => move(n)}
              >
                {n < 0 ? <ChevronLeft /> : <ChevronRight />}
              </button>
            ))}
        </div>
      </div>
      <div ref={track} className={"track" + (expanded ? " expanded" : "")}>
        {expanded ? children : children.slice(0, 12)}
      </div>
    </section>
  );
}
function FilterSheet({
  items,
  filters,
  set,
  close,
}: {
  items: Show[];
  filters: Filters;
  set: (f: Filters) => void;
  close: () => void;
}) {
  const [draft, edit] = useState(filters);
  return (
    <Sheet title="Concert filters" close={close}>
      <h2>Refine your search</h2>
      {facets.map((key, i) => (
        <label key={key}>
          {["Neighbourhood", "Sabha", "Concert form", "Admission"][i]}
          <select
            aria-label={key}
            value={draft[key] || ""}
            onChange={(ev) => edit({ ...draft, [key]: ev.target.value })}
          >
            <option value="">All</option>
            {[...new Set(items.map((e) => e[key]))].sort().map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      ))}
      <div className="spread">
        <button onClick={() => edit({})}>Reset</button>
        <button
          className="cta"
          onClick={() => {
            set(draft);
            close();
          }}
        >
          Apply filters <ArrowRight />
        </button>
      </div>
    </Sheet>
  );
}
export function Explore({
  items,
  feed,
  meta,
  retry,
  date,
  choose,
  q,
  search,
  sandbox,
  switchMode,
  actions,
  visible,
}: {
  items: Show[];
  feed: Feed;
  meta?: SyncMeta;
  retry: () => void;
  date: string;
  choose: (d: string) => void;
  q: string;
  search: (s: string) => void;
  sandbox: boolean;
  switchMode?: () => void;
  actions: ConcertActions;
  visible: boolean;
}) {
  const [filters, set] = useState<Filters>({});
  const [filtering, show] = useState(false);
  const ribbon = useRef<HTMLDivElement>(null);
  const result = programme(items, date, q, filters, feed);
  const { current, upcoming, matches, status, next, filtered } = result;
  const allDates = [
    ...new Set([...dates, ...items.map((e) => e.date)]),
  ].sort();
  const index = allDates.indexOf(date);
  const top = () => document.querySelector("#concerts")?.scrollIntoView();
  useLayoutEffect(() => {
    const el = ribbon.current!;
    function align() {
      const active = el.querySelector<HTMLElement>(".current");
      if (active)
        el.scrollLeft =
          active.offsetLeft - el.clientWidth / 2 + active.clientWidth / 2;
    }
    const observer = new ResizeObserver(align);
    observer.observe(el);
    align();
    return () => observer.disconnect();
  }, [date, visible]);
  useEffect(() => {
    if (!visible) show(false);
  }, [visible]);
  function clear() {
    set({});
    search("");
  }
  function narrow(value: Filters, term: string, events: Show[]) {
    set(value);
    search(term);
    choose(
      events.some((e) => e.date === date)
        ? date
        : (events.find((e) => e.date > date)?.date ?? events[0].date),
    );
    requestAnimationFrame(top);
  }
  const venues = [...new Set(matches.map((e) => e.venue))];
  const available = instruments.filter((i) =>
    matches.some((e) => mentions(e, i.name)),
  );
  const cards = (events: Show[]) =>
    events.map((e) => <ConcertCard event={e} key={e.id} actions={actions} />);
  const catalogue = feed !== "loading" && feed !== "error";
  return (
    <div id="concerts" className="wrap">
      <h2 className="sr">Explore concerts</h2>
      <div className="programme-bar">
        <label className="picker">
          <CalendarDays />
          {when(date, { month: "short", year: "numeric" })}
          <ChevronDown />
          <select
            aria-label="Choose concert date"
            value={date}
            onChange={(ev) => choose(ev.target.value)}
          >
            {allDates.map((d) => (
              <option key={d} value={d}>
                {when(d)}
              </option>
            ))}
          </select>
        </label>
        <div className="date-scroll">
          <button
            disabled={index <= 0}
            aria-label="Previous date"
            onClick={() => choose(allDates[index - 1])}
          >
            <ChevronLeft />
          </button>
          <div className="ribbon" ref={ribbon}>
            {allDates.map((d) => (
              <button
                key={d}
                aria-label={when(d)}
                className={date === d ? "current" : ""}
                aria-pressed={date === d}
                onClick={() => choose(d)}
              >
                <span>
                  {today === d ? "Today" : when(d, { weekday: "short" })}
                </span>{" "}
                {d.slice(-2)}
              </button>
            ))}
          </div>
          <button
            disabled={index < 0 || index === allDates.length - 1}
            aria-label="Next date"
            onClick={() => choose(allDates[index + 1])}
          >
            <ChevronRight />
          </button>
        </div>
        <button
          className={"outline filter-button" + (filtered ? " active" : "")}
          aria-expanded={filtering}
          onClick={() => show(true)}
        >
          <SlidersHorizontal />
          Filters
        </button>
        {switchMode && (
          <button
            className="programme-switch"
            onClick={() => {
              clear();
              switchMode();
            }}
          >
            {sandbox ? "Demo programme" : "Published programme"} <ChevronDown />
          </button>
        )}
      </div>
      {filtering && (
        <FilterSheet
          items={items}
          filters={filters}
          set={set}
          close={() => show(false)}
        />
      )}
      {filtered && (
        <div className="chips row">
          {facets.map(
            (k) =>
              filters[k] && (
                <button
                  className="outline"
                  key={k}
                  onClick={() => set({ ...filters, [k]: "" })}
                >
                  {filters[k]} <X />
                </button>
              ),
          )}
          {q.trim() && (
            <button className="outline" onClick={() => search("")}>
              “{q}” <X />
            </button>
          )}
          <button onClick={clear}>Clear filters</button>
        </div>
      )}
      {!sandbox && meta?.run && (
        <div className="sync-meta">
          <span>
            Live catalogue ({items.length} concerts) · AWS sync run{" "}
            <code>{meta.run}</code>
            {meta.checked
              ? " · Checked " +
                new Date(meta.checked).toLocaleString("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "Asia/Kolkata",
                }) +
                " IST"
              : ""}
          </span>
          <a href={academy} target="_blank" rel="noreferrer">
            Music Academy <ArrowUpRight />
          </a>
        </div>
      )}
      {status !== "ready" && (
        <div className={"notice " + status} role="status">
          <div>{notice(status, date)}</div>
          {status !== "loading" && (
            <div className="row">
              {["empty", "error", "stale"].includes(status) && (
                <>
                  <button className="outline" onClick={retry}>
                    Retry
                  </button>
                  <a href={academy} target="_blank" rel="noreferrer">
                    Academy programme <ArrowUpRight />
                  </a>
                </>
              )}
              {!current.length && next && (
                <button className="cta" onClick={() => choose(next)}>
                  Show {when(next)} <ArrowRight />
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {catalogue && (
        <>
          {!!current.length && (
            <Rail
              key={date + q + JSON.stringify(filters)}
              title={filtered ? "Matching concerts" : "Featured Kutcheris"}
              count={current.length}
            >
              {cards(current)}
            </Rail>
          )}
          {!!upcoming.length && (
            <Rail
              key={"up" + date + q + JSON.stringify(filters)}
              title="Upcoming"
              count={upcoming.length}
            >
              {cards(upcoming)}
            </Rail>
          )}
          {!!venues.length && (
            <section className="browse">
              <div className="spread">
                <h2>Browse by Sabha</h2>
                <button className="see" onClick={() => show(true)}>
                  All filters <SlidersHorizontal />
                </button>
              </div>
              <div className="venues">
                {venues.map((venue) => {
                  const group = matches.filter((e) => e.venue === venue);
                  return (
                    <button
                      key={venue}
                      onClick={() => narrow({ ...filters, venue }, q, group)}
                    >
                      <Landmark />
                      <div>
                        <h3>{venue}</h3>
                        <p>
                          {group[0].area} · {group.length}{" "}
                          {group.length === 1 ? "concert" : "concerts"}
                        </p>
                      </div>
                      <ArrowUpRight />
                    </button>
                  );
                })}
              </div>
            </section>
          )}
          {!!available.length && (
            <Gallery
              events={matches}
              browse={(name, events) => narrow(filters, name, events)}
            />
          )}
        </>
      )}
    </div>
  );
}
