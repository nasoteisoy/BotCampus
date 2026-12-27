// Web Audio synthesizer for Blind Wire (role-aware SFX & Spotter tone cues)
(function () {
  let ctx = null;
  let muted = false;

  function getCtx() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function beep(freq, dur, type = "sine", gainVal = 0.16, delay = 0) {
    const c = getCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  const BlindAudio = {
    isMuted() { return muted; },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    playClick() {
      beep(320, 0.05, "triangle", 0.12);
    },
    playBrailleTick() {
      beep(180, 0.03, "triangle", 0.07);
      beep(920, 0.025, "square", 0.035, 0.02);
    },
    playSnip() {
      beep(780, 0.04, "sawtooth", 0.11, 0);
      beep(220, 0.06, "square", 0.08, 0.03);
    },
    playSwitch() {
      beep(460, 0.04, "square", 0.09, 0);
      beep(300, 0.04, "triangle", 0.08, 0.03);
    },
    playTick(urgent) {
      beep(urgent ? 980 : 620, 0.035, "square", urgent ? 0.09 : 0.045);
    },
    playSolved() {
      beep(523.25, 0.11, "sine", 0.15, 0);
      beep(659.25, 0.11, "sine", 0.15, 0.1);
      beep(783.99, 0.18, "sine", 0.17, 0.2);
    },
    playStrike() {
      beep(155, 0.22, "sawtooth", 0.2, 0);
      beep(115, 0.28, "sawtooth", 0.2, 0.16);
    },
    playBoom() {
      beep(95, 0.55, "sawtooth", 0.25, 0);
      beep(62, 0.7, "square", 0.22, 0.12);
    },
    // Plays a 3-note Spotter audio cue sequence with callback for visual highlight
    playToneSequence(seq, onStep) {
      seq.forEach((tone, idx) => {
        const baseDelay = idx * 0.48;
        if (onStep) {
          setTimeout(() => onStep(idx), baseDelay * 1000);
        }
        if (tone === "LOW") {
          beep(240, 0.3, "triangle", 0.2, baseDelay);
        } else if (tone === "MID") {
          beep(440, 0.3, "sine", 0.2, baseDelay);
        } else if (tone === "HIGH") {
          beep(740, 0.3, "sine", 0.18, baseDelay);
        } else if (tone === "PULSE") {
          beep(540, 0.11, "square", 0.14, baseDelay);
          beep(540, 0.11, "square", 0.14, baseDelay + 0.16);
        }
      });
      if (onStep) {
        setTimeout(() => onStep(-1), seq.length * 480 + 180);
      }
    },
    speak(text) {
      if (muted || typeof window.speechSynthesis === "undefined") return;
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 1.02;
        window.speechSynthesis.speak(u);
      } catch (_) {}
    }
  };

  window.BlindAudio = BlindAudio;
})();
