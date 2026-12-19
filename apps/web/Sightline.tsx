import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { layout, type Seat } from "../../packages/domain/model";
export default function Sightline({ seat }: { seat: Seat }) {
  const ref = useRef<HTMLDivElement>(null),
    [failed, set] = useState(false);
  const move = useRef<(s: Seat) => void>(() => {});
  useEffect(() => {
    const host = ref.current!;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true });
    } catch {
      set(true);
      return;
    }
    const scene = new T.Scene(),
      cam = new T.PerspectiveCamera(63, 1, 0.045, 60);
    scene.background = new T.Color(0x21110c);
    const light = new T.DirectionalLight(0xffd5af, 2);
    light.position.set(0, 6, 1);
    scene.add(light, new T.HemisphereLight(0xffdeb5, 0x7a4232, 1.5));
    const chairs = new T.InstancedMesh(
      new T.BoxGeometry(0.64, 0.86, 0.18),
      new T.MeshStandardMaterial({ color: 0x80261c }),
      layout.seats.length,
    );
    layout.seats.forEach((a, i) =>
      chairs.setMatrixAt(
        i,
        new T.Matrix4().makeTranslation(a.x, a.y + 0.46, a.z + 0.29),
      ),
    );
    scene.add(chairs);
    let dead = false,
      frame = 0;
    function draw() {
      renderer.render(scene, cam);
    }
    function dispose(o: T.Object3D) {
      o.traverse((child) => {
        if (child instanceof T.Mesh) {
          child.geometry.dispose();
          for (const m of [child.material].flat()) m.dispose();
        }
      });
    }
    new GLTFLoader().load(
      "/hall.glb",
      ({ scene: hall }) => {
        if (dead) return dispose(hall);
        scene.add(hall);
        draw();
      },
      undefined,
      () => set(true),
    );
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    host.appendChild(renderer.domElement);
    const observer = new ResizeObserver(() => {
      cam.aspect = host.clientWidth / host.clientHeight;
      cam.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
      draw();
    });
    observer.observe(host);
    let initial = true;
    move.current = (s) => {
      cancelAnimationFrame(frame);
      const a = cam.position.clone(),
        b = new T.Vector3(s.x, s.y + 1.19, s.z),
        start = performance.now(),
        snap = initial || matchMedia("(prefers-reduced-motion:reduce)").matches;
      function tick() {
        const t = snap ? 1 : Math.min(1, (performance.now() - start) / 220);
        cam.position.lerpVectors(a, b, t * t * (3 - 2 * t));
        cam.lookAt(...(layout.stage as [number, number, number]));
        draw();
        if (t < 1) frame = requestAnimationFrame(tick);
      }
      tick();
      initial = false;
    };
    return () => {
      dead = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      dispose(scene);
      chairs.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  useEffect(() => move.current(seat), [seat]);
  return (
    <div
      ref={ref}
      style={{
        height: failed ? "auto" : "300px",
        overflow: "hidden",
        borderRadius: 12,
      }}
    >
      {failed && <p>3D unavailable. Use the map or seat list.</p>}
    </div>
  );
}
