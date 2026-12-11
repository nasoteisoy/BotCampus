// Tiny WebAudio sounds for Pirate Archipelago (no files). They start after the first tap.
export function createSfx() {
  let ctx = null, master = null, muted = localStorage.getItem('pirateArchipelago:mute') === '1', lastShot = 0;
  const ensure = () => { if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.4; master.connect(ctx.destination); } return ctx; };
  const tone = (f, dur, type = 'sine', vol = 0.2, slide = 0, delay = 0) => {
    if (muted || !ensure()) return; const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  };
  const noise = (dur, vol = 0.15, freq = 800, type = 'highpass', delay = 0) => {
    if (muted || !ensure()) return; const t = ctx.currentTime + delay, len = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = type; f.frequency.value = freq; g.gain.value = vol; src.buffer = b; src.connect(f); f.connect(g); g.connect(master); src.start(t);
  };
  return {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); },
    get muted() { return muted; },
    toggle() { muted = !muted; localStorage.setItem('pirateArchipelago:mute', muted ? '1' : '0'); return muted; },
    click() { tone(660, 0.06, 'triangle', 0.12); },
    chime() { tone(880, 0.18, 'sine', 0.12); tone(1320, 0.25, 'sine', 0.08, 0, 0.08); },
    shot(mine) { const n = performance.now(); if (n - lastShot < 70) return; lastShot = n; noise(0.05, mine ? 0.07 : 0.035, 2200); tone(mine ? 320 : 260, 0.04, 'square', mine ? 0.03 : 0.015, 140); },
    cannon(mine, n = 1) { const v = mine ? 1 : 0.5; for (let i = 0; i < Math.min(n, 4); i++) { noise(0.35, 0.28 * v, 380, 'lowpass', i * 0.06); tone(90, 0.25, 'sine', 0.22 * v, 40, i * 0.06); } },
    splash() { noise(0.25, 0.08, 1400, 'bandpass'); },
    crunch() { noise(0.2, 0.25, 700, 'lowpass'); tone(150, 0.12, 'square', 0.06, 70); },
    sink() { noise(1.2, 0.3, 300, 'lowpass'); tone(160, 1.1, 'sine', 0.2, 50); noise(0.8, 0.12, 1200, 'bandpass', 0.4); },
    hit() { noise(0.08, 0.12, 1200); tone(180, 0.06, 'square', 0.05, 90); },
    hurt() { noise(0.18, 0.22, 300, 'lowpass'); tone(120, 0.2, 'sawtooth', 0.12, 60); },
    boom(big) { noise(big ? 0.9 : 0.45, big ? 0.5 : 0.3, big ? 500 : 900, 'lowpass'); tone(big ? 70 : 110, big ? 0.8 : 0.35, 'sine', 0.35, 35); },
    missile() { noise(0.35, 0.1, 1800, 'bandpass'); tone(500, 0.3, 'sawtooth', 0.03, 900); },
    coin() { tone(1046, 0.08, 'square', 0.04); tone(1568, 0.12, 'square', 0.04, 0, 0.06); },
    capture(good) { (good ? [523, 659, 784] : [392, 330, 262]).forEach((f, i) => tone(f, 0.22, 'triangle', 0.16, 0, i * 0.09)); },
    buy() { [660, 880, 1175].forEach((f, i) => tone(f, 0.12, 'square', 0.06, 0, i * 0.05)); },
    no() { tone(200, 0.18, 'sawtooth', 0.08, 140); },
    win() { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.4, 'triangle', 0.2, 0, i * 0.12)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'triangle', 0.16, 0, i * 0.16)); },
  };
}
