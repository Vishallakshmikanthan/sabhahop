import { useRef, useState } from "react";
import { ArrowUpRight, RotateCcw, RotateCw } from "lucide-react";
import { instruments, mentions } from "./Concert";
import { useScene } from "./motion";
import type { Show } from "../../packages/domain/model";
import "./gallery.css";
const load = () => import("./turntable").then((m) => m.turntable);
export function Gallery({
  events,
  browse,
}: {
  events: Show[];
  browse: (name: string, events: Show[]) => void;
}) {
  const host = useRef<HTMLElement>(null);
  const [index, set] = useState(0);
  const current = instruments[index];
  useScene(host, load);
  const groups = instruments.map((i) =>
    events.filter((e) => mentions(e, i.name)),
  );
  return (
    <section className="browse instrument-section">
      <h2>Browse by Instrument</h2>
      <section className="gallery" ref={host} data-art={current.art}>
        <div className="display">
          <div className="turntable">
            <img alt="" src={"/" + current.art + ".webp"} loading="lazy" />
            <div className="model" aria-hidden="true" />
          </div>
          <div className="spread caption">
            <div>
              <small>Illustrative model</small>
              <h3>{current.name}</h3>
            </div>
            <div className="turn row">
              <button
                className="circle"
                aria-label="Rotate left"
                data-turn="-1"
              >
                <RotateCcw />
              </button>
              <button
                className="circle"
                aria-label="Rotate right"
                data-turn="1"
              >
                <RotateCw />
              </button>
            </div>
          </div>
        </div>
        <div className="instruments">
          {instruments.map((i, n) => (
            <div key={i.art} className={n === index ? "featured" : ""}>
              <div className="instrument-text">
                <button
                  className="instrument-name"
                  data-index={n}
                  aria-pressed={n === index}
                  onClick={() => set(n)}
                >
                  <span>0{n + 1}</span>
                  {i.name}
                </button>
                <p>{i.caption}</p>
              </div>
              {groups[n].length ? (
                <button
                  aria-label={"Browse " + i.name + " concerts"}
                  className="outline"
                  onClick={() => browse(i.name, groups[n])}
                >
                  {groups[n].length} {groups[n].length === 1 ? "show" : "shows"}{" "}
                  <ArrowUpRight />
                </button>
              ) : (
                <span className="none">No listings</span>
              )}
            </div>
          ))}
        </div>
      </section>
    </section>
  );
}
