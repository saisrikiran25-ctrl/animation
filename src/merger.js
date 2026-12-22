import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { U, WORLD, smooth, clamp } from './shared.js';
import { makeStarMesh, makeGlow } from './bodies.js';

const TC = 205;           // coalescence
const X0 = 40, D0 = 720;  // inspiral law: d = D0 * (x/X0)^0.35
const RA = 60, RB = 45;

function mulberry(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function streamPoints(count, kind) {
  const r = mulberry(kind + 7);
  const s = new Float32Array(count), sd = new Float32Array(count), pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { s[i] = r(); sd[i] = r(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: U.uTime, uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uPhase: { value: 0 }, uD: { value: 700 }, uAmt: { value: 0 }, uKind: { value: kind }, uPix: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aS; attribute float aSeed; uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uPhase; uniform float uD; uniform float uAmt; uniform float uKind; uniform float uPix;
      varying float vA; varying vec3 vC;
      void main(){
        vec3 p; float a;
        if(uKind<.5){
          float s = fract(aS + uTime*(.05+.07*aSeed));
          vec3 dir = normalize(uA-uB);
          vec3 up = vec3(0.,1.,0.);
          vec3 perp = normalize(cross(dir,up));
          vec3 p0 = uB + dir*45.;
          vec3 p3 = uA - dir*55.;
          vec3 p1 = p0 + dir*uD*.28 + perp*uD*.16;
          vec3 p2 = p3 - dir*uD*.14 + perp*uD*.30;
          float u = s, v = 1.-s;
          p = v*v*v*p0 + 3.*v*v*u*p1 + 3.*v*u*u*p2 + u*u*u*p3;
          float spread = (6.+30.*sin(u*3.14159))*(aSeed-.5)*2.;
          p += perp*spread*(fract(aSeed*13.)-.5)*2. + up*spread*(fract(aSeed*7.)-.5)*1.4;
          a = sin(u*3.14159)*uAmt;
          vC = mix(vec3(1.,.5,.2), vec3(.7,.85,1.), u);
        } else {
          float s = fract(aS + uTime*.02*(.4+aSeed));
          float arm = step(.5,aSeed)*3.14159;
          float rad = (.35+2.6*s)*uD;
          float ang = uPhase - s*5.5 + arm + (aSeed-.5)*.5;
          p = vec3(cos(ang)*rad, (fract(aSeed*17.)-.5)*uD*.08*s, sin(ang)*rad);
          a = (1.-s)*smoothstep(0.,.2,s)*uAmt;
          vC = mix(vec3(.6,.8,1.), vec3(1.,.55,.25), s);
        }
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
        vA = a;
        gl_PointSize = (2.2+aSeed*3.2)*uPix;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; varying vec3 vC;
      void main(){ float d=length(gl_PointCoord-.5)*2.; float a=clamp(1.-d,0.,1.); a*=a; gl_FragColor=vec4(vC*a*vA*1.7,1.); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false;
  return pts;
}

export function makeMerger() {
  const grp = new THREE.Group(); grp.position.copy(WORLD.merger);
  const A = makeStarMesh(RA, [0.72, 0.88, 1.0], [0.15, 0.4, 1.0], 0.95, 3.0);
  const B = makeStarMesh(RB, [1.0, 0.7, 0.35], [0.9, 0.18, 0.04], 1.1, 7.0);
  const gA = makeGlow(RA * 7, [0.45, 0.65, 1.0], 1);
  const gB = makeGlow(RB * 7, [1.0, 0.5, 0.2], 1);
  A.add(gA); B.add(gB); // note: glow uses its own billboard
  grp.add(A, B);
  const stream = streamPoints(14000, 0), tails = streamPoints(16000, 1);
  grp.add(stream, tails);

  // ---- kilonova ----
  const shellMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: U.uTime, uAge: { value: 0 }, uInt: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vP; varying vec3 vV; void main(){ vP = normalize(position); vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: NOISE + /* glsl */ `
      varying vec3 vN; varying vec3 vP; varying vec3 vV; uniform float uAge; uniform float uInt; uniform float uTime;
      void main(){
        float e = abs(dot(normalize(vN),normalize(vV)));
        float rim = pow(1.-e,1.6);
        float n = fbm(vP*5.+vec3(uAge*.08,0.,0.));
        float n2 = fbm(vP*14.+n*3.);
        float fil = pow(1.-abs(noise(vP*9.+n*2.5+uAge*.05)*2.-1.), 3.);
        float body = (.02+1.7*pow(n,2.4))*(.3+1.3*fil)*(.5+.8*n2);
        vec3 inner = vec3(.45,.55,1.), outer = vec3(1.,.62,.2);
        vec3 c = mix(inner, outer, smoothstep(0.,16.,uAge)+ (n-.5)*.4);
        c = mix(c, vec3(1.), exp(-uAge*.7)*.8);
        float a = (rim*.55+.3)*body;
        gl_FragColor = vec4(c*a*uInt,1.);
      }`,
  });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), shellMat); shell.frustumCulled = false; shell.visible = false;
  const shell2 = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), shellMat); shell2.frustumCulled = false; shell2.visible = false;
  grp.add(shell, shell2);

  const ringMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uAge: { value: 0 }, uInt: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: NOISE + /* glsl */ `
      varying vec2 vP; uniform float uAge; uniform float uInt;
      void main(){
        float r = length(vP); float ang = atan(vP.y,vP.x);
        float prof = smoothstep(.86,.975,r)*smoothstep(1.,.975,r) + .25*smoothstep(.6,.97,r)*smoothstep(1.,.9,r);
        float n = fbm(vec3(cos(ang)*3.,sin(ang)*3.,uAge*.15));
        vec3 c = mix(vec3(1.,.9,.75), vec3(1.,.5,.2), smoothstep(0.,12.,uAge));
        gl_FragColor = vec4(c*prof*(.35+1.3*n)*uInt,1.);
      }`,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(.55, 1, 192, 1), ringMat); ring.rotation.x = -Math.PI / 2; ring.frustumCulled = false; ring.visible = false;
  grp.add(ring);

  const jetMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: U.uTime, uInt: { value: 0 }, uAge: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: NOISE + /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uInt; uniform float uTime; uniform float uAge;
      void main(){
        float along = vUv.y; // 0 base .. 1 tip (geometry translated so y in 0..1)
        float e = abs(dot(normalize(vN),normalize(vV)));
        float core = pow(e,1.5);
        float st = noise(vec3(vUv.x*14., along*5.-uTime*3., 1.));
        float a = core*(1.-along)*(.5+.8*st);
        vec3 c = mix(vec3(.55,.75,1.), vec3(1.), pow(1.-along,6.));
        gl_FragColor = vec4(c*a*uInt*3.,1.);
      }`,
  });
  const jetGeo = new THREE.CylinderGeometry(.03, .5, 1, 32, 1, true); jetGeo.translate(0, 0.5, 0);
  const jetUp = new THREE.Mesh(jetGeo, jetMat), jetDn = new THREE.Mesh(jetGeo, jetMat);
  jetDn.rotation.x = Math.PI;
  jetUp.frustumCulled = jetDn.frustumCulled = false; jetUp.visible = jetDn.visible = false;
  grp.add(jetUp, jetDn);

  // debris sparkles (r-process "gold")
  const NS = 9000, r = mulberry(5);
  const dir = new Float32Array(NS * 3), sp = new Float32Array(NS), pos = new Float32Array(NS * 3);
  for (let i = 0; i < NS; i++) {
    let x = r() * 2 - 1, y = (r() * 2 - 1) * (r() < .65 ? .45 : 1), z = r() * 2 - 1;
    const l = Math.hypot(x, y, z) || 1; dir.set([x / l, y / l, z / l], i * 3); sp[i] = 60 + r() * 130;
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dg.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
  dg.setAttribute('aSp', new THREE.BufferAttribute(sp, 1));
  const debrisMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uAge: { value: 0 }, uInt: { value: 0 }, uTime: U.uTime, uPix: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aDir; attribute float aSp; uniform float uAge; uniform float uTime; uniform float uPix; varying float vS; varying float vT;
      void main(){
        vec3 p = aDir*aSp*uAge + aDir*60.;
        vec4 mv = modelViewMatrix*vec4(p,1.);
        gl_Position = projectionMatrix*mv;
        vS = (aSp-60.)/130.;
        vT = .5+.5*sin(uTime*3.+aSp*7.);
        gl_PointSize = clamp((2.5+vS*3.)*uPix*(500./max(-mv.z,50.))*.6,1.,7.);
      }`,
    fragmentShader: /* glsl */ `
      varying float vS; varying float vT; uniform float uInt;
      void main(){ float d=length(gl_PointCoord-.5)*2.; float a=clamp(1.-d,0.,1.); a*=a;
        vec3 c = mix(vec3(1.,.62,.2), vec3(.7,.85,1.), vS);
        gl_FragColor = vec4(c*a*uInt*(.5+vT),1.); }`,
  });
  const debris = new THREE.Points(dg, debrisMat); debris.frustumCulled = false; debris.visible = false;
  grp.add(debris);

  const flash = makeGlow(1, [1, 0.92, 0.8], 1); flash.visible = false; grp.add(flash);
  const remnant = makeGlow(1, [0.85, 0.92, 1.0], 1); remnant.visible = false; grp.add(remnant);

  // remnant collapse: the glowing core streaks from the blast site into the black hole
  const cGlow = makeGlow(1, [1, .8, .55], 1), cSpike = makeGlow(1, [.8, .9, 1], 2), cTrail = makeGlow(1, [1, .55, .25], 1);
  cGlow.visible = cSpike.visible = cTrail.visible = false; grp.add(cGlow, cSpike, cTrail);
  const toBH = WORLD.bh.clone().sub(WORLD.merger);

  const st = { grp, A, B, gA, gB, flashAmt: 0, far: 1, gwAmp: 0, gwPhase: 0, pos: new THREE.Vector3() };

  const orb = (t) => {
    const x = Math.max(TC - t, 0.0001), xc = Math.min(x, X0);
    let d = D0 * Math.pow(xc / X0, 0.35);
    const B_ = 0.5 * Math.pow(X0, 0.525);
    const phase = (B_ / 0.475) * (Math.pow(X0, 0.475) - Math.pow(xc, 0.475)) * 0.8;
    return { d, phase };
  };

  st.update = (t) => {
    const R = RA + RB;
    const o = orb(t);
    const merged = o.d <= R * 0.95 || t >= TC - 0.18;
    const tm = TC - 0.18;
    const age = Math.max(0, t - tm);
    const showStars = !merged && t > 100;
    A.visible = B.visible = showStars;
    stream.visible = tails.visible = showStars && t > 140;
    if (showStars) {
      const mA = 1.2, mB = .9;
      const rA = o.d * mB / (mA + mB), rB = o.d * mA / (mA + mB);
      const c = Math.cos(o.phase), s = Math.sin(o.phase);
      A.position.set(-c * rA, 0, -s * rA); B.position.set(c * rB, 0, s * rB);
      A.lookAt(B.position.clone().add(grp.position).sub(grp.position));
      // lookAt in parent space needs world; emulate manually
      A.rotation.set(0, Math.atan2(B.position.x - A.position.x, B.position.z - A.position.z), 0);
      B.rotation.set(0, Math.atan2(A.position.x - B.position.x, A.position.z - B.position.z), 0);
      const tide = clamp(Math.pow(R / o.d, 2.2) * 0.42, 0, 0.95);
      A.material.uniforms.uTide.value = tide * 0.9; B.material.uniforms.uTide.value = tide;
      for (const p of [stream, tails]) {
        const u = p.material.uniforms; u.uA.value.copy(A.position); u.uB.value.copy(B.position); u.uD.value = o.d; u.uPhase.value = o.phase;
      }
      stream.material.uniforms.uAmt.value = smooth(130, 190, t) * 0.5;
      tails.material.uniforms.uAmt.value = smooth(175, 203, t) * 0.5;
      gA.material.uniforms.uAmt.value = 0.1 * st.far; gB.material.uniforms.uAmt.value = 0.085 * st.far;
      // glow children are billboards anchored at the star centre
      st.pos.copy(grp.position);
    } else {
      st.pos.copy(grp.position);
    }

    // gravitational waves (screen-space ripple params)
    const gwIn = smooth(150, 204, t);
    st.gwAmp = gwIn * 0.0045 * (1 - smooth(TC + 3, TC + 9, t)) + (t >= tm ? 0.012 * Math.exp(-age / 3) : 0);
    st.gwPhase = o.phase * 3.0 + (t >= tm ? age * 60 : 0);

    // kilonova
    const kv = t >= tm - 0.01;
    ring.visible = kv && age < 40;
    shell.visible = shell2.visible = jetUp.visible = jetDn.visible = debris.visible = kv && age < 45;
    flash.visible = remnant.visible = kv && age < 30;
    if (kv) {
      const R1 = 40 + 520 * (1 - Math.exp(-age / 4.5)), R2 = 20 + 380 * (1 - Math.exp(-age / 4.5));
      shell.scale.setScalar(R1); shell2.scale.setScalar(R2);
      ring.scale.setScalar(R1 * 1.04); ringMat.uniforms.uAge.value = age; ringMat.uniforms.uInt.value = 2.2 * Math.exp(-age / 4) * smooth(0, .25, age);
      const fade = Math.exp(-age / 7) * smooth(0, .15, age);
      shellMat.uniforms.uAge.value = age; shellMat.uniforms.uInt.value = 1.7 * fade;
      const jl = 4200 * (1 - Math.exp(-age / 1.6));
      jetUp.scale.set(jl * .035 + 14, jl, jl * .035 + 14); jetDn.scale.copy(jetUp.scale);
      jetMat.uniforms.uInt.value = .35 * Math.exp(-age / 2.6) * smooth(0, .1, age);
      debrisMat.uniforms.uAge.value = age; debrisMat.uniforms.uInt.value = 0.9 * Math.exp(-age / 14) * smooth(0, .3, age);
      const fl = Math.exp(-age * 2.4) * 2.2 + Math.exp(-age * .4) * 0.12;
      flash.material.uniforms.uSize.value = 520 + age * 60; flash.material.uniforms.uAmt.value = fl;
      remnant.material.uniforms.uSize.value = 170; remnant.material.uniforms.uAmt.value = 1.1 * Math.exp(-age / 9) * (.8 + .2 * Math.sin(age * 9));
    }
    // collapse beat t 209 -> 226
    const cs = clamp((t - 209) / 17, 0, 1), cv = t > 208.5 && t < 228;
    cGlow.visible = cSpike.visible = cTrail.visible = cv;
    if (cv) {
      const e = cs * cs * (3 - 2 * cs), e2 = Math.pow(cs, 2.2);
      const pp = toBH.clone().multiplyScalar(e2);
      cGlow.position.copy(pp); cSpike.position.copy(pp);
      cTrail.position.copy(toBH.clone().multiplyScalar(Math.max(e2 - .06, 0)));
      const sz = 150 * (1 - e) + 22, fadeIn = smooth(208.5, 211, t), fadeOut = 1 - smooth(224, 228, t);
      cGlow.material.uniforms.uSize.value = sz * 2; cGlow.material.uniforms.uAmt.value = 2.2 * fadeIn * fadeOut;
      cSpike.material.uniforms.uSize.value = sz * 5; cSpike.material.uniforms.uAmt.value = 1.1 * fadeIn * fadeOut;
      cTrail.material.uniforms.uSize.value = sz * 3.5 + 60; cTrail.material.uniforms.uAmt.value = .55 * fadeIn * fadeOut;
    }
    st.flashAmt = t >= tm ? Math.exp(-Math.pow((age - .12) / .35, 2)) * 1.0 : 0;
  };
  return st;
}
