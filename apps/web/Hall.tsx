import {
  lazy,
  Suspense,
  useState,
  useEffect,
  useMemo,
  type KeyboardEvent,
} from "react";
import { Check, Eye, Accessibility, Clock3, X } from "lucide-react";
import {
  layout as defaultLayout,
  type HallLayout,
  type Seat,
  cash,
} from "../../packages/domain/model";
import "./hall.css";

const Sightline = lazy(() =>
  import("./Sightline").catch(() => ({
    default: () => (
      <p role="status">3D unavailable. Use the map or seat list.</p>
    ),
  })),
);

function geometry(s: Seat, stage: number[]) {
  const depth = s.z - stage[2],
    offset = s.x - stage[0];
  return (
    s.id +
    " · " +
    Math.hypot(depth, offset).toFixed(1) +
    " m to centre · " +
    Math.round((Math.atan2(Math.abs(offset), depth) * 180) / Math.PI) +
    "° " +
    (offset < 0 ? "left" : "right") +
    " · " +
    s.y.toFixed(2) +
    " m rise"
  );
}

const modes = ["Map", "Seat list", "3D view"];

export function Hall({
  hall = defaultLayout,
  selection,
  focus,
  select,
  look,
  mode,
  view,
  stock,
}: {
  hall?: HallLayout;
  selection: Seat[];
  focus: Seat;
  select: (s: Seat) => void;
  look: (s: Seat) => void;
  mode: string;
  view: (s: string) => void;
  stock?: Record<string, string>;
}) {
  const [other, compare] = useState<Seat>();
  const [reset, replay] = useState(0);
  const second = other?.id === focus.id ? undefined : other;
  const [section, area] = useState(""),
    [row, change] = useState("");

  const sections = useMemo(
    () => [...new Set(hall.seats.map((s) => s.section))],
    [hall.seats],
  );
  const group = hall.seats.filter((s) => !section || s.section === section);
  const rows = [...new Set(group.map((s) => s.row))];
  const chairs = group.filter((s) => !row || s.row === row);
  const pos = chairs.findIndex((s) => s.id === focus.id);

  // Group displayed chairs by row so ANY auditorium seating plan (4..20 seats/row, custom aisles) renders crisply
  const byRow = useMemo(() => {
    const map = new Map<string, Seat[]>();
    for (const s of chairs) {
      const list = map.get(s.row) || [];
      list.push(s);
      map.set(s.row, list);
    }
    return [...map.entries()];
  }, [chairs]);

  useEffect(() => {
    if (pos === -1) {
      area("");
      change("");
    }
  }, [pos]);

  function state(s: Seat) {
    return (
      stock?.[s.id] ||
      (selection.some((x) => x.id === s.id)
        ? "Selected"
        : stock
          ? "Available"
          : "Preview")
    );
  }

  function move(ev: KeyboardEvent<HTMLButtonElement>, index: number, rowLen: number) {
    const step = (
      {
        ArrowRight: 1,
        ArrowLeft: -1,
        ArrowDown: rowLen,
        ArrowUp: -rowLen,
      } as Record<string, number>
    )[ev.key];
    if (!step) return;
    ev.preventDefault();
    const root = ev.currentTarget.closest(".seats,.seatlist");
    if (!root) return;
    const seats = root.querySelectorAll<HTMLButtonElement>(".seat");
    for (let n = index + step; n >= 0 && n < seats.length; n += step) {
      if (!seats[n].disabled) {
        seats[n].focus();
        break;
      }
    }
  }

  let runningIndex = 0;

  return (
    <>
      <div className="spread hall-tools">
        <div
          className="segments"
          style={{ "--index": modes.indexOf(mode) } as React.CSSProperties}
        >
          {modes.map((t) => (
            <button key={t} aria-pressed={mode === t} onClick={() => view(t)}>
              {t}
            </button>
          ))}
        </div>
        <div className="row">
          <select
            aria-label="Section"
            value={section}
            onChange={(ev) => {
              const v = ev.target.value;
              area(v);
              change("");
              if (v && focus.section !== v)
                look(hall.seats.find((s) => s.section === v)!);
            }}
          >
            <option value="">All sections</option>
            {sections.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            aria-label="Row"
            value={row}
            onChange={(ev) => {
              const v = ev.target.value;
              change(v);
              if (v) {
                const match =
                  group.find(
                    (s) => s.row === v && s.id.slice(1) === focus.id.slice(1),
                  ) || group.find((s) => s.row === v);
                if (match) look(match);
              }
            }}
          >
            <option value="">All rows</option>
            {rows.map((v) => (
              <option key={v} value={v}>
                Row {v}
              </option>
            ))}
          </select>
        </div>
      </div>

      {mode === "3D view" ? (
        <>
          <div className="spread comparison">
            <small>
              {hall.verified ? "Verified hall" : "Illustrative"} · {focus.id} ·{" "}
              {cash(focus.price)}
            </small>
            <div className="row">
              <button onClick={() => replay((n) => n + 1)}>Reset camera</button>
              {second ? (
                <>
                  <select
                    aria-label="Compare with"
                    value={second.id}
                    onChange={(ev) =>
                      compare(
                        hall.seats.find((s) => s.id === ev.target.value),
                      )
                    }
                  >
                    {hall.seats.map((s) => (
                      <option
                        value={s.id}
                        key={s.id}
                        disabled={s.id === focus.id}
                      >
                        {s.id} · {s.section}
                      </option>
                    ))}
                  </select>
                  <button
                    aria-label="Stop comparing"
                    onClick={() => compare(undefined)}
                  >
                    <X />
                  </button>
                </>
              ) : (
                <button
                  className="outline"
                  onClick={() =>
                    compare(
                      selection.find((s) => s.id !== focus.id) ??
                        (focus.section === sections[0]
                          ? hall.seats.at(-1)
                          : hall.seats[Math.min(5, hall.seats.length - 1)]),
                    )
                  }
                >
                  Compare seats
                </button>
              )}
            </div>
          </div>
          <Suspense fallback={<p>Loading hall…</p>}>
            <Sightline
              seat={focus}
              second={second}
              reset={reset}
              hall={hall}
            />
          </Suspense>
          <div className="dimensions">
            {[focus, ...(second ? [second] : [])].map((s) => (
              <span key={s.id}>{geometry(s, hall.stage)}</span>
            ))}
          </div>
          <div className="spread camera-controls">
            <button disabled={pos <= 0} onClick={() => look(chairs[pos - 1])}>
              Previous
            </button>
            <button
              className="outline"
              disabled={!!stock?.[focus.id]}
              onClick={() => select(focus)}
            >
              {selection.some((x) => x.id === focus.id)
                ? "Remove"
                : stock?.[focus.id] || "Select"}{" "}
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
      ) : mode === "Seat list" ? (
        <>
          <div className="stage-label">Stage</div>
          <div className="seatlist">
            {chairs.map((s, i) => {
              const status = state(s);
              const description = [
                s.id,
                status,
                s.accessible ? "Wheelchair space" : "",
                cash(s.price),
              ].filter(Boolean);
              return (
                <button
                  key={s.id}
                  aria-label={description.join(" ")}
                  disabled={!!stock?.[s.id]}
                  aria-pressed={selection.some((x) => x.id === s.id)}
                  onKeyDown={(ev) => move(ev, i, 1)}
                  onClick={() => select(s)}
                  className={status + " seat " + s.section.replace(/\s+/g, "-")}
                >
                  {description.join(" · ")}
                </button>
              );
            })}
          </div>
          <div className="key">
            <span>
              <Check /> Selected
            </span>
            <span>
              <Clock3 /> Held
            </span>
            <span>
              <X /> Sold
            </span>
            <span>
              <Accessibility /> Wheelchair space
            </span>
          </div>
        </>
      ) : (
        <>
          <div className="stage-label">Stage</div>
          <div className="seats dynamic-hall">
            {byRow.map(([rowId, rowSeats]) => {
              const aisle = rowSeats[0]?.aisleAfter ?? 0;
              const secIdx = Math.max(
                0,
                sections.indexOf(rowSeats[0]?.section || ""),
              );
              const gridCols =
                aisle > 0 && aisle < rowSeats.length
                  ? `repeat(${aisle}, minmax(0, 1fr)) 0.52fr repeat(${rowSeats.length - aisle}, minmax(0, 1fr))`
                  : `repeat(${rowSeats.length}, minmax(0, 1fr))`;
              return (
                <div
                  className="seat-row"
                  key={rowId}
                  style={{ gridTemplateColumns: gridCols }}
                >
                  {rowSeats.map((s, cIdx) => {
                    const flatIdx = runningIndex++;
                    const status = state(s);
                    const description = [
                      s.id,
                      status,
                      s.accessible ? "Wheelchair space" : "",
                      cash(s.price),
                    ].filter(Boolean);
                    return (
                      <button
                        key={s.id}
                        aria-label={description.join(" ")}
                        disabled={!!stock?.[s.id]}
                        aria-pressed={selection.some((x) => x.id === s.id)}
                        onKeyDown={(ev) => move(ev, flatIdx, rowSeats.length)}
                        onClick={() => select(s)}
                        style={
                          aisle > 0 && cIdx === aisle
                            ? { gridColumnStart: aisle + 2 }
                            : undefined
                        }
                        className={
                          status +
                          " seat " +
                          s.section.replace(/\s+/g, "-") +
                          " tier-" +
                          (secIdx % 3)
                        }
                      >
                        {status === "Sold" ? (
                          <X />
                        ) : status === "Held" ? (
                          <Clock3 />
                        ) : status === "Selected" ? (
                          <Check />
                        ) : s.accessible ? (
                          <Accessibility />
                        ) : (
                          s.id
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <div className="key">
            <span>
              <Check /> Selected
            </span>
            <span>
              <Clock3 /> Held
            </span>
            <span>
              <X /> Sold
            </span>
            <span>
              <Accessibility /> Wheelchair space
            </span>
          </div>
          <div className="spread view-seat">
            <p>
              {sections
                .map((name) => {
                  const block = hall.seats.filter((s) => s.section === name);
                  return (
                    name +
                    " " +
                    block[0].row +
                    "–" +
                    block.at(-1)!.row +
                    " " +
                    cash(block[0].price)
                  );
                })
                .join(" · ")}
            </p>
            <button className="outline" onClick={() => view("3D view")}>
              <Eye />
              View from {focus.id}
            </button>
          </div>
        </>
      )}

      <p className="illustrative">
        {hall.verified ? "Verified seating plan" : "Illustrative"} ·{" "}
        {hall.version} · {hall.seats.length} seats ·{" "}
        {stock ? "Live availability" : "Preview only"}
      </p>
    </>
  );
}
