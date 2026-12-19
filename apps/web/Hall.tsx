import { lazy, Suspense, useState, useEffect, type KeyboardEvent } from "react";
import { Check, Eye, Accessibility, Clock3, X } from "lucide-react";
import { layout, type Seat, cash } from "../../packages/domain/model";
import "./hall.css";
const Sightline = lazy(() => import("./Sightline"));
const sections = [...new Set(layout.seats.map((s) => s.section))];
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
          <small>
            Illustrative sightline · {focus.id} · {cash(focus.price)}
          </small>
          <Suspense fallback={<p>Loading hall…</p>}>
            <Sightline seat={focus} />
          </Suspense>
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
