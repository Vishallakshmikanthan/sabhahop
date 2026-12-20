import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { layout, type Seat } from "../../packages/domain/model";
import { loadModel, dispose } from "./scene";

export function furnish(scene: T.Scene, hallSeats: Seat[] = layout.seats) {
  const carpet = new T.MeshStandardMaterial({ color: 0x4a2620 });
  const wood = new T.MeshStandardMaterial({ color: 0x311812 });
  const velvet = new T.MeshStandardMaterial({
    color: 0x902331,
    roughness: 0.84,
  });
  const brass = new T.MeshStandardMaterial({
    color: 0xda9342,
    metalness: 0.44,
    roughness: 0.31,
  });
  const glow = new T.MeshBasicMaterial({ color: 0xffbc64 });
  const places = hallSeats.filter((s) => !s.accessible);

  function repeat(
    geometry: T.BufferGeometry,
    m: T.Material,
    offsets: number[][],
    seats: Seat[],
  ) {
    if (!seats.length) return;
    const group = new T.InstancedMesh(
      geometry,
      m,
      seats.length * offsets.length,
    );
    let index = 0;
    for (const seat of seats)
      for (const [x, y, z] of offsets)
        group.setMatrixAt(
          index++,
          new T.Matrix4().makeTranslation(seat.x + x, seat.y + y, seat.z + z),
        );
    scene.add(group);
  }

  repeat(
    new RoundedBoxGeometry(0.59, 0.71, 0.14, 2, 0.066),
    velvet,
    [[0, 0.64, 0.28]],
    places,
  );
  repeat(
    new RoundedBoxGeometry(0.57, 0.15, 0.5, 2, 0.065),
    velvet,
    [[0, 0.42, 0]],
    places,
  );
  repeat(
    new RoundedBoxGeometry(0.075, 0.09, 0.59, 1, 0.027),
    wood,
    [
      [-0.31, 0.58, 0],
      [0.31, 0.58, 0],
    ],
    places,
  );
  repeat(
    new T.BoxGeometry(0.065, 0.52, 0.42),
    wood,
    [
      [-0.31, 0.26, 0],
      [0.31, 0.26, 0],
    ],
    places,
  );
  repeat(
    new RoundedBoxGeometry(0.47, 0.025, 0.015, 1, 0.007),
    brass,
    [[0, 0.89, 0.355]],
    places,
  );

  // Deduplicate rows dynamically so any custom auditorium seating plan renders proper risers
  const rowMap = new Map<string, Seat>();
  let maxAbsX = 5.2;
  for (const s of hallSeats) {
    if (!rowMap.has(s.row)) rowMap.set(s.row, { ...s, x: 0 });
    maxAbsX = Math.max(maxAbsX, Math.abs(s.x) + 0.9);
  }
  const rows = [...rowMap.values()];
  const hallWidth = Math.max(11.6, maxAbsX * 2);

  repeat(
    new T.BoxGeometry(hallWidth, 0.22, 1.04),
    carpet,
    [[0, -0.11, 0]],
    rows,
  );
  repeat(new T.BoxGeometry(1.16, 0.018, 1.04), wood, [[0, 0.009, 0]], rows);
  repeat(
    new T.BoxGeometry(0.04, 0.022, 0.82),
    glow,
    [
      [0.535, 0.02, 0],
      [-0.535, 0.02, 0],
    ],
    rows,
  );
  repeat(
    new T.CylinderGeometry(0.025, 0.025, 0.83, 8),
    brass,
    [
      [5.29, 0.41, 0],
      [-5.29, 0.41, 0],
    ],
    rows,
  );

  for (const x of [-5.29, 5.29]) {
    const rail = new T.Mesh(
      new T.CylinderGeometry(0.038, 0.038, 7.55, 12),
      brass,
    );
    rail.rotation.x = Math.atan2(1.04, 0.17);
    rail.position.set(x, 1.42, 3.64);
    scene.add(rail);
  }
  const petals = new T.InstancedMesh(
    new T.TorusGeometry(0.6, 0.018, 6, 40),
    brass,
    16,
  );
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    petals.setMatrixAt(
      i,
      new T.Matrix4()
        .makeRotationZ(a)
        .scale(new T.Vector3(0.4, 1, 1))
        .setPosition(-0.54 * Math.sin(a), 3.12 + 0.54 * Math.cos(a), -6.26),
    );
  }
  scene.add(petals);
  const strip = new T.Mesh(new T.BoxGeometry(hallWidth, 0.045, 0.04), brass);
  strip.position.set(0, 0.78, -2.78);
  scene.add(strip);
  scene.background = new T.Color(0x20130b);
  scene.add(new T.HemisphereLight(0xffe1d6, 0xa26f57, 0.87));
  for (const [x, y, z, power, tint] of [
    [-3, 3.9, -3.4, 44, 0xffbb68],
    [3, 3.9, -3.4, 44, 0xffbb68],
    [0, 4, -1, 55, 0xffedd3],
    [0, 4.8, 4, 21, 0xffdaaf],
  ]) {
    const source = new T.PointLight(tint, power, 10);
    source.position.set(x, y, z);
    scene.add(source);
  }
}

export function architecture(
  scene: T.Scene,
  ready: () => void,
  fail: () => void,
) {
  let gone = false;
  loadModel("hall")
    .then((model) => {
      if (gone) return dispose(model);
      model.traverse((node) => {
        if (
          node instanceof T.Mesh &&
          node.material instanceof T.MeshStandardMaterial &&
          node.material.metalness < 0.2
        )
          node.material.roughness = 0.84;
      });
      scene.add(model);
      ready();
    })
    .catch(() => {
      if (!gone) fail();
    });
  loadModel("veena")
    .then((model) => {
      if (gone) return dispose(model);
      model.scale.setScalar(0.21);
      model.position.set(-0.04, 1.065, -4.05);
      scene.add(model);
    })
    .catch(() => {
      /* Stage dressing is optional. */
    });
  return () => {
    gone = true;
  };
}
