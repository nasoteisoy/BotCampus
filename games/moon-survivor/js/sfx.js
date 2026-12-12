// Tiny WebAudio sounds for Moon Survivor (no files). They start after the first tap.
export function createSfx() {
  let ctx = null, master = null, muted = localStorage.getItem('moonSurvivor:mute') === '1'; const last = {};
  const ensure = () => { if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.42; const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination); } return ctx; };
  const gate = (k, ms) => { const n = performance.now(); if (last[k] && n - last[k] < ms) return false; last[k] = n; return true; };
  const tone = (f, dur, type = 'sine', vol = 0.2, slide = 0, delay = 0) => {
    if (muted || !ensure()) return; const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  };
  const noise = (dur, vol = 0.15, freq = 800, type = 'highpass', delay = 0) => {
    if (muted || !ensure()) return; const t = ctx.currentTime + delay, len = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = type; f.frequency.value = freq; g.gain.value = vol; src.buffer = b; src.connect(f); f.connect(g); g.connect(master); src.start(t);
  };
  return {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); },
    get muted() { return muted; },
    toggle() { muted = !muted; localStorage.setItem('moonSurvivor:mute', muted ? '1' : '0'); return muted; },
    shoot(gun) { if (!gate('s' + gun, gun === 'zapper' ? 55 : 70)) return; // laser pews
      if (gun === 'blaster') { tone(980, 0.11, 'square', 0.07, 260); noise(0.04, 0.06, 4000); }
      else if (gun === 'zapper') { tone(1300, 0.05, 'square', 0.045, 520); }
      else if (gun === 'scatter') { tone(520, 0.22, 'sawtooth', 0.09, 110); noise(0.14, 0.16, 1800); }
      else { tone(1500, 0.14, 'triangle', 0.09, 200); tone(750, 0.14, 'square', 0.04, 140); } },
    hit() { if (!gate('hit', 45)) return; noise(0.05, 0.09, 1600); tone(200, 0.05, 'square', 0.04, 110); },
    die(big) { if (!gate('die' + big, 50)) return; noise(big ? 0.5 : 0.16, big ? 0.3 : 0.1, 700, 'lowpass'); tone(big ? 110 : 240, big ? 0.4 : 0.15, 'sawtooth', 0.06, big ? 40 : 100); },
    boom(big) { noise(big ? 0.8 : 0.4, big ? 0.5 : 0.3, big ? 450 : 800, 'lowpass'); tone(big ? 65 : 100, big ? 0.7 : 0.3, 'sine', 0.35, 32); },
    spit() { if (!gate('spit', 80)) return; tone(300, 0.16, 'sawtooth', 0.09, 90); noise(0.1, 0.1, 900, 'lowpass'); },
    warn() { tone(520, 0.12, 'sawtooth', 0.08, 0); tone(390, 0.18, 'sawtooth', 0.08, 0, 0.12); },
    hurt() { noise(0.2, 0.25, 320, 'lowpass'); tone(130, 0.22, 'sawtooth', 0.14, 60); },
    coin() { if (!gate('coin', 35)) return; tone(1046, 0.07, 'square', 0.035); tone(1568, 0.1, 'square', 0.035, 0, 0.05); },
    heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.12, 'triangle', 0.12, 0, i * 0.07)); },
    click() { tone(660, 0.06, 'triangle', 0.12); },
    buy() { [660, 880, 1175].forEach((f, i) => tone(f, 0.12, 'square', 0.06, 0, i * 0.05)); noise(0.1, 0.1, 2500, 'highpass', 0.12); },
    no() { tone(200, 0.18, 'sawtooth', 0.08, 140); },
    horn() { tone(196, 0.6, 'sawtooth', 0.07, 0); tone(147, 0.6, 'sawtooth', 0.05, 0, 0.05); },
    clear() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.3, 'triangle', 0.16, 0, i * 0.1)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'triangle', 0.16, 0, i * 0.16)); },
  };
}
