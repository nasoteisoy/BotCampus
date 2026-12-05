// Fleet Clash A — "Salvo": pure rules (no DOM). 8×8 hidden grid, salvo = one shot per ship alive,
// each ship carries one once-per-game power that costs one shot of the salvo.
export const N = 8;
export const FLEET = [
  { id: 'dread', len: 4, power: 'nova', hull: 'dreadnought' },
  { id: 'cruiser', len: 3, power: 'radar', hull: 'cruiser' },
  { id: 'frigate', len: 3, power: 'emp', hull: 'frigate' },
  { id: 'corvette', len: 2, power: null, hull: 'corvette' },
];
export const POWERS = {
  nova: { icon: 'nova', label: 'Nova', tip: 'Blast a + of 5 squares' },
  radar: { icon: 'radar', label: 'Radar', tip: 'Count ship parts in 3×3' },
  emp: { icon: 'zap', label: 'EMP', tip: 'Foe fires 1 less next turn' },
};
export const other = (p) => (p === 'p1' ? 'p2' : 'p1');
export const idx = (x, y) => y * N + x;
export const xy = (i) => [i % N, Math.floor(i / N)];

export function cellsOf(s) {
  const out = [];
  for (let k = 0; k < s.len; k++) out.push(s.dir === 'h' ? idx(s.x + k, s.y) : idx(s.x, s.y + k));
  return out;
}
export function fits(ships, s) {
  if (s.x < 0 || s.y < 0 || (s.dir === 'h' ? s.x + s.len > N : s.y + s.len > N)) return false;
  const taken = new Set(ships.filter((o) => o.id !== s.id).flatMap(cellsOf));
  return cellsOf(s).every((c) => !taken.has(c));
}
export function randomFleet(rand = Math.random) {
  for (;;) {
    const ships = [];
    let ok = true;
    for (const f of FLEET) {
      let placed = false;
      for (let t = 0; t < 200 && !placed; t++) {
        const s = { id: f.id, len: f.len, dir: rand() < 0.5 ? 'h' : 'v', x: Math.floor(rand() * N), y: Math.floor(rand() * N) };
        if (fits(ships, s)) { ships.push(s); placed = true; }
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return ships;
  }
}
export const novaCells = (at) => { const [x, y] = xy(at); return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => a >= 0 && b >= 0 && a < N && b < N).map(([a, b]) => idx(a, b)); };
export const areaCells = (at) => { const [x, y] = xy(at), out = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < N && b < N) out.push(idx(a, b)); } return out; };

// Defender side: resolve an incoming move against my hidden board. `hits` = Set of my cells already hit (mutated).
export function resolve(ships, hits, move) {
  const targets = [...(move.shots || [])];
  if (move.power && move.power.kind === 'nova') targets.push(...novaCells(move.power.at));
  const cells = [], sunk = [], seen = new Set();
  const occupied = new Map(); ships.forEach((s) => cellsOf(s).forEach((c) => occupied.set(c, s)));
  const sunkBefore = new Set(ships.filter((s) => cellsOf(s).every((c) => hits.has(c))).map((s) => s.id));
  for (const c of targets) {
    if (seen.has(c)) continue; seen.add(c);
    const hit = occupied.has(c);
    if (hit) hits.add(c);
    cells.push([c, hit ? 1 : 0]);
  }
  for (const s of ships) if (!sunkBefore.has(s.id) && cellsOf(s).every((c) => hits.has(c))) sunk.push({ id: s.id, x: s.x, y: s.y, dir: s.dir, len: s.len });
  let radar = null;
  if (move.power && move.power.kind === 'radar') radar = { at: move.power.at, count: areaCells(move.power.at).filter((c) => occupied.has(c)).length };
  const dead = ships.every((s) => cellsOf(s).every((c) => hits.has(c)));
  return { cells, sunk, radar, emp: !!(move.power && move.power.kind === 'emp'), dead };
}

// Shared history view (both phones compute the same thing from the room data).
export function moverOf(k, first) { return k % 2 === 0 ? first : other(first); }
export function history(gd, first) {
  const out = [];
  for (let k = 0; ; k++) {
    const mv = gd?.mv?.['m' + k];
    if (!mv) break;
    out.push({ k, by: moverOf(k, first), mv, rs: gd?.rs?.['m' + k] || null });
  }
  return out;
}
// ships of player p already sunk (as reported by p when defending)
export const sunkOf = (hist, p) => hist.filter((h) => h.by !== p && h.rs).flatMap((h) => h.rs.sunk || []);
export function shotsFor(hist, p) {
  const alive = FLEET.length - sunkOf(hist, p).length;
  const last = [...hist].reverse().find((h) => h.by !== p);
  const emp = last && last.mv.power && last.mv.power.kind === 'emp' ? 1 : 0;
  return Math.max(1, alive - emp);
}
export function powersLeft(hist, p) {
  const used = new Set(hist.filter((h) => h.by === p && h.mv.power).map((h) => h.mv.power.kind));
  const sunk = new Set(sunkOf(hist, p).map((s) => s.id));
  return FLEET.filter((f) => f.power && !used.has(f.power) && !sunk.has(f.id)).map((f) => f.power);
}
// what attacker p knows about the foe board: Map cell → 1 hit / 0 miss
export function knownOf(hist, p) {
  const m = new Map();
  hist.filter((h) => h.by === p && h.rs).forEach((h) => (h.rs.cells || []).forEach(([c, hit]) => m.set(c, hit)));
  return m;
}

// Simple bot: finish wounded ships first, otherwise hunt on a checkerboard; uses powers early.
export function botMove(hist, me, rand = Math.random) {
  const known = knownOf(hist, me), shots = shotsFor(hist, me), powers = powersLeft(hist, me);
  const sunkCells = new Set(sunkOf(hist, other(me)).flatMap(cellsOf));
  const open = (c) => c >= 0 && c < N * N && !known.has(c);
  const wounded = [...known].filter(([c, h]) => h && !sunkCells.has(c)).map(([c]) => c);
  const cand = [];
  for (const c of wounded) {
    const [x, y] = xy(c);
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < N && b < N && open(idx(a, b))) cand.push(idx(a, b)); });
  }
  const pool = []; for (let c = 0; c < N * N; c++) if (open(c) && (xy(c)[0] + xy(c)[1]) % 2 === 0) pool.push(c);
  for (let c = 0; c < N * N && pool.length < 4; c++) if (open(c)) pool.push(c);
  const pickFrom = (arr) => arr.splice(Math.floor(rand() * arr.length), 1)[0];
  const move = { shots: [] };
  let slots = shots;
  if (powers.includes('nova') && cand.length) { move.power = { kind: 'nova', at: cand[0] }; slots--; }
  else if (powers.includes('emp') && hist.length < 4) { move.power = { kind: 'emp', at: 0 }; slots--; }
  else if (powers.includes('radar') && hist.length >= 2 && !cand.length && pool.length) { move.power = { kind: 'radar', at: pool[Math.floor(rand() * pool.length)] }; slots--; }
  const taken = new Set(move.power?.kind === 'nova' ? novaCells(move.power.at) : []);
  while (slots > 0 && (cand.length || pool.length)) {
    const c = cand.length ? pickFrom(cand) : pickFrom(pool);
    if (!taken.has(c)) { taken.add(c); move.shots.push(c); slots--; }
  }
  return move;
}
export const isHit = (v) => v === 1;
