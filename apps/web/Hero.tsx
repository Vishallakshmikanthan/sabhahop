import { useEffect, useRef } from "react";
import { ArrowRight, Armchair, ChevronDown } from "lucide-react";
import { useScene } from "./motion";
import "./hero.css";

const load = () => import("./stage").then((m) => m.stage);

function clamp(v: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, v));
}

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function Hero({ preview }: { preview: () => void }) {
  const hero = useRef<HTMLElement>(null);
  useScene(hero, load);

  useEffect(() => {
    const el = hero.current;
    if (!el) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;

    function apply(p: number) {
      if (!el) return;
      const curtain = smoothstep(0.0, 0.52, p);
      const veena = smoothstep(0.1, 0.64, p);
      const brand = easeOutCubic(smoothstep(0.56, 0.9, p));
      const cue = 1 - smoothstep(0.0, 0.14, p);
      el.style.setProperty("--p", p.toFixed(4));
      el.style.setProperty("--curtain", curtain.toFixed(4));
      el.style.setProperty("--veena", veena.toFixed(4));
      el.style.setProperty("--brand", brand.toFixed(4));
      el.style.setProperty("--cue", cue.toFixed(4));
      el.dataset.stage =
        p < 0.08
          ? "closed"
          : p < 0.56
            ? "veena"
            : p < 0.92
              ? "brand"
              : "open";
    }

    function update() {
      raf = 0;
      if (!el) return;
      if (reduce.matches) {
        apply(1);
        return;
      }
      const rect = el.getBoundingClientRect();
      const styles = getComputedStyle(document.documentElement);
      const head = parseFloat(styles.getPropertyValue("--head")) || 76;
      const dock = parseFloat(styles.getPropertyValue("--dock")) || 0;
      const span = Math.max(
        1,
        el.offsetHeight - (window.innerHeight - head - dock),
      );
      const p = clamp((head - rect.top) / span);
      apply(p);
    }

    function schedule() {
      if (!raf) raf = requestAnimationFrame(update);
    }

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    reduce.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      reduce.removeEventListener("change", update);
    };
  }, []);

  function proceed() {
    const el = hero.current;
    if (!el) return;
    const head =
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--head")) ||
      76;
    const target = el.offsetTop + el.offsetHeight - (window.innerHeight - head) - 8;
    window.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }

  return (
    <section className="hero" ref={hero}>
      <div className="hero-sticky">
        <div className="art">
          <img className="stage" alt="" fetchPriority="high" src="/stage.webp" />
          <div className="beam" />
          <div className="veena-wrap">
            <img
              className="veena"
              alt="Illustration of a Saraswati veena under brass lamps"
              fetchPriority="high"
              src="/veena.webp"
            />
            <div className="live" aria-hidden="true" />
          </div>
          <div className="stage-scrim" aria-hidden="true" />
        </div>

        <svg className="engraving" viewBox="-100 -100 200 200" aria-hidden="true">
          {Array.from({ length: 48 }, (_, i) => (
            <path
              key={i}
              transform={"rotate(" + i * 7.5 + ")"}
              d="M0 -99 Q-24 -58 0 -18 Q24 -58 0 -99 M0 -92 Q-20 -65 0 -31 Q20 -65 0 -92"
            />
          ))}
        </svg>

        <div className="curtains" aria-hidden="true">
          <div className="curtain curtain-left" />
          <div className="curtain curtain-right" />
          <div className="curtain-valance" />
        </div>

        <div className="curtain-seal" aria-hidden="true">
          <img src="/stamp.svg" alt="" width="56" height="56" />
          <span lang="ta">சென்னை · மார்கழி</span>
        </div>

        <div className="hero-inner wrap">
          <div className="intro">
            <div className="label">
              <i />
              Chennai · 15 Dec 2026 – 1 Jan 2027
            </div>
            <h1>
              Sabha<em>Hop</em>
            </h1>
            <p className="tagline">
              Margazhi, <em>live.</em> Find concerts, plan your sabha hops and
              see the stage from your seat.
            </p>
            <div className="row">
              <button
                className="cta"
                onClick={() =>
                  document.querySelector("#concerts")?.scrollIntoView()
                }
              >
                Explore concerts <ArrowRight />
              </button>
              <button className="secondary" onClick={preview}>
                <Armchair /> Seat preview <small>Demo</small>
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="scroll-cue"
          aria-label="Scroll to proceed"
          onClick={proceed}
        >
          <span>Scroll to proceed</span>
          <ChevronDown />
        </button>
      </div>
    </section>
  );
}
