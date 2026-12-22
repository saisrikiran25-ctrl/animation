import * as THREE from 'three';
import { VS_FS } from './glsl.js';

export class FSPass {
  constructor(material) {
    this.material = material;
    material.depthTest = false; material.depthWrite = false;
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }
  render(renderer, target) {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.cam);
  }
}

// merges scene + volumes into one HDR frame
export function makeComposite(tex) {
  return new THREE.ShaderMaterial({
    vertexShader: VS_FS,
    uniforms: {
      tScene: { value: tex.scene }, tNeb: { value: tex.neb }, tBH: { value: tex.bh }, tC: { value: tex.c },
      uNeb: { value: 0 }, uWBH: { value: 0 }, uWC: { value: 0 }, uPh: { value: 0 }, uPhS: { value: 1 }, uReveal: { value: 3 }, uAspect: { value: 1 },
      uGWc: { value: new THREE.Vector2(.5, .5) }, uGWamp: { value: 0 }, uGWph: { value: 0 },
      uMouse: { value: new THREE.Vector2(.5, .5) }, uLens: { value: 0 }, uFlash: { value: 0 },
      uFlashCol: { value: new THREE.Vector3(1, .92, .8) },
    },
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D tScene; uniform sampler2D tNeb; uniform sampler2D tBH; uniform sampler2D tC;
      uniform float uNeb; uniform float uWBH; uniform float uWC; uniform float uPh; uniform float uPhS; uniform float uReveal; uniform float uAspect;
      uniform vec2 uGWc; uniform float uGWamp; uniform float uGWph; uniform vec2 uMouse; uniform float uLens; uniform float uFlash; uniform vec3 uFlashCol;
      void main(){
        vec2 uv = vUv;
        if(uGWamp>0.0001){
          vec2 d = uv-uGWc; d.x *= uAspect; float r = length(d);
          float w = sin(r*55.-uGWph)*uGWamp*exp(-r*1.6);
          uv += (d/(r+1e-4))*w*vec2(1./uAspect,1.);
        }
        if(uLens>0.0001){
          vec2 d = uv-uMouse; d.x *= uAspect; float r = length(d);
          float k = uLens*.018*exp(-r*r*55.);
          uv -= (d/(r+1e-3))*k*vec2(1./uAspect,1.)*smoothstep(0.,.06,r);
        }
        vec3 col = texture2D(tScene,uv).rgb;
        if(uNeb>.5){ vec4 n = texture2D(tNeb,uv); col = col*n.a + n.rgb; }
        if(uWBH>.001){ vec4 b = texture2D(tBH,uv); col = mix(col,b.rgb,clamp(b.a,0.,1.)*uWBH); }
        if(uWC>.001){
          vec3 c = texture2D(tC,uv).rgb;
          float rr = length((vUv-.5)*vec2(uAspect,1.));
          float m = uWC*smoothstep(uReveal, uReveal-.28, rr);
          col = mix(col,c,m);
        }
        if(uPh>.001){
          vec2 pd = (vUv-.5)*vec2(uAspect,1.); float pr = length(pd);
          float core = exp(-pr*pr*9000./(uPhS*uPhS))*3. + exp(-pr*26./uPhS)*.5;
          float strk = exp(-abs(pd.y)*260.)*exp(-abs(pd.x)*7./uPhS)*.55 + exp(-abs(pd.x)*260.)*exp(-abs(pd.y)*9./uPhS)*.25;
          col += vec3(1.,.93,.8)*(core+strk)*uPh;
        }
        col += uFlashCol*uFlash;
        gl_FragColor = vec4(col,1.);
      }`,
  });
}

// anamorphic streak (horizontal) from very bright pixels
export function makeStreak(tex) {
  return new THREE.ShaderMaterial({
    vertexShader: VS_FS,
    uniforms: { tComp: { value: tex }, uPx: { value: new THREE.Vector2(1, 1) }, uThresh: { value: 3.0 } },
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform sampler2D tComp; uniform vec2 uPx; uniform float uThresh;
      void main(){
        vec3 acc = vec3(0.); float wsum = 0.;
        for(int i=-24;i<=24;i++){
          float f = float(i);
          float w = exp(-f*f/260.);
          vec3 c = texture2D(tComp, vUv+vec2(f*uPx.x*3.,0.)).rgb;
          float l = max(c.r,max(c.g,c.b));
          c *= smoothstep(uThresh, uThresh*2.5, l);
          acc += c*w; wsum += w;
        }
        gl_FragColor = vec4(acc/wsum*vec3(.55,.75,1.),1.);
      }`,
  });
}

export function makeFinal(tex) {
  return new THREE.ShaderMaterial({
    vertexShader: VS_FS,
    uniforms: {
      tComp: { value: tex.comp }, tStreak: { value: tex.streak },
      uTime: { value: 0 }, uAspect: { value: 1 }, uGrain: { value: .05 }, uFade: { value: 1 },
      uExposure: { value: 1 }, uAberr: { value: .0007 }, uRush: { value: 0 }, uStreak: { value: .35 },
      uLetter: { value: 2.39 }, uVig: { value: .7 }, uCoolTint: { value: 1 },
      uGR: { value: 0 }, uGRc: { value: new THREE.Vector2(.5,.5) }, uGRth: { value: .6 }, uGRt: { value: new THREE.Vector3(1,.8,.55) },
    },
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform sampler2D tComp; uniform sampler2D tStreak;
      uniform float uTime; uniform float uAspect; uniform float uGrain; uniform float uFade; uniform float uExposure;
      uniform float uAberr; uniform float uRush; uniform float uStreak; uniform float uLetter; uniform float uVig;
      uniform float uGR; uniform vec2 uGRc; uniform float uGRth; uniform vec3 uGRt;
      float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      void main(){
        vec2 uv = vUv; vec2 c = uv-.5;
        // gentle barrel for lens feel
        float r2 = dot(c*vec2(uAspect,1.), c*vec2(uAspect,1.));
        vec2 cu = .5 + c*(1.+.02*r2);
        float ab = uAberr*(.4+r2*2.2);
        vec3 col;
        if(uRush>.01){
          vec3 acc = vec3(0.);
          for(int i=0;i<10;i++){
            float k = float(i)/9.;
            vec2 q = .5+(cu-.5)*(1.-uRush*.05*k);
            acc += vec3(texture2D(tComp,q+(cu-.5)*ab*1.5).r, texture2D(tComp,q).g, texture2D(tComp,q-(cu-.5)*ab*1.5).b);
          }
          col = acc/10.;
        } else {
          col = vec3(texture2D(tComp,cu+(cu-.5)*ab).r, texture2D(tComp,cu).g, texture2D(tComp,cu-(cu-.5)*ab).b);
        }
        if(uGR>.001){
          vec2 dl = (uGRc-cu)/36.; vec2 q = cu; vec3 gacc = vec3(0.); float w = 1.;
          q += dl*h21(gl_FragCoord.xy+uTime);
          for(int i=0;i<36;i++){
            q += dl; vec3 s = texture2D(tComp,q).rgb;
            float sl = dot(s,vec3(.333));
            gacc += s*smoothstep(uGRth,uGRth*2.5,sl)*w; w *= .962;
          }
          col += gacc/36.*uGR*uGRt*2.2;
        }
        col += texture2D(tStreak,cu).rgb*uStreak;
        col *= uExposure;
        vec3 t = aces(col*.92);
        float l = dot(t,vec3(.2126,.7152,.0722));
        // film-print saturation roll-off: restrained midtones, warm halation in the highlights, cool toe
        t = mix(vec3(l), t, .86);
        t = mix(t, t*vec3(.96,1.,1.05), 1.-smoothstep(0.,.35,l));
        t = mix(t, t*vec3(1.05,1.,.93), smoothstep(.45,1.,l)*.6);
        t = t*t*(3.-2.*t)*.35 + t*.65;   // gentle S-curve contrast
        t = pow(t, vec3(1./2.2));
        float vg = 1.-uVig*r2*1.15;
        t *= clamp(vg,0.,1.);
        float g = h21(gl_FragCoord.xy+fract(uTime*7.31)*vec2(913.,577.))-.5;
        t += g*uGrain*(.4+(1.-l)*.9);
        t *= uFade;
        // letterbox
        float tv = (1.-uAspect/uLetter)*.5;
        if(uLetter>0. && uAspect>uLetter*.999){}
        float bar = max(0., .5 - .5*uAspect/uLetter);
        if(uLetter>0. && (uv.y<bar || uv.y>1.-bar)) t = vec3(0.);
        gl_FragColor = vec4(t,1.);
      }`,
  });
}
