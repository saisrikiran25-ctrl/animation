import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { U } from './shared.js';

function rand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STAR_TINTS = [
  [0.62, 0.74, 1.0], [0.78, 0.86, 1.0], [1.0, 1.0, 1.0], [1.0, 0.93, 0.8], [1.0, 0.8, 0.55], [1.0, 0.62, 0.42],
];

export function makeSky(tex) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uTint: { value: 1 }, uMap: { value: tex } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform float uTint; uniform sampler2D uMap;
      void main(){
        vec3 d = normalize(vDir);
        vec2 uv = vec2(atan(d.x,-d.z)/6.2831853+.5, asin(clamp(d.y,-1.,1.))/3.1415927+.5);
        vec3 c = texture2D(uMap, uv).rgb;
        c = pow(c, vec3(1.08)) * 1.7;
        gl_FragColor = vec4(c*uTint + vec3(.002,.003,.006),1.);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat);
  m.frustumCulled = false; m.renderOrder = -100;
  return m;
}

export function makeNebulaPlane(tex, o = {}) {
  const S = o.size || 24000, rot = o.rot || 0, off = o.off || [0, 0], gain = o.gain ?? 1.45, seed = o.seed || 0, z = o.z ?? -7000, flip = o.flip ? -1 : 1;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true,
    uniforms: { uMap: { value: tex }, uOp: { value: 0 }, uGain: { value: gain }, uTime: U.uTime },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: NOISE + /* glsl */ `
      varying vec2 vUv; uniform sampler2D uMap; uniform float uOp, uGain, uTime;
      void main(){
        float T = uTime + ${(seed * 37).toFixed(1)};
        vec2 q = (vUv-.5); float cr = cos(${rot.toFixed(3)}), sr = sin(${rot.toFixed(3)});
        q = vec2(q.x*cr-q.y*sr, q.x*sr+q.y*cr); q.x *= ${flip.toFixed(1)};
        vec2 iuv = q*vec2(${(S / 6140).toFixed(4)}, ${(S / 6400).toFixed(4)}) + .5 + vec2(${off[0].toFixed(3)}, ${off[1].toFixed(3)});
        // slow turbulent flow: the gas is advected, not a static picture
        vec2 w1 = vec2(fbm(vec3(iuv*3.2, T*.045)), fbm(vec3(iuv*3.2+9.1, T*.045+4.)))-.5;
        vec2 w2 = vec2(noise(vec3(iuv*11., T*.12)), noise(vec3(iuv*11.+5.3, T*.12+2.)))-.5;
        vec2 fuv = iuv + w1*.05 + w2*.008;
        vec2 cl = clamp(fuv, 0., 1.);
        vec3 sharp = texture2D(uMap, fuv).rgb;
        vec3 haze = textureLod(uMap, cl, 4.5).rgb;
        vec3 far3 = textureLod(uMap, clamp(iuv,0.,1.), 7.).rgb;
        // procedural wisps carry the photo's colours past its borders and in front of it
        float wisp = fbm(vec3(fuv*7.+w1*3., T*.05));
        float fil = pow(1.-abs(noise(vec3(fuv*14.+w1*5., T*.07))*2.-1.), 3.);
        vec3 gas = mix(far3, haze, .6) * (.35 + 2.1*wisp*wisp) * (.55+.7*fil);
        vec2 e = min(iuv, 1.-iuv);
        float inside = smoothstep(0., .12, min(e.x,e.y));
        float lum = dot(sharp, vec3(.33));
        vec3 c = mix(gas, sharp*(.85+.35*wisp) + gas*.35, inside);
        vec3 em = mix(vec3(.06,.34,.46), vec3(1.,.42,.12), smoothstep(.35,.7,fbm(vec3(fuv*3.+9., T*.03))));
        c += em*(pow(wisp,2.2)*1.1 + fil*wisp*.55)*(1.-.55*inside);
        // dust lanes breathe over the whole thing
        c *= .75 + .5*fbm(vec3(fuv*4.+3., T*.03));
        vec2 o = max(abs(iuv-.5)*2.-1., 0.);
        float farF = 1.-smoothstep(.0, 1.6, max(o.x,o.y));
        float n = fbm(vec3(iuv*9., 3.+T*.02));
        float a = smoothstep(0., .3, uOp*1.35 - n*.8) * farF;
        float rim = a*(1.-a)*4.;
        c += vec3(1.,.55,.3)*rim*.22*uOp;
        gl_FragColor = vec4(c*uGain, a);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(S, S), mat);
  m.position.set(0, 0, z); m.renderOrder = 1; m.frustumCulled = false; m.visible = false;
  return m;
}

export function makeStars(count, pix) {
  const r = rand(1337);
  const pos = new Float32Array(count * 3), mag = new Float32Array(count), col = new Float32Array(count * 3);
  const gn = new THREE.Vector3(0.32, 0.82, 0.47).normalize();
  const tmp = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    let ok = false;
    while (!ok) {
      tmp.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
      const l = tmp.length(); if (l > 1 || l < 0.01) continue;
      tmp.divideScalar(l);
      const lat = tmp.dot(gn);
      const p = 0.08 + Math.exp(-lat * lat * 14) * 1.2;
      ok = r() < p / 1.28;
    }
    pos.set([tmp.x * 50000, tmp.y * 50000, tmp.z * 50000], i * 3);
    const b = Math.pow(r(), 10);
    mag[i] = 0.07 + b * 3.0;
    const t = STAR_TINTS[Math.floor(Math.pow(r(), 0.9) * STAR_TINTS.length)];
    const k = 0.75 + r() * 0.25;
    col.set([t[0] * k, t[1] * k, t[2] * k], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { uPix: { value: pix } },
    vertexShader: /* glsl */ `
      attribute float aMag; attribute vec3 aCol; uniform float uPix; varying vec3 vCol; varying float vA;
      void main(){
        vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww;
        float s = clamp(.55+aMag*.22, 1., 2.3)*uPix;
        gl_PointSize = s;
        float cover = min(1., (.8+aMag*.55)*(.8+aMag*.55));
        vCol = aCol*aMag; vA = 1.;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vA;
      void main(){
        float d = length(gl_PointCoord-.5)*2.;
        float a = clamp(1.-d,0.,1.); a*=a;
        gl_FragColor = vec4(vCol*a*.85, 1.);
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false; pts.renderOrder = -90;
  return pts;
}

// JWST-style diffraction-spike stars (screen-space billboards)
export function makeSpikeStars(count = 22) {
  const r = rand(4242);
  const base = new THREE.PlaneGeometry(2, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.attributes.position = base.attributes.position; g.attributes.uv = base.attributes.uv;
  const dir = new Float32Array(count * 3), size = new Float32Array(count), col = new Float32Array(count * 3);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    tmp.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
    while (tmp.lengthSq() > 1 || tmp.lengthSq() < 0.01) tmp.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
    tmp.normalize();
    dir.set([tmp.x, tmp.y, tmp.z], i * 3);
    size[i] = 0.25 + Math.pow(r(), 3) * 0.5;
    const t = STAR_TINTS[Math.floor(r() * STAR_TINTS.length)];
    col.set(t, i * 3);
  }
  g.setAttribute('aDir', new THREE.InstancedBufferAttribute(dir, 3));
  g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 1));
  g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { uAspect: { value: 1 }, uAmt: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aDir; attribute float aSize; attribute vec3 aCol;
      uniform float uAspect; varying vec2 vP; varying vec3 vCol; varying float vS;
      void main(){
        vec4 c = projectionMatrix*vec4(mat3(viewMatrix)*aDir*40000.,1.);
        vP = position.xy; vCol = aCol; vS = aSize;
        float h = aSize*.36;
        gl_Position = vec4(c.xy/c.w + vec2(position.x*h/uAspect, position.y*h), c.z/c.w*.0+.9999, 1.);
        if(c.w<=0.) gl_Position = vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying vec3 vCol; varying float vS; uniform float uAmt;
      float spike(vec2 p, float ang, float len, float w){
        float c=cos(ang), s=sin(ang);
        vec2 q = vec2(c*p.x+s*p.y, -s*p.x+c*p.y);
        return exp(-abs(q.y)*w)/(1.+abs(q.x)*len);
      }
      void main(){
        vec2 p = vP; float r = length(p);
        if (r>1.) discard;
        float core = exp(-r*38.)*1.5;
        float v = 0.;
        for(int i=0;i<3;i++){ float a = 1.5708 + float(i)*1.0472; v += spike(p,a,15.,170.); }
        v += .35*spike(p,0.,22.,200.);
        float fade = smoothstep(1.,.2,r);
        vec3 c = vCol*(core + v*.5*fade)*vS*uAmt*.55;
        gl_FragColor = vec4(c,1.);
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false; mesh.renderOrder = -80;
  return mesh;
}

// Drifting motes that give a sense of speed in empty space
export function makeDust(count = 5000, box = 900) {
  const r = rand(99);
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) pos[i] = r();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uBox: { value: box }, uCam: U.uCam, uAmt: { value: 1 }, uPix: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uBox; uniform vec3 uCam; uniform float uPix; varying float vA;
      void main(){
        vec3 p = position*uBox;
        vec3 w = mod(p - uCam, uBox) - uBox*.5;
        vec3 wp = uCam + w;
        vec4 mv = viewMatrix*vec4(wp,1.);
        gl_Position = projectionMatrix*mv;
        float d = -mv.z;
        vA = smoothstep(uBox*.5, uBox*.15, length(w)) * smoothstep(1.,12.,d);
        gl_PointSize = clamp(260./max(d,1.),1.,5.)*uPix;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; uniform float uAmt;
      void main(){ float d=length(gl_PointCoord-.5)*2.; float a=clamp(1.-d,0.,1.); gl_FragColor=vec4(vec3(.75,.85,1.)*a*a*vA*.22*uAmt,1.); }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false; pts.renderOrder = 5;
  return pts;
}
