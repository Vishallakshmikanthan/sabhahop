import { useRef } from "react";
import { ArrowRight, Armchair } from "lucide-react";
import { useScene } from "./motion";
import "./hero.css";
const load = () => import("./stage").then((m) => m.stage);
export function Hero({ preview }: { preview: () => void }) {
  const hero = useRef<HTMLElement>(null);
  useScene(hero, load);
  return (
    <section className="hero" ref={hero}>
      <div className="art">
        <img className="stage" alt="" fetchPriority="high" src="/stage.webp" />
        <div className="beam" />
        <img
          className="veena"
          alt="Illustration of a Saraswati veena under brass lamps"
          fetchPriority="high"
          src="/veena.webp"
        />
        <div className="live" aria-hidden="true" />
        <div className="wings" />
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
      <div className="hero-inner wrap">
        <div className="intro">
          <div className="label">
            <i />
            Chennai · 15 Dec 2026 – 1 Jan 2027
          </div>
          <h1>
            Margazhi, <em>live.</em>
          </h1>
          <p>
            Find concerts, plan your sabha hops
            <br /> and see the stage from your seat.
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
    </section>
  );
}
