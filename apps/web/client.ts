import { useState } from "react";
export function useSaved<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, set] = useState<T>(
    () => JSON.parse(localStorage.getItem(key) ?? "null") ?? initial,
  );
  return [
    value,
    (v) => {
      localStorage.setItem(key, JSON.stringify(v));
      set(v);
    },
  ];
}
export async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const res = await fetch((import.meta.env.VITE_API_URL || "/api") + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Please try again");
  return data;
}
