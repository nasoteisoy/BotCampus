// Pure Web Audio API sci-fi tactical sound synthesizer.
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }
  ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  tone(freqStart, freqEnd, dur, type = 'sawtooth', gainPeak = 0.12, delay = 0) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  noise(dur, gainPeak = 0.12, cutoff = 1200, delay = 0) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(cutoff, t0);
    flt.frequency.exponentialRampToValueAtTime(140, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainPeak, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(ctx.destination);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }
  click() { this.tone(620, 440, 0.055, 'triangle', 0.06); }
  step() { this.tone(140, 70, 0.06, 'sine', 0.05); }
  blaster(heavy = false) {
    if (heavy) {
      this.tone(420, 95, 0.14, 'sawtooth', 0.13);
      this.tone(360, 80, 0.14, 'square', 0.08, 0.06);
    } else {
      this.tone(920, 180, 0.13, 'sawtooth', 0.11);
      this.tone(640, 140, 0.1, 'triangle', 0.06, 0.01);
    }
  }
  sniper() {
    this.tone(1400, 160, 0.19, 'sawtooth', 0.14);
    this.noise(0.11, 0.08, 2600);
  }
  rocket() {
    this.noise(0.24, 0.11, 1600);
    this.tone(260, 60, 0.25, 'sawtooth', 0.1);
  }
  explosion() {
    this.noise(0.38, 0.2, 900);
    this.tone(110, 28, 0.36, 'sine', 0.18);
  }
  hit() {
    this.noise(0.11, 0.11, 1800);
    this.tone(220, 75, 0.1, 'square', 0.08);
  }
  miss() {
    this.tone(520, 310, 0.1, 'sine', 0.05);
  }
  heal() {
    this.tone(440, 660, 0.14, 'sine', 0.09);
    this.tone(660, 880, 0.18, 'triangle', 0.08, 0.08);
  }
  turn() {
    this.tone(392, 523, 0.14, 'triangle', 0.08);
    this.tone(523, 659, 0.16, 'triangle', 0.07, 0.1);
  }
  victory() {
    [440, 554, 659, 880].forEach((f, i) => this.tone(f, f * 1.02, 0.24, 'triangle', 0.1, i * 0.11));
  }
  defeat() {
    [330, 294, 247, 196].forEach((f, i) => this.tone(f, f * 0.96, 0.26, 'sawtooth', 0.08, i * 0.14));
  }
}
