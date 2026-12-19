import { useEffect, useRef } from "react";
import { ArrowRight, Armchair } from "lucide-react";
export function Hero({ preview }: { preview: () => void }) {
  const hero = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = hero.current!;
    if (
      matchMedia("(prefers-reduced-motion:reduce)").matches ||
      navigator.hardwareConcurrency < 4
    )
      return;
    let frame = 0,
      x = 0,
      y = 0;
    function update() {
      frame = 0;
      el.style.setProperty("--dx", x + "px");
      el.style.setProperty("--dy", y + Math.min(22, scrollY * 0.06) + "px");
    }
    function draw() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    function move(e: PointerEvent) {
      if (e.pointerType === "mouse") {
        x = (e.clientX / innerWidth - 0.5) * 19;
        y = (e.clientY / innerHeight - 0.4) * 10;
        draw();
      }
    }
    window.addEventListener("scroll", draw);
    el.addEventListener("pointermove", move);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", draw);
      el.removeEventListener("pointermove", move);
    };
  }, []);
  return (
    <section ref={hero} className="hero">
      <div className="art">
        <img className="stage" alt="" src="/stage.webp" />
        <div className="glow" />
        <img
          className="veena"
          alt="A carved Saraswati veena under brass lamps"
          src="/veena.webp"
        />
      </div>
      <div className="intro">
        <div className="label">
          <i /> Chennai · Margazhi 2026
        </div>
        <h1>
          Take your <em>seat.</em>
        </h1>
        <p>
          Discover Carnatic concerts, plan your sabha hops,
          <br className="wide" /> and find the best seat in the house.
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
    </section>
  );
}
