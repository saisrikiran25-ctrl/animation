import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { U, WORLD } from './shared.js';

// ---------- STAR (sun / merger stars) ----------
const starVS = /* glsl */ `
  uniform float uTide; varying vec3 vObj; varying vec3 vN; varying vec3 vView;
  void main(){
    vec3 p = position; vec3 n = normalize(position);
    float tz = max(n.z,0.);
    p.z *= 1. + uTide*tz*tz*1.1;
    p.xy *= 1. - uTide*.25*tz;
    vObj = n;
    vec4 mv = modelViewMatrix*vec4(p,1.);
    vN = normalize(normalMatrix*n);
    vView = -mv.xyz;
    gl_Position = projectionMatrix*mv;
  }`;
const starFS = NOISE + /* glsl */ `
  uniform float uTime; uniform vec3 uHot; uniform vec3 uCool; uniform float uInt; uniform float uSeed;
  varying vec3 vObj; varying vec3 vN; varying vec3 vView;
  void main(){
    vec3 n = normalize(vObj);
    float mu = clamp(dot(normalize(vN), normalize(vView)),0.,1.);
    float t = uTime*.04;
    float g1 = fbm(n*9.+vec3(0.,t,uSeed));
    float g2 = fbm(n*34.+vec3(t*2.,0.,uSeed*2.)+g1*1.5);
    float gr = 1.-abs(noise(n*70.+vec3(0.,t*4.,uSeed))*2.-1.);         // fine granulation
    float lanes = pow(1.-noise(n*40.+g2*2.+uSeed),3.);                  // dark inter-granular lanes
    float heat = clamp(.52 + (g1-.5)*.7 + (g2-.5)*.55 + (gr-.5)*.22 - lanes*.18, 0., 1.);
    float spots = smoothstep(.34,.2,fbm3(n*3.6+uSeed*3.));
    heat *= 1.-spots*.6;
    vec3 col = mix(uCool, uHot, smoothstep(.15,.9,heat));
    float ld = .22+.78*pow(mu,.5);
    col *= mix(vec3(1.,.62,.42), vec3(1.), pow(mu,.6));              // limb reddening
    col *= ld*uInt;
    gl_FragColor = vec4(col,1.);
  }`;
export function makeStarMesh(R, hot, cool, intensity, seed = 0) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uHot: { value: new THREE.Color(...hot) }, uCool: { value: new THREE.Color(...cool) }, uInt: { value: intensity }, uSeed: { value: seed }, uTide: { value: 0 } },
    vertexShader: starVS, fragmentShader: starFS,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), mat);
  return m;
}

// Billboard glow (corona, flares)
export function makeGlow(size, color, kind = 0) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uSize: { value: size }, uCol: { value: new THREE.Color(...color) }, uTime: U.uTime, uAmt: { value: 1 }, uKind: { value: kind } },
    vertexShader: /* glsl */ `
      uniform float uSize; varying vec2 vP;
      void main(){ vP = position.xy; vec4 c = modelViewMatrix*vec4(0.,0.,0.,1.); c.xy += position.xy*uSize; gl_Position = projectionMatrix*c; }`,
    fragmentShader: NOISE + /* glsl */ `
      varying vec2 vP; uniform vec3 uCol; uniform float uTime; uniform float uAmt; uniform float uKind;
      void main(){
        float r = length(vP);
        if(r>1.) discard;
        float a = atan(vP.y,vP.x);
        float core = 0.;
        if(uKind<.5){
          // corona: sharp near the limb, long streamers
          float rr = max(r*8.,1.);
          float sg = fbm(vec3(cos(a)*2.2, sin(a)*2.2, uTime*.02 + rr*.1));
          core = .22*exp(-(rr-1.)*1.9)/(.5+rr*.5) * (.75+.5*sg);
          core *= smoothstep(1.,.55,r);
        } else if(uKind>1.5){
          float ax = abs(vP.x), ay = abs(vP.y);
          core = exp(-r*38.)*2.2 + exp(-r*9.)*.35;
          core += (exp(-ax*90.)*exp(-ay*3.2) + exp(-ay*90.)*exp(-ax*3.2))*.9;
          vec2 d2 = vec2(vP.x+vP.y, vP.x-vP.y)*.7071; core += (exp(-abs(d2.x)*120.)*exp(-abs(d2.y)*5.) + exp(-abs(d2.y)*120.)*exp(-abs(d2.x)*5.))*.35;
          core *= smoothstep(1.,.6,r);
        } else {
          core = exp(-r*7.) + .25*exp(-r*2.2);
          core *= smoothstep(1.,.5,r);
        }
        gl_FragColor = vec4(uCol*core*uAmt,1.);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  m.frustumCulled = false; m.renderOrder = 2;
  return m;
}

// ---------- SUN GROUP (also hosts prominences) ----------
export function makeSun() {
  const g = new THREE.Group();
  const sdo = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'img/sunhmi.jpg'); sdo.colorSpace = THREE.NoColorSpace; sdo.anisotropy = 8;
  const star = new THREE.Mesh(new THREE.SphereGeometry(WORLD.sunR, 96, 64), new THREE.ShaderMaterial({
    uniforms: { uMap: { value: sdo }, uTime: U.uTime },
    vertexShader: `varying vec3 vObj; varying vec3 vNv; varying vec3 vView; void main(){ vObj = normalize(position); vNv = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vView = -mv.xyz; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: NOISE + /* glsl */ `
      uniform sampler2D uMap; uniform float uTime; varying vec3 vObj; varying vec3 vNv; varying vec3 vView;
      void main(){
        vec3 nv = normalize(vNv);
        float mu = clamp(dot(nv, normalize(vView)),0.,1.);
        vec2 uv = vec2(.481,.479) + nv.xy*.472;
        float lum = .3 + .45*pow(mu,.6);   // analytic limb darkening, no sunspots
        // fine granulation (visible only up close)
        float gr = fbm(vObj*48.+vec3(0.,uTime*.03,0.));
        float cell = 1.-abs(noise(vObj*95.+gr*1.5+uTime*.04)*2.-1.);
        float gr2 = noise(vObj*210.+uTime*.06);
        lum *= .78 + .34*gr + .22*cell + .1*(gr2-.5);
        vec3 col = vec3(1.,.74,.40)*pow(lum,1.8)*3.3;
        col *= mix(vec3(1.,.5,.22), vec3(1.), pow(mu,.4));
        gl_FragColor = vec4(col,1.);
      }`,
  }));
  g.add(star);
  const corona = makeGlow(WORLD.sunR * 9, [1.0, 0.86, 0.62], 0); corona.material.uniforms.uAmt.value = .3; g.add(corona);
  const glare = makeGlow(WORLD.sunR * 16, [1.0, 0.78, 0.5], 1); glare.material.uniforms.uAmt.value = .025; g.add(glare);
  // prominences: glowing arcs of plasma
  const arcs = [];
  const N = 4, P = 700;
  for (let k = 0; k < N; k++) {
    const pos = new Float32Array(P * 3), seed = new Float32Array(P);
    for (let i = 0; i < P; i++) { seed[i] = Math.random(); pos[i * 3] = i / P; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: U.uTime, uR: { value: WORLD.sunR }, uK: { value: k }, uAmt: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uTime; uniform float uR; uniform float uK; varying float vA;
        float h(float x){return fract(sin(x*127.1+uK*311.7)*43758.5453);}
        void main(){
          float s = position.x; // 0..1 along arc
          float az = h(1.)*6.283 + uK*1.7, el = (h(2.)-.5)*1.4;
          vec3 base = vec3(cos(az)*cos(el), sin(el), sin(az)*cos(el));
          vec3 tang = normalize(cross(base, vec3(0.,1.,.2)));
          float span = .22 + .16*h(3.);
          float life = .5+.5*sin(uTime*.12+uK*2.1);
          float ang = (s-.5)*span*2.;
          float height = sin(s*3.14159)*(.18+.22*h(4.))*(.4+.6*life);
          vec3 d = normalize(base*cos(ang)+tang*sin(ang));
          float jitter = (aSeed-.5)*.012;
          vec3 p = d*uR*(1.-.02+height+jitter) + cross(d,tang)*(aSeed-.5)*uR*.01;
          vA = sin(s*3.14159)*(.3+.7*life)*(.6+.4*aSeed);
          gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
          gl_PointSize = 2.5 + aSeed*3.;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; uniform float uAmt;
        void main(){ float d=length(gl_PointCoord-.5)*2.; float a=clamp(1.-d,0.,1.); gl_FragColor=vec4(vec3(1.,.38,.1)*a*a*vA*.9*uAmt,1.); }`,
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.visible = false; arcs.push(pts);
  }
  g.userData = { star, corona, arcs };
  return g;
}

// ---------- PLANETS ----------
const planetVS = /* glsl */ `
  varying vec3 vObj; varying vec3 vWorld; varying vec3 vN;
  void main(){ vObj = normalize(position); vec4 w = modelMatrix*vec4(position,1.); vWorld = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`;

const RING_FN = /* glsl */ `
  float ringDensity(float u){ // u: 0 inner .. 1 outer
    float d = smoothstep(0.,.04,u)*smoothstep(1.,.93,u);
    d *= .55+.45*sin(u*70.+sin(u*13.)*2.);
    d *= .6+.4*noise2(vec2(u*160.,3.));
    d *= 1.-smoothstep(.015,.0,abs(u-.56))*.95;   // Cassini-like gap
    d *= .35+.65*smoothstep(.0,.25,u);
    return clamp(d*1.15,0.,1.);
  }`;

function lightUniforms() { return { uPlanetPos: { value: new THREE.Vector3() }, uR: { value: 1 } }; }

export function makeRocky(R, pos, c1, c2, seed) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uC1: { value: new THREE.Color(...c1) }, uC2: { value: new THREE.Color(...c2) }, uSeed: { value: seed } },
    vertexShader: planetVS,
    fragmentShader: NOISE + /* glsl */ `
      varying vec3 vObj; varying vec3 vWorld; varying vec3 vN; uniform vec3 uC1; uniform vec3 uC2; uniform float uSeed;
      float craterH(vec3 p, out float rim){
        float h = 0.; rim = 0.; vec3 ip = floor(p);
        for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) for(int k=-1;k<=1;k++){
          vec3 c = ip+vec3(float(i),float(j),float(k));
          vec3 r = vec3(hash31(c+uSeed), hash31(c+17.3+uSeed), hash31(c+41.7+uSeed));
          vec3 ctr = c+.2+.6*r; float rad = .16+.3*hash31(c+9.1);
          float d = length(p-ctr)/rad;
          if(d<1.) h -= (1.-d*d)*rad*.9; 
          float rm = exp(-pow((d-1.)*4.,2.))*rad; h += .3*rm; rim += rm;
        }
        return h;
      }
      void main(){
        vec3 L = normalize(-vWorld); vec3 V = normalize(cameraPosition - vWorld);
        vec3 n = normalize(vObj);
        float r1, r2, r3;
        float h = craterH(n*3., r1)*.55 + craterH(n*9., r2)*.3; r3 = 0.;
        float base = fbm(n*4.+uSeed);
        float rays = fbm(n*26.+uSeed*3.);
        vec3 alb = mix(uC1,uC2,base)*(.8+.35*rays);
        alb *= 1. + (r1+r2*.7+r3*.4)*.35;         // bright ejecta rims
        alb *= 1. + h*.5;                          // dark crater floors
        vec3 dpdx = dFdx(vWorld), dpdy = dFdy(vWorld);
        float dhx = dFdx(h), dhy = dFdy(h);
        vec3 r1v = cross(dpdy, vN), r2v = cross(vN, dpdx);
        float det = dot(dpdx, r1v);
        vec3 grad = sign(det)*(dhx*r1v + dhy*r2v);
        vec3 N = normalize(abs(det)*normalize(vN) - grad*R_BUMP);
        float nl = dot(N,L);
        float day = smoothstep(-.02,.2,nl)*max(nl,.0);
        vec3 col = alb*day*1.7 + alb*.008;
        gl_FragColor = vec4(col,1.);
      }`.replace('R_BUMP', (R * 0.07).toFixed(2)),
  });
  mat.extensions = { derivatives: true };
  const m = new THREE.Mesh(new THREE.SphereGeometry(R, 128, 96), mat);
  m.position.copy(pos);
  return m;
}
const earthTex = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'img/earth.jpg'); earthTex.colorSpace = THREE.SRGBColorSpace; earthTex.anisotropy = 8;
export function makeOcean(R, pos) {
  const g = new THREE.Group(); g.position.copy(pos);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uEarth: { value: earthTex } },
    vertexShader: planetVS,
    fragmentShader: NOISE + /* glsl */ `
      varying vec3 vObj; varying vec3 vWorld; varying vec3 vN; uniform float uTime; uniform sampler2D uEarth;
      void main(){
        vec3 L = normalize(-vWorld); vec3 V = normalize(cameraPosition - vWorld);
        vec3 n = normalize(vObj);
        vec2 euv = vec2(atan(n.x,n.z)/6.2831853+.5, asin(clamp(n.y,-1.,1.))/3.1415927+.5);
        vec3 tx = texture2D(uEarth, euv).rgb;
        float oc = smoothstep(.02,.12, tx.b - max(tx.r,tx.g)*1.15);
        float isLand = 1.-oc; float poles = 0.;
        vec3 alb = mix(tx, vec3(dot(tx,vec3(.3,.5,.2))), .12);
        // thin, sheared cloud decks
        float cw = fbm(n*vec3(2.,5.,2.)+vec3(uTime*.002,0.,0.));
        float cl = smoothstep(.52,.9, fbm(n*vec3(3.5,11.,3.5)+cw*1.6+vec3(uTime*.003,0.,uTime*.002)))*.85;
        vec3 N = normalize(vN);
        float nl = dot(N,L);
        float day = smoothstep(-.04,.28,nl);
        vec3 H = normalize(L+V);
        float spec = pow(max(dot(N,H),0.),140.)*(1.-isLand)*(1.-poles)*(1.-cl);
        vec3 col = mix(alb, vec3(.92,.94,.98), cl)*max(nl,0.)*day*1.35;
        col += spec*vec3(1.,.92,.8)*1.6;
        float night = smoothstep(.08,-.18,nl);
        float city = step(.84, noise(n*90.))*isLand*(.4+fbm(n*25.))*(1.-cl*.8)*(1.-poles);
        col += vec3(1.,.7,.38)*city*night*.9;
        col += vec3(1.,.5,.25)*exp(-pow(nl/.1,2.))*.04;
        float fr = pow(1.-max(dot(N,V),0.),3.2);
        col += vec3(.2,.4,.85)*fr*smoothstep(-.35,.45,nl)*.7;
        gl_FragColor = vec4(col+vec3(.001,.002,.004),1.);
      }`,
  });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(R, 128, 96), mat));
  const atm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
    vertexShader: planetVS,
    fragmentShader: /* glsl */ `
      varying vec3 vObj; varying vec3 vWorld; varying vec3 vN;
      void main(){
        vec3 L = normalize(-vWorld); vec3 V = normalize(cameraPosition - vWorld);
        float fr = pow(max(dot(normalize(-vN),V),0.),2.2);
        float lit = smoothstep(-.5,.6,dot(normalize(vWorld - ${'vec3(0.)'}), vec3(0.))+1.0);
        float sun = smoothstep(-.35,.55,dot(normalize(vObj),L));
        gl_FragColor = vec4(vec3(.22,.5,1.)*fr*sun*1.6,1.);
      }`,
  });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.055, 96, 64), atm));
  return g;
}

const _tl = new THREE.TextureLoader();
const _tex = (u) => { const t = _tl.load(u); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
export function makeGasGiant(R, pos, tilt, o = {}) {
  const g = new THREE.Group(); g.position.copy(pos);
  const inner = 1.38, outer = 2.55;
  const normal = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(tilt.x, 0, tilt.z));
  const common = { uPlanetPos: { value: pos.clone() }, uRingN: { value: normal }, uR: { value: R }, uIn: { value: inner }, uOut: { value: o.rings === false ? 0 : outer } };
  const cc = (c, d) => new THREE.Color(...(c || d));
  const pu = { uMap: { value: o.map ? _tex(o.map) : null }, uUseMap: { value: o.map ? 1 : 0 }, uCA: { value: cc(o.cA, [.86,.72,.52]) }, uCB: { value: cc(o.cB, [.55,.34,.2]) }, uCC: { value: cc(o.cC, [.95,.88,.74]) }, uBand: { value: o.band ?? 1 }, uFrC: { value: cc(o.fr, [.7,.55,.4]) }, uFrA: { value: o.frA ?? .35 } };
  const planet = new THREE.Mesh(new THREE.SphereGeometry(R, 128, 96), new THREE.ShaderMaterial({
    uniforms: { ...common, ...pu, uTime: U.uTime },
    vertexShader: planetVS,
    fragmentShader: NOISE + RING_FN + /* glsl */ `
      varying vec3 vObj; varying vec3 vWorld; varying vec3 vN;
      uniform sampler2D uMap; uniform float uUseMap; uniform vec3 uCA, uCB, uCC, uFrC; uniform float uBand, uFrA;
      uniform vec3 uPlanetPos; uniform vec3 uRingN; uniform float uR; uniform float uIn; uniform float uOut; uniform float uTime;
      void main(){
        vec3 L = normalize(-vWorld); vec3 V = normalize(cameraPosition - vWorld);
        vec3 n = normalize(vObj);
        float lat = n.y;
        float warp = fbm(vec3(n.x*2.5,lat*6.,n.z*2.5)+uTime*.002)*2.2;
        float b = sin(lat*17.+warp*2.6)*.5+.5;
        float b2 = fbm(vec3(n.x*3.+uTime*.003, lat*30.+warp*3., n.z*3.));
        b = .5+(b-.5)*uBand;
        vec3 alb = mix(uCB, uCA, b); alb = mix(alb, uCC, smoothstep(.55,.9,b2)*.6*uBand); alb *= 1.-uBand*.25+uBand*.4*b2;
        if(uBand<.2 && uUseMap<.5){ float sk=fbm(vec3(n.x*1.6+uTime*.006,lat*8.+warp,n.z*1.6)); float sk2=fbm(vec3(n.x*4.,lat*3.+warp*.7,n.z*4.-uTime*.004)); alb *= .9+.2*sk; alb = mix(alb, alb*vec3(.93,.9,.97), smoothstep(.55,.8,sk2)*.5); }
        if(uUseMap>.5){ alb = texture2D(uMap, vec2(atan(n.x,n.z)/6.2831853+.5, asin(clamp(n.y,-1.,1.))/3.1415927+.5)).rgb; }
        vec3 N = normalize(vN);
        float nl = dot(N,L);
        float day = smoothstep(-.05,.35,nl)*max(nl,0.);
        // ring shadow on planet
        float sh = 1.;
        float dn = dot(L,uRingN);
        if(abs(dn)>.001){
          float t = dot(uPlanetPos-vWorld,uRingN)/dn;
          if(t>0.){
            vec3 H = vWorld + L*t; float rr = length(H-uPlanetPos)/uR;
            if(rr>uIn && rr<uOut) sh = 1.-ringDensity((rr-uIn)/(uOut-uIn))*.92;
          }
        }
        vec3 col = alb*day*sh*1.6 + alb*.01;
        float fr = pow(1.-max(dot(N,V),0.),3.5);
        col += uFrC*fr*smoothstep(-.3,.6,nl)*uFrA;
        gl_FragColor = vec4(col,1.);
      }`,
  }));
  g.add(planet);
  const ringGeo = new THREE.RingGeometry(R * inner, R * outer, 256, 1);
  const ring = new THREE.Mesh(ringGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...common },
    vertexShader: /* glsl */ `varying vec3 vObj; varying vec3 vWorld; void main(){ vObj = position; vec4 w = modelMatrix*vec4(position,1.); vWorld=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: NOISE + RING_FN + /* glsl */ `
      varying vec3 vObj; varying vec3 vWorld;
      uniform vec3 uPlanetPos; uniform vec3 uRingN; uniform float uR; uniform float uIn; uniform float uOut;
      void main(){
        float rr = length(vObj.xy)/uR; float u = (rr-uIn)/(uOut-uIn);
        float d = ringDensity(u);
        vec3 L = normalize(-vWorld); vec3 V = normalize(cameraPosition - vWorld);
        // planet shadow on the ring
        vec3 oc = vWorld - uPlanetPos; float bq = dot(oc,L); float cq = dot(oc,oc)-uR*uR;
        float sh = 1.; float disc = bq*bq-cq;
        if(disc>0. && (-bq - sqrt(disc))>0.) sh = 0.04; else if(disc>0. && (-bq+sqrt(disc))>0.) sh = .04;
        float back = pow(clamp(dot(L,-V),0.,1.),3.);
        float side = abs(dot(L,uRingN)); // lit face brightness
        vec3 base = mix(vec3(.62,.5,.36), vec3(.9,.8,.62), noise2(vec2(u*90.,1.)));
        vec3 col = base*(1.6*side+.15)*sh + vec3(1.,.85,.6)*back*1.6*d*sh;
        float a = d*.92;
        gl_FragColor = vec4(col,a);
      }`,
  }));
  ring.rotation.x = -Math.PI / 2;
  const holder = new THREE.Group(); holder.add(ring); holder.rotation.set(tilt.x, 0, tilt.z);
  g.add(holder);
  return g;
}
