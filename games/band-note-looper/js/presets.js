/** Starter loops. Offbeat bass is the lead groove. */

function emptyLayers() {
  return {
    piano:  { mute: false, vol: 0.7,  octave: 4, notes: [] },
    drums:  { mute: false, vol: 0.82, hits: [] },
    bass:   { mute: false, vol: 0.88, octave: 1, notes: [] },
    rhythm: { mute: false, vol: 0.62, octave: 3, spread: 18, chords: [] },
    solo:   { mute: false, vol: 0.64, octave: 3, notes: [] },
    violin: { mute: false, vol: 0.58, octave: 4, notes: [] },
  };
}

function n(s, midi) { return { s, n: midi }; }
function h(s, d) { return { s, d }; }
function c(s, deg, dir) { return { s, deg, dir }; }

export function blankSong(name = 'Loop') {
  return {
    name,
    bpm: 96,
    bars: 1,
    key: 0,
    scale: 'minor',
    layers: emptyLayers(),
  };
}

const OFFBEAT = {
  name: 'Offbeat',
  bpm: 98,
  bars: 2,
  key: 9, // A
  scale: 'minor',
  layers: {
    piano: {
      mute: false, vol: 0.42, octave: 4,
      notes: [
        n(0, 57), n(0, 60), n(0, 64), // A3 C4 E4
        n(16, 57), n(16, 60), n(16, 64),
        n(24, 53), n(24, 57), n(24, 60), // F3 A3 C4
      ],
    },
    drums: {
      mute: false, vol: 0.84,
      hits: [
        h(0, 'kick'), h(8, 'kick'), h(16, 'kick'), h(24, 'kick'), h(14, 'kick'), h(30, 'kick'),
        h(4, 'snare'), h(12, 'snare'), h(20, 'snare'), h(28, 'snare'),
        h(0, 'hat'), h(2, 'hat'), h(4, 'hat'), h(6, 'hat'),
        h(8, 'hat'), h(10, 'hat'), h(12, 'hat'), h(14, 'hat'),
        h(16, 'hat'), h(18, 'hat'), h(20, 'hat'), h(22, 'hat'),
        h(24, 'hat'), h(26, 'hat'), h(28, 'hat'), h(30, 'hat'),
        h(12, 'clap'), h(28, 'clap'),
      ],
    },
    bass: {
      mute: false, vol: 0.9, octave: 1,
      // Offbeats only: the "and" of each beat — bouncy pluck
      notes: [
        n(2, 33), n(6, 33), n(10, 45), n(14, 33),
        n(18, 33), n(22, 40), n(26, 43), n(30, 33),
      ],
    },
    rhythm: {
      mute: false, vol: 0.58, octave: 3, spread: 16,
      // Upstrokes on the offbeats (ska / reggae feel)
      chords: [
        c(2, 0, 'up'), c(6, 0, 'up'), c(10, 0, 'up'), c(14, 0, 'up'),
        c(18, 5, 'up'), c(22, 5, 'up'), c(26, 5, 'up'), c(30, 6, 'up'),
      ],
    },
    solo: { mute: false, vol: 0.6, octave: 3, notes: [n(24, 57), n(26, 60), n(28, 64), n(30, 57)] },
    violin: { mute: false, vol: 0.4, octave: 4, notes: [n(16, 69), n(17, 69), n(18, 69), n(19, 69), n(20, 69), n(21, 69), n(22, 69), n(23, 69)] },
  },
};

const BLUES = {
  name: 'Blues',
  bpm: 88,
  bars: 2,
  key: 0, // C
  scale: 'blues',
  layers: {
    piano: {
      mute: false, vol: 0.62, octave: 3,
      notes: [
        n(0, 48), n(0, 51), n(0, 55),
        n(4, 48), n(6, 51),
        n(8, 48), n(8, 53), n(8, 55),
        n(12, 51), n(14, 48),
        n(16, 46), n(16, 50), n(16, 53),
        n(20, 46), n(24, 48), n(24, 51), n(24, 55),
        n(28, 43), n(30, 46),
      ],
    },
    drums: {
      mute: false, vol: 0.8,
      hits: [
        h(0, 'kick'), h(3, 'kick'), h(8, 'kick'), h(10, 'kick'),
        h(16, 'kick'), h(19, 'kick'), h(24, 'kick'), h(26, 'kick'),
        h(4, 'snare'), h(12, 'snare'), h(20, 'snare'), h(28, 'snare'),
        h(0, 'hat'), h(2, 'hat'), h(4, 'hat'), h(6, 'hat'),
        h(8, 'hat'), h(10, 'hat'), h(12, 'hat'), h(14, 'hat'),
        h(16, 'hat'), h(18, 'hat'), h(20, 'hat'), h(22, 'hat'),
        h(24, 'hat'), h(26, 'hat'), h(28, 'hat'), h(30, 'hat'),
        h(4, 'clap'), h(20, 'clap'),
      ],
    },
    bass: {
      mute: false, vol: 0.86, octave: 1,
      notes: [
        n(0, 36), n(3, 36), n(6, 39), n(8, 41), n(11, 42), n(14, 43),
        n(16, 34), n(19, 34), n(22, 38), n(24, 36), n(27, 36), n(30, 34),
      ],
    },
    rhythm: {
      mute: false, vol: 0.5, octave: 3, spread: 20,
      chords: [
        c(0, 0, 'down'), c(8, 0, 'down'),
        c(16, 4, 'down'), c(24, 0, 'down'),
      ],
    },
    solo: {
      mute: false, vol: 0.7, octave: 3,
      notes: [
        n(8, 60), n(10, 63), n(12, 65), n(14, 66),
        n(24, 67), n(26, 65), n(28, 63), n(30, 60),
      ],
    },
    violin: { mute: false, vol: 0.35, octave: 4, notes: [n(16, 70), n(17, 70), n(18, 70), n(19, 70)] },
  },
};

const BALLAD = {
  name: 'Ballad',
  bpm: 72,
  bars: 2,
  key: 5, // F
  scale: 'major',
  layers: {
    piano: {
      mute: false, vol: 0.72, octave: 3,
      notes: [
        n(0, 53), n(2, 57), n(4, 60), n(6, 65),
        n(8, 53), n(10, 57), n(12, 60),
        n(16, 48), n(18, 52), n(20, 55), n(22, 60),
        n(24, 50), n(26, 53), n(28, 57), n(30, 62),
      ],
    },
    drums: {
      mute: false, vol: 0.48,
      hits: [
        h(0, 'kick'), h(8, 'kick'), h(16, 'kick'), h(24, 'kick'),
        h(4, 'snare'), h(20, 'snare'),
        h(0, 'hat'), h(4, 'hat'), h(8, 'hat'), h(12, 'hat'),
        h(16, 'hat'), h(20, 'hat'), h(24, 'hat'), h(28, 'hat'),
      ],
    },
    bass: {
      mute: false, vol: 0.7, octave: 1,
      notes: [n(0, 29), n(8, 29), n(16, 24), n(24, 26)],
    },
    rhythm: {
      mute: false, vol: 0.28, octave: 3, spread: 28,
      chords: [c(0, 0, 'down'), c(16, 4, 'down'), c(24, 5, 'down')],
    },
    solo: { mute: false, vol: 0.35, octave: 4, notes: [n(24, 69), n(26, 72), n(28, 69)] },
    violin: {
      mute: false, vol: 0.7, octave: 4,
      notes: [
        n(0, 65), n(1, 65), n(2, 65), n(3, 65), n(4, 65), n(5, 65), n(6, 65), n(7, 65),
        n(8, 64), n(9, 64), n(10, 64), n(11, 64), n(12, 64), n(13, 64), n(14, 64), n(15, 64),
        n(16, 60), n(17, 60), n(18, 60), n(19, 60), n(20, 60), n(21, 60), n(22, 60), n(23, 60),
        n(24, 62), n(25, 62), n(26, 62), n(27, 62), n(28, 62), n(29, 62), n(30, 62), n(31, 62),
      ],
    },
  },
};

const DRIVE = {
  name: 'Drive',
  bpm: 118,
  bars: 2,
  key: 4, // E
  scale: 'minpent',
  layers: {
    piano: { mute: true, vol: 0.3, octave: 4, notes: [] },
    drums: {
      mute: false, vol: 0.88,
      hits: [
        h(0, 'kick'), h(4, 'kick'), h(8, 'kick'), h(12, 'kick'),
        h(16, 'kick'), h(20, 'kick'), h(24, 'kick'), h(28, 'kick'),
        h(4, 'snare'), h(12, 'snare'), h(20, 'snare'), h(28, 'snare'),
        h(0, 'hat'), h(2, 'hat'), h(4, 'hat'), h(6, 'hat'),
        h(8, 'hat'), h(10, 'hat'), h(12, 'hat'), h(14, 'hat'),
        h(16, 'hat'), h(18, 'hat'), h(20, 'hat'), h(22, 'hat'),
        h(24, 'hat'), h(26, 'hat'), h(28, 'hat'), h(30, 'hat'),
        h(14, 'clap'), h(30, 'clap'),
      ],
    },
    bass: {
      mute: false, vol: 0.86, octave: 1,
      notes: [
        n(0, 28), n(2, 28), n(4, 28), n(8, 28), n(10, 31), n(12, 35),
        n(16, 28), n(18, 28), n(20, 26), n(24, 28), n(28, 31),
      ],
    },
    rhythm: {
      mute: false, vol: 0.55, octave: 3, spread: 10,
      chords: [
        c(0, 0, 'down'), c(4, 0, 'down'), c(8, 0, 'down'), c(12, 3, 'down'),
        c(16, 0, 'down'), c(20, 0, 'down'), c(24, 4, 'down'), c(28, 0, 'down'),
      ],
    },
    solo: {
      mute: false, vol: 0.74, octave: 3,
      notes: [
        n(0, 52), n(1, 52), n(2, 52), n(4, 55), n(6, 59), n(8, 52), n(10, 55), n(12, 59), n(14, 62),
        n(16, 52), n(17, 52), n(18, 52), n(20, 55), n(22, 54), n(24, 52), n(28, 47), n(30, 50),
      ],
    },
    violin: { mute: false, vol: 0.3, octave: 4, notes: [] },
  },
};

export const STARTERS = [OFFBEAT, BLUES, BALLAD, DRIVE];

export function cloneSong(song) {
  return JSON.parse(JSON.stringify(song));
}
