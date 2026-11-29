import {
  NOTE_NAMES, SCALES, SCALE_IDS, DRUMS,
  scaleMidi, chordLabel, triad, stepsPerLoop, isBlackKey, noteName,
} from './scales.js';
import { createEngine } from './audio.js';
import { STARTERS, blankSong, cloneSong } from './presets.js';

const STORE = 'botcampus:band-note-looper';
const HINT_KEY = 'botcampus:band-note-looper:hint';
const PREFIX = 'BNL1.';

const LAYER_META = [
  { id: 'piano',  label: 'Piano',  hint: 'Piano. Tap a square or a piano key.', color: 'var(--piano)' },
  { id: 'drums',  label: 'Drums',  hint: 'Kick, snare, hat and clap.', color: 'var(--drums)' },
  { id: 'bass',   label: 'Bass',   hint: 'Bouncy pluck bass.', color: 'var(--bass)' },
  { id: 'rhythm', label: 'Rhythm', hint: 'Guitar chords. Tap again to switch down or up strum.', color: 'var(--rhythm)' },
  { id: 'solo',   label: 'Solo',   hint: 'Lead guitar with a bit of drive.', color: 'var(--solo)' },
  { id: 'violin', label: 'Violin', hint: 'Bowed notes. Fill nearby squares to hold a note.', color: 'var(--violin)' },
];

const MONO = new Set(['bass', 'solo', 'violin']);

const $ = (id) => document.getElementById(id);
const engine = createEngine();

let song = cloneSong(STARTERS[0]);
let selectedLayer = 'bass';
let selectedStep = 0;
let raf = 0;

function defaultLayer(id) {
  if (id === 'drums') return { mute: false, vol: 0.82, hits: [] };
  if (id === 'rhythm') return { mute: false, vol: 0.62, octave: 3, spread: 18, chords: [] };
  const oct = id === 'bass' ? 1 : id === 'solo' ? 3 : 4;
  return { mute: false, vol: 0.7, octave: oct, notes: [] };
}

function ensureLayers(s) {
  for (const m of LAYER_META) {
    if (!s.layers[m.id]) s.layers[m.id] = defaultLayer(m.id);
  }
  return s;
}

function layer() {
  return song.layers[selectedLayer];
}

function totalSteps() {
  return stepsPerLoop(song.bars);
}

function pitchedRows() {
  const L = layer();
  const oct = L.octave ?? 4;
  return scaleMidi(song.key, song.scale, oct, oct + 1).slice().reverse();
}

function rhythmRows() {
  const steps = SCALES[song.scale]?.steps || SCALES.major.steps;
  const oct = song.layers.rhythm.octave ?? 3;
  return steps.map((_, i) => ({ deg: i, ...chordLabel(song.key, song.scale, i, oct) }));
}

function readStore() {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return { loops: {} };
    const data = JSON.parse(raw);
    return { loops: data.loops || {} };
  } catch (_) {
    return { loops: {} };
  }
}

function writeStore(data) {
  localStorage.setItem(STORE, JSON.stringify({ v: 1, loops: data.loops }));
}

function compactSong(s) {
  const packNotes = (arr) => (arr || []).map((e) => [e.s, e.n]);
  const packHits = (arr) => (arr || []).map((e) => [e.s, e.d]);
  const packChords = (arr) => (arr || []).map((e) => [e.s, e.deg, e.dir === 'up' ? 'u' : 'd']);
  const L = s.layers;
  return {
    v: 1, name: s.name, b: s.bpm, n: s.bars, k: s.key, sc: s.scale,
    L: {
      piano:  { m: +!!L.piano.mute, v: Math.round(L.piano.vol * 100), o: L.piano.octave, n: packNotes(L.piano.notes) },
      drums:  { m: +!!L.drums.mute, v: Math.round(L.drums.vol * 100), n: packHits(L.drums.hits) },
      bass:   { m: +!!L.bass.mute, v: Math.round(L.bass.vol * 100), o: L.bass.octave, n: packNotes(L.bass.notes) },
      rhythm: { m: +!!L.rhythm.mute, v: Math.round(L.rhythm.vol * 100), o: L.rhythm.octave, sp: L.rhythm.spread, n: packChords(L.rhythm.chords) },
      solo:   { m: +!!L.solo.mute, v: Math.round(L.solo.vol * 100), o: L.solo.octave, n: packNotes(L.solo.notes) },
      violin: { m: +!!L.violin.mute, v: Math.round(L.violin.vol * 100), o: L.violin.octave, n: packNotes(L.violin.notes) },
    },
  };
}

function expandSong(p) {
  if (!p || typeof p !== 'object') return null;
  const notes = (arr) => (arr || []).map((e) => ({ s: e[0], n: e[1] }));
  const hits = (arr) => (arr || []).map((e) => ({ s: e[0], d: e[1] }));
  const chords = (arr) => (arr || []).map((e) => ({ s: e[0], deg: e[1], dir: e[2] === 'u' ? 'up' : 'down' }));
  const L = p.L || {};
  const s = blankSong(p.name || 'Loop');
  s.bpm = p.b ?? p.bpm ?? 96;
  s.bars = p.n ?? p.bars ?? 1;
  s.key = p.k ?? p.key ?? 0;
  s.scale = p.sc ?? p.scale ?? 'minor';
  if (!SCALES[s.scale]) s.scale = 'minor';
  const take = (id, extra) => {
    const src = L[id] || {};
    Object.assign(s.layers[id], extra, {
      mute: !!(src.m || src.mute),
      vol: src.v != null ? src.v / 100 : (src.vol ?? s.layers[id].vol),
      octave: src.o ?? src.octave ?? s.layers[id].octave,
    });
  };
  take('piano'); s.layers.piano.notes = notes(L.piano?.n);
  take('drums'); s.layers.drums.hits = hits(L.drums?.n);
  take('bass'); s.layers.bass.notes = notes(L.bass?.n);
  take('rhythm'); s.layers.rhythm.chords = chords(L.rhythm?.n); s.layers.rhythm.spread = L.rhythm?.sp ?? 18;
  take('solo'); s.layers.solo.notes = notes(L.solo?.n);
  take('violin'); s.layers.violin.notes = notes(L.violin?.n);
  return ensureLayers(s);
}

function toShareCode(s) {
  const json = JSON.stringify(compactSong(s));
  const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return PREFIX + b64;
}

function fromShareCode(code) {
  if (!code) return null;
  let raw = String(code).trim();
  const hash = raw.indexOf('#');
  if (hash >= 0) raw = raw.slice(hash + 1);
  const q = raw.match(/[?&]loop=([^&]+)/);
  if (q) raw = decodeURIComponent(q[1]);
  if (raw.startsWith(PREFIX)) raw = raw.slice(PREFIX.length);
  try {
    const pad = raw.length % 4 === 0 ? '' : '='.repeat(4 - (raw.length % 4));
    const json = decodeURIComponent(escape(atob(raw.replace(/-/g, '+').replace(/_/g, '/') + pad)));
    return expandSong(JSON.parse(json));
  } catch (_) {
    return null;
  }
}

function shareUrl(s) {
  const base = location.origin + location.pathname;
  return base + '#' + toShareCode(s);
}

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 1600);
}

function applyKeyDelta(delta) {
  if (!delta) return;
  const shift = (arr) => { for (const e of arr || []) e.n += delta; };
  shift(song.layers.piano.notes);
  shift(song.layers.bass.notes);
  shift(song.layers.solo.notes);
  shift(song.layers.violin.notes);
}

async function unlockAudio() {
  await engine.unlock();
}

function setSong(next, { keepPlay } = {}) {
  song = ensureLayers(cloneSong(next));
  if (selectedStep >= totalSteps()) selectedStep = 0;
  engine.updateSong(song);
  renderAll();
  if (engine.isPlaying() && !keepPlay) {
    engine.stop();
    engine.play(song);
  }
}

function renderAll() {
  renderBars();
  renderTempo();
  renderLayers();
  renderLayerCtrls();
  renderTheory();
  renderGrid({ scrollToNotes: true });
  renderKeys();
  syncPlayBtn();
}

function renderBars() {
  document.querySelectorAll('.bar-btn').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.bars) === song.bars));
  });
}

function renderTempo() {
  $('bpm').value = String(song.bpm);
  $('bpm-val').textContent = String(song.bpm);
}

function renderLayers() {
  const root = $('layers');
  root.innerHTML = LAYER_META.map((m) => {
    const L = song.layers[m.id];
    const on = selectedLayer === m.id;
    return `<button type="button" class="layer-tab${L.mute ? ' muted' : ''}" role="tab" data-layer="${m.id}" aria-selected="${on}" style="--lc:${m.color}" title="${m.hint}">
      <span class="swatch"></span>${m.label}<i class="mute-dot"></i>
    </button>`;
  }).join('');
}

function meta() {
  return LAYER_META.find((m) => m.id === selectedLayer);
}

function renderLayerCtrls() {
  const L = layer();
  const m = meta();
  const muteOn = !!L.mute;
  let extra = '';
  if (selectedLayer === 'rhythm') {
    extra = `<label class="strum"><span>Strum</span><input id="spread" type="range" min="4" max="40" value="${L.spread ?? 18}" aria-label="Strum spread"></label>`;
  }
  const octHidden = selectedLayer === 'drums' ? 'hidden' : '';
  $('oct-wrap').hidden = selectedLayer === 'drums';
  $('oct-val').textContent = String(L.octave ?? 4);
  $('layer-ctrls').innerHTML = `
    <button type="button" class="mute-btn icon-btn" id="btn-mute" aria-pressed="${muteOn}" title="Mute ${m.label}">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">${muteOn
        ? '<path fill="currentColor" d="M4 9v6h4l5 4V5L8 9H4zm12.5 3l3.5 3.5-1.4 1.4L15 13.4l-3.6 3.5-1.4-1.4 3.5-3.5-3.5-3.5 1.4-1.4 3.6 3.5 3.6-3.5 1.4 1.4z"/>'
        : '<path fill="currentColor" d="M4 9v6h4l5 4V5L8 9H4zm11 3a4 4 0 0 0-2-3.4v6.8A4 4 0 0 0 15 12zm-2-8v2a7 7 0 0 1 0 12v2a9 9 0 0 0 0-16z"/>'}</svg>
      <span>${muteOn ? 'Muted' : 'Mute'}</span>
    </button>
    <label class="vol"><span>Vol</span><input id="vol" type="range" min="0" max="100" value="${Math.round((L.vol ?? 0.7) * 100)}" aria-label="${m.label} volume"></label>
    ${extra}
    <button type="button" class="clear-btn icon-btn" id="btn-clear" title="Clear this instrument">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M6 7h12v2H6V7zm2 3h8l-1 11H9L8 10zm3-6h2l1 2h4v2H6V6h4l1-2z"/></svg>
      <span>Clear</span>
    </button>`;
  $('oct-wrap').style.visibility = octHidden ? 'hidden' : 'visible';
}

function renderTheory() {
  const keySel = $('sel-key');
  if (!keySel.options.length) {
    keySel.innerHTML = NOTE_NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
    $('sel-scale').innerHTML = SCALE_IDS.map((id) => `<option value="${id}">${SCALES[id].label}</option>`).join('');
  }
  keySel.value = String(song.key);
  $('sel-scale').value = song.scale;
}

function renderGrid(opts = {}) {
  const grid = $('grid');
  const steps = totalSteps();
  const colW = 'var(--cell-w)';
  grid.style.gridTemplateColumns = `var(--lab-w) repeat(${steps}, ${colW})`;
  grid.style.setProperty('--lc', meta().color);

  let rows;
  if (selectedLayer === 'drums') rows = DRUMS.map((d) => ({ kind: 'drum', id: d.id, label: d.label }));
  else if (selectedLayer === 'rhythm') rows = rhythmRows().map((c) => ({ kind: 'chord', id: c.deg, label: c.roman, sub: c.name }));
  else rows = pitchedRows().map((midi) => ({ kind: 'note', id: midi, label: noteName(midi) }));

  const parts = [];
  parts.push(`<div class="g-lab corner"></div>`);
  for (let s = 0; s < steps; s++) {
    const beat = s % 4 === 0;
    const num = beat ? String((s % 16) / 4 + 1) : '';
    const selHd = s === selectedStep ? ' sel' : '';
    parts.push(`<button type="button" class="g-hd${beat ? ' beat' : ''}${selHd}" data-sel="${s}">${num}</button>`);
  }

  const L = layer();
  for (const row of rows) {
    const sub = row.sub ? `<br><span style="color:var(--ink);font-size:9px">${row.sub}</span>` : '';
    parts.push(`<div class="g-lab">${row.label}${sub}</div>`);
    for (let s = 0; s < steps; s++) {
      const on = isOn(L, row, s);
      const dir = on && selectedLayer === 'rhythm' ? on : '';
      const beat = s % 4 === 0;
      const bar = s % 16 === 0 && s > 0;
      const sel = s === selectedStep ? ' g-colsel' : '';
      parts.push(`<button type="button" class="g-cell${beat ? ' beat' : ''}${bar ? ' bar' : ''}${on ? ' on' : ''}${dir ? ' ' + dir : ''}${sel}" data-step="${s}" data-row="${row.id}" data-kind="${row.kind}" aria-pressed="${!!on}"></button>`);
    }
  }
  grid.innerHTML = parts.join('');

  const head = $('playhead');
  head.style.left = 'var(--lab-w)';
  positionPlayhead(engine.getPlayhead().step || selectedStep);
  if (opts.scrollToNotes) requestAnimationFrame(() => requestAnimationFrame(scrollGridToNotes));
}

function scrollGridToNotes() {
  const sc = $('grid-scroll');
  const ons = [...sc.querySelectorAll('.g-cell.on')];
  if (!ons.length) return;
  const counts = new Map();
  for (const c of ons) counts.set(c.dataset.row, (counts.get(c.dataset.row) || 0) + 1);
  let best = ons[0].dataset.row, n = 0;
  for (const [k, v] of counts) if (v > n) { n = v; best = k; }
  const cell = ons.find((c) => c.dataset.row === best);
  if (!cell) return;
  const top = cell.offsetTop;
  const view = sc.clientHeight;
  const mid = top - view / 2 + cell.offsetHeight / 2;
  sc.scrollTop = Math.max(0, Math.min(sc.scrollHeight - view, mid));
  if (cell.offsetTop + cell.offsetHeight > sc.scrollTop + view) {
    sc.scrollTop = cell.offsetTop + cell.offsetHeight - view + 8;
  }
  if (cell.offsetTop < sc.scrollTop + 24) sc.scrollTop = Math.max(0, cell.offsetTop - 24);
}

function isOn(L, row, step) {
  if (row.kind === 'drum') return (L.hits || []).some((e) => e.s === step && e.d === row.id) ? 'on' : '';
  if (row.kind === 'chord') {
    const ev = (L.chords || []).find((e) => e.s === step && e.deg === row.id);
    return ev ? ev.dir : '';
  }
  return (L.notes || []).some((e) => e.s === step && e.n === row.id) ? 'on' : '';
}

function positionPlayhead(exactStep) {
  const head = $('playhead');
  const grid = $('grid');
  const steps = totalSteps();
  if (!engine.isPlaying()) {
    head.hidden = true;
    return;
  }
  head.hidden = false;
  const lab = 52;
  const w = (grid.scrollWidth - lab) / steps;
  const x = lab + (exactStep % steps) * w;
  head.style.left = `${x}px`;
  head.style.width = '3px';
  const sc = $('grid-scroll');
  const pad = 24;
  if (x < sc.scrollLeft + lab + pad) sc.scrollLeft = Math.max(0, x - lab - pad);
  else if (x > sc.scrollLeft + sc.clientWidth - pad) sc.scrollLeft = x - sc.clientWidth + pad + w;
}

function renderKeys() {
  const wrap = $('keys-wrap');
  if (selectedLayer === 'drums') {
    wrap.innerHTML = `<div class="pads" style="--lc:var(--drums)">${DRUMS.map((d) =>
      `<button type="button" class="pad" data-drum="${d.id}"><strong>${d.label}</strong></button>`
    ).join('')}</div>`;
    return;
  }
  if (selectedLayer === 'rhythm') {
    const rows = rhythmRows();
    wrap.innerHTML = `<div class="chords" style="--lc:var(--rhythm)">${rows.map((c) =>
      `<button type="button" class="chord" data-deg="${c.deg}"><strong>${c.roman}</strong><small>${c.name}</small></button>`
    ).join('')}</div>`;
    return;
  }
  const L = layer();
  const oct = L.octave ?? 4;
  const lo = (oct + 1) * 12 + song.key;
  const hi = lo + 12;
  const scaleSet = new Set(scaleMidi(song.key, song.scale, oct, oct + 1));
  const whites = [];
  for (let m = lo; m <= hi; m++) if (!isBlackKey(m)) whites.push(m);
  const blackHtml = [];
  const whiteHtml = whites.map((m) => {
    const inS = scaleSet.has(m) ? ' in-scale' : '';
    return `<button type="button" class="pkey${inS}" data-midi="${m}">${noteName(m).replace(/\d+$/, '')}</button>`;
  }).join('');
  // place black keys between whites
  const whiteIndex = new Map(whites.map((m, i) => [m, i]));
  for (let m = lo; m <= hi; m++) {
    if (!isBlackKey(m)) continue;
    // sit over the gap after the previous white
    const prev = m - 1;
    const idx = whiteIndex.get(prev);
    if (idx == null) continue;
    const left = ((idx + 1) / whites.length) * 100;
    const width = 100 / whites.length * 0.7;
    const inS = scaleSet.has(m) ? ' in-scale' : '';
    blackHtml.push(`<button type="button" class="pkey black${inS}" data-midi="${m}" style="left:calc(${left}% - ${width / 2}%);width:${width}%"></button>`);
  }
  wrap.innerHTML = `<div class="piano">${whiteHtml}${blackHtml.join('')}</div>`;
}

function syncPlayBtn() {
  const on = engine.isPlaying();
  const btn = $('btn-play');
  btn.setAttribute('aria-pressed', String(on));
  btn.setAttribute('aria-label', on ? 'Stop' : 'Play');
  btn.querySelector('.play-lbl').textContent = on ? 'Stop' : 'Play';
}

function toggleNote(step, midi, { preview = true } = {}) {
  const L = layer();
  L.notes = L.notes || [];
  const i = L.notes.findIndex((e) => e.s === step && e.n === midi);
  if (i >= 0) L.notes.splice(i, 1);
  else {
    if (MONO.has(selectedLayer)) L.notes = L.notes.filter((e) => e.s !== step);
    L.notes.push({ s: step, n: midi });
    if (preview) engine.preview(selectedLayer, midi, song);
  }
}

function toggleDrum(step, id, { preview = true } = {}) {
  const L = song.layers.drums;
  L.hits = L.hits || [];
  const i = L.hits.findIndex((e) => e.s === step && e.d === id);
  if (i >= 0) L.hits.splice(i, 1);
  else {
    L.hits.push({ s: step, d: id });
    if (preview) engine.preview('drum', id, song);
  }
}

function cycleChord(step, deg, { preview = true, forceDir } = {}) {
  const L = song.layers.rhythm;
  L.chords = L.chords || [];
  const i = L.chords.findIndex((e) => e.s === step);
  const existing = i >= 0 ? L.chords[i] : null;
  let dir;
  if (forceDir) {
    if (existing && existing.deg === deg && existing.dir === forceDir) {
      L.chords.splice(i, 1);
      renderGrid();
      return;
    }
    dir = forceDir;
  } else if (!existing || existing.deg !== deg) dir = 'down';
  else if (existing.dir === 'down') dir = 'up';
  else {
    L.chords.splice(i, 1);
    renderGrid();
    return;
  }
  if (i >= 0) L.chords.splice(i, 1);
  L.chords.push({ s: step, deg, dir });
  if (preview) engine.preview('rhythm', { deg, dir, notes: triad(song.key, song.scale, deg, L.octave ?? 3) }, song);
  renderGrid();
}

function clearLayer() {
  const L = layer();
  if (selectedLayer === 'drums') L.hits = [];
  else if (selectedLayer === 'rhythm') L.chords = [];
  else L.notes = [];
  renderGrid();
  toast('Cleared ' + meta().label);
}

async function togglePlay() {
  await unlockAudio();
  if (engine.isPlaying()) {
    engine.stop();
    syncPlayBtn();
    positionPlayhead(0);
    return;
  }
  const ok = engine.play(song);
  if (!ok) {
    toast('Tap Play again to start sound');
    return;
  }
  syncPlayBtn();
  loopHead();
}

function loopHead() {
  cancelAnimationFrame(raf);
  const tick = () => {
    if (!engine.isPlaying()) {
      syncPlayBtn();
      positionPlayhead(0);
      return;
    }
    const ph = engine.getPlayhead();
    positionPlayhead(ph.step);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

function closeSheet() {
  $('sheet').hidden = true;
  $('sheet-bg').hidden = true;
}

function openSheet(title, html) {
  const sheet = $('sheet');
  sheet.innerHTML = `<h2>${title}</h2>${html}`;
  sheet.hidden = false;
  $('sheet-bg').hidden = false;
}

function openStarters() {
  openSheet('Starters', `<ul class="list">${STARTERS.map((s, i) =>
    `<li><button type="button" class="pick" data-starter="${i}">${s.name}<span class="sub">${s.bpm} BPM · ${s.bars} bars · ${NOTE_NAMES[s.key]} ${SCALES[s.scale].label}</span></button></li>`
  ).join('')}</ul>`);
}

function openSave() {
  openSheet('Save', `<div class="row"><input id="save-name" type="text" maxlength="40" value="${escapeAttr(song.name || 'Loop')}" aria-label="Name"><button type="button" class="gold" id="save-go">Save</button></div>`);
  const input = $('save-name');
  input.focus();
  input.select();
}

function openLoad() {
  const { loops } = readStore();
  const names = Object.keys(loops).sort((a, b) => (loops[b].savedAt || 0) - (loops[a].savedAt || 0));
  if (!names.length) {
    openSheet('Load', `<p style="color:var(--muted);font-weight:800">No saved loops yet.</p>`);
    return;
  }
  openSheet('Load', `<ul class="list">${names.map((name) => {
    const s = loops[name];
    return `<li class="row"><button type="button" class="pick" data-load="${escapeAttr(name)}">${escapeHtml(name)}<span class="sub">${s.bpm} BPM · ${s.bars} bars</span></button><button type="button" class="del" data-del="${escapeAttr(name)}" aria-label="Delete ${escapeAttr(name)}">Del</button></li>`;
  }).join('')}</ul>`);
}

function openShare() {
  const code = toShareCode(song);
  const url = shareUrl(song);
  openSheet('Share', `
    <div class="row"><button type="button" class="gold" id="copy-link" style="flex:1">Copy link</button>
    <button type="button" class="ghost" id="copy-code" style="flex:1">Copy code</button></div>
    <label class="sel"><span>Code</span><textarea id="share-code" readonly>${code}</textarea></label>
    <p style="margin:10px 0 6px;font-size:11px;font-weight:800;color:var(--muted);text-transform:uppercase">Paste a code</p>
    <div class="row"><textarea id="import-code" placeholder="BNL1.…" aria-label="Paste code"></textarea></div>
    <button type="button" class="gold" id="import-go" style="width:100%">Load code</button>
    <p id="share-url" hidden>${escapeHtml(url)}</p>`);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s) { return escapeHtml(s); }

function saveNamed(name) {
  const n = (name || '').trim().slice(0, 40);
  if (!n) { toast('Type a name'); return; }
  song.name = n;
  const data = readStore();
  data.loops[n] = { ...compactSong(song), savedAt: Date.now() };
  writeStore(data);
  closeSheet();
  toast('✓ Saved');
}

function loadNamed(name) {
  const data = readStore();
  const p = data.loops[name];
  if (!p) return;
  const next = expandSong(p);
  if (next) {
    if (engine.isPlaying()) engine.stop();
    setSong(next);
    toast('Loaded');
    closeSheet();
  }
}

function deleteNamed(name) {
  const data = readStore();
  delete data.loops[name];
  writeStore(data);
  openLoad();
  toast('Deleted');
}

let tapTimes = [];
function tapTempo() {
  const now = performance.now();
  tapTimes = tapTimes.filter((t) => now - t < 2500);
  tapTimes.push(now);
  $('btn-tap').classList.add('armed');
  clearTimeout(tapTempo._t);
  tapTempo._t = setTimeout(() => $('btn-tap').classList.remove('armed'), 400);
  if (tapTimes.length < 2) return;
  const diffs = [];
  for (let i = 1; i < tapTimes.length; i++) diffs.push(tapTimes[i] - tapTimes[i - 1]);
  const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  const bpm = Math.round(60000 / avg);
  song.bpm = Math.max(60, Math.min(180, bpm));
  engine.updateSong(song);
  renderTempo();
}

function transposeKey(nextKey) {
  const delta = nextKey - song.key;
  song.key = nextKey;
  applyKeyDelta(delta);
  engine.updateSong(song);
  renderTheory();
  renderGrid();
  renderKeys();
}

function bind() {
  document.addEventListener('pointerdown', () => { unlockAudio(); }, { once: true, capture: true });

  document.querySelectorAll('.bar-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      song.bars = Number(btn.dataset.bars);
      if (selectedStep >= totalSteps()) selectedStep = 0;
      engine.updateSong(song);
      renderBars();
      renderGrid();
    });
  });

  $('bpm').addEventListener('input', (e) => {
    song.bpm = Number(e.target.value);
    engine.updateSong(song);
    renderTempo();
  });
  $('btn-tap').addEventListener('click', tapTempo);

  $('layers').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-layer]');
    if (!btn) return;
    selectedLayer = btn.dataset.layer;
    renderLayers();
    renderLayerCtrls();
    renderGrid({ scrollToNotes: true });
    renderKeys();
  });

  $('layer-ctrls').addEventListener('input', (e) => {
    const L = layer();
    if (e.target.id === 'vol') {
      L.vol = Number(e.target.value) / 100;
    } else if (e.target.id === 'spread') {
      L.spread = Number(e.target.value);
    }
    engine.updateSong(song);
  });
  $('layer-ctrls').addEventListener('click', (e) => {
    if (e.target.closest('#btn-mute')) {
      layer().mute = !layer().mute;
      engine.updateSong(song);
      renderLayers();
      renderLayerCtrls();
    } else if (e.target.closest('#btn-clear')) {
      clearLayer();
    }
  });

  $('sel-key').addEventListener('change', (e) => transposeKey(Number(e.target.value)));
  $('sel-scale').addEventListener('change', (e) => {
    song.scale = e.target.value;
    engine.updateSong(song);
    renderGrid({ scrollToNotes: true });
    renderKeys();
  });
  $('oct-down').addEventListener('click', () => shiftOct(-1));
  $('oct-up').addEventListener('click', () => shiftOct(1));

  $('grid').addEventListener('click', (e) => {
    const hd = e.target.closest('[data-sel]');
    if (hd) {
      selectedStep = Number(hd.dataset.sel);
      renderGrid();
      return;
    }
    const cell = e.target.closest('[data-step]');
    if (!cell) return;
    const step = Number(cell.dataset.step);
    const kind = cell.dataset.kind;
    const row = cell.dataset.row;
    selectedStep = step;
    if (kind === 'drum') toggleDrum(step, row);
    else if (kind === 'chord') cycleChord(step, Number(row));
    else toggleNote(step, Number(row));
    renderGrid();
  });

  $('keys-wrap').addEventListener('pointerdown', (e) => {
    const drum = e.target.closest('[data-drum]');
    const chord = e.target.closest('[data-deg]');
    const key = e.target.closest('[data-midi]');
    if (drum) {
      drum.classList.add('hit');
      toggleDrum(selectedStep, drum.dataset.drum);
      renderGrid();
    } else if (chord) {
      chord.classList.add('hit');
      cycleChord(selectedStep, Number(chord.dataset.deg));
    } else if (key) {
      key.classList.add('hit');
      const midi = Number(key.dataset.midi);
      toggleNote(selectedStep, midi);
      renderGrid();
    }
  });
  $('keys-wrap').addEventListener('pointerup', (e) => {
    const hit = e.target.closest('.hit');
    if (hit) hit.classList.remove('hit');
  });
  $('keys-wrap').addEventListener('pointerleave', (e) => {
    const hit = e.target.closest('.hit');
    if (hit) hit.classList.remove('hit');
  });

  $('btn-play').addEventListener('click', togglePlay);
  $('btn-starters').addEventListener('click', openStarters);
  $('btn-save').addEventListener('click', openSave);
  $('btn-load').addEventListener('click', openLoad);
  $('btn-share').addEventListener('click', openShare);
  $('sheet-bg').addEventListener('click', closeSheet);

  $('sheet').addEventListener('click', (e) => {
    const starter = e.target.closest('[data-starter]');
    const load = e.target.closest('[data-load]');
    const del = e.target.closest('[data-del]');
    if (starter) {
      if (engine.isPlaying()) engine.stop();
      setSong(STARTERS[Number(starter.dataset.starter)]);
      selectedLayer = 'bass';
      closeSheet();
      toast(song.name);
      return;
    }
    if (load) { loadNamed(load.dataset.load); return; }
    if (del) { deleteNamed(del.dataset.del); return; }
    if (e.target.id === 'save-go') { saveNamed($('save-name').value); return; }
    if (e.target.id === 'copy-link') { copyText(shareUrl(song), 'Link copied'); return; }
    if (e.target.id === 'copy-code') { copyText(toShareCode(song), 'Code copied'); return; }
    if (e.target.id === 'import-go') {
      const next = fromShareCode($('import-code').value);
      if (!next) { toast('Could not read that code'); return; }
      if (engine.isPlaying()) engine.stop();
      setSong(next);
      closeSheet();
      toast('Loaded');
    }
  });
  $('sheet').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'save-name') saveNamed(e.target.value);
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowRight') {
      selectedStep = (selectedStep + 1) % totalSteps();
      renderGrid();
    } else if (e.key === 'ArrowLeft') {
      selectedStep = (selectedStep - 1 + totalSteps()) % totalSteps();
      renderGrid();
    } else if (e.key === 'Escape') closeSheet();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && engine.getContext()?.state === 'suspended') {
      engine.unlock();
    }
  });

  $('hint-ok').addEventListener('click', () => {
    $('hint').hidden = true;
    try { localStorage.setItem(HINT_KEY, '1'); } catch (_) {}
  });
}

function shiftOct(delta) {
  const L = layer();
  if (selectedLayer === 'drums') return;
  const next = Math.max(1, Math.min(6, (L.octave ?? 4) + delta));
  if (next === L.octave) return;
  const midiDelta = (next - L.octave) * 12;
  L.octave = next;
  if (selectedLayer === 'rhythm') {
    /* chords follow the layer octave when played */
  } else if (L.notes) {
    for (const ev of L.notes) ev.n += midiDelta;
  }
  renderLayerCtrls();
  renderGrid({ scrollToNotes: true });
  renderKeys();
}

async function copyText(text, ok) {
  try {
    await navigator.clipboard.writeText(text);
    toast(ok);
  } catch (_) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast(ok);
    } catch (err) {
      toast('Copy failed');
    }
  }
}

function showHintIfNeeded() {
  try {
    if (localStorage.getItem(HINT_KEY)) return;
  } catch (_) {}
  $('hint').hidden = false;
}

function bootFromUrl() {
  const fromHash = fromShareCode(location.hash || location.search);
  if (fromHash) {
    song = ensureLayers(fromHash);
    return true;
  }
  return false;
}

function exposeTestHook() {
  const q = new URLSearchParams(location.search);
  if (q.get('dev') !== '1' && location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') return;
  window.__looper = {
    get song() { return song; },
    setSong,
    engine,
    toShareCode: () => toShareCode(song),
    fromShareCode,
    selectedLayer: () => selectedLayer,
    selectLayer: (id) => { selectedLayer = id; renderAll(); },
    play: togglePlay,
    stop: () => { engine.stop(); syncPlayBtn(); },
    getPlayhead: () => engine.getPlayhead(),
    saveNamed,
    loadNamed,
    readStore,
    STARTERS,
  };
}

ensureLayers(song);
if (!bootFromUrl()) song = ensureLayers(cloneSong(STARTERS[0]));
bind();
renderAll();
showHintIfNeeded();
exposeTestHook();
