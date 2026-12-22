import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { U, WORLD, T, smooth, clamp, mix } from './shared.js';
import { makeSky, makeStars, makeSpikeStars, makeDust, makeNebulaPlane } from './sky.js';
import { makeSun, makeRocky, makeOcean, makeGasGiant, makeGlow } from './bodies.js';
import { makeMerger } from './merger.js';
import { makeNebulaMaterial, makePlasmaMaterial, makeBlackHoleMaterial, makeTesseractMaterial } from './volumes.js';
import { FSPass, makeComposite, makeStreak, makeFinal } from './post.js';
import { cameraAt } from './path.js';
import { Score } from './audio.js';

const qs = new URLSearchParams(location.search);
const isMobile = matchMedia('(pointer:coarse)').matches || innerWidth < 760;

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
renderer.setClearColor(0x000000, 1);
renderer.autoClear = true;
if (!renderer.capabilities.isWebGL2) { document.body.innerHTML = '<p style="color:#999;font:14px sans-serif;padding:40px">This experience needs a WebGL2-capable browser.</p>'; throw new Error('no webgl2'); }
const DPR = Math.min(devicePixelRatio || 1, isMobile ? 1.5 : 1.75);

const camera = new THREE.PerspectiveCamera(70, 1, 1, 120000);
const scene = new THREE.Scene();
const skyScene = new THREE.Scene();

// ---------------------------------------------------------------- sky + cube map (for black-hole lensing)
const skyCube = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
const loader = new THREE.TextureLoader();
const loadTex = (url, cb) => { const t = loader.load(url, cb); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const mwTex = loadTex(import.meta.env.BASE_URL + 'img/milkyway.jpg', () => { cc.update(renderer, skyScene); });
mwTex.wrapS = THREE.RepeatWrapping;
const cc = new THREE.CubeCamera(1, 100000, skyCube);
skyScene.add(makeSky(mwTex), makeStars(12000, 1.6));
cc.update(renderer, skyScene);

// ---------------------------------------------------------------- main scene
const sky = makeSky(mwTex); scene.add(sky);
const nebTex = loadTex(import.meta.env.BASE_URL + 'img/pillars.jpg'); const nebPlane = makeNebulaPlane(nebTex); scene.add(nebPlane);
const nebLayers = [makeNebulaPlane(nebTex, { size: 17000, rot: 0.7, off: [0.18, -0.1], gain: 0.8, seed: 1, z: -6100, flip: true }), makeNebulaPlane(nebTex, { size: 32000, rot: -0.5, off: [-0.1, 0.2], gain: 0.75, seed: 2, z: -8200 })];
nebLayers.forEach(l => scene.add(l));
const stars = makeStars(isMobile ? 6000 : 12000, DPR); scene.add(stars);
const spikes = makeSpikeStars(); scene.add(spikes);
const dust = makeDust(isMobile ? 2500 : 5000); dust.material.uniforms.uPix.value = DPR; scene.add(dust);

const sun = makeSun(); scene.add(sun);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const mercury = makeRocky(6, V3(-60, 6, -380), [0.22, 0.21, 0.2], [0.5, 0.48, 0.45], 2.0);
const venus = makeGasGiant(12, V3(70, -4, -560), new THREE.Euler(0, 0, 0), { rings: false, band: 0.12, cA: [.93, .86, .66], cB: [.84, .75, .55], cC: [.99, .96, .88], fr: [1., .93, .72], frA: 1.3 });
const ocean = makeOcean(28, V3(-140, -10, -1000));
const moon = makeRocky(7, V3(-72, -2, -1034), [0.2, 0.2, 0.21], [0.5, 0.49, 0.48], 5.0);
const mars = makeGasGiant(14, V3(110, 8, -1350), new THREE.Euler(0, 0, 0), { rings: false, map: import.meta.env.BASE_URL + 'img/mars.jpg', fr: [.9, .6, .4], frA: .12 });
const jupiter = makeGasGiant(70, V3(-90, 20, -1850), new THREE.Euler(0, 0, 0), { rings: false, map: import.meta.env.BASE_URL + 'img/jupiter.jpg', fr: [.8, .7, .55], frA: .2 });
const saturn = makeGasGiant(60, V3(160, -20, -2550), new THREE.Euler(0.38, 0, 0.32), { cA: [.8, .7, .5], cB: [.6, .48, .32], cC: [.9, .84, .68], band: .8 });
const uranus = makeGasGiant(30, V3(-120, 10, -3150), new THREE.Euler(0, 0, 0), { rings: false, band: .06, cA: [.52, .76, .8], cB: [.48, .7, .76], cC: [.62, .84, .88], fr: [.6, .9, 1.], frA: .5 });
const neptune = makeGasGiant(28, V3(90, -10, -3650), new THREE.Euler(0, 0, 0), { rings: false, band: .3, cA: [.18, .33, .8], cB: [.1, .22, .62], cC: [.4, .58, .95], fr: [.4, .6, 1.], frA: .5 });
scene.add(mercury, venus, ocean, moon, mars, jupiter, saturn, uranus, neptune);

const merger = makeMerger(); scene.add(merger.grp);
const proto = new THREE.Group(); proto.position.copy(WORLD.protostar);
const protoGlow = makeGlow(1, [1.0, 0.8, 0.5], 1), protoGlow2 = makeGlow(1, [1.0, 0.45, 0.2], 1);
const protoSpike = makeGlow(1, [1.0, 0.9, 0.75], 2); proto.add(protoGlow, protoGlow2, protoSpike); scene.add(proto);

// ---------------------------------------------------------------- render targets
let scale = parseFloat(qs.get('q')) || (isMobile ? 0.6 : 1.0);
const maxScale = scale;
const mkRT = (opts = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...opts });
const rtScene = mkRT({ depthBuffer: true, samples: isMobile ? 0 : 4 });
const tmpE = new THREE.Vector3(), tmpF = new THREE.Vector3(), tmpG = new THREE.Vector3(), tmpH = new THREE.Vector3();
const rtNeb = mkRT(), rtBH = mkRT(), rtC = mkRT(), rtComp = mkRT(), rtStreak = mkRT();

const nebMat = makeNebulaMaterial(), plasmaMat = makePlasmaMaterial(), bhMat = makeBlackHoleMaterial(skyCube.texture), tessMat = makeTesseractMaterial();
const nebPass = new FSPass(nebMat), plasmaPass = new FSPass(plasmaMat), bhPass = new FSPass(bhMat), tessPass = new FSPass(tessMat);
const compMat = makeComposite({ scene: rtScene.texture, neb: rtNeb.texture, bh: rtBH.texture, c: rtC.texture });
const compPass = new FSPass(compMat);
const streakMat = makeStreak(rtComp.texture); const streakPass = new FSPass(streakMat);
const finalMat = makeFinal({ comp: rtComp.texture, streak: rtStreak.texture }); const finalPass = new FSPass(finalMat);
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.75, 0.75, 0.95);

let W = 0, H = 0;
function resize() {
  const cw = innerWidth, ch = innerHeight;
  renderer.setPixelRatio(DPR); renderer.setSize(cw, ch, false);
  W = Math.max(8, Math.floor(cw * DPR * scale)); H = Math.max(8, Math.floor(ch * DPR * scale));
  rtScene.setSize(W, H); rtComp.setSize(W, H);
  rtNeb.setSize(Math.floor(W * 0.6), Math.floor(H * 0.6));
  rtBH.setSize(Math.floor(W * 0.75), Math.floor(H * 0.75));
  rtC.setSize(Math.floor(W * 0.6), Math.floor(H * 0.6));
  rtStreak.setSize(Math.floor(W / 4), Math.floor(H / 4));
  bloom.setSize(W, H);
  streakMat.uniforms.uPx.value.set(1 / W * 4, 1 / H * 4);
  camera.aspect = cw / ch; camera.updateProjectionMatrix();
  finalMat.uniforms.uAspect.value = cw / ch; compMat.uniforms.uAspect.value = cw / ch;
  spikes.material.uniforms.uAspect.value = cw / ch;
}
addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- film state
const film = { t: parseFloat(qs.get('t')) || 0, playing: true, rate: 1, scrub: 0, started: false, real: 0 };
const camState = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 70, roll: 0, r: 0, mode: 'a' };
const mouse = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5 };
const score = new Score();
const prevPos = new THREE.Vector3(); let prevT = 0, rushS = 0;
window.__film = film;
window.__dbg = { proto, protoSpike, protoGlow, nebPlane, camera, plasmaMat, finalMat, compMat, bloom, nebMat, bhMat, tessMat, renderer, camState, merger, rtC, rtComp, rtScene, rtStreak };

const tmpV = new THREE.Vector3();
const TV = []; for (let i = 0; i < 16; i++) TV.push([(i & 1) ? 1 : -1, (i & 2) ? 1 : -1, (i & 4) ? 1 : -1, (i & 8) ? 1 : -1]);
const TE = []; for (let i = 0; i < 16; i++) for (let b = 1; b < 16; b <<= 1) if (!(i & b)) TE.push([i, i | b]);
const TP = TV.map(() => new THREE.Vector3());
function updateTesseract(tt) {
  const a1 = tt * 0.33, a2 = tt * 0.21 + 1, a3 = tt * 0.27 + 2, a4 = tt * 0.12;
  for (let i = 0; i < 16; i++) {
    let [x, y, z, w] = TV[i], c, s_, q;
    c = Math.cos(a1); s_ = Math.sin(a1); q = x * c - w * s_; w = x * s_ + w * c; x = q;
    c = Math.cos(a2); s_ = Math.sin(a2); q = y * c - w * s_; w = y * s_ + w * c; y = q;
    c = Math.cos(a3); s_ = Math.sin(a3); q = z * c - w * s_; w = z * s_ + w * c; z = q;
    c = Math.cos(a4); s_ = Math.sin(a4); q = x * c - z * s_; z = x * s_ + z * c; x = q;
    const k = 24 / (2.4 - w * 0.9);
    TP[i].set(x * k, y * k, z * k - 98);
  }
  for (let e = 0; e < 32; e++) { tessMat.uniforms.uTA.value[e].copy(TP[TE[e][0]]); tessMat.uniforms.uTB.value[e].copy(TP[TE[e][1]]); }
}
function updateCamera(t, dt) {
  cameraAt(t, camState);
  camera.fov = camState.fov;
  camera.position.copy(camState.pos);
  // handheld micro-drift
  const n = (a, b) => Math.sin(t * a + b) * 0.5 + Math.sin(t * a * 2.3 + b * 3.1) * 0.25;
  const sh = camState.mode === 'bh' ? 0.5 : 1;
  camera.up.set(0, 1, 0);
  camera.lookAt(camState.look);
  let rx = 0;
  if (t < 38) rx = 0.07 * Math.sin(t * 0.17) + 0.02 * n(0.9, 2) + t * 0.0035;
  else if (t >= 346 && t < 386) rx = (t - 346) * 0.045 + 0.03 * Math.sin(t * 0.5);
  else if (t >= 386) rx = 0.035 * Math.sin(t * 0.21);
  camera.rotateZ(camState.roll + rx + n(0.31, 1) * 0.004 * sh);
  camera.rotateY(-(mouse.sx - 0.5) * 0.07 + n(0.23, 4) * 0.0035 * sh);
  camera.rotateX((mouse.sy - 0.5) * 0.05 + n(0.27, 8) * 0.0035 * sh);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  const e = camera.matrixWorld.elements;
  U.uRight.value.set(e[0], e[1], e[2]); U.uUp.value.set(e[4], e[5], e[6]); U.uFwd.value.set(-e[8], -e[9], -e[10]);
  const th = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  U.uTan.value.set(th * camera.aspect, th);
  U.uCam.value.copy(camera.position);
}

// ---------------------------------------------------------------- per-frame scene logic
const fl = { v: 0 };
function updateWorld(t) {
  U.uTime.value = t;
  // things that follow the camera (infinitely distant)
  sky.position.copy(camera.position); stars.position.copy(camera.position);

  // Sun: visible all along, corona/prominence intensity eased
  const sunVis = t < 150 || t > 385;
  sun.visible = sunVis;
  // dust only in empty space segments
  dust.material.uniforms.uAmt.value = Math.max(smooth(1, 6, t) * (1 - smooth(34, 38, t)) * 0.7, smooth(40, 52, t)) * (1 - smooth(341, 346, t)) * (t < 386 ? 1 : smooth(386, 392, t) * (1 - smooth(404, 412, t)));
  dust.visible = dust.material.uniforms.uAmt.value > 0.01;

  merger.far = clamp(700 / Math.max(camera.position.distanceTo(merger.grp.position), 1), 0.05, 1);
  merger.update(t);
  merger.grp.visible = t > 90 && t < 262;

  // protostar (rebirth)
  const birth = t >= 386 ? smooth(386, 404, t) : 0, dim = 1 - .75 * smooth(402, 414, t);
  proto.visible = birth > 0.001;
  protoGlow.material.uniforms.uSize.value = 10 + birth * 34 + Math.sin(t * 3) * 1; protoGlow.material.uniforms.uAmt.value = birth * 3.5 * dim;
  protoSpike.material.uniforms.uSize.value = 20 + birth * 170; protoSpike.material.uniforms.uAmt.value = birth * 1.6 * dim;
  protoGlow2.material.uniforms.uSize.value = 60 + birth * 150; protoGlow2.material.uniforms.uAmt.value = birth * 0.16 * dim;

  // nebula
  const nebActive = false;
  const pOp = t >= 380 ? smooth(380, 386, t) : smooth(102, 122, t) * (1 - smooth(156, 168, t));
  nebPlane.visible = pOp > 0.002; nebPlane.material.uniforms.uOp.value = pOp;
  nebLayers.forEach(l => { l.visible = pOp > 0.002; l.material.uniforms.uOp.value = pOp; });
  nebMat.uniforms.uSteps.value = isMobile ? 36 : 56;
  if (t >= 380) {
    nebMat.uniforms.uLight.value.copy(WORLD.protostar).sub(WORLD.nebula);
    nebMat.uniforms.uLightI.value = 0.12 + birth * 0.3; nebMat.uniforms.uLFall.value = 900;
  } else {
    nebMat.uniforms.uLight.value.set(900, 1700, -1700);
    nebMat.uniforms.uLightI.value = 1.5; nebMat.uniforms.uLFall.value = 2600;
  }
  nebMat.uniforms.uFrame.value = (nebMat.uniforms.uFrame.value + 1) % 64;
  return { nebActive };
}

function frame(nowMs) {
  requestAnimationFrame(frame);
  const now = nowMs / 1000;
  let dt = Math.min(0.05, now - (frame.last ?? now)); frame.last = now;
  film.real += dt;

  // ---- time control
  film.scrub *= Math.exp(-dt * 3.2);
  if (Math.abs(film.scrub) < 0.02) film.scrub = 0;
  const target = film.playing ? 1 : 0;
  film.rate += (target - film.rate) * Math.min(1, dt * 4);
  // pacing: relaxed through the solar system, then brisk (scenic time runs faster per real second)
  const PACE = [[0,4.6],[30,4.6],[38,1.6],[44,1],[106,1],[112,5.2],[166,5.2],[172,4],[222,4],[228,6.7],[342,6.7],[348,3.3],[388,3.3],[392,4.9],[420,4.9]];
  let sp = PACE[PACE.length - 1][1];
  for (let i = 1; i < PACE.length; i++) if (film.t < PACE[i][0]) { const a = PACE[i - 1], b = PACE[i]; sp = a[1] + (b[1] - a[1]) * (film.t - a[0]) / (b[0] - a[0]); break; }
  const slomo = 1 - 0.72 * Math.exp(-Math.pow((film.t - 205.2) / 1.5, 2));   // impact beat
  if (film.started) film.t += dt * (film.rate * sp * slomo + film.scrub);
  if (film.t >= T.D) film.t -= T.D;
  if (film.t < 0) film.t += T.D;
  const t = film.t;

  // mouse smoothing
  mouse.sx += (mouse.x - mouse.sx) * Math.min(1, dt * 3); mouse.sy += (mouse.y - mouse.sy) * Math.min(1, dt * 3);

  updateCamera(t, dt);
  const { nebActive } = updateWorld(t);

  // camera speed -> rush blur
  const dtF = Math.abs(t - prevT) > 5 ? 0 : (t - prevT);
  const spd = dtF > 1e-4 ? prevPos.distanceTo(camera.position) / dtF : 0;
  rushS += ((clamp((spd - 140) / 380, 0, 1) * (camState.mode === 'a' ? 1 : 0.3)) - rushS) * Math.min(1, dt * 3);
  prevPos.copy(camera.position); prevT = t;

  // ---- 1. scene
  renderer.setRenderTarget(rtScene);
  renderer.clear();
  renderer.render(scene, camera);

  // ---- 2. volumes
  if (nebActive) nebPass.render(renderer, rtNeb);
  const plasmaW = t < 200 ? 1 - smooth(38.0, 38.9, t) : smooth(409, 417, t);
  const tessW = t >= T.tessIn - 2 && t < T.tessOut + 0.5 ? 1 : 0;
  const bhActive = t > 214 && t < T.tessIn;
  if (plasmaW > 0.001) {
    plasmaMat.uniforms.uPT.value = (t < 200 ? t : t - T.D) * 1.0;
    plasmaMat.uniforms.uBright.value = 0.19 * (1 - 0.4 * smooth(16, 34, t));
    plasmaPass.render(renderer, rtC);
  } else if (tessW > 0) {
    updateTesseract(t - T.tessIn);
    { const s = t - T.tessIn, u = Math.min(Math.max((s - 14) / 26, 0), 1), e = u * u * (3 - 2 * u);
      const z = -(Math.min(s, 14) * 1.5 + e * 118), sw = 1 - 0.8 * e;
      const cp = tessMat.uniforms.uTP.value; cp.set(Math.sin(s * 0.11) * 0.35 * sw, Math.cos(s * 0.09) * 0.35 * sw, z);
    }
    tessMat.uniforms.uTT.value = t - T.tessIn;
    tessMat.uniforms.uCh.value = smooth(358, 364, t) * (1 - smooth(382.5, 385.8, t));
    tessMat.uniforms.uPortal.value = smooth(377, 386, t) * 2.4 + 0.015;
    tessPass.render(renderer, rtC);
  }
  if (bhActive) {
    bhMat.uniforms.uBHCam.value.copy(camera.position).sub(WORLD.bh).divideScalar(WORLD.bhRs);
    bhMat.uniforms.uSteps.value = isMobile ? 160 : 300;
    bhPass.render(renderer, rtBH);
  }

  // ---- 3. composite
  const cu = compMat.uniforms;
  cu.uNeb.value = nebActive ? 1 : 0;
  cu.uWBH.value = bhActive ? 1 - smooth(T.tessIn - 1, T.tessIn + 1.5, t) * 0 : 0;
  let wC = 0, reveal = 3;
  if (plasmaW > 0.001) wC = plasmaW;
  else if (tessW > 0) { wC = 1; reveal = smooth(T.tessIn, T.tessIn + 7, t) * 2.2 + 0.001; }
  cu.uWC.value = wC; cu.uReveal.value = reveal;
  { // the photon: a lone point of light that opens the film and is where it ends
    const pa = 1 - smooth(1.2, 9, t), pb = smooth(411, 419.6, t);
    const pk = Math.max(pa, pb), grow = pa > pb ? 1 - pa : 1 - pb;
    cu.uPh.value = pk * (1 + .08 * Math.sin(t * 17) + .05 * Math.sin(t * 41));
    cu.uPhS.value = .6 + 1.4 * grow;
  }
  // gravitational-wave ripples around the merging pair
  tmpV.copy(WORLD.merger).project(camera);
  const gwOn = t > 150 && t < 222 && tmpV.z < 1;
  cu.uGWamp.value = gwOn ? merger.gwAmp : 0; cu.uGWph.value = merger.gwPhase;
  cu.uGWc.value.set(tmpV.x * 0.5 + 0.5, tmpV.y * 0.5 + 0.5);
  cu.uMouse.value.set(mouse.sx, 1 - mouse.sy);
  cu.uLens.value = (camState.mode === 'tess') ? 0 : (isMobile ? 0 : 1);
  // flashes: star exit, kilonova, tesseract->rebirth whiteout
  let flash = 0; const col = cu.uFlashCol.value; col.set(1, 0.9, 0.78);
  flash += 2.6 * Math.exp(-Math.pow((t - 38.3) / 0.55, 2));
  flash += merger.flashAmt * 1.3; if (merger.flashAmt > 0) col.set(0.85, 0.92, 1.0);
  if (t >= 382 && t < 385.8) flash += 7 * smooth(382.5, 385.8, t);
  else if (t >= 385.8 && t < 389) flash += 7 * (1 - smooth(385.8, 389, t));
  cu.uFlash.value = flash;
  compPass.render(renderer, rtComp);

  // ---- 4. bloom + streaks
  let bs = 0.5, bt = 1.3;
  if (t > 225 && t < 346) { bs = 0.7; bt = 1.2; }
  if (t > 150 && t < 206) { bs = 0.32; bt = 2.0; }
  if (t >= 346 && t < 382) { bs = 0.3; bt = 1.9; }
  if (plasmaW > 0.5) { bs = 0.3; bt = 1.4; }
  bloom.strength = bs; bloom.threshold = bt; bloom.radius = 0.8;
  bloom.render(renderer, null, rtComp, dt, false);
  streakMat.uniforms.uThresh.value = (t > 225 && t < 346) ? 2.4 : 6.0;
  streakPass.render(renderer, rtStreak);

  // ---- 5. grade to screen
  const fu = finalMat.uniforms;
  fu.uTime.value = film.real;
  fu.uFade.value = smooth(0, 4.5, film.real - (film.fadeStart || 0));
  fu.uRush.value = rushS;
  fu.uAberr.value = 0.0006 + rushS * 0.003 + (flash > 1 ? 0.0015 : 0);
  fu.uStreak.value = camState.mode === 'bh' ? 0.45 : 0.1;
  fu.uExposure.value = t < T.tessIn ? 1 - smooth(335.5, 341.5, t) : (t < 352 ? smooth(346, 350, t) : 1.0);
  {
    let gr = 0, gx = 0.5, gy = 0.5, th = 0.6; const gt = fu.uGRt.value;
    if (t < 38.5) { gr = smooth(1, 8, t) * (1 - smooth(30, 38.5, t)) * 0.5; gx = 0.5 + 0.1 * Math.sin(t * 0.2); gy = 0.62 + 0.05 * Math.cos(t * 0.17); th = 0.28; gt.set(1, 0.68, 0.38); }
    else if (t >= 346 && t < 392) { gr = smooth(366, 380, t) * 0.5; th = 1.2; gt.set(0.65, 0.82, 1.0); }
    else if (t >= 392) {
      tmpV.copy(WORLD.protostar).project(camera);
      if (tmpV.z < 1) { gr = smooth(392, 400, t) * 1.1 * (1 - .7 * smooth(404, 414, t)); gx = tmpV.x * 0.5 + 0.5; gy = tmpV.y * 0.5 + 0.5; th = 0.9; gt.set(1, 0.84, 0.6); }
    }
    fu.uGR.value = gr; fu.uGRc.value.set(gx, gy); fu.uGRth.value = th;
  }
  finalPass.render(renderer, null);

  // ---- audio + hud
  const silence = (t > 36.2 && t < 37.8) || (t > 204.4 && t < 205.0) || (t > 345.5 && t < 346.5);
  score.update(t, dt, { bhR: camState.r, rush: rushS, silence });
  hud();
  perf(dt);
}

// ---------------------------------------------------------------- adaptive quality
let acc = 0, n = 0, lastAdj = 0;
function perf(dt) {
  if (!film.started) return;
  acc += dt; n++;
  if (n >= 45) {
    const avg = acc / n; acc = 0; n = 0;
    const t = performance.now();
    if (t - lastAdj > 2500) {
      if (avg > 1 / 36 && scale > 0.5) { scale = Math.max(0.5, scale * 0.88); lastAdj = t; resize(); }
      else if (avg < 1 / 58 && scale < maxScale) { scale = Math.min(maxScale, scale * 1.06); lastAdj = t; resize(); }
    }
  }
}

// ---------------------------------------------------------------- input (no UI chrome: the film simply plays)
const hudEl = document.getElementById('hud');
let hudTimer = 0;
function hud() { if (performance.now() - hudTimer > 2600) hudEl.classList.remove('on'); if (film.real > 9) hudEl.classList.remove('first'); }
function wake() { hudEl.classList.add('on'); hudTimer = performance.now(); }
addEventListener('pointermove', (e) => { mouse.x = e.clientX / innerWidth; mouse.y = e.clientY / innerHeight; wake(); });
addEventListener('wheel', (e) => { film.scrub = clamp(film.scrub + e.deltaY * 0.012, -40, 40); wake(); }, { passive: true });
let drag = null;
addEventListener('pointerdown', (e) => { if (e.target.closest('#hud')) return; drag = { x: e.clientX, t: film.t }; });
addEventListener('pointerup', () => { drag = null; });
addEventListener('pointermove', (e) => { if (drag) { film.t = (drag.t + (e.clientX - drag.x) * 0.12 + T.D) % T.D; } });
const snd = document.getElementById('snd');
snd.addEventListener('click', () => { if (!score.ready) { unlockAudio(); return; } score.setMuted(!score.muted); snd.classList.toggle('off', score.muted); });
addEventListener('keydown', (e) => {
  if (e.code === 'Space') { film.playing = !film.playing; e.preventDefault(); }
  else if (e.code === 'ArrowRight') film.t = (film.t + 10) % T.D;
  else if (e.code === 'ArrowLeft') film.t = (film.t - 10 + T.D) % T.D;
  else if (e.key === 'm') snd.click();
  else if (e.key === 'f') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); }
  else if (e.key === 'l') finalMat.uniforms.uLetter.value = finalMat.uniforms.uLetter.value > 0 ? 0 : 2.39;
  wake();
});
document.addEventListener('visibilitychange', () => { film.playing = !document.hidden; });

// Browsers only allow sound after a gesture: the first click / key / touch / wheel unlocks the score.
let audioTried = false;
function unlockAudio() {
  if (audioTried) return; audioTried = true;
  score.start().then(() => snd.classList.remove('hint')).catch((e) => { audioTried = false; console.warn('audio', e); });
}
for (const ev of ['pointerdown', 'keydown', 'touchend', 'wheel']) addEventListener(ev, unlockAudio, { once: false, passive: true });
snd.classList.add('hint');

// ---------------------------------------------------------------- go: film starts the moment the page loads
if (isMobile) finalMat.uniforms.uLetter.value = 0;
{
  // compile every program in the background so later scenes never hitch
  const vis = [sun, merger.grp, proto].map((o) => o.visible);
  sun.visible = merger.grp.visible = proto.visible = true;
  merger.update(210);
  try { renderer.compileAsync(scene, camera); } catch (e) { /* older drivers: compiled lazily */ }
  [sun, merger.grp, proto].forEach((o, i) => (o.visible = vis[i]));
  for (const ps of [nebPass, plasmaPass, bhPass, tessPass, compPass, streakPass, finalPass]) { try { renderer.compileAsync(ps.scene, ps.cam); } catch (e) {} }
}
film.started = true; film.fadeStart = 0.3;
document.getElementById('cover')?.classList.add('gone');
requestAnimationFrame(frame);
