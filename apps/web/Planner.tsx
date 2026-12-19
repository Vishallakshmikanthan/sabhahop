import { useEffect, useState, Fragment } from "react";
import { Pin, Bookmark, ArrowDown } from "lucide-react";
import {
  dates,
  when,
  times,
  clock as displayTime,
  type Show,
} from "../../packages/domain/model";
import { plan, type Plan } from "../../packages/domain/planner";
import { api, useSaved } from "./client";
export function Planner({
  items,
  saved,
  save,
  date,
  change,
  open,
  sandbox,
}: {
  items: Show[];
  saved: string[];
  save: (e: Show) => void;
  date: string;
  change: (d: string) => void;
  open: (e: Show) => void;
  sandbox: boolean;
}) {
  const [pin, setPin] = useSaved(
      (sandbox ? "sample" : "live") + "pin" + date,
      "",
    ),
    [from, start] = useState(660),
    [to, end] = useState(1110),
    [admission, filter] = useState(""),
    [interest, like] = useState(""),
    [before, setBefore] = useState<ReturnType<typeof plan>>(),
    [after, setAfter] = useState<typeof before>(),
    [error, msg] = useState("");
  const shows = items.filter((e) => e.date === date);
  const convert = (v: string) =>
    v ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3)) : NaN;
  const clock = (v: number) =>
    Number.isFinite(v) ? new Date(v * 60000).toISOString().slice(11, 16) : "";
  const selected = shows.filter((e) => saved.includes(e.id));
  const prefs: Plan = {
    date,
    from,
    to,
    admission,
    interests: [...selected.map((e) => e.id), interest].filter(Boolean),
    pin: pin || undefined,
    previous: [],
    sandbox,
  };
  useEffect(() => {
    setBefore(undefined);
    setAfter(undefined);
    msg("");
  }, [date, from, to, admission, interest, pin, saved]);
  async function build(repair = false) {
    msg("");
    const previous = repair && before ? before.shows.map((e) => e.id) : [];
    const options = {
      ...prefs,
      previous,
      delay: repair ? previous[0] : undefined,
    };
    try {
      const answer = sandbox
        ? plan(shows, options)
        : await api(repair ? "/plans/replan" : "/plans", options);
      if (repair) setAfter(answer);
      else {
        setBefore(answer);
        setAfter(undefined);
      }
    } catch {
      msg("Planning unavailable. Try again shortly.");
    }
  }
  function timeline(data: NonNullable<typeof before>, title: string) {
    return (
      <section className="panel">
        <small>{title}</small>
        {data.shows.map((e, i) => (
          <Fragment key={e.id}>
            {i > 0 && (
              <p>
                <ArrowDown /> {data.travel} min estimated travel + 15 min
                arrival
              </p>
            )}
            <h3>{e.artist}</h3>
            <p>
              {e.id === pin ? "Pinned · " : ""}
              {times(e)} · {e.venue}
            </p>
            {!after && e.id !== pin && (
              <button onClick={() => setPin(e.id)}>
                <Pin />
                Pin this concert
              </button>
            )}
          </Fragment>
        ))}
        <p>{data.reason}</p>
      </section>
    );
  }
  return (
    <>
      <h2>My Plan</h2>
      <p>
        {sandbox ? "Fictional programme · " : ""}Build a two-concert day. Travel
        times are estimates. Delays are simulated.
      </p>
      <div className="panel stack">
        <div className="row">
          <label>
            Concert day
            <select
              value={date}
              onChange={(e) => {
                change(e.target.value);
              }}
            >
              {dates.map((d) => (
                <option value={d} key={d}>
                  {when(d)}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <input
              type="time"
              value={clock(from)}
              onChange={(e) => start(convert(e.target.value))}
            />
          </label>
          <label>
            Until
            <input
              type="time"
              value={clock(to)}
              onChange={(e) => end(convert(e.target.value))}
            />
          </label>
          <label>
            Admission
            <select value={admission} onChange={(e) => filter(e.target.value)}>
              <option value="">All</option>
              <option>Ticketed</option>
              <option>Non-ticketed</option>
            </select>
          </label>
          <label>
            Interest
            <select value={interest} onChange={(e) => like(e.target.value)}>
              <option value="">Any form</option>
              {[...new Set(shows.map((e) => e.form))].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Protect a concert
            <select value={pin} onChange={(e) => setPin(e.target.value)}>
              <option value="">No pin</option>
              {shows.map((e) => (
                <option key={e.id} value={e.id} disabled={e.end === null}>
                  {e.artist} · {displayTime(e.start)} · {e.venue}
                  {e.end === null ? " · End unconfirmed" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <button
            className="cta"
            disabled={!(from < to)}
            onClick={() => build()}
          >
            Build my plan
          </button>
          {before?.shows.length === 2 && (
            <button className="outline" onClick={() => build(true)}>
              Simulate 30-minute delay
            </button>
          )}
          {after && (
            <button onClick={() => setAfter(undefined)}>
              Reset simulation
            </button>
          )}
        </div>
        {!(from < to) && (
          <p role="alert">Choose both times, with the end after the start.</p>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="pair">
        {before && timeline(before, after ? "Before" : "Your itinerary")}
        {after && timeline(after, "After · simulated delay")}
      </div>
      <h3>Saved concerts</h3>
      {!selected.length && (
        <p>Bookmark a concert in Explore to give it priority on this day.</p>
      )}
      {selected.map((e) => (
        <div className="spread panel" key={e.id}>
          <button onClick={() => open(e)}>
            {when(e.date)} · {e.artist}
          </button>
          <div className="row">
            {(e.end !== null || pin === e.id) && (
              <button onClick={() => setPin(pin === e.id ? "" : e.id)}>
                <Pin />
                {pin === e.id ? "Unpin" : "Pin"}
              </button>
            )}
            <button onClick={() => save(e)}>
              <Bookmark />
              Remove
            </button>
          </div>
        </div>
      ))}
    </>
  );
}
