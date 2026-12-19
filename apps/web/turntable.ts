import * as T from "three";
import { loadModel, surface, studio, dispose } from "./scene";
import type { Timeline } from "./motion";
export const turntable: Timeline = (host, request, fail) => {
  const scene = studio();
  const camera = new T.PerspectiveCamera(38, 1, 0.1, 100);
  const model = host.querySelector<HTMLElement>(".model")!;
  const viewport = surface(model, scene, camera, fail, request);
  const pivot = new T.Group();
  scene.add(pivot);
  const names = Array.from(
    host.querySelectorAll<HTMLButtonElement>("[data-index]"),
  );
  const buttons = Array.from(
    host.querySelectorAll<HTMLButtonElement>("[data-turn]"),
  );
  const cache = new Map<string, T.Group>();
  let angle = 0,
    target = 0,
    lastScroll = -1,
    art = "",
    radius = 1,
    dead = false,
    drag: number | undefined;
  function spin(e: Event) {
    target +=
      (Number((e.currentTarget as HTMLButtonElement).dataset.turn) * Math.PI) /
      6;
    request();
  }
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    drag = e.clientX;
    model.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (drag === undefined) return;
    target += (e.clientX - drag) * 0.014;
    drag = e.clientX;
    request();
  }
  function up() {
    drag = undefined;
  }
  model.addEventListener("pointerdown", down);
  model.addEventListener("pointermove", move);
  model.addEventListener("lostpointercapture", up);
  buttons.forEach((b) => b.addEventListener("click", spin));
  const observer = new MutationObserver(request);
  observer.observe(host, { attributes: true, attributeFilter: ["data-art"] });
  async function switchModel(name: string) {
    art = name;
    delete host.dataset.ready;
    pivot.clear();
    angle = -0.3;
    target = 0;
    let group = cache.get(name);
    if (!group) {
      group = await loadModel(name);
      if (dead || cache.has(name)) return dispose(group);
      cache.set(name, group);
    }
    if (dead || art !== name) return;
    const box = new T.Box3().setFromObject(group, true);
    group.position.sub(box.getCenter(new T.Vector3()));
    radius = box.getSize(new T.Vector3()).length() / 2;
    pivot.add(group);
    request();
  }
  return {
    frame() {
      const rect = host.getBoundingClientRect();
      const t = T.MathUtils.clamp(
        (innerHeight * 0.68 - rect.top) / (rect.height * 0.72),
        0,
        1,
      );
      if (scrollY !== lastScroll && drag === undefined) {
        const i = Math.round(t * (names.length - 1));
        if (names[i].getAttribute("aria-pressed") !== "true") names[i].click();
        lastScroll = scrollY;
      }
      if (art !== host.dataset.art)
        switchModel(host.dataset.art!).catch(() => {
          if (!dead) fail();
        });
      if (!pivot.children.length) return;
      angle += (target - angle) * 0.21;
      pivot.rotation.y = angle;
      const distance =
        radius * Math.max(2.4, 3.3 / camera.aspect) * (1.04 - 0.08 * t);
      camera.position.set(
        0.13 * distance * (t - 0.5),
        distance * (0.24 + 0.15 * t),
        distance,
      );
      camera.lookAt(0, 0, 0);
      viewport.draw();
      host.dataset.ready = "true";
      return Math.abs(angle - target) > 0.001;
    },
    destroy() {
      dead = true;
      observer.disconnect();
      model.removeEventListener("pointerdown", down);
      model.removeEventListener("pointermove", move);
      model.removeEventListener("lostpointercapture", up);
      buttons.forEach((b) => b.removeEventListener("click", spin));
      pivot.clear();
      cache.forEach(dispose);
      viewport.destroy();
    },
  };
};
