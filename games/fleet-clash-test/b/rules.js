// Fleet Clash B — "Cube": pure rules. Ships hide inside a 4×4×4 cube (4 stacked layers),
// lying along X, Z (flat) or Y (standing through layers). 2 shots a turn; a miss next to a ship glows WARM.
export const S = 4, CELLS = S * S * S, SHOTS = 2;
export const FLEET = [
  { id: 'frigate', len: 3, hull: 'frigate' },
  { id: 'corvA', len: 2, hull: 'corvette' },
  { id: 'corvB', len: 2, hull: 'corvette' },
];
export const POWERS = { sonar: { icon: 'waves', label: 'Sonar', tip: 'Count ship parts on this layer' } };
export const other = (p) => (p === 'p1' ? 'p2' : 'p1');
export const idx = (x, y, z) => x + z * S + y * S * S;
export const xyz = (i) => [i % S, Math.floor(i / (S * S)), Math.floor(i / S) % S];
const STEP = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
export const AXES = ['x', 'z', 'y'];

export function cellsOf(s) { const [dx, dy, dz] = STEP[s.axis], out = []; for (let k = 0; k < s.len; k++) out.push(idx(s.x + dx * k, s.y + dy * k, s.z + dz * k)); return out; }
export function fits(ships, s) {
  const [dx, dy, dz] = STEP[s.axis], e = [s.x + dx * (s.len - 1), s.y + dy * (s.len - 1), s.z + dz * (s.len - 1)];
  if ([s.x, s.y, s.z, ...e].some((v) => v < 0 || v >= S)) return false;
  const taken = new Set(ships.filter((o) => o.id !== s.id).flatMap(cellsOf));
  return cellsOf(s).every((c) => !taken.has(c));
}
export function randomFleet(rand = Math.random) {
  for (;;) {
    const ships = []; let ok = true;
    for (const f of FLEET) {
      let placed = false;
      for (let t = 0; t < 300 && !placed; t++) {
        const s = { id: f.id, len: f.len, axis: AXES[Math.floor(rand() * 3)], x: Math.floor(rand() * S), y: Math.floor(rand() * S), z: Math.floor(rand() * S) };
        if (fits(ships, s)) { ships.push(s); placed = true; }
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return ships;
  }
}
const near = (a, b) => { const A = xyz(a), B = xyz(b); return Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) + Math.abs(A[2] - B[2]) <= 1; };
export const layerCells = (y) => Array.from({ length: S * S }, (_, k) => idx(k % S, y, Math.floor(k / S)));

// result cell codes: 2 hit · 1 warm miss (a ship part shares a face with it) · 0 cold miss
export function resolve(ships, hits, move) {
  const occ = new Set(ships.flatMap(cellsOf));
  const sunkBefore = new Set(ships.filter((s) => cellsOf(s).every((c) => hits.has(c))).map((s) => s.id));
  const cells = [], seen = new Set();
  for (const c of move.shots || []) {
    if (seen.has(c)) continue; seen.add(c);
    if (occ.has(c)) { hits.add(c); cells.push([c, 2]); }
    else cells.push([c, [...occ].some((o) => near(o, c)) ? 1 : 0]);
  }
  const sunk = ships.filter((s) => !sunkBefore.has(s.id) && cellsOf(s).every((c) => hits.has(c))).map((s) => ({ ...s }));
  const sonar = move.power?.kind === 'sonar' ? { layer: move.power.layer, count: layerCells(move.power.layer).filter((c) => occ.has(c)).length } : null;
  return { cells, sunk, sonar, dead: ships.every((s) => cellsOf(s).every((c) => hits.has(c))) };
}

export const moverOf = (k, first) => (k % 2 === 0 ? first : other(first));
export function history(gd, first) {
  const out = [];
  for (let k = 0; ; k++) { const mv = gd?.mv?.['m' + k]; if (!mv) break; out.push({ k, by: moverOf(k, first), mv, rs: gd?.rs?.['m' + k] || null }); }
  return out;
}
export const sunkOf = (hist, p) => hist.filter((h) => h.by !== p && h.rs).flatMap((h) => h.rs.sunk || []);
export function knownOf(hist, p) { const m = new Map(); hist.filter((h) => h.by === p && h.rs).forEach((h) => (h.rs.cells || []).forEach(([c, v]) => m.set(c, v))); return m; }
export const sonarUsed = (hist, p) => hist.some((h) => h.by === p && h.mv.power?.kind === 'sonar');

export function botMove(hist, me, rand = Math.random) {
  const known = knownOf(hist, me), sunkCells = new Set(sunkOf(hist, other(me)).flatMap(cellsOf));
  const open = (c) => !known.has(c);
  const nb6 = (c) => { const [x, y, z] = xyz(c); return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([a, b, d]) => [x + a, y + b, z + d]).filter((v) => v.every((q) => q >= 0 && q < S)).map(([a, b, d]) => idx(a, b, d)); };
  const cand = [...known].filter(([c, v]) => v === 2 && !sunkCells.has(c)).flatMap(([c]) => nb6(c)).filter(open);
  // cells touching a warm miss but not touching a cold miss
  const cold = new Set([...known].filter(([, v]) => v === 0).flatMap(([c]) => [c, ...nb6(c)]));
  const warm = [...known].filter(([, v]) => v === 1).flatMap(([c]) => nb6(c)).filter((c) => open(c) && !cold.has(c));
  const rest = []; for (let c = 0; c < CELLS; c++) if (open(c) && !cold.has(c)) rest.push(c);
  const any = []; for (let c = 0; c < CELLS; c++) if (open(c)) any.push(c);
  const move = { shots: [] }; let slots = SHOTS;
  if (!sonarUsed(hist, me) && hist.length >= 2 && !cand.length) { move.power = { kind: 'sonar', layer: Math.floor(rand() * S) }; slots--; }
  for (const pool of [cand, warm, rest, any]) while (slots > 0 && pool.length) { const c = pool.splice(Math.floor(rand() * pool.length), 1)[0]; if (!move.shots.includes(c)) { move.shots.push(c); slots--; } }
  return move;
}
export const isHit = (v) => v === 2;
