/* Controls, chart, markers, sound, saving and online play. */
{
const $ = id => document.getElementById(id), { SHIP, AIR, clamp, wrap } = Sim, WW = Sim.WORLD, DEG = Math.PI / 180;
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { } } };
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

const ICON = { // top-down aircraft, nose up, 24x24
  ftr: 'M12 2c.9 0 1.3 1.5 1.3 4v1.6L21 11v2.2l-7.8-.9-.4 5L15.3 19v1.4L12 20l-3.300.4V19l2.500-1.700-.4-5L3 13.200V11l7.700-3.400V6c0-2.500.4-4 1.300-4z',
  fbm: 'M12 1.500c1 0 1.500 1.500 1.500 4v2l2.500 2 6.500-.8v2.300L16 13.200l-2.600-.7-.4 5.300 2.900 1.500v1.500L12 20.300l-3.900.5v-1.500l2.900-1.500-.4-5.300-2.600.7L1.500 11V8.700l6.500.8 2.500-2v-2c0-2.500.5-4 1.500-4z',
  tor: 'M12 1.500c1.100 0 1.600 1.600 1.600 4.500v1h9.400v2.800l-9.300 2.400-.5 5.600 3.800 1.400v1.700L12 21l-5 .9v-1.700l3.800-1.400-.5-5.600L1 9.800V7h9.400V6c0-2.900.5-4.500 1.600-4.500z',
  div: 'M12 1.500c1 0 1.500 1.600 1.500 4.500v1.300l8.500 1V11l-8.400 1.800-.5 5.200 3.400 1.300v1.600L12 20.400l-4.500.5v-1.600l3.400-1.300-.5-5.200L2 11V8.300l8.500-1V6c0-2.900.5-4.500 1.500-4.500z',
  rec: 'M12 1.500c.9 0 1.400 1.600 1.400 4.200v1.400H22v2.300l-8.700 1.500-.4 7.100 3 1.300v1.500L12 20.500l-3.900.3v-1.500l3-1.300-.4-7.100L2 9.400V7.100h8.600V5.700c0-2.600.5-4.200 1.400-4.200zM6.300 4h1.500v9H6.300zM16.200 4h1.500v9h-1.500z' };
const SI = { // ships from the side, 52x22
  cv: 'M1 12h50l-3 7H5zM30 12V7h2V3h1v4h5v5z', dd: 'M1 13l6 1h42l2-2-4 7H6zM15 14v-4h4V5h1v5h3v4zM25 14v-5h3v5zM31 14v-4h3v4zM8 14v-2h5v2zM38 14v-2h5v2z',
  ca: 'M1 13l6 1h42l2-2-4 7H6zM17 14V9h3V4h1v5h3v5zM26 14V7h3v7zM31 14V8h3v6zM6 14v-2.500h8V14zM37 14v-2.500h8V14z', bb: 'M1 12l6 1h42l2-2-4 9H6zM18 13V7h2V2h2v5h3v6zM27 13V6h4v7zM32 13V8h3v5zM4 13v-3h7v3zM12 11V8h5v5zM37 13v-3h9v3z',
  ar: 'M1 12h4l2 2h38l4-2h2l-4 7H6zM20 14V8h10v6zM24 8V4h3v4zM11 14V4h1v10zM39 14V4h1v10z' };
const svgA = t => `<svg viewBox="0 0 24 24"><path d="${ICON[t]}"/></svg>`, svgS = t => `<svg viewBox="0 0 52 22"><path d="${SI[t]}"/></svg>`;
const P2 = {}, S2 = {}; for (const k in ICON) P2[k] = new Path2D(ICON[k]); for (const k in SI) S2[k] = new Path2D(SI[k]); World.icons = { air: P2, ship: S2 };
const PKN = { sup: 'Supplies' }; for (const k in AIR) PKN[k] = AIR[k].name; for (const k in SHIP) PKN[k] = SHIP[k].name;
const SHORT = { rec: 'Recon', ftr: 'Fighters', tor: 'Torpedo', div: 'Dive bomb', fbm: 'Ftr-bomb', cv: 'Carrier', dd: 'Destroyer', ca: 'Cruiser', bb: 'Battleship', ar: 'Repair' };
const STT = { ready: 'Ready', queue: 'On deck', launch: 'Launching', out: 'On patrol', atk: 'Attacking', ret: 'Returning', hold: 'In the pattern', land: 'Landing', rearm: 'Rearming', gone: 'Lost' };

let G = null; // the running game: {mode, S, side, V, helm, ...}
let openType = null, sel = new Set(), chartOpen = false, level = +store.get('oth-lvl') || 2, sound = store.get('oth-snd') !== '0', ready = false;

/* ---------- sound ---------- */
const Snd = (() => {
  let A, out, nb, last = {};
  function start() { if (A) { A.resume && A.resume(); return; } const X = window.AudioContext || window.webkitAudioContext; if (!X) return; A = new X(); out = A.createGain(); out.gain.value = sound ? .5 : 0; out.connect(A.destination);
    nb = A.createBuffer(1, A.sampleRate * 2, A.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noise(0, 420, .05, 0, 1); const o = A.createOscillator(), g = A.createGain(), f = A.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 38; f.type = 'lowpass'; f.frequency.value = 110; g.gain.value = .07; o.connect(f).connect(g).connect(out); o.start(); }
  function noise(dur, freq, vol, to, loop) { const s = A.createBufferSource(), f = A.createBiquadFilter(), g = A.createGain(), t = A.currentTime; s.buffer = nb; s.loop = true; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol; s.connect(f).connect(g).connect(out); s.start(t, Math.random()); if (!loop) { f.frequency.exponentialRampToValueAtTime(to || 60, t + dur); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.stop(t + dur); } }
  function tone(type, f0, f1, dur, vol, at) { const o = A.createOscillator(), g = A.createGain(), f = A.createBiquadFilter(), t = A.currentTime + (at || 0); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); f.type = 'lowpass'; f.frequency.value = 900; g.gain.setValueAtTime(.0008, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(.06, dur * .2)); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + dur); }
  function play(k, far, big) { if (!A || !sound) return; const n = performance.now(), gap = { mg: 110, flak: 130, splash: 120, boom: 90 }[k] || 0; if (last[k] && n - last[k] < gap) return; last[k] = n; const v = clamp(1 - (far || 0) / 5200, 0, 1) ** 2; if (v < .01 && far) return;
    if (k === 'boom' || k === 'sink') noise(k === 'sink' ? 4 : 1.9, 900, .9 * v, 40); else if (k === 'gun') noise(big ? 1.6 : .8, big ? 700 : 1400, (big ? .8 : .4) * v, 50); else if (k === 'flak') noise(.35, 1100, .3 * v, 90); else if (k === 'mg') { for (let i = 0; i < 4; i++) setTimeout(() => noise(.06, 2600, .13 * v, 500), i * 60); }
    else if (k === 'splash') noise(1.1, 2400, .2 * v, 300); else if (k === 'takeoff') { tone('sawtooth', 62, 128, 4.6, .36 * v); tone('sawtooth', 93, 190, 4.6, .16 * v); } else if (k === 'trap') noise(.5, 1900, .35 * v, 200);
    else if (k === 'alarm') for (let i = 0; i < 3; i++) tone('square', 520, 740, .3, .16, i * .36); else if (k === 'sight') { tone('triangle', 660, 660, .1, .25); tone('triangle', 880, 880, .16, .25, .13); } else if (k === 'good') { tone('triangle', 520, 520, .12, .2); tone('triangle', 780, 780, .2, .2, .12); } }
  return { start, play, set(v) { sound = v; store.set('oth-snd', v ? '1' : '0'); if (out) out.gain.value = v ? .5 : 0; }, hush(v) { if (A) v ? A.suspend() : A.resume(); } };
})();

/* ---------- game data in ---------- */
function decode(v) {
  const L = a => Array.isArray(a) ? a : [], n = x => +x || 0;
  return { t: n(v.t), seed: n(v.sd), cv: n(v.cv), thr: n(v.thr), rud: n(v.rud), co: v.co, over: v.ov, me: n(v.me), st: v.st || {}, ack: n(v.a), shop: n(v.sp), foe: v.fn, eSt: v.es,
    ships: L(v.sh).filter(a => SHIP[a[1]]).map(a => ({ id: n(a[0]), type: a[1], mine: !!a[2], x: n(a[3]), z: n(a[4]), h: n(a[5]), v: n(a[6]), hp: n(a[7]), fire: n(a[8]), dead: n(a[9]), dest: a[10], to: a[10], tid: n(a[11]), no: n(a[12]) })),
    squads: L(v.sq).filter(a => AIR[a[1]]).map(a => ({ id: n(a[0]), type: a[1], mine: !!a[2], n: clamp(n(a[3]), 0, 6), st: String(a[4]), t: n(a[5]), x: n(a[6]), y: n(a[7]), z: n(a[8]), h: n(a[9]), fuel: n(a[10]), to: a[11], cap: a[12], ammo: a[13], tid: n(a[14]), no: n(a[15]), hp: n(a[16]), d: String(a[17] || '').replace(/[^0-9]/g, '').slice(0, 6) })),
    tors: L(v.to).map(a => ({ id: n(a[0]), mine: !!a[1], x: n(a[2]), z: n(a[3]), h: n(a[4]) })), picks: L(v.pk).map(a => ({ id: n(a[0]), k: PKN[a[1]] ? a[1] : '', x: n(a[2]), z: n(a[3]) })),
    known: L(v.kn).filter(a => SHIP[a[1]]).map(a => ({ id: n(a[0]), type: a[1], x: n(a[2]), z: n(a[3]), h: n(a[4]), age: n(a[5]), est: a[6] })), wx: L(v.wx), ev: L(v.ev) };
}
function accept(v) { const d = decode(v); if (!G.V) { World.reset(d.seed, d.wx); G.isl = Sim.islands(d.seed); } G.V = d; World.feed(d, performance.now()); }
function order(c) { if (!G || G.mode === 'demo') return; if (G.mode === 'guest') { G.q.push([++G.seq, c]); G.sendQ(); } else { Sim.command(G.S, 0, c); } }
const helm = () => order(['helm', G.rud, G.thr]);

/* ---------- starting and stopping ---------- */
function begin(mode, S, extra) {
  G = Object.assign({ mode, S, V: null, rud: 0, thr: S && mode !== 'demo' ? S.sides[0].thr : 1, acc: 0, last: performance.now(), saveT: 0, endT: 0, paused: false, log: [] }, extra || {});
  sel.clear(); openType = null; openChart(false); $('log').textContent = ''; for (const i of ['end', 'opts', 'wait']) $(i).hidden = true;
  const play = mode !== 'demo'; $('menu').hidden = play; $('hud').hidden = !play; World.cam.mode = 'orbit'; camLabel(); coachI = 0; cardKey = '';
  if (S) accept(Sim.view(S, 0)); if (mode === 'demo') { World.cam.yaw = 2.3; World.cam.pitch = .13; World.cam.dist = 300; }
}
function demo() { const S = Sim.create(Math.random() * 1e9 | 0, { ai: [3, 3] }); begin('demo', S); refreshMenu(); }
function solo() { Snd.start(); store.set('oth-save', null); begin('solo', Sim.create(Math.random() * 1e9 | 0, { ai: [0, level] })); note('Enemy carrier reported in these waters. Find it.', 3); }
function save() { if (G && G.mode === 'solo' && G.S.over === null) store.set('oth-save', JSON.stringify(G.S)); }
function resume() { try { const S = JSON.parse(store.get('oth-save')); if (!S || S.v !== 1) throw 0; Snd.start(); begin('solo', Sim.upgrade(S)); } catch { store.set('oth-save', null); refreshMenu(); } }
function refreshMenu() { $('resume').hidden = !store.get('oth-save'); $('solo').textContent = 'Battle the AI'; $('solo').disabled = !ready; document.querySelectorAll('#lvl button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.l === level)); }
function leave() { save(); if (Net.id || Net.waiting) Net.leave(); demo(); }

/* ---------- main loop ---------- */
function advance(now) {
  if (!G || !G.S) return; let dt = (now - G.last) / 1000; G.last = now;
  if (G.paused && G.mode === 'solo') return;
  G.acc += Math.min(dt, G.mode === 'host' ? 2.5 : .25); let n = 0;
  while (G.acc >= .05) { Sim.step(G.S, .05); G.acc -= .05; n++; }
  if (n) { accept(Sim.view(G.S, 0)); if (G.mode === 'host') Net.push(now); if (now - G.saveT > 5000) { G.saveT = now; save(); } }
}
setInterval(() => { if (document.hidden && G && G.mode === 'host') advance(performance.now()); }, 200);
document.addEventListener('visibilitychange', () => { Snd.hush(document.hidden); if (document.hidden) save(); });
addEventListener('pagehide', save);
let lf = 0, ht = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.25, (now - lf) / 1000 || .016); lf = now; if (!G) return;
  advance(now); if (G.mode === 'demo') { World.cam.yaw += dt * .025; if (G.S.over !== null && !G.re) { G.re = 1; setTimeout(() => { if (G.mode === 'demo') demo(); }, 9000); } }
  World.render(dt, now); if (G.mode === 'demo' || !G.V) { mk.clearRect(0, 0, mc.width, mc.height); return; }
  markers(); if (now - ht > 120) { ht = now; hud(now); }
}

/* ---------- messages ---------- */
function note(text, lvl) { const d = document.createElement('div'); d.className = 'l' + (lvl | 0); d.textContent = text; const L = $('log'); L.append(d); while (L.children.length > 3) L.firstChild.remove(); setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 500); }, lvl ? 6500 : 4200); Snd.play(lvl === 2 ? 'alarm' : lvl === 3 ? 'sight' : lvl === 1 ? 'good' : ''); }
World.onEvent = (k, a, b) => { if (!G || G.mode === 'demo') return; if (k === 'msg') note(String(a).slice(0, 120), b); else Snd.play(k, a, b); };

/* ---------- heads-up display ---------- */
const mc = $('mk'), mk = mc.getContext('2d'); let dpr = 1;
const fit = (c, w, h) => { const W = Math.round(w * dpr), H = Math.round(h * dpr); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); return x; };
const me = () => G.V.ships.find(s => s.id === G.V.cv);
const FONT = '"Saira Condensed","Arial Narrow",sans-serif', F = (w, s) => `${w} ${s}px ${FONT}`;
const kmt = d => d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 50) * 50 + ' m';
const reticle = (x, a, b, r) => { x.beginPath(); x.arc(a, b, r, 0, 7); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(a + i * r * .55, b + j * r * .55); x.lineTo(a + i * r * 1.45, b + j * r * 1.45); } x.stroke(); };
function goal(u) { const e = u.tid && (G.V.ships.find(a => a.id === u.tid) || G.V.known.find(a => a.id === u.tid)); return e ? [e.x, e.z] : u.to || [u.x, u.z]; }
function targets() { // where your units are headed, grouped by place
  const out = []; for (const u of types().all) { if (!u.to && !u.tid || ['ret', 'hold', 'land', 'rearm'].includes(u.st)) continue; const g = goal(u); let t = out.find(o => Math.hypot(o.x - g[0], o.z - g[1]) < 350); if (!t) out.push(t = { x: g[0], z: g[1], u: [], tid: 0 }); t.u.push(u); t.tid = t.tid || u.tid; }
  for (const t of out) t.names = t.u.length > 2 ? t.u.length + ' units' : t.u.map(uname).join(', '); return out;
}
let hits = [];
let boxes = [];
function tag(x, px, py, label, col, glyph) {
  const MW = View.w / View.scale;
  x.fillStyle = col; x.strokeStyle = '#0b1a22b0'; x.lineWidth = 3; x.beginPath();
  if (glyph === 'd') { x.moveTo(px, py - 7); x.lineTo(px + 7, py); x.lineTo(px, py + 7); x.lineTo(px - 7, py); x.closePath(); } else if (glyph === 'v') { x.moveTo(px - 7, py - 9); x.lineTo(px + 7, py - 9); x.lineTo(px, py); x.closePath(); } else if (glyph !== 'n') x.arc(px, py, 3.2, 0, 7);
  if (glyph !== 'n') { x.stroke(); x.fill(); } if (label) { x.font = F(600, 14); x.textAlign = 'center'; const w = x.measureText(label).width / 2 + 4; px = clamp(px, w + 4, MW - w - 4); if (boxes.some(b => Math.abs(b[0] - px) < b[2] + w && Math.abs(b[1] - py) < 16)) return; boxes.push([px, py, w]); x.strokeText(label, px, py - 14); x.fillText(label, px, py - 14); }
}
function markers() {
  const S = View.scale, MW = View.w / S, MH = View.h / S;
  const proj = (X, Y, Z) => { const p = World.project(X, Y, Z); return { x: p.x / S, y: p.y / S, back: p.back }; };
  const x = fit(mc, View.w, View.h), V = G.V, m = me(); x.clearRect(0, 0, View.w, View.h); x.setTransform(dpr * S, 0, 0, dpr * S, 0, 0); boxes = []; hits = []; if (!m) return;
  const on = (X, Y, Z, f) => { const p = proj(X, Y, Z); if (!p.back && p.x > -40 && p.x < MW + 40 && p.y > 50) f(p); }, D = o => Math.hypot(o.x - m.x, o.z - m.z);
  for (const t of targets()) { const e = t.tid && World.ships.get(t.tid), p = proj(e ? e.x : t.x, 14, e ? e.z : t.z); if (p.back) continue;
    for (const u of t.u) { const L = World.squads.get(u.id) || World.ships.get(u.id); if (!L || L.x === undefined || u.st === 'queue') continue; const a = proj(L.x, L.y || 20, L.z); if (a.back) continue; x.strokeStyle = sel.has(u.id) ? '#ffd23f' : '#ffd23f90'; x.lineWidth = sel.has(u.id) ? 2.5 : 1.5; x.setLineDash([7, 6]); x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(p.x, p.y); x.stroke(); x.setLineDash([]); }
    x.strokeStyle = '#0b1a22b0'; x.lineWidth = 5; reticle(x, p.x, p.y, 15); x.strokeStyle = '#ffd23f'; x.lineWidth = 2.5; reticle(x, p.x, p.y, 15); if (p.x > 0 && p.x < MW) tag(x, p.x, p.y + 46, 'Target: ' + t.names, '#ffd23f', 'n'); }
  for (const s of V.ships) if (!s.mine && !s.dead) on(s.x, 55, s.z, p => { const g = sel.size ? match(s.type) : ''; hits.push([p.x * S + View.left, p.y * S + View.top, s.id, s]); tag(x, p.x, p.y, 'Enemy ' + SHIP[s.type].name.toLowerCase() + '  ' + kmt(D(s)) + (g ? ', ' + MT[g] : ''), g === 'good' ? '#8ff0b6' : '#ff7a64', 'v'); });
  for (const q of V.squads) { if (!['out', 'atk', 'ret'].includes(q.st)) continue; const L = World.squads.get(q.id); if (!L || L.x === undefined) continue; const d = D(q); if (d < 420 && q.mine) continue; on(L.x, L.y + 14 + d * .012, L.z, p => tag(x, p.x, p.y, (q.mine ? uname(q) : 'Enemy ' + AIR[q.type].name.toLowerCase()) + '  ' + kmt(d), q.mine ? '#f1f3ee' : '#ff7a64', q.mine ? '' : 'd')); }
  for (const k of V.known) if (!V.ships.some(s => s.id === k.id)) on(k.x, 30, k.z, p => hits.push([p.x * S + View.left, p.y * S + View.top, k.id, k]) && tag(x, p.x, p.y, (k.est ? 'Radio fix, ' : 'Last seen, ') + kmt(D(k)), '#ffb3a4', 'v'));
  for (const p2 of V.picks) { const d = D(p2); if (d < 7000) on(p2.x, 104 * clamp(d / 1500, 1, 3.2), p2.z, p => tag(x, p.x, p.y, (p2.k ? PKN[p2.k] : 'Not scouted') + '  ' + kmt(d), '#a6ecc6', 'v')); }
}
function tape() {
  const c = $('tape'), w = c.clientWidth, h = 44, x = fit(c, w, h), m = me(); if (!m || !w) return; const b = World.yaw(), px = w / (110 * DEG);
  x.clearRect(0, 0, w, h); x.fillStyle = '#263640d9'; x.fillRect(0, 0, w, h); x.textAlign = 'center'; const X = a => w / 2 + wrap(a - b) * px;
  for (let d = 0; d < 360; d += 10) { const p = X(d * DEG); if (p < -20 || p > w + 20) continue; const big = d % 30 === 0; x.fillStyle = '#f1f3ee'; x.fillRect(p - .75, h - (big ? 11 : 7), 1.5, big ? 11 : 7); if (big) { x.font = F(600, 14); x.fillText(d % 90 ? d : 'NESW'[d / 90], p, h - 15); } }
  const at = (o, col) => { const p = clamp(X(Sim.bearing(m, o)), 6, w - 6); x.fillStyle = col; x.beginPath(); x.moveTo(p - 6, 2); x.lineTo(p + 6, 2); x.lineTo(p, 12); x.fill(); };
  for (const p of G.V.picks) if (p.k && Math.hypot(p.x - m.x, p.z - m.z) < 7000) at(p, '#8fe0b4'); for (const q of G.V.squads) if (!q.mine && ['out', 'atk'].includes(q.st)) at(q, '#ff9a86'); for (const t of G.V.tors) if (!t.mine) at(t, '#fff'); for (const k of G.V.known) at(k, '#ff5a44'); for (const t of targets()) at(t, '#ffd23f');
  x.strokeStyle = '#f3c63a'; x.lineWidth = 2; x.beginPath(); x.moveTo(w / 2, 0); x.lineTo(w / 2, h); x.stroke(); const hx = X(m.h); if (hx > 0 && hx < w) { x.strokeStyle = '#f1f3ee'; x.beginPath(); x.moveTo(hx - 7, h - 1); x.lineTo(hx, h - 9); x.lineTo(hx + 7, h - 1); x.stroke(); }
}
let cardKey = '', rowKey = '';
const types = () => { const a = G.V.squads.filter(q => q.mine && q.st !== 'gone'), b = G.V.ships.filter(s => s.mine && s.type !== 'cv' && !s.dead); return { sq: a, es: b, all: [...a, ...b] }; };
const busy = u => ['rearm', 'land', 'gone'].includes(u.st), icon = t => AIR[t] ? svgA(t) : svgS(t), uname = u => AIR[u.type] ? Sim.callsign(u) : SHIP[u.type].name + ' ' + u.no;
const hpCol = p => p > 66 ? '#7fd0a0' : p > 33 ? '#f3c63a' : '#ef6a55', uhp = u => AIR[u.type] ? u.hp : Math.round(u.hp / SHIP[u.type].hp * 100);
const tiles = (L, c) => L.length ? L.map(t => `<div class="tile ${c}">${icon(t)}${SHORT[t]}</div>`).join('') : 'None';
const versus = t => `<div><p>Strong against</p><div class="tiles">${tiles(Sim.GOOD[t], '')}</div></div><div><p>Weak against</p><div class="tiles">${tiles(Sim.BAD[t], 'bad')}</div></div>`;
$('guide').insertAdjacentHTML('beforeend', [...Object.keys(AIR), ...Object.keys(SHIP)].map(t => `<div><h3>${icon(t)}${PKN[t]}</h3><div class="vs">${versus(t)}</div></div>`).join(''));
/* how the picked units fare against one kind of enemy */
function match(t) { const k = new Set(types().all.filter(u => sel.has(u.id)).map(u => u.type).filter(a => AIR[a] ? AIR[a].role === 'strike' : SHIP[a].gun)); if (!k.size) return ''; const K = [...k]; return K.some(a => Sim.GOOD[a].includes(t)) ? 'good' : K.every(a => Sim.BAD[a].includes(t)) ? 'bad' : ''; }
const MT = { good: 'strong match', bad: 'weak match', '': 'even match' };
const foeName = id => { const k = G.V.known.find(a => a.id === id) || G.V.ships.find(a => a.id === id); return k ? 'enemy ' + SHIP[k.type].name.toLowerCase() : 'enemy'; };
function task(u) { // [text, highlighted]
  if (!AIR[u.type]) return u.tid ? ['Target: ' + foeName(u.tid), 1] : u.to ? ['Target: grid ' + Sim.grid({ x: u.to[0], z: u.to[1] }), 1] : ['Guarding carrier', 0];
  const hurt = /[1-8]/.test(u.d); if (u.st === 'rearm') return [(G.V.shop && hurt ? 'Rearming, repairs stopped' : hurt ? 'Rearming and repairing' : 'Rearming') + ' ' + Math.max(0, Math.ceil(16 - u.t)) + 's', 0];
  if (u.st === 'ready') return [hurt ? G.V.shop ? 'Ready, repairs stopped' : 'Ready, repairing' : 'Ready', 0];
  if (['ret', 'hold', 'land'].includes(u.st)) return [STT[u.st], 0]; if (u.cap && u.st !== 'atk') return ['Guarding carrier', 1];
  if (u.tid) return [(u.st === 'atk' ? 'Attacking ' : 'Target: ') + foeName(u.tid), 1]; if (u.to) return ['Target: grid ' + Sim.grid({ x: u.to[0], z: u.to[1] }), 1]; return [STT[u.st] || '', 0];
}
function hud(now) {
  const V = G.V, m = me(); tape();
  const hp = m ? clamp(Math.round(m.hp / 10), 0, 100) : 0; $('hp').textContent = hp + '%'; $('hpb').style.width = hp + '%'; $('hpb').style.background = hp > 55 ? '#8fc7a6' : hp > 28 ? '#f3c63a' : '#e5533f';
  $('shop').hidden = !V.shop; if (V.shop) $('shop').textContent = 'Repair station out, ' + V.shop + 's';
  document.querySelectorAll('#thr button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === G.thr));
  const { sq, es, all } = types(); for (const i of [...sel]) if (!all.some(u => u.id === i)) sel.delete(i);
  // one card for each type you have; each small bar is one squadron or ship
  const T = [...Object.keys(AIR), ...Object.keys(SHIP)].filter(t => all.some(u => u.type === t)), key = T.join(), C = $('cards');
  if (key !== cardKey) { cardKey = key; C.innerHTML = T.map(t => `<button class="card ${SHIP[t] ? 'esc' : ''}" data-t="${t}"><span class="nm">${SHORT[t]}</span><span class="pl">${icon(t)}</span><span class="pips"></span></button>`).join(''); }
  if (openType && !T.includes(openType)) openType = null;
  for (const b of C.children) { const L = all.filter(u => u.type === b.dataset.t), h = L.map(u => `<u><b style="width:${uhp(u)}%;background:${hpCol(uhp(u))}"></b></u>`).join(''), p = b.querySelector('.pips'); if (p.dataset.h !== h) { p.dataset.h = h; p.innerHTML = h; } b.setAttribute('aria-pressed', b.dataset.t === openType || L.some(u => sel.has(u.id))); }
  panel(all); actions(sq, es); chartHead(); const mw = $('mini').clientWidth; if (mw) drawChart($('minic'), mw - 6, mw - 6, true); if (chartOpen) chartDraw(); coach(sq);
  if (G.mode === 'guest' && now - G.heard > 4000 && !G.lost) { G.lost = 1; note('Waiting for the other ship to answer…', 2); } if (G.mode === 'guest' && now - G.heard < 1500) G.lost = 0;
  if (G.mode === 'guest' && now - G.heard > 30000 && !G.ended) finish(null);
  if (V.over !== null && V.over !== undefined && !G.ended) { if (!G.endT) { G.endT = now; store.set('oth-save', null); openChart(false); sel.clear(); openType = null; const w = V.ships.find(s => s.type === 'cv' && s.dead && !s.mine); if (w) World.cam.aim = () => w; } else if (now - G.endT > 9000) finish(V.over === V.me); }
}
function panel(all) {
  $('panel').hidden = !openType; $('hud').classList.toggle('pan', !!openType); if (!openType) { rowKey = ''; return; }
  const L = all.filter(u => u.type === openType).sort((a, b) => a.no - b.no), air = !!AIR[openType], k = openType + L.map(u => u.id).join();
  if (k !== rowKey) { rowKey = k; $('pant').textContent = PKN[openType]; $('panvs').innerHTML = versus(openType);
    $('rows').innerHTML = L.map(u => `<button class="sqr" data-i="${u.id}"><span class="l"><span class="nm">${uname(u)}</span><span class="tg"></span><span class="pp"></span></span><span class="r"><span><div>HP <em></em></div><i><b></b></i></span>${air ? '<span><div>Fuel <em></em></div><i><b></b></i></span>' : ''}</span></button>`).join(''); }
  $('panall').hidden = L.length < 2;
  for (const b of $('rows').children) { const u = L.find(a => a.id === +b.dataset.i); if (!u) continue; b.setAttribute('aria-pressed', sel.has(u.id)); b.style.opacity = busy(u) ? .7 : 1; const t = task(u), g = b.querySelector('.tg'); if (g.textContent !== t[0]) g.textContent = t[0]; g.classList.toggle('on', !!t[1]);
    const v = [uhp(u)]; if (air) v.push(clamp(Math.round(u.fuel / AIR[u.type].fuel * 100), 0, 100)); b.querySelectorAll('.r em').forEach((e, i) => { const s = v[i] + '%'; if (e.textContent !== s) { e.textContent = s; e.style.fontStyle = 'normal'; } }); b.querySelectorAll('.r i b').forEach((e, i) => { e.style.width = v[i] + '%'; e.style.background = i ? '#8cc4e6' : hpCol(v[0]); });
    if (air) { const p = b.querySelector('.pp'); if (p.dataset.d !== u.d) { p.dataset.d = u.d; p.innerHTML = [...u.d].map(c => `<svg viewBox="0 0 24 24"><path d="${ICON[u.type]}" ${+c ? `fill="${hpCol(c * 11)}"` : 'fill="none" stroke="#8a9aa1" stroke-width="1.500" stroke-dasharray="2 2"'}/></svg>`).join(''); } } }
}
let actKey = '';
function actions(sq, es) {
  const A = $('act'), qs = sq.filter(q => sel.has(q.id)), ss = es.filter(s => sel.has(s.id)), m = me(); A.hidden = !sel.size; if (!sel.size || !m) { actKey = ''; return; }
  const L = [], can = qs.some(q => !busy(q)), up = qs.some(q => ['out', 'atk', 'launch', 'queue'].includes(q.st)), arm = qs.some(q => !busy(q) && AIR[q.type].role === 'strike') || ss.some(s => SHIP[s.type].gun);
  if (arm) for (const k of [...G.V.known].sort((a, b) => (b.type === 'cv') - (a.type === 'cv') || a.age - b.age).slice(0, 5)) { const g = match(k.type); L.push(['hit:' + k.id, 'Attack ' + SHIP[k.type].name.toLowerCase(), 't ' + g, kmt(Math.hypot(k.x - m.x, k.z - m.z)) + ', ' + MT[g]]); }
  if (can || ss.length) { L.push(['guard', 'Guard carrier', '']); if (!chartOpen) L.push(['pick', 'Pick on chart', '']); } if (up || qs.some(q => q.cap)) L.push(['recall', 'Recall', '']); L.push(['none', 'Clear', 'x']);
  const k = L.map(a => a[0] + a[2]).join(); if (k !== actKey) { actKey = k; A.innerHTML = L.map(a => `<button data-a="${a[0]}" class="${a[2]}">${a[1]}${a[3] ? '<small></small>' : ''}</button>`).join(''); }
  const sm = A.querySelectorAll('small'); L.filter(a => a[3]).forEach((a, i) => { if (sm[i].textContent !== a[3]) sm[i].textContent = a[3]; });
}
/* give the picked units one target: an enemy ship, your carrier (guard), or a place */
function send(x, z, tid, guard) {
  const { sq, es } = types(), q = sq.filter(a => sel.has(a.id)), ok = q.filter(a => !busy(a)), s = es.filter(a => sel.has(a.id));
  if (ok.length) { order(['send', ok.map(a => a.id), x | 0, z | 0, tid || 0, guard ? 1 : 0]); did('send'); if (ok.some(a => AIR[a.type].role === 'strike')) did('strike'); }
  for (const a of s) order(guard ? ['ship', a.id] : ['ship', a.id, x | 0, z | 0, tid || 0]);
  const n = [...ok, ...s]; if (n.length) note((n.length > 2 ? n.length + ' units' : n.map(uname).join(' and ')) + (guard ? ': guard the carrier' : tid ? ': attack ' + foeName(tid) : ': go to grid ' + Sim.grid({ x, z })), 0);
  if (ok.length < q.length) note('Squadrons still rearming stay aboard', 0); sel.clear(); openType = null; openChart(false); hud(performance.now());
}
$('act').onclick = e => { const b = e.target.closest('button'), a = b && b.dataset.a, m = me(); if (!a || !m) return;
  if (a.startsWith('hit:')) { const k = G.V.known.find(k => k.id === +a.slice(4)); if (k) return send(k.x, k.z, k.id); } else if (a === 'guard') return send(m.x, m.z, 0, 1);
  else if (a === 'recall') { order(['recall', [...sel]]); sel.clear(); openType = null; } else if (a === 'pick') openChart(true); else sel.clear(); hud(performance.now()); };
const watch = id => { const q = G.V.squads.find(a => a.id === id); if (q && ['out', 'atk', 'ret', 'hold', 'launch'].includes(q.st)) World.cam.aim = () => { const L = World.squads.get(id); return L && L.x !== undefined ? L : null; }; };
$('cards').onclick = e => { const b = e.target.closest('.card'); if (!b) return; const t = b.dataset.t; if (chartOpen) openChart(false); else if (openType === t) { openType = null; hud(performance.now()); return; } openType = t; const L = types().all.filter(u => u.type === t); if (L.length === 1 && !busy(L[0])) { sel.add(L[0].id); watch(L[0].id); } hud(performance.now()); };
$('rows').onclick = e => { const b = e.target.closest('.sqr'); if (!b) return; const id = +b.dataset.i; if (sel.has(id)) sel.delete(id); else { sel.add(id); watch(id); } hud(performance.now()); };
$('panall').onclick = () => { for (const u of types().all) if (u.type === openType && !busy(u)) sel.add(u.id); hud(performance.now()); }; $('panx').onclick = () => { openType = null; hud(performance.now()); };

/* ---------- chart ---------- */
let zoom = false, cmap = null;
$('chartz').onclick = () => { zoom = !zoom; $('chartz').textContent = zoom ? 'Zoom out' : 'Zoom in'; chartDraw(); };
function openChart(v) { chartOpen = v; $('chart').hidden = !v; $('hud').classList.toggle('charting', v); if (v) { chartDraw(); chartHead(); } }
function chartHead() { if (!chartOpen) return; const n = sel.size, h = n ? 'Tap a target' : 'Tap to set course'; if ($('charth').textContent !== h) $('charth').textContent = h; }
function chartDraw() { const el = $('chart'), d = Math.min($('act').hidden ? 1e9 : $('act').getBoundingClientRect().top, $('cards').getBoundingClientRect().top), t = el.getBoundingClientRect().top, hh = 58; const s = Math.max(180, Math.floor(Math.min(el.clientWidth - 12, (d - t) / View.scale - 8 - hh))); drawChart($('chartc'), s, s, false); el.style.height = s + hh + 'px'; $('chartc').style.width = $('chartc').style.height = s + 'px'; }
function drawChart(c, w, h, mini) {
  const x = fit(c, w, h), V = G.V, m = me(), z = mini || !zoom ? 1 : 3, k = w * z / (2 * WW), lim = WW - WW / z, cx = z > 1 && m ? clamp(m.x, -lim, lim) : 0, cz = z > 1 && m ? clamp(m.z, -lim, lim) : 0, X = a => (a - cx) * k + w / 2, Y = a => (a - cz) * k + h / 2, used = []; if (!w) return; if (!mini) cmap = { cx, cz, k };
  x.fillStyle = '#b4c9ca'; x.fillRect(0, 0, w, h); // unseen sea, then what we can see now
  x.fillStyle = '#e4efea'; for (const s of V.ships) if (s.mine && !s.dead) { x.beginPath(); x.arc(X(s.x), Y(s.z), SHIP[s.type].see * k, 0, 7); x.fill(); } for (const q of V.squads) if (q.mine && ['out', 'atk', 'ret', 'launch', 'hold'].includes(q.st)) { x.beginPath(); x.arc(X(q.x), Y(q.z), AIR[q.type].see * k, 0, 7); x.fill(); }
  x.strokeStyle = '#6f8b9140'; x.lineWidth = 1; x.beginPath(); for (let i = 1; i < 12; i++) { const a = X(i * 2000 - WW), b = Y(i * 2000 - WW); x.moveTo(a, 0); x.lineTo(a, h); x.moveTo(0, b); x.lineTo(w, b); } x.stroke();
  if (!mini) { x.fillStyle = '#4a6168'; x.font = F(600, 13); x.textAlign = 'center'; for (let i = 0; i < 12; i++) { x.fillText('ABCDEFGHIJKL'[i], X(i * 2000 + 1000 - WW), 12); const b = Y(i * 2000 + 1000 - WW); if (b > 20) x.fillText(i + 1, 8, b + 4); } }
  for (const r of V.wx) { x.save(); x.beginPath(); x.arc(X(r[0]), Y(r[1]), r[2] * k, 0, 7); x.clip(); x.strokeStyle = '#5b6f7c80'; x.lineWidth = 1.2; x.beginPath(); for (let a = -r[2] * 2; a < r[2] * 2; a += mini ? 700 : 330) { x.moveTo(X(r[0] + a), Y(r[1] - r[2])); x.lineTo(X(r[0] + a - 700), Y(r[1] + r[2])); } x.stroke(); x.restore(); }
  for (const i of G.isl) { x.fillStyle = '#e6c98a'; x.strokeStyle = '#8a6a34'; x.lineWidth = mini ? .7 : 1.4; x.beginPath(); const r = Sim.rng(i.s), ph = [r() * 6, r() * 6]; for (let a = 0; a < 6.3; a += .2) { const q = i.r * (.86 + .1 * Math.sin(a * 3 + ph[0]) + .06 * Math.sin(a * 5 + ph[1])); x.lineTo(X(i.x + Math.cos(a) * q), Y(i.z + Math.sin(a) * q)); } x.closePath(); x.fill(); x.stroke(); }
  if (!mini && m) { // compass rose and radius of action
    x.strokeStyle = '#a3336b66'; x.lineWidth = 1; for (const r of [2000, 4000]) { x.beginPath(); x.arc(X(m.x), Y(m.z), r * k, 0, 7); x.stroke(); } x.beginPath(); for (let a = 0; a < 360; a += 30) { const s = Math.sin(a * DEG), q = -Math.cos(a * DEG); x.moveTo(X(m.x + s * 4000), Y(m.z + q * 4000)); x.lineTo(X(m.x + s * 4300), Y(m.z + q * 4300)); } x.stroke();
    let R = 1e9; for (const q of V.squads) if (sel.has(q.id)) R = Math.min(R, (AIR[q.type].fuel - 40) * AIR[q.type].spd / 2); if (R < 1e9) { x.strokeStyle = '#b98600'; x.lineWidth = 2; x.setLineDash([7, 5]); x.beginPath(); x.arc(X(m.x), Y(m.z), R * k, 0, 7); x.stroke(); x.setLineDash([]); } }
  const line = (a, b, col) => { x.strokeStyle = col; x.lineWidth = mini ? 1.2 : 2.2; x.setLineDash([6, 4]); x.beginPath(); x.moveTo(X(a.x), Y(a.z)); x.lineTo(X(b[0]), Y(b[1])); x.stroke(); x.setLineDash([]); };
  const txt = (s, a, b, col, al) => { x.font = F(600, 14); const tw = x.measureText(s).width / 2 + 3; for (let t = 0; t < 5 && used.some(u => Math.abs(u[0] - a) < u[2] + tw && Math.abs(u[1] - b) < 14); t++) b += 15; used.push([a, b, tw]); x.textAlign = al || 'center'; x.lineWidth = 3; x.strokeStyle = '#f4f1e4d0'; x.strokeText(s, a, b); x.fillStyle = col; x.fillText(s, a, b); };
  for (const p of V.picks) { const a = X(p.x), b = Y(p.z); if (mini) { x.fillStyle = '#187a4e'; x.beginPath(); x.arc(a, b, 2.6, 0, 7); x.fill(); } else { x.save(); x.translate(a, b); World.drawCoin(x, 11, p.k); x.restore(); if (p.k) txt(PKN[p.k], a, b + 24, '#1d5f46'); } }
  const ship = (s, col, big) => { x.save(); x.translate(X(s.x), Y(s.z)); x.rotate(s.h); x.fillStyle = col; const L = mini ? (big ? 5 : 3) : big ? 12 : 8, W = L * .34; x.beginPath(); x.moveTo(0, -L); x.quadraticCurveTo(W * 1.3, -L * .3, W, L); x.lineTo(-W, L); x.quadraticCurveTo(-W * 1.3, -L * .3, 0, -L); x.fill(); if (!mini && big) { x.fillStyle = '#fff'; x.fillRect(-1, -L * .6, 2, L * 1.3); } x.restore(); };
  if (V.co && m) { line(m, V.co, '#1d4f74'); if (!mini) { x.strokeStyle = '#1d4f74'; x.beginPath(); x.arc(X(V.co[0]), Y(V.co[1]), 5, 0, 7); x.stroke(); } }
  for (const s of V.ships) if (!s.dead && s.mine) { if (s.dest) line(s, goal(s), sel.has(s.id) ? '#c77700' : '#9a6a00'); ship(s, sel.has(s.id) ? '#b98600' : '#1d4f74', s.type === 'cv'); }
  for (const e of V.known) { const live = V.ships.some(s => s.id === e.id); x.globalAlpha = live ? 1 : .62; ship(e, '#c02d1f', e.type === 'cv'); x.globalAlpha = 1; x.strokeStyle = '#c02d1f'; x.lineWidth = mini ? 1 : 1.6; x.beginPath(); x.arc(X(e.x), Y(e.z), mini ? 6 : live ? 17 : 17 + Math.min(40, e.age * 30 * k), 0, 7); if (!live) x.setLineDash([3, 3]); x.stroke(); x.setLineDash([]); if (!mini) txt(SHIP[e.type].name + (live ? '' : e.est ? ', radio fix' : ', ' + (e.age < 60 ? e.age + 's' : Math.floor(e.age / 60) + 'm') + ' ago'), X(e.x), Y(e.z) + 33, '#a3200f'); }
  for (const q of V.squads) if (['out', 'atk', 'ret', 'hold', 'launch'].includes(q.st)) { const col = !q.mine ? '#c02d1f' : sel.has(q.id) ? '#b98600' : '#173d5c'; if (q.mine && (q.to || q.tid) && q.st !== 'ret' && q.st !== 'hold') line(q, goal(q), sel.has(q.id) ? '#c77700' : '#9a6a00'); x.save(); x.translate(X(q.x), Y(q.z)); x.rotate(q.h); const s = mini ? .36 : .82; x.scale(s, s); x.translate(-12, -12); x.fillStyle = col; x.fill(P2[q.type]); x.restore(); }
  for (const t of targets()) { const a = X(t.x), b = Y(t.z), r = mini ? 5 : 13; x.strokeStyle = '#fff6d8'; x.lineWidth = mini ? 3 : 5; reticle(x, a, b, r); x.strokeStyle = '#c77700'; x.lineWidth = mini ? 1.5 : 2.5; reticle(x, a, b, r); if (!mini) txt(t.names, clamp(a, 50, w - 50), b - 19, '#8a5200'); }
  if (!mini && sel.size && m) { // what a tap would do
    x.strokeStyle = '#1d4f74'; x.lineWidth = 3; x.beginPath(); x.arc(X(m.x), Y(m.z), 19, 0, 7); x.stroke(); txt('Guard', X(m.x), Y(m.z) + 34, '#1d4f74'); for (const e of V.known) { const g = match(e.type); if (g) txt(MT[g], X(e.x), Y(e.z) + 48, g === 'good' ? '#1d6b46' : '#8d5a22'); } }
  x.fillStyle = '#c02d1f'; for (const t of V.tors) x.fillRect(X(t.x) - 1, Y(t.z) - 1, 2.5, 2.5);
}
$('chartc').addEventListener('pointerup', e => {
  const r = e.currentTarget.getBoundingClientRect(), s = 1 / cmap.k / (r.width / (parseFloat(e.currentTarget.style.width) || r.width)), x = Math.round(clamp((e.clientX - r.left - r.width / 2) * s + cmap.cx, -WW, WW)), z = Math.round(clamp((e.clientY - r.top - r.height / 2) * s + cmap.cz, -WW, WW)); let tid = 0, bd = 20 * s;
  for (const k of G.V.known) { const d = Math.hypot(k.x - x, k.z - z); if (d < bd) { bd = d; tid = k.id; } }
  if (!sel.size) { order(['course', x, z]); G.rud = 0; if (!G.thr) { G.thr = 1; helm(); } did('course'); note('New course, grid ' + Sim.grid({ x, z }), 0); return; }
  const m = me(); send(x, z, tid, !tid && m && Math.hypot(m.x - x, m.z - z) < 20 * s);
});
$('mini').onclick = () => openChart(!chartOpen); $('chartx').onclick = () => openChart(false);

/* ---------- first-battle tips ---------- */
const TIPS = [['send', 'Tap Recon below → pick squadron → choose chart spot.'], ['course', 'Green coins are reinforcements. Open the chart and tap one to sail there and collect it.'], ['strike', 'Enemy carrier found. Tap Torpedo, pick the squadron, then Attack carrier.']];
let coachI = 0, done = new Set((store.get('oth-tips') || '').split(','));
function did(k) { done.add(k); store.set('oth-tips', [...done].join()); }
function coach() { const t = TIPS.find(a => !done.has(a[0])), show = t && !chartOpen && !sel.size && !openType && $('log').children.length < 2 && G.V.over === null && (t[0] !== 'strike' || G.V.known.some(k => k.type === 'cv')); $('coach').hidden = !show; if (show && $('coacht').textContent !== t[1]) $('coacht').textContent = t[1]; $('coachx').onclick = () => { did(t[0]); coach(); }; }

/* ---------- helm, camera, keys ---------- */
document.querySelectorAll('#thr button').forEach(b => b.onclick = () => { G.thr = +b.dataset.v; helm(); hud(performance.now()); });
for (const [id, d] of [['pl', -1], ['sb', 1]]) { const b = $(id), off = () => { if (G && G.rud === d) { G.rud = 0; helm(); } }; b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { } G.rud = d; helm(); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(k, off); b.addEventListener('contextmenu', e => e.preventDefault()); }
const MODES = ['orbit', 'deck', 'bridge'], MN = { orbit: 'fleet', deck: 'flight deck', bridge: 'bridge' };
function camLabel() { $('cam').textContent = 'View: ' + MN[World.cam.mode]; }
$('cam').onclick = () => { const c = World.cam; c.mode = MODES[(MODES.indexOf(c.mode) + 1) % 3]; c.aim = null; if (c.mode === 'orbit') { c.yaw = View.w < View.h ? .2 : .42; c.pitch = View.w < View.h ? .36 : .3; } else { c.yaw = c.mode === 'deck' ? .25 : 0; c.pitch = c.mode === 'deck' ? .02 : .12; } camLabel(); };
const ptr = new Map(), gl = $('gl'); let pinch = 0, tap = null;
gl.addEventListener('pointerup', e => { if (!tap || !G || !G.V || G.mode === 'demo' || !sel.size || Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > 9) return; const h = hits.map(a => [Math.hypot(a[0] - e.clientX, a[1] - e.clientY), a]).sort((a, b) => a[0] - b[0])[0]; if (h && h[0] < 44 * View.scale) send(h[1][3].x, h[1][3].z, h[1][2]); });
gl.addEventListener('pointerdown', e => { ptr.set(e.pointerId, [e.clientX, e.clientY]); try { gl.setPointerCapture(e.pointerId); } catch { } World.cam.aim = null; tap = ptr.size === 1 ? [e.clientX, e.clientY] : null; });
gl.addEventListener('pointermove', e => { const p = ptr.get(e.pointerId); if (!p) return; const c = World.cam, s = c.mode === 'orbit' ? 1 : .7;
  if (ptr.size === 1) { c.yaw = wrap(c.yaw - (e.clientX - p[0]) * .0055 * s * (c.mode === 'orbit' ? -1 : 1)); c.pitch = clamp(c.pitch + (e.clientY - p[1]) * .004 * (c.mode === 'orbit' ? 1 : -1), c.mode === 'orbit' ? .02 : -1, 1.35); }
  p[0] = e.clientX; p[1] = e.clientY; if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) c.dist = clamp(c.dist * pinch / d, 150, 1100); pinch = d; } });
for (const k of ['pointerup', 'pointercancel']) gl.addEventListener(k, e => { ptr.delete(e.pointerId); pinch = 0; });
addEventListener('wheel', e => { if (e.target === gl) World.cam.dist = clamp(World.cam.dist * (1 + e.deltaY * .001), 150, 1100); }, { passive: true });
addEventListener('keydown', e => { if (!G || G.mode === 'demo' || e.target.tagName === 'INPUT' || e.repeat || !$('opts').hidden || !$('end').hidden) return; const k = e.key.toLowerCase(), S = [0, .5, 1];
  if (k === 'a' || k === 'arrowleft') { G.rud = -1; helm(); } else if (k === 'd' || k === 'arrowright') { G.rud = 1; helm(); } else if (k === 'w' || k === 'arrowup') { G.thr = S[Math.min(2, S.indexOf(G.thr) + 1)]; helm(); } else if (k === 's' || k === 'arrowdown') { G.thr = S[Math.max(0, S.indexOf(G.thr) - 1)]; helm(); }
  else if (k === 'm') openChart(!chartOpen); else if (k === 'c') $('cam').click(); else if (k === 'escape') { if (chartOpen) openChart(false); else if (openType) openType = null; else if (sel.size) sel.clear(); else $('pause').click(); } else if (k >= '1' && k <= '8') { const b = $('cards').children[k - 1]; if (b) b.click(); } });
addEventListener('keyup', e => { if (!G || G.mode === 'demo') return; const k = e.key.toLowerCase(); if ((k === 'a' || k === 'arrowleft') && G.rud < 0 || (k === 'd' || k === 'arrowright') && G.rud > 0) { G.rud = 0; helm(); } });

/* ---------- dialogs ---------- */
$('pause').onclick = () => { G.paused = true; $('opts').hidden = false; $('snd').textContent = 'Sound: ' + (sound ? 'on' : 'off'); };
$('back').onclick = () => { $('opts').hidden = true; G.paused = false; }; $('snd').onclick = () => { Snd.set(!sound); $('snd').textContent = 'Sound: ' + (sound ? 'on' : 'off'); }; $('quit').onclick = leave;
function finish(win) {
  G.ended = 1; const a = G.V.st, b = G.mode === 'guest' ? G.V.eSt : G.S && G.S.sides[1].stats; $('endh').textContent = win === null ? 'Signal lost' : win ? 'Enemy carrier sunk' : 'Your carrier is lost';
  const min = Math.max(1, Math.round(G.V.t / 60)); $('endp').textContent = win === null ? 'The other ship stopped answering.' : (win ? 'The sea is yours after ' : 'They found you first. The battle lasted ') + min + (min > 1 ? ' minutes.' : ' minute.');
  const n = (o, k) => o ? Math.round(+o[k] || 0) : '?'; $('ends').innerHTML = '<dt></dt><dd>You</dd><dd>Enemy</dd>' + [['Aircraft shot down', 'down'], ['Ships sunk', 'sunk'], ['Damage dealt', 'dmg'], ['Sorties launched', 'launched'], ['Reinforcements', 'got']].map(r => `<dt>${r[0]}</dt><dd>${esc(n(a, r[1]))}</dd><dd>${esc(n(b, r[1]))}</dd>`).join('');
  $('again').hidden = G.mode !== 'solo'; $('end').hidden = false; if (Net.id) Net.leave();
}
$('again').onclick = solo; $('endm').onclick = demo; $('solo').onclick = solo; $('resume').onclick = resume;
document.querySelectorAll('#lvl button').forEach(b => b.onclick = () => { level = +b.dataset.l; store.set('oth-lvl', level); refreshMenu(); });

/* ---------- online play. The host's page runs the battle; the guest sends orders and receives only what its own side can see.
   Battles are listed publicly (no room numbers or codes), may have a password, and can be saved and resumed. ---------- */
const Net = {
  id: null, role: null, waiting: false, waitTimer: 0, syncTimer: 0, busy: false, ack: 0, gone: 0, seenGuest: false,
  listTimer: 0, listKey: '', fname: '', pushT: 0, saveT: 0, pushing: false, pend: null, sendT: 0, sending: false, dirty: false, guestSeq: 0, closed: false,

  init() { $('host').disabled = !ready; this.refresh(); clearInterval(this.listTimer); this.listTimer = setInterval(() => { if (!$('menu').hidden && !document.hidden) this.refresh(); }, 5000); },
  name() { const n = $('nick').value.trim().slice(0, 16) || 'Carrier'; store.set('oth-nick', n); return n; },
  say(t) { $('netmsg').textContent = t; },

  async refresh() {
    let list; try { list = await FBNet.listGames(); } catch { if (!$('menu').hidden) { $('open').textContent = ''; this.say('Online battles are offline right now. You can still battle the AI.'); } return; }
    if (!$('menu').hidden || true) this.render(list);
  },
  render(list) {
    const me = FBNet.clientId;
    const rows = list.map(g => {
      const mine = g.hostId === me || g.guestId === me;
      const label = g.status === 'saved' ? 'Saved' : g.status === 'playing' ? 'In battle' : 'Waiting for a challenger';
      const action = mine || g.status === 'saved' ? 'Resume' : g.status === 'playing' ? '' : 'Join';
      return { id: g.id, name: String(g.name || 'Battle'), lock: !!g.hasPassword, label: label + (mine ? ' · Your battle' : ''), action, status: g.status };
    }).filter(r => r.action);
    const key = JSON.stringify(rows); if (key === this.listKey) return; this.listKey = key;
    const O = $('open'); O.textContent = '';
    for (const r of rows) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.id = r.id; b.dataset.lock = r.lock ? '1' : '';
      const t = document.createElement('span'), n = document.createElement('span'), m = document.createElement('small'), a = document.createElement('span');
      n.className = 'gn'; n.textContent = (r.lock ? 'Password · ' : '') + r.name; m.className = 'gm'; m.textContent = r.label; a.className = 'gt'; a.textContent = r.action;
      t.append(n, m); b.append(t, a); b.onclick = () => this.tap(r); O.append(b);
    }
    this.say(rows.length ? 'Tap a battle to join or resume it.' : 'No open battles yet. Host one and a friend can tap it here.');
  },

  askPassword(name, err) {
    return new Promise(res => {
      $('pwt').textContent = name; $('pwtry').value = ''; $('pwerr').textContent = err || ''; $('pwdlg').hidden = false; setTimeout(() => $('pwtry').focus(), 50);
      const done = v => { $('pwdlg').hidden = true; $('pwok').onclick = $('pwno').onclick = $('pwtry').onkeydown = null; res(v); };
      $('pwok').onclick = () => done($('pwtry').value);
      $('pwno').onclick = () => done(null);
      $('pwtry').onkeydown = e => { if (e.key === 'Enter') done($('pwtry').value); };
    });
  },

  async tap(r) {
    Snd.start(); let pw = '';
    for (let tries = 0; tries < 4; tries++) {
      if (r.lock) { pw = await this.askPassword(r.name, tries ? 'Wrong password' : ''); if (pw === null) return; }
      $('waitt').textContent = 'Joining ' + r.name + '…'; $('wait').hidden = false; $('waitx').hidden = true;
      let res; try { res = await FBNet.joinGame(r.id, pw); }
      catch (e) {
        $('wait').hidden = true; $('waitx').hidden = false;
        if (e.message === 'Wrong password') { $('pwerr').textContent = 'Wrong password'; if (!r.lock) r.lock = true; continue; }
        this.say(e.message || 'Could not join that battle.'); this.listKey = ''; this.refresh(); return;
      }
      $('waitx').hidden = false;
      if (res.role === 'host') this.becomeHost(res); else this.becomeGuest(res);
      return;
    }
    this.say('Wrong password.');
  },

  async host() {
    Snd.start(); $('host').disabled = true;
    try {
      const res = await FBNet.createGame({ name: this.name() + '’s battle', password: $('pw').value });
      this.id = res.id; this.role = 'host'; this.waiting = true; this.ack = 0; this.seenGuest = false; this.closed = false;
      $('waitt').textContent = 'Your battle is in the list of open battles. It starts as soon as someone taps it.'; $('waitx').hidden = false; $('wait').hidden = false;
      this.waitLoop();
    } catch { this.say('Could not open a battle. Try again in a moment.'); }
    $('host').disabled = !ready;
  },

  waitLoop() {
    clearInterval(this.waitTimer);
    const tick = async () => {
      if (!this.waiting || !this.id) return;
      try {
        const { meta } = await FBNet.hostRead(this.id);
        if (!this.waiting) return;
        if (!meta) { this.stopWaiting(); $('wait').hidden = true; this.say('That battle has closed.'); return; }
        FBNet.hostBeat(this.id).catch(() => { });
        if (meta.guestId) { this.waiting = false; clearInterval(this.waitTimer); this.startHost(null, meta.guestName || 'A challenger', false); }
      } catch { }
    };
    tick(); this.waitTimer = setInterval(tick, 1200);
  },
  async stopWaiting() { this.waiting = false; clearInterval(this.waitTimer); const id = this.id; this.id = null; this.role = null; if (id) { try { await FBNet.deleteGame(id); } catch { } } this.listKey = ''; this.refresh(); },

  becomeHost(res) {
    this.id = res.id; this.role = 'host'; this.ack = res.ack || 0; this.closed = false; this.seenGuest = !!res.guestId;
    $('wait').hidden = true;
    let S = res.saved && res.saved.v === 1 ? Sim.upgrade(res.saved) : null;
    if (S && S.over !== null) S = null;
    this.startHost(S, res.guestName || '', true);
  },
  startHost(S, guestName, resumed) {
    this.fname = guestName || 'Your challenger'; this.gone = 0; this.pushT = 0; this.saveT = Date.now();
    begin('host', S || Sim.create(Math.random() * 1e9 | 0, { ai: [0, 0] }));
    note(resumed ? 'Battle resumed' : this.fname + ' has entered the battle', 3);
    this.syncLoop();
  },

  becomeGuest(res) {
    this.id = res.id; this.role = 'guest'; this.closed = false; this.guestSeq = 0;
    FBNet.setGuestName(this.id, this.name()).catch(() => { });
    $('waitt').textContent = 'Waiting for the other carrier…';
    begin('guest', null, { q: [], seq: 0, heard: performance.now(), sendQ: () => this.queueSend() });
    if (res.state) this.takeState(res.state);
    this.syncLoop();
  },
  takeState(v) {
    if (!G || G.mode !== 'guest' || !v) return;
    $('wait').hidden = true;
    G.heard = performance.now();
    if (G.ended) return;
    try { accept(v); G.V.over = v.ov; if (v.a !== undefined) { G.q = G.q.filter(m => m[0] > v.a); if (!G.seq || G.seq < v.a) G.seq = v.a; } } catch (e) { console.warn(e); }
  },

  syncLoop() { clearInterval(this.syncTimer); this.syncTimer = setInterval(() => this.sync(), 400); this.sync(); },
  async sync() {
    if (this.busy || !this.id || this.closed) return; this.busy = true;
    try {
      if (this.role === 'host') await this.hostSync();
      else if (this.role === 'guest') { const { state, meta } = await FBNet.guestPoll(this.id); if (state) this.takeState(state); }
    } catch { }
    this.busy = false;
  },
  async hostSync() {
    if (!G || G.mode !== 'host') return;
    const { orders, meta } = await FBNet.hostRead(this.id);
    if (!meta) return;
    const now = performance.now(), wall = Date.now();
    if (meta.guestName) this.fname = meta.guestName;
    const guestHere = !!meta.guestId && wall - (meta.guestSeen || 0) < 12000;
    if (guestHere) { this.seenGuest = true; if (this.gone) { this.gone = 0; if (G.S.sides[1].ai) { G.S.sides[1].ai = 0; note(this.fname + ' is back in command', 3); } } }
    else if (this.seenGuest || meta.guestId) { if (!this.gone) { this.gone = now; if (this.seenGuest) note(this.fname + ' lost contact', 2); } }
    if (orders && Array.isArray(orders.q)) {
      let applied = false;
      for (const m of orders.q) if (Array.isArray(m) && +m[0] > this.ack) { this.ack = +m[0]; applied = true; if (G.S.sides[1].ai) G.S.sides[1].ai = 0; try { Sim.command(G.S, 1, m[1]); } catch { } }
      if (applied) this.gone = guestHere ? 0 : this.gone;
    }
    if (this.gone && now - this.gone > 12000 && !G.S.sides[1].ai && G.S.over === null) { G.S.sides[1].ai = 2; note('An AI admiral takes over the enemy fleet', 3); }
    await this.push(true);
  },
  // Called from the game loop; sends at most every ~300 ms.
  push(force) {
    if (this.role !== 'host' || !this.id || !G || G.mode !== 'host' || this.closed) return Promise.resolve();
    const now = performance.now(); if (!force && now - this.pushT < 300) return Promise.resolve(); this.pushT = now;
    const v = Sim.view(G.S, 1, true); v.a = this.ack; if (v.ov !== null && v.ov !== undefined) v.es = G.S.sides[0].stats;
    const over = G.S.over !== null;
    const status = over ? 'done' : 'playing';
    let saved = null; if (Date.now() - this.saveT > 10000 && !over) { this.saveT = Date.now(); saved = G.S; }
    if (this.pushing) { this.pend = [v, status, saved]; return Promise.resolve(); }
    return this.send(v, status, saved);
  },
  async send(v, status, saved) {
    this.pushing = true;
    try { await FBNet.pushHost(this.id, v, status, saved, this.ack); } catch { }
    this.pushing = false;
    if (this.pend) { const p = this.pend; this.pend = null; this.send(p[0], p[1], p[2]); }
  },

  queueSend() { this.dirty = true; if (this.sendT) return; this.sendT = setTimeout(() => { this.sendT = 0; this.flushSend(); }, 120); },
  async flushSend() {
    if (!G || G.mode !== 'guest' || !this.id) return;
    if (this.sending) { this.queueSend(); return; }
    this.sending = true; this.dirty = false;
    const q = G.q.slice(-14), seq = q.length ? q[q.length - 1][0] : G.seq;
    try { await FBNet.sendGuestOrders(this.id, seq, q); } catch { this.dirty = true; }
    this.sending = false;
    if (this.dirty) this.queueSend();
  },

  // Leaving an online battle: the host saves it so either player can resume from the list.
  async leave() {
    clearInterval(this.syncTimer); clearInterval(this.waitTimer);
    const id = this.id, role = this.role;
    if (this.waiting) { await this.stopWaiting(); return; }
    this.id = null; this.role = null; this.closed = true;
    if (id && role === 'host' && G && G.S) {
      try { if (G.S.over === null) await FBNet.saveGame(id, G.S, this.ack); else await FBNet.markDone(id); } catch { }
    }
    this.listKey = ''; this.refresh();
  },
  end() { return this.leave(); },
  saveOnExit() {
    if (this.role === 'host' && this.id && G && G.mode === 'host' && G.S && G.S.over === null) {
      try { const base = 'https://chummy-games-default-rtdb.firebaseio.com/overTheHorizon/', h = { 'Content-Type': 'application/json' };
      fetch(base + 'games/' + this.id + '.json', { method: 'PATCH', keepalive: true, headers: h, body: JSON.stringify({ saved: JSON.stringify(G.S), 'meta/status': 'saved', 'meta/ack': this.ack }) });
      fetch(base + 'lobby/' + this.id + '.json', { method: 'PATCH', keepalive: true, headers: h, body: JSON.stringify({ status: 'saved', updatedAt: Date.now() }) }); } catch { }
    }
  },
};
$('host').onclick = () => Net.host();
$('waitx').onclick = () => { $('wait').hidden = true; if (Net.waiting) Net.stopWaiting(); };
$('refresh').onclick = () => { Net.listKey = ''; Net.refresh(); };
$('nick').value = store.get('oth-nick') || '';
addEventListener('pagehide', () => Net.saveOnExit());

/* ---------- go ---------- */
function resize() { dpr = Math.min((devicePixelRatio || 1) * View.scale, View.scale > 1 ? 3 : 2); World.size(); if (G && G.V && chartOpen) chartDraw(); }
function boot() { try { World.init($('gl')); } catch (e) { console.error(e); $('solo').textContent = '3D graphics are not available in this browser'; return; } ready = true; addEventListener('resize', () => { View.update(); resize(); }); View.onChange(resize); demo(); resize(); requestAnimationFrame(frame); Net.init(); }
Promise.race([document.fonts ? document.fonts.load('40px "Saira Stencil One"') : 0, new Promise(r => setTimeout(r, 1200))]).catch(() => { }).then(boot);
window.OTH = { get G() { return G; }, sel, order, accept };
}
