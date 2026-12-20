export const academy =
  "https://musicacademymadras.in/100th-annual-concerts-2026/";
export const mfac =
  "https://season.mylaporetimes.com/schedules-2026/Mylapore-Fine-Arts-Club.pdf";
export type Show = {
  id: string;
  date: string;
  start: number;
  end: number | null;
  artist: string;
  venue: string;
  area: string;
  form: string;
  admission: string;
  source?: string;
  checked?: string;
  details?: string;
  mode?: "Reserved" | "RSVP" | "General" | "Listing";
  price?: number;
  policy?: string;
  org?: string;
  orgName?: string;
  layout?: string | null;
  verifiedLayout?: boolean;
  maxPerOrder?: number;
  feeBps?: number;
  taxBps?: number;
  saleStartsAt?: string | null;
  saleEndsAt?: string | null;
  rescheduleNote?: string;
};
export const day = (i: number) =>
  new Date(Date.UTC(2026, 11, 19 + i)).toISOString().slice(0, 10);
export const dates = Array.from({ length: 18 }, (_, i) => day(i - 4));
export const when = (
  date: string,
  options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    day: "numeric",
    month: "short",
  },
) =>
  new Date(date + "T12:00Z").toLocaleDateString("en-IN", {
    ...options,
    timeZone: "Asia/Kolkata",
  });
export const clock = (m: number) =>
  String(Math.floor(m / 60) % 12 || 12) +
  ":" +
  String(m % 60).padStart(2, "0") +
  (m >= 720 ? " PM" : " AM");
export const times = (e: Show) =>
  clock(e.start) + (e.end ? " – " + clock(e.end) : " · End unconfirmed");
export const cash = (n: number) => "₹" + (n / 100).toLocaleString("en-IN");
export type Seat = {
  id: string;
  row: string;
  x: number;
  z: number;
  y: number;
  accessible: boolean;
  section: string;
  price: number;
  aisleAfter?: number;
};
export type HallLayout = {
  version: string;
  verified: boolean;
  stage: number[];
  seats: Seat[];
};
export const layout: HallLayout & { unit: string } = {
  version: "lotus-1",
  verified: false,
  stage: [0, 1.45, -4],
  unit: "m",
  seats: Array.from({ length: 96 }, (_, i) => {
    const row = Math.floor(i / 12),
      n = i % 12;
    return {
      id: "ABCDEFGH"[row] + (n + 1),
      row: "ABCDEFGH"[row],
      x: (n - 5.5) * 0.72 + (n < 6 ? -0.58 : 0.58),
      z: row * 1.04,
      y: row * 0.17,
      accessible: row === 0 && [0, 11].includes(n),
      section: row < 4 ? "Front" : "Rear",
      price: row < 4 ? 60000 : 35000,
      aisleAfter: 6,
    };
  }),
};
