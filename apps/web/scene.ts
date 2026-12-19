import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export async function loadModel(name: string) {
  return (await loader.loadAsync("/" + name + ".glb")).scene;
}
export function dispose(root: T.Object3D) {
  root.traverse((child) => {
    if (child instanceof T.InstancedMesh) child.dispose();
    if (child instanceof T.Mesh) {
      child.geometry.dispose();
      for (const material of [child.material].flat()) material.dispose();
    }
  });
}
export function studio() {
  const scene = new T.Scene();
  scene.add(new T.HemisphereLight(0xffead3, 0xbc7351, 1.12));
  for (const [x, y, z, color, power] of [
    [-4, 7, 5, 0xffe6cb, 2.5],
    [4, 4, 2, 0xffd9a7, 1.2],
    [-2, 4, -4, 0xff9938, 3.2],
  ]) {
    const light = new T.DirectionalLight(color, power);
    light.position.set(x, y, z);
    scene.add(light);
  }
  return scene;
}
export function surface(
  host: HTMLElement,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  failed: () => void,
  onResize?: () => void,
  render?: (renderer: T.WebGLRenderer) => void,
) {
  const renderer = new T.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  const canvas = renderer.domElement;
  host.appendChild(canvas);
  canvas.addEventListener("webglcontextlost", failed);
  function draw() {
    if (render) render(renderer);
    else renderer.render(scene, camera);
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, 1.75, Math.sqrt(1100000 / (w * h))),
    );
    renderer.setSize(w, h, false);
    onResize?.();
    draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  return {
    draw,
    destroy() {
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", failed);
      dispose(scene);
      renderer.dispose();
      canvas.remove();
    },
  };
}
