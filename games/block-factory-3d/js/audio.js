// Block Factory 3D - synthesized Web Audio sounds
let ctx = null, master = null, muted = false;
let engineOsc = null, engineGain = null, engineFilter = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.6;
  master.connect(ctx.destination);
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.6; if (m) engineStop(); }
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', vol = 0.3, slide = 0, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol = 0.3, freq = 1200, type = 'lowpass', delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const n = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t);
}

export const sfx = {
  chop() { noise(0.09, 0.5, 900); tone(140, 0.12, 'triangle', 0.35, -60); },
  thud() { noise(0.12, 0.5, 400); tone(90, 0.16, 'sine', 0.5, -40); },
  clink() { tone(1400, 0.08, 'square', 0.12, -300); noise(0.08, 0.35, 3000, 'highpass'); tone(90, 0.12, 'sine', 0.35, -30); },
  place() { tone(220, 0.1, 'triangle', 0.4, -80); noise(0.07, 0.3, 1500); tone(660, 0.08, 'sine', 0.15, 200, 0.02); },
  remove() { tone(400, 0.18, 'sawtooth', 0.15, -250); noise(0.15, 0.3, 800); },
  build() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.28, 0, i * 0.09)); noise(0.3, 0.12, 5000, 'highpass', 0.1); },
  pickup() { tone(880, 0.1, 'sine', 0.22, 200); tone(1320, 0.14, 'sine', 0.2, 100, 0.07); },
  deny() { tone(180, 0.18, 'square', 0.12, -40); },
  hop() { tone(300, 0.15, 'sine', 0.25, 300); },
  honk() { tone(420, 0.25, 'sawtooth', 0.18); tone(520, 0.25, 'sawtooth', 0.14); },
  blast() { noise(0.5, 0.8, 600); tone(70, 0.5, 'sine', 0.6, -30); },
  tap() { tone(700, 0.05, 'sine', 0.12); },
};

export function engineStart(kind) {
  if (!ctx || muted || engineOsc) return;
  engineOsc = ctx.createOscillator();
  engineOsc.type = kind === 'tank' ? 'sawtooth' : 'square';
  engineOsc.frequency.value = kind === 'tank' ? 45 : 70;
  engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 300;
  engineGain = ctx.createGain(); engineGain.gain.value = 0.06;
  engineOsc.connect(engineFilter); engineFilter.connect(engineGain); engineGain.connect(master);
  engineOsc.start();
}
export function engineSet(speed, boost) {
  if (!engineOsc) return;
  const t = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(60 + Math.abs(speed) * 9 + (boost ? 30 : 0), t, 0.1);
  engineGain.gain.setTargetAtTime(0.05 + Math.min(0.06, Math.abs(speed) * 0.006), t, 0.1);
}
export function engineStop() {
  if (!engineOsc) return;
  try { engineOsc.stop(); } catch (e) {}
  engineOsc.disconnect(); engineOsc = null; engineGain = null;
}
