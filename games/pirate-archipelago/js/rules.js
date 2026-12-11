// Pirate Archipelago rules: the whole match as plain data (no DOM). The game runs it for solo and for the online host; tests run it in node.
// From Lead: Art's pitch: sail a ship between islands, fire cannons broadside, capture ports for gold and upgrade your fleet; forts guard the homes.
// Heading h: 0 = up (-y), clockwise in radians. x += sin(h)*v, y -= cos(h)*v.
export const CAPTURE_TIME = 3, HOME_CAPTURE_TIME = 5, BASE_INCOME = 2, PORT_INCOME = 4, START_GOLD = 60, RESPAWN = 5, SINK_BOUNTY = 25, CHEST_GOLD = 40, CHEST_EVERY = 20;
export const FORT_HP = 220, SLOOP_HP = 50, HOME_HEAL = 15, BALL_SPEED = 150;
// boats are drawn at 1.5x (Lead: Art), so hit sizes and broadside range scale by 1.5 too
export const ART_SCALE = 1.5, BALL_LIFE = 0.8 * ART_SCALE, SHIP_R = 15 * ART_SCALE, SLOOP_R = 9 * ART_SCALE, FORT_R = 13, BROADSIDE_RANGE = 125 * ART_SCALE;
export const PLAY = { x0: 196, x1: 828, y0: 36, y1: 988 };
export const UPG = {
  sails: { cost: [30, 60, 100], max: 3 },
  cannons: { cost: [40, 80, 130], max: 3 },
  armor: { cost: [50, 90, 140], max: 3 },
  crew: { cost: [80, 120, 160], max: 3 },
  ship: { cost: [120, 160, 200], max: 3 },
};
export const UPG_KEYS = ['sails', 'cannons', 'armor', 'crew', 'ship'];
// Map: two home islands (home port + 2 forts each) and five port islands between them. land = no-sail radius, zone = capture circle.
export const HOMES = [{ x: 512, y: 872, r: 84, land: 70, zone: 118 }, { x: 512, y: 152, r: 84, land: 70, zone: 118 }];
export const PORTS = [{ id: 'p0', x: 318, y: 690, r: 40, land: 30, zone: 62 }, { id: 'p1', x: 706, y: 690, r: 40, land: 30, zone: 62 }, { id: 'p2', x: 512, y: 512, r: 46, land: 34, zone: 66 },
  { id: 'p3', x: 318, y: 334, r: 40, land: 30, zone: 62 }, { id: 'p4', x: 706, y: 334, r: 40, land: 30, zone: 62 }];
export const ROCKS = [[262, 512, 16], [762, 512, 16], [420, 612, 10], [604, 412, 10], [250, 884, 20], [774, 140, 20], [244, 146, 14], [780, 878, 14]]; // small islands, no port
export const CHEST_SPOTS = [[400, 512], [624, 512], [512, 690], [512, 334], [256, 600], [768, 424], [420, 780], [604, 244]];
const SPAWN = [{ x: 512, y: 760, h: 0 }, { x: 512, y: 264, h: Math.PI }];
export const FORT_OFF = [[-60, -46], [60, -46]]; // from the home centre toward the sea (flipped for Red)

export const angDiff = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
export const headTo = (dx, dy) => Math.atan2(dx, -dy);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function stats(st, team) {
  const u = st.teams[team].up;
  return { full: 46 * (1 + 0.15 * u.sails), half: 24 * (1 + 0.15 * u.sails), maxHp: 120 + 50 * u.armor, balls: 2 + u.cannons, dmg: 8 + 2 * u.cannons,
    reload: 3.2 * (1 - 0.18 * u.crew), fire: u.cannons >= 3 };
}
function mkShip(team) { const s = SPAWN[team]; return { team, x: s.x, y: s.y, h: s.h, turn: 0, speed: 24, hp: 120, alive: true, rt: 0, cdL: 0, cdR: 0, hitT: 0, life: 1, sinkH: 0 }; }

export function newGame(opts = {}) {
  const st = { v: 1, t: 0, over: null, level: opts.level || 'normal', mode: opts.mode || 'solo', payT: 0, nid: 1, evSeq: 0, ev: [], seed: opts.seed || 7,
    teams: [0, 1].map(() => ({ gold: START_GOLD, up: { sails: 0, cannons: 0, armor: 0, crew: 0 }, sinks: 0, buyAck: 0, fireAck: 0, earned: 0, chests: 0 })),
    ships: [mkShip(0), mkShip(1)], sloops: [], balls: [], wrecks: [],
    ports: PORTS.map((p) => ({ id: p.id, owner: -1, cap: -1, p: 0 })),
    homes: HOMES.map((h, t) => ({ team: t, cap: -1, p: 0 })),
    forts: [0, 1].flatMap((t) => FORT_OFF.map(([dx, dy]) => ({ team: t, x: HOMES[t].x + dx * (t ? -1 : 1), y: HOMES[t].y + dy * (t ? -1 : 1), hp: FORT_HP, a: t ? Math.PI : 0, cd: 1, hitT: 0 }))),
    chest: null, chestT: 6 };
  return st;
}
export function ev(st, e) { e.id = ++st.evSeq; st.ev.push(e); if (st.ev.length > 50) st.ev.splice(0, st.ev.length - 50); }
const rnd = (st) => { st.seed = (st.seed * 1664525 + 1013904223) >>> 0; return st.seed / 4294967296; };

// ---------- purchases ----------
export function costOf(st, team, k) {
  const T = st.teams[team];
  if (k === 'ship') { const n = st.sloops.filter((d) => d.team === team).length; return n >= UPG.ship.max ? null : UPG.ship.cost[n]; }
  const lv = T.up[k]; return lv >= UPG[k].max ? null : UPG[k].cost[lv];
}
export function buy(st, team, k) {
  if (!UPG[k] || st.over) return { ok: false, why: 'no' };
  const c = costOf(st, team, k); if (c == null) return { ok: false, why: 'max' };
  const T = st.teams[team]; if (T.gold < c) return { ok: false, why: 'gold', need: c - Math.floor(T.gold) };
  T.gold -= c;
  if (k === 'ship') { const j = st.ships[team], base = j.alive ? j : SPAWN[team]; st.sloops.push({ id: st.nid++, team, x: base.x, y: base.y + (team ? -20 : 20), h: base.h, turn: 0, speed: 30, hp: SLOOP_HP, alive: true, cdL: 0, cdR: 0, cd: 1, hitT: 0, slot: freeSlot(st, team) }); }
  else { const before = stats(st, team).maxHp; T.up[k]++; if (k === 'armor') { const j = st.ships[team]; if (j.alive) j.hp += stats(st, team).maxHp - before; } }
  ev(st, { k: 'buy', team, u: k });
  return { ok: true, cost: c };
}
function freeSlot(st, team) { const used = st.sloops.filter((d) => d.team === team).map((d) => d.slot); for (let i = 0; i < 3; i++) if (!used.includes(i)) return i; return 0; }

// ---------- sailing ----------
export const LANDS = () => [...HOMES.map((h) => [h.x, h.y, h.land]), ...PORTS.map((p) => [p.x, p.y, p.land]), ...ROCKS.map(([x, y, r]) => [x, y, r * 0.8])];
const LAND_LIST = LANDS();
export function pushOffLand(o, rad) {
  for (const [x, y, r] of LAND_LIST) { const dx = o.x - x, dy = o.y - y, d = Math.hypot(dx, dy), m = r + rad * 0.6; if (d < m) { const k = (d || 1); o.x = x + dx / k * m; o.y = y + dy / k * m; o.speed *= 0.96; } }
  o.x = clamp(o.x, PLAY.x0, PLAY.x1); o.y = clamp(o.y, PLAY.y0, PLAY.y1);
}
// input: { ax, ay } wanted direction (any length; 0,0 = keep heading at half sail)
export function sailShip(j, inp, S, dt) {
  let ax = inp.ax || 0, ay = inp.ay || 0; const steering = Math.hypot(ax, ay) > 0.2;
  const m = 34; let bx = 0, by = 0;
  if (j.x < PLAY.x0 + m) bx = 1; if (j.x > PLAY.x1 - m) bx = -1; if (j.y < PLAY.y0 + m) by = 1; if (j.y > PLAY.y1 - m) by = -1;
  if (bx || by) { const l = Math.hypot(ax, ay) || 1; if (!steering) { ax = Math.sin(j.h); ay = -Math.cos(j.h); } ax = ax / (l || 1) + bx * 1.6; ay = ay / (l || 1) + by * 1.6; }
  const want = steering || bx || by ? S.full : S.half;
  j.speed += (want - j.speed) * Math.min(1, dt * 1.2);
  let turn = 0;
  if (Math.hypot(ax, ay) > 0.2) turn = clamp(angDiff(j.h, headTo(ax, ay)) * 2, -1, 1);
  j.turn += (turn - j.turn) * Math.min(1, dt * 4);
  j.h += j.turn * 1.25 * dt;
  j.x += Math.sin(j.h) * j.speed * dt; j.y -= Math.cos(j.h) * j.speed * dt;
  pushOffLand(j, SHIP_R);
}

// ---------- targets ----------
function enemiesOf(st, team) {
  const out = []; const o = 1 - team;
  const j = st.ships[o]; if (j.alive) out.push({ kind: 'ship', ref: j, r: SHIP_R });
  for (const d of st.sloops) if (d.team === o) out.push({ kind: 'sloop', ref: d, r: SLOOP_R });
  for (const f of st.forts) if (f.team === o && f.hp > 0) out.push({ kind: 'fort', ref: f, r: FORT_R });
  return out;
}
// side: 'L' = port side (left of the bow), 'R' = starboard. Returns the side's outward heading.
export const sideHeading = (h, side) => h + (side === 'L' ? -Math.PI / 2 : Math.PI / 2);
// is target within a broadside of this side? (range and a cone around the side's normal)
export function inBroadside(x, y, h, side, tx, ty, range = BROADSIDE_RANGE, cone = 0.62) {
  const d = Math.hypot(tx - x, ty - y); if (d > range) return false;
  return Math.abs(angDiff(sideHeading(h, side), headTo(tx - x, ty - y))) < cone;
}
export function broadsideTarget(st, team, x, y, h, side, range = BROADSIDE_RANGE) {
  let best = null, bd = 1e9;
  for (const e of enemiesOf(st, team)) { if (!inBroadside(x, y, h, side, e.ref.x, e.ref.y, range + e.r)) continue; const d = Math.hypot(e.ref.x - x, e.ref.y - y); if (d < bd) { bd = d; best = e; } }
  return best;
}
// fire one side of a ship: balls spread along the hull, flying out sideways (plus a little of the ship's own motion)
export function fireSide(st, j, side, S, n = S.balls, dmg = S.dmg, half = 12) {
  const key = side === 'L' ? 'cdL' : 'cdR'; if (!j.alive || j[key] > 0 || st.over) return false;
  const a = sideHeading(j.h, side), fx = Math.sin(j.h), fy = -Math.cos(j.h), ox = Math.sin(a), oy = -Math.cos(a);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2 * half, sp = BALL_SPEED * (0.96 + 0.08 * ((i * 7) % 5) / 4);
    st.balls.push({ x: j.x + fx * t + ox * 8, y: j.y + fy * t + oy * 8, vx: ox * sp + fx * j.speed * 0.6, vy: oy * sp + fy * j.speed * 0.6, life: BALL_LIFE + i * 0.02, team: j.team, dmg, fire: !!S.fire, delay: i * 0.06 });
  }
  j[key] = S.reload; ev(st, { k: 'fire', team: j.team, x: j.x, y: j.y, h: a, n, sloop: j.slot !== undefined ? 1 : 0 });
  return true;
}

// ---------- damage ----------
export function damage(st, e, amount, byTeam, x, y) {
  const r = e.ref; if (r.hp <= 0) return;
  r.hp -= amount; r.hitT = 0.12;
  ev(st, { k: 'hit', x, y, team: byTeam, on: e.kind, tm: r.team });
  if (r.hp > 0) return;
  r.hp = 0;
  if (e.kind === 'ship') { r.alive = false; r.rt = RESPAWN; st.teams[byTeam].gold += SINK_BOUNTY; st.teams[byTeam].earned += SINK_BOUNTY; st.teams[byTeam].sinks++;
    st.wrecks.push({ x: r.x, y: r.y, h: r.h, team: r.team, big: 1, t: 0 }); ev(st, { k: 'sink', x: r.x, y: r.y, team: r.team, on: 'ship' }); }
  else if (e.kind === 'sloop') { st.sloops = st.sloops.filter((d) => d !== r); st.wrecks.push({ x: r.x, y: r.y, h: r.h, team: r.team, big: 0, t: 0 }); ev(st, { k: 'sink', x: r.x, y: r.y, team: r.team, on: 'sloop' }); }
  else if (e.kind === 'fort') { ev(st, { k: 'boom', x: r.x, y: r.y, big: 1, team: r.team, on: 'fort' }); }
}
export const fortsLeft = (st, team) => st.forts.filter((f) => f.team === team && f.hp > 0).length;

// ---------- one step ----------
// inputs[team] = { ax, ay, fire: 'L'|'R'|null } or { remote: { x, y, h, turn, speed }, fire } for a ship sailed on another phone
export function tick(st, dt, inputs = []) {
  st.t += dt;
  for (const w of st.wrecks) w.t += dt; st.wrecks = st.wrecks.filter((w) => w.t < 1.2);
  if (st.over) { stepBalls(st, dt, false); return; }
  for (let team = 0; team < 2; team++) {
    const j = st.ships[team], inp = inputs[team] || {}, S = stats(st, team);
    j.hitT = Math.max(0, j.hitT - dt); j.cdL = Math.max(0, j.cdL - dt); j.cdR = Math.max(0, j.cdR - dt);
    if (!j.alive) { j.rt -= dt; if (j.rt <= 0) { const s = SPAWN[team]; Object.assign(j, { x: s.x, y: s.y, h: s.h, turn: 0, speed: S.half, hp: S.maxHp, alive: true, cdL: 0, cdR: 0, life: (j.life || 1) + 1 }); ev(st, { k: 'spawn', team }); } continue; }
    if (inp.remote) { const r = inp.remote, k = Math.min(1, dt * 12); j.x += (r.x - j.x) * k; j.y += (r.y - j.y) * k; j.h += angDiff(j.h, r.h) * k; j.turn = r.turn || 0; j.speed = r.speed || S.half; }
    else sailShip(j, inp, S, dt);
    if (inp.fire) fireSide(st, j, inp.fire, S);
    const home = HOMES[team]; if (Math.hypot(j.x - home.x, j.y - home.y) < home.zone && j.hp < S.maxHp) j.hp = Math.min(S.maxHp, j.hp + HOME_HEAL * dt);
  }
  // sloops: hold a slot behind their flagship and fire a side when an enemy is beside them
  const SLOTS = [[-24, 26], [24, 26], [0, 46]];
  for (const d of st.sloops) {
    const L = st.ships[d.team], S = stats(st, d.team); d.hitT = Math.max(0, d.hitT - dt); d.cd = Math.max(0, d.cd - dt);
    let tx, ty;
    if (L.alive) { const [ox, oy] = SLOTS[d.slot % 3]; tx = L.x + Math.cos(L.h) * ox - Math.sin(L.h) * oy; ty = L.y + Math.sin(L.h) * ox + Math.cos(L.h) * oy; }
    else { const h = HOMES[d.team], a = st.t * 0.35 + d.slot * 2.1; tx = h.x + Math.sin(a) * (h.zone - 10); ty = h.y - Math.cos(a) * (h.zone - 10); }
    const dx = tx - d.x, dy = ty - d.y, dist = Math.hypot(dx, dy);
    const want = dist > 6 ? headTo(dx, dy) : (L.alive ? L.h : d.h);
    d.turn += (clamp(angDiff(d.h, want) * 2.5, -1, 1) - d.turn) * Math.min(1, dt * 6); d.h += d.turn * 2.0 * dt;
    const base = L.alive ? L.speed : S.half; d.speed = clamp(base + (dist - 4) * 1.2, 14, S.full * 1.25);
    d.x += Math.sin(d.h) * d.speed * dt; d.y -= Math.cos(d.h) * d.speed * dt; pushOffLand(d, SLOOP_R);
    if (d.cd <= 0) for (const side of ['L', 'R']) { const tg = broadsideTarget(st, d.team, d.x, d.y, d.h, side, 105 * ART_SCALE); if (tg) { d.cdL = d.cdR = 0; fireSide(st, d, side, S, 2, 5, 6); d.cd = 2.6; break; } }
  }
  // forts: the cannon turns toward the nearest enemy boat and fires one ball
  for (const f of st.forts) {
    if (f.hp <= 0) continue; f.hitT = Math.max(0, f.hitT - dt); f.cd -= dt;
    let tg = null, bd = 135; for (const e of enemiesOf(st, f.team)) { if (e.kind === 'fort') continue; const d = Math.hypot(e.ref.x - f.x, e.ref.y - f.y); if (d < bd) { bd = d; tg = e; } }
    if (!tg) continue;
    const r = tg.ref, tt = bd / BALL_SPEED, lx = r.x + Math.sin(r.h) * r.speed * tt, ly = r.y - Math.cos(r.h) * r.speed * tt, want = headTo(lx - f.x, ly - f.y);
    f.a += clamp(angDiff(f.a, want), -2.5 * dt, 2.5 * dt);
    if (f.cd <= 0 && Math.abs(angDiff(f.a, want)) < 0.2) { st.balls.push({ x: f.x + Math.sin(f.a) * 12, y: f.y - Math.cos(f.a) * 12, vx: Math.sin(f.a) * BALL_SPEED, vy: -Math.cos(f.a) * BALL_SPEED, life: 0.95, team: f.team, dmg: 10, fire: false, delay: 0 }); f.cd = 1.7; ev(st, { k: 'fire', team: f.team, x: f.x, y: f.y, h: f.a, n: 1, fort: 1 }); }
  }
  stepBalls(st, dt, true);
  // capture: a lone team's flagship inside the circle for CAPTURE_TIME seconds takes the port
  const hereOf = (x, y, r) => [0, 1].filter((t) => { const j = st.ships[t]; return j.alive && Math.hypot(j.x - x, j.y - y) < r; });
  for (let i = 0; i < PORTS.length; i++) {
    const P = PORTS[i], I = st.ports[i], here = hereOf(P.x, P.y, P.zone);
    if (here.length === 1 && I.owner !== here[0]) {
      const t = here[0]; if (I.cap !== t) { I.cap = t; I.p = 0; }
      I.p += dt / CAPTURE_TIME;
      if (I.p >= 1) { const was = I.owner; I.owner = t; I.p = 0; I.cap = -1; ev(st, { k: 'cap', team: t, i, was, x: P.x, y: P.y }); }
    } else if (here.length === 0 && I.p > 0) { I.p = Math.max(0, I.p - dt / 1.5); if (!I.p) I.cap = -1; }
  }
  // home port: once both of its forts are sunk, the other team takes it by holding the circle -> wins
  for (let t = 0; t < 2; t++) {
    const H = HOMES[t], Hs = st.homes[t], o = 1 - t, here = hereOf(H.x, H.y, H.zone);
    if (fortsLeft(st, t) === 0 && here.length === 1 && here[0] === o) {
      Hs.cap = o; Hs.p += dt / HOME_CAPTURE_TIME;
      if (Hs.p >= 1) { Hs.p = 1; st.over = { winner: o, t: st.t }; ev(st, { k: 'cap', team: o, home: 1, x: H.x, y: H.y }); ev(st, { k: 'win', team: o }); }
    } else if (Hs.p > 0) { Hs.p = Math.max(0, Hs.p - dt / 2); if (!Hs.p) Hs.cap = -1; }
  }
  // treasure chest: one at a time at a sea spot; the first flagship to touch it gets the gold
  if (!st.chest) { st.chestT -= dt; if (st.chestT <= 0) { const sp = CHEST_SPOTS[Math.floor(rnd(st) * CHEST_SPOTS.length)]; st.chest = { x: sp[0], y: sp[1] }; ev(st, { k: 'chest', x: sp[0], y: sp[1] }); } }
  else for (let t = 0; t < 2; t++) { const j = st.ships[t]; if (j.alive && Math.hypot(j.x - st.chest.x, j.y - st.chest.y) < 15 + 12) { const T = st.teams[t]; T.gold += CHEST_GOLD; T.earned += CHEST_GOLD; T.chests++; ev(st, { k: 'loot', team: t, x: st.chest.x, y: st.chest.y }); st.chest = null; st.chestT = CHEST_EVERY; break; } }
  // gold: paid once a second
  st.payT += dt;
  while (st.payT >= 1) { st.payT -= 1; for (let t = 0; t < 2; t++) { const amt = income(st, t); st.teams[t].gold += amt; st.teams[t].earned += amt; } ev(st, { k: 'pay' }); }
}
export function income(st, team) { return BASE_INCOME + PORT_INCOME * st.ports.filter((i) => i.owner === team).length; }

function stepBalls(st, dt, hit) {
  const nb = [];
  for (const b of st.balls) {
    if (b.delay > 0) { b.delay -= dt; nb.push(b); continue; }
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.life <= 0) { ev(st, { k: 'splash', x: b.x, y: b.y }); continue; }
    let used = false;
    if (hit) for (const e of enemiesOf(st, b.team)) { if (Math.hypot(e.ref.x - b.x, e.ref.y - b.y) < e.r) { damage(st, e, b.dmg, b.team, b.x, b.y); used = true; break; } }
    if (!used) nb.push(b);
  }
  st.balls = nb;
}
