import { useEffect, useState, useMemo } from "react";
import type { Show } from "../../packages/domain/model";
import { api } from "./client";
import { demo } from "./demo";
import type { Feed } from "./programme";
export type SyncMeta = {
  run?: string;
  checked?: string;
  version?: string;
  total?: number;
};
export function useCatalogue(sandbox: boolean) {
  const [state, set] = useState<{
    events: Show[];
    feed: Feed;
    meta: SyncMeta;
  }>({
    events: [],
    feed: "loading",
    meta: {},
  });
  const [version, refresh] = useState(0);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const events: Show[] = [];
      let page;
      do {
        page = await api("/events?limit=500&offset=" + events.length);
        if (cancelled) return;
        if (
          !Array.isArray(page.events) ||
          (!page.events.length && events.length < page.total)
        )
          throw Error("Missing page");
        events.push(...page.events);
      } while (events.length < page.total);
      set({
        events,
        feed: page.stale ? "stale" : "ready",
        meta: {
          run: page.run,
          checked: page.checked,
          version: page.version,
          total: page.total,
        },
      });
    }
    load().catch(() => {
      if (!cancelled)
        set((prev) => ({
          ...prev,
          feed: prev.events.some((e) => e.source) ? "stale" : "error",
        }));
    });
    return () => {
      cancelled = true;
    };
  }, [version]);
  const items = useMemo(
    () =>
      sandbox
        ? [...demo, ...state.events.filter((e) => e.id.startsWith("org-"))]
        : state.events.filter((e) => e.source || e.id.startsWith("org-")),
    [sandbox, state.events],
  );
  return {
    items,
    feed: sandbox ? ("ready" as const) : state.feed,
    meta: sandbox ? undefined : state.meta,
    retry: () => {
      set((prev) => ({ ...prev, feed: "loading" }));
      refresh((v) => v + 1);
    },
  };
}
