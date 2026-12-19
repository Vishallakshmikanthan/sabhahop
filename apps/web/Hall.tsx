import { lazy, Suspense, useState, useEffect, type KeyboardEvent } from "react";
import { Check, Eye, Accessibility, Clock3, X } from "lucide-react";
import { layout, type Seat, cash } from "../../packages/domain/model";
import "./hall.css";
const Sightline = lazy(() =>
  import("./Sightline").catch(() => ({
    default: () => (
      <p role="status">3D unavailable. Use the map or seat list.</p>
    ),
  })),
);
const sections = [...new Set(layout.seats.map((s) => s.section))];
function geometry(s: Seat) {
  const depth = s.z - layout.stage[2],
    offset = s.x - layout.stage[0];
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
  selection,
  focus,
  select,
  look,
  mode,
  view,
  stock,
}: {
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
  const second = other === focus ? undefined : other;
  const [section, area] = useState(""),
    [row, change] = useState("");
  const group = layout.seats.filter((s) => !section || s.section === section);
  const rows = [...new Set(group.map((s) => s.row))];
  const chairs = group.filter((s) => !row || s.row === row);
  const pos = chairs.indexOf(focus);
  useEffect(() => {
    if (pos === -1) {
      area("");
      change("");
    }
  }, [pos]);
  function state(s: Seat) {
    return (
      stock?.[s.id] ||
      (selection.includes(s) ? "Selected" : stock ? "Available" : "Preview")
    );
  }
  function move(ev: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = (
      { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 12, ArrowUp: -12 } as Record<
        string,
        number
      >
    )[ev.key];
    if (!step) return;
    ev.preventDefault();
    const seats =
      ev.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>(
        ".seat",
      );
    for (let n = index + step; n >= 0 && n < seats.length; n += step) {
      if (!seats[n].disabled) {
        seats[n].focus();
        break;
      }
    }
  }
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
                look(layout.seats.find((s) => s.section === v)!);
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
              if (v)
                look(
                  group.find(
                    (s) => s.row === v && s.id.slice(1) === focus.id.slice(1),
                  )!,
                );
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
              Illustrative · {focus.id} · {cash(focus.price)}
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
                        layout.seats.find((s) => s.id === ev.target.value),
                      )
                    }
                  >
                    {layout.seats.map((s) => (
                      <option value={s.id} key={s.id} disabled={s === focus}>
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
                      selection.find((s) => s !== focus) ??
                        (focus.section === "Front"
                          ? layout.seats.at(-1)
                          : layout.seats[5]),
                    )
                  }
                >
                  Compare seats
                </button>
              )}
            </div>
          </div>
          <Suspense fallback={<p>Loading hall…</p>}>
            <Sightline seat={focus} second={second} reset={reset} />
          </Suspense>
          <div className="dimensions">
            {[focus, ...(second ? [second] : [])].map((s) => (
              <span key={s.id}>{geometry(s)}</span>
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
              {selection.includes(focus)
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
      ) : (
        <>
          <div className="stage-label">Stage</div>
          <div className={mode === "Map" ? "seats" : "seatlist"}>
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
                  aria-pressed={selection.includes(s)}
                  onKeyDown={(ev) => move(ev, i)}
                  onClick={() => select(s)}
                  className={
                    status +
                    " seat " +
                    s.section +
                    (i % 12 === 5 ? " aisle" : "")
                  }
                >
                  {mode === "Seat list" ? (
                    description.join(" · ")
                  ) : status === "Sold" ? (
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
                  const block = layout.seats.filter((s) => s.section === name);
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
        Illustrative · {layout.version} · Up to six seats ·{" "}
        {stock ? "Sandbox availability" : "Preview only"}
      </p>
    </>
  );
}
