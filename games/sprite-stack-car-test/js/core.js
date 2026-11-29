// Sprite-stack race core: tracks, car physics, lap/checkpoint logic, bot driver, ranking.
// Pure logic (no DOM) so it runs in the browser and in node tests.
(function (root) {
'use strict';

// ---------- tracks ----------
// pts = closed loop of control points (Catmull-Rom). First point is the start line, heading toward the second.
const ell = (cx, cy, rx, ry, n) => Array.from({ length: n }, (_, i) => { const t = -i / n * Math.PI * 2; return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]; });
const TRACKS = [
  { id: 'oval', name: 'Sunny Oval', theme: 'grass', W: 960, H: 760, laps: 3, half: 34,
    pts: ell(480, 380, 330, 240, 16), boosts: [0.2, 0.7] },
  { id: 'hills', name: 'Hairpin Hills', theme: 'autumn', W: 1400, H: 1000, laps: 2, half: 34,
    smooth: 140, pts: [[760,150],[1200,230],[1320,500],[1000,640],[1200,840],[860,960],[460,900],[290,720],[580,560],[210,400],[320,200]], boosts: [0.15, 0.45, 0.8] },
  { id: 'dunes', name: 'Desert Dash', theme: 'desert', W: 1600, H: 1100, laps: 2, half: 34,
    smooth: 300, pts: [[240,420],[520,180],[820,330],[960,660],[1200,440],[1400,240],[1500,620],[1260,940],[900,1000],[560,900],[260,900]], boosts: [0.1, 0.4, 0.65, 0.88] },
  { id: 'frost', name: 'Frost Run', theme: 'snow', W: 1500, H: 1200, laps: 2, half: 34,
    smooth: 300, pts: [[620,190],[1000,300],[1260,200],[1360,560],[1050,720],[1300,980],[900,1080],[560,940],[260,1040],[130,700],[420,520],[260,300]], boosts: [0.12, 0.38, 0.6, 0.85] },
];

const SP = 6;            // centre-line spacing, px
const GATES = 8;         // checkpoints per lap (last one is the finish line)
const WIN = 28;          // local nearest-search window in segments

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [0, 1].map(k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
}

function buildTrack(def) {
  const P = def.pts, m = P.length, dense = [];
  for (let i = 0; i < m; i++) for (let s = 0; s < 40; s++) dense.push(catmull(P[(i - 1 + m) % m], P[i], P[(i + 1) % m], P[(i + 2) % m], s / 40));
  const dn = dense.length, cum = [0];
  for (let i = 1; i <= dn; i++) { const a = dense[i - 1], b = dense[i % dn]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const len = cum[dn], n = Math.round(len / SP), spacing = len / n;
  const px = new Float64Array(n), py = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = i * spacing; while (cum[j + 1] < d) j++;
    const a = dense[j], b = dense[(j + 1) % dn], f = (d - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
    px[i] = a[0] + (b[0] - a[0]) * f; py[i] = a[1] + (b[1] - a[1]) * f;
  }
  // curve-shortening pass: rounds every corner so the tightest bend is still comfortably drivable
  for (let it = 0; it < (def.smooth || 0); it++) {
    const ox = Float64Array.from(px), oy = Float64Array.from(py);
    for (let i = 0; i < n; i++) { const a = (i - 1 + n) % n, b = (i + 1) % n; px[i] = ox[i] * .5 + (ox[a] + ox[b]) * .25; py[i] = oy[i] * .5 + (oy[a] + oy[b]) * .25; }
  }
  { // fit the world around the loop (180px margin) and move the loop in
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) { x0 = Math.min(x0, px[i]); x1 = Math.max(x1, px[i]); y0 = Math.min(y0, py[i]); y1 = Math.max(y1, py[i]); }
    const M = 190; def.W = Math.ceil(x1 - x0 + 2 * M); def.H = Math.ceil(y1 - y0 + 2 * M);
    for (let i = 0; i < n; i++) { px[i] += M - x0; py[i] += M - y0; }
  }
  const tx = new Float64Array(n), ty = new Float64Array(n), cv = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n, b = (i + 1) % n, dx = px[b] - px[a], dy = py[b] - py[a], l = Math.hypot(dx, dy) || 1; tx[i] = dx / l; ty[i] = dy / l;
  }
  for (let i = 0; i < n; i++) { const b = (i + 4) % n; let d = Math.atan2(ty[b], tx[b]) - Math.atan2(ty[i], tx[i]); d = Math.atan2(Math.sin(d), Math.cos(d)); cv[i] = d; } // turn over 4 segments (signed)
  const half = def.half || 34;
  return { def, id: def.id, name: def.name, theme: def.theme, W: def.W, H: def.H, laps: def.laps, half, D: half + 40, n, spacing, len, px, py, tx, ty, cv,
    boosts: (def.boosts || []).map(f => Math.round(f * n) % n) };
}

const mod = (a, n) => ((a % n) + n) % n;
function pointAt(tr, f) { // float index -> {x,y,tx,ty}
  const n = tr.n, i = Math.floor(mod(f, n)), k = mod(f, n) - i, i2 = (i + 1) % n;
  let tx = tr.tx[i] + (tr.tx[i2] - tr.tx[i]) * k, ty = tr.ty[i] + (tr.ty[i2] - tr.ty[i]) * k; const l = Math.hypot(tx, ty) || 1;
  return { x: tr.px[i] + (tr.px[i2] - tr.px[i]) * k, y: tr.py[i] + (tr.py[i2] - tr.py[i]) * k, tx: tx / l, ty: ty / l };
}
// nearest point on the centre line. hint (float index) limits the search; signed lateral d>0 = right of travel.
function project(tr, x, y, hint) {
  const n = tr.n; let lo = 0, hi = n - 1;
  if (hint != null) { lo = Math.floor(hint) - WIN; hi = Math.floor(hint) + WIN; }
  let best = 1e18, bi = 0, bt = 0, bx = 0, by = 0;
  for (let j = lo; j <= hi; j++) {
    const i = mod(j, n), i2 = i + 1 === n ? 0 : i + 1, ax = tr.px[i], ay = tr.py[i], dx = tr.px[i2] - ax, dy = tr.py[i2] - ay;
    let t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy); t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = ax + dx * t, cy = ay + dy * t, d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
    if (d2 < best) { best = d2; bi = i; bt = t; bx = cx; by = cy; }
  }
  const d = Math.sqrt(best), sgn = ((x - bx) * -tr.ty[bi] + (y - by) * tr.tx[bi]) >= 0 ? -1 : 1; // right-hand normal is (-ty, tx)? we only need consistent sign
  return { idx: mod(bi + bt, n), d, sd: d * sgn, cx: bx, cy: by };
}

// ---------- car ----------
const KEYS0 = () => ({ up: 0, down: 0, steer: 0 });
function newCar(tr, slot) {
  const row = Math.floor(slot / 2), col = slot % 2, back = 22 + row * 24, lat = col ? 11 : -11;
  const p = pointAt(tr, -back / tr.spacing), nx = -p.ty, ny = p.tx;
  const c = { x: p.x + nx * lat, y: p.y + ny * lat, a: Math.atan2(p.ty, p.tx), v: 0, sv: 0, idx: mod(-back / tr.spacing, tr.n), lap: 0, cp: 0, fin: 0, boost: 0, P: 0, lat: 0, hit: 0, drift: 0 };
  return c;
}
const MAXV = 95, BOOSTV = 135;
// Speed classes: Normal (mul 1) is the original test's 95. Steer rate scales with mul so turn radius stays the same at Fast/Turbo.
const SPEEDS = [
  { id: 'slow',  name: 'Slow',  icon: 'snail', mul: 0.72 },
  { id: 'norm',  name: 'Normal', icon: 'car',   mul: 1 },
  { id: 'fast',  name: 'Fast',  icon: 'fast',  mul: 1.28 },
  { id: 'turbo', name: 'Turbo', icon: 'bolt',  mul: 1.55 },
];
// Same handling as the original test: eased steering, grip scales with speed, grass is slower.
function stepCar(c, inp, dt, tr, mul) {
  mul = mul == null ? 1 : mul;
  let pr = project(tr, c.x, c.y, c.idx); c.idx = pr.idx;
  const onRoad = pr.d < tr.half;
  c.boost = Math.max(0, c.boost - dt);
  const maxV = (c.boost > 0 ? BOOSTV : (onRoad ? MAXV : 55)) * mul, acc = (c.boost > 0 ? 260 : (onRoad ? 120 : 80)) * mul;
  const gas = Math.max(0, Math.min(1, +inp.up || 0)), brk = Math.max(0, Math.min(1, +inp.down || 0));
  if (gas) { if (c.v < maxV) c.v = Math.min(maxV, c.v + acc * dt * gas); } else if (brk) c.v -= (c.v > 0 ? 170 : 70) * mul * dt * brk;
  else c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 40 * mul * dt);
  if (c.v > maxV) c.v = Math.max(maxV, c.v - 90 * mul * dt);       // ease down after boost / grass
  c.v = Math.max(-35 * mul, c.v);
  c.sv += (inp.steer - c.sv) * Math.min(1, dt * 8);
  const grip = Math.min(1, Math.abs(c.v) / (30 * mul));
  c.a += c.sv * 2.6 * mul * grip * Math.sign(c.v || 1) * dt; // * mul keeps the turn radius of Normal
  c.x += Math.cos(c.a) * c.v * dt; c.y += Math.sin(c.a) * c.v * dt;
  c.x = Math.max(20, Math.min(tr.W - 20, c.x)); c.y = Math.max(20, Math.min(tr.H - 20, c.y));
  c.drift = (Math.abs(c.sv) > .7 && Math.abs(c.v) > 70 * mul) ? 1 : 0;
  c.onRoad = onRoad;
  // fence: soft wall at D from the centre line. No leaving the corridor = no shortcut cheese.
  pr = project(tr, c.x, c.y, c.idx);
  c.hit = 0;
  if (pr.d > tr.D) {
    const k = tr.D / pr.d; c.x = pr.cx + (c.x - pr.cx) * k; c.y = pr.cy + (c.y - pr.cy) * k;
    const sp = Math.abs(c.v); c.v *= Math.max(0, 1 - 2.4 * dt); c.hit = sp > 40 ? sp : 0;
    pr = project(tr, c.x, c.y, pr.idx);
  }
  c.idx = pr.idx; c.lat = pr.d;
  // boost pads
  if (pr.d < tr.half) for (const b of tr.boosts) { const dl = Math.abs(((pr.idx - b + tr.n / 2) % tr.n + tr.n) % tr.n - tr.n / 2); if (dl < 2.2 && c.boost < 0.6) { c.boost = 1.3; c.padHit = 1; } }
}
// car-to-car shove (local car only, remotes are just ghosts of their own sim)
function bump(c, ox, oy, R) {
  const dx = c.x - ox, dy = c.y - oy, d = Math.hypot(dx, dy);
  if (d < R && d > 0.001) {
    let px = dx / d * (R - d) * 0.5, py = dy / d * (R - d) * 0.5;
    const hx = Math.cos(c.a), hy = Math.sin(c.a), f = px * hx + py * hy;   // being rear-ended must not hand out free distance
    if (f > 0) { px -= hx * f * 0.8; py -= hy * f * 0.8; }
    c.x += px; c.y += py; c.v *= 0.985; return true;
  }
  return false;
}

// put a wedged car back on the centre line, facing the way round the track
function recover(c, tr) { const p = C_pointAt(tr, c.idx); c.x = p.x; c.y = p.y; c.a = Math.atan2(p.ty, p.tx); c.v = 0; c.sv = 0; c.boost = 0; }

// ---------- laps / checkpoints ----------
function gateIdx(tr, j) { return ((j + 1) * tr.n / GATES) % tr.n; }
function cdelta(idx, g, n) { return mod(idx - g + n / 2, n) - n / 2; }
// Advance checkpoint state. Gate j must be crossed forward, in order; gate GATES-1 is the finish line.
function progress(c, prevIdx, tr, laps, raceMs) {
  const n = tr.n; let ev = null;
  if (c.fin) return ev;
  const g = gateIdx(tr, c.cp), d0 = cdelta(prevIdx, g, n), d1 = cdelta(c.idx, g, n);
  if (d0 < 0 && d1 >= 0 && d1 < n / 16) {
    c.cp++; ev = 'cp';
    if (c.cp >= GATES) { c.cp = 0; c.lap++; ev = 'lap'; c.lapAt = raceMs; if (c.lap >= laps) { c.fin = Math.max(1, Math.round(raceMs)); ev = 'fin'; } }
  }
  const seg = n / GATES, f = Math.max(0, Math.min(0.99, cdelta(c.idx, c.cp * seg, n) / seg));
  c.P = c.fin ? c.lap * GATES + 1e6 : c.lap * GATES + c.cp + f;
  return ev;
}
function wrongWay(c, tr) { const i = Math.floor(c.idx) % tr.n; return c.v > 25 && (Math.cos(c.a) * tr.tx[i] + Math.sin(c.a) * tr.ty[i]) < -0.35; }

// entries: [{id, fin, P}] -> sorted ids, finishers by time then the rest by progress
function rank(entries) {
  return entries.slice().sort((a, b) => (a.fin && b.fin) ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : b.P - a.P);
}

// ---------- bot driver ----------
function botInput(c, tr, bot, mul) {
  mul = mul == null ? 1 : mul;
  const look = 7 + Math.floor(Math.abs(c.v) / 11), tgt = pointAt(tr, c.idx + look), nx = -tgt.ty, ny = tgt.tx;
  const tx = tgt.x + nx * bot.lane, ty = tgt.y + ny * bot.lane;
  let da = Math.atan2(ty - c.y, tx - c.x) - c.a; da = Math.atan2(Math.sin(da), Math.cos(da));
  const steer = Math.max(-1, Math.min(1, da * 2.6));
  const i = Math.floor(c.idx) % tr.n; let turn = 0; for (let k = 0; k < 6; k++) turn = Math.max(turn, Math.abs(tr.cv[(i + k * 5) % tr.n]));
  const want = (MAXV * mul * bot.skill) * (1 - Math.min(0.45, turn * 0.55)) * (Math.abs(da) > .6 ? .6 : 1);
  return { up: c.v < want ? 1 : 0, down: c.v > want + 14 * mul ? 1 : 0, steer };
}

const C_pointAt = pointAt;
const api = { recover, TRACKS, SPEEDS, GATES, SP, buildTrack, pointAt, project, newCar, stepCar, bump, progress, gateIdx, rank, botInput, wrongWay, KEYS0, MAXV, BOOSTV, mod };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SSCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
