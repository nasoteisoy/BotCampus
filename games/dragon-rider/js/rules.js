// Dragon Rider rules: the whole match as plain data (no DOM). Used by solo, the online host and the node tests.
// Heading h: 0 = up (-y), clockwise in radians. x += sin(h)*v, y -= cos(h)*v.
// Pitch (Lead: Art): fly a dragon over the islands and capture wild eggs. Art set: rider dragons, a wild dragon, egg nests to raid,
// eggs that hatch into baby dragons, egg-hunter airships, capture ring (gold = you taking a nest, red = hunters taking it back), Speed/Fire/Armor.
export const CAPTURE_TIME = 3, ZONE_R = 46, LAY_TIME = 14, LAY_TIME_GUARDED = 9, START_EGGS = 2, GOAL = 5, HATCH_COST = 4, HATCH_TIME = 3;
export const RESPAWN = 4, HOME_HEAL = 18, EN_MAX = 100, EN_DRAIN = 38, EN_REGEN = 22, BABY_HP = 60, HUNTER_HP = 60, WILD_HP = 170;
export const HUNTER_EVERY = 26, HUNTER_MAX = 2, HUNTER_TAKE = 5, WILD_BACK = 40, EGG_LIFE = 25;
export const PLAY = { x0: 196, x1: 828, y0: 36, y1: 988 };
export const UPG = { speed: { cost: [2, 3, 4], max: 3 }, fire: { cost: [2, 3, 4], max: 3 }, armor: { cost: [2, 3, 4], max: 3 } };
export const UPG_KEYS = ['speed', 'fire', 'armor'];
export const TYPES = ['fire', 'moss', 'tide'];
export const HOMES = [{ x: 512, y: 872, r: 84 }, { x: 512, y: 152, r: 84 }];
export const NESTS = [
  { id: 'n0', x: 318, y: 690, r: 46, type: 'fire' }, { id: 'n1', x: 706, y: 690, r: 46, type: 'moss' },
  { id: 'n2', x: 512, y: 512, r: 54, type: 'tide', guarded: true },
  { id: 'n3', x: 318, y: 334, r: 46, type: 'moss' }, { id: 'n4', x: 706, y: 334, r: 46, type: 'fire' }];
const SPAWN = [{ x: 512, y: 830, h: 0 }, { x: 512, y: 194, h: Math.PI }];
export const R_DRAGON = 24, R_BABY = 12, R_HUNTER = 18, R_WILD = 30, R_EGG = 20;

export const angDiff = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
export const headTo = (dx, dy) => Math.atan2(dx, -dy);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// small seeded random so a saved game replays the same way on the host
function rnd(st) { st.seed = (st.seed * 1664525 + 1013904223) >>> 0; return st.seed / 4294967296; }

export function stats(st, team) {
  const u = st.teams[team].up;
  return { speed: 74 * (1 + 0.15 * u.speed), maxHp: 100 + 40 * u.armor, dps: 34 + 12 * u.fire, range: 96 + 14 * u.fire, babyDps: 9 + 3 * u.fire, babyHp: BABY_HP + 15 * u.armor };
}
function mkDragon(team) { const s = SPAWN[team]; return { team, x: s.x, y: s.y, h: s.h, turn: 0, speed: 0, hp: 100, alive: true, rt: 0, en: EN_MAX, fire: false, hitT: 0, life: 1 }; }

export function newGame(opts = {}) {
  const st = { v: 1, t: 0, over: null, level: opts.level || 'normal', mode: opts.mode || 'solo', nid: 1, evSeq: 0, ev: [], seed: (opts.seed || 12345) >>> 0,
    teams: [0, 1].map(() => ({ bag: TYPES.slice(0, START_EGGS), up: { speed: 0, fire: 0, armor: 0 }, hatch: null, found: 0, hatched: 0, buyAck: 0, kos: 0 })),
    dragons: [mkDragon(0), mkDragon(1)], babies: [], hunters: [], eggs: [],
    nests: NESTS.map((n) => ({ id: n.id, owner: -1, cap: -1, p: 0, lay: 0, hp: 0 })),
    wild: { x: NESTS[2].x + 70, y: NESTS[2].y, h: Math.PI, alive: true, hp: WILD_HP, rt: 0, a: 0, fire: false, hitT: 0, tgt: -1 },
    hunterT: 18 };
  return st;
}
export function ev(st, e) { e.id = ++st.evSeq; st.ev.push(e); if (st.ev.length > 40) st.ev.splice(0, st.ev.length - 40); }
export const eggsOf = (st, team) => st.teams[team].bag.length;
export const babiesOf = (st, team) => st.babies.filter((b) => b.team === team).length;

// ---------- spending eggs ----------
export function costOf(st, team, k) {
  const T = st.teams[team];
  if (k === 'hatch') return T.hatch ? null : HATCH_COST;
  const lv = T.up[k]; return lv >= UPG[k].max ? null : UPG[k].cost[lv];
}
export function buy(st, team, k) {
  if ((!UPG[k] && k !== 'hatch') || st.over) return { ok: false, why: 'no' };
  const T = st.teams[team], c = costOf(st, team, k);
  if (c == null) return { ok: false, why: k === 'hatch' ? 'busy' : 'max' };
  if (T.bag.length < c) return { ok: false, why: 'eggs', need: c - T.bag.length };
  const spent = T.bag.splice(0, c);
  if (k === 'hatch') { T.hatch = { type: spent[0], t: 0 }; ev(st, { k: 'hatchStart', team, type: spent[0] }); }
  else { const before = stats(st, team).maxHp; T.up[k]++; if (k === 'armor') { const d = st.dragons[team]; if (d.alive) d.hp += stats(st, team).maxHp - before; } ev(st, { k: 'buy', team, u: k }); }
  return { ok: true, cost: c };
}
function freeSlot(st, team) { const used = st.babies.filter((d) => d.team === team).map((d) => d.slot); for (let i = 0; i < 8; i++) if (!used.includes(i)) return i; return 0; }

// ---------- flying ----------
// input: { ax, ay } wanted direction; its length (0..1) is the throttle. 0,0 = slow to a hover. fire: bool
export function flyDragon(j, inp, S, dt) {
  let ax = inp.ax || 0, ay = inp.ay || 0; const mag = Math.min(1, Math.hypot(ax, ay));
  const m = 30; let bx = 0, by = 0;
  if (j.x < PLAY.x0 + m) bx = 1; if (j.x > PLAY.x1 - m) bx = -1; if (j.y < PLAY.y0 + m) by = 1; if (j.y > PLAY.y1 - m) by = -1;
  let want = mag > 0.15 ? S.speed * (0.35 + 0.65 * mag) : 0;
  if ((bx || by) && mag > 0.15) { const l = Math.hypot(ax, ay) || 1; ax = ax / l + bx * 1.6; ay = ay / l + by * 1.6; }
  let turn = 0;
  if (mag > 0.15) turn = clamp(angDiff(j.h, headTo(ax, ay)) * 2.6, -1, 1);
  j.turn += (turn - j.turn) * Math.min(1, dt * 7);
  j.h += j.turn * 3.0 * dt;
  j.speed += (want - j.speed) * Math.min(1, dt * 3);
  j.x += Math.sin(j.h) * j.speed * dt; j.y -= Math.cos(j.h) * j.speed * dt;
  j.x = clamp(j.x, PLAY.x0 - 10, PLAY.x1 + 10); j.y = clamp(j.y, PLAY.y0 - 10, PLAY.y1 + 10);
}

// ---------- targets ----------
// everything a team's fire can hurt: the other rider, its babies, hunter airships and the wild dragon
export function targetsOf(st, team) {
  const out = []; const o = 1 - team;
  const d = st.dragons[o]; if (d.alive) out.push({ kind: 'dragon', ref: d, r: R_DRAGON });
  for (const b of st.babies) if (b.team === o) out.push({ kind: 'baby', ref: b, r: R_BABY });
  for (const h of st.hunters) out.push({ kind: 'hunter', ref: h, r: R_HUNTER });
  if (st.wild.alive) out.push({ kind: 'wild', ref: st.wild, r: R_WILD });
  return out;
}
export function inCone(x, y, h, range, cone, t) { const dx = t.ref.x - x, dy = t.ref.y - y, d = Math.hypot(dx, dy); if (d > range + t.r) return false; return d < t.r || Math.abs(angDiff(h, headTo(dx, dy))) < cone; }
export function damage(st, e, amount, byTeam, x, y) {
  const r = e.ref; if (r.hp <= 0) return;
  r.hp -= amount;
  if ((r.hitT || 0) <= 0) { r.hitT = 0.16; ev(st, { k: 'hit', x: r.x, y: r.y, team: byTeam, on: e.kind, tm: r.team ?? -1 }); }
  if (r.hp > 0) return;
  r.hp = 0;
  if (e.kind === 'dragon') {
    r.alive = false; r.rt = RESPAWN; r.fire = false; if (byTeam >= 0) st.teams[byTeam].kos++;
    const T = st.teams[r.team]; if (T.bag.length) dropEgg(st, r.x, r.y, T.bag.shift());
    ev(st, { k: 'boom', x: r.x, y: r.y, big: 1, team: r.team, on: 'dragon' });
  } else if (e.kind === 'baby') { st.babies = st.babies.filter((b) => b !== r); ev(st, { k: 'boom', x: r.x, y: r.y, big: 0, team: r.team, on: 'baby' }); }
  else if (e.kind === 'hunter') { st.hunters = st.hunters.filter((b) => b !== r); dropEgg(st, r.x, r.y, TYPES[Math.floor(rnd(st) * 3)]); ev(st, { k: 'boom', x: r.x, y: r.y, big: 1, team: -1, on: 'hunter', by: byTeam }); }
  else if (e.kind === 'wild') { r.alive = false; r.rt = WILD_BACK; r.fire = false; dropEgg(st, r.x, r.y, 'tide'); ev(st, { k: 'boom', x: r.x, y: r.y, big: 2, team: -1, on: 'wild', by: byTeam }); }
}
function dropEgg(st, x, y, type) { st.eggs.push({ id: st.nid++, x, y, type, t: 0 }); ev(st, { k: 'drop', x, y }); }

// breathe fire: a cone in front; damage per second to everything in it
function breathe(st, team, x, y, h, range, dps, dt) {
  for (const t of targetsOf(st, team)) if (inCone(x, y, h, range, 0.42, t)) damage(st, t, dps * dt, team, x, y);
}

// ---------- one step ----------
// inputs[team] = { ax, ay, fire } or { remote: { x, y, h, turn, speed, fire } } for a dragon flown on another phone
export function tick(st, dt, inputs = []) {
  st.t += dt;
  if (st.over) return;
  for (let team = 0; team < 2; team++) {
    const j = st.dragons[team], inp = inputs[team] || {}, S = stats(st, team);
    j.hitT = Math.max(0, j.hitT - dt);
    if (!j.alive) { j.rt -= dt; if (j.rt <= 0) { const s = SPAWN[team]; Object.assign(j, { x: s.x, y: s.y, h: s.h, turn: 0, speed: 0, hp: S.maxHp, alive: true, en: EN_MAX, dry: false, fire: false, life: (j.life || 1) + 1 }); ev(st, { k: 'spawn', team }); } continue; }
    if (inp.remote) { const r = inp.remote; const k = Math.min(1, dt * 12); j.x += (r.x - j.x) * k; j.y += (r.y - j.y) * k; j.h += angDiff(j.h, r.h) * k; j.turn = r.turn || 0; j.speed = r.speed || 0; }
    else flyDragon(j, inp, S, dt);
    const home = HOMES[team]; if (Math.hypot(j.x - home.x, j.y - home.y) < home.r + 10 && j.hp < S.maxHp) j.hp = Math.min(S.maxHp, j.hp + HOME_HEAL * dt);
    const wantFire = !!(inp.fire || (inp.remote && inp.remote.fire));
    if (j.dry && j.en > 25) j.dry = false;
    if (wantFire && j.en > 0 && !j.dry) { j.fire = true; j.en = Math.max(0, j.en - EN_DRAIN * dt); if (j.en <= 0) j.dry = true; breathe(st, team, j.x + Math.sin(j.h) * 12, j.y - Math.cos(j.h) * 12, j.h, S.range, S.dps, dt); if (!j.fireOn || st.t - (j.fireAt || 0) > 0.45) { ev(st, { k: 'breath', team, x: j.x, y: j.y }); j.fireAt = st.t; } j.fireOn = true; }
    else { j.fire = false; j.fireOn = false; j.en = Math.min(EN_MAX, j.en + EN_REGEN * dt * (wantFire ? 0.3 : 1)); }
    // loose eggs: fly over one to grab it
    for (const e of st.eggs) if (!e.gone && Math.hypot(e.x - j.x, e.y - j.y) < R_EGG) { e.gone = true; st.teams[team].bag.push(e.type); st.teams[team].found++; ev(st, { k: 'grab', team, x: e.x, y: e.y }); }
  }
  for (const e of st.eggs) e.t += dt;
  st.eggs = st.eggs.filter((e) => !e.gone && e.t < EGG_LIFE);
  stepBabies(st, dt); stepHunters(st, dt); stepWild(st, dt);
  // hatching at home
  for (let team = 0; team < 2; team++) {
    const T = st.teams[team]; if (!T.hatch) continue; T.hatch.t += dt;
    if (T.hatch.t >= HATCH_TIME) {
      const H = HOMES[team], S = stats(st, team);
      st.babies.push({ id: st.nid++, team, type: T.hatch.type, x: H.x, y: H.y, h: team ? Math.PI : 0, turn: 0, speed: 0, hp: S.babyHp, slot: freeSlot(st, team), fire: false, hitT: 0 });
      T.hatched++; ev(st, { k: 'hatch', team, type: T.hatch.type, x: H.x, y: H.y }); T.hatch = null;
      if (babiesOf(st, team) >= GOAL && !st.over) { st.over = { winner: team, t: st.t }; ev(st, { k: 'win', team }); return; }
    }
  }
  // capture: a lone rider hovering in the ring for CAPTURE_TIME seconds takes the nest
  for (let i = 0; i < NESTS.length; i++) {
    const M = NESTS[i], I = st.nests[i];
    const here = [0, 1].filter((t) => { const j = st.dragons[t]; return j.alive && Math.hypot(j.x - M.x, j.y - M.y) < ZONE_R; });
    if (here.length === 1 && I.owner !== here[0]) {
      const t = here[0]; if (I.cap !== t) { I.cap = t; I.p = 0; }
      I.p += dt / CAPTURE_TIME;
      if (I.p >= 1) { const was = I.owner; I.owner = t; I.p = 0; I.cap = -1; I.lay = 0; st.teams[t].bag.push(M.type); st.teams[t].found++; ev(st, { k: 'cap', team: t, i, was, x: M.x, y: M.y }); }
    } else if (here.length === 0 && I.cap >= 0 && I.p > 0) { I.p = Math.max(0, I.p - dt / 1.5); if (!I.p) I.cap = -1; }
    // an owned nest lays a new egg for its owner every LAY_TIME seconds
    if (I.owner >= 0) { I.lay += dt; const L = M.guarded ? LAY_TIME_GUARDED : LAY_TIME; if (I.lay >= L) { I.lay -= L; st.teams[I.owner].bag.push(M.type); st.teams[I.owner].found++; ev(st, { k: 'lay', team: I.owner, i, x: M.x, y: M.y }); } }
  }
}

// babies: hold a slot around their rider and breathe little flames at anything in front
const SLOTS = [[-20, 18], [20, 18], [0, 32], [-34, 30], [34, 30], [-14, 44], [14, 44], [0, 56]];
function stepBabies(st, dt) {
  for (const b of st.babies) {
    const L = st.dragons[b.team], S = stats(st, b.team); b.hitT = Math.max(0, (b.hitT || 0) - dt);
    let tx, ty;
    if (L.alive) { const [ox, oy] = SLOTS[b.slot % 8]; tx = L.x + Math.cos(L.h) * ox - Math.sin(L.h) * oy; ty = L.y + Math.sin(L.h) * ox + Math.cos(L.h) * oy; }
    else { const h = HOMES[b.team], a = st.t * 0.9 + b.slot * 0.8; tx = h.x + Math.sin(a) * 46; ty = h.y - Math.cos(a) * 46; }
    const dx = tx - b.x, dy = ty - b.y, dist = Math.hypot(dx, dy);
    const want = dist > 5 ? headTo(dx, dy) : (L.alive ? L.h : b.h);
    b.turn += (clamp(angDiff(b.h, want) * 3, -1, 1) - b.turn) * Math.min(1, dt * 8); b.h += b.turn * 3.6 * dt;
    b.speed = clamp((L.alive ? L.speed : 40) * 0.9 + dist * 2.2, 0, S.speed * 1.4);
    b.x += Math.sin(b.h) * b.speed * dt; b.y -= Math.cos(b.h) * b.speed * dt;
    b.fire = false;
    for (const t of targetsOf(st, b.team)) if (inCone(b.x, b.y, b.h, 62, 0.5, t)) { b.fire = true; damage(st, t, S.babyDps * dt, b.team, b.x, b.y); break; }
  }
}

// egg-hunter airships: fly in, sit on a nest a rider owns and take it back (red ring); shoot them down for a loose egg
function stepHunters(st, dt) {
  st.hunterT -= dt;
  if (st.hunterT <= 0) {
    st.hunterT = HUNTER_EVERY;
    if (st.hunters.length < HUNTER_MAX) { const left = rnd(st) < 0.5; st.hunters.push({ id: st.nid++, x: left ? PLAY.x0 - 10 : PLAY.x1 + 10, y: 300 + rnd(st) * 420, h: left ? Math.PI / 2 : -Math.PI / 2, hp: HUNTER_HP, tgt: -1, p: 0, hitT: 0, team: -1 }); ev(st, { k: 'hunterIn' }); }
  }
  for (const a of st.hunters) {
    a.hitT = Math.max(0, a.hitT - dt);
    const I = a.tgt >= 0 ? st.nests[a.tgt] : null;
    if (!I || I.owner < 0) {
      let best = -1, bd = 1e9; st.nests.forEach((n, i) => { if (n.owner < 0) return; const d = Math.hypot(NESTS[i].x - a.x, NESTS[i].y - a.y); if (d < bd) { bd = d; best = i; } });
      if (a.tgt !== best) { a.p = 0; if (I && I.cap === -2) I.cap = -1; } a.tgt = best;
    }
    if (a.tgt < 0) { a.h += 0.25 * dt; a.x += Math.sin(a.h) * 18 * dt; a.y -= Math.cos(a.h) * 18 * dt; a.x = clamp(a.x, PLAY.x0, PLAY.x1); a.y = clamp(a.y, PLAY.y0, PLAY.y1); continue; }
    const M = NESTS[a.tgt], N = st.nests[a.tgt], dx = M.x - a.x, dy = M.y - a.y, d = Math.hypot(dx, dy);
    if (d > 8) { a.h += clamp(angDiff(a.h, headTo(dx, dy)), -1.2 * dt, 1.2 * dt); a.x += Math.sin(a.h) * 28 * dt; a.y -= Math.cos(a.h) * 28 * dt; }
    if (d < 14) {
      a.p += dt / HUNTER_TAKE; N.cap = -2; N.p = a.p;
      if (a.p >= 1) { const was = N.owner; N.owner = -1; N.cap = -1; N.p = 0; N.lay = 0; a.p = 0; a.tgt = -1; ev(st, { k: 'steal', i: st.nests.indexOf(N), was, x: M.x, y: M.y }); }
    }
  }
  // a nest no hunter is sitting on loses its red ring
  st.nests.forEach((N, i) => { if (N.cap === -2 && !st.hunters.some((a) => a.tgt === i && a.p > 0)) { N.cap = -1; N.p = 0; } });
}

// the wild dragon guards the middle nest: circles it and breathes fire at any rider who comes close
function stepWild(st, dt) {
  const w = st.wild, C = NESTS[2]; w.hitT = Math.max(0, w.hitT - dt);
  if (!w.alive) { w.rt -= dt; if (w.rt <= 0) { Object.assign(w, { alive: true, hp: WILD_HP, x: C.x + 70, y: C.y, a: 0 }); ev(st, { k: 'wildBack' }); } return; }
  let tgt = null, td = 1e9;
  for (const d of st.dragons) { if (!d.alive) continue; const dc = Math.hypot(d.x - C.x, d.y - C.y), dd = Math.hypot(d.x - w.x, d.y - w.y); if (dc < 140 && dd < td) { td = dd; tgt = d; } }
  let tx, ty;
  if (tgt) { tx = tgt.x; ty = tgt.y; } else { w.a += dt * 0.7; tx = C.x + Math.cos(w.a) * 70; ty = C.y + Math.sin(w.a) * 70; }
  const dx = tx - w.x, dy = ty - w.y, dist = Math.hypot(dx, dy);
  w.h += clamp(angDiff(w.h, headTo(dx, dy)), -2.4 * dt, 2.4 * dt);
  const sp = tgt ? (dist > 40 ? 64 : 24) : 46; w.x += Math.sin(w.h) * sp * dt; w.y -= Math.cos(w.h) * sp * dt;
  w.fire = false;
  if (tgt && dist < 110 && Math.abs(angDiff(w.h, headTo(dx, dy))) < 0.5) {
    w.fire = true;
    const hurt = (ref, kind, r) => { const t = { kind, ref, r }; if (inCone(w.x, w.y, w.h, 104, 0.42, t)) damage(st, t, 22 * dt, -1, w.x, w.y); };
    for (const d of st.dragons) if (d.alive) hurt(d, 'dragon', R_DRAGON);
    for (const b of st.babies.slice()) hurt(b, 'baby', R_BABY);
  }
}
