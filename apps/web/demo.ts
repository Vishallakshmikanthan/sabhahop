import { type Show, dates } from "../../packages/domain/model";
const acts = [
  "Nila Sisters",
  "Arun Vaidya",
  "Meera Raman",
  "Kavin Mohan",
  "Ishaan & Dev",
  "Lalitha Rao",
  "Veda Krishnan",
  "Anand Trio",
];
const forms = [
  "Vocal duet",
  "Mridangam",
  "Violin",
  "Veena",
  "Vocal",
  "Ghatam",
  "Vocal",
  "Instrumental",
];
export const demo: Show[] = dates.flatMap((date, d) =>
  [540, 705, 810, 960, 1140, 1200].map((start, i) => {
    const j = (i + d + 4) % 8;
    return {
      id: "sample-" + date + i,
      date,
      start,
      end: i === 5 ? null : start + [135, 90, 120, 150, 120][i],
      artist: acts[j],
      form: forms[j],
      venue:
        i === 1 ? "Marigold Hall" : i === 4 ? "Rasa Mandram" : "Lotus Sabha",
      area: i === 1 ? "Alwarpet" : "Mylapore",
      mode: i === 1 ? "RSVP" : i === 4 ? "General" : "Reserved",
      price: i === 1 ? 0 : i === 4 ? 30000 : 35000,
      admission: i === 1 ? "Non-ticketed" : "Ticketed",
      policy: "Demo only. Cancel before entry for a full simulated refund.",
    };
  }),
);
