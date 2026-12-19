import { useEffect, type RefObject } from "react";
export type Timeline = (
  host: HTMLElement,
  draw: () => void,
  fail: () => void,
) => { frame: (now: number) => boolean | void; destroy: () => void };
// A single native scroll clock. Observers suspend hidden scenes and leave their
// HTML fallback in place until the first successful frame.
export function useScene(
  ref: RefObject<HTMLElement | null>,
  load: () => Promise<Timeline>,
  enabled = true,
) {
  useEffect(() => {
    const host = ref.current;
    if (!host || !enabled) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let scene: ReturnType<Timeline> | undefined,
      raf = 0,
      visible = false,
      dead = false,
      loading = false;
    function tick(now: number) {
      raf = 0;
      if (visible && scene?.frame(now)) request();
    }
    function request() {
      if (visible && !raf && !dead) raf = requestAnimationFrame(tick);
    }
    function stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      scene?.destroy();
      scene = undefined;
      host?.removeAttribute("data-ready");
    }
    function fail() {
      dead = true;
      stop();
    }
    async function activate() {
      if (!host || dead) return;
      if (reduce.matches) {
        stop();
        return;
      }
      if (!visible || loading || scene) {
        request();
        return;
      }
      loading = true;
      try {
        const mount = await load();
        if (!dead && !reduce.matches) scene = mount(host, request, fail);
        request();
      } catch {
        fail();
      } finally {
        loading = false;
      }
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        activate();
      },
      { rootMargin: "120px" },
    );
    observer.observe(host);
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    reduce.addEventListener("change", activate);
    return () => {
      fail();
      observer.disconnect();
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
      reduce.removeEventListener("change", activate);
    };
  }, [ref, load, enabled]);
}
