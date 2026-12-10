// Sky Islands rules: the whole match as plain data (no DOM). The game runs it for solo and for the online host; tests run it in node.
// Heading h: 0 = up (-y), clockwise in radians. x += sin(h)*v, y -= cos(h)*v.
export const CAPTURE_TIME = 3, ZONE_R = 54, BASE_INCOME = 2, MINE_INCOME = 4, START_GOLD = 60, RESPAWN = 4, KILL_BOUNTY = 25;
export const TOWER_HP = 600, TURRET_HP = 160, DRONE_HP = 40, HOME_HEAL = 18, ALT = 70;
export const PLAY = { x0: 196, x1: 828, y0: 36, y1: 988 };
export const UPG = {
  speed: { cost: [30, 60, 100], max: 3 },
  guns: { cost: [40, 80, 130], max: 3 },
  armor: { cost: [50, 90, 140], max: 3 },
  missiles: { cost: [80, 130, 180], max: 3 },
  wingman: { cost: [120, 160, 200], max: 3 },
};
export const UPG_KEYS = ['speed', 'guns', 'armor', 'missiles', 'wingman'];
// Map: two home islands (tower + 2 turrets each) and five gold-mine islands between them.
export const HOMES = [{ x: 512, y: 872, r: 84 }, { x: 512, y: 152, r: 84 }];
export const MINES = [{ id: 'm0', x: 318, y: 690, r: 46 }, { id: 'm1', x: 706, y: 690, r: 46 }, { id: 'm2', x: 512, y: 512, r: 54 }, { id: 'm3', x: 318, y: 334, r: 46 }, { id: 'm4', x: 706, y: 334, r: 46 }];
const SPAWN = [{ x: 512, y: 790, h: 0 }, { x: 512, y: 234, h: Math.PI }];

export const angDiff = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
export const headTo = (dx, dy) => Math.atan2(dx, -dy);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function stats(st, team) {
  const u = st.teams[team].up;
  return { cruise: 62 * (1 + 0.14 * u.speed), boost: 128 * (1 + 0.12 * u.speed), maxHp: 100 + 40 * u.armor, dmg: 6 + 2 * u.guns, rate: 6 + u.guns,
    missileCd: u.missiles ? 5.2 - 0.9 * u.missiles : 0 };
}
function mkJet(team) { const s = SPAWN[team]; return { team, x: s.x, y: s.y, h: s.h, turn: 0, bank: 0, speed: 62, boost: 0, hp: 100, alive: true, rt: 0, cd: 0, mcd: 2, hitT: 0, life: 1 }; }

export function newGame(opts = {}) {
  const st = { v: 1, t: 0, over: null, level: opts.level || 'normal', mode: opts.mode || 'solo', payT: 0, nid: 1, evSeq: 0, ev: [],
    teams: [0, 1].map(() => ({ gold: START_GOLD, up: { speed: 0, guns: 0, armor: 0, missiles: 0 }, kills: 0, buyAck: 0, earned: 0 })),
    jets: [mkJet(0), mkJet(1)], drones: [], bullets: [], missiles: [],
    islands: MINES.map((m) => ({ id: m.id, owner: -1, cap: -1, p: 0 })),
    towers: HOMES.map((h, t) => ({ team: t, x: h.x, y: h.y + (t ? -6 : 6), hp: TOWER_HP })),
    turrets: [[0, -58, -36], [0, 58, -36], [1, -58, 36], [1, 58, 36]].map(([t, dx, dy]) => ({ team: t, x: HOMES[t].x + dx, y: HOMES[t].y + dy, hp: TURRET_HP, a: t ? Math.PI : 0, cd: 0, hitT: 0 })) };
  return st;
}
export function ev(st, e) { e.id = ++st.evSeq; st.ev.push(e); if (st.ev.length > 40) st.ev.splice(0, st.ev.length - 40); }

// ---------- purchases ----------
export function costOf(st, team, k) {
  const T = st.teams[team];
  if (k === 'wingman') { const n = st.drones.filter((d) => d.team === team).length; return n >= UPG.wingman.max ? null : UPG.wingman.cost[n]; }
  const lv = T.up[k]; return lv >= UPG[k].max ? null : UPG[k].cost[lv];
}
export function buy(st, team, k) {
  if (!UPG[k] || st.over) return { ok: false, why: 'no' };
  const c = costOf(st, team, k); if (c == null) return { ok: false, why: 'max' };
  const T = st.teams[team]; if (T.gold < c) return { ok: false, why: 'gold', need: c - Math.floor(T.gold) };
  T.gold -= c;
  if (k === 'wingman') { const j = st.jets[team], base = j.alive ? j : SPAWN[team]; st.drones.push({ id: st.nid++, team, x: base.x, y: base.y, h: base.h, turn: 0, speed: 62, hp: DRONE_HP, cd: 0, hitT: 0, slot: freeSlot(st, team) }); }
  else { const before = stats(st, team).maxHp; T.up[k]++; if (k === 'armor') { const j = st.jets[team]; j.hp += stats(st, team).maxHp - before; } }
  ev(st, { k: 'buy', team, u: k });
  return { ok: true, cost: c };
}
function freeSlot(st, team) { const used = st.drones.filter((d) => d.team === team).map((d) => d.slot); for (let i = 0; i < 3; i++) if (!used.includes(i)) return i; return 0; }

// ---------- flying ----------
// input: { ax, ay } wanted direction (any length; 0,0 = keep turning as you are), boost: bool
export function flyJet(j, inp, S, dt, turnScale = 1) {
  const boosting = !!inp.boost;
  j.boost += ((boosting ? 1 : 0) - j.boost) * Math.min(1, dt * 5);
  j.speed += ((boosting ? S.boost : S.cruise) - j.speed) * Math.min(1, dt * 2.2);
  let ax = inp.ax || 0, ay = inp.ay || 0;
  // keep inside the play area: steer back in near the edge
  const m = 30; let bx = 0, by = 0;
  if (j.x < PLAY.x0 + m) bx = 1; if (j.x > PLAY.x1 - m) bx = -1; if (j.y < PLAY.y0 + m) by = 1; if (j.y > PLAY.y1 - m) by = -1;
  if (bx || by) { const l = Math.hypot(ax, ay) || 1; ax = ax / l + bx * 1.6; ay = ay / l + by * 1.6; }
  let turn = 0;
  if (Math.hypot(ax, ay) > 0.2) turn = clamp(angDiff(j.h, headTo(ax, ay)) * 2.2, -1, 1) * turnScale;
  j.turn += (turn - j.turn) * Math.min(1, dt * 6);
  j.h += j.turn * 2.0 * dt; j.bank = j.turn;
  j.x += Math.sin(j.h) * j.speed * dt; j.y -= Math.cos(j.h) * j.speed * dt;
  j.x = clamp(j.x, PLAY.x0 - 20, PLAY.x1 + 20); j.y = clamp(j.y, PLAY.y0 - 20, PLAY.y1 + 20);
}

// ---------- targets ----------
const R_JET = 15, R_DRONE = 8, R_TURRET = 11, R_TOWER = 22; // jet hit radius follows the 1.5x top-down jet art (10 * 1.5)
function enemiesOf(st, team) {
  const out = []; const o = 1 - team;
  const j = st.jets[o]; if (j.alive) out.push({ kind: 'jet', ref: j, r: R_JET, air: true });
  for (const d of st.drones) if (d.team === o) out.push({ kind: 'drone', ref: d, r: R_DRONE, air: true });
  for (const t of st.turrets) if (t.team === o && t.hp > 0) out.push({ kind: 'turret', ref: t, r: R_TURRET });
  const tw = st.towers[o]; if (tw.hp > 0) out.push({ kind: 'tower', ref: tw, r: R_TOWER });
  return out;
}
export function findTarget(st, team, x, y, h, range, cone, airOnly = false) {
  let best = null, bs = 1e9;
  for (const e of enemiesOf(st, team)) {
    if (airOnly && !e.air) continue;
    const dx = e.ref.x - x, dy = e.ref.y - y, d = Math.hypot(dx, dy); if (d > range + e.r) continue;
    const a = Math.abs(angDiff(h, headTo(dx, dy))); if (a > cone) continue;
    const s = d + a * 60 + (e.air ? 0 : 25); if (s < bs) { bs = s; best = e; }
  }
  return best;
}
function fireBullet(st, team, x, y, h, dmg, spd = 270, life = 0.5, src = 'jet') {
  st.bullets.push({ x, y, vx: Math.sin(h) * spd, vy: -Math.cos(h) * spd, life, team, dmg, src });
}
function aimAt(sx, sy, tg, spd) { // lead the target a little
  const r = tg.ref; let tx = r.x, ty = r.y;
  if (r.speed) { const tt = Math.hypot(tx - sx, ty - sy) / spd; tx += Math.sin(r.h) * r.speed * tt; ty -= Math.cos(r.h) * r.speed * tt; }
  return headTo(tx - sx, ty - sy);
}

// ---------- damage ----------
export function damage(st, e, amount, byTeam, x, y) {
  const r = e.ref; if (r.hp <= 0) return;
  r.hp -= amount; r.hitT = 0.12;
  ev(st, { k: 'hit', x, y, team: byTeam, on: e.kind, tm: r.team });
  if (r.hp > 0) return;
  r.hp = 0;
  if (e.kind === 'jet') { r.alive = false; r.rt = RESPAWN; st.teams[byTeam].gold += KILL_BOUNTY; st.teams[byTeam].earned += KILL_BOUNTY; st.teams[byTeam].kills++; ev(st, { k: 'boom', x: r.x, y: r.y, big: 1, team: r.team, on: 'jet' }); }
  else if (e.kind === 'drone') { st.drones = st.drones.filter((d) => d !== r); ev(st, { k: 'boom', x: r.x, y: r.y, big: 0, team: r.team, on: 'drone' }); }
  else if (e.kind === 'turret') { ev(st, { k: 'boom', x: r.x, y: r.y, big: 1, team: r.team, on: 'turret' }); }
  else if (e.kind === 'tower') { ev(st, { k: 'boom', x: r.x, y: r.y, big: 2, team: r.team, on: 'tower' }); st.over = { winner: byTeam, t: st.t }; ev(st, { k: 'win', team: byTeam }); }
}

// ---------- one step ----------
// inputs[team] = { ax, ay, boost } or { remote: { x, y, h, bank, boost, speed } } for a jet flown on another phone
export function tick(st, dt, inputs = []) {
  st.t += dt;
  if (st.over) { stepShots(st, dt, false); return; }
  for (let team = 0; team < 2; team++) {
    const j = st.jets[team], inp = inputs[team] || {}, S = stats(st, team);
    j.hitT = Math.max(0, j.hitT - dt);
    if (!j.alive) { j.rt -= dt; if (j.rt <= 0) { const s = SPAWN[team]; Object.assign(j, { x: s.x, y: s.y, h: s.h, turn: 0, bank: 0, speed: S.cruise, boost: 0, hp: S.maxHp, alive: true, mcd: 2, life: (j.life || 1) + 1 }); ev(st, { k: 'spawn', team }); } continue; }
    if (inp.remote) { const r = inp.remote; const k = Math.min(1, dt * 12); j.x += (r.x - j.x) * k; j.y += (r.y - j.y) * k; j.h += angDiff(j.h, r.h) * k; j.bank = r.bank || 0; j.turn = r.bank || 0; j.boost = r.boost || 0; j.speed = r.speed || S.cruise; }
    else flyJet(j, inp, S, dt, inp.turnScale || 1);
    const home = HOMES[team]; if (Math.hypot(j.x - home.x, j.y - home.y) < home.r + 10 && j.hp < S.maxHp) j.hp = Math.min(S.maxHp, j.hp + HOME_HEAL * dt);
    j.cd -= dt;
    if (j.cd <= 0) { const tg = findTarget(st, team, j.x, j.y, j.h, 120, 0.42); if (tg) { const a = j.h + clamp(angDiff(j.h, aimAt(j.x, j.y, tg, 270)), -0.22, 0.22), side = (j.gun = -(j.gun || 1)) * 3;
      fireBullet(st, team, j.x + Math.sin(j.h) * 10 + Math.cos(j.h) * side, j.y - Math.cos(j.h) * 10 + Math.sin(j.h) * side, a, S.dmg); j.cd = 1 / S.rate; ev(st, { k: 'shot', team, x: j.x, y: j.y }); } }
    if (S.missileCd) { j.mcd -= dt; if (j.mcd <= 0) { const tg = findTarget(st, team, j.x, j.y, j.h, 160, 1.4); if (tg) { st.missiles.push({ id: st.nid++, team, x: j.x, y: j.y, h: j.h, spd: 120, life: 3.2, tk: tg.kind, tr: tg.kind === 'drone' ? tg.ref.id : (tg.kind === 'turret' ? st.turrets.indexOf(tg.ref) : 1 - team) }); j.mcd = S.missileCd; ev(st, { k: 'missile', team, x: j.x, y: j.y }); } else j.mcd = 0.3; } }
  }
  // wingmen: hold a slot behind their leader and shoot what is in front
  const SLOTS = [[-18, 16], [18, 16], [0, 30]];
  for (const d of st.drones) {
    const L = st.jets[d.team], S = stats(st, d.team); d.hitT = Math.max(0, d.hitT - dt);
    let tx, ty;
    if (L.alive) { const [ox, oy] = SLOTS[d.slot % 3]; tx = L.x + Math.cos(L.h) * ox - Math.sin(L.h) * oy; ty = L.y + Math.sin(L.h) * ox + Math.cos(L.h) * oy; }
    else { const h = HOMES[d.team], a = st.t * 0.9 + d.slot * 2.1; tx = h.x + Math.sin(a) * 50; ty = h.y - Math.cos(a) * 50; }
    const dx = tx - d.x, dy = ty - d.y, dist = Math.hypot(dx, dy);
    const want = dist > 6 ? headTo(dx, dy) : (L.alive ? L.h : d.h);
    d.turn += (clamp(angDiff(d.h, want) * 3, -1, 1) - d.turn) * Math.min(1, dt * 8); d.h += d.turn * 3.2 * dt;
    const base = L.alive ? L.speed : S.cruise; d.speed = clamp(base + (dist - 4) * 1.6, 40, S.boost * 1.15);
    d.x += Math.sin(d.h) * d.speed * dt; d.y -= Math.cos(d.h) * d.speed * dt;
    d.cd -= dt; if (d.cd <= 0) { const tg = findTarget(st, d.team, d.x, d.y, d.h, 95, 0.5); if (tg) { fireBullet(st, d.team, d.x + Math.sin(d.h) * 7, d.y - Math.cos(d.h) * 7, aimAt(d.x, d.y, tg, 250), 3, 250, 0.45, 'drone'); d.cd = 0.34; } }
  }
  // home turrets: turn toward the nearest enemy plane and shoot
  for (const tu of st.turrets) {
    if (tu.hp <= 0) continue; tu.hitT = Math.max(0, tu.hitT - dt); tu.cd -= dt;
    const tg = findTarget(st, tu.team, tu.x, tu.y, tu.a, 108, Math.PI, true);
    if (!tg) continue;
    const want = aimAt(tu.x, tu.y, tg, 220); tu.a += clamp(angDiff(tu.a, want), -4 * dt, 4 * dt);
    if (tu.cd <= 0 && Math.abs(angDiff(tu.a, want)) < 0.3) { fireBullet(st, tu.team, tu.x + Math.sin(tu.a) * 10, tu.y - Math.cos(tu.a) * 10, tu.a, 5, 220, 0.6, 'turret'); tu.cd = 0.62; }
  }
  stepShots(st, dt, true);
  // capture: a lone team's jet inside the ring for CAPTURE_TIME seconds takes the island
  for (let i = 0; i < MINES.length; i++) {
    const M = MINES[i], I = st.islands[i];
    const here = [0, 1].filter((t) => { const j = st.jets[t]; return j.alive && Math.hypot(j.x - M.x, j.y - M.y) < ZONE_R; });
    if (here.length === 1 && I.owner !== here[0]) {
      const t = here[0]; if (I.cap !== t) { I.cap = t; I.p = 0; }
      I.p += dt / CAPTURE_TIME;
      if (I.p >= 1) { const was = I.owner; I.owner = t; I.p = 0; I.cap = -1; ev(st, { k: 'cap', team: t, i, was, x: M.x, y: M.y }); }
    } else if (here.length === 0 && I.p > 0) { I.p = Math.max(0, I.p - dt / 1.5); if (!I.p) I.cap = -1; }
  }
  // gold: paid once a second
  st.payT += dt;
  while (st.payT >= 1) {
    st.payT -= 1;
    for (let t = 0; t < 2; t++) { const amt = income(st, t); st.teams[t].gold += amt; st.teams[t].earned += amt; }
    ev(st, { k: 'pay' });
  }
}
export function income(st, team) { return BASE_INCOME + MINE_INCOME * st.islands.filter((i) => i.owner === team).length; }

function stepShots(st, dt, hit) {
  const nb = [];
  for (const b of st.bullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; if (b.life <= 0) continue;
    let used = false;
    if (hit) for (const e of enemiesOf(st, b.team)) { if (Math.hypot(e.ref.x - b.x, e.ref.y - b.y) < e.r) { damage(st, e, b.dmg, b.team, b.x, b.y); used = true; break; } }
    if (!used) nb.push(b);
  }
  st.bullets = nb;
  const nm = [];
  for (const m of st.missiles) {
    m.life -= dt; if (m.life <= 0) { ev(st, { k: 'pop', x: m.x, y: m.y }); continue; }
    const tg = resolve(st, m);
    if (tg && hit) { m.h += clamp(angDiff(m.h, headTo(tg.ref.x - m.x, tg.ref.y - m.y)), -3.2 * dt, 3.2 * dt); }
    m.spd = Math.min(230, m.spd + 160 * dt); m.x += Math.sin(m.h) * m.spd * dt; m.y -= Math.cos(m.h) * m.spd * dt;
    if (hit && tg && Math.hypot(tg.ref.x - m.x, tg.ref.y - m.y) < tg.r + 2) { damage(st, tg, 30, m.team, m.x, m.y); ev(st, { k: 'boom', x: m.x, y: m.y, big: 0, team: 1 - m.team, on: 'missile' }); continue; }
    nm.push(m);
  }
  st.missiles = nm;
}
function resolve(st, m) {
  const o = 1 - m.team;
  if (m.tk === 'jet') { const j = st.jets[o]; return j.alive ? { kind: 'jet', ref: j, r: R_JET } : null; }
  if (m.tk === 'drone') { const d = st.drones.find((x) => x.id === m.tr); return d ? { kind: 'drone', ref: d, r: R_DRONE } : null; }
  if (m.tk === 'turret') { const t = st.turrets[m.tr]; return t && t.hp > 0 ? { kind: 'turret', ref: t, r: R_TURRET } : null; }
  if (m.tk === 'tower') { const t = st.towers[o]; return t.hp > 0 ? { kind: 'tower', ref: t, r: R_TOWER } : null; }
  return null;
}
