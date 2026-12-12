// Moon Survivor rules: pure data + step(). No DOM. Deterministic from state.seed. Used by the game and by tests/rules.mjs.
export const W = 700, H = 1000; // arena in ground units (Kingshot-style camera: ground y is drawn squashed by PY, see gfx.js)
export const PY = 0.8; // screen height of one ground unit of y (ortho camera 50 deg up, 45 deg turn)
export const GUNS = {
  blaster: { name: 'Moon Blaster',  cost: 0,   dmg: 16, rate: 2.6, range: 230, speed: 460, pellets: 1, spread: 0.02, pierce: 0, kick: 70 },
  zapper:  { name: 'Rapid Zapper',  cost: 100, dmg: 9,  rate: 9,   range: 200, speed: 440, pellets: 1, spread: 0.12, pierce: 0, kick: 30 },
  scatter: { name: 'Scatter Blast', cost: 150, dmg: 10, rate: 1.2, range: 150, speed: 400, pellets: 6, spread: 0.42, pierce: 0, kick: 90 },
  rail:    { name: 'Rail Beam',     cost: 260, dmg: 15, rate: 6.5, range: 270, speed: 500, pellets: 1, spread: 0.06, pierce: 2, kick: 45 },
};
export const GUN_IDS = Object.keys(GUNS);
// Positions are GROUND points (the feet). foot stays 0 so older tests and clamps keep working.
export const ENEMY = {
  blob:  { name: 'Blob',    hp: 20,  speed: 52, r: 11, touch: 8,  coin: 4,  score: 10,  knock: 1,    foot: 0 },
  eye:   { name: 'Bug-eye', hp: 60,  speed: 40, r: 14, touch: 8,  coin: 14, score: 45,  knock: 0.5,  foot: 0 },
  brute: { name: 'Brute',   hp: 520, speed: 32, r: 30, touch: 22, coin: 70, score: 320, knock: 0.06, foot: 0 },
};
export const ENEMY_IDS = Object.keys(ENEMY);
export const PORTALS = [{ x: 110, y: 150 }, { x: 590, y: 150 }, { x: 110, y: 850 }, { x: 590, y: 850 }, { x: 350, y: 95 }, { x: 350, y: 905 }]; // ground points where aliens arrive
export const OBST = [{ x: 150, y: 400, r: 26 }, { x: 560, y: 620, r: 34 }]; // lander and dome: solid ground circles (feet level)
export const UPS = {
  dmg:   { name: 'Damage',    base: 35, step: 0.25, max: 8 },
  rate:  { name: 'Fire rate', base: 40, step: 0.18, max: 8 },
  speed: { name: 'Move speed', base: 30, step: 0.08, max: 5 },
  hp:    { name: 'Max HP',    base: 35, plus: 20,    max: 8 },
};
export const HEAL = { cost: 25, frac: 0.5 };
export const PLAYER = { hp: 100, speed: 100, r: 11, inv: 0.55, foot: 0 };
export const MAGNET = { r: 78, speed: 330, pickR: 13 };
export const PACK = { chance: 0.035, heal: 25, life: 14 };
export const MAXALIVE = 32;
const MINY = 24;

// ---------- seeded random ----------
export function rnd(st) { let t = (st.seed = (st.seed + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const rr = (st, a, b) => a + (b - a) * rnd(st);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------- waves ----------
export function waveCounts(n) { return { blob: 7 + Math.round(n * 3.9), eye: n >= 2 ? 1 + Math.floor((n - 2) / 2) : 0, brute: Math.min(5, (n % 3 === 0 ? Math.floor(n / 3) : 0) + (n % 5 === 0 ? Math.floor(n / 5) : 0)) }; }
export function waveList(n) { const c = waveCounts(n), L = []; for (let i = 0; i < c.blob; i++) L.push('blob');
  // bug-eyes arrive about 30% in, brutes about 65% in
  const at = (f, k, cnt) => { for (let i = 0; i < cnt; i++) L.splice(Math.min(L.length, Math.floor(L.length * (f + 0.07 * i))), 0, k); };
  at(0.3, 'eye', c.eye); at(0.65, 'brute', c.brute); return L; }
export const hpMul = (n) => 1 + 0.2 * (n - 1) + 0.02 * (n - 1) * (n - 1);
export const enemyHp = (k, n) => Math.round(ENEMY[k].hp * hpMul(n));
export const enemySpeed = (k, n) => ENEMY[k].speed * Math.min(1.5, 1 + 0.02 * (n - 1));
export const waveBonus = (n) => 25 + 9 * n;
export const coinValue = (k, n) => ENEMY[k].coin + (k === 'blob' ? Math.floor(n / 3) : 0);

// ---------- economy ----------
export function upLevel(st, id) { return st.player.up[id] || 0; }
export function price(st, id) {
  if (GUNS[id]) return st.player.owned.includes(id) ? 0 : GUNS[id].cost;
  if (id === 'heal') return HEAL.cost;
  const u = UPS[id]; if (!u) return null; const lv = upLevel(st, id); if (lv >= u.max) return null; return Math.round(u.base * (1 + 0.6 * lv) / 5) * 5;
}
export function shopIds() { return [...GUN_IDS, 'dmg', 'rate', 'speed', 'hp', 'heal']; }
// solid props (lander, dome): push a feet-level point out of every obstacle circle
export function pushOut(x, feetY, rad) { let dx = 0, dy = 0; for (const o of OBST) { const ox = x + dx - o.x, oy = feetY + dy - o.y, d = Math.hypot(ox, oy), m = o.r + rad; if (d < m) { const k = d > 1e-6 ? (m - d) / d : 0; if (d > 1e-6) { dx += ox * k; dy += oy * k; } else dx += m; } } return { dx, dy }; }
export function buy(st, id) {
  if (st.phase !== 'shop') return { ok: false, why: 'phase' };
  const p = st.player;
  if (GUNS[id]) { if (p.owned.includes(id)) { if (p.gun === id) return { ok: false, why: 'equipped' }; p.gun = id; return { ok: true, equip: true }; }
    const c = GUNS[id].cost; if (st.coins < c) return { ok: false, why: 'coins', need: c - st.coins }; st.coins -= c; p.owned.push(id); p.gun = id; st.stats.spent += c; return { ok: true, bought: true }; }
  if (id === 'heal') { if (p.hp >= p.max) return { ok: false, why: 'full' }; if (st.coins < HEAL.cost) return { ok: false, why: 'coins', need: HEAL.cost - st.coins };
    st.coins -= HEAL.cost; st.stats.spent += HEAL.cost; p.hp = Math.min(p.max, p.hp + Math.round(p.max * HEAL.frac)); return { ok: true, bought: true }; }
  const c = price(st, id); if (c == null) return { ok: false, why: 'max' }; if (st.coins < c) return { ok: false, why: 'coins', need: c - st.coins };
  st.coins -= c; st.stats.spent += c; p.up[id] = upLevel(st, id) + 1;
  if (id === 'hp') { p.max = PLAYER.hp + UPS.hp.plus * p.up.hp; p.hp += UPS.hp.plus; }
  return { ok: true, bought: true };
}
export const dmgMul = (st) => 1 + UPS.dmg.step * upLevel(st, 'dmg');
export const rateMul = (st) => 1 + UPS.rate.step * upLevel(st, 'rate');
export const moveSpeed = (st) => PLAYER.speed * (1 + UPS.speed.step * upLevel(st, 'speed'));
export const shotDmg = (st) => GUNS[st.player.gun].dmg * dmgMul(st);
export const fireRate = (st) => GUNS[st.player.gun].rate * rateMul(st);

// ---------- state ----------
export function newGame(seed = 1) {
  return { seed: seed >>> 0, t: 0, wave: 0, phase: 'shop', coins: 0, score: 0, nid: 1, ev: [], enemies: [], bullets: [], eb: [], pickups: [],
    spawn: { queue: [], timer: 0, total: 0 }, stats: { kills: 0, spent: 0, taken: 0 }, over: false, clearT: 0,
    player: { x: W / 2, y: H / 2, vx: 0, vy: 0, hp: PLAYER.hp, max: PLAYER.hp, gun: 'blaster', owned: ['blaster'], up: { dmg: 0, rate: 0, speed: 0, hp: 0 }, cd: 0, face: -Math.PI / 2, inv: 0, hurtT: 0, flashT: 0 } };
}
const ev = (st, o) => { if (st.ev.length < 200) st.ev.push(o); };
export function startWave(st) {
  if (st.phase !== 'shop' || st.over) return false; st.wave++; st.phase = 'play';
  const L = waveList(st.wave); st.spawn = { queue: L, timer: 0.5, total: L.length, gap: Math.max(0.32, Math.min(1.1, 15 / L.length)) };
  ev(st, { k: 'wave', n: st.wave }); return true;
}
export const enemiesLeft = (st) => st.spawn.queue.length + st.enemies.length;

function spawnEnemy(st, k) {
  const p = st.player, D = ENEMY[k]; const far = PORTALS.filter((q) => Math.hypot(q.x - p.x, q.y - (p.y + PLAYER.foot)) > 300);
  let pt; if (far.length) pt = far[Math.floor(rnd(st) * far.length)]; else { pt = PORTALS[0]; for (const q of PORTALS) if (Math.hypot(q.x - p.x, q.y - p.y) > Math.hypot(pt.x - p.x, pt.y - p.y)) pt = q; }
  const x = clamp(pt.x + rr(st, -14, 14), D.r, W - D.r), y = clamp(pt.y - D.foot + rr(st, -6, 6), MINY, H - 24);
  const hp = enemyHp(k, st.wave), e = { id: st.nid++, k, x, y, hp, max: hp, vx: 0, vy: 0, kx: 0, ky: 0, flash: 0, cd: 1.1 + rnd(st), touch: 0, face: 0, mode: 'chase', mt: 2.5 + rnd(st) * 2, dx: 0, dy: 0, wob: rnd(st) * 6.28, born: st.t };
  st.enemies.push(e); return e;
}

// ---------- auto-walk: slide away from enemies and shots, drift to coins, otherwise circle the arena ----------
export function autoDir(st) {
  const p = st.player; let ax = 0, ay = 0, near = 1e9;
  for (const e of st.enemies) { const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1, R = e.k === 'blob' ? 150 : e.k === 'eye' ? 190 : 230; if (d < near) near = d; if (d < R) { const w = Math.pow((R - d) / R, 1.5) * (e.k === 'blob' ? 1 : 1.5); ax += dx / d * w; ay += dy / d * w; } }
  for (const b of st.eb) { const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1; if (d < 110) { const px = -b.vy, py = b.vx, pl = Math.hypot(px, py) || 1, s = (px * dx + py * dy) >= 0 ? 1 : -1; ax += px / pl * s * 0.9; ay += py / pl * s * 0.9; } }
  for (const o of OBST) { const dx = p.x - o.x, dy = p.y + PLAYER.foot - o.y, d = Math.hypot(dx, dy) || 1, R = o.r + 50; if (d < R) { const w = (R - d) / R * 1.2; ax += dx / d * w; ay += dy / d * w; } }
  const m = 90; if (p.x < m) ax += (m - p.x) / m * 1.4; if (p.x > W - m) ax -= (p.x - (W - m)) / m * 1.4; if (p.y < m) ay += (m - p.y) / m * 1.4; if (p.y > H - m) ay -= (p.y - (H - m)) / m * 1.4;
  if (near > 110) { let best = null, bd = 190; const gy = p.y; for (const c of st.pickups) { const d = Math.hypot(c.x - p.x, c.y - gy); if (d < bd) { bd = d; best = c; } } if (best) { ax += (best.x - p.x) / bd * 0.8; ay += (best.y - gy) / bd * 0.8; } }
  const mag = Math.hypot(ax, ay);
  if (mag < 0.12) { const a = st.t * 0.35, tx = W / 2 + Math.cos(a) * W * 0.28, ty = H / 2 + Math.sin(a * 1.3) * H * 0.32, dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1; return { x: dx / d * 0.55, y: dy / d * 0.55 }; }
  const s = Math.min(1, mag) / mag; return { x: ax * s, y: ay * s };
}

export function nearest(st, range) { const p = st.player; let best = null, bd = range; for (const e of st.enemies) { const d = Math.hypot(e.x - p.x, e.y - p.y) - ENEMY[e.k].r; if (d < bd) { bd = d; best = e; } } return best; }

function hurtPlayer(st, dmg, x, y) {
  const p = st.player; if (p.inv > 0 || st.over) return false; p.hp -= dmg; p.inv = PLAYER.inv; p.hurtT = 0.35; st.stats.taken += dmg; ev(st, { k: 'hurt', x: p.x, y: p.y, dmg, fx: x, fy: y });
  if (p.hp <= 0) { p.hp = 0; st.over = true; st.phase = 'over'; ev(st, { k: 'over' }); } return true;
}
function killEnemy(st, e) {
  const i = st.enemies.indexOf(e); if (i < 0) return; st.enemies.splice(i, 1); st.stats.kills++; st.score += ENEMY[e.k].score;
  const val = coinValue(e.k, st.wave), n = e.k === 'blob' ? 1 : e.k === 'eye' ? 3 : 12, each = Math.max(1, Math.round(val / n));
  for (let j = 0; j < n; j++) { const a = rr(st, 0, 6.28), s = rr(st, 20, e.k === 'blob' ? 40 : 110); st.pickups.push({ id: st.nid++, t: 'coin', x: e.x + Math.cos(a) * 4, y: e.y + Math.sin(a) * 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s, v: j === n - 1 ? Math.max(1, val - each * (n - 1)) : each, age: 0 }); }
  if (e.k !== 'brute' && rnd(st) < PACK.chance) st.pickups.push({ id: st.nid++, t: 'medkit', x: e.x, y: e.y, vx: 0, vy: 0, v: PACK.heal, age: 0 });
  ev(st, { k: 'kill', x: e.x, y: e.y, kind: e.k, big: e.k === 'brute', f: e.face });
}
function damageEnemy(st, e, dmg, dirx, diry, kick) {
  e.hp -= dmg; e.flash = 0.1; const kn = (kick || 0) * ENEMY[e.k].knock; e.kx += dirx * kn; e.ky += diry * kn; ev(st, { k: 'hit', x: e.x, y: e.y, dmg: Math.round(dmg), kind: e.k });
  if (e.hp <= 0) killEnemy(st, e); return e.hp <= 0;
}

export function step(st, dt, move) {
  if (st.phase !== 'play') return;
  const p = st.player; st.t += dt;
  // player move
  let mx = move ? move.x : 0, my = move ? move.y : 0; const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
  const sp = moveSpeed(st); p.vx = mx * sp; p.vy = my * sp; p.x = clamp(p.x + p.vx * dt, PLAYER.r, W - PLAYER.r); p.y = clamp(p.y + p.vy * dt, MINY, H - 24);
  { const o = pushOut(p.x, p.y + PLAYER.foot, 7); p.x = clamp(p.x + o.dx, PLAYER.r, W - PLAYER.r); p.y = clamp(p.y + o.dy, MINY, H - 24); }
  p.inv = Math.max(0, p.inv - dt); p.hurtT = Math.max(0, p.hurtT - dt); p.flashT = Math.max(0, p.flashT - dt);
  // spawn
  const sq = st.spawn; if (sq.queue.length) { sq.timer -= dt; if (sq.timer <= 0 && st.enemies.length < MAXALIVE) { const k = sq.queue.shift(); spawnEnemy(st, k); sq.timer = k === 'blob' ? sq.gap : 1.2; if (k === 'brute') ev(st, { k: 'arrive', kind: k }); } }
  // aim + fire
  const g = GUNS[p.gun], tgt = nearest(st, g.range); p.cd -= dt;
  if (tgt) { p.face = Math.atan2(tgt.y - p.y, tgt.x - p.x); if (p.cd <= 0) { p.cd = 1 / fireRate(st); fire(st, g); } } else if (ml > 0.05) p.face = Math.atan2(my, mx);
  // player bullets
  for (let i = st.bullets.length - 1; i >= 0; i--) { const b = st.bullets[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; let gone = b.life <= 0 || b.x < 0 || b.x > W || b.y < 0 || b.y > H;
    if (!gone) for (const e of st.enemies) { if (b.hit.includes(e.id)) continue; if (Math.hypot(e.x - b.x, e.y - b.y) < ENEMY[e.k].r + 5) { b.hit.push(e.id); const l = Math.hypot(b.vx, b.vy); damageEnemy(st, e, b.dmg, b.vx / l, b.vy / l, b.kick); if (b.pierce-- <= 0) { gone = true; break; } } }
    if (gone) st.bullets.splice(i, 1); }
  // enemies
  for (const e of st.enemies.slice()) { if (!st.enemies.includes(e)) continue; const D = ENEMY[e.k], sp0 = enemySpeed(e.k, st.wave); e.flash = Math.max(0, e.flash - dt); e.touch = Math.max(0, e.touch - dt);
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1; let ux = dx / d, uy = dy / d, v = sp0; e.face = Math.atan2(dy, dx);
    if (e.k === 'blob') { e.wob += dt * 3; const w = Math.sin(e.wob) * 0.35; const cs = Math.cos(w), sn = Math.sin(w); const tx = ux * cs - uy * sn; uy = ux * sn + uy * cs; ux = tx; }
    else if (e.k === 'eye') { // bug-eye: keeps its distance and spits red goo
      if (d < 170) { v = -sp0 * 0.9; } else if (d < 240) v = 0; e.cd -= dt;
      if (e.cd <= 0 && d < 400) { e.cd = 2.2; const a = Math.atan2(dy, dx); st.eb.push({ id: st.nid++, x: e.x + Math.cos(a) * 18, y: e.y + Math.sin(a) * 18, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, dmg: 12, r: 6, life: 3.2, orb: true }); ev(st, { k: 'spit', x: e.x, y: e.y }); } }
    else { // brute: chases, telegraphs (red), then charges
      e.mt -= dt; if (e.mode === 'chase') { if (e.mt <= 0) { e.mode = 'wind'; e.mt = 0.8; e.dx = ux; e.dy = uy; ev(st, { k: 'windup', x: e.x, y: e.y }); } }
      else if (e.mode === 'wind') { v = 0; e.dx = ux; e.dy = uy; if (e.mt <= 0) { e.mode = 'dash'; e.mt = 0.65; } }
      else if (e.mode === 'dash') { v = sp0 * 5.2; ux = e.dx; uy = e.dy; if (e.mt <= 0) { e.mode = 'chase'; e.mt = 3 + rnd(st) * 1.5; } } }
    e.x += ux * v * dt + e.kx * dt; e.y += uy * v * dt + e.ky * dt; const kd = Math.pow(0.0006, dt); e.kx *= kd; e.ky *= kd; // knockback decays fast
    { const o = pushOut(e.x, e.y + D.foot, 8); e.x += o.dx; e.y += o.dy; } e.x = clamp(e.x, D.r, W - D.r); e.y = clamp(e.y, MINY, H - 24);
    if (d < D.r + PLAYER.r && e.touch <= 0) { e.touch = 0.8; if (hurtPlayer(st, D.touch, e.x, e.y)) { e.kx -= ux * 90; e.ky -= uy * 90; } }
    if (e.mode === 'dash' && d < D.r + PLAYER.r + 4) hurtPlayer(st, D.touch, e.x, e.y); }
  // soft separation
  const E = st.enemies; for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const a = E[i], b = E[j], m = ENEMY[a.k].r + ENEMY[b.k].r - 3, dx = b.x - a.x, dy = b.y - a.y; if (Math.abs(dx) > m || Math.abs(dy) > m) continue; const d = Math.hypot(dx, dy) || 0.01; if (d < m) { const push = (m - d) * 0.5 / d, wa = ENEMY[b.k].r / (ENEMY[a.k].r + ENEMY[b.k].r), wb = 1 - wa; a.x -= dx * push * wa * 2; a.y -= dy * push * wa * 2; b.x += dx * push * wb * 2; b.y += dy * push * wb * 2; } }
  // enemy bullets
  for (let i = st.eb.length - 1; i >= 0; i--) { const b = st.eb[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; let gone = b.life <= 0 || b.x < 0 || b.x > W || b.y < 0 || b.y > H;
    if (!gone && Math.hypot(p.x - b.x, p.y - b.y) < PLAYER.r + b.r) { if (hurtPlayer(st, b.dmg, b.x, b.y)) { gone = true; if (b.orb) ev(st, { k: 'splat', x: b.x, y: b.y }); } }
    if (gone) st.eb.splice(i, 1); }
  // pickups + coin magnet
  for (let i = st.pickups.length - 1; i >= 0; i--) { const c = st.pickups[i]; c.age += dt; const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy) || 1; let take = false; // pickups lie on the ground: measure to the astronaut's feet
    if (c.t === 'coin' && (d < MAGNET.r || c.mag)) { c.mag = true; const s = MAGNET.speed * (1 + (1 - Math.min(1, d / MAGNET.r))); c.x += dx / d * s * dt; c.y += dy / d * s * dt; c.vx = c.vy = 0; } else { c.x += c.vx * dt; c.y += c.vy * dt; const f = Math.pow(0.02, dt); c.vx *= f; c.vy *= f; }
    if (d < MAGNET.pickR + PLAYER.r * 0.4) take = true;
    if (take) { if (c.t === 'coin') { st.coins += c.v; st.score += c.v; ev(st, { k: 'coin', x: c.x, y: c.y, v: c.v }); } else { if (p.hp >= p.max) { if (c.age < PACK.life) continue; } else { p.hp = Math.min(p.max, p.hp + c.v); ev(st, { k: 'heal', x: c.x, y: c.y, v: c.v }); } } st.pickups.splice(i, 1); continue; }
    if (c.t === 'medkit' && c.age > PACK.life) st.pickups.splice(i, 1); }
  // wave clear
  if (!st.over && st.spawn.queue.length === 0 && st.enemies.length === 0) {
    for (const c of st.pickups) if (c.t === 'coin') { st.coins += c.v; st.score += c.v; } st.pickups = []; st.eb = []; st.bullets = [];
    const bonus = waveBonus(st.wave); st.coins += bonus; st.score += 50 * st.wave; st.phase = 'shop'; st.clearT = st.t; ev(st, { k: 'clear', n: st.wave, bonus }); }
}
function fire(st, g) {
  const p = st.player, dm = shotDmg(st);
  for (let i = 0; i < g.pellets; i++) { const a = p.face + (rnd(st) - 0.5) * 2 * g.spread; st.bullets.push({ x: p.x + Math.cos(p.face) * 14, y: p.y + Math.sin(p.face) * 14, vx: Math.cos(a) * g.speed, vy: Math.sin(a) * g.speed, dmg: dm, life: g.range / g.speed, pierce: g.pierce, kick: g.kick, hit: [] }); }
  ev(st, { k: 'shoot', gun: p.gun, x: p.x, y: p.y, a: p.face }); p.flashT = 0.06;
}
