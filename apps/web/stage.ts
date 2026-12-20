import * as T from "three";
import { studio, loadModel, surface, dispose } from "./scene";
import type { Timeline } from "./motion";

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = T.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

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
  const light = new T.PointLight(0xffac54, 0.6, 16);
  light.position.set(-0.6, 3.4, 2.8);
  scene.add(light);

  let x = 0,
    y = 0,
    targetX = 0,
    targetY = 0,
    smoothedP = 0,
    loaded = false,
    dead = false;

  function readScrollProgress() {
    const rect = host.getBoundingClientRect();
    const styles = getComputedStyle(document.documentElement);
    const head = parseFloat(styles.getPropertyValue("--head")) || 76;
    const dock = parseFloat(styles.getPropertyValue("--dock")) || 0;
    const span = Math.max(
      1,
      host.offsetHeight - (window.innerHeight - head - dock),
    );
    return T.MathUtils.clamp((head - rect.top) / span, 0, 1);
  }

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
      smoothedP = readScrollProgress();
      loaded = true;
      request();
    })
    .catch(() => {
      if (!dead) fail();
    });

  return {
    frame() {
      if (!loaded) return;
      const targetP = readScrollProgress();
      // Gently smooth rapid mousewheel jumps while staying strictly synced to scroll (no autonomous autoplay)
      smoothedP += (targetP - smoothedP) * 0.22;
      if (Math.abs(targetP - smoothedP) < 0.0008) smoothedP = targetP;

      const veenaReveal = 1 - (1 - smoothstep(0.08, 0.66, smoothedP)) ** 3;
      const settle = smoothstep(0.62, 1.0, smoothedP);

      x += (targetX - x) * 0.12;
      y += (targetY - y) * 0.12;

      // Dramatic full-stage sweep synced 100% to user scroll:
      // Starts close in dramatic shadow -> sweeps out to reveal full Saraswati Veena -> gently settles for SabhaHop lockup
      const radius = 11.4 + 4.4 * veenaReveal + 1.4 * settle;
      const angle =
        -0.36 * (1 - veenaReveal) + 0.08 * settle + 0.16 * x;
      camera.position.set(
        0.35 + Math.sin(angle) * radius,
        5.4 + 1.5 * veenaReveal + 1.4 * settle + 1.2 * y,
        Math.cos(angle) * radius,
      );
      camera.lookAt(0.35, 2.08 - 0.15 * settle, 0);
      camera.fov = T.MathUtils.radToDeg(
        2 * Math.atan(Math.max(4.9, 10.6 / camera.aspect) / 31.2),
      );
      camera.updateProjectionMatrix();

      light.intensity = 0.6 + 6.8 * veenaReveal;
      host.style.setProperty("--pointer", String(x));
      screen.draw();
      host.dataset.ready = "true";

      return (
        Math.abs(targetP - smoothedP) > 0.0008 ||
        Math.abs(x - targetX) + Math.abs(y - targetY) > 0.001
      );
    },
    destroy() {
      dead = true;
      host.style.removeProperty("--pointer");
      host.removeEventListener("pointermove", pointer);
      host.removeEventListener("pointerleave", reset);
      screen.destroy();
    },
  };
};
