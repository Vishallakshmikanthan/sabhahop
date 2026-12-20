import { useMemo, useState } from "react";
import { Accessibility, Armchair, Plus, Trash2, FileCode2 } from "lucide-react";
import { cash } from "../../packages/domain/model";
import {
  compileSeatingPlan,
  parseSeatingPlanText,
  SEATING_PRESETS,
  type SeatingPlanSpec,
  type SectionPlan,
} from "../../packages/domain/seating";

export function SeatingPlanField({
  value,
  onChange,
}: {
  value: SeatingPlanSpec;
  onChange: (next: SeatingPlanSpec) => void;
}) {
  const [textMode, setTextMode] = useState(false);
  const [rawText, setRawText] = useState(
    "Front: 4x12 @ 600 (aisle 6, accessible)\nRear: 4x12 @ 350 (aisle 6)",
  );
  const [parseErr, setParseErr] = useState("");

  const compiled = useMemo(() => {
    try {
      return compileSeatingPlan(value);
    } catch {
      return null;
    }
  }, [value]);

  const rowsGrouped = useMemo(() => {
    if (!compiled) return [];
    const map = new Map<string, typeof compiled.seats>();
    for (const s of compiled.seats) {
      const arr = map.get(s.row) || [];
      arr.push(s);
      map.set(s.row, arr);
    }
    return [...map.entries()];
  }, [compiled]);

  function updateSection(idx: number, patch: Partial<SectionPlan>) {
    const next = value.sections.map((s, i) =>
      i === idx ? { ...s, ...patch } : s,
    );
    onChange({ ...value, sections: next });
  }

  function addSection() {
    if (value.sections.length >= 6) return;
    onChange({
      ...value,
      sections: [
        ...value.sections,
        {
          name: `Tier ${value.sections.length + 1}`,
          rows: 2,
          seatsPerRow: 10,
          price: 30000,
          aisleAfter: 5,
          accessibleFirstRow: false,
          elevation: 0.6,
        },
      ],
    });
  }

  function removeSection(idx: number) {
    if (value.sections.length <= 1) return;
    onChange({
      ...value,
      sections: value.sections.filter((_, i) => i !== idx),
    });
  }

  function applyTextPlan() {
    try {
      const parsed = parseSeatingPlanText(rawText);
      onChange(parsed);
      setParseErr("");
      setTextMode(false);
    } catch (e) {
      setParseErr(e instanceof Error ? e.message : "Invalid seating plan");
    }
  }

  return (
    <div className="seating-builder">
      <div className="spread">
        <div>
          <small>Auditorium seating plan</small>
          <p className="builder-sub">
            Define sections, rows, aisles and prices. Buyers select and book
            directly from this hall map & 3D view.
          </p>
        </div>
        <button
          type="button"
          className="outline"
          onClick={() => {
            setParseErr("");
            setTextMode(!textMode);
          }}
        >
          <FileCode2 />
          {textMode ? "Visual builder" : "Paste text / JSON"}
        </button>
      </div>

      <div className="row preset-row">
        {Object.entries(SEATING_PRESETS).map(([key, preset]) => (
          <button
            type="button"
            key={key}
            className="outline"
            onClick={() => {
              onChange(preset);
              setParseErr("");
            }}
          >
            <Armchair />
            {preset.name}
          </button>
        ))}
      </div>

      {textMode ? (
        <div className="stack">
          <label>
            Seating plan specification (one section per line or JSON)
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Front: 4x12 @ 600 (aisle 6, accessible)&#10;Balcony: 3x10 @ 350 (aisle 5, balcony)"
            />
          </label>
          {parseErr && <p role="alert">{parseErr}</p>}
          <button type="button" className="outline" onClick={applyTextPlan}>
            Apply seating plan
          </button>
        </div>
      ) : (
        <div className="section-list">
          {value.sections.map((sec, idx) => (
            <div className="section-card" key={idx}>
              <div className="section-grid">
                <label>
                  Section
                  <input
                    value={sec.name}
                    maxLength={40}
                    onChange={(e) =>
                      updateSection(idx, { name: e.target.value })
                    }
                  />
                </label>
                <label>
                  Rows
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={sec.rows}
                    onChange={(e) =>
                      updateSection(idx, {
                        rows: Math.max(1, Math.min(16, Number(e.target.value) || 1)),
                      })
                    }
                  />
                </label>
                <label>
                  Seats / row
                  <input
                    type="number"
                    min={2}
                    max={20}
                    value={sec.seatsPerRow}
                    onChange={(e) => {
                      const n = Math.max(
                        2,
                        Math.min(20, Number(e.target.value) || 2),
                      );
                      updateSection(idx, {
                        seatsPerRow: n,
                        aisleAfter: Math.min(sec.aisleAfter, n - 1),
                      });
                    }}
                  />
                </label>
                <label>
                  Price (INR)
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={Math.round(sec.price / 100)}
                    onChange={(e) =>
                      updateSection(idx, {
                        price: Math.max(
                          0,
                          Math.round((Number(e.target.value) || 0) * 100),
                        ),
                      })
                    }
                  />
                </label>
                <label>
                  Aisle after seat
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, sec.seatsPerRow - 1)}
                    value={sec.aisleAfter}
                    onChange={(e) =>
                      updateSection(idx, {
                        aisleAfter: Math.max(
                          0,
                          Math.min(
                            sec.seatsPerRow - 1,
                            Number(e.target.value) || 0,
                          ),
                        ),
                      })
                    }
                  />
                </label>
                <label>
                  Elevation (m)
                  <input
                    type="number"
                    step="0.2"
                    min={0}
                    max={6}
                    value={sec.elevation}
                    onChange={(e) =>
                      updateSection(idx, {
                        elevation: Math.max(
                          0,
                          Math.min(6, Number(e.target.value) || 0),
                        ),
                      })
                    }
                  />
                </label>
              </div>
              <div className="spread section-foot">
                <label className="check-inline">
                  <input
                    type="checkbox"
                    checked={sec.accessibleFirstRow}
                    onChange={(e) =>
                      updateSection(idx, {
                        accessibleFirstRow: e.target.checked,
                      })
                    }
                  />
                  <Accessibility /> Wheelchair spaces on row 1
                </label>
                {value.sections.length > 1 && (
                  <button
                    type="button"
                    aria-label={"Remove " + sec.name}
                    onClick={() => removeSection(idx)}
                  >
                    <Trash2 /> Remove
                  </button>
                )}
              </div>
            </div>
          ))}
          {value.sections.length < 6 && (
            <button type="button" className="outline" onClick={addSection}>
              <Plus /> Add section (e.g. Balcony)
            </button>
          )}
        </div>
      )}

      {compiled ? (
        <div className="mini-hall" aria-label="Live auditorium preview">
          <div className="mini-stage">STAGE</div>
          <div className="mini-rows">
            {rowsGrouped.map(([row, seats]) => (
              <div className="mini-row" key={row}>
                <span className="mini-row-id">{row}</span>
                <div className="mini-row-seats">
                  {seats.map((s, idx) => (
                    <span
                      key={s.id}
                      title={`${s.id} · ${s.section} · ${cash(s.price)}`}
                      className={
                        "mini-dot" +
                        (s.accessible ? " acc" : "") +
                        (s.aisleAfter && idx + 1 === s.aisleAfter
                          ? " aisle-gap"
                          : "")
                      }
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <small>
            {compiled.seats.length} seats · From {cash(compiled.minPrice)} ·{" "}
            {value.sections.map((s) => `${s.name} ${cash(s.price)}`).join(" · ")}
          </small>
        </div>
      ) : (
        <p role="alert">
          Seating plan must contain between 4 and 400 seats in total.
        </p>
      )}
    </div>
  );
}
