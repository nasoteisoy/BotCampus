(function (global) {
  "use strict";

  let ctx = null;
  let muted = false;
  let lastShotTime = 0;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playNoiseBurst(duration, freq, gainVal, q) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const bufSize = Math.max(1, Math.floor(c.sampleRate * duration));
    const buf = c.createBuffer(1, bufSize, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.35));
    }
    const src = c.createBufferSource();
    src.buffer = buf;

    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q || 1.2, now);

    const gain = c.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(now);
  }

  function playTone(freq, endFreq, duration, type, gainVal) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    const gain = c.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  const audio = {
    unlock() {
      ensureContext();
    },
    setMuted(v) {
      muted = !!v;
    },
    isMuted() {
      return muted;
    },
    order() {
      playTone(540, 760, 0.075, "triangle", 0.09);
    },
    select() {
      playTone(420, 480, 0.05, "sine", 0.06);
    },
    shot(heavy) {
      const now = performance.now();
      if (now - lastShotTime < 42) return;
      lastShotTime = now;
      if (heavy) {
        playNoiseBurst(0.075, 680, 0.11, 0.9);
      } else {
        playNoiseBurst(0.05, 1150, 0.07, 1.3);
      }
    },
    ambush() {
      playNoiseBurst(0.11, 1450, 0.16, 0.8);
      playTone(880, 440, 0.14, "sawtooth", 0.08);
    },
    breach() {
      playNoiseBurst(0.16, 360, 0.18, 0.7);
    },
    victory() {
      playTone(440, 440, 0.18, "triangle", 0.1);
      setTimeout(() => playTone(554, 554, 0.18, "triangle", 0.1), 110);
      setTimeout(() => playTone(659, 659, 0.34, "triangle", 0.12), 220);
    },
    defeat() {
      playTone(310, 220, 0.25, "sawtooth", 0.08);
      setTimeout(() => playTone(210, 150, 0.38, "sawtooth", 0.08), 180);
    }
  };

  global.CL3_AUDIO = audio;
})(window);
