import { z } from "zod";
import type { Seat } from "./model";

export const sectionPlanSchema = z.object({
  name: z.string().trim().min(1).max(40),
  rows: z.int().min(1).max(16),
  seatsPerRow: z.int().min(2).max(20),
  price: z.int().min(0).max(1000000),
  aisleAfter: z.int().min(0).max(19).default(0),
  accessibleFirstRow: z.boolean().default(false),
  elevation: z.number().min(0).max(6).default(0),
});

export const seatingPlanSchema = z
  .object({
    name: z.string().trim().max(80).optional(),
    stage: z.tuple([z.number(), z.number(), z.number()]).optional(),
    sections: z.array(sectionPlanSchema).min(1).max(6),
  })
  .refine(
    (s) => {
      const total = s.sections.reduce((n, sec) => n + sec.rows * sec.seatsPerRow, 0);
      return total >= 4 && total <= 400;
    },
    { message: "Auditorium seating plan must contain between 4 and 400 seats." },
  );

export type SectionPlan = z.infer<typeof sectionPlanSchema>;
export type SeatingPlanSpec = z.infer<typeof seatingPlanSchema>;

export const SEATING_PRESETS: Record<string, SeatingPlanSpec> = {
  chamber: {
    name: "Chamber Sabha (48 seats)",
    sections: [
      {
        name: "Front",
        rows: 3,
        seatsPerRow: 8,
        price: 50000,
        aisleAfter: 4,
        accessibleFirstRow: true,
        elevation: 0,
      },
      {
        name: "Gallery",
        rows: 3,
        seatsPerRow: 8,
        price: 30000,
        aisleAfter: 4,
        accessibleFirstRow: false,
        elevation: 0.2,
      },
    ],
  },
  classic: {
    name: "Classic Margazhi Hall (96 seats)",
    sections: [
      {
        name: "Front",
        rows: 4,
        seatsPerRow: 12,
        price: 60000,
        aisleAfter: 6,
        accessibleFirstRow: true,
        elevation: 0,
      },
      {
        name: "Rear",
        rows: 4,
        seatsPerRow: 12,
        price: 35000,
        aisleAfter: 6,
        accessibleFirstRow: false,
        elevation: 0,
      },
    ],
  },
  grand: {
    name: "Grand Auditorium + Balcony (140 seats)",
    sections: [
      {
        name: "VIP Front",
        rows: 3,
        seatsPerRow: 14,
        price: 100000,
        aisleAfter: 7,
        accessibleFirstRow: true,
        elevation: 0,
      },
      {
        name: "Orchestra",
        rows: 4,
        seatsPerRow: 14,
        price: 50000,
        aisleAfter: 7,
        accessibleFirstRow: false,
        elevation: 0.15,
      },
      {
        name: "Balcony",
        rows: 3,
        seatsPerRow: 14,
        price: 30000,
        aisleAfter: 7,
        accessibleFirstRow: false,
        elevation: 1.6,
      },
    ],
  },
};

function rowLabel(index: number): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (index < 26) return letters[index];
  return letters[Math.floor(index / 26) - 1] + letters[index % 26];
}

export function compileSeatingPlan(spec: SeatingPlanSpec): {
  stage: [number, number, number];
  seats: Seat[];
  minPrice: number;
} {
  const parsed = seatingPlanSchema.parse(spec);
  const stage: [number, number, number] = parsed.stage ?? [0, 1.45, -4];
  const seats: Seat[] = [];
  let rowIndex = 0;

  for (let sIdx = 0; sIdx < parsed.sections.length; sIdx++) {
    const sec = parsed.sections[sIdx];
    const aisle =
      sec.aisleAfter > 0 && sec.aisleAfter < sec.seatsPerRow
        ? sec.aisleAfter
        : 0;
    const sectionGapZ = sIdx > 0 ? 0.45 : 0;

    for (let r = 0; r < sec.rows; r++) {
      const row = rowLabel(rowIndex);
      const center = (sec.seatsPerRow - 1) / 2;
      for (let c = 0; c < sec.seatsPerRow; c++) {
        const aisleShift = aisle
          ? c < aisle
            ? -0.48
            : 0.48
          : 0;
        const accessible =
          sec.accessibleFirstRow &&
          r === 0 &&
          (c === 0 || c === sec.seatsPerRow - 1);
        seats.push({
          id: row + (c + 1),
          row,
          x: Number(((c - center) * 0.72 + aisleShift).toFixed(3)),
          z: Number((rowIndex * 1.04 + sectionGapZ * sIdx).toFixed(3)),
          y: Number((rowIndex * 0.17 + sec.elevation).toFixed(3)),
          accessible,
          section: sec.name,
          price: sec.price,
          aisleAfter: aisle || undefined,
        });
      }
      rowIndex++;
    }
  }

  const minPrice = Math.min(...seats.map((s) => s.price));
  return { stage, seats, minPrice };
}

/**
 * Parses organizer seating plan shorthand or JSON:
 * Example lines:
 *   Front: 4x12 @ 600 (aisle 6, accessible)
 *   Balcony: 3x10 @ 350 (aisle 5, balcony)
 */
export function parseSeatingPlanText(input: string): SeatingPlanSpec {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Provide at least one seating section.");
  if (trimmed.startsWith("{")) {
    return seatingPlanSchema.parse(JSON.parse(trimmed));
  }
  const sections: SectionPlan[] = [];
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(
      /^([^:]+):\s*(\d+)\s*[x×]\s*(\d+)\s*(?:@\s*(?:₹|Rs\.?|INR)?\s*(\d+(?:\.\d+)?))?(.*)$/i,
    );
    if (!m) {
      throw new Error(
        `Could not read "${line}". Use format: Section: 4x12 @ 600`,
      );
    }
    const name = m[1].trim();
    const rows = Number(m[2]);
    const seatsPerRow = Number(m[3]);
    const priceInr = m[4] ? Number(m[4]) : 500;
    const extra = m[5] || "";
    const aisleMatch = extra.match(/aisle\s*(\d+)/i);
    const aisleAfter = aisleMatch
      ? Number(aisleMatch[1])
      : seatsPerRow >= 6
        ? Math.floor(seatsPerRow / 2)
        : 0;
    sections.push({
      name,
      rows,
      seatsPerRow,
      price: Math.round(priceInr * 100),
      aisleAfter,
      accessibleFirstRow: /accessible|wheelchair/i.test(extra) || sections.length === 0,
      elevation: /balcony|upper|tier/i.test(name + " " + extra) ? 1.5 : 0,
    });
  }
  return seatingPlanSchema.parse({ sections });
}
