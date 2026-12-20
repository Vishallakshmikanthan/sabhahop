import { useState, useEffect } from "react";

export type AuthUser = {
  actor: string;
  email: string;
  name: string;
  admin: boolean;
};

export type Session = {
  idToken: string;
  refreshToken?: string;
  user: AuthUser;
};

const SESSION_KEY = "sabhahop_session";
const ORG_KEY = "sabhahop_org";

const listeners = new Set<() => void>();
function notify() {
  for (const fn of listeners) fn();
}

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.idToken && parsed?.user ? parsed : null;
  } catch {
    return null;
  }
}

export function setSession(s: Session | null) {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Restricted storage fallback
  }
  notify();
}

export function getSelectedOrg(): string {
  try {
    return localStorage.getItem(ORG_KEY) || "";
  } catch {
    return "";
  }
}

export function setSelectedOrg(org: string) {
  try {
    if (org) localStorage.setItem(ORG_KEY, org);
    else localStorage.removeItem(ORG_KEY);
  } catch {
    // ignore
  }
  notify();
}

export function useSession() {
  const [session, set] = useState<Session | null>(getSession);
  useEffect(() => {
    const update = () => set(getSession());
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  return session;
}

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

function apiOrigin() {
  return (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");
}

async function rawFetch(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  token?: string,
) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = "Bearer " + token;
  const org = getSelectedOrg();
  if (org && !path.startsWith("/events?")) headers["X-SabhaHop-Org"] = org;

  return fetch(apiOrigin() + path, {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const session = getSession();
  let res = await rawFetch(path, body, method, session?.idToken);

  if (
    res.status === 401 &&
    session?.refreshToken &&
    !path.startsWith("/auth/")
  ) {
    const ref = await rawFetch("/auth/refresh", {
      refreshToken: session.refreshToken,
    });
    if (ref.ok) {
      const next = await ref.json();
      setSession({
        idToken: next.idToken,
        refreshToken: session.refreshToken,
        user: next.user,
      });
      res = await rawFetch(path, body, method, next.idToken);
    } else {
      setSession(null);
    }
  }

  const data = await res.json().catch(() => {
    throw Error("Service unavailable. Please try again shortly.");
  });
  if (!res.ok) throw Error(data.error || "Please try again");
  return data;
}
