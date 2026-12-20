import { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  Bookmark,
  Clock3,
  MapPin,
  Pin,
  PinOff,
  Route,
  RotateCcw,
  TimerReset,
} from "lucide-react";
import {
  type Show,
  dates,
  when,
  clock,
  times,
} from "../../packages/domain/model";
import { plan, type Plan } from "../../packages/domain/planner";
import { api, useSaved } from "./client";
import { Poster } from "./Concert";
import "./planner.css";
type Result = ReturnType<typeof plan>;
const minutes = (value: string) =>
  value ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : NaN;
const time = (value: number) =>
  Number.isFinite(value)
    ? new Date(value * 60000).toISOString().slice(11, 16)
    : "";
export function Planner({
  items,
  saved,
  save,
  date,
  change,
  open,
  sandbox,
  explore,
}: {
  items: Show[];
  saved: string[];
  save: (e: Show) => void;
  date: string;
  change: (d: string) => void;
  open: (e: Show) => void;
  sandbox: boolean;
  explore: () => void;
}) {
  const [pin, setPin] = useSaved(
    (sandbox ? "sample" : "live") + "pin" + date,
    "",
  );
  const [from, start] = useState(660),
    [to, end] = useState(1110);
  const [admission, filter] = useState(""),
    [interest, like] = useState("");
  const [before, setBefore] = useState<Result>(),
    [after, setAfter] = useState<Result>();
  const [error, msg] = useState(""),
    [pending, wait] = useState(false);
  const [revision, rebuild] = useState(0);
  const request = useRef(0);
  const shows = items
    .filter((e) => e.date === date)
    .sort((a, b) => a.start - b.start);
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
  async function build(repair = false) {
    const sequence = ++request.current;
    msg("");
    if (!repair) {
      setBefore(undefined);
      setAfter(undefined);
    }
    if (!(from < to)) {
      wait(false);
      return;
    }
    if (!shows.length) {
      wait(false);
      return;
    }
    const previous = repair && before ? before.shows.map((e) => e.id) : [];
    const options = {
      ...prefs,
      previous,
      delay: repair ? previous[0] : undefined,
    };
    wait(true);
    try {
      const answer = sandbox
        ? plan(shows, options)
        : await api(repair ? "/plans/replan" : "/plans", options);
      if (sequence === request.current) (repair ? setAfter : setBefore)(answer);
    } catch {
      if (sequence === request.current)
        msg("Planning unavailable. Try again shortly.");
    } finally {
      if (sequence === request.current) wait(false);
    }
  }
  useEffect(() => {
    if (sandbox) {
      void build();
      return;
    }
    setAfter(undefined);
    setBefore(undefined);
    const timer = setTimeout(() => build(), 250);
    return () => {
      clearTimeout(timer);
      request.current++;
    };
  }, [date, from, to, admission, interest, pin, saved, items, revision]);
  const result = after ?? before;
  const stops = result?.shows ?? [];
  const previous = before?.shows ?? [];
  const gap =
    stops.length === 2
      ? stops[1].start - stops[0].end! - result!.travel - 15
      : 0;
  const conflict =
    after && previous.some((e) => !stops.some((s) => s.id === e.id));
  const shortfall =
    before && previous.length === 2
      ? previous[0].end! + 30 + before.travel + 15 - previous[1].start
      : 0;
  const slots = [...stops] as (Show | undefined)[];
  if (after && slots.length === 1 && stops[0].id === previous[1]?.id)
    slots.unshift(undefined);
  const toggle = (e: Show) => setPin(pin === e.id ? "" : e.id);
  function reset() {
    start(0);
    end(1439);
    filter("");
    like("");
    rebuild((r) => r + 1);
  }
  return (
    <section className="planner">
      <div className="spread">
        <h2>My Plan</h2>
        <small>
          {sandbox ? "Demo programme" : "Chennai"} · {when(date)}
        </small>
      </div>
      <div className="plan-controls panel">
        <label>
          Concert day
          <select value={date} onChange={(e) => change(e.target.value)}>
            {[...new Set([...dates, ...items.map((x) => x.date)])]
              .sort()
              .map((d) => (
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
            value={time(from)}
            onChange={(e) => start(minutes(e.target.value))}
          />
        </label>
        <label>
          Until
          <input
            type="time"
            value={time(to)}
            onChange={(e) => end(minutes(e.target.value))}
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
            {[...new Set(shows.map((e) => e.form))].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          Protect a concert
          <select value={pin} onChange={(e) => setPin(e.target.value)}>
            <option value="">No pin</option>
            {pin && !shows.some((e) => e.id === pin) && (
              <option value={pin}>Unavailable concert</option>
            )}
            {shows.map((e) => (
              <option key={e.id} value={e.id} disabled={!e.end}>
                {e.artist} · {clock(e.start)} · {e.venue}
                {!e.end ? " · End unconfirmed" : ""}
              </option>
            ))}
          </select>
        </label>
        <button
          className="cta"
          disabled={pending || !(from < to) || !shows.length}
          onClick={() => rebuild((r) => r + 1)}
        >
          Build my plan <ArrowRight />
        </button>
      </div>
      {!(from < to) && (
        <p role="alert">Choose both times, with the end after the start.</p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="planner-body">
        <div className="day">
          <div className="spread plan-head">
            <h3>{after ? "After · simulated" : "Your itinerary"}</h3>
            {after ? (
              <button className="outline" onClick={() => setAfter(undefined)}>
                <RotateCcw />
                Reset simulation
              </button>
            ) : (
              previous.length === 2 && (
                <button
                  className="outline"
                  disabled={pending}
                  onClick={() => build(true)}
                >
                  <TimerReset />
                  Simulate 30-minute delay
                </button>
              )
            )}
          </div>
          {pending && (
            <p className="sr" role="status">
              Checking concert times…
            </p>
          )}
          <div className="timeline" key={revision}>
            {[0, 1].map((i) => {
              const e = slots[i];
              const replaced =
                after && e && !previous.some((s) => s.id === e.id);
              return (
                <div className="leg" key={i}>
                  {i === 1 && (
                    <div className="transfer">
                      <Route />
                      {result && stops.length === 2 ? (
                        <span>
                          <strong>
                            {result.travel
                              ? result.travel + " min estimated transfer"
                              : "Same venue"}
                          </strong>{" "}
                          · 15 min arrival buffer
                          {gap > 0 ? " · " + gap + " min spare" : ""}
                        </span>
                      ) : (
                        "Allow 15 minutes for arrival"
                      )}
                    </div>
                  )}
                  {e ? (
                    <div
                      className={
                        "stop panel" +
                        (e.id === pin ? " locked" : "") +
                        (replaced ? " replacement" : "")
                      }
                      key={e.id}
                    >
                      <span className="order">{i + 1}</span>
                      <button
                        className="stop-info"
                        onClick={() =>
                          open(shows.find((s) => s.id === e.id) ?? e)
                        }
                      >
                        <Poster event={e} />
                        <div>
                          <small>
                            {replaced
                              ? "Replacement · "
                              : after && e.id === previous[0].id
                                ? "Delayed · "
                                : ""}
                            {times(e)}
                          </small>
                          <h3>{e.artist}</h3>
                          <p>
                            <MapPin />
                            {e.venue} · {e.area}
                          </p>
                        </div>
                      </button>
                      <button
                        className="pin"
                        aria-label={
                          (pin === e.id ? "Unpin " : "Pin ") + e.artist
                        }
                        aria-pressed={pin === e.id}
                        onClick={() => toggle(e)}
                      >
                        <Pin fill={pin === e.id ? "currentColor" : "none"} />
                        <span>{pin === e.id ? "Pinned" : "Pin"}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="stop vacancy" key="gap">
                      <span className="order">{i + 1}</span>
                      <div>
                        <h3>Open slot</h3>
                        <p>
                          {shows.length
                            ? "Try a longer window or another concert."
                            : "Choose a date with listings to start planning."}
                        </p>
                      </div>
                      {shows.length && !(from === 0 && to === 1439) ? (
                        <button onClick={reset}>
                          Try full day <ArrowRight />
                        </button>
                      ) : (
                        <button onClick={explore}>
                          Explore <ArrowRight />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <aside className="plan-notes">
          <div className="panel">
            <small>
              <Clock3 /> {after ? "Simulation" : "Timing notes"}
            </small>
            {after && (
              <>
                <h3>{conflict ? "Timing conflict" : "Still on time"}</h3>
                <p>Before · {previous.map((e) => e.artist).join(" → ")}</p>
                <p>
                  {previous[0].artist} ends at {clock(previous[0].end! + 30)}{" "}
                  instead of {clock(previous[0].end!)}.{" "}
                  {shortfall > 0
                    ? shortfall + " min short of the arrival buffer."
                    : ""}
                </p>
              </>
            )}
            <p role="status">
              {result?.reason ??
                "Pin a favourite and choose a time window for your two-concert day."}
            </p>
            {pin && (
              <button onClick={() => setPin("")}>
                <PinOff />
                Remove pin
              </button>
            )}
            <p className="estimate">
              Travel times are estimates. Delays are simulated. All times in
              IST.
            </p>
          </div>
          <div className="saved">
            <h3>Saved concerts</h3>
            {!selected.length && (
              <>
                <p>Save a concert to give it priority on this day.</p>
                <button onClick={explore}>
                  Browse concerts <ArrowRight />
                </button>
              </>
            )}
            {selected.map((e) => (
              <div key={e.id} className="saved-show">
                <button onClick={() => open(e)}>
                  {e.artist} · {clock(e.start)}
                </button>
                {e.end && (
                  <button
                    aria-label={"Protect " + e.artist}
                    aria-pressed={e.id === pin}
                    onClick={() => toggle(e)}
                  >
                    <Pin />
                  </button>
                )}
                <button
                  aria-label={"Remove " + e.artist}
                  onClick={() => save(e)}
                >
                  <Bookmark fill="currentColor" />
                </button>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </section>
  );
}
