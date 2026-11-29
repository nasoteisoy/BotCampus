// Sprite-stack racers: game flow, lobby, online sync, rendering, juice.
'use strict';
const C = SSCore, N = SSNet, WLD = SSWorld;
const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- icons ----------
const IC = {
  car: '<path d="M4 16v-4l2-5h12l2 5v4"/><path d="M4 16h16"/><circle cx="7.5" cy="17" r="1.8"/><circle cx="16.5" cy="17" r="1.8"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-4 3-6 7-6s7 2 7 6"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c3 0 5 1.5 5 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v4M21 12v3"/>',
  enter: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  bot: '<rect x="5" y="8" width="14" height="11" rx="3"/><circle cx="9.5" cy="13" r="1.2"/><circle cx="14.5" cy="13" r="1.2"/><path d="M12 8V4M10 4h4"/>',
  exit: '<path d="M6 6l12 12M18 6L6 18"/>',
  flag: '<path d="M6 21V4M6 5h12l-2 4 2 4H6"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  redo: '<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>',
  trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 14v4M8 20h8"/>',
  crown: '<path d="M4 18l-1-10 5 4 4-7 4 7 5-4-1 10z"/>',
  uturn: '<path d="M17 20V10a5 5 0 0 0-10 0v4M3 11l4 4 4-4"/>',
  warn: '<path d="M12 4l9 16H3zM12 10v4M12 17v.5"/>',
  vol: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8l1.8-1.8M18 6l1.8-1.8"/>',
  pause: '<path d="M7 5v14M17 5v14" stroke-width="3.2"/>',
  pads: '<rect x="3" y="9" width="6" height="6" rx="1"/><rect x="15" y="9" width="6" height="6" rx="1"/><rect x="9" y="3" width="6" height="6" rx="1"/><rect x="9" y="15" width="6" height="6" rx="1"/>',
  stick: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/>',
  dual: '<circle cx="7" cy="12" r="5"/><circle cx="17" cy="12" r="5"/>',
  steerL: '<path d="M3 12h9M8 8l-5 4 5 4"/><circle cx="18" cy="12" r="4"/>',
  steerR: '<circle cx="6" cy="12" r="4"/><path d="M12 12h9M16 8l5 4-5 4"/>',
  snail: '<ellipse cx="14" cy="13" rx="6.5" ry="5"/><path d="M7 13H3l1.5 3M20 15l3 2M8 18h11M8 18l-1 3M18 18l1 3M14 8v2"/>',
  fast: '<path d="M4 6l6 6-6 6M12 6l6 6-6 6"/>',
  gauge: '<circle cx="12" cy="13" r="8"/><path d="M12 13L17 8M12 7v2"/>',
  trash: '<path d="M4 7h16M9 7V5h6v2M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
  sweep: '<path d="M4 20h16M7 20l2-10h6l2 10M9 10V6h6v4"/><path d="M3 5h6M14 4l6 3"/>',
};

const ic = n => '<svg class="i" viewBox="0 0 24 24">' + IC[n] + '</svg>';
document.querySelectorAll('[data-ic]').forEach(e => { e.innerHTML = ic(e.dataset.ic); });
$('bExit').innerHTML = ic('exit'); $('bCopy').innerHTML = ic('copy'); $('wrong').innerHTML = ic('uturn'); $('netw').innerHTML = ic('warn');
$('bGear').innerHTML = ic('gear'); $('bPause').innerHTML = ic('pause'); $('optClose').innerHTML = ic('play');
const warn = (el, txt) => { $(el).innerHTML = txt ? ic('warn') + '<span>' + txt + '</span>' : ''; };

// ---------- sound (tiny synth, off switch on every screen) ----------
const AU = { ctx: null, eng: null, muted: localStorage.getItem('ssr_mute') === '1' };
function auInit() {
  if (AU.ctx) { if (AU.ctx.state === 'suspended') AU.ctx.resume(); return; }
  try {
    const x = AU.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = x.createOscillator(), o2 = x.createOscillator(), g = x.createGain(), f = x.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(g); g.connect(x.destination); o.start(); o2.start(); AU.eng = { o, o2, g, f };
  } catch (e) { AU.ctx = null; }
}
function beep(f0, dur, type, vol, f1) {
  if (!AU.ctx || AU.muted) return; const x = AU.ctx, t = x.currentTime, o = x.createOscillator(), g = x.createGain();
  o.type = type || 'square'; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol || .08, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); g.connect(x.destination); o.start(t); o.stop(t + dur + .02);
}
const sfx = { tick: () => beep(440, .12, 'square', .07), go: () => beep(880, .45, 'square', .09), boost: () => beep(300, .5, 'sawtooth', .07, 1100), lap: () => { beep(660, .12, 'triangle', .1); setTimeout(() => beep(990, .2, 'triangle', .1), 110); }, fin: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, .25, 'triangle', .1), i * 120)), hit: () => beep(110, .12, 'square', .08, 60) };
function engine(v, on) {
  if (!AU.eng || !AU.ctx) return; const t = AU.ctx.currentTime, vol = AU.muted || !on ? 0 : .02 + .035 * Math.min(1, Math.abs(v) / 100);
  AU.eng.g.gain.setTargetAtTime(vol, t, .08); AU.eng.o.frequency.setTargetAtTime(48 + Math.abs(v) * 1.5, t, .08); AU.eng.o2.frequency.setTargetAtTime(24 + Math.abs(v) * .75, t, .08); AU.eng.f.frequency.setTargetAtTime(300 + Math.abs(v) * 6, t, .1);
}
const paintMute = () => document.querySelectorAll('.mute').forEach(b => { b.innerHTML = ic(AU.muted ? 'mute' : 'vol'); });
document.querySelectorAll('.mute').forEach(b => onTap(b, () => { AU.muted = !AU.muted; localStorage.setItem('ssr_mute', AU.muted ? '1' : '0'); auInit(); paintMute(); engine(0, false); }));
paintMute();
addEventListener('pointerdown', auInit, { passive: true }); addEventListener('keydown', auInit);

// ---------- canvas ----------
const view = $('view'), vctx = view.getContext('2d'), low = document.createElement('canvas'), ctx = low.getContext('2d');
let SCALE = 3, LW = 200, LH = 200;
function resize() {
  const dpr = window.devicePixelRatio || 1, pw = Math.floor(innerWidth * dpr), ph = Math.floor(innerHeight * dpr);
  SCALE = Math.max(2, Math.floor(Math.min(pw, ph) / 170));
  LW = Math.ceil(pw / SCALE); LH = Math.ceil(ph / SCALE);
  low.width = LW; low.height = LH; view.width = LW * SCALE; view.height = LH * SCALE;
  view.style.width = (LW * SCALE / dpr) + 'px'; view.style.height = (LH * SCALE / dpr) + 'px';
  ctx.imageSmoothingEnabled = false; vctx.imageSmoothingEnabled = false;
  const cf = $('cf'); cf.width = innerWidth; cf.height = innerHeight;
}
addEventListener('resize', resize);

// ---------- state ----------
const TR = C.TRACKS.map(C.buildTrack);
const S = { mode: 'boot', solo: false, code: null, pid: null, name: '', meta: null, room: null, round: 0, tr: TR[0], trI: 0, laps: 3,
  car: null, bots: {}, remotes: {}, goAt: 0, clockOff: 0, started: false, raceMs: 0, firstFinAt: 0, resultsAt: 0, wrongT: 0, cam: { x: 0, y: 0 }, close: null, patcher: null, hb: null, resume: false, esUp: true, paused: false };
const worlds = {};
const getWorld = i => worlds[i] || (worlds[i] = WLD.buildWorld(TR[i]));
const minis = TR.map(t => WLD.buildMini(t, 208));
let stack = null;
const now = () => Date.now() + S.clockOff;
const keys = { up: 0, down: 0, left: 0, right: 0 };
let upPressAt = 0;
const KM = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const press = k => { if (k === 'up' && !keys.up) upPressAt = now(); keys[k] = 1; };
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (KM[e.code]) { press(KM[e.code]); e.preventDefault(); } });
addEventListener('keyup', e => { if (KM[e.code]) { keys[KM[e.code]] = 0; e.preventDefault(); } });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; document.querySelectorAll('.btn').forEach(b => b.classList.remove('on')); });
function menuOpen() { return ['menu', 'lobby', 'results', 'opts'].some(id => $(id) && !$(id).classList.contains('hide')); }
document.querySelectorAll('.btn').forEach(b => {
  const k = b.dataset.k, on = e => { if (menuOpen() || S.mode !== 'race') return; e.preventDefault(); try { b.setPointerCapture?.(e.pointerId); } catch (x) { /* pointer already gone */ } press(k); b.classList.add('on'); }, off = () => { keys[k] = 0; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
  b.addEventListener('contextmenu', e => e.preventDefault());
});

// ---------- controls (pads vs floating joystick), saved ----------
const savedCtl = localStorage.getItem('ssr_ctl3');
const CTL = {
  mode: savedCtl === 'pads' || savedCtl === 'stick' ? savedCtl : 'dual',
  side: localStorage.getItem('ssr_steer') === 'R' ? 'R' : 'L',
  stick: { on: 0, sx: 0, sy: 0, steer: 0, up: 0, down: 0, id: null, heldUp: 0 },
  gas: { on: 0, sx: 0, sy: 0, up: 0, down: 0, id: null, heldUp: 0 },
  hand: { on: 0, sx: 0, sy: 0, steer: 0, id: null }
};
const STICK_R = 56, STICK_DEAD = 0.12;
function setControls(mode) {
  if (mode === 'pads' || mode === 'stick' || mode === 'dual') {
    CTL.mode = mode;
    localStorage.setItem('ssr_ctl3', mode);
  }
  hideSticks();
  applyControls();
}
function setSteerSide(side) {
  CTL.side = side === 'R' ? 'R' : 'L';
  localStorage.setItem('ssr_steer', CTL.side);
  hideSticks();
  applyControls();
}
function applyControls() {
  const mode = CTL.mode, racing = S.mode === 'race' && !$('hud').classList.contains('hide');
  const overlay = menuOpen();
  $('optPads').classList.toggle('gold', mode === 'pads');
  $('optStick').classList.toggle('gold', mode === 'stick');
  $('optDual').classList.toggle('gold', mode === 'dual');
  $('optSteerL').classList.toggle('gold', CTL.side !== 'R');
  $('optSteerR').classList.toggle('gold', CTL.side === 'R');
  $('steerSide').classList.toggle('hide', mode !== 'dual');
  const padOn = racing && mode === 'pads' && !overlay;
  const oneOn = racing && mode === 'stick' && !overlay;
  const twoOn = racing && mode === 'dual' && !overlay;
  $('pad').classList.toggle('hide', !padOn);
  $('touchL').classList.toggle('hide', !(oneOn || twoOn));
  $('touchR').classList.toggle('hide', !twoOn);
  if (!(oneOn || twoOn)) hideSticks();
}
function hideSticks() {
  for (const s of [CTL.stick, CTL.gas, CTL.hand]) { s.on = 0; s.up = 0; s.down = 0; s.steer = 0; s.id = null; s.heldUp = 0; }
  $('stickBaseL').style.display = 'none'; $('stickKnobL').style.transform = '';
  $('stickBaseR').style.display = 'none'; $('stickKnobR').style.transform = '';
}
function hideStick() { hideSticks(); } // older call sites (hud off, toMenu path)
function zoneRole(z) {
  if (CTL.mode !== 'dual') return 'full';
  const left = z.id === 'touchL';
  return (left === (CTL.side !== 'R')) ? 'steer' : 'gas';
}
function stickEls(z) { return z.id === 'touchR' ? { b: $('stickBaseR'), k: $('stickKnobR') } : { b: $('stickBaseL'), k: $('stickKnobL') }; }
function slotFor(role) { return role === 'gas' ? CTL.gas : role === 'steer' ? CTL.hand : CTL.stick; }
function moveStick(role, dx, dy, knob) {
  if (role === 'steer') dy = 0;
  if (role === 'gas') dx = 0;
  const l = Math.hypot(dx, dy), k = l > STICK_R ? STICK_R / l : 1, x = dx * k, y = dy * k;
  const s = slotFor(role);
  if (role === 'steer') {
    const nx = x / STICK_R;
    s.steer = Math.abs(nx) < STICK_DEAD ? 0 : nx;
  } else if (role === 'gas') {
    const ny = y / STICK_R;
    const up = ny < -STICK_DEAD ? Math.min(1, -ny) : 0, down = ny > STICK_DEAD ? Math.min(1, ny) : 0;
    if (up && !s.heldUp) { upPressAt = now(); s.heldUp = 1; }
    if (!up) s.heldUp = 0;
    s.up = up; s.down = down;
  } else {
    s.steer = Math.max(-1, Math.min(1, x / STICK_R));
    const ny = y / STICK_R;
    const up = ny < -0.28 ? 1 : 0, down = ny > 0.28 ? 1 : 0;
    if (up && !s.heldUp) { upPressAt = now(); s.heldUp = 1; }
    if (!up) s.heldUp = 0;
    s.up = up; s.down = down;
  }
  knob.style.transform = 'translate(' + x + 'px,' + y + 'px)';
}
(function setupSticks() {
  const bind = z => {
    z.addEventListener('pointerdown', e => {
      if (menuOpen() || S.mode !== 'race') return;
      if (CTL.mode !== 'stick' && CTL.mode !== 'dual') return;
      if (CTL.mode === 'stick' && z.id !== 'touchL') return;
      const role = zoneRole(z), s = slotFor(role);
      if (s.on) return;
      e.preventDefault();
      try { z.setPointerCapture(e.pointerId); } catch (x) { /* pointer gone */ }
      s.on = 1; s.id = e.pointerId; s.sx = e.clientX; s.sy = e.clientY;
      const el = stickEls(z), roleNow = role;
      el.b.classList.toggle('axis-x', roleNow === 'steer');
      el.b.classList.toggle('axis-y', roleNow === 'gas');
      el.b.style.left = s.sx + 'px'; el.b.style.top = s.sy + 'px'; el.b.style.display = 'block';
      moveStick(roleNow, 0, 0, el.k);
    });
    z.addEventListener('pointermove', e => {
      const role = zoneRole(z), s = slotFor(role);
      if (s.on && e.pointerId === s.id) { e.preventDefault(); moveStick(role, e.clientX - s.sx, e.clientY - s.sy, stickEls(z).k); }
    });
    const off = e => {
      const role = zoneRole(z), s = slotFor(role);
      if (s.on && e.pointerId === s.id) {
        s.on = 0; s.up = 0; s.down = 0; s.steer = 0; s.id = null; s.heldUp = 0;
        const el = stickEls(z); el.b.style.display = 'none'; el.k.style.transform = '';
      }
    };
    z.addEventListener('pointerup', off); z.addEventListener('pointercancel', off); z.addEventListener('lostpointercapture', off);
    z.addEventListener('contextmenu', e => e.preventDefault());
  };
  bind($('touchL')); bind($('touchR'));
})();
let optsFrom = null;
function openOpts(from) {
  optsFrom = from;
  if (from === 'race' && S.solo) S.paused = true;
  $('opts').classList.remove('hide');
  applyControls();
}
function closeOpts() {
  $('opts').classList.add('hide');
  S.paused = false;
  optsFrom = null;
  applyControls();
}

// Menu/lobby/results buttons fire on the first pointerup. (body used to have
// touch-action:none, which cancelled the synthesized click on many phones.)
function onTap(el, fn) {
  if (!el) return;
  let down = null, suppress = 0;
  el.addEventListener('pointerdown', e => { if (!e.button) down = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
  el.addEventListener('pointerup', e => {
    if (!down || e.pointerId !== down.id) return;
    const ok = Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 24;
    down = null;
    if (!ok || el.classList.contains('dis') || el.disabled) return;
    suppress = performance.now();
    fn(e);
  });
  el.addEventListener('pointercancel', () => { down = null; });
  el.addEventListener('click', e => {
    if (performance.now() - suppress < 500) { e.preventDefault(); e.stopPropagation(); return; }
    if (el.classList.contains('dis') || el.disabled) return;
    fn(e);
  });
}
onTap($('bGear'), () => openOpts('lobby'));
onTap($('bPause'), () => openOpts('race'));
onTap($('optClose'), closeOpts);
onTap($('optPads'), () => setControls('pads'));
onTap($('optStick'), () => setControls('stick'));
onTap($('optDual'), () => setControls('dual'));
onTap($('optSteerL'), () => setSteerSide('L'));
onTap($('optSteerR'), () => setSteerSide('R'));

// ---------- panels ----------
function show(id) { $('muteTop').classList.toggle('hide', id === null); for (const p of ['menu', 'lobby', 'results']) $(p).classList.toggle('hide', p !== id); if (id !== null) closeOpts(); if (id === 'menu') startRoomList(); else stopRoomList(); }
function hud(on) {
  for (const id of ['hud', 'spd', 'topr']) $(id).classList.toggle('hide', !on);
  if (!on) { $('count').classList.add('hide'); $('wrong').classList.add('hide'); hideStick(); }
  applyControls();
}

// ---------- room data helpers ----------
function roster() { // everyone in the room, in grid order
  const L = (S.room && S.room.lobby) || {}, host = S.room && S.room.meta && S.room.meta.host, hostName = L[host] && L[host].n, t = now(), out = [];
  for (const id in L) {
    const p = L[id]; if (!p || typeof p.n !== 'string') continue;
    if (p.b) { if (hostName !== 'chumiboy') continue; }                   // friend-bots only exist in a chumiboy-hosted room
    else if (!S.solo && id !== S.pid && t - (p.t || 0) > 15000) continue; // stale human
    out.push({ id, n: p.n, c: p.c | 0, b: !!p.b, j: p.j || 0 });
  }
  return out.sort((a, b) => a.j - b.j || (a.id < b.id ? -1 : 1));
}
const isHost = () => !!(S.room && S.room.meta && S.room.meta.host === S.pid);
const canBots = () => isHost() && S.name === 'chumiboy';
async function setMeta(patch) {
  if (S.solo) { Object.assign(S.room.meta, patch); onRoom(S.room); return; }
  await N.patch(S.code, 'meta', patch);
}
async function setLobbyEntry(id, v) {
  if (S.solo) { if (v === null) delete S.room.lobby[id]; else S.room.lobby[id] = v; onRoom(S.room); return; }
  S.room.lobby = S.room.lobby || {}; if (v === null) delete S.room.lobby[id]; else S.room.lobby[id] = v; renderLobby(); // optimistic; the stream confirms
  if (v === null) await N.del(S.code, 'lobby/' + id); else await N.put(S.code, 'lobby/' + id, v);
}
function freeColor() { const used = new Set(roster().map(p => p.c)); for (let i = 0; i < 6; i++) if (!used.has(i)) return i; return 0; }
function preferredColor(used) {
  const pref = parseInt(localStorage.getItem('ssr_color'), 10), take = used instanceof Set ? used : new Set(used);
  if (Number.isInteger(pref) && pref >= 0 && pref < 6 && !take.has(pref)) return pref;
  for (let i = 0; i < 6; i++) if (!take.has(i)) return i;
  return 0;
}
async function setMyColor(c) {
  S.myC = c; localStorage.setItem('ssr_color', String(c));
  if (S.room && S.room.lobby && S.room.lobby[S.pid]) S.room.lobby[S.pid].c = c;
  if (S.solo) { onRoom(S.room); return; }
  if (S.code) { try { await N.patch(S.code, 'lobby/' + S.pid, { c, t: N.SV }); } catch (e) { /* next heartbeat */ } }
  renderLobby();
}
function cycleMyColor() {
  if (S.mode !== 'lobby') return;
  const used = new Set(roster().filter(p => p.id !== S.pid).map(p => p.c));
  let c = (roster().find(p => p.id === S.pid) || { c: 0 }).c | 0;
  for (let i = 0; i < 6; i++) { c = (c + 1) % 6; if (!used.has(c)) { setMyColor(c); return; } }
}

// ---------- menu / create / join ----------
const savedName = localStorage.getItem('ssr_name') || '';
$('inName').value = Q.get('name') || savedName;
if (Q.get('room')) $('inCode').value = Q.get('room').toUpperCase().slice(0, 4);
function readName() { const v = $('inName').value.slice(0, 12); const n = v.trim() === '' ? 'Racer' : v; localStorage.setItem('ssr_name', n); return n; }

async function syncClock(code, pid, n) {
  let best = null;
  for (let i = 0; i < n; i++) {
    const t0 = Date.now(); const r = await N.patch(code, 'lobby/' + pid, { t: N.SV }); const t1 = Date.now();
    const off = r.t - (t0 + t1) / 2, rtt = t1 - t0;
    if (!best || rtt < best.rtt) best = { off, rtt };
  }
  S.clockOff = S.clockOff && Math.abs(S.clockOff - best.off) < 400 ? S.clockOff * .6 + best.off * .4 : best.off;
}
let startTok = 0, netLock = false;
onTap($('bCreate'), async () => {
  if (netLock) return;
  warn('menuErr', ''); S.name = readName(); S.solo = false; S.pid = N.makeId();
  const tok = ++startTok; netLock = true;
  try {
    let code; for (let i = 0; i < 6; i++) { code = N.makeCode(); if (!(await N.get(code, 'meta'))) break; }
    if (tok !== startTok) return;
    await N.put(code, '', { meta: { host: S.pid, track: 0, laps: 0, speed: 1, round: 0, phase: 'lobby', v: 1 }, lobby: { [S.pid]: { n: S.name, c: preferredColor([]), j: N.SV, t: N.SV } } });
    if (tok !== startTok) return;
    await syncClock(code, S.pid, 3);
    if (tok !== startTok) return;
    enterRoom(code);
  } catch (e) { if (tok === startTok) warn('menuErr', 'offline'); }
  finally { if (tok === startTok) netLock = false; }
});
async function joinByCode(code) {
  if (netLock) return;
  warn('menuErr', ''); S.name = readName(); S.solo = false;
  code = (code || '').trim().toUpperCase(); if (code.length !== 4) { warn('menuErr', 'code'); return; }
  const tok = ++startTok; netLock = true;
  try {
    const room = await N.get(code, ''); if (!room || !room.meta) { warn('menuErr', 'no room'); return; }
    if (tok !== startTok) return;
    const sess = JSON.parse(sessionStorage.getItem('ssr_sess') || 'null');
    const mine = sess && sess.code === code && room.lobby && room.lobby[sess.pid] && room.lobby[sess.pid].n === S.name ? sess.pid : null;
    S.pid = mine || N.makeId();
    if (!mine) {
      if (room.meta.phase !== 'lobby') { warn('menuErr', 'racing'); return; }
      const t = Date.now(); const alive = Object.values(room.lobby || {}).filter(p => p.b || (p.t && Math.abs(t - p.t) < 20000)).length;
      if (alive >= 6) { warn('menuErr', 'full'); return; }
      const used = new Set(Object.values(room.lobby || {}).map(p => p.c)); const c = preferredColor(used);
      await N.put(code, 'lobby/' + S.pid, { n: S.name, c, j: N.SV, t: N.SV });
    }
    if (tok !== startTok) return;
    await syncClock(code, S.pid, 3);
    if (tok !== startTok) return;
    S.resume = !!mine;
    enterRoom(code);
  } catch (e) { if (tok === startTok) warn('menuErr', 'offline'); }
  finally { if (tok === startTok) netLock = false; }
}
onTap($('bJoin'), () => joinByCode($('inCode').value));
$('inCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('bJoin').click(); });
onTap($('bSolo'), () => startSoloLobby());

// ---------- main-menu live room list ----------
const ROOM_STALE = 180000, ROOM_ALIVE = 20000;
const isChumiboy = () => $('inName').value.trim() === 'chumiboy';
let roomPoll = 0, roomListTok = 0, roomListSig = '', roomStaleCodes = [], roomConfirm = null;
function startRoomList() {
  if (roomPoll) return;
  refreshRooms();
  roomPoll = setInterval(refreshRooms, 4000);
}
function stopRoomList() { if (roomPoll) { clearInterval(roomPoll); roomPoll = 0; } }
function roomBeat(lobby) {
  let latest = 0, n = 0, bots = 0, hostName = '';
  for (const id in (lobby || {})) {
    const p = lobby[id]; if (!p || typeof p.n !== 'string') continue;
    if (p.b) { bots++; continue; }
    n++;
    if (p.t && p.t > latest) latest = p.t;
  }
  return { latest, humans: n, bots };
}
function summarizeRoom(code, meta, lobby, tnow) {
  if (!meta) return null;
  const hostId = meta.host, host = lobby && lobby[hostId], hostName = (host && host.n) || '—';
  const beat = roomBeat(lobby);
  const bots = hostName === 'chumiboy' ? beat.bots : 0;
  const alive = Object.values(lobby || {}).filter(p => p && (p.b ? hostName === 'chumiboy' : (p.t && Math.abs(tnow - p.t) < ROOM_ALIVE))).length;
  const stale = !beat.latest || (tnow - beat.latest > ROOM_STALE);
  const racing = meta.phase === 'race';
  const track = Math.max(0, Math.min(TR.length - 1, meta.track | 0));
  const full = alive >= 6;
  return { code, hostName, alive, track, racing, full, stale, joinable: !racing && !full && !stale };
}
async function refreshRooms() {
  if (S.mode !== 'menu') return;
  const tok = ++roomListTok;
  try {
    const codes = await N.listCodes();
    if (tok !== roomListTok || S.mode !== 'menu') return;
    const tnow = Date.now();
    const rows = [];
    await Promise.all((codes || []).map(async code => {
      if (!code || code.length !== 4) return;
      try {
        const [meta, lobby] = await Promise.all([N.get(code, 'meta'), N.get(code, 'lobby')]);
        const row = summarizeRoom(code, meta, lobby, tnow);
        if (row) rows.push(row);
      } catch (e) { /* skip a bad room */ }
    }));
    if (tok !== roomListTok || S.mode !== 'menu') return;
    roomStaleCodes = rows.filter(r => r.stale).map(r => r.code);
    paintRoomList(rows.filter(r => !r.stale));
  } catch (e) { if (tok === roomListTok && S.mode === 'menu') { /* keep last list */ } }
}
function paintRoomList(live) {
  live = (live || []).slice().sort((a, b) => (a.racing - b.racing) || a.code.localeCompare(b.code));
  const admin = isChumiboy();
  const sig = live.map(r => r.code + ':' + r.hostName + ':' + r.alive + ':' + (r.racing ? 'r' : 'l') + ':' + r.track + ':' + (r.full ? 'f' : '')).join('|') + '#' + (admin ? '1' : '0') + '#' + roomStaleCodes.length;
  $('bSweep').classList.toggle('hide', !admin || !roomStaleCodes.length);
  if (!admin) { $('bSweep').classList.remove('sure'); if (roomConfirm && roomConfirm.kind === 'sweep') roomConfirm = null; }
  if (sig === roomListSig) return;
  roomListSig = sig;
  const box = $('rooms'); box.innerHTML = '';
  live.forEach(r => {
    const row = document.createElement('div'); row.className = 'rmrow'; row.dataset.code = r.code;
    const b = document.createElement('button'); b.className = 'rm' + (r.joinable ? '' : ' dis'); b.type = 'button'; b.title = r.code;
    const cv = document.createElement('canvas'); cv.width = cv.height = 80;
    const g = cv.getContext('2d'), mi = minis[r.track], theme = WLD.THEMES[TR[r.track].theme];
    g.fillStyle = theme ? theme.bg : '#222'; g.fillRect(0, 0, 80, 80);
    if (mi) g.drawImage(mi.canvas, 0, 0, 80, 80);
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = r.hostName;
    const meta = document.createElement('span'); meta.className = 'meta';
    meta.innerHTML = ic('users') + '<span>' + r.alive + '/6</span>' + ic(r.racing ? 'flag' : 'clock');
    b.append(cv, nm, meta);
    if (r.joinable) onTap(b, () => { $('inCode').value = r.code; joinByCode(r.code); });
    row.append(b);
    if (admin) {
      const d = document.createElement('button'); d.className = 'trash'; d.type = 'button'; d.title = 'delete ' + r.code; d.innerHTML = ic('trash');
      onTap(d, ev => { if (ev && ev.stopPropagation) ev.stopPropagation(); confirmDelete(r.code, d); });
      row.append(d);
    }
    box.append(row);
  });
}
function confirmDelete(code, btn) {
  if (!isChumiboy()) return;
  const nowT = performance.now();
  if (roomConfirm && roomConfirm.kind === 'del' && roomConfirm.code === code && nowT - roomConfirm.at < 3000) {
    roomConfirm = null; btn.classList.remove('sure'); deleteRoom(code); return;
  }
  document.querySelectorAll('.rm .trash.sure, #bSweep.sure').forEach(el => el.classList.remove('sure'));
  roomConfirm = { kind: 'del', code, at: nowT };
  btn.classList.add('sure'); btn.innerHTML = ic('warn');
  setTimeout(() => { if (roomConfirm && roomConfirm.kind === 'del' && roomConfirm.code === code) { roomConfirm = null; btn.classList.remove('sure'); btn.innerHTML = ic('trash'); } }, 3000);
}
async function deleteRoom(code) {
  if (!isChumiboy() || !code) return;
  try { await N.del(code, '', true); } catch (e) { warn('menuErr', 'offline'); return; }
  roomListSig = ''; refreshRooms();
}
async function clearStaleRooms() {
  if (!isChumiboy()) return;
  const codes = roomStaleCodes.slice();
  for (const code of codes) { try { await N.del(code, '', true); } catch (e) { /* next */ } }
  roomStaleCodes = []; roomListSig = ''; refreshRooms();
}
onTap($('bSweep'), () => {
  if (!isChumiboy()) return;
  const nowT = performance.now();
  if (roomConfirm && roomConfirm.kind === 'sweep' && nowT - roomConfirm.at < 3000) {
    roomConfirm = null; $('bSweep').classList.remove('sure'); clearStaleRooms(); return;
  }
  document.querySelectorAll('.rm .trash.sure').forEach(el => el.classList.remove('sure'));
  roomConfirm = { kind: 'sweep', at: nowT };
  $('bSweep').classList.add('sure');
  setTimeout(() => { if (roomConfirm && roomConfirm.kind === 'sweep') { roomConfirm = null; $('bSweep').classList.remove('sure'); } }, 3000);
});
$('inName').addEventListener('input', () => { roomListSig = ''; refreshRooms(); });

function startSoloLobby() {
  S.name = readName(); S.solo = true; S.pid = 'me'; S.code = null; S.clockOff = 0;
  S.room = { meta: { host: 'me', track: S.trI, laps: 0, speed: 1, round: 0, phase: 'lobby' }, lobby: { me: { n: S.name, c: preferredColor([]), j: 1, t: Date.now() } }, p: {} };
  S.mode = 'lobby'; onRoom(S.room);
}

let roomGen = 0;
function enterRoom(code) {
  if (S.close) { S.close(); S.close = null; }
  if (S.hb) { clearInterval(S.hb); S.hb = null; }
  if (S.patcher) { S.patcher.close(); S.patcher = null; }
  const gen = ++roomGen;
  S.code = code; S.round = 0; S.mode = 'lobby'; S.esUp = false;
  sessionStorage.setItem('ssr_sess', JSON.stringify({ code, pid: S.pid }));
  S.patcher = N.makePatcher(code, 'p');
  S.close = N.listen(code, '', room => { if (gen === roomGen) onRoom(room); }, up => { if (gen === roomGen) S.esUp = up; });
  S.hb = setInterval(heartbeat, 3000);
  history.replaceState(null, '', location.pathname + '?room=' + code);
}
async function heartbeat() {
  if (!S.code || S.solo) return;
  try {
    await syncClock(S.code, S.pid, 1);
    const L = S.room && S.room.lobby;
    if (S.room && (!L || !L[S.pid] || !L[S.pid].n)) await N.put(S.code, 'lobby/' + S.pid, { n: S.name, c: (S.myC ?? preferredColor(Object.values(L || {}).map(p => p.c))), j: N.SV, t: N.SV });
    if (isHost() && L) for (const id in L) if (!L[id].b && id !== S.pid && now() - (L[id].t || 0) > 60000) N.del(S.code, 'lobby/' + id).catch(() => {}); // long-gone players
    // host migration: the first live human takes over when the host's heartbeat stops
    const m = S.room && S.room.meta, h = m && L && L[m.host];
    if (m && (!h || now() - (h.t || 0) > 15000)) { const first = roster().find(p => !p.b); if (first && first.id === S.pid) await N.patch(S.code, 'meta', { host: S.pid }); }
  } catch (e) { /* offline: next beat retries */ }
}
function toMenu(msg) {
  lobbySig = '';
  startTok++; netLock = false; roomGen++;
  S.mode = 'menu'; S.paused = false; closeOpts(); engine(0, false); $('netw').classList.add('hide');
  if (S.close) S.close(); S.close = null; if (S.hb) clearInterval(S.hb); S.hb = null; if (S.patcher) S.patcher.close(); S.patcher = null;
  S.code = null; S.room = null; S.meta = null; S.round = 0; S.bots = {}; S.remotes = {}; S.car = null; S.solo = false; S.resultsAt = 0;
  S.pid = null; S.resume = false; S.esUp = true;
  hud(false); show('menu'); warn('menuErr', msg || ''); history.replaceState(null, '', location.pathname); sessionStorage.removeItem('ssr_sess');
  $('inCode').value = '';
  for (const k in keys) keys[k] = 0;
}
async function leave() {
  const code = S.code, pid = S.pid, solo = S.solo;
  if (!solo && code) {
    try {
      const humans = roster().filter(p => !p.b && p.id !== pid);
      if (!humans.length) await N.del(code, '', true);
      else {
        if (isHost()) await N.patch(code, 'meta', { host: humans[0].id }).catch(() => {});
        await N.del(code, 'lobby/' + pid, true); await N.del(code, 'p/' + pid, true);
      }
    } catch (e) { /* leaving anyway */ }
  }
  toMenu('');
}
onTap($('bLeave'), leave); onTap($('rExit'), leave); onTap($('bExit'), leave);
onTap($('bCopy'), () => { const u = location.origin + location.pathname + '?room=' + S.code; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).catch(() => {}); $('bCopy').style.background = '#ffd250'; setTimeout(() => { $('bCopy').style.background = ''; }, 500); });

// ---------- lobby UI ----------
const tkEls = TR.map((t, i) => {
  const b = document.createElement('button'); b.className = 'tk'; const cv = document.createElement('canvas'); cv.width = cv.height = 104;
  const g = cv.getContext('2d'); g.fillStyle = WLD.THEMES[t.theme].bg; g.fillRect(0, 0, 104, 104); g.drawImage(minis[i].canvas, 0, 0, 104, 104);
  const s = document.createElement('span'); s.textContent = t.name; b.append(cv, s); onTap(b, () => { if (isHost()) setMeta({ track: i }); }); $('tracks').append(b); return b;
});
const lapEls = [1, 2, 3, 5].map(n => { const b = document.createElement('button'); b.textContent = n; onTap(b, () => { if (isHost()) setMeta({ laps: n }); }); return b; });
$('laps').innerHTML = ic('flag'); lapEls.forEach(b => $('laps').append(b));
const paceEls = C.SPEEDS.map((s, i) => { const b = document.createElement('button'); b.title = s.name; b.innerHTML = ic(s.icon); onTap(b, () => { if (isHost()) setMeta({ speed: i }); }); return b; });
$('pace').innerHTML = ic('gauge'); paceEls.forEach(b => $('pace').append(b));
onTap($('bStart'), async () => { if (!isHost()) return; await beginRound(); });
onTap($('bBot'), () => { if (!canBots() || roster().length >= 6) return; const k = (S.botSeq = (S.botSeq | 0) + 1); setLobbyEntry('bot' + Date.now().toString(36) + k, { n: 'Bot ' + k, c: freeColor(), j: now() + k, t: 0, b: 1 }); });
onTap($('bBotX'), () => { if (!canBots()) return; const bs = roster().filter(p => p.b); if (bs.length) setLobbyEntry(bs[bs.length - 1].id, null); });
let lobbySig = '';
function renderLobby() {
  const m = S.room.meta, host = isHost(), list = roster();
  $('code').innerHTML = S.solo ? ic('car') : ic('key') + '<span>' + S.code + '</span>';
  $('bCopy').classList.toggle('hide', S.solo);
  const sig = list.map(p => p.id + ':' + (p.c | 0) + ':' + (p.n || '') + ':' + (p.b ? 1 : 0)).join('|') + '#' + m.host + '#' + (S.solo ? 's' : S.code);
  if (sig !== lobbySig) {
    lobbySig = sig;
    $('players').innerHTML = list.map(p => '<div class="pl' + (p.id === S.pid ? ' me' : '') + '" data-id="' + p.id + '"><canvas class="carprev" data-c="' + (p.c | 0) + '" width="50" height="28"></canvas>' + (p.b ? ic('bot') : '') + '<span>' + esc(p.n) + '</span>' + (p.id === m.host ? ic('crown') : '') + '</div>').join('');
    const meEl = $('players').querySelector('.pl.me'); if (meEl) onTap(meEl, cycleMyColor);
  }
  tkEls.forEach((b, i) => { b.classList.toggle('sel', i === m.track); b.classList.toggle('ro', !host); });
  const laps = m.laps || TR[m.track].laps; lapEls.forEach(b => b.classList.toggle('sel', +b.textContent === laps)); $('laps').classList.toggle('ro', !host);
  const spd = (m.speed == null ? 1 : m.speed); paceEls.forEach((b, i) => b.classList.toggle('sel', i === spd)); $('pace').classList.toggle('ro', !host);
  $('bStart').classList.toggle('dis', !host); $('bStart').innerHTML = host ? ic('flag') + ic('play') : ic('clock');
  const cb = canBots(); $('botRow').classList.toggle('hide', !cb);
  if (!(S.solo ? false : S.esUp)) warn('lobErr', S.solo ? '' : 'reconnecting'); else warn('lobErr', '');
}
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function beginRound() {
  const m = S.room.meta, goAt = now() + 4600;
  if (!S.solo) { try { await N.del(S.code, 'p'); } catch (e) { /* fine */ } }
  else S.room.p = {};
  await setMeta({ phase: 'race', round: (m.round | 0) + 1, goAt });
}

// ---------- room updates ----------
function onRoom(room) {
  if (S.mode === 'menu' || S.mode === 'boot') return;
  if (!room || !room.meta) { if (!S.solo) toMenu('closed'); return; }
  S.room = room; const m = room.meta, prev = S.meta; S.meta = m;
  if (!prev || prev.track !== m.track) setTimeout(() => getWorld(m.track), 30);
  if (m.phase === 'race' && m.round !== S.round) startRace();
  else if (m.phase === 'lobby' && S.mode === 'race') { S.mode = 'lobby'; hud(false); engine(0, false); $('netw').classList.add('hide'); $('cf').getContext('2d').clearRect(0, 0, 9999, 9999); }
  if (S.mode === 'lobby') { show('lobby'); renderLobby(); }
  if (!S.solo) ingestRemotes(room);
}

// ---------- race start ----------
function startRace() {
  const m = S.meta; S.round = m.round; S.trI = m.track; S.tr = TR[m.track]; S.laps = m.laps || S.tr.laps; S.speed = (m.speed == null ? 1 : m.speed); S.mul = (C.SPEEDS[S.speed] || C.SPEEDS[1]).mul; S.goAt = m.goAt;
  getWorld(m.track); skid.length = 0; parts.length = 0;
  const list = roster(), slot = Math.max(0, list.findIndex(p => p.id === S.pid));
  S.car = C.newCar(S.tr, slot); S.bots = {}; S.remotes = {}; S.started = false; S.firstFinAt = 0; S.resultsAt = 0; S.finShown = false; S.lastLap = 0; S.lastPos = 0;
  const myP = !S.solo && S.room.p && S.room.p[S.pid];
  if (S.resume && myP && myP.r === S.round) { // rejoin mid-race: pick up where the last update left off
    Object.assign(S.car, { x: myP.x, y: myP.y, a: myP.a, v: myP.v || 0, sv: myP.sv || 0, lap: myP.lap | 0, cp: myP.cp | 0, fin: myP.fin | 0, P: myP.P || 0 });
    S.car.idx = C.project(S.tr, S.car.x, S.car.y, null).idx;
  }
  S.resume = false;
  if (canBots()) list.forEach((p, i) => { if (p.b) S.bots[p.id] = { car: C.newCar(S.tr, i), bot: { lane: (Math.random() - .5) * 22, skill: .86 + Math.random() * .1 }, ci: p.c, n: p.n }; });
  S.ci = (list[slot] && list[slot].c) | 0; S.mode = 'race'; show(null); hud(true); $('resErr').innerHTML = '';
  $('spd').classList.remove('bo'); S.cam.x = S.car.x; S.cam.y = S.car.y; S.shake = 0;
  $('cf').getContext('2d').clearRect(0, 0, 9999, 9999); confetti.length = 0;
  ingestRemotes(S.room);
}

// ---------- remote cars ----------
function ingestRemotes(room) {
  if (S.mode !== 'race' || !room || !room.p) return;
  const t = performance.now(), Lb = room.lobby || {};
  for (const id in room.p) {
    if (id === S.pid || S.bots[id]) continue;
    const p = room.p[id]; if (!p || p.r !== S.round || !Lb[id]) continue;
    let r = S.remotes[id]; if (!r) r = S.remotes[id] = { buf: [], off: null, st: p, last: t, ci: Lb[id].c | 0, n: Lb[id].n, b: !!Lb[id].b };
    if (r.buf.length && r.buf[r.buf.length - 1].ts === p.ts) continue;
    const arr = Date.now(), d = arr - p.ts;
    r.off = r.off === null ? d : (d < r.off ? d : r.off + .02 * (d - r.off));
    r.jit = (r.jit || 0) * .92 + Math.max(0, d - r.off) * .08;               // how bumpy this player's connection is
    r.delay = Math.max(110, Math.min(420, 100 + 1.7 * r.jit));              // bumpier line = deeper jitter buffer
    r.buf.push({ ts: p.ts, x: p.x, y: p.y, a: p.a, v: p.v, sv: p.sv }); if (r.buf.length > 14) r.buf.shift();
    r.st = p; r.last = t; r.ci = Lb[id].c | 0; r.n = Lb[id].n;
  }
}
const lerpA = (a, b, k) => { let d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * k; };
function sampleRemote(r) {
  const buf = r.buf; if (!buf.length) return null;
  const T = Date.now() - r.off - (r.delay || 170), last = buf[buf.length - 1];
  if (T >= last.ts) { const dt = Math.min(.3, (T - last.ts) / 1000); return { x: last.x + Math.cos(last.a) * last.v * dt, y: last.y + Math.sin(last.a) * last.v * dt, a: last.a, sv: last.sv, v: last.v }; }
  if (T <= buf[0].ts) return buf[0];
  for (let i = buf.length - 1; i > 0; i--) if (buf[i - 1].ts <= T) { const a = buf[i - 1], b = buf[i], k = (T - a.ts) / ((b.ts - a.ts) || 1); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, a: lerpA(a.a, b.a, k), sv: a.sv + (b.sv - a.sv) * k, v: a.v + (b.v - a.v) * k }; }
  return buf[0];
}
const alive = r => performance.now() - r.last < 6000;
// what we draw: the buffered sample, eased a little so any late/early packet never shows as a snap
function viewRemote(r, dt) {
  const s = sampleRemote(r); if (!s) return null; const v = r.vis;
  if (!v || Math.hypot(s.x - v.x, s.y - v.y) > 60) { r.vis = { x: s.x, y: s.y, a: s.a, sv: s.sv }; return r.vis; }
  const k = Math.min(1, dt * 16); v.x += (s.x - v.x) * k; v.y += (s.y - v.y) * k; v.a = lerpA(v.a, s.a, k); v.sv += (s.sv - v.sv) * k; return v;
}

// ---------- juice ----------
const skid = [], parts = [], confetti = [];
function puff(x, y, vx, vy, life, col, size) { if (parts.length < 500) parts.push({ x, y, vx, vy, l: life, m: life, c: col, s: size }); }
function shake(a) { if (!reduceMotion) S.shake = Math.max(S.shake || 0, a); }
function flash(txt, color) { const f = $('flash'); f.innerHTML = txt; f.style.color = color || ''; f.classList.remove('show'); void f.offsetWidth; f.classList.add('show'); }
function carFx(c, dt, remote) {
  const th = S.tr.theme, back = 13, bx = c.x - Math.cos(c.a) * back, by = c.y - Math.sin(c.a) * back, spd = Math.abs(c.v);
  if (remote ? c.dr : c.drift) {
    for (const sd of [-6, 6]) { const wx = bx - Math.sin(c.a) * sd, wy = by + Math.cos(c.a) * sd; if (!remote) skid.push([wx | 0, wy | 0]); if (Math.random() < .5) puff(wx, wy, (Math.random() - .5) * 14, (Math.random() - .5) * 14, .45, th === 'snow' ? '#dde8f5' : '#cfc7b8', 2); }
    if (skid.length > 1200) skid.splice(0, skid.length - 1200);
  }
  if (!remote && !c.onRoad && spd > 25 && Math.random() < .6) puff(bx, by, (Math.random() - .5) * 20, (Math.random() - .5) * 20, .5, th === 'desert' ? '#e6c98c' : th === 'snow' ? '#f2f6fb' : '#5f8a4a', 2);
  if (remote ? c.bo : c.boost > 0) for (let i = 0; i < 2; i++) puff(bx - Math.cos(c.a) * 3, by - Math.sin(c.a) * 3, -Math.cos(c.a) * 60 + (Math.random() - .5) * 24, -Math.sin(c.a) * 60 + (Math.random() - .5) * 24, .35, Math.random() < .5 ? '#ffd250' : '#ff7a2e', 2);
}
function burst(x, y, col, n, sp) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = sp * (.4 + Math.random()); puff(x, y, Math.cos(a) * s, Math.sin(a) * s, .4 + Math.random() * .3, col, 2); } }
function stepParts(dt) { for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.l -= dt; if (p.l <= 0) { parts.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .94; p.vy *= .94; } }
function launchConfetti() {
  if (reduceMotion) return; const cols = ['#ffd250', '#e8414b', '#3f7be8', '#3fbf5a', '#fff', '#a45be0'];
  for (let i = 0; i < 90; i++) confetti.push({ x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .35, vx: (Math.random() - .5) * 520, vy: -200 - Math.random() * 380, c: cols[i % 6], r: Math.random() * 6, s: 5 + Math.random() * 4, l: 2.6 });
}
function stepConfetti(dt) {
  const cf = $('cf'), g = cf.getContext('2d'); if (!confetti.length) return; g.clearRect(0, 0, cf.width, cf.height);
  for (let i = confetti.length - 1; i >= 0; i--) { const p = confetti[i]; p.l -= dt; if (p.l <= 0) { confetti.splice(i, 1); continue; } p.vy += 700 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .99; g.save(); g.translate(p.x, p.y); g.rotate(p.r += dt * 8); g.fillStyle = p.c; g.globalAlpha = Math.min(1, p.l); g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); }
  if (!confetti.length) g.clearRect(0, 0, cf.width, cf.height);
}

// ---------- race loop ----------
const DT = 1 / 120; let accT = 0, last = 0, lastSend = 0, hudT = 0;
const autopilot = Q.has('bot'); const apBot = { lane: 0, skill: Math.min(1, parseFloat(Q.get('bot')) || .98) }; // ?bot=<skill> = test autopilot
function myInput() {
  if (autopilot) return C.botInput(S.car, S.tr, apBot);
  if (CTL.mode === 'dual') return { up: CTL.gas.up, down: CTL.gas.down, steer: CTL.hand.steer };
  if (CTL.mode === 'stick' && CTL.stick.on) return { up: CTL.stick.up, down: CTL.stick.down, steer: CTL.stick.steer };
  return { up: keys.up, down: keys.down, steer: keys.right - keys.left };
}
function onProgress(c, ev, isMe, bot) {
  if (!isMe) return;
  if (ev === 'lap') { sfx.lap(); $('hLap').classList.remove('pop'); void $('hLap').offsetWidth; $('hLap').classList.add('pop'); if (c.lap < S.laps) flash(ic('flag') + ' ' + (c.lap + 1) + '/' + S.laps); }
  if (ev === 'fin') { sfx.fin(); S.resultsAt = performance.now() + 1500; flash(ic('flag') + ' ' + ic('trophy'), '#9fe870'); shake(3); const pos = positions().findIndex(e => e.id === S.pid) + 1; if (pos <= 3) launchConfetti(); }
}
function stepWorld(dt, racing) {
  const tr = S.tr, me = S.car;
  if (!racing) return;
  const prev = me.idx; me.padHit = 0; C.stepCar(me, myInput(), dt, tr, S.mul);
  onProgress(me, C.progress(me, prev, tr, S.laps, S.raceMs), true);
  if (me.padHit) { sfx.boost(); burst(me.x, me.y, '#ffd250', 10, 90); shake(2.5); flash(ic('bolt'), '#ffb02e'); }
  if (me.hit && (S.hitCool || 0) <= 0) { S.hitCool = .25; sfx.hit(); burst(me.x + Math.cos(me.a) * 8, me.y + Math.sin(me.a) * 8, '#ffe9a0', 6, 70); shake(Math.min(3, me.hit / 30)); } if (S.hitCool > 0) S.hitCool -= dt;
  for (const id in S.bots) {
    const b = S.bots[id], c = b.car, pv = c.idx; C.stepCar(c, C.botInput(c, tr, b.bot, S.mul), dt, tr, S.mul); C.progress(c, pv, tr, S.laps, S.raceMs);
    b.stuck = Math.abs(c.v) < 8 && !c.fin ? (b.stuck || 0) + dt : 0; if (b.stuck > 1.6) { C.recover(c, tr); b.stuck = 0; } // a wedged bot never stalls the race
  }
  // shoves between cars (only my own car moves; the others run their own sim)
  for (const id in S.remotes) { const r = S.remotes[id]; if (!alive(r)) continue; const s = sampleRemote(r); if (s) C.bump(me, s.x, s.y, 14); }
  for (const id in S.bots) C.bump(me, S.bots[id].car.x, S.bots[id].car.y, 14);
}
function positions() {
  const me = S.car, list = [{ id: S.pid, fin: me.fin, P: me.P, n: S.name, ci: S.ci, me: 1 }];
  for (const id in S.bots) { const b = S.bots[id]; list.push({ id, fin: b.car.fin, P: b.car.P, n: b.n, ci: b.ci, bot: 1 }); }
  for (const id in S.remotes) { const r = S.remotes[id]; if (!alive(r) && !(r.st && r.st.fin)) continue; list.push({ id, fin: r.st.fin | 0, P: r.st.P || 0, n: r.n, ci: r.ci, bot: r.b }); }
  return C.rank(list).map(e => list.find(l => l.id === e.id));
}
const fmt = ms => { const s = ms / 1000, m = Math.floor(s / 60); return m + ':' + (s - m * 60).toFixed(1).padStart(4, '0'); };

function raceTick(dtf) {
  const tr = S.tr, me = S.car;
  if (S.paused) { engine(me.v, false); return; }
  const n = now(), rem = S.goAt - n, racing = rem <= 0;
  S.raceMs = Math.max(0, n - S.goAt);
  // countdown
  const cEl = $('count');
  if (rem > -700) {
    const num = rem > 0 ? Math.min(3, Math.ceil(rem / 1000)) : 0, txt = num ? String(num) : 'GO';
    if (cEl.textContent !== txt) { num ? sfx.tick() : sfx.go(); cEl.textContent = txt; cEl.classList.remove('p'); void cEl.offsetWidth; cEl.classList.add('p'); }
    cEl.classList.toggle('go', !num); cEl.classList.remove('hide');
  } else cEl.classList.add('hide');
  if (racing && !S.started) {
    S.started = true;
    if (upPressAt && upPressAt > S.goAt - 650 && upPressAt < S.goAt + 150 || (autopilot)) { me.boost = 1.1; sfx.boost(); burst(me.x, me.y, '#ffb02e', 14, 100); shake(3); flash(ic('bolt') + ' ' + ic('car'), '#ffb02e'); }
  }
  accT += dtf; while (accT >= DT) { stepWorld(DT, racing); accT -= DT; }
  carFx(me, dtf, false); for (const id in S.bots) carFx(S.bots[id].car, dtf, false);
  for (const id in S.remotes) { const r = S.remotes[id], s = sampleRemote(r); if (s && alive(r)) carFx({ x: s.x, y: s.y, a: s.a, v: s.v, dr: r.st.dr, bo: r.st.bo }, dtf, true); }
  stepParts(dtf); stepConfetti(dtf); engine(me.v, racing);
  $('netw').classList.toggle('hide', S.solo || S.esUp);
  // net send (~15/s)
  const t = performance.now();
  if (S.patcher && t - lastSend > 66) {
    lastSend = t; const st = c => ({ x: +c.x.toFixed(1), y: +c.y.toFixed(1), a: +c.a.toFixed(3), v: +c.v.toFixed(1), sv: +c.sv.toFixed(2), P: +c.P.toFixed(2), lap: c.lap, cp: c.cp, fin: c.fin, bo: c.boost > 0 ? 1 : 0, dr: c.drift, r: S.round, ts: Date.now() });
    S.patcher.send(S.pid, st(me)); for (const id in S.bots) S.patcher.send(id, st(S.bots[id].car));
  }
  // hud
  if (t - hudT > 90) {
    hudT = t; const pos = positions(), my = pos.findIndex(e => e.id === S.pid) + 1;
    $('hPos').innerHTML = ic('trophy') + '<span>' + my + '/' + pos.length + '</span>';
    $('hLap').innerHTML = ic('flag') + '<span>' + Math.min(S.laps, me.lap + 1) + '/' + S.laps + '</span>';
    $('hTime').innerHTML = ic('clock') + '<span>' + fmt(me.fin || S.raceMs) + '</span>';
    if (S.lastPos && my !== S.lastPos && racing) { $('hPos').classList.remove('pop'); void $('hPos').offsetWidth; $('hPos').classList.add('pop'); } S.lastPos = my;
    const sp = $('spd'); sp.firstChild.style.width = Math.min(100, Math.max(0, me.v) / (C.BOOSTV * (S.mul || 1)) * 100) + '%'; sp.classList.toggle('bo', me.boost > 0);
    $('wrong').classList.toggle('hide', !(racing && !me.fin && C.wrongWay(me, tr)));
    if (S.resultsAt) { if (t > S.resultsAt) renderResults(); }
    const f = pos.filter(e => e.fin); if (f.length && !S.firstFinAt) S.firstFinAt = t;
    if (!$('results').classList.contains('hide')) renderResults();
  }
}
function renderResults() {
  const pos = positions(), host = isHost(), done = pos.every(e => e.fin) || (S.firstFinAt && performance.now() - S.firstFinAt > 25000);
  $('results').classList.remove('hide'); applyControls();
  const myI = pos.findIndex(e => e.id === S.pid);
  $('resT').innerHTML = ic('trophy') + '<span>' + (myI + 1) + '</span>';
  $('rows').innerHTML = pos.map((e, i) => '<div class="rr' + (e.me ? ' me' : '') + '"><span class="n">' + (i + 1) + '</span><span class="sw" style="background:' + WLD.COLORS[e.ci] + '"></span><span class="nm">' + (e.bot ? ic('bot') + ' ' : '') + esc(e.n) + '</span>' + (e.fin ? '<span class="tm">' + fmt(e.fin) + '</span>' : '<span class="tm pend">' + ic('clock') + '</span>') + '</div>').join('');
  const can = host || S.solo; $('rAgain').classList.toggle('dis', !can); $('rTracks').classList.toggle('dis', !can);
  $('rAgain').innerHTML = can ? ic('redo') : ic('clock'); $('rTracks').innerHTML = ic('grid');
}
onTap($('rAgain'), () => { if (isHost()) { S.resultsAt = 0; $('results').classList.add('hide'); beginRound(); } });
onTap($('rTracks'), () => { if (isHost()) { S.resultsAt = 0; $('results').classList.add('hide'); setMeta({ phase: 'lobby' }); } });


// 5x7 pixel caps, drawn on the upscaled view so names stay readable
const PX = {
  ' ': [0,0,0,0,0,0,0],
  A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30], C: [14,17,16,16,16,17,14], D: [30,17,17,17,17,17,30],
  E: [31,16,16,30,16,16,31], F: [31,16,16,30,16,16,16], G: [14,17,16,19,17,17,14], H: [17,17,17,31,17,17,17],
  I: [14,4,4,4,4,4,14], J: [1,1,1,1,17,17,14], K: [17,18,20,24,20,18,17], L: [16,16,16,16,16,16,31],
  M: [17,27,21,21,17,17,17], N: [17,25,21,19,17,17,17], O: [14,17,17,17,17,17,14], P: [30,17,17,30,16,16,16],
  Q: [14,17,17,17,21,18,13], R: [30,17,17,30,20,18,17], S: [14,17,16,14,1,17,14], T: [31,4,4,4,4,4,4],
  U: [17,17,17,17,17,17,14], V: [17,17,17,17,17,10,4], W: [17,17,17,21,21,27,17], X: [17,17,10,4,10,17,17],
  Y: [17,17,10,4,4,4,4], Z: [31,1,2,4,8,16,31],
  '0': [14,17,19,21,25,17,14], '1': [4,12,4,4,4,4,14], '2': [14,17,1,2,4,8,31], '3': [14,17,1,6,1,17,14],
  '4': [2,6,10,18,31,2,2], '5': [31,16,30,1,1,17,14], '6': [14,16,16,30,17,17,14], '7': [31,1,2,4,8,8,8],
  '8': [14,17,17,14,17,17,14], '9': [14,17,17,15,1,1,14],
  '-': [0,0,0,14,0,0,0], '_': [0,0,0,0,0,0,31], '.': [0,0,0,0,0,4,4], "'": [4,4,8,0,0,0,0]
};
function drawNameTag(g, name, sx, sy, col, subtle) {
  const label = String(name || '').toUpperCase().replace(/[^A-Z0-9 \-_'.]/g, '').slice(0, 12);
  if (!label) return;
  const px = Math.max(2, Math.round(SCALE * 0.75));
  const tw = label.length * 6 * px - px, padX = 3 * px, padY = 2 * px, w = tw + padX * 2, h = 7 * px + padY * 2;
  let x = Math.round(sx - w / 2), y = Math.round(sy - h - px);
  x = Math.max(2, Math.min(view.width - w - 2, x)); y = Math.max(2, Math.min(view.height - h - 2, y));
  g.save(); g.imageSmoothingEnabled = false; g.globalAlpha = subtle ? 0.72 : 0.94;
  g.fillStyle = 'rgba(8,10,14,0.88)'; g.fillRect(x, y, w, h);
  g.fillStyle = col; g.fillRect(x, y, w, px); g.fillRect(x, y + h - px, w, px); g.fillRect(x, y, px, h);
  for (let i = 0; i < label.length; i++) {
    const rows = PX[label[i]] || PX[' '];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (rows[r] & (1 << (4 - c))) {
      g.fillStyle = col; g.fillRect(x + padX + (i * 6 + c) * px, y + padY + r * px, px, px);
    }
  }
  g.restore();
}
// ---------- render ----------
function drawStartLine(tr, camX, camY) {
  const p = C.pointAt(tr, 0), nx = -p.ty, ny = p.tx, half = tr.half;
  for (let u = -half; u <= half; u += .5) for (let v = 0; v < 8; v += .5) {
    const x = (p.x + p.tx * (v - 4) + nx * u) | 0, y = (p.y + p.ty * (v - 4) + ny * u) | 0;
    ctx.fillStyle = ((Math.floor((u + half) / 4) + Math.floor(v / 4)) & 1) ? '#141418' : '#f4f4f4';
    ctx.fillRect(x - camX, y - camY, 1, 1);
  }
}
function drawStack(sx, sy, ang, ci, lean) {
  const { META, shadow } = stack, sl = WLD.tinted(stack, ci), { L, W, H } = META;
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang); ctx.drawImage(shadow, -L / 2, -W / 2); ctx.restore(); // opaque footprint, hides the start line under the car
  ctx.save(); ctx.globalAlpha = .45; ctx.translate(sx + 2, sy + 2); ctx.rotate(ang); ctx.drawImage(shadow, -L / 2, -W / 2); ctx.restore();
  const nx = -Math.sin(ang), ny = Math.cos(ang);
  for (let z = 0; z < H; z++) { ctx.save(); ctx.translate(sx + nx * lean * z, sy + ny * lean * z - z); ctx.rotate(ang); ctx.drawImage(sl[z], -L / 2, -W / 2); ctx.restore(); }
}
const demo = { car: null, bot: { lane: 0, skill: .7 } };
function render(dtf) {
  const racing = S.mode === 'race', tr = racing ? S.tr : TR[0], W = tr.W, H = tr.H;
  let focus;
  if (racing) focus = S.car; else { if (!demo.car) demo.car = C.newCar(TR[0], 0); const c = demo.car; for (let i = 0; i < 2; i++) C.stepCar(c, C.botInput(c, TR[0], demo.bot), 1 / 60, TR[0]); focus = c; stepParts(dtf); carFx(c, dtf, false); }
  const world = getWorld(racing ? S.trI : 0);
  // camera: lead the car a little, ease toward it
  const lead = Math.max(-10, focus.v) * .3, tx = focus.x + Math.cos(focus.a) * lead, ty = focus.y + Math.sin(focus.a) * lead + (LW < LH ? 18 : 0);
  const k = Math.min(1, dtf * 7); S.cam.x += (tx - S.cam.x) * k; S.cam.y += (ty - S.cam.y) * k;
  S.shake = (S.shake || 0) * Math.pow(.02, dtf); if (S.shake < .2) S.shake = 0;
  const sx = S.shake ? Math.round((Math.random() - .5) * 2 * S.shake) : 0, sy = S.shake ? Math.round((Math.random() - .5) * 2 * S.shake) : 0;
  const cl = (v, lo, hi) => hi < lo ? (lo + hi) / 2 | 0 : Math.max(lo, Math.min(hi, v));
  const camX = cl(Math.floor(S.cam.x - LW / 2), 0, W - LW) + sx, camY = cl(Math.floor(S.cam.y - LH / 2), 0, H - LH) + sy;
  ctx.imageSmoothingEnabled = false; ctx.fillStyle = WLD.THEMES[tr.theme].bg; ctx.fillRect(0, 0, LW, LH);
  ctx.drawImage(world, -camX, -camY);
  drawStartLine(tr, camX, camY); // always under the cars, every track
  ctx.fillStyle = 'rgba(25,25,28,.5)'; for (const [x, y] of skid) { if (x > camX && x < camX + LW && y > camY && y < camY + LH) ctx.fillRect(x - camX, y - camY, 1, 1); }
  const cars = [];
  if (racing) {
    cars.push({ x: S.car.x, y: S.car.y, a: S.car.a, sv: S.car.sv, ci: S.ci, me: 1, n: S.name });
    for (const id in S.bots) { const b = S.bots[id]; cars.push({ x: b.car.x, y: b.car.y, a: b.car.a, sv: b.car.sv, ci: b.ci, n: b.n }); }
    for (const id in S.remotes) { const r = S.remotes[id]; if (!alive(r)) continue; const s = viewRemote(r, dtf); if (s) cars.push({ x: s.x, y: s.y, a: s.a, sv: s.sv, ci: r.ci, n: r.n }); }
  } else cars.push({ x: demo.car.x, y: demo.car.y, a: demo.car.a, sv: demo.car.sv, ci: 0 });
  cars.sort((a, b) => a.y - b.y);
  const tagged = [];
  for (const c of cars) {
    const X = Math.floor(c.x) - camX, Y = Math.floor(c.y) - camY; if (X < -40 || Y < -40 || X > LW + 40 || Y > LH + 40) continue;
    drawStack(X, Y, c.a, c.ci, c.sv * .09);
    if (c.n) tagged.push({ c, X, Y });
  }
  for (const p of parts) { ctx.globalAlpha = Math.min(1, p.l / p.m * 1.4); ctx.fillStyle = p.c; ctx.fillRect((p.x | 0) - camX, (p.y | 0) - camY - 3, p.s, p.s); } ctx.globalAlpha = 1;
  vctx.imageSmoothingEnabled = false; vctx.drawImage(low, 0, 0, LW * SCALE, LH * SCALE);
  if (racing) for (const t of tagged) drawNameTag(vctx, t.c.n, (t.X + 0.5) * SCALE, (t.Y - 26) * SCALE, WLD.COLORS[t.c.ci], !!t.c.me);
  if (racing) drawMini(tr); else drawLogo();
  drawLobbyCars();
}
function drawCarPreview(lc, ci, ang) {
  if (!lc || !stack) return;
  const g = lc.getContext('2d'), W = lc.width, Hh = lc.height;
  g.clearRect(0, 0, W, Hh); g.imageSmoothingEnabled = false;
  const { META, shadow } = stack, sl = WLD.tinted(stack, ci | 0), { L, W: w, H } = META;
  const sx = W / 2, sy = Hh * 0.68;
  g.save(); g.globalAlpha = .4; g.translate(sx + 1, sy + 1); g.rotate(ang); g.drawImage(shadow, -L / 2, -w / 2); g.restore();
  for (let z = 0; z < H; z++) { g.save(); g.translate(sx, sy - z * 0.7); g.rotate(ang); g.drawImage(sl[z], -L / 2, -w / 2); g.restore(); }
}
function drawLogo() {
  if ($('menu').classList.contains('hide')) return;
  drawCarPreview($('logo'), 0, performance.now() / 1400);
}
function drawLobbyCars() {
  if ($('lobby').classList.contains('hide') || !stack) return;
  const ang = performance.now() / 1400;
  document.querySelectorAll('#players canvas.carprev').forEach(cv => drawCarPreview(cv, +cv.dataset.c, ang));
}
function drawMini(tr) {
  const mc = $('mini'), g = mc.getContext('2d'), mi = minis[S.trI]; g.clearRect(0, 0, 208, 208); g.drawImage(mi.canvas, 0, 0);
  const dot = (x, y, col, r, ring) => { const [X, Y] = mi.map(x, y); g.beginPath(); g.arc(X, Y, r, 0, 6.283); g.fillStyle = col; g.fill(); g.lineWidth = 2.5; g.strokeStyle = ring || '#000'; g.stroke(); };
  for (const id in S.remotes) { const r = S.remotes[id]; if (!alive(r)) continue; const s = sampleRemote(r); if (s) dot(s.x, s.y, WLD.COLORS[r.ci], 7); }
  for (const id in S.bots) dot(S.bots[id].car.x, S.bots[id].car.y, WLD.COLORS[S.bots[id].ci], 7);
  dot(S.car.x, S.car.y, WLD.COLORS[S.ci], 9, '#fff');
}

function frame(t) {
  const dtf = Math.min(.25, (t - last) / 1000 || 0); last = t; // physics keeps real time even on a slow phone (up to 4 fps)
  try { if (stack) { if (S.mode === 'race') raceTick(dtf); render(dtf); } } catch (e) { console.error(e); S.err = String(e && e.stack || e); }
  requestAnimationFrame(frame);
}
window.__ssr = { S, C, TR, positions, roster, keys, sampleRemote, CTL, setControls, setSteerSide, setMyColor, cycleMyColor, joinByCode, refreshRooms, summarizeRoom, isChumiboy, deleteRoom, clearStaleRooms, ROOM_STALE, get staleCodes() { return roomStaleCodes.slice(); } };

(async () => {
  resize();
  try { stack = await WLD.loadStack(); } catch (e) { $('loading').textContent = '✖'; return; }
  getWorld(0); $('loading').remove(); requestAnimationFrame(frame);
  S.mode = 'menu'; applyControls();
  if (Q.has('solo')) { S.trI = Math.max(0, Math.min(TR.length - 1, +Q.get('solo') || 0)); startSoloLobby(); S.room.meta.track = S.trI; if (Q.has('go')) { await beginRound(); } else onRoom(S.room); return; }
  // resume after a reload / dropped tab
  const sess = JSON.parse(sessionStorage.getItem('ssr_sess') || 'null');
  if (sess && Q.get('room') === sess.code) {
    $('inCode').value = sess.code; show('menu');
    try {
      const room = await N.get(sess.code, '');
      if (room && room.meta) { if ($('inName').value) $('bJoin').click(); }
      else { sessionStorage.removeItem('ssr_sess'); $('inCode').value = ''; history.replaceState(null, '', location.pathname); }
    } catch (e) { /* menu stays; they can Create or Join */ }
  } else show('menu');
})();
