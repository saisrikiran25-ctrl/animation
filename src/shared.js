import * as THREE from 'three';

// Uniform objects shared by reference across every material
export const U = {
  uRight: { value: new THREE.Vector3(1, 0, 0) },
  uUp: { value: new THREE.Vector3(0, 1, 0) },
  uFwd: { value: new THREE.Vector3(0, 0, -1) },
  uTan: { value: new THREE.Vector2(1, 1) },
  uCam: { value: new THREE.Vector3() },
  uTime: { value: 0 },
};

export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;

// World layout (single source of truth)
export const WORLD = {
  sunR: 100,
  nebula: new THREE.Vector3(0, 0, -7000),
  nebulaR: 3200,
  merger: new THREE.Vector3(300, 0, -10500),
  bh: new THREE.Vector3(0, 0, -14500),
  bhRs: 30,
  protostar: new THREE.Vector3(614, 1504, -6985),
};

export const T = {
  D: 420,
  exit: 38,
  merge: 205,
  bhStart: 225,
  plunge: 336,
  tessIn: 346,
  tessOut: 386,
};
