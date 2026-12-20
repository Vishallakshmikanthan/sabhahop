import { useEffect, useRef, useState } from "react";
import * as T from "three";
import {
  layout as defaultLayout,
  type HallLayout,
  type Seat,
} from "../../packages/domain/model";
import { surface } from "./scene";
import { furnish, architecture } from "./auditorium";

type Position = {
  seat: Seat;
  second?: Seat;
  reset: number;
  hall?: HallLayout;
};

const eye = (s: Seat) => new T.Vector3(s.x, s.y + 1.19, s.z);
const overview = new T.Vector3(0, 5.35, 7.91);

export default function Sightline({
  seat,
  second,
  reset,
  hall = defaultLayout,
}: Position) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, set] = useState(false);
  const move = useRef<(p: Position) => void>(() => {});
  const hallVersion = hall.version;

  useEffect(() => {
    if (failed) return;
    const el = host.current!;
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(58, 1, 0.04, 48);
    const alternate = camera.clone();
    camera.position.copy(overview);
    let other: Seat | undefined,
      frame = 0,
      loaded = false,
      dead = false;

    function render(renderer: T.WebGLRenderer) {
      const vertical = el.clientWidth < 580;
      el.dataset.stacked = String(vertical);
      const w = el.clientWidth / (other && !vertical ? 2 : 1),
        h = el.clientHeight / (other && vertical ? 2 : 1);
      renderer.setScissorTest(true);
      function pane(cam: T.PerspectiveCamera, left: number, bottom: number) {
        cam.aspect = w / h;
        cam.fov = T.MathUtils.clamp(84 / cam.aspect, 51, 75);
        cam.lookAt(hall.stage[0], hall.stage[1], hall.stage[2]);
        cam.updateProjectionMatrix();
        renderer.setViewport(left, bottom, w, h);
        renderer.setScissor(left, bottom, w, h);
        renderer.render(scene, cam);
      }
      pane(camera, 0, other && vertical ? h : 0);
      if (other) {
        alternate.position.copy(eye(other));
        pane(alternate, vertical ? 0 : w, 0);
      }
      renderer.setScissorTest(false);
    }

    const fail = () => {
      if (!dead) set(true);
    };
    let screen: ReturnType<typeof surface>;
    try {
      screen = surface(el, scene, camera, fail, undefined, render);
    } catch {
      fail();
      return;
    }
    furnish(scene, hall.seats);
    let target: Position;
    let version = -1;
    const media = matchMedia("(prefers-reduced-motion: reduce)");

    function fly(p: Position) {
      target = p;
      if (!loaded) return;
      const wide = p.reset !== version;
      version = p.reset;
      other = p.second;
      cancelAnimationFrame(frame);
      const start = performance.now(),
        a = wide ? overview : camera.position.clone(),
        b = eye(p.seat);
      const duration = wide ? 1520 : Math.min(850, 350 + 50 * a.distanceTo(b));
      function tick() {
        const t = media.matches
          ? 1
          : Math.min(1, (performance.now() - start) / duration);
        camera.position.lerpVectors(a, b, t * t * (3 - 2 * t));
        screen.draw();
        if (t < 1) frame = requestAnimationFrame(tick);
        else el.dataset.seat = p.seat.id;
      }
      delete el.dataset.seat;
      tick();
    }
    move.current = fly;
    const cancel = architecture(
      scene,
      () => {
        loaded = true;
        fly(target);
      },
      fail,
    );
    return () => {
      dead = true;
      cancelAnimationFrame(frame);
      cancel();
      screen.destroy();
      move.current = () => {};
    };
  }, [failed, hallVersion]);

  useEffect(() => move.current({ seat, second, reset, hall }), [
    seat,
    second,
    reset,
    hall,
  ]);

  if (failed)
    return <p role="status">3D unavailable. Use the map or seat list.</p>;
  return (
    <div
      ref={host}
      role="img"
      aria-label={
        "Illustrative view from " +
        seat.id +
        (second ? " and " + second.id : "")
      }
      className={"sightline" + (second ? " compare" : "")}
    >
      <span>{seat.id}</span>
      {second && <span>{second.id}</span>}
    </div>
  );
}
