/** Key, scale, chord and note helpers. Pure functions, no DOM. */

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const SCALES = {
  major:      { label: 'Major',  steps: [0, 2, 4, 5, 7, 9, 11] },
  minor:      { label: 'Minor',  steps: [0, 2, 3, 5, 7, 8, 10] },
  pentatonic: { label: 'Pent.',  steps: [0, 2, 4, 7, 9] },
  minpent:    { label: 'Min pent', steps: [0, 3, 5, 7, 10] },
  blues:      { label: 'Blues',  steps: [0, 3, 5, 6, 7, 10] },
  dorian:     { label: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
};

export const SCALE_IDS = Object.keys(SCALES);

export const DRUMS = [
  { id: 'kick',  label: 'Kick' },
  { id: 'snare', label: 'Snare' },
  { id: 'hat',   label: 'Hat' },
  { id: 'clap',  label: 'Clap' },
];

export function midiToFreq(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function noteName(midi) {
  const m = ((midi % 12) + 12) % 12;
  return NOTE_NAMES[m] + (Math.floor(midi / 12) - 1);
}

export function clampMidi(m) {
  return Math.max(12, Math.min(108, m | 0));
}

/** MIDI notes of a scale from the tonic in `fromOct` up to the tonic in `toOct` (inclusive). */
export function scaleMidi(rootPc, scaleId, fromOct, toOct) {
  const steps = SCALES[scaleId]?.steps || SCALES.major.steps;
  const out = [];
  for (let oct = fromOct; oct <= toOct; oct++) {
    const base = (oct + 1) * 12 + rootPc;
    for (const s of steps) {
      if (oct === toOct && s > 0) break;
      out.push(clampMidi(base + s));
    }
  }
  return out;
}

/** Triad for a scale degree (0-based), notes in the given octave of the root. */
export function triad(rootPc, scaleId, degree, octave) {
  const steps = SCALES[scaleId]?.steps || SCALES.major.steps;
  const n = steps.length;
  const d0 = ((degree % n) + n) % n;
  const octBase = (octave + 1) * 12 + rootPc;
  const deg = [d0, d0 + 2, d0 + 4];
  return deg.map((d) => clampMidi(octBase + steps[d % n] + 12 * Math.floor(d / n)));
}

export function chordQuality(notes) {
  const r = notes[0];
  const i1 = notes[1] - r;
  const i2 = notes[2] - r;
  if (i1 === 4 && i2 === 7) return 'maj';
  if (i1 === 3 && i2 === 7) return 'min';
  if (i1 === 3 && i2 === 6) return 'dim';
  if (i1 === 4 && i2 === 8) return 'aug';
  return '';
}

const ROMAN_MAJ = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const ROMAN_MIN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];

export function romanNumeral(degree, quality) {
  const i = ((degree % 7) + 7) % 7;
  const base = quality === 'maj' || quality === 'aug' ? ROMAN_MAJ[i] : ROMAN_MIN[i];
  if (quality === 'dim') return base + '°';
  if (quality === 'aug') return base + '+';
  return base;
}

export function chordLabel(rootPc, scaleId, degree, octave) {
  const notes = triad(rootPc, scaleId, degree, octave);
  const q = chordQuality(notes);
  return {
    roman: romanNumeral(degree, q),
    name: noteName(notes[0]).replace(/\d+$/, '') + (q === 'maj' ? '' : q === 'min' ? 'm' : q === 'dim' ? '°' : q === 'aug' ? '+' : ''),
    quality: q,
    notes,
  };
}

/** Guitar-ish 4-note voicing: triad + octave, nudged into a mid range. */
export function guitarVoicing(notes) {
  let v = notes.slice(0, 3);
  let root = v[0];
  while (root < 48) {
    v = v.map((n) => n + 12);
    root += 12;
  }
  while (root > 64) {
    v = v.map((n) => n - 12);
    root -= 12;
  }
  v.push(v[0] + 12);
  return v.map(clampMidi);
}

export function stepsPerLoop(bars) {
  return Math.max(1, bars | 0) * 16;
}

export function stepDuration(bpm) {
  return 60 / Math.max(40, bpm) / 4;
}

export function isBlackKey(midi) {
  const p = ((midi % 12) + 12) % 12;
  return p === 1 || p === 3 || p === 6 || p === 8 || p === 10;
}
