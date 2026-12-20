import { useEffect, useLayoutEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import {
  ArrowRight,
  Compass,
  Sun,
  Moon,
  MapPin,
  Search,
  X,
  Menu,
  UserRound,
  Ticket,
  Route,
} from "lucide-react";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource-variable/cinzel/index.css";
import "@fontsource/cormorant-garamond/latin-500.css";
import "@fontsource/cormorant-garamond/latin-600.css";
import "@fontsource/cormorant-garamond/latin-500-italic.css";
import "@fontsource-variable/playfair-display/index.css";
import "@fontsource-variable/playfair-display/wght-italic.css";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "@fontsource-variable/noto-sans-tamil/index.css";
import "./style.css";
import "./flows.css";

import { type Show, day, dates } from "../../packages/domain/model";
import { demo } from "./demo";
import { Booking, Orders, Organizer, Planner } from "./flows";
import { setSession, useSaved, useSession } from "./client";
import { useCatalogue } from "./useCatalogue";
import { AuthModal } from "./AuthModal";
import { Hero } from "./Hero";
import { Explore, today } from "./Explore";
import { EventDetail, Sheet } from "./Concert";
const local = import.meta.env.DEV;
const samples = local || import.meta.env.VITE_DEMO === "true";
const pages = ["Explore", "My Plan", "My Tickets", "For Organizers"];
function Mark() {
  return (
    <svg width="42" height="42" viewBox="-24 -24 48 48" aria-hidden="true">
      <circle r="23" fill="#ff7037" />
      <g fill="none" stroke="#281107" strokeWidth="1.45">
        {Array.from({ length: 12 }, (_, i) => (
          <ellipse
            key={i}
            cy="-9.8"
            rx="4.6"
            ry="9"
            transform={"rotate(" + 30 * i + ")"}
          />
        ))}
      </g>
      <circle r="4" fill="#24110a" />
    </svg>
  );
}

function route() {
  try {
    const hash = decodeURIComponent(location.hash.slice(1));
    if (
      pages.includes(hash) ||
      hash.startsWith("event/") ||
      hash.startsWith("book/")
    )
      return hash;
  } catch {
    /* malformed bookmarks go to Explore */
  }
  return pages[0];
}
history.scrollRestoration = "manual";
function App() {
  const [page, setPage] = useState(route);
  const [theme, setTheme] = useSaved("theme", "dark");
  const [stored, change] = useSaved(
    "date",
    dates.includes(today) ? today : day(0),
  );
  const date = /^\d{4}-\d{2}-\d{2}$/.test(stored) ? stored : day(0);
  const [saved, save] = useSaved<string[]>("saved", []);
  const [menu, toggle] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const session = useSession();
  const [quick, peek] = useState<Show>();
  const [q, search] = useState("");
  const [sample, setSample] = useSaved("demo", samples);
  const sandbox =
    samples &&
    (page.startsWith("event/ma-")
      ? false
      : page.startsWith("event/sample-") ||
        page.startsWith("event/org-") ||
        sample);
  const { items, feed, meta, retry } = useCatalogue(sandbox);
  const id = page.split("/")[1];
  const booking = page.startsWith("book/");
  const event =
    items.find((e) => e.id === id) ??
    (booking ? demo.find((e) => e.id === id) : undefined);
  const header = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const position = useRef(0);
  const focus = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useLayoutEffect(() => {
    scrollTo({ top: position.current, behavior: "instant" });
    focus.current?.focus({ preventScroll: true });
    focus.current = null;
  }, [page]);
  useEffect(() => {
    function back() {
      const next = route();
      position.current = history.state?.scroll ?? 0;
      if (next === "Explore" || next === "My Plan") {
        focus.current = trigger.current;
        if (dates.includes(history.state?.date)) change(history.state.date);
      }
      setPage(next);
      peek(undefined);
      toggle(false);
    }
    function dismiss(e: KeyboardEvent) {
      if (e.key === "Escape") toggle(false);
      if (
        e.key === "/" &&
        !(e.target instanceof HTMLInputElement) &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        input.current?.focus();
      }
    }
    function outside(e: PointerEvent) {
      if (!header.current?.contains(e.target as Node)) toggle(false);
    }
    window.addEventListener("popstate", back);
    window.addEventListener("hashchange", back);
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("popstate", back);
      window.removeEventListener("hashchange", back);
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", outside);
    };
  }, []);
  function go(p: string, replace = false) {
    toggle(false);
    peek(undefined);
    if (page === p) {
      scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    history.replaceState({ ...history.state, scroll: scrollY, date }, "");
    const hash = "#" + encodeURIComponent(p).replace("%2F", "/");
    if (replace) history.replaceState({}, "", hash);
    else history.pushState({ from: page }, "", hash);
    position.current = 0;
    setPage(p);
  }
  function close() {
    if (history.state?.from) history.back();
    else go(pages[0], true);
  }
  function swap() {
    setSample(!sandbox);
    search("");
    go(pages[0]);
  }
  const actions = {
    saved,
    save: (e: Show) =>
      save(
        saved.includes(e.id)
          ? saved.filter((k) => k !== e.id)
          : [...saved, e.id],
      ),
    plan: (e: Show) => {
      setSample(sandbox);
      change(e.date);
      go(pages[1]);
    },
    quick: (e: Show) => {
      trigger.current = document.activeElement as HTMLElement;
      peek(e);
    },
    open: (e: Show) => {
      const el = document.activeElement as HTMLElement;
      if (!quick) trigger.current = el;
      const art = el
        .closest(".concert,.detail")
        ?.querySelector<HTMLElement>(".poster");
      const show = () => go("event/" + e.id);
      if (
        !art ||
        !document.startViewTransition ||
        matchMedia("(prefers-reduced-motion:reduce)").matches
      )
        return show();
      art.style.viewTransitionName = "concert-art";
      document.startViewTransition(() => {
        art.style.viewTransitionName = "";
        flushSync(show);
      });
    },
  };
  const nav = pages.slice(0, 3).map((p, i) => {
    const Icon = [Compass, Route, Ticket][i];
    return (
      <button
        key={p}
        className={p === page ? "active" : ""}
        aria-current={p === page ? "page" : undefined}
        onClick={() => go(p)}
      >
        <Icon />
        {p}
      </button>
    );
  });
  const inFlow = booking || !!id;
  const showSearch = () => {
    if (page !== pages[0]) go(pages[0]);
    requestAnimationFrame(() =>
      document.querySelector("#concerts")?.scrollIntoView(),
    );
  };
  const preview = () => go("book/sample-" + date + "0");
  return (
    <>
      <header ref={header}>
        <div className="wrap mast">
          <button className="logo" onClick={() => go(pages[0])}>
            <Mark />
            SabhaHop
          </button>
          <span className="city">
            <MapPin />
            Chennai
          </span>
          <div className="search-box">
            <Search />
            <input
              id="query"
              ref={input}
              type="search"
              aria-label="Search artist, instrument or sabha"
              placeholder="Search artists, instruments or sabhas"
              value={q}
              onFocus={() => toggle(false)}
              onChange={(ev) => {
                search(ev.target.value);
                showSearch();
              }}
              onKeyDown={(ev) => {
                if (ev.key === "Enter") showSearch();
                if (ev.key === "Escape") {
                  search("");
                  input.current?.blur();
                }
              }}
            />
            {q ? (
              <button aria-label="Clear search" onClick={() => search("")}>
                <X />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <nav
            aria-label="Main"
            style={
              {
                "--tab": Math.max(0, pages.slice(0, 3).indexOf(page)),
              } as React.CSSProperties
            }
          >
            {nav}
          </nav>
          <div className="tools">
            <button
              aria-label="Switch theme"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun /> : <Moon />}
            </button>
            <button
              className="circle account"
              aria-label="Account"
              aria-expanded={menu}
              onClick={() => toggle(!menu)}
            >
              <UserRound />
            </button>
            <button
              className="mobile"
              aria-label="Menu"
              aria-expanded={menu}
              onClick={() => toggle(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
          {menu && (
            <div className="popup panel">
              {!local &&
                (session ? (
                  <>
                    <small>{session.user.email}</small>
                    <button
                      onClick={() => {
                        setSession(null);
                        toggle(false);
                      }}
                    >
                      Sign out
                    </button>
                  </>
                ) : (
                  <button
                    className="cta"
                    onClick={() => {
                      toggle(false);
                      setAuthOpen(true);
                    }}
                  >
                    Sign in / Join
                  </button>
                ))}
              {pages.map((p) => (
                <button key={p} onClick={() => go(p)}>
                  {p}
                </button>
              ))}
              <button
                onClick={() =>
                  document.documentElement.classList.toggle("large")
                }
              >
                Toggle large text
              </button>
              {samples && (
                <button onClick={swap}>
                  {sandbox ? "Published programme" : "Demo catalogue"}
                </button>
              )}
            </div>
          )}
        </div>
      </header>
      <main>
        <div hidden={page !== pages[0]}>
          <Hero preview={preview} />
          <Explore
            key={String(sandbox)}
            items={items}
            feed={feed}
            meta={meta}
            retry={retry}
            date={date}
            choose={change}
            q={q}
            search={search}
            actions={actions}
            sandbox={sandbox}
            switchMode={samples ? swap : undefined}
            visible={page === pages[0]}
          />
        </div>
        <div className="page wrap" hidden={page === pages[0]}>
          {inFlow ? (
            event ? (
              booking &&
              !event.source &&
              event.mode &&
              event.mode !== "Listing" ? (
                <Booking
                  key={event.id}
                  event={event}
                  close={close}
                  tickets={() => go(pages[2], true)}
                  requireAuth={() => setAuthOpen(true)}
                />
              ) : (
                <EventDetail
                  event={event}
                  back={close}
                  actions={actions}
                  book={() => go("book/" + event.id)}
                />
              )
            ) : (
              <div role="status">
                <p>
                  {feed === "loading"
                    ? "Loading concert…"
                    : "Concert unavailable in this programme."}
                </p>
                <button onClick={close}>Back</button>
              </div>
            )
          ) : null}
          {(page === pages[1] ||
            (inFlow && history.state?.from === pages[1])) && (
            <div hidden={page !== pages[1]}>
              <Planner
                key={date + sandbox}
                items={items}
                saved={saved}
                save={actions.save}
                date={date}
                change={change}
                open={actions.open}
                explore={() => {
                  go(pages[0]);
                  requestAnimationFrame(() =>
                    document.querySelector("#concerts")?.scrollIntoView(),
                  );
                }}
                sandbox={sandbox}
              />
            </div>
          )}
          {page === pages[2] && (
            <Orders requireAuth={() => setAuthOpen(true)} />
          )}
          {page === pages[3] && (
            <Organizer reload={retry} requireAuth={() => setAuthOpen(true)} />
          )}
        </div>
      </main>
      {authOpen && (
        <AuthModal close={() => setAuthOpen(false)} onSuccess={retry} />
      )}
      {quick && (
        <Sheet title="Quick look" close={() => peek(undefined)}>
          <EventDetail
            compact
            event={quick}
            actions={actions}
            book={() => go("book/" + quick.id)}
            back={() => peek(undefined)}
          />
        </Sheet>
      )}
      <footer className="wrap">
        <span>
          SabhaHop · <span lang="ta">சென்னை மார்கழி</span> · Chennai, India
        </span>
        <button onClick={() => go(pages[1])}>
          My Plan <ArrowRight />
        </button>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
