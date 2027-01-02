/* Battle simulation. Plain data in, plain data out: no drawing, no network.
   Heading h: 0 = north (-z), clockwise. One unit is roughly a metre; distances and speeds are compressed. */
(function (root) {
'use strict';
const WORLD = 12000, TAU = Math.PI * 2;

const SHIP = {
  cv: { name: 'Carrier',     len: 244, beam: 34, hp: 1000, vmax: 30, turn: .088, see: 3400, aaR: 1050, aa: .05, gun: { r: 1700, dmg: 7,  cd: 4, acc: .3 } },
  dd: { name: 'Destroyer',   len: 112, beam: 13, hp: 190,  vmax: 44, turn: .17,  see: 3000, aaR: 850,  aa: .032, gun: { r: 2400, dmg: 13, cd: 4.5, acc: .32 } },
  ca: { name: 'Cruiser',     len: 180, beam: 20, hp: 400,  vmax: 38, turn: .12,  see: 3200, aaR: 1200, aa: .065, gun: { r: 3700, dmg: 24, cd: 6, acc: .3 } },
  bb: { name: 'Battleship',  len: 226, beam: 32, hp: 850,  vmax: 31, turn: .09,  see: 3300, aaR: 1050, aa: .05,  gun: { r: 5000, dmg: 46, cd: 9, acc: .28 } },
  ar: { name: 'Repair ship', len: 140, beam: 20, hp: 240,  vmax: 32, turn: .11,  see: 2600, aaR: 600,  aa: .05, gun: null }
};
const AIR = {
  rec: { name: 'Recon',          size: 3, spd: 205, fuel: 260, see: 4300, alt: 420, role: 'scout' },
  ftr: { name: 'Fighters',       size: 6, spd: 200, fuel: 210, see: 2000, alt: 330, role: 'fight', air: 1 },
  tor: { name: 'Torpedo bombers',size: 6, spd: 150, fuel: 210, see: 2000, alt: 240, role: 'strike' },
  div: { name: 'Dive bombers',   size: 6, spd: 165, fuel: 210, see: 2000, alt: 520, role: 'strike' },
  fbm: { name: 'Fighter-bombers',size: 6, spd: 185, fuel: 200, see: 2000, alt: 400, role: 'strike', air: .6 }
};
/* Who beats whom. Everything the player is shown about matchups comes from this one table, and so does the damage. */
const GOOD = { rec: [], ftr: ['rec', 'tor', 'div', 'fbm'], fbm: ['rec', 'dd', 'ar'], tor: ['cv', 'bb', 'ca'], div: ['cv', 'dd', 'ar'],
  dd: ['tor', 'ar'], ca: ['ftr', 'div', 'fbm', 'dd'], bb: ['cv', 'ca', 'dd'], cv: ['rec'], ar: [] };
const BAD = {}; for (const k in GOOD) BAD[k] = Object.keys(GOOD).filter(o => GOOD[o].includes(k));
const edge = (a, b) => GOOD[a].includes(b) ? 1.5 : BAD[a].includes(b) ? .65 : 1;
const SHOP = 100, MAX_SQ = 8, MAX_ESC = 6;
const SLOTS = [[620, -380], [620, 380], [-120, -620], [-120, 620], [-700, -300], [-700, 300]];
const LAUNCH_GAP = 2.3, LAUNCH_LEAD = 3, ROLL = 3.6, LAND_GAP = 3, LAND_GLIDE = 6;

function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const bearing = (a, b) => Math.atan2(b.x - a.x, -(b.z - a.z));
const airborne = q => q.st === 'out' || q.st === 'atk' || q.st === 'ret' || q.st === 'hold' || (q.st === 'launch' && q.t > LAUNCH_LEAD + ROLL);

/* Islands come from the seed alone, so both players build the same chart. */
function islands(seed) {
  const r = rng(seed), out = [];
  for (let k = 0; k < 400 && out.length < 8; k++) {
    const i = { x: (r() * 2 - 1) * 9800, z: (r() * 2 - 1) * 9800, r: 380 + r() * 620, s: Math.floor(r() * 1e6) };
    if (out.every(o => dist(o, i) > o.r + i.r + 2000)) out.push(i);
  }
  return out;
}
function starts(seed, isl) {
  const r = rng(seed ^ 0x5bd1);
  for (let k = 0; k < 500; k++) {
    const a = r() * TAU, d = 6400 + r() * 1300, j = (r() - .5) * 1.2;
    const p = { x: Math.sin(a) * d, z: -Math.cos(a) * d }, q = { x: -Math.sin(a + j) * d, z: Math.cos(a + j) * d };
    if (isl.every(i => dist(i, p) > i.r + 1300 && dist(i, q) > i.r + 1300)) return [p, q];
  }
  return [{ x: -7000, z: 7000 }, { x: 7000, z: -7000 }];
}

function create(seed, opt) {
  const isl = islands(seed), st = starts(seed, isl);
  const S = { v: 1, seed, t: 0, nid: 1, isl, ships: [], sq: [], tor: [], pk: [], sh: [], ev: [], over: null, rs: seed ^ 0x77, pkT: 40, rad: 210, visT: 0,
    wx: [], sides: [] };
  const r = rng(seed ^ 0x99);
  for (let k = 0; k < 4; k++) S.wx.push({ x: (r() * 2 - 1) * 9000, z: (r() * 2 - 1) * 9000, r: 1300 + r() * 900, vx: (r() - .5) * 16, vz: (r() - .5) * 16 });
  for (let s = 0; s < 2; s++) {
    const h = bearing(st[s], { x: 0, z: 0 });
    const cv = addShip(S, 'cv', s, st[s].x, st[s].z, h);
    S.sides.push({ cv: cv.id, thr: 1, rud: 0, course: null, known: {}, deck: null, shop: 0, ai: opt.ai[s] || 0, aiT: 1 + s, evT: 0, seen: [], stats: { down: 0, lost: 0, sunk: 0, dmg: 0, launched: 0, got: 0 } });
    for (const k of ['rec', 'ftr', 'tor']) addSquad(S, k, s);
    // one reported squadron and one reported ship within easy reach of each start
    for (const [kind, da] of [['div', -.6], ['dd', .55]]) {
      let p;
      for (let d = 2900; d < 5200; d += 200) { p = { x: st[s].x + Math.sin(h + da) * d, z: st[s].z - Math.cos(h + da) * d }; if (isl.every(i => dist(i, p) > i.r + 450)) break; }
      S.pk.push({ id: S.nid++, k: kind, x: p.x, z: p.z, s: [s === 0, s === 1] });
    }
  }
  for (const w of S.wx) for (const p of st) { const d = dist(w, p); if (d < w.r + 1500) { w.x = p.x + (w.x - p.x) / d * (w.r + 1500); w.z = p.z + (w.z - p.z) / d * (w.r + 1500); } }
  for (let k = 0; k < 9; k++) spawnPickup(S);
  look(S);
  return S;
}
function rand(S) { S.rs = S.rs + 0x6D2B79F5 | 0; let t = Math.imul(S.rs ^ S.rs >>> 15, 1 | S.rs); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
function addShip(S, type, side, x, z, h) { const d = SHIP[type], s = { id: S.nid++, type, side, x, z, h, v: type === 'cv' ? 20 : 0, w: 0, hp: d.hp, fire: 0, gun: 2, dest: null, dead: 0, vis: [false, false] }; const C = S.cnt || (S.cnt = {}); s.no = C['s' + side + type] = (C['s' + side + type] || 0) + 1; S.ships.push(s); return s; }
function addSquad(S, type, side) { const d = AIR[type], q = { id: S.nid++, type, side, n: d.size, p: Array(d.size).fill(1), f: 0, st: 'ready', t: 0, x: 0, y: 20, z: 0, h: 0, fuel: d.fuel, ammo: 1, o: null, spd: d.spd, tgt: 0, a: 0, g: 0, vis: [false, false] }; const C = S.cnt || (S.cnt = {}); q.no = C[side + type] = (C[side + type] || S.sq.filter(o => o.side === side && o.type === type).length) + 1; S.sq.push(q); return q; }
const PK = ['tor', 'tor', 'div', 'div', 'ftr', 'ftr', 'fbm', 'rec', 'dd', 'dd', 'ca', 'ca', 'bb', 'ar', 'sup', 'sup'];
function spawnPickup(S) {
  for (let k = 0; k < 60; k++) {
    const p = { x: (rand(S) * 2 - 1) * 10200, z: (rand(S) * 2 - 1) * 10200 };
    if (S.isl.some(i => dist(i, p) < i.r + 450) || S.pk.some(o => dist(o, p) < 2400) || S.ships.some(o => o.type === 'cv' && dist(o, p) < 2600)) continue;
    const dry = [0, 1].some(s => !S.sq.some(q => q.side === s && AIR[q.type].role === 'strike')) && !S.pk.some(o => o.k === 'tor');
    S.pk.push({ id: S.nid++, k: dry ? 'tor' : PK[Math.floor(rand(S) * PK.length)], x: p.x, z: p.z, s: [false, false] }); return;
  }
}
const cvOf = (S, s) => S.ships.find(o => o.id === S.sides[s].cv);
const ev = (S, ...a) => { S.ev.push([S.nid++, +S.t.toFixed(2), ...a]); };
/* level: 0 note, 1 good, 2 warning, 3 sighting */
const msg = (S, side, text, lvl) => ev(S, 'm', side, text, lvl || 0);
const brg = (a, b) => String(Math.round((bearing(a, b) * 180 / Math.PI + 360) % 360)).padStart(3, '0');
const grid = p => 'ABCDEFGHIJKL'[clamp(Math.floor((p.x + WORLD) / 2000), 0, 11)] + (clamp(Math.floor((p.z + WORLD) / 2000), 0, 11) + 1);
const km = d => (d / 1000).toFixed(1);

function shopHit(S, sh, chance) { // the repair station is in the hangar and can be knocked out
  const D = S.sides[sh.side]; if (sh.type !== 'cv' || sh.dead || rand(S) > chance) return;
  if (D.shop <= 0) msg(S, sh.side, 'Repair station hit! Aircraft repairs stopped', 2); D.shop = SHOP;
}
function hurt(S, sh, amt, by) {
  if (sh.dead) return;
  const E = S.sides[1 - sh.side]; if (E.ai === 1) amt *= .6; // Ensign's crews hit less hard
  E.stats.dmg += Math.min(amt, sh.hp); sh.hp -= amt;
  if (sh.hp <= 0) {
    sh.hp = 0; sh.dead = .01; E.stats.sunk++;
    ev(S, 'sk', sh.x | 0, sh.z | 0, sh.id);
    if (sh.type === 'cv') { if (S.over === null) S.over = 1 - sh.side; }
    else { msg(S, sh.side, SHIP[sh.type].name + ' lost', 2); msg(S, 1 - sh.side, 'Enemy ' + SHIP[sh.type].name.toLowerCase() + ' sunk', 1); }
  }
}
function lose(S, q, amt) { // damage lands on one aircraft at a time and now and then shifts to another
  const a = q.n; if (!(q.p[q.f] > 0) || rand(S) < .03) { const up = q.p.map((h, i) => h > 0 ? i : -1).filter(i => i >= 0); if (!up.length) return; q.f = up[Math.floor(rand(S) * up.length)]; }
  q.p[q.f] = Math.max(0, q.p[q.f] - amt); q.n = q.p.filter(h => h > 0).length; const b = q.n;
  if (b < a) {
    S.sides[q.side].stats.lost += a - b; S.sides[1 - q.side].stats.down += a - b;
    ev(S, 'dn', q.x | 0, q.y | 0, q.z | 0, +q.h.toFixed(2), q.type);
    if (!b) { q.st = 'gone'; q.t = 0; q.o = null; q.g = 0; freeDeck(S, q); msg(S, q.side, callsign(q) + ' squadron lost', 2); }
  }
}
const callsign = q => ({ rec: 'Recon ', ftr: 'Fighter ', tor: 'Torpedo ', div: 'Dive bomber ', fbm: 'Fighter-bomber ' })[q.type] + (q.no || '');
function freeDeck(S, q) { const D = S.sides[q.side]; if (D.deck === q.id) D.deck = null; }

/* ---- what each side can see ---- */
function inWx(S, o) { return S.wx.some(w => dist(w, o) < w.r); }
function look(S) {
  for (let s = 0; s < 2; s++) {
    const eyes = [];
    for (const o of S.ships) if (o.side === s && !o.dead) eyes.push({ x: o.x, z: o.z, r: SHIP[o.type].see * (inWx(S, o) ? .6 : 1), radar: o.type === 'cv' ? 4600 : 0 });
    for (const q of S.sq) if (q.side === s && airborne(q)) eyes.push({ x: q.x, z: q.z, r: AIR[q.type].see * (inWx(S, q) ? .6 : 1), radar: 0 });
    S.sides[s].eyes = eyes;
    const K = S.sides[s].known, me = cvOf(S, s);
    for (const o of S.ships) {
      if (o.side === s) { o.vis[s] = true; continue; }
      const m = inWx(S, o) ? .42 : 1, was = o.vis[s];
      o.vis[s] = eyes.some(e => dist(e, o) < e.r * m);
      if (o.vis[s] && !o.dead) {
        const k = K[o.id];
        if (me && !was && (!k || S.t - k.t > 40)) msg(S, s, 'Enemy ' + SHIP[o.type].name.toLowerCase() + ' sighted, bearing ' + brg(me, o) + ', ' + km(dist(me, o)) + ' km', 3);
        K[o.id] = { type: o.type, x: o.x, z: o.z, h: o.h, t: S.t };
      }
    }
    for (const id in K) {
      const k = K[id], o = S.ships.find(a => a.id == id);
      if (!o || o.dead || S.t - k.t > 260 || (S.t - k.t > 2 && eyes.some(e => dist(e, k) < e.r * .4))) delete K[id];
    }
    for (const q of S.sq) {
      if (q.side === s) { q.vis[s] = true; continue; }
      const was = q.vis[s];
      q.vis[s] = airborne(q) ? eyes.some(e => dist(e, q) < Math.max(e.r, e.radar)) : false;
      if (q.st === 'launch' || q.st === 'land') q.vis[s] = cvOf(S, 1 - s).vis[s];
      if (q.vis[s] && !was && me && (q.st === 'out' || q.st === 'atk') && dist(me, q) < 5000 && !(q.warn > S.t - 30)) {
        q.warn = S.t; msg(S, s, 'Enemy aircraft, bearing ' + brg(me, q) + ', ' + km(dist(me, q)) + ' km', 2);
      }
    }
    for (const p of S.pk) if (!p.s[s] && eyes.some(e => dist(e, p) < e.r)) p.s[s] = true;
  }
}

/* ---- ships ---- */
function steer(S, sh, want, dt) {
  const d = SHIP[sh.type], grip = clamp(sh.v / d.vmax, .15, 1);
  sh.w += (clamp(want, -1, 1) * d.turn * grip - sh.w) * Math.min(1, dt * 1.3);
  sh.h = wrap(sh.h + sh.w * dt);
}
function headTo(S, sh, p) {
  let h = bearing(sh, p); const D = dist(sh, p);
  for (const i of S.isl) { // slide around an island that stands in the way
    const di = dist(sh, i), hi = bearing(sh, i), safe = i.r + 330;
    if (di > safe + 1600 || di > D + i.r) continue;
    const off = wrap(h - hi), need = di <= safe ? Math.PI / 2 + .25 : Math.asin(clamp(safe / di, 0, 1));
    if (Math.abs(off) < need) h = hi + (off >= 0 ? need : -need);
  }
  return wrap(h);
}
function stepShip(S, sh, dt) {
  const d = SHIP[sh.type], D = S.sides[sh.side];
  if (sh.dead) { sh.dead += dt; sh.v *= 1 - dt * .3; sh.x += Math.sin(sh.h) * sh.v * dt; sh.z -= Math.cos(sh.h) * sh.v * dt; return; }
  let thr = 1, want = 0;
  if (sh.type === 'cv') {
    thr = D.thr; want = D.rud;
    if (D.shop > 0) { const was = D.shop; D.shop -= dt * (S.ships.some(o => o.side === sh.side && o.type === 'ar' && !o.dead && dist(o, sh) < 1300) ? 2 : 1); if (D.shop <= 0 && was > 0) { D.shop = 0; msg(S, sh.side, 'Repair station working again', 1); } }
    if (D.course && !want) {
      if (dist(sh, D.course) < 260) { D.course = null; msg(S, sh.side, 'On station', 0); }
      else want = wrap(headTo(S, sh, D.course) - sh.h) * 3;
    }
    if (Math.abs(sh.x) > WORLD - 300 || Math.abs(sh.z) > WORLD - 300) { want = wrap(bearing(sh, { x: 0, z: 0 }) - sh.h) * 3; }
  } else {
    const k = sh.tid && D.known[sh.tid]; if (sh.tid) { if (k) sh.dest = { x: k.x, z: k.z }; else sh.tid = 0; }
    let p = sh.dest, side = 0; const cv = cvOf(S, sh.side);
    if (!p && cv) {
      const esc = S.ships.filter(o => o.side === sh.side && o.type !== 'cv' && !o.dead), sl = SLOTS[esc.indexOf(sh) % SLOTS.length], lead = cv.v * 8;
      p = { x: cv.x + Math.sin(cv.h) * (sl[0] + lead) + Math.cos(cv.h) * sl[1], z: cv.z - Math.cos(cv.h) * (sl[0] + lead) + Math.sin(cv.h) * sl[1] };
      const along = (p.x - sh.x) * Math.sin(sh.h) - (p.z - sh.z) * Math.cos(sh.h);
      thr = clamp(cv.v / d.vmax + (along - lead) / 500, .1, 1);
    } else if (k && d.gun && dist(sh, p) < d.gun.r * .6) { side = Math.PI / 2; thr = .7; } // in range: turn broadside
    else if (p && dist(sh, p) < 300) thr = .1;
    want = wrap((side ? bearing(sh, p) + side : headTo(S, sh, p)) - sh.h) * 3;
  }
  steer(S, sh, want, dt);
  const hurtF = .65 + .35 * sh.hp / d.hp;
  sh.v += (d.vmax * thr * hurtF - sh.v) * Math.min(1, dt * .22);
  sh.x += Math.sin(sh.h) * sh.v * dt; sh.z -= Math.cos(sh.h) * sh.v * dt;
  sh.x = clamp(sh.x, -WORLD, WORLD); sh.z = clamp(sh.z, -WORLD, WORLD);
  for (const i of S.isl) { const q = dist(sh, i), m = i.r + d.beam + 40; if (q < m) { sh.x = i.x + (sh.x - i.x) / q * m; sh.z = i.z + (sh.z - i.z) / q * m; sh.v *= 1 - dt; } }
  for (const o of S.ships) if (o.id > sh.id && !o.dead) {
    const q = dist(sh, o), m = (d.len + SHIP[o.type].len) * .5;
    if (q < m && q > 1) { const k = (m - q) * .6 * dt / q, me = sh.type === 'cv' ? .1 : 1, it = o.type === 'cv' ? .1 : 1; sh.x -= (o.x - sh.x) * k * me; sh.z -= (o.z - sh.z) * k * me; o.x += (o.x - sh.x) * k * it; o.z += (o.z - sh.z) * k * it; }
  }
  sh.fire = Math.max(0, sh.fire - dt);
  sh.hp = Math.min(d.hp, sh.hp + .05 * dt);
  if (sh.type === 'ar') { const cv = cvOf(S, sh.side); if (cv && !cv.dead && dist(cv, sh) < 1300) cv.hp = Math.min(SHIP.cv.hp, cv.hp + .5 * dt); }
  // flak
  for (const q of S.sq) if (q.side !== sh.side && airborne(q) && dist(q, sh) < d.aaR) lose(S, q, d.aa * edge(sh.type, q.type) * dt * (.7 + rand(S) * .6));
  // guns
  if (d.gun && (sh.gun -= dt) <= 0) {
    let best = null, bd = d.gun.r;
    for (const o of S.ships) if (o.side !== sh.side && !o.dead && o.vis[sh.side]) { const q = dist(o, sh); if (q < bd) { bd = q; best = o; } }
    sh.gun = best ? d.gun.cd : .5;
    if (best) {
      const fl = 1 + bd / 1500, hit = rand(S) < d.gun.acc * (1.5 - bd / d.gun.r), j = hit ? 0 : 70 + rand(S) * 70, a = rand(S) * TAU;
      const tx = best.x + Math.sin(best.h) * best.v * fl + Math.sin(a) * j, tz = best.z - Math.cos(best.h) * best.v * fl + Math.cos(a) * j;
      ev(S, 'g', sh.x | 0, sh.z | 0, tx | 0, tz | 0, +fl.toFixed(1), d.gun.dmg);
      S.sh.push({ t: S.t + fl, id: hit ? best.id : 0, d: d.gun.dmg * edge(sh.type, best.type), x: tx, z: tz, o: sh.side });
    }
  }
}

/* ---- squadrons ---- */
function fly(q, p, spd, dt, rate) {
  const e = wrap(bearing(q, p) - q.h); q.h = wrap(q.h + clamp(e, -1, 1) * Math.min(1, (rate || .9) * dt * (Math.abs(e) > .3 ? 1 : 2)));
  q.x += Math.sin(q.h) * spd * dt; q.z -= Math.cos(q.h) * spd * dt;
}
const climb = (q, y, r, dt) => { q.y += clamp(y - q.y, -r * dt, r * dt); };
function circle(q, c, R, spd, dt) { // orbit clockwise
  const d = dist(q, c), b = bearing(c, q), a = b + (d > R * 1.3 ? 0 : .5);
  fly(q, { x: c.x + Math.sin(a) * R, z: c.z - Math.cos(a) * R }, spd, dt, 1.1);
}
function goHome(S, q) { q.st = 'ret'; q.t = 0; q.tgt = 0; }
function stepSquad(S, q, dt) {
  const d = AIR[q.type], D = S.sides[q.side], cv = cvOf(S, q.side);
  q.t += dt;
  if (q.st === 'rearm' && D.shop <= 0) q.p = q.p.map(h => h > 0 ? Math.min(1, h + dt / 20) : 0);
  if (q.st === 'gone') return;
  if (!cv || cv.dead) { if (airborne(q)) { q.x += Math.sin(q.h) * q.spd * dt; q.z -= Math.cos(q.h) * q.spd * dt; } return; }
  if (q.st === 'rearm') { if (q.t > 16) { q.st = 'ready'; q.t = 0; q.ammo = 1; q.fuel = d.fuel; } return; }
  if (q.st === 'ready') { if (D.shop <= 0) q.p = q.p.map(h => h > 0 ? Math.min(1, h + dt / 20) : 0); /* crews mend damaged aircraft; lost ones stay lost */ if (q.g) { q.o = { x: cv.x, z: cv.z, tid: 0, cap: 1 }; q.st = 'queue'; q.t = 0; } q.x = cv.x; q.z = cv.z; q.h = cv.h; return; }
  if (q.st === 'queue') {
    q.x = cv.x; q.z = cv.z; q.h = cv.h;
    if (!D.deck && cv.fire <= 0) { D.deck = q.id; q.st = 'launch'; q.t = 0; D.stats.launched++; msg(S, q.side, callsign(q) + ' launching', 0); }
    return;
  }
  if (q.st === 'launch') {
    const n = Math.ceil(q.n), lift = LAUNCH_LEAD + ROLL;
    if (q.t < lift) { q.x = cv.x + Math.sin(cv.h) * 130; q.z = cv.z - Math.cos(cv.h) * 130; q.h = cv.h; q.y = 22; }
    else { climb(q, d.alt * .5, 16, dt); if (q.t > lift + 4 && q.o) fly(q, goal(S, q), 85, dt, .35); else { q.x += Math.sin(q.h) * 85 * dt; q.z -= Math.cos(q.h) * 85 * dt; } }
    if (q.t > lift + (n - 1) * LAUNCH_GAP + 1.5) { q.st = 'out'; q.t = 0; D.deck = null; if (!q.o) goHome(S, q); }
    return;
  }
  if (q.st === 'land') {
    q.x = cv.x; q.z = cv.z; q.h = cv.h;
    if (q.t > LAND_GLIDE + Math.ceil(q.n) * LAND_GAP + 3) { q.st = 'rearm'; q.t = 0; q.o = null; D.deck = null; }
    return;
  }
  q.fuel -= dt;
  const home = dist(q, cv);
  if ((q.st === 'out' || q.st === 'atk') && q.fuel < home / d.spd + 24) { if (q.st === 'out' && home > 2500) msg(S, q.side, callsign(q) + ' low on fuel, heading home', 0); goHome(S, q); }
  if (q.fuel <= 0) lose(S, q, dt / 4);
  if (q.st === 'gone') return;

  if (q.st === 'ret') {
    const p = { x: cv.x - Math.sin(cv.h) * 900, z: cv.z + Math.cos(cv.h) * 900 };
    fly(q, p, d.spd, dt); climb(q, home < 3500 ? 130 : d.alt, 45, dt);
    if (dist(q, p) < 420) { q.st = 'hold'; q.t = 0; }
    return;
  }
  if (q.st === 'hold') {
    circle(q, { x: cv.x - Math.sin(cv.h) * 700 - Math.cos(cv.h) * 500, z: cv.z + Math.cos(cv.h) * 700 - Math.sin(cv.h) * 500 }, 420, 120, dt); climb(q, 130, 30, dt);
    if (!D.deck && cv.fire <= 0 && !S.sq.some(o => o.side === q.side && o.st === 'hold' && o.fuel < q.fuel)) { D.deck = q.id; q.st = 'land'; q.t = 0; }
    return;
  }
  // fighters go after aircraft first
  if (d.air && !(d.role === 'strike' && q.ammo && q.st === 'atk')) {
    const c = goal(S, q); let best = null, bd = d.role === 'fight' ? 3000 : 1400;
    for (const o of S.sq) if (o.side !== q.side && o.vis[q.side] && airborne(o)) { const r = dist(o, q); if (r < bd && dist(o, c) < 5200) { bd = r; best = o; } }
    if (best) { fly(q, best, d.spd * (bd < 300 ? .8 : 1.12), dt, 1.8); climb(q, Math.max(40, best.y + 15), 70, dt); q.a = best.id; return; }
    q.a = 0;
  }
  if (q.st === 'out') {
    const c = goal(S, q), D2 = dist(q, c);
    if (d.role === 'strike' && q.ammo) {
      let best = null, bs = 1e9;
      for (const o of S.ships) if (o.side !== q.side && !o.dead && o.vis[q.side]) {
        const r = dist(o, q); if (r > (q.o.tid === o.id ? 7000 : 3600)) continue;
        const sc = r - (q.o.tid === o.id ? 9000 : 0) - (o.type === 'cv' ? 5000 : 0); if (sc < bs) { bs = sc; best = o; }
      }
      if (best) { q.st = 'atk'; q.tgt = best.id; q.t = 0; msg(S, q.side, callsign(q) + ' attacking ' + SHIP[best.type].name.toLowerCase(), 1); return; }
    }
    if (d.role === 'scout') { // stay near what it found, outside flak
      let f = null; for (const o of S.ships) if (o.side !== q.side && !o.dead && o.vis[q.side] && dist(o, q) < 3800 && (!f || o.type === 'cv')) f = o;
      if (f) { circle(q, f, 2300, d.spd * .8, dt); climb(q, d.alt, 40, dt); return; }
    }
    const R = d.role === 'scout' ? 2700 : d.role === 'fight' ? 650 : 1100;
    if (q.o.on || D2 < R * 1.1) { q.o.on = 1; circle(q, c, R, d.spd * (d.role === 'scout' ? 1 : .75), dt); }
    else fly(q, c, q.spd, dt);
    climb(q, d.alt, 40, dt);
    return;
  }
  if (q.st === 'atk') {
    const t = S.ships.find(o => o.id === q.tgt && !o.dead);
    if (!t || !t.vis[q.side]) { q.st = 'out'; q.t = 0; return; }
    const r = dist(q, t);
    if (q.type === 'tor') {
      const lead = clamp((r - 300) / 110, 0, 12), p = { x: t.x + Math.sin(t.h) * t.v * lead, z: t.z - Math.cos(t.h) * t.v * lead };
      fly(q, p, d.spd, dt, 1); climb(q, r < 2100 ? 16 : d.alt, r < 2100 ? 30 : 40, dt);
      if (r < 640 && Math.abs(wrap(bearing(q, p) - q.h)) < .35) {
        const n = Math.ceil(q.n), ts = 82, eta = r / ts, ax = t.x + Math.sin(t.h) * t.v * eta, az = t.z - Math.cos(t.h) * t.v * eta, b = bearing(q, { x: ax, z: az });
        for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 46; S.tor.push({ id: S.nid++, side: q.side, x: q.x + Math.cos(b) * o, z: q.z + Math.sin(b) * o, h: b + (i - (n - 1) / 2) * .012 + (rand(S) - .5) * .05, t: 0 }); }
        ev(S, 'td', q.x | 0, q.z | 0, +b.toFixed(2), n); q.ammo = 0; msg(S, q.side, 'Torpedoes in the water', 1);
        if (t.type === 'cv') msg(S, t.side, 'Torpedoes incoming, bearing ' + brg(t, q) + '!', 2);
        goHome(S, q);
      }
    } else {
      const eta = r / d.spd, p = { x: t.x + Math.sin(t.h) * t.v * eta, z: t.z - Math.cos(t.h) * t.v * eta };
      fly(q, p, d.spd, dt, 1.6); climb(q, r < 1000 ? 90 + 430 * (r / 1000) : d.alt, r < 1000 ? 110 : 40, dt);
      if (r < 110) {
        const n = Math.ceil(q.n), base = q.type === 'div' ? .46 : .34, turn = Math.abs(t.w) / SHIP[t.type].turn;
        let hits = 0; for (let i = 0; i < n; i++) if (rand(S) < base * (1 - .5 * clamp(turn, 0, 1))) hits++;
        ev(S, 'b', t.x | 0, t.z | 0, n, hits, t.id);
        if (hits) { hurt(S, t, hits * (q.type === 'div' ? 42 : 40) * edge(q.type, t.type), q); t.fire = Math.min(16, t.fire + 5 * hits); shopHit(S, t, 1 - Math.pow(.7, hits)); if (t.type === 'cv' && !t.dead) msg(S, t.side, hits + (hits > 1 ? ' bomb hits' : ' bomb hit') + '. Flight deck on fire', 2); }
        msg(S, q.side, hits ? hits + (hits > 1 ? ' bomb hits on ' : ' bomb hit on ') + SHIP[t.type].name.toLowerCase() : 'Bombs missed', hits ? 1 : 0);
        q.ammo = 0; goHome(S, q);
      }
    }
  }
}
function goal(S, q) {
  const cv = cvOf(S, q.side), o = q.o;
  if (!o || o.cap) return cv;
  if (o.tid) { const k = S.sides[q.side].known[o.tid]; if (k) { o.x = k.x; o.z = k.z; } }
  return o;
}
function dogfights(S, dt) {
  for (const a of S.sq) {
    const d = AIR[a.type]; if (!d.air || !airborne(a) || a.st === 'hold') continue;
    for (const b of S.sq) if (b.side !== a.side && airborne(b) && dist(a, b) < 420 && a.n > 0 && b.n > 0) {
      const bd = AIR[b.type];
      lose(S, b, d.air * edge(a.type, b.type) * (bd.air ? .009 : .0075) * Math.ceil(a.n) * dt * (.6 + rand(S) * .8));
      if (!bd.air && airborne(a)) lose(S, a, .003 * Math.ceil(b.n) * dt * (.6 + rand(S) * .8));
    }
  }
}

function step(S, dt) {
  S.t += dt;
  for (const w of S.wx) { w.x += w.vx * dt; w.z += w.vz * dt; if (Math.abs(w.x) > WORLD) w.vx = -Math.sign(w.x) * Math.abs(w.vx); if (Math.abs(w.z) > WORLD) w.vz = -Math.sign(w.z) * Math.abs(w.vz); }
  for (const s of S.ships) stepShip(S, s, dt);
  for (const q of S.sq) stepSquad(S, q, dt);
  dogfights(S, dt);
  for (const o of S.tor) {
    o.t += dt; o.x += Math.sin(o.h) * 82 * dt; o.z -= Math.cos(o.h) * 82 * dt;
    if (S.isl.some(i => dist(i, o) < i.r)) o.t = 99;
    for (const s of S.ships) if (s.side !== o.side && !s.dead) {
      const d = SHIP[s.type], dx = o.x - s.x, dz = o.z - s.z, f = dx * Math.sin(s.h) - dz * Math.cos(s.h), b = dx * Math.cos(s.h) + dz * Math.sin(s.h);
      if (Math.abs(f) < d.len * .5 && Math.abs(b) < d.beam * .5 + 5) {
        o.t = 99; ev(S, 'x', o.x | 0, 4, o.z | 0, 3); hurt(S, s, 78 * edge('tor', s.type)); shopHit(S, s, .15);
        msg(S, o.side, 'Torpedo hit on ' + SHIP[s.type].name.toLowerCase(), 1); if (s.type === 'cv' && !s.dead) msg(S, s.side, 'Torpedo hit! Hull breached', 2);
        break;
      }
    }
  }
  S.tor = S.tor.filter(o => o.t < 17);
  for (const h of S.sh) if (h.t <= S.t) { const s = h.id && S.ships.find(o => o.id === h.id); if (s && !s.dead) { ev(S, 'x', s.x | 0, 20, s.z | 0, h.d > 40 ? 2 : 1); hurt(S, s, h.d * (.7 + rand(S) * .6)); } else ev(S, 'w', h.x | 0, h.z | 0, h.d > 40 ? 2 : 1); }
  S.sh = S.sh.filter(h => h.t > S.t);
  S.sq = S.sq.filter(q => !(q.st === 'gone' && q.t > 3));
  S.ships = S.ships.filter(s => !(s.dead > 40 && s.type !== 'cv'));
  for (const p of S.pk) for (const s of S.ships) if (!s.dead && dist(s, p) < 650) { take(S, p, s.side); break; }
  S.pk = S.pk.filter(p => !p.x0);
  if ((S.rad -= dt) <= 0) { // radio intercepts keep a long hunt from going cold
    S.rad = 70;
    for (let s = 0; s < 2; s++) {
      const e = cvOf(S, 1 - s), K = S.sides[s].known, k = K[e.id]; if (e.dead || (k && S.t - k.t < 60)) continue;
      const a = rand(S) * TAU, j = 500 + rand(S) * 1300, p = { x: clamp(e.x + Math.sin(a) * j, -WORLD, WORLD), z: clamp(e.z + Math.cos(a) * j, -WORLD, WORLD) };
      K[e.id] = { type: 'cv', x: p.x, z: p.z, h: e.h, t: S.t - 20, est: 1 };
      msg(S, s, 'Radio intercept: enemy carrier near grid ' + grid(p), 3);
    }
  }
  if ((S.pkT -= dt) <= 0) { S.pkT = 38; if (S.pk.length < 11) spawnPickup(S); }
  if ((S.visT -= dt) <= 0) { S.visT = .25; look(S); }
  if (S.over === null) for (let s = 0; s < 2; s++) if (S.sides[s].ai) ai(S, s, dt);
  while (S.ev.length && S.ev[0][1] < S.t - 1.6) S.ev.shift();
}
function take(S, p, side) {
  p.x0 = 1; const D = S.sides[side], cv = cvOf(S, side); D.stats.got++;
  if (AIR[p.k] && S.sq.filter(q => q.side === side).length < MAX_SQ) {
    const q = addSquad(S, p.k, side); q.x = p.x; q.z = p.z; q.y = 90; q.h = bearing(p, cv); q.st = 'ret'; q.fuel = AIR[p.k].fuel;
    msg(S, side, AIR[p.k].name + ' joining, coming in to land', 1);
  } else if (SHIP[p.k] && S.ships.filter(s => s.side === side && s.type !== 'cv' && !s.dead).length < MAX_ESC) {
    addShip(S, p.k, side, p.x, p.z, bearing(p, cv)); msg(S, side, SHIP[p.k].name + ' joins your task force', 1);
  } else {
    cv.hp = Math.min(SHIP.cv.hp, cv.hp + 120); for (const q of S.sq) if (q.side === side && (q.st === 'ready' || q.st === 'rearm')) { q.p = q.p.map(h => h > 0 ? 1 : 0); if (q.st === 'rearm') q.t = 99; } D.shop = 0;
    msg(S, side, 'Supplies aboard: hull, repair station and aircraft repaired', 1);
  }
}

/* ---- orders (from a player's screen, another player's device, or the AI) ---- */
function command(S, side, c) {
  if (!Array.isArray(c)) return; const D = S.sides[side], P = (x, z) => ({ x: clamp(+x || 0, -WORLD, WORLD), z: clamp(+z || 0, -WORLD, WORLD) });
  const sqs = ids => (Array.isArray(ids) ? ids : []).map(i => S.sq.find(q => q.id === i && q.side === side)).filter(Boolean);
  if (c[0] === 'helm') { D.rud = clamp(+c[1] || 0, -1, 1); D.thr = clamp(+c[2] || 0, 0, 1); if (D.rud) D.course = null; }
  else if (c[0] === 'course') D.course = c.length > 2 ? P(c[1], c[2]) : null;
  else if (c[0] === 'send') { // ids, x, z, targetId, cap
    const g = sqs(c[1]).filter(q => q.st !== 'gone' && q.st !== 'rearm' && q.st !== 'land'); if (!g.length) return;
    const spd = Math.min(...g.map(q => AIR[q.type].spd));
    g.sort((a, b) => (AIR[a.type].role === 'strike' ? 1 : 0) - (AIR[b.type].role === 'strike' ? 1 : 0));
    for (const q of g) {
      q.o = Object.assign(P(c[2], c[3]), { tid: +c[4] || 0, cap: c[5] ? 1 : 0 }); q.g = c[5] && !D.ai ? 1 : 0; /* guards go back up after rearming */ q.spd = spd;
      if (q.st === 'ready') { q.st = 'queue'; q.t = 0; } else if (q.st !== 'launch' && q.st !== 'queue') { q.st = 'out'; q.t = 0; }
    }
  }
  else if (c[0] === 'recall') for (const q of sqs(c[1])) { q.g = 0; if (q.st === 'queue') { q.st = 'ready'; q.o = null; } else if (q.st === 'launch') q.o = null; else if (q.st === 'out' || q.st === 'atk') goHome(S, q); }
  else if (c[0] === 'ship') { const s = S.ships.find(o => o.id === c[1] && o.side === side && o.type !== 'cv'); if (s) { s.dest = c.length > 3 ? P(c[2], c[3]) : null; s.tid = c.length > 3 && SHIP[s.type].gun && D.known[+c[4]] ? +c[4] : 0; } }
}

/* ---- AI admiral. Uses only what its own side has seen. ---- */
function ai(S, side, dt) {
  const D = S.sides[side], cv = cvOf(S, side), L = D.ai; if (!cv || cv.dead) return;
  // comb torpedo tracks
  if ((D.evT -= dt) <= 0) {
    let th = null, td = L === 1 ? 420 : 900;
    for (const o of S.tor) if (o.side !== side) { const d = dist(o, cv); if (d < td && Math.abs(wrap(bearing(o, cv) - o.h)) < .5) { td = d; th = o; } }
    D.evT = .5;
    if (th) { const a = wrap(th.h - cv.h), b = wrap(th.h + Math.PI - cv.h), e = Math.abs(a) < Math.abs(b) ? a : b; D.rud = clamp(e * 3, -1, 1); D.thr = 1; } else D.rud = 0;
  }
  if ((D.aiT -= dt) > 0) return; D.aiT = L === 1 ? 4 : L === 2 ? 2 : 1;
  const mine = S.sq.filter(q => q.side === side), ready = t => mine.filter(q => q.st === 'ready' && t(AIR[q.type], q));
  const up = t => mine.filter(q => (airborne(q) || q.st === 'queue' || q.st === 'launch') && q.st !== 'ret' && q.st !== 'hold' && t(AIR[q.type], q));
  let c = null, cid = 0; for (const id in D.known) { const k = D.known[id]; if (!c || (k.type === 'cv' && c.type !== 'cv') || (k.type === c.type && k.t > c.t)) { c = k; cid = +id; } }
  const age = c ? S.t - c.t : 999;
  const start = [0, 20, 8][L - 1] !== undefined ? [45, 15, 0][L - 1] : 0;
  if (S.t > start) for (const q of ready(d => d.role === 'scout')) {
    if (age < 25 && up(d => d.role === 'scout').length) break;
    let b = null, bs = -1e9;
    for (let k = 0; k < 14; k++) { const p = { x: (rand(S) * 2 - 1) * 9500, z: (rand(S) * 2 - 1) * 9500 }, dd = dist(p, cv); if (dd > 15000 || dd < 3500) continue; let sc = rand(S) * 2500 - Math.abs(dd - 9000) * .3; for (const o of D.seen) sc -= Math.max(0, 5000 - dist(o, p)) * .8; if (c && L > 1) sc -= dist(c, p) * .6; if (sc > bs) { bs = sc; b = p; } }
    if (b) { command(S, side, ['send', [q.id], b.x, b.z]); D.seen.push(b); if (D.seen.length > 5) D.seen.shift(); }
  }
  let raid = null; for (const q of S.sq) if (q.side !== side && q.vis[side] && airborne(q) && q.st !== 'ret' && dist(q, cv) < 5500) raid = q;
  const F = ready(d => d.role === 'fight'); if (F.length && (raid || (L > 1 && !up((d, q) => d.role === 'fight' && q.o && q.o.cap).length))) command(S, side, ['send', [F.shift().id], cv.x, cv.z, 0, 1]);
  if (c && age < (L === 1 ? 25 : 55) && dist(c, cv) < 13500 && (c.type === 'cv' || age < 20)) {
    let g = ready(d => d.role === 'strike'); if (L === 1) g = g.slice(0, 1);
    const coming = mine.filter(q => AIR[q.type].role === 'strike' && (q.st === 'rearm' || q.st === 'land' || q.st === 'hold')).length;
    if (g.length && (L < 3 || g.length > 1 || !coming)) { const e = L > 1 && F.length ? [F[0].id] : []; command(S, side, ['send', g.map(q => q.id).concat(e), c.x, c.z, cid]); }
  }
  // where to sail
  D.thr = 1;
  const cc = c && c.type === 'cv' ? c : null, R = cc ? dist(cc, cv) : 0;
  let pk = null, pd = 1e9; for (const p of S.pk) { let d = dist(p, cv); if (cc && dist(p, cc) < 4500) d += 9000; if (L === 1) d += 1500; if (d < pd) { pd = d; pk = p; } }
  if (cc && R < 5200) { const a = bearing(cc, cv) + .5; D.course = { x: clamp(cv.x + Math.sin(a) * 3000, -10500, 10500), z: clamp(cv.z - Math.cos(a) * 3000, -10500, 10500) }; }
  else if (pk) D.course = { x: pk.x, z: pk.z };
  else if (cc) D.course = { x: cc.x, z: cc.z };
}

/* ---- what one player is told. Same shape for the local screen and the network. ---- */
function view(S, side, net) {
  const r = Math.round, D = S.sides[side], rd = h => +h.toFixed(3);
  const V = { t: +S.t.toFixed(2), sd: S.seed, me: side, cv: D.cv, thr: D.thr, rud: D.rud, co: D.course ? [r(D.course.x), r(D.course.z)] : 0, dk: D.deck || 0, sp: Math.ceil(D.shop), ov: S.over, st: D.stats,
    sh: S.ships.filter(s => s.vis[side]).map(s => [s.id, s.type, s.side === side ? 1 : 0, r(s.x), r(s.z), rd(s.h), +s.v.toFixed(1), r(s.hp), r(s.fire), s.dead ? +s.dead.toFixed(1) : 0, s.side === side && s.dest ? [r(s.dest.x), r(s.dest.z)] : 0, s.side === side ? s.tid || 0 : 0, s.no || 1]),
    sq: S.sq.filter(q => q.vis[side]).map(q => { const o = q.side === side, g = o && q.o && !q.o.cap ? [r(q.o.x), r(q.o.z)] : 0; return [q.id, q.type, o ? 1 : 0, Math.ceil(q.n - 1e-6), q.st, +q.t.toFixed(1), r(q.x), r(q.y), r(q.z), rd(q.h), o ? r(q.fuel) : 0, g, o && (q.g || q.o && q.o.cap) ? 1 : 0, q.ammo, o ? q.st === 'atk' ? q.tgt : q.o && q.o.tid || 0 : 0, o ? q.no || 1 : 0, o ? Math.max(1, r(q.p.reduce((a, b) => a + b, 0) / q.p.length * 100)) : 0, q.p.map(h => h > 0 ? Math.max(1, Math.min(9, Math.ceil(h * 9))) : 0).join('')]; }),
    to: S.tor.filter(o => o.side === side || S.ships.some(s => s.side === side && dist(s, o) < 2200)).map(o => [o.id, o.side === side ? 1 : 0, r(o.x), r(o.z), rd(o.h)]),
    pk: S.pk.map(p => [p.id, p.s[side] ? p.k : '', r(p.x), r(p.z)]),
    kn: Object.keys(D.known).map(i => { const k = D.known[i]; return [+i, k.type, r(k.x), r(k.z), rd(k.h), r(S.t - k.t), k.est || 0]; }),
    wx: S.wx.map(w => [r(w.x), r(w.z), r(w.r)]),
    ev: S.ev.filter(e => e[2] === 'm' ? e[3] === side : near(S, side, e)).map(e => { const o = e.slice(); o.splice(1, 1); return o; }) };
  if (net) { // stay inside the 4 KiB a network message may hold
    const big = () => JSON.stringify(V).length > 3650;
    if (big()) V.ev = V.ev.filter(e => e[1] === 'm' || e[1] === 'x' || e[1] === 'sk').slice(-8);
    if (big()) V.pk = V.pk.slice(0, 8); if (big()) V.to = V.to.slice(0, 18); if (big()) V.ev = V.ev.slice(-3);
  }
  return V;
}
function near(S, side, e) {
  const p = e[2] === 'dn' || e[2] === 'x' ? { x: e[3], z: e[5] } : { x: e[3], z: e[4] };
  return S.sides[side].eyes.some(i => dist(i, p) < i.r * 1.3);
}

/* battles saved by the first version */
function upgrade(S) {
  for (const D of S.sides) D.shop = D.shop || 0;
  for (const q of S.sq) { if (!q.p) { const z = AIR[q.type].size, n = Math.ceil(q.n - 1e-6); q.p = Array.from({ length: z }, (_, i) => i < n ? 1 : 0); q.n = n; q.f = 0; q.g = 0; if (q.st === 'rebuild' || !n) q.st = 'gone'; } }
  const C = S.cnt = S.cnt || {}; for (const q of S.sq) if (!q.no) q.no = C[q.side + q.type] = (C[q.side + q.type] || 0) + 1;
  return S;
}
root.Sim = { upgrade, GOOD, BAD, callsign, WORLD, SHIP, AIR, MAX_SQ, MAX_ESC, LAUNCH_GAP, LAUNCH_LEAD, ROLL, LAND_GAP, LAND_GLIDE, grid, rng, wrap, clamp, dist, bearing, islands, starts, create, step, command, view };
})(typeof globalThis !== 'undefined' ? globalThis : window);
