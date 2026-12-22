import * as THREE from 'three';
import { NOISE, VS_FS, RAY } from './glsl.js';
import { U, WORLD } from './shared.js';

const base = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
  vertexShader: VS_FS, fragmentShader, depthTest: false, depthWrite: false,
  uniforms: { uRight: U.uRight, uUp: U.uUp, uFwd: U.uFwd, uTan: U.uTan, uCam: U.uCam, uTime: U.uTime, ...uniforms },
});

// =====================================================================
// NEBULA — raymarched Pillars-of-Creation style volume (Hubble SHO palette)
// =====================================================================
export function makeNebulaMaterial() {
  return base(NOISE + RAY + /* glsl */ `
    varying vec2 vUv;
    uniform vec3 uC; uniform float uRN; uniform float uSteps; uniform vec3 uLight; uniform float uBirth; uniform float uLightI;
    uniform float uFrame; uniform float uLFall;
    float gPil;
    float pillar(vec3 p, vec2 c, float baseY, float h, float r0, float seed){
      float y = (p.y-baseY)/h;
      if(y<-.1 || y>1.15) return 0.;
      vec2 w = vec2(noise(vec3(p.y*.0016,seed,0.)), noise(vec3(seed*2.,p.y*.0016,3.)))-.5;
      vec2 q = p.xz - c - w*r0*.9;
      float bulge = 1.+.5*noise(vec3(p.y*.0042,seed*3.,7.));
      float r = r0*bulge*(1.3-.78*clamp(y,0.,1.));
      float cap = smoothstep(1.12,.93,y);
      float d = length(q)/r;
      return smoothstep(1.0,.55,d)*cap*smoothstep(-.1,.06,y);
    }
    float dens(vec3 p, float detail){
      float pl = 0.;
      pl = max(pl, pillar(p, vec2(-520.,300.), -1600., 2300., 330., 1.));
      pl = max(pl, pillar(p, vec2(350.,-100.), -1600., 2500., 285., 2.));
      pl = max(pl, pillar(p, vec2(1050.,450.), -1600., 1500., 235., 3.));
      pl = max(pl, pillar(p, vec2(-1200.,-500.), -1600., 1700., 250., 4.));
      float sheet = fbm3(p*.00062+vec3(0.,0.,3.))*smoothstep(uRN,uRN*.25,length(p));
      float sh = smoothstep(.36,.74,sheet)*.5;
      gPil = pl/(pl+sh+1e-4);
      float b = pl + sh;
      if(b<.01) return 0.;
      float c;
      if(detail>.5){
        vec3 q = p*.0035;
        q += (vec3(noise(q*.7+4.),noise(q*.7+9.),noise(q*.7+1.))-.5)*1.3;
        float e = fbm(q+vec3(0.,uTime*.004,0.));
        float rid = 1.-abs(noise(p*.0095+e*3.)*2.-1.);
        c = e*.7 + rid*rid*.5;
      } else c = fbm3(p*.0035)*1.05;
      return clamp(smoothstep(.3,1.0,b*(.1+1.3*c)),0.,1.);
    }
    vec3 shoRamp(float t){
      // Hubble palette: S-II red -> H-alpha gold -> O-III teal
      vec3 a = vec3(.85,.22,.12), b = vec3(1.,.72,.25), c = vec3(.18,.85,.8);
      return t<.5 ? mix(a,b,t*2.) : mix(b,c,(t-.5)*2.);
    }
    void main(){
      vec3 rd = rayDir(vUv); vec3 ro = uCam-uC;
      float bq = dot(ro,rd); float cq = dot(ro,ro)-uRN*uRN; float disc = bq*bq-cq;
      if(disc<0.){ gl_FragColor = vec4(0.,0.,0.,1.); return; }
      float sq = sqrt(disc); float t0 = max(-bq-sq,0.), t1 = -bq+sq;
      if(t1<=0.){ gl_FragColor = vec4(0.,0.,0.,1.); return; }
      t1 = min(t1, t0+6400.);
      float dt = (t1-t0)/uSteps;
      float t = t0 + dt*ign(gl_FragCoord.xy+vec2(uFrame*7.3,uFrame*3.1));
      vec3 col = vec3(0.); float T = 1.;
      for(int i=0;i<72;i++){
        if(float(i)>=uSteps) break;
        vec3 p = ro+rd*t;
        float d = dens(p,1.);
        if(d>.004){
          float pil = gPil;
          float h = clamp((p.y+1600.)/2600.,0.,1.);
          vec3 L = uLight-p; float ld = length(L); L/=ld;
          float dl = dens(p+L*80.,1.);
          float gdl = d-dl;                                   // >0 : surface faces the cluster
          float lit = smoothstep(.03,.5,gdl*3.)/(1.+pow(ld/uLFall,2.));
          float tone = fbm3(p*.0012+5.);
          vec3 dustC = vec3(.075,.032,.014);
          vec3 ion  = shoRamp(clamp(.28+.62*(1.-h)+(tone-.5)*.55,0.,1.));
          vec3 sheetC = mix(vec3(.9,.28,.1), vec3(.05,.55,.75), tone);
          float rim = 1.-smoothstep(.12,.8,d);               // thin gas glows, thick cores stay dark
          vec3 em = mix(sheetC*(1.3+2.2*lit), dustC, pil) + ion*(lit*(1.6+5.*rim) + rim*2.4*pil*(.4+.6*lit))*uLightI;
          float ext = d*.0042*dt*(1.+pil*1.4);
          float tr = exp(-ext*2.2);
          col += T*em*(1.-tr)*.42;
          T *= tr;
          if(T<.015) break;
        }
        t += dt; if(t>t1) break;
      }
      gl_FragColor = vec4(col,T);
    }`, {
    uC: { value: WORLD.nebula }, uRN: { value: WORLD.nebulaR }, uSteps: { value: 56 },
    uLight: { value: new THREE.Vector3(900, 1700, -1700) }, uBirth: { value: 0 }, uLightI: { value: 1 }, uFrame: { value: 0 }, uLFall: { value: 2600 },
  });
}

// =====================================================================
// PLASMA — the inside of a star
// =====================================================================
export function makePlasmaMaterial() {
  return base(NOISE + RAY + /* glsl */ `
    varying vec2 vUv; uniform float uPT; uniform float uBright;
    vec3 ramp(float h){
      vec3 c0 = vec3(.10,.004,0.), c1 = vec3(1.,.15,.01), c2 = vec3(1.,.5,.08), c3 = vec3(1.,.82,.45);
      vec3 c = mix(c0,c1,smoothstep(0.,.45,h)); c = mix(c,c2,smoothstep(.4,.8,h)); c = mix(c,c3,smoothstep(1.0,1.5,h));
      return c*(.05+h*h*3.6);
    }
    void main(){
      vec3 rd = rayDir(vUv);
      vec3 ld = normalize(vec3(.16*sin(uPT*.11), .3+.08*cos(uPT*.07), -1.));
      vec3 ro = vec3(0.,uPT*.5,uPT*.18);
      vec3 acc = vec3(0.); float T = 1.;
      float t = ign(gl_FragCoord.xy)*.1;
      float dt = .06;
      for(int i=0;i<38;i++){
        vec3 p = ro+rd*t;
        vec3 q = p*.85;
        float w = fbm3(q*.55+vec3(0.,-uPT*.07,0.));
        float n = fbm(q+w*1.6+vec3(0.,-uPT*.05,uPT*.03));
        float ridge = 1.-abs(noise(q*1.7+w*2.2)*2.-1.);
        float h = smoothstep(.3,.8,n)*.7+pow(ridge,7.)*.7;
        float dens = .1+smoothstep(.38,.8,n)*.75;
        acc += T*ramp(h)*dens*exp(-t*.42)*dt*2.1;
        T *= exp(-dens*dt*.8);
        dt = .06+t*.13;
        t += dt;
      }
      float lg = pow(max(dot(rd,ld),0.),18.)*.3 + pow(max(dot(rd,ld),0.),160.)*1.2;
      acc += vec3(1.,.72,.4)*lg*T*(.3+uPT*.011);
      vec2 c = vUv-.5;
      float streak = pow(max(0.,noise(vec3(atan(c.y,c.x)*7.,uPT*.4,1.))),6.)*exp(-length(c)*3.);
      acc += vec3(1.,.5,.2)*streak*.05;
      // eruptions: huge arcing flares that lash across the frame
      { float ang = atan(c.y,c.x), rr = length(c);
        for(int k=0;k<3;k++){
          float fk = float(k);
          float ph = uPT*(.55+.2*fk)+fk*2.1;
          float arc = pow(max(0.,sin(ang*(2.+fk)+ph+noise(vec3(ang*3.,uPT*.3,fk))*3.)),9.);
          float ring = exp(-pow((rr-(.22+.28*fract(ph*.16)))/.07,2.));
          acc += mix(vec3(1.,.45,.1),vec3(1.,.9,.6),arc)*arc*ring*(1.-fract(ph*.16))*2.6;
        } }
      for(int L=0;L<2;L++){
        float sc = L==0 ? 18. : 34.;
        vec2 g = vec2(vUv.x*sc*1.4, vUv.y*sc) + vec2(uPT*(.25+.2*float(L)), -uPT*(.35+.3*float(L)));
        vec2 id = floor(g), f = fract(g)-.5;
        float hh = fract(sin(dot(id,vec2(12.9898,78.233))+float(L)*7.)*43758.5453);
        vec2 off = (vec2(fract(hh*91.7),fract(hh*37.3))-.5)*.6;
        float dm = length(f-off);
        float tw = .5+.5*sin(uPT*3.+hh*40.);
        acc += vec3(1.,.82,.55)*step(.9,hh)*exp(-dm*dm*600.)*(.25+.75*tw)*(L==0?.9:.5)*(T*.7+.3);
      }
      gl_FragColor = vec4(acc*uBright,1.);
    }`, { uPT: { value: 0 }, uBright: { value: 1 } });
}

// =====================================================================
// BLACK HOLE — Schwarzschild geodesic ray-tracer with accretion disk
// =====================================================================
export function makeBlackHoleMaterial(skyCube) {
  return base(NOISE + RAY + /* glsl */ `
    varying vec2 vUv;
    uniform samplerCube uSky; uniform vec3 uBHCam; uniform float uDiskIn; uniform float uDiskOut; uniform float uSteps;
    uniform float uIntensity;
    const float PI = 3.14159265;

    vec3 diskEmit(vec3 hp, vec3 rd){
      float r = length(hp.xz);
      float phi = atan(hp.z,hp.x);
      float omega = .9/pow(r,1.5);
      float a = phi - omega*uTime;
      float u = (r-uDiskIn)/(uDiskOut-uDiskIn);
      float prof = pow(uDiskIn/r,2.3)*smoothstep(0.,.05,u)*smoothstep(1.,.45,u);
      float n1 = fbm(vec3(r*3.2, cos(a)*r*.55, sin(a)*r*.55));
      float n2 = noise(vec3(r*9.,cos(a*2.)*2.,sin(a*2.)*2.));
      float n3 = noise2(vec2(r*12., a*3.));
      float tex = (.4+1.1*n1)*(.8+.4*n2)*(.9+.2*n3);
      // doppler + gravitational shift
      float v = clamp(.62/sqrt(r),0.,.55);
      vec3 vel = v*normalize(vec3(-hp.z,0.,hp.x));
      float beta = dot(vel,-rd);
      float g = sqrt(max(1.-v*v,.01))/(1.-beta);
      g *= sqrt(max(1.-1./r,.05));
      float T = pow(uDiskIn/r,.75)*g;
      vec3 col = mix(vec3(.55,.1,.025), vec3(1.,.56,.17), smoothstep(.25,.6,T));
      col = mix(col, vec3(1.,.9,.72), smoothstep(.65,1.1,T));
      col = mix(col, vec3(.8,.9,1.), smoothstep(1.2,1.8,T)*.6);
      float beam = mix(1., pow(g,4.), .65);
      float hot = 1.+.35*exp(-(r-uDiskIn)*2.2);
      return col*prof*tex*beam*hot*2.5*uIntensity;
    }

    void main(){
      vec3 rd = rayDir(vUv);
      vec3 pos = uBHCam; float r0 = length(pos);
      float wRemap = 0.;
      if(r0<4.){
        // a static observer near the horizon sees the whole sky squeezed into a shrinking circle of light
        float f = sqrt(max(1.-1./r0,.01));
        wRemap = smoothstep(2.4,1.3,r0);
        float fe = mix(1.,f,wRemap);
        vec3 nn = pos/r0;
        float cc = clamp(dot(rd,nn),-1.,1.); float aa = acos(cc);
        float a2 = min(aa/fe, 3.14159);
        vec3 td = rd-nn*cc; float tl = length(td);
        if(tl>1e-4){ td/=tl; rd = nn*cos(a2)+td*sin(a2); }
      }
      vec3 ro0 = rd;
      float alpha = 0.; vec3 col = vec3(0.); float trans = 1.;
      float bImp0 = length(cross(pos,rd)); float edgeF = 1. - smoothstep(10.,34.,bImp0)*step(20.,r0);
      vec3 vel = rd; bool escaped = false; bool captured = false;
      float d0 = dot(pos,rd);

      if(r0>40.){
        float bImp = length(cross(pos,rd));
        if(d0>0. || bImp>40.){
          if(d0>0.){ gl_FragColor = vec4(0.); return; }
          vec3 q = pos - rd*d0;                    // closest approach vector
          float al = 2./max(length(q),1.);
          vec3 nd = normalize(rd - normalize(q)*al);
          vec3 sky = textureCube(uSky, nd).rgb;
          gl_FragColor = vec4(sky, smoothstep(.002,.05,al)*(1.-smoothstep(8.,32.,bImp))); return;
        }
        float disc = d0*d0-(r0*r0-1600.);
        pos += rd*(-d0-sqrt(max(disc,0.)));
      }
      float h2 = dot(cross(pos,vel),cross(pos,vel));
      vec3 prev = pos; float minR = 99.;
      for(int i=0;i<320;i++){
        if(float(i)>=uSteps) break;
        float r = length(pos);
        minR = min(minR, r);
        if(r<1.){ captured = true; break; }
        if(r>60. && dot(pos,vel)>0.){ escaped = true; break; }
        float dt = clamp(.06*(r-.75), .018, .9);
        vec3 acc = -1.5*h2*pos/(r*r*r*r*r);
        vel += acc*dt;
        prev = pos; pos += vel*dt;
        if(prev.y*pos.y<0.){
          float f = prev.y/(prev.y-pos.y);
          vec3 hp = mix(prev,pos,f);
          float hr = length(hp.xz);
          if(hr>uDiskIn && hr<uDiskOut){
            vec3 e = diskEmit(hp, normalize(vel));
            float a = clamp(length(e)*.35,0.,.96);
            col += trans*e;
            trans *= 1.-a;
            if(trans<.02) break;
          }
        }
      }
      if(escaped){
        vec3 nd = normalize(vel);
        vec3 sky = textureCube(uSky, nd).rgb;
        float dfl = acos(clamp(dot(nd,ro0),-1.,1.));
        sky *= mix(1., .45, smoothstep(.12,1.2,dfl));
        col += trans*sky;
        float bq = sqrt(h2);
        col += trans*vec3(1.,.55,.22)*.22*exp(-pow((bq-3.1)/.9,2.))*smoothstep(2.5,2.7,bq);
        col += trans*vec3(1.,.86,.62)*.35*exp(-pow((sqrt(h2)-2.6)/.022,2.));
        float defl = acos(clamp(dot(nd,ro0),-1.,1.));
        alpha = max(max(smoothstep(.002,.09,defl)*edgeF, (1.-trans)), wRemap);
      } else {
        alpha = 1.;
      }
      gl_FragColor = vec4(col,alpha);
    }`, { uSky: { value: skyCube }, uBHCam: { value: new THREE.Vector3(0, 0, 80) }, uDiskIn: { value: 2.7 }, uDiskOut: { value: 13. }, uSteps: { value: 320 }, uIntensity: { value: 1 } });
}

// =====================================================================
// TESSERACT — the lattice of time beyond the horizon
// =====================================================================
export function makeTesseractMaterial() {
  return base(NOISE + RAY + /* glsl */ `
    varying vec2 vUv;
    uniform vec3 uTP; uniform float uPortal; uniform float uTT; uniform float uCh; uniform vec3 uTA[32]; uniform vec3 uTB[32];
    float edgeD(vec3 p, float H){ vec3 q=abs(p)-H; float a=length(vec3(max(q.x,0.),q.y,q.z)); float b=length(vec3(q.x,max(q.y,0.),q.z)); float c=length(vec3(q.x,q.y,max(q.z,0.))); return min(a,min(b,c)); }
    float sdBox(vec3 p, vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.); }
    mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
    vec3 pal(float h){
      vec3 a = vec3(1.,.55,.14), b = vec3(1.,.8,.42), c = vec3(1.,.93,.75), d = vec3(.35,.7,1.);
      return h<.35? mix(a,c,h/.35) : (h<.7? mix(c,b,(h-.35)/.35) : mix(b,d,(h-.7)/.3));
    }
    void main(){
      vec3 rd = rayDir(vUv);
      vec3 ro = uTP;
      vec3 acc = vec3(0.); float t = ign(gl_FragCoord.xy)*.2;
      float portalT = 0.;
      vec3 portal = ro + vec3(0.,0.,-70.);
      for(int i=0;i<150;i++){
        vec3 p0 = ro+rd*t; vec3 p = p0*.45;
        vec3 cell = floor((p+1.)/2.);
        vec3 q = mod(p+1.,2.)-1.;
        float hsh = hash31(cell);
        float dx = length(q.yz)-.02, dy = length(q.xz)-.02, dz = length(q.xy)-.02;
        float dn = sdBox(q, vec3(.09));
        float d = min(min(dx,dy),min(dz,dn));
        // memory panels
        float panel = 1e3;
        if(hsh>.9){
          vec3 qq = q;
          float k = fract(hsh*7.)*3.;
          if(k<1.) qq = qq.xzy; else if(k<2.) qq = qq.yxz;
          panel = sdBox(qq-vec3(0.,0.,.5), vec3(.36,.24,.004));
        }
        float dd = min(d,panel);
        float glowC = exp(-d*26.);
        float ax = (dx<dy&&dx<dz)? p.x : ((dy<dz)? p.y : p.z);
        float pulse = pow(.5+.5*sin(ax*5.-uTT*2.4+hsh*40.),14.);
        vec3 tint = pal(fract(hsh*3.1+cell.z*.02));
        float fog = exp(-t*.085)*(1.-.96*uCh);
        acc += (tint*glowC*(.11+pulse*.7) + vec3(1.,.9,.7)*exp(-dn*40.)*.05)*fog*.42;
        if(panel<.02){ float pf = exp(-panel*60.); acc += pal(fract(hsh*5.7))*pf*.04*fog*(.5+.5*sin(uTT+hsh*30.)); }
        t += max(dd/.45*.8, uCh>.001 ? .12+.018*t : .03);
        if(t>90.) break;
      }
      // the hypercube: analytic ray-to-segment glow (no marching, so no artefacts)
      if(uCh>.001){
        vec3 hc = vec3(0.);
        for(int e=0;e<32;e++){
          vec3 a = uTA[e], ba = uTB[e]-a; vec3 w0 = ro-a;
          float bb = dot(ba,ba), bd = dot(ba,rd), d0 = dot(rd,w0), e0 = dot(ba,w0);
          float h = clamp((e0-bd*d0)/max(bb-bd*bd,1e-3),0.,1.);
          float s = max(h*bd-d0,.2);
          float dist = length(w0+rd*s-ba*h);
          float x = dist/(.1+s*.011);
          float fe = float(e);
          float pulse = pow(.5+.5*sin(h*16.-uTT*7.+fe*1.7),10.);
          vec3 ec = mix(vec3(1.,.66,.22), vec3(.28,.7,1.), fract(fe*.137+.1));
          float fade = 1.-.55*smoothstep(0.,150.,s);
          hc += ec*fade*(.9/(1.+x*x*5.) + .06*exp(-x*.25) + pulse*1.5/(1.+x*x*2.));
        }
        acc += hc*uCh*.8;
      }
      // the light at the end
      vec3 toP = portal-ro; float tp = dot(toP,rd);
      float dist = length(toP - rd*max(tp,0.));
      acc += vec3(1.,.93,.8)*(exp(-dist*.09)*.9 + exp(-dist*.9)*2.)*uPortal;
      gl_FragColor = vec4(acc*.55,1.);
    }`, { uTP: { value: new THREE.Vector3() }, uPortal: { value: 0 }, uTT: { value: 0 }, uCh: { value: 0 }, uTA: { value: Array.from({length:32},()=>new THREE.Vector3()) }, uTB: { value: Array.from({length:32},()=>new THREE.Vector3()) } });
}
