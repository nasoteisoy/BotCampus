// Island Defense rules: the whole match as plain data (no DOM). Used by solo play, the online host, the guest's
// prediction between snapshots, and the node rules tests. Deterministic: no random numbers, so host and guest agree.
export const TILE = 32, COLS = 9, ROWS = 17, WAVES = 12;
export const START_GOLD = 200, START_LIVES = 20;
export const KINDS = ['archer', 'cannon', 'frost', 'catapult'];
export const COST = { archer: [50, 40, 70], cannon: [80, 65, 110], frost: [70, 55, 90], catapult: [120, 95, 160] }; // build, to L2, to L3
export const SELL_BACK = 0.6;
// range / splash in tiles, rate in seconds between shots
export const TOWER = {
  archer: { range: [2.6, 2.9, 3.2], rate: [0.75, 0.6, 0.5], dmg: [9, 15, 24], speed: 280 },
  cannon: { range: [2.3, 2.5, 2.7], rate: [1.6, 1.45, 1.3], dmg: [22, 36, 55], splash: [0.9, 1.0, 1.1], speed: 210 },
  frost: { range: [2.2, 2.4, 2.6], rate: [1.2, 1.1, 1.0], dmg: [3, 5, 8], slow: [0.45, 0.55, 0.65], slowT: 2, speed: 190 },
  catapult: { range: [3.6, 4.0, 4.4], min: 1.2, rate: [3.0, 2.7, 2.4], dmg: [45, 75, 115], splash: [1.1, 1.25, 1.4], flight: 0.9 },
};
export const RAIDER = { // hp at wave 1, speed in tiles per second, gold when stopped, lives lost if it reaches the hall
  small: { hp: 30, speed: 1.0, gold: 6, harm: 1 },
  fast: { hp: 22, speed: 1.8, gold: 7, harm: 1 },
  brute: { hp: 150, speed: 0.6, gold: 20, harm: 3 },
};
export const hpScale = (n) => 1 + 0.2 * (n - 1);

// ---- the island map ----
// Lead: Art's v2 mock map (tools/build_assets.py MAPROWS): an organic coast drawn with the v2 shore, outer-corner and
// inner (bay) corner tiles, and roads with bends. '.' water, g grass, p road, L landing, H/h village hall.
export const MAPROWS = ['.........',
  '...gggLg.', '..gHhgpg.', '.gghhgpgg', '.gggpgpgg', '.gggpppg.', 'ggggpggg.', 'ggggpggg.', '.Lpppggg.', '.gggpggg.', '.gggpppL.', '.gggpggg.', '..ggpggg.', '..ggpgg..', '...gLg...', '.........', '.........'];
export const HALL = { x: 0, y: 0, door: { x: 0, y: 0 }, cells: [] };
const seg = (pts) => { const out = []; for (let i = 0; i < pts.length - 1; i++) { let [c, r] = pts[i]; const [c2, r2] = pts[i + 1]; const dc = Math.sign(c2 - c), dr = Math.sign(r2 - r); if (!i) out.push([c, r]); while (c !== c2 || r !== r2) { c += dc; r += dr; out.push([c, r]); } } return out; };
// each lane: landing tile, then the road to the tile under the hall. side = which side the water is on.
export const LANES = [
  { id: 'S', name: 'South beach', side: 'S', cells: seg([[4, 14], [4, 4]]) },
  { id: 'N', name: 'North beach', side: 'N', cells: seg([[6, 1], [6, 5], [4, 5], [4, 4]]) },
  { id: 'E', name: 'East beach', side: 'E', cells: seg([[7, 10], [4, 10], [4, 4]]) },
  { id: 'W', name: 'West beach', side: 'W', cells: seg([[1, 8], [4, 8], [4, 4]]) },
];
const SIDE = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const ctr = (c) => (c + 0.5) * TILE;
const K = { '.': 'w', g: 'g', p: 'p', L: 'l', H: 'h', h: 'h' };
export const GRID = MAPROWS.map((row) => [...row].map((ch) => K[ch]));
export const kindAt = (c, r) => (r >= 0 && r < ROWS && c >= 0 && c < COLS ? GRID[r][c] : 'w');
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (kindAt(c, r) === 'h') HALL.cells.push(c + ',' + r);
{ const hc = HALL.cells.map((k) => k.split(',').map(Number)); const c0 = Math.min(...hc.map((q) => q[0])), c1 = Math.max(...hc.map((q) => q[0])), r1 = Math.max(...hc.map((q) => q[1]));
  HALL.x = ((c0 + c1 + 1) / 2) * TILE; HALL.y = (r1 + 1) * TILE - 24; HALL.door = { x: ctr(4), y: ctr(4) - 8 }; }
const isRoad = (c, r) => { const k = kindAt(c, r); return k === 'p' || k === 'l' || k === 'h'; };
for (const L of LANES) {
  L.pts = L.cells.map(([c, r]) => ({ x: ctr(c), y: ctr(r) })); L.pts.push({ ...HALL.door });
  L.len = [0]; for (let i = 1; i < L.pts.length; i++) L.len.push(L.len[i - 1] + Math.hypot(L.pts[i].x - L.pts[i - 1].x, L.pts[i].y - L.pts[i - 1].y));
  const [c, r] = L.cells[0], [dx, dy] = SIDE[L.side];
  L.dock = { x: ctr(c + dx), y: ctr(r + dy) }; L.sea = { x: ctr(c + dx * 5), y: ctr(r + dy * 5) }; // boats sail from sea to dock
  L.landing = { c, r };
}
const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const DIAG = { NE: [1, -1], SE: [1, 1], SW: [-1, 1], NW: [-1, -1] };
const isWater = (c, r) => kindAt(c, r) === 'w';
const isLand = (c, r) => !isWater(c, r);
// which sprite tile to draw at a cell (names from assets.json "tiles"); same autotiling as Lead: Art's mock
export function tileName(c, r) {
  const k = kindAt(c, r);
  if (k === 'w') return 'water_';
  if (k === 'l') { const L = LANES.find((x) => x.landing.c === c && x.landing.r === r); return 'landing_' + L.side; }
  if (k === 'p') {
    const con = Object.entries(DIRS).filter(([, [dx, dy]]) => isRoad(c + dx, r + dy)).map(([d]) => d);
    const key = [...con].sort((a, b) => 'NESW'.indexOf(a) - 'NESW'.indexOf(b)).join('');
    const M = { NS: 'path_NS', EW: 'path_EW', ES: 'path_SE', EN: 'path_NE', NW: 'path_NW', SW: 'path_SW', ENW: 'path_T_noS', NSW: 'path_T_noE', ESW: 'path_T_noN', ENS: 'path_T_noW' };
    return M[key] || 'path_NS';
  }
  const wn = Object.entries(DIRS).filter(([, [dx, dy]]) => isWater(c + dx, r + dy)).map(([d]) => d);
  if (k === 'h' || !wn.length) {
    const dg = Object.entries(DIAG).filter(([, [dx, dy]]) => isWater(c + dx, r + dy)).map(([d]) => d);
    if (dg.length && k === 'g') return 'inner_' + dg[0];
    const deep = k === 'g' && [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => (i === 0 && j === 0) || isLand(c + i, r + j))) && [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => isLand(c + 2 * i, r + 2 * j)));
    return (deep ? 'grass_hi_' : 'grass_') + 'abc'[(((c * 7 + r * 3) % 3) + 3) % 3];
  }
  if (wn.length === 1) return 'shore_' + wn[0];
  if (wn.length === 2) { const s = new Set(wn); if (s.has('N') && s.has('E')) return 'outer_NE'; if (s.has('S') && s.has('E')) return 'outer_SE'; if (s.has('S') && s.has('W')) return 'outer_SW'; if (s.has('N') && s.has('W')) return 'outer_NW'; }
  return 'shore_' + wn[0];
}
export const canBuildCell = (st, c, r) => kindAt(c, r) === 'g' && !st.towers.some((t) => t.c === c && t.r === r);

// ---- waves ----
export function waveLanes(n) { return n === 1 ? ['S'] : n === 2 ? ['S', 'N'] : n === 3 ? ['S', 'N', 'E'] : ['S', 'N', 'E', 'W']; }
export function waveList(n) { // raiders in this wave, in landing order
  const small = 5 + 2 * n, fast = n >= 2 ? 1 + n : 0, brute = n >= 4 ? Math.floor((n - 2) / 2) : 0; const out = [];
  for (let i = 0; i < small; i++) out.push('small');
  for (let i = 0; i < fast; i++) out.splice(Math.min(out.length, 2 + i * 3), 0, 'fast');
  for (let i = 0; i < brute; i++) out.splice(Math.min(out.length, 4 + i * 5), 0, 'brute');
  return out;
}
export function wavePlan(n) { // boats: { lane, at (s after the wave starts), load }
  const lanes = waveLanes(n), list = waveList(n), per = Object.fromEntries(lanes.map((l) => [l, []]));
  list.forEach((k, i) => per[lanes[i % lanes.length]].push(k));
  const boats = [];
  for (const [li, l] of lanes.entries()) { const q = per[l]; for (let b = 0; b * 4 < q.length; b++) boats.push({ lane: l, at: li * 1.5 + b * 9, load: q.slice(b * 4, b * 4 + 4) }); }
  return boats.sort((a, b) => a.at - b.at);
}

// ---- new game ----
export function newGame(o = {}) {
  return { v: 1, mode: o.mode || 'solo', t: 0, lives: START_LIVES, maxLives: START_LIVES, gold: START_GOLD, wave: 0, waveOn: false, wt: 0,
    plan: [], boats: [], raiders: [], towers: [], shots: [], ev: [], evSeq: 0, nid: 1, over: null, ack: { p2: 0 },
    stats: { kills: 0, built: 0, earned: 0, leaked: 0 } };
}
const ev = (st, e) => { st.evSeq++; st.ev.push({ s: st.evSeq, ...e }); if (st.ev.length > 40) st.ev.splice(0, st.ev.length - 40); };
export const laneOf = (id) => LANES.find((l) => l.id === id);
export const headingIx = (dx, dy, n = 8) => ((Math.round(Math.atan2(dx, -dy) / (2 * Math.PI / n)) % n) + n) % n;
export const range = (t) => TOWER[t.k].range[t.lv - 1] * TILE;
export const upCost = (t) => (t.lv >= 3 ? null : COST[t.k][t.lv]);
export const sellValue = (t) => Math.floor(t.spent * SELL_BACK);
export const towerAt = (st, c, r) => st.towers.find((t) => t.c === c && t.r === r);

// ---- player commands (solo, host, and the guest's commands the host applies) ----
// c: { a: 'build', k, c, r } | { a: 'up', id } | { a: 'sell', id } | { a: 'wave' }
export function cmd(st, who, c) {
  if (st.over) return { ok: false, why: 'over' };
  if (c.a === 'build') {
    if (!KINDS.includes(c.k)) return { ok: false, why: 'kind' };
    if (!canBuildCell(st, c.c, c.r)) return { ok: false, why: 'spot' };
    const cost = COST[c.k][0]; if (st.gold < cost) return { ok: false, why: 'gold', need: cost - Math.floor(st.gold) };
    st.gold -= cost; const t = { id: st.nid++, k: c.k, c: c.c, r: c.r, x: ctr(c.c), y: ctr(c.r), lv: 1, cd: 0.3, aim: 4, spent: cost, by: who, ft: 0 };
    st.towers.push(t); st.stats.built++; ev(st, { ty: 'build', id: t.id, x: t.x, y: t.y, by: who }); return { ok: true, id: t.id };
  }
  if (c.a === 'up' || c.a === 'sell') {
    const t = st.towers.find((x) => x.id === c.id); if (!t) return { ok: false, why: 'gone' };
    if (c.a === 'up') { const cost = upCost(t); if (cost == null) return { ok: false, why: 'max' }; if (st.gold < cost) return { ok: false, why: 'gold', need: cost - Math.floor(st.gold) };
      st.gold -= cost; t.spent += cost; t.lv++; ev(st, { ty: 'up', id: t.id, x: t.x, y: t.y, lv: t.lv, by: who }); return { ok: true }; }
    if (t.by !== who) return { ok: false, why: 'notyours' };
    const back = sellValue(t); st.gold += back; st.towers = st.towers.filter((x) => x !== t); ev(st, { ty: 'sell', x: t.x, y: t.y, gold: back, k: t.k, by: who }); return { ok: true, gold: back };
  }
  if (c.a === 'wave') { if (st.waveOn) return { ok: false, why: 'on' }; if (st.wave >= WAVES) return { ok: false, why: 'last' }; startWave(st, who); return { ok: true }; }
  return { ok: false, why: 'cmd' };
}
export function startWave(st, who) {
  st.wave++; st.waveOn = true; st.wt = 0; st.plan = wavePlan(st.wave).map((b) => ({ ...b, load: b.load.slice() }));
  st.waveTotal = st.plan.reduce((a, b) => a + b.load.length, 0); st.waveLeft = st.waveTotal;
  ev(st, { ty: 'wave', n: st.wave, by: who });
}

// ---- simulation ----
export function step(st, dt) { while (dt > 1e-6) { const h = Math.min(dt, 0.05); tick(st, h); dt -= h; } }
function tick(st, dt) {
  if (st.over) return;
  st.t += dt;
  if (st.waveOn) {
    st.wt += dt;
    while (st.plan.length && st.plan[0].at <= st.wt) { const b = st.plan.shift(); const L = laneOf(b.lane);
      st.boats.push({ id: st.nid++, lane: b.lane, x: L.sea.x, y: L.sea.y, h: headingIx(L.dock.x - L.sea.x, L.dock.y - L.sea.y), ph: 'in', t: 0, load: b.load, n: st.wave }); ev(st, { ty: 'boat', lane: b.lane }); }
  }
  // boats: sail in, drop raiders one by one on the landing, sail back out
  for (const B of st.boats) {
    const L = laneOf(B.lane); B.t += dt;
    if (B.ph === 'in') { const d = Math.hypot(L.dock.x - B.x, L.dock.y - B.y), sp = 70 * dt; if (d <= sp) { B.x = L.dock.x; B.y = L.dock.y; B.ph = 'drop'; B.t = 0.3; } else { B.x += (L.dock.x - B.x) / d * sp; B.y += (L.dock.y - B.y) / d * sp; } }
    else if (B.ph === 'drop') { if (B.t >= 0.55) { B.t = 0; const k = B.load.shift(); if (k) spawnRaider(st, k, L, B.n); if (!B.load.length) { B.ph = 'out'; B.h = (B.h + 4) % 8; } } }
    else { const d = Math.hypot(L.sea.x - B.x, L.sea.y - B.y), sp = 80 * dt; if (d <= sp) B.gone = true; else { B.x += (L.sea.x - B.x) / d * sp; B.y += (L.sea.y - B.y) / d * sp; } }
  }
  st.boats = st.boats.filter((b) => !b.gone);
  // raiders walk the road toward the hall
  for (const R0 of st.raiders) {
    const L = laneOf(R0.lane), K = RAIDER[R0.k];
    if (R0.slowT > 0) { R0.slowT -= dt; if (R0.slowT <= 0) R0.slowF = 0; }
    if (R0.ht > 0) R0.ht -= dt;
    R0.d += K.speed * TILE * (1 - (R0.slowF || 0)) * dt;
    if (R0.d >= L.len[L.len.length - 1]) { R0.dead = true; st.lives = Math.max(0, st.lives - K.harm); st.stats.leaked++; st.waveLeft--; ev(st, { ty: 'leak', x: HALL.door.x, y: HALL.door.y, harm: K.harm, k: R0.k }); continue; }
    place(R0, L);
  }
  st.raiders = st.raiders.filter((r) => !r.dead);
  // towers pick the raider closest to the hall inside their range
  for (const T of st.towers) {
    const S = TOWER[T.k]; T.cd -= dt; if (T.ft > 0) T.ft -= dt;
    if (T.cd > 0) continue;
    const rg = range(T), mn = (S.min || 0) * TILE; let best = null;
    for (const R0 of st.raiders) { const d = Math.hypot(R0.x - T.x, R0.y - T.y); if (d <= rg && d >= mn && (!best || R0.d > best.d)) best = R0; }
    if (!best) continue;
    T.cd = S.rate[T.lv - 1]; T.ft = 0.18;
    T.aim = headingIx(best.x - T.x, best.y - T.y);
    const lv = T.lv - 1;
    if (T.k === 'catapult') { // lob a rock where the raider will be
      const L = laneOf(best.lane); const ahead = { d: best.d + RAIDER[best.k].speed * TILE * (1 - (best.slowF || 0)) * S.flight }; place(ahead, L);
      st.shots.push({ id: st.nid++, k: 'rock', x: T.x, y: T.y - 10, x0: T.x, y0: T.y - 10, tx: ahead.x, ty: ahead.y, t: 0, T: S.flight, dmg: S.dmg[lv], splash: S.splash[lv] * TILE });
    } else {
      st.shots.push({ id: st.nid++, k: T.k === 'archer' ? 'arrow' : T.k === 'cannon' ? 'ball' : 'ice', x: T.x, y: T.y - 6, tid: best.id, tx: best.x, ty: best.y - 8, sp: S.speed, dmg: S.dmg[lv], splash: S.splash ? S.splash[lv] * TILE : 0, slow: S.slow ? S.slow[lv] : 0, slowT: S.slowT || 0, h: T.aim });
    }
    ev(st, { ty: 'fire', k: T.k, id: T.id, x: T.x, y: T.y });
  }
  // shots fly and hit
  for (const P of st.shots) {
    if (P.k === 'rock') { P.t += dt; const f = Math.min(1, P.t / P.T); P.x = P.x0 + (P.tx - P.x0) * f; P.y = P.y0 + (P.ty - P.y0) * f; if (f >= 1) { P.done = true; boom(st, P); } continue; }
    const tg = st.raiders.find((r) => r.id === P.tid); if (tg) { P.tx = tg.x; P.ty = tg.y - 8; }
    const dx = P.tx - P.x, dy = P.ty - P.y, d = Math.hypot(dx, dy), sp = P.sp * dt; P.h = headingIx(dx, dy);
    if (d <= sp + 2) { P.x = P.tx; P.y = P.ty; P.done = true; if (P.splash) boom(st, P); else if (tg) hurt(st, tg, P); ev(st, { ty: 'hit', k: P.k, x: P.x, y: P.y }); }
    else { P.x += dx / d * sp; P.y += dy / d * sp; }
  }
  st.shots = st.shots.filter((p) => !p.done);
  st.raiders = st.raiders.filter((r) => !r.dead);
  // wave over?
  if (st.waveOn && !st.plan.length && !st.boats.some((b) => b.load.length) && !st.raiders.length) {
    st.waveOn = false; const bonus = 20 + 5 * st.wave; st.gold += bonus; st.stats.earned += bonus; ev(st, { ty: 'clear', n: st.wave, gold: bonus });
    if (st.wave >= WAVES && st.lives > 0) { st.over = { win: true, t: st.t }; ev(st, { ty: 'over', win: true }); }
  }
  if (st.lives <= 0 && !st.over) { st.over = { win: false, t: st.t }; ev(st, { ty: 'over', win: false }); }
}
function spawnRaider(st, k, L, n) {
  const hp = Math.round(RAIDER[k].hp * hpScale(n));
  const R0 = { id: st.nid++, k, lane: L.id, d: 0, hp, max: hp, slowT: 0, slowF: 0, ht: 0, x: L.pts[0].x, y: L.pts[0].y, dir: 'down' };
  place(R0, L); st.raiders.push(R0);
}
export function place(R0, L) { // put a walker at distance d along lane L and set its facing
  let i = 1; while (i < L.len.length - 1 && L.len[i] < R0.d) i++;
  const a = L.pts[i - 1], b = L.pts[i], f = Math.max(0, Math.min(1, (R0.d - L.len[i - 1]) / (L.len[i] - L.len[i - 1] || 1)));
  R0.x = a.x + (b.x - a.x) * f; R0.y = a.y + (b.y - a.y) * f;
  const dx = b.x - a.x, dy = b.y - a.y; R0.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
}
function boom(st, P) {
  for (const R0 of st.raiders) if (!R0.dead && Math.hypot(R0.x - P.x, R0.y - 8 - P.y) <= P.splash + 6) hurt(st, R0, P);
  ev(st, { ty: 'hit', k: P.k, x: P.x, y: P.y, big: 1 });
}
function hurt(st, R0, P) {
  if (R0.dead) return; R0.hp -= P.dmg; R0.ht = 0.12;
  if (P.slow) { R0.slowF = Math.max(R0.slowF || 0, P.slow); R0.slowT = P.slowT; }
  if (R0.hp <= 0) { R0.dead = true; const g = RAIDER[R0.k].gold; st.gold += g; st.stats.earned += g; st.stats.kills++; st.waveLeft--;
    ev(st, { ty: 'die', k: R0.k, x: R0.x, y: R0.y, face: R0.dir === 'right' ? 'right' : R0.dir === 'left' ? 'left' : (R0.id % 2 ? 'left' : 'right'), gold: g }); }
}
// short text for the save slot ("Wave 3 of 12 · 18 lives")
export const label = (st) => 'Wave ' + st.wave + ' of ' + WAVES + ' · ' + st.lives + ' lives';
