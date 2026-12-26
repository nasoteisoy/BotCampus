// Procedural Web Audio battle soundscape (zero external files)
export class BattleAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastClashAt = 0;
    this.lastArrowAt = 0;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _ready() {
    if (this.muted || !this.ctx || this.ctx.state !== "running") return false;
    return true;
  }

  // Hoofbeats when a messenger rides out from the General
  playDispatch() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(140 - i * 10, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.06);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.07);
    }
  }

  // Roman cornu brass horn when a messenger delivers an order
  playHorn(rally = false) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = rally ? [220, 293.66, 329.63] : [196, 261.63];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.11;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, t);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(820, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(filter).connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  // Heavy shield clash / iron rattle
  playClash() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastClashAt < 0.22) return;
    this.lastClashAt = now;

    const bufLen = Math.floor(this.ctx.sampleRate * 0.09);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.35));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 620 + Math.random() * 260;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.06;
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(now);
  }

  // Arrow / pilum volley whoosh
  playVolley() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastArrowAt < 0.35) return;
    this.lastArrowAt = now;

    const bufLen = Math.floor(this.ctx.sampleRate * 0.16);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      const env = Math.sin((i / bufLen) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 1700;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.035;
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(now);
  }

  // Warning drum on rout or messenger unhorsed
  playWarn() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }
}
