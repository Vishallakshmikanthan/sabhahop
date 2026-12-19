import { useState } from "react";
export function useSaved<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, set] = useState<T>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      if (
        saved === null ||
        typeof saved !== typeof initial ||
        Array.isArray(saved) !== Array.isArray(initial)
      )
        return initial;
      return saved;
    } catch {
      return initial;
    }
  });
  return [
    value,
    (v) => {
      set(v);
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {
        // Browsers may deny persistence. Keep the current tab usable.
      }
    },
  ];
}
export async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const origin = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");
  const res = await fetch(origin + path, {
    method,
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => {
    throw Error("Service unavailable. Please try again shortly.");
  });
  if (!res.ok) throw Error(data.error || "Please try again");
  return data;
}
