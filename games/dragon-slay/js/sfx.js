// sfx.js: tiny WebAudio sounds for Wyrm & Wing (no files). Starts after the first tap.
export function createSfx() {
  let ctx = null, master = null, muted = localStorage.getItem('dragonSlay:mute') === '1';
  const ensure = () => {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.4; master.connect(ctx.destination); }
    return ctx;
  };
  const tone = (f, dur, type = 'sine', vol = 0.2, slide = 0, delay = 0) => {
    if (muted || !ensure()) return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  };
  const noise = (dur, vol = 0.15, hp = 800, delay = 0) => {
    if (muted || !ensure()) return;
    const t = ctx.currentTime + delay, len = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol; src.buffer = b; src.connect(f); f.connect(g); g.connect(master); src.start(t);
  };
  return {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); },
    get muted() { return muted; },
    toggle() { muted = !muted; localStorage.setItem('dragonSlay:mute', muted ? '1' : '0'); return muted; },
    click() { tone(660, 0.06, 'triangle', 0.12); },
    card() { noise(0.12, 0.12, 2500); tone(300, 0.1, 'sine', 0.06, 520); },
    dice() { for (let i = 0; i < 6; i++) noise(0.04, 0.18, 1500, i * 0.07); },
    good() { tone(523, 0.14, 'triangle', 0.18); tone(784, 0.22, 'triangle', 0.18, 0, 0.1); },
    bad() { tone(180, 0.3, 'sawtooth', 0.12, 90); },
    slay() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, 'triangle', 0.2, 0, i * 0.09)); noise(0.3, 0.12, 400); },
    hurt() { noise(0.25, 0.25, 200); tone(110, 0.35, 'sawtooth', 0.15, 60); },
    turn() { tone(880, 0.18, 'sine', 0.12); tone(1320, 0.25, 'sine', 0.08, 0, 0.08); },
    tick() { noise(0.03, 0.12, 2000); },
    whoosh() { noise(0.18, 0.06, 600); },
    burn() { noise(0.5, 0.22, 300); tone(140, 0.45, 'sawtooth', 0.08, 50); },
    clash() { tone(900, 0.12, 'square', 0.08, 300); noise(0.15, 0.2, 1200); tone(700, 0.18, 'square', 0.06, 200, 0.08); },
    win() { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.4, 'triangle', 0.2, 0, i * 0.12)); },
  };
}
