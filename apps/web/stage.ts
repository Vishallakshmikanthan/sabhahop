import * as T from "three";
import { studio, loadModel, surface, dispose } from "./scene";
import type { Timeline } from "./motion";
export const stage: Timeline = (host, request, fail) => {
  const scene = studio();
  const camera = new T.PerspectiveCamera(20, 1, 0.1, 80);
  const screen = surface(
    host.querySelector(".live")!,
    scene,
    camera,
    fail,
    request,
  );
  const light = new T.PointLight(0xffac54, 0, 12);
  light.position.set(-1, 3, 2);
  scene.add(light);
  let x = 0,
    y = 0,
    targetX = 0,
    targetY = 0,
    start = 0,
    dead = false;
  function pointer(e: PointerEvent) {
    if (e.pointerType !== "mouse") return;
    const rect = host.getBoundingClientRect();
    targetX = (e.clientX - rect.left) / rect.width - 0.5;
    targetY = (e.clientY - rect.top) / rect.height - 0.5;
    request();
  }
  function reset() {
    targetX = targetY = 0;
    request();
  }
  host.addEventListener("pointermove", pointer);
  host.addEventListener("pointerleave", reset);
  loadModel("veena")
    .then((model) => {
      if (dead) return dispose(model);
      scene.add(model);
      start = performance.now();
      request();
    })
    .catch(() => {
      if (!dead) fail();
    });
  return {
    frame(now) {
      if (!start) return;
      const t = T.MathUtils.clamp((now - start) / 1750, 0, 1);
      const reveal = 1 - (1 - t) ** 3;
      const rect = host.getBoundingClientRect();
      const progress = T.MathUtils.clamp(
        (parseFloat(getComputedStyle(host).getPropertyValue("--head")) -
          rect.top) /
          rect.height,
        0,
        1,
      );
      x += (targetX - x) * 0.12;
      y += (targetY - y) * 0.12;
      const radius = 15.5 + 1.6 * (1 - reveal) - 1.8 * progress;
      const angle = -0.23 * (1 - reveal) + 0.18 * x + 0.13 * progress;
      camera.position.set(
        0.54 + Math.sin(angle) * radius,
        6.7 + 1.5 * y + 1.8 * progress,
        Math.cos(angle) * radius,
      );
      camera.lookAt(0.54, 2.13 - 0.22 * progress, 0);
      camera.fov = T.MathUtils.radToDeg(
        2 * Math.atan(Math.max(5.25, 11 / camera.aspect) / 32.2),
      );
      camera.updateProjectionMatrix();
      light.intensity = 6 * reveal;
      host.style.setProperty("--opening", String(reveal));
      host.style.setProperty("--scroll", String(progress));
      host.style.setProperty("--pointer", String(x));
      screen.draw();
      host.dataset.ready = "true";
      return t < 1 || Math.abs(x - targetX) + Math.abs(y - targetY) > 0.001;
    },
    destroy() {
      dead = true;
      for (const prop of ["--opening", "--scroll", "--pointer"])
        host.style.removeProperty(prop);
      host.removeEventListener("pointermove", pointer);
      host.removeEventListener("pointerleave", reset);
      screen.destroy();
    },
  };
};
