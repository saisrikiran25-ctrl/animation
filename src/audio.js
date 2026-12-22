// Generative score — synthesized live with Web Audio (no audio files)
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const N = { D1: 26, A1: 33, D2: 38, F2: 41, A2: 45, C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59, C4: 60, D4: 62, E4: 64, Fs4: 66, G4: 67, A4: 69, B4: 71, D5: 74, E5: 76, Fs5: 78, A5: 81 };

// scene -> chord voices (midi), brightness (0..1), swell
const SCENES = [
  { until: 38,  v: [N.D2, N.A2, N.D3, 54, N.A3], br: 0.28, vol: 0.55, bell: 0, noise: 0.05 },
  { until: 100, v: [33 + 12, 40 + 12, N.B3, N.E4, N.A3], br: 0.45, vol: 0.55, bell: 0.12, noise: 0.03 },
  { until: 165, v: [N.F2, N.C3, N.E3, N.A3, N.G4], br: 0.6, vol: 0.62, bell: 0.2, noise: 0.05 },
  { until: 204, v: [N.D2, N.A2, 51, N.C3 + 12, 56], br: 0.7, vol: 0.7, bell: 0.0, noise: 0.1 },
  { until: 225, v: [N.D2, N.A2, N.D3, N.F3, N.A3], br: 0.55, vol: 0.55, bell: 0.1, noise: 0.15 },
  { until: 346, v: [N.D1, N.A1, N.D2, N.A2, N.F3, N.D3 + 12], br: 0.5, vol: 0.72, bell: 0.0, noise: 0.08 },
  { until: 386, v: [N.D2, N.A2, N.D3, N.Fs4 - 12, N.A3], br: 0.8, vol: 0.5, bell: 0.0, noise: 0.0 },
  { until: 421, v: [N.D2, N.A2, N.D3, N.Fs4 - 12, N.A3, N.D4], br: 0.75, vol: 0.7, bell: 0.14, noise: 0.03 },
];

export class Score {
  constructor() { this.ready = false; this.muted = false; this.lastT = 0; this.nextBell = 0; this.nextArp = 0; this.arpI = 0; this.fired = new Set(); this.dilation = 1; }

  async start() {
    if (this.ctx) { await this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    await ctx.resume();
    const master = (this.master = ctx.createGain()); master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.02; comp.release.value = 0.4;
    master.connect(comp); comp.connect(ctx.destination);

    const verb = (this.verb = ctx.createConvolver()); verb.buffer = this.ir(7, 2.4);
    const wet = ctx.createGain(); wet.gain.value = 0.85; verb.connect(wet); wet.connect(master);
    const dry = ctx.createGain(); dry.gain.value = 0.7; dry.connect(master);
    const bus = (this.bus = ctx.createGain()); bus.connect(dry); bus.connect(verb);

    // pad: 6 voices x 2 oscillators
    this.padF = ctx.createBiquadFilter(); this.padF.type = 'lowpass'; this.padF.frequency.value = 300; this.padF.Q.value = 0.7;
    this.padG = ctx.createGain(); this.padG.gain.value = 0; this.padF.connect(this.padG); this.padG.connect(bus);
    this.voices = [];
    for (let i = 0; i < 6; i++) {
      const g = ctx.createGain(); g.gain.value = 0.0; g.connect(this.padF);
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
      o1.type = 'sawtooth'; o2.type = 'triangle';
      o1.detune.value = -7 + i * 2; o2.detune.value = 6 - i;
      o1.connect(g); o2.connect(g);
      o1.start(); o2.start();
      this.voices.push({ o1, o2, g, f: 0 });
    }
    // slow filter LFO
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 140; lfo.connect(lg); lg.connect(this.padF.detune); lfo.start();
    // sub
    this.sub = ctx.createOscillator(); this.sub.type = 'sine'; this.sub.frequency.value = 36.7;
    this.subG = ctx.createGain(); this.subG.gain.value = 0; this.sub.connect(this.subG); this.subG.connect(dry); this.sub.start();
    // wind / dust noise
    const nb = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = nb.getChannelData(c); let b = 0; for (let i = 0; i < d.length; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6; } }
    this.noise = ctx.createBufferSource(); this.noise.buffer = nb; this.noise.loop = true;
    this.noiseF = ctx.createBiquadFilter(); this.noiseF.type = 'bandpass'; this.noiseF.frequency.value = 400; this.noiseF.Q.value = 0.5;
    this.noiseG = ctx.createGain(); this.noiseG.gain.value = 0;
    this.noise.connect(this.noiseF); this.noiseF.connect(this.noiseG); this.noiseG.connect(bus); this.noise.start();
    // gravitational-wave chirp voice
    this.chirp = ctx.createOscillator(); this.chirp.type = 'sine'; this.chirp.frequency.value = 60;
    this.chirpG = ctx.createGain(); this.chirpG.gain.value = 0; this.chirp.connect(this.chirpG); this.chirpG.connect(bus); this.chirp.start();

    master.gain.setTargetAtTime(this.muted ? 0 : 0.9, ctx.currentTime, 2.5);
    this.ready = true;
  }

  ir(sec, decay) {
    const ctx = this.ctx, len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0;
      for (let i = 0; i < len; i++) { const t = i / len; lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.45 * t); d[i] = lp * Math.pow(1 - t, decay) * (i < 400 ? i / 400 : 1); }
    }
    return b;
  }

  setMuted(m) { this.muted = m; if (this.ready) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.3); }

  bell(freq, vel = 0.12, dur = 5) {
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.bus);
    for (const [m, a] of [[1, 1], [2.76, 0.35], [5.4, 0.12], [0.5, 0.4]]) {
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq * m * this.dilation;
      const og = ctx.createGain(); og.gain.value = a; o.connect(og); og.connect(g); o.start(t); o.stop(t + dur + 0.1);
    }
  }

  boom(vel = 1) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(22, t + 4);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vel * 0.9, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 6);
    o.connect(g); g.connect(this.bus); g.connect(this.master); o.start(t); o.stop(t + 6.2);
    const ns = ctx.createBufferSource(); ns.buffer = this.noise.buffer; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(9000, t); f.frequency.exponentialRampToValueAtTime(120, t + 3.5);
    const ng = ctx.createGain(); ng.gain.setValueAtTime(vel * 1.4, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 4);
    ns.connect(f); f.connect(ng); ng.connect(this.bus); ns.start(t); ns.stop(t + 4.2);
  }

  whoosh(vel = 0.6, dur = 3, up = true) {
    const ctx = this.ctx, t = ctx.currentTime;
    const ns = ctx.createBufferSource(); ns.buffer = this.noise.buffer;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(up ? 200 : 4000, t); f.frequency.exponentialRampToValueAtTime(up ? 4000 : 120, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vel, t + dur * 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    ns.connect(f); f.connect(g); g.connect(this.bus); ns.start(t); ns.stop(t + dur + 0.1);
  }

  update(t, dt, info) {
    if (!this.ready) return;
    const ctx = this.ctx, now = ctx.currentTime;
    let si = SCENES.findIndex((s) => t < s.until); if (si < 0) si = SCENES.length - 1;
    const S = SCENES[si];
    // time dilation near the black hole
    const dil = info.bhR > 0 ? Math.max(0.12, Math.sqrt(Math.max(1 - 1 / Math.max(info.bhR, 1.0001), 0))) : 1;
    this.dilation += (Math.min(1, dil * 1.0) - this.dilation) * Math.min(1, dt * 2.5);
    const dl = this.dilation;
    S.v.forEach((m, i) => {
      const v = this.voices[i]; if (!v) return;
      const f = mtof(m) * dl;
      v.o1.frequency.setTargetAtTime(f, now, 1.6); v.o2.frequency.setTargetAtTime(f * 1.0, now, 1.6);
      v.g.gain.setTargetAtTime(0.1 / Math.sqrt(S.v.length) * (i < 2 ? 1.3 : 1), now, 2.5);
    });
    for (let i = S.v.length; i < this.voices.length; i++) this.voices[i].g.gain.setTargetAtTime(0, now, 1.5);
    let br = S.br;
    if (t > 225 && t < 346) br = 0.4 + 0.5 * Math.min(1, (t - 225) / 100);
    this.padF.frequency.setTargetAtTime((150 + br * br * 2600) * (0.3 + 0.7 * dl), now, 1.2);
    this.padG.gain.setTargetAtTime(S.vol * (info.silence ? 0.15 : 1), now, 1.5);
    this.sub.frequency.setTargetAtTime(mtof(S.v[0] - 12) * dl, now, 1);
    const subVol = (t > 225 && t < 346) ? 0.5 : (t > 165 && t < 225 ? 0.35 : 0.22);
    this.subG.gain.setTargetAtTime(subVol * (info.silence ? 0 : 1), now, 1.5);
    this.noiseG.gain.setTargetAtTime(S.noise * (0.6 + info.rush * 0.8), now, 1);
    this.noiseF.frequency.setTargetAtTime(250 + info.rush * 1500 + (t > 100 && t < 165 ? 600 : 0), now, 0.5);

    // inspiral chirp
    let cv = 0, cf = 60;
    if (t > 150 && t < 205.2) {
      const x = Math.max(205 - t, 0.02);
      cf = 60 + 900 * Math.pow(1 - Math.min(x / 55, 1), 2.2) + (x < 3 ? (3 - x) * 280 : 0);
      cv = Math.min(1, (t - 150) / 40) * 0.07 * (t > 205 ? 0 : 1);
    }
    this.chirp.frequency.setTargetAtTime(cf, now, 0.08); this.chirpG.gain.setTargetAtTime(cv, now, 0.2);

    // one-shot events
    const evs = [[36.8, () => { this.whoosh(0.9, 4.5, true); }], [37.9, () => this.boom(0.45)], [204.9, () => this.boom(1.2)], [205.1, () => this.whoosh(1.0, 6, false)], [344.5, () => this.whoosh(0.8, 5, true)], [372.5, () => this.whoosh(0.7, 4, true)], [384.5, () => this.whoosh(0.9, 3.5, true)]];
    if (dt > 0 && dt < 0.2 && t > this.lastT) for (const [et, fn] of evs) if (this.lastT < et && t >= et) fn();
    this.lastT = t;

    // sparse bells
    const clk = performance.now() / 1000;
    if (S.bell > 0 && clk > this.nextBell && !info.silence) {
      const scale = si === 1 ? [N.A4, N.B4, N.E4, N.Fs4 + 3, N.D5] : si === 2 ? [N.F3 + 24, N.A4, N.C4 + 12, N.E5, N.G4 + 12] : [N.D5, N.Fs5, N.A4, N.E5, N.A5];
      this.bell(mtof(scale[Math.floor(Math.random() * scale.length)] + (Math.random() < 0.3 ? -12 : 0)), 0.07 + Math.random() * 0.05, 6);
      this.nextBell = clk + (1 / S.bell) * (0.6 + Math.random() * 1.2);
    }
    // tesseract arpeggio (minimal, glassy)
    if (t > 346 && t < 386 && clk > this.nextArp) {
      const seq = [N.D4, N.A4, N.Fs4, N.A4, N.E4, N.B4, N.Fs4, N.B4, N.D5, N.A4, N.Fs5, N.A4];
      const k = Math.min(1, (t - 346) / 10);
      this.bell(mtof(seq[this.arpI++ % seq.length]), 0.05 * k, 3.5);
      this.nextArp = clk + 0.34 - 0.1 * ((t - 346) / 40);
    }
  }
}
