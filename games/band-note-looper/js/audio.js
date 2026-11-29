/** Web Audio engine: iOS unlock, lookahead scheduler, 6 distinct synths. */
import { midiToFreq, stepDuration, stepsPerLoop, guitarVoicing, triad } from './scales.js';

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD = 0.12;

function driveCurve(amount) {
  const n = 2048;
  const curve = new Float32Array(n);
  const k = amount;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

function env(gain, t, att, peak, dec, end, rel) {
  const g = gain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(0.0001, t);
  g.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + Math.max(0.004, att));
  const hold = Math.max(t + att, t + dec);
  if (end > hold) g.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.55), end);
  g.exponentialRampToValueAtTime(0.0001, end + rel);
}

export function createEngine() {
  let ctx = null;
  let master = null;
  let comp = null;
  let unlocked = false;
  let timerId = 0;
  let playing = false;
  let nextStepTime = 0;
  let currentStep = 0;
  let startCtxTime = 0;
  let stepDur = stepDuration(96);
  let totalSteps = 16;
  let onStep = null;
  const violinVoices = new Map();
  const soloVoices = new Map();
  let leadDelay = null;
  const buses = Object.create(null);

  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);

  function ensure() {
    if (!AC) return null;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.85;
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.003;
      comp.release.value = 0.12;
      master.connect(comp);
      comp.connect(ctx.destination);
      leadDelay = ctx.createDelay(0.4);
      leadDelay.delayTime.value = 0.16;
      const fb = ctx.createGain();
      fb.gain.value = 0.22;
      const delayFilter = ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 2200;
      leadDelay.connect(delayFilter);
      delayFilter.connect(fb);
      fb.connect(leadDelay);
      const delayOut = ctx.createGain();
      delayOut.gain.value = 0.22;
      delayFilter.connect(delayOut);
      delayOut.connect(master);
      leadDelay._out = delayOut;
    }
    return ctx;
  }

  async function unlock() {
    const c = ensure();
    if (!c) return false;
    try {
      unlocked = true;
      if (c.state === 'suspended') await c.resume();
      const buf = c.createBuffer(1, 1, c.sampleRate);
      const src = c.createBufferSource();
      src.buffer = buf;
      src.connect(c.destination);
      src.start(0);
      return true;
    } catch (_) {
      return false;
    }
  }

  function layerGain(vol, mute) {
    if (mute) return 0;
    return Math.max(0, Math.min(1, vol)) * 0.9;
  }

  function playPiano(midi, time, vel, dest) {
    const c = ctx;
    const f = midiToFreq(midi);
    const o1 = c.createOscillator();
    const o2 = c.createOscillator();
    const o3 = c.createOscillator();
    o1.type = 'triangle';
    o2.type = 'sine';
    o3.type = 'sine';
    o1.frequency.setValueAtTime(f, time);
    o2.frequency.setValueAtTime(f * 2, time);
    o3.frequency.setValueAtTime(f * 3, time);
    const f1 = c.createBiquadFilter();
    f1.type = 'lowpass';
    const open = 1800 + vel * 1400 + (midi - 40) * 12;
    f1.frequency.setValueAtTime(open, time);
    f1.frequency.exponentialRampToValueAtTime(420, time + 0.35);
    f1.Q.value = 0.7;
    const g = c.createGain();
    const peak = vel * 0.28;
    const decay = 0.55 + (100 - midi) * 0.012;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(peak, time + 0.006);
    g.gain.exponentialRampToValueAtTime(peak * 0.35, time + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    const g2 = c.createGain();
    g2.gain.value = 0.28;
    const g3 = c.createGain();
    g3.gain.value = 0.08;
    o1.connect(f1);
    o2.connect(g2);
    g2.connect(f1);
    o3.connect(g3);
    g3.connect(f1);
    f1.connect(g);
    g.connect(dest);
    // hammer click
    const noise = c.createBufferSource();
    noise.buffer = noiseBuf(c, 0.04);
    const ng = c.createGain();
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2000;
    ng.gain.setValueAtTime(vel * 0.12, time);
    ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.03);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(dest);
    noise.start(time);
    noise.stop(time + 0.05);
    o1.start(time);
    o2.start(time);
    o3.start(time);
    const stopAt = time + decay + 0.02;
    o1.stop(stopAt);
    o2.stop(stopAt);
    o3.stop(stopAt);
  }

  function playBass(midi, time, vel, dest) {
    const c = ctx;
    const f = midiToFreq(midi);
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 1.07, time);
    o.frequency.exponentialRampToValueAtTime(f, time + 0.028);
    const sub = c.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(f, time);
    const filt = c.createBiquadFilter();
    filt.type = 'lowpass';
    filt.Q.value = 7;
    filt.frequency.setValueAtTime(160, time);
    filt.frequency.exponentialRampToValueAtTime(2200, time + 0.01);
    filt.frequency.exponentialRampToValueAtTime(140, time + 0.14);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(vel * 0.55, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
    const sg = c.createGain();
    sg.gain.value = vel * 0.22;
    o.connect(filt);
    filt.connect(g);
    g.connect(dest);
    sub.connect(sg);
    sg.connect(dest);
    o.start(time);
    sub.start(time);
    o.stop(time + 0.26);
    sub.stop(time + 0.26);
  }

  function playKick(time, vel, dest) {
    const c = ctx;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, time);
    o.frequency.exponentialRampToValueAtTime(42, time + 0.09);
    const g = c.createGain();
    g.gain.setValueAtTime(vel * 0.95, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.32);
    o.connect(g);
    g.connect(dest);
    o.start(time);
    o.stop(time + 0.34);
    const click = c.createOscillator();
    click.type = 'square';
    click.frequency.value = 60;
    const cg = c.createGain();
    cg.gain.setValueAtTime(vel * 0.2, time);
    cg.gain.exponentialRampToValueAtTime(0.0001, time + 0.016);
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 500;
    click.connect(hp);
    hp.connect(cg);
    cg.connect(dest);
    click.start(time);
    click.stop(time + 0.03);
  }

  function playSnare(time, vel, dest) {
    const c = ctx;
    const noise = c.createBufferSource();
    noise.buffer = noiseBuf(c, 0.25);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 0.9;
    const ng = c.createGain();
    ng.gain.setValueAtTime(vel * 0.55, time);
    ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(dest);
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(180, time);
    o.frequency.exponentialRampToValueAtTime(120, time + 0.08);
    const og = c.createGain();
    og.gain.setValueAtTime(vel * 0.35, time);
    og.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);
    o.connect(og);
    og.connect(dest);
    noise.start(time);
    noise.stop(time + 0.22);
    o.start(time);
    o.stop(time + 0.12);
  }

  function playHat(time, vel, dest) {
    const c = ctx;
    const noise = c.createBufferSource();
    noise.buffer = noiseBuf(c, 0.12);
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const ng = c.createGain();
    ng.gain.setValueAtTime(vel * 0.28, time);
    ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(dest);
    noise.start(time);
    noise.stop(time + 0.08);
  }

  function playClap(time, vel, dest) {
    const c = ctx;
    const bursts = [0, 0.012, 0.024, 0.048];
    for (const off of bursts) {
      const noise = c.createBufferSource();
      noise.buffer = noiseBuf(c, 0.15);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1200;
      bp.Q.value = 0.7;
      const g = c.createGain();
      const t = time + off;
      const peak = vel * (off === bursts[bursts.length - 1] ? 0.5 : 0.28);
      g.gain.setValueAtTime(peak, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (off === bursts[bursts.length - 1] ? 0.18 : 0.04));
      noise.connect(bp);
      bp.connect(g);
      g.connect(dest);
      noise.start(t);
      noise.stop(t + 0.2);
    }
  }

  function playRhythm(notes, time, vel, dest, spreadMs, dir) {
    const c = ctx;
    const voiced = guitarVoicing(notes);
    const ordered = dir === 'up' ? voiced.slice().reverse() : voiced;
    const spread = Math.max(0.003, (spreadMs || 16) / 1000);
    ordered.forEach((midi, i) => {
      const t = time + i * spread;
      const f = midiToFreq(midi);
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      const filt = c.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 620 + i * 80;
      filt.Q.value = 1.1;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2600, t);
      lp.frequency.exponentialRampToValueAtTime(900, t + 0.18);
      const g = c.createGain();
      const peak = vel * 0.22 * (1 - i * 0.06);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      o.connect(filt);
      filt.connect(lp);
      lp.connect(g);
      g.connect(dest);
      o.start(t);
      o.stop(t + 0.32);
    });
  }

  function playSolo(midi, time, vel, dest, dur) {
    const c = ctx;
    const f = midiToFreq(midi);
    const o1 = c.createOscillator();
    const o2 = c.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'triangle';
    o1.frequency.setValueAtTime(f * 0.98, time);
    o1.frequency.exponentialRampToValueAtTime(f, time + 0.02);
    o2.frequency.setValueAtTime(f, time);
    const mix = c.createGain();
    const g2 = c.createGain();
    g2.gain.value = 0.45;
    o1.connect(mix);
    o2.connect(g2);
    g2.connect(mix);
    const shaper = c.createWaveShaper();
    shaper.curve = driveCurve(3.2);
    shaper.oversample = '2x';
    const pre = c.createGain();
    pre.gain.value = 1.15;
    const presence = c.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 2100;
    presence.Q.value = 1.2;
    presence.gain.value = 5;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 4200;
    const g = c.createGain();
    const length = Math.max(0.18, dur || 0.35);
    env(g, time, 0.012, vel * 0.28, 0.08, time + length, 0.12);
    mix.connect(pre);
    pre.connect(shaper);
    shaper.connect(presence);
    presence.connect(lp);
    lp.connect(g);
    g.connect(dest);
    if (leadDelay) g.connect(leadDelay);
    o1.start(time);
    o2.start(time);
    const stopAt = time + length + 0.16;
    o1.stop(stopAt);
    o2.stop(stopAt);
  }

  function startViolin(midi, time, vel, dest, dur) {
    stopViolin(midi, time, true);
    const c = ctx;
    const f = midiToFreq(midi);
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, time);
    const lfo = c.createOscillator();
    lfo.frequency.setValueAtTime(5.4, time);
    const lfoGain = c.createGain();
    lfoGain.gain.setValueAtTime(0, time);
    lfoGain.gain.linearRampToValueAtTime(f * 0.006, time + 0.28);
    lfo.connect(lfoGain);
    lfoGain.connect(o.frequency);
    const filt = c.createBiquadFilter();
    filt.type = 'lowpass';
    filt.Q.value = 0.9;
    filt.frequency.setValueAtTime(900, time);
    filt.frequency.linearRampToValueAtTime(2400, time + 0.22);
    const g = c.createGain();
    const length = Math.max(0.2, dur);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vel * 0.22, time + 0.14);
    g.gain.setValueAtTime(vel * 0.22, time + Math.max(0.14, length - 0.12));
    g.gain.linearRampToValueAtTime(0.0001, time + length + 0.1);
    o.connect(filt);
    filt.connect(g);
    g.connect(dest);
    o.start(time);
    lfo.start(time);
    const stopAt = time + length + 0.14;
    o.stop(stopAt);
    lfo.stop(stopAt);
    violinVoices.set(midi, { o, lfo, g, dest, stopAt });
  }

  function stopViolin(midi, time, immediate) {
    const v = violinVoices.get(midi);
    if (!v) return;
    try {
      const t = Math.max(time, ctx.currentTime);
      if (immediate) {
        v.g.gain.cancelScheduledValues(t);
        v.g.gain.setValueAtTime(Math.max(0.0001, v.g.gain.value), t);
        v.g.gain.linearRampToValueAtTime(0.0001, t + 0.04);
      }
    } catch (_) {}
    violinVoices.delete(midi);
  }

  function noiseBuf(c, seconds) {
    const len = Math.max(1, Math.floor(c.sampleRate * seconds));
    const b = c.createBuffer(1, len, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  function makeBus(id, vol, mute) {
    let g = buses[id];
    if (!g) {
      g = ctx.createGain();
      g.connect(master);
      buses[id] = g;
    }
    g.gain.setTargetAtTime(layerGain(vol, mute), ctx.currentTime, 0.01);
    return g;
  }

  function notesAt(list, step) {
    const out = [];
    if (!list) return out;
    for (const ev of list) if (ev.s === step) out.push(ev);
    return out;
  }

  function hasSame(list, step, midi, total) {
    return list.some((ev) => ev.s === ((step % total) + total) % total && ev.n === midi);
  }

  function runLength(list, step, midi, total) {
    let n = 0;
    for (let i = 0; i < total; i++) {
      const s = step + i;
      if (s >= total) break;
      if (!hasSame(list, s, midi, total)) break;
      n++;
    }
    return Math.max(1, n);
  }

  function scheduleStep(step, time, song) {
    const L = song.layers;
    // piano
    if (L.piano && !L.piano.mute) {
      const bus = makeBus('piano', L.piano.vol, false);
      for (const ev of notesAt(L.piano.notes, step)) playPiano(ev.n, time, 0.85, bus);
    }
    // drums
    if (L.drums && !L.drums.mute) {
      const bus = makeBus('drums', L.drums.vol, false);
      for (const ev of notesAt(L.drums.hits, step)) {
        if (ev.d === 'kick') playKick(time, 0.95, bus);
        else if (ev.d === 'snare') playSnare(time, 0.85, bus);
        else if (ev.d === 'hat') playHat(time, 0.7, bus);
        else if (ev.d === 'clap') playClap(time, 0.8, bus);
      }
    }
    // bass
    if (L.bass && !L.bass.mute) {
      const bus = makeBus('bass', L.bass.vol, false);
      for (const ev of notesAt(L.bass.notes, step)) playBass(ev.n, time, 0.9, bus);
    }
    // rhythm guitar
    if (L.rhythm && !L.rhythm.mute) {
      const evs = notesAt(L.rhythm.chords, step);
      if (evs.length) {
        const bus = makeBus('rhythm', L.rhythm.vol, false);
        const ev = evs[0];
        const notes = ev.notes || triad(song.key, song.scale, ev.deg, L.rhythm.octave ?? 3);
        playRhythm(notes, time, 0.85, bus, L.rhythm.spread ?? 16, ev.dir || 'down');
      }
    }
    // solo guitar — tie consecutive same pitches
    if (L.solo && !L.solo.mute) {
      const list = L.solo.notes || [];
      const evs = notesAt(list, step);
      const bus = evs.length ? makeBus('solo', L.solo.vol, false) : null;
      for (const ev of evs) {
        const prev = step - 1;
        if (prev >= 0 && hasSame(list, prev, ev.n, totalSteps)) continue;
        const len = runLength(list, step, ev.n, totalSteps) * stepDur;
        playSolo(ev.n, time, 0.85, bus, len);
      }
    }
    // violin — slow attack, ties within the loop
    if (L.violin && !L.violin.mute) {
      const list = L.violin.notes || [];
      const evs = notesAt(list, step);
      const bus = evs.length ? makeBus('violin', L.violin.vol, false) : null;
      for (const ev of evs) {
        const prev = step - 1;
        if (prev >= 0 && hasSame(list, prev, ev.n, totalSteps)) continue;
        const len = runLength(list, step, ev.n, totalSteps) * stepDur;
        startViolin(ev.n, time, 0.85, bus, len);
      }
    }
    if (typeof onStep === 'function') onStep(step, time);
  }

  let songRef = null;

  function tick() {
    if (!playing || !ctx) return;
    const horizon = ctx.currentTime + SCHEDULE_AHEAD;
    while (nextStepTime < horizon) {
      scheduleStep(currentStep, nextStepTime, songRef);
      nextStepTime += stepDur;
      currentStep = (currentStep + 1) % totalSteps;
    }
    timerId = window.setTimeout(tick, LOOKAHEAD_MS);
  }

  function play(song) {
    if (!ensure()) return false;
    unlocked = true;
    if (ctx.state === 'suspended') ctx.resume();
    songRef = song;
    stepDur = stepDuration(song.bpm);
    totalSteps = stepsPerLoop(song.bars);
    currentStep = 0;
    playing = true;
    const now = ctx.currentTime;
    startCtxTime = now + 0.06;
    nextStepTime = startCtxTime;
    tick();
    return true;
  }

  function stop() {
    playing = false;
    if (timerId) {
      clearTimeout(timerId);
      timerId = 0;
    }
    violinVoices.clear();
    soloVoices.clear();
    currentStep = 0;
  }

  function updateSong(song) {
    songRef = song;
    if (!song) return;
    stepDur = stepDuration(song.bpm);
    totalSteps = stepsPerLoop(song.bars);
    if (currentStep >= totalSteps) currentStep = currentStep % totalSteps;
    if (ctx) {
      for (const id of ['piano', 'drums', 'bass', 'rhythm', 'solo', 'violin']) {
        const L = song.layers?.[id];
        if (buses[id] && L) buses[id].gain.setTargetAtTime(layerGain(L.vol, L.mute), ctx.currentTime, 0.02);
      }
    }
  }

  function preview(kind, payload, song) {
    if (!ensure()) return;
    unlocked = true;
    if (ctx.state === 'suspended') ctx.resume();
    const s = song || songRef;
    const t = ctx.currentTime + 0.01;
    if (kind === 'piano') playPiano(payload, t, 0.9, makeBus('piano', s?.layers.piano.vol ?? 0.7, false));
    else if (kind === 'bass') playBass(payload, t, 0.9, makeBus('bass', s?.layers.bass.vol ?? 0.8, false));
    else if (kind === 'solo') playSolo(payload, t, 0.9, makeBus('solo', s?.layers.solo.vol ?? 0.65, false), 0.4);
    else if (kind === 'violin') startViolin(payload, t, 0.9, makeBus('violin', s?.layers.violin.vol ?? 0.6, false), 0.7);
    else if (kind === 'drum') {
      const bus = makeBus('drums', s?.layers.drums.vol ?? 0.8, false);
      if (payload === 'kick') playKick(t, 0.95, bus);
      else if (payload === 'snare') playSnare(t, 0.85, bus);
      else if (payload === 'hat') playHat(t, 0.7, bus);
      else if (payload === 'clap') playClap(t, 0.8, bus);
    } else if (kind === 'rhythm') {
      const notes = payload.notes || triad(s.key, s.scale, payload.deg, s.layers.rhythm.octave ?? 3);
      playRhythm(notes, t, 0.9, makeBus('rhythm', s?.layers.rhythm.vol ?? 0.65, false), s?.layers.rhythm.spread ?? 16, payload.dir || 'down');
    }
  }

  function getPlayhead() {
    if (!playing || !ctx) return { step: 0, frac: 0, playing: false, time: 0 };
    const elapsed = Math.max(0, ctx.currentTime - startCtxTime);
    const loopDur = stepDur * totalSteps;
    const pos = loopDur > 0 ? elapsed % loopDur : 0;
    const exact = stepDur > 0 ? pos / stepDur : 0;
    return { step: exact % totalSteps, frac: exact % 1, playing: true, time: ctx.currentTime, stepDur, totalSteps, startCtxTime };
  }

  function dispose() {
    stop();
    if (ctx) {
      try { ctx.close(); } catch (_) {}
      ctx = null;
    }
  }

  return {
    unlock,
    play,
    stop,
    updateSong,
    preview,
    getPlayhead,
    isPlaying: () => playing,
    isUnlocked: () => unlocked,
    getContext: () => ctx,
    setOnStep: (fn) => { onStep = fn; },
    dispose,
  };
}
