import * as THREE from 'three';
import { WORLD, T, smooth, clamp } from './shared.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);

// Chapter A: core -> sun -> planets -> nebula -> merger -> BH approach  (t 0..245)
const A = [
  { t: 0,   p: v(0, 0, 0),         l: v(0, 0, -60),      fov: 78 },
  { t: 20,  p: v(0, -4, -34),      l: v(0, 0, -120),     fov: 78 },
  { t: 34,  p: v(0, 0, -76),       l: v(0, 6, -200),     fov: 74 },
  { t: 39,  p: v(0, 3, -112),      l: v(0, 0, 0),     fov: 70 },
  { t: 47,  p: v(10, 14, -270),    l: v(0, 0, 0),        fov: 62 },
  { t: 53,  p: v(-20, 12, -330),   l: v(-60, 6, -380),   fov: 56 },
  { t: 58,  p: v(-42, 8, -345),    l: v(-60, 6, -380),   fov: 46 },
  { t: 63,  p: v(190, 10, -520),   l: v(70, -4, -560),   fov: 50 },
  { t: 67,  p: v(150, 4, -615),    l: v(70, -4, -560),   fov: 42 },
  { t: 71,  p: v(-20, 6, -820),    l: v(-135, -10, -1000), fov: 50 },
  { t: 77,  p: v(-52, 22, -950),   l: v(-140, -10, -1000), fov: 48 },
  { t: 82,  p: v(40, 12, -1230),   l: v(110, 8, -1350),  fov: 50 },
  { t: 85,  p: v(88, 8, -1290),    l: v(110, 8, -1350),  fov: 44 },
  { t: 90,  p: v(-30, 35, -1480),  l: v(-90, 20, -1850), fov: 56 },
  { t: 94,  p: v(-62, 30, -1600),  l: v(-90, 20, -1850), fov: 50 },
  { t: 99,  p: v(70, 38, -2130),   l: v(160, -20, -2550), fov: 56 },
  { t: 103, p: v(115, 26, -2300),  l: v(160, -20, -2550), fov: 50 },
  { t: 107, p: v(-50, 24, -2830),  l: v(-120, 10, -3150), fov: 50 },
  { t: 110.5, p: v(50, 12, -3340), l: v(90, -10, -3650), fov: 50 },
  { t: 114, p: v(200, 400, -3300),   l: v(0, 500, -7000),     fov: 58 },
  { t: 126, p: v(100, 900, -4300),   l: v(-300, 1100, -7000),  fov: 56 },
  { t: 138, p: v(-100, 1300, -5000), l: v(-450, 1900, -7000),  fov: 52 },
  { t: 150, p: v(400, 1300, -5400),  l: v(600, 1500, -7000),   fov: 50 },
  { t: 160, p: v(500, 1450, -6100),  l: v(614, 1504, -7000),   fov: 46 },
  { t: 167, p: v(540, 1480, -7300),  l: v(400, 900, -9000),    fov: 60 },
  { t: 174, p: v(420, 200, -9150), l: v(300, 0, -10500),  fov: 56 },
  { t: 184, p: v(1180, 330, -10240), l: v(300, 0, -10500), fov: 50 },
  { t: 192, p: v(1000, 210, -10760), l: v(300, 0, -10500), fov: 46 },
  { t: 198, p: v(800, 120, -10900),  l: v(300, 0, -10500), fov: 42 },
  { t: 202.5, p: v(640, 70, -10780), l: v(300, 0, -10500), fov: 38 },
  { t: 205, p: v(580, 40, -10690),   l: v(300, 0, -10500), fov: 35 },
  { t: 206.6, p: v(930, 240, -9880), l: v(300, 0, -10500), fov: 56 },
  { t: 210, p: v(1520, 390, -9620),  l: v(300, 0, -10500), fov: 60 },
  { t: 215, p: v(1400, 300, -10150), l: v(300, 0, -10500),  fov: 58 },
  { t: 219, p: v(900, 150, -10900),  l: v(100, 0, -12000),  fov: 62 },
  { t: 222, p: v(500, 60, -11500),   l: v(80, 0, -13300),   fov: 66 },
  { t: 225, p: v(310, 10, -12100), l: v(60, 0, -14200),   fov: 66 },
];

// Chapter B: rebirth (t 386..420)
const B = [
  { t: 386, p: v(700, 1300, -3600), l: v(500, 1300, -7000),  fov: 55 },
  { t: 398, p: v(640, 1450, -5000), l: v(614, 1504, -7000),  fov: 46 },
  { t: 410, p: v(625, 1490, -6000), l: v(614, 1504, -7000),  fov: 36 },
  { t: 420, p: v(620, 1500, -6400), l: v(614, 1504, -7000),  fov: 30 },
];

// Black-hole orbit keys: radius (Rs), azimuth, elevation
const P = [
  { t: 225, r: 84,  th: 0.12, ph: 0.03, fov: 66 },
  { t: 245, r: 44,  th: 0.45, ph: 0.10, fov: 58 },
  { t: 262, r: 27,  th: 1.0,  ph: 0.05, fov: 40 },
  { t: 282, r: 19,  th: 1.15, ph: 0.045, fov: 38 },
  { t: 300, r: 12,  th: 1.35, ph: 0.06, fov: 40 },
  { t: 313, r: 7.5, th: 2.4,  ph: 0.14, fov: 50 },
  { t: 322, r: 5.4, th: 2.75, ph: 0.42, fov: 58 },
  { t: 330, r: 3.9, th: 2.5,  ph: 0.60, fov: 62 },
  { t: 338, r: 3.0, th: 2.8,  ph: 0.8, fov: 70 },
  { t: 346, r: 2.4, th: 3.0, ph: 1.0, fov: 76 },
];

function hermite(keys, t, f) {
  const n = keys.length;
  let i = 0;
  while (i < n - 2 && t > keys[i + 1].t) i++;
  const k0 = keys[i], k1 = keys[i + 1];
  const dt = k1.t - k0.t, u = clamp((t - k0.t) / dt);
  const tan = (j) => {
    const a = keys[Math.max(j - 1, 0)], b = keys[Math.min(j + 1, n - 1)];
    return f.sub(b, a).multiplyScalar(0.92 / Math.max(b.t - a.t, 1e-3)); // per-second
  };
  return f.hermite(k0, k1, tan(i), tan(i + 1), u, dt);
}
const Vf = {
  tmp: new THREE.Vector3(),
  sub(b, a) { return this.tmp.copy(b.val).sub(a.val).clone(); },
  hermite(k0, k1, m0, m1, u, dt) {
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    return new THREE.Vector3()
      .addScaledVector(k0.val, h00).addScaledVector(m0, h10 * dt)
      .addScaledVector(k1.val, h01).addScaledVector(m1, h11 * dt);
  },
};
function hermiteV(keys, t, field) {
  const ks = keys.map((k) => ({ t: k.t, val: k[field] }));
  return hermite(ks, t, Vf);
}
const Sf = {
  sub(b, a) { return { val: b.val - a.val }; },
  hermite(k0, k1, m0, m1, u, dt) {
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * k0.val + (u3 - 2 * u2 + u) * m0.val * dt + (-2 * u3 + 3 * u2) * k1.val + (u3 - u2) * m1.val * dt;
  },
};
function hermiteS(keys, t, getter) {
  const ks = keys.map((k) => ({ t: k.t, val: getter(k) }));
  // scalar tangent via object wrapper
  const n = ks.length;
  let i = 0;
  while (i < n - 2 && t > ks[i + 1].t) i++;
  const k0 = ks[i], k1 = ks[i + 1], dt = k1.t - k0.t, u = clamp((t - k0.t) / dt);
  const tan = (j) => { const a = ks[Math.max(j - 1, 0)], b = ks[Math.min(j + 1, n - 1)]; return { val: ((b.val - a.val) * 0.92) / Math.max(b.t - a.t, 1e-3) }; };
  return Sf.hermite(k0, k1, tan(i), tan(i + 1), u, dt);
}

const polarPos = (t, out) => {
  const r = Math.exp(hermiteS(P, t, (k) => Math.log(k.r)));
  const th = hermiteS(P, t, (k) => k.th), ph = hermiteS(P, t, (k) => k.ph);
  const rr = r * WORLD.bhRs;
  out.set(Math.sin(th) * Math.cos(ph) * rr, Math.sin(ph) * rr, Math.cos(th) * Math.cos(ph) * rr).add(WORLD.bh);
  return { r, th, ph };
};

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();

// returns { pos, look, fov, roll, r (BH radius in Rs, or 0) }
export function cameraAt(t, out) {
  out.r = 0; out.roll = 0; out.mode = 'a';
  if (t < T.bhStart + 20) {
    const p = hermiteV(A, Math.min(t, 225), 'p'), l = hermiteV(A, Math.min(t, 225), 'l');
    const fovA = hermiteS(A, Math.min(t, 225), (k) => k.fov);
    if (t > T.bhStart) {
      const s = smooth(T.bhStart, T.bhStart + 20, t);
      const pol = polarPos(t, tmpA);
      // continue chapter A drift (extrapolate in -z) while blending toward the orbit
      const drift = p.clone().add(v(0, 0, -(t - 225) * 22));
      out.pos.copy(drift).lerp(tmpA, s);
      out.look.copy(l).lerp(WORLD.bh, s);
      out.fov = fovA + (hermiteS(P, t, (k) => k.fov) - fovA) * s;
      out.r = pol.r;
    } else {
      out.pos.copy(p); out.look.copy(l); out.fov = fovA;
    }
    return out;
  }
  if (t < T.tessIn) {
    out.mode = 'bh';
    const pol = polarPos(t, out.pos);
    out.r = pol.r;
    out.fov = hermiteS(P, t, (k) => k.fov);
    const outward = tmpB.copy(out.pos).sub(WORLD.bh).normalize();
    const flip = smooth(T.plunge, T.plunge + 9, t);
    out.look.copy(WORLD.bh).lerp(tmpA.copy(out.pos).addScaledVector(outward, 400), flip);
    out.roll = flip * 0.4;
    return out;
  }
  if (t < T.tessOut) {
    out.mode = 'tess';
    out.pos.set(0, 0, 0); out.look.set(0, 0, -1); out.fov = 80 - 14 * smooth(346, 386, t);
    out.roll = (t - T.tessIn) * 0.045;
    out.r = 0;
    return out;
  }
  out.mode = 'b';
  out.pos.copy(hermiteV(B, t, 'p')); out.look.copy(hermiteV(B, t, 'l'));
  out.fov = hermiteS(B, t, (k) => k.fov);
  return out;
}
