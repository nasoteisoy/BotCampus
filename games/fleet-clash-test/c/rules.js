// Fleet Clash C — "Clash": pure rules. Both players plan at the same time, then reveal together.
// 6×6 space each, 3 fighters with 2 hull points. Each round: move every ship 1 square (or stay),
// pick 1 target per ship alive. Moves happen first, then all shots land at once.
// A ship hit this round has its engine knocked out next round (cannot move).
export const N = 6, HP = 2, SHOTS = 3;
export const FLEET = [
  { id: 'lead', role: 'heavy' },
  { id: 'wingA', role: 'fighter' },
  { id: 'wingB', role: 'scout' },
];
export const other = (p) => (p === 'p1' ? 'p2' : 'p1');
export const idx = (x, y) => y * N + x;
export const xy = (i) => [i % N, Math.floor(i / N)];
export const DIRS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];

export function randomFleet(rand = Math.random) {
  const used = new Set();
  return FLEET.map((f) => { let c; do c = Math.floor(rand() * N * N); while (used.has(c)); used.add(c); return { id: f.id, at: c, hp: HP, stun: false }; });
}
export function canMoveTo(fleet, ship, to) {
  if (to < 0) return false;
  const [x, y] = xy(ship.at), [a, b] = xy(to);
  if (Math.abs(x - a) + Math.abs(y - b) > 1) return false;
  return !fleet.some((s) => s.id !== ship.id && s.hp > 0 && s.at === to);
}
export const alive = (fleet) => fleet.filter((s) => s.hp > 0);
const cheb = (a, b) => { const [x, y] = xy(a), [p, q] = xy(b); return Math.max(Math.abs(x - p), Math.abs(y - q)); };

// Apply my own moves (Map id→cell) then resolve the foe's shots. Returns { fleet (new), rs }.
// rs.cells: [cell, 2 hit | 1 near | 0 miss]
export function resolveRound(fleet, moves, shots) {
  const next = fleet.map((s) => ({ ...s }));
  for (const s of next) {
    if (s.hp <= 0) continue;
    const to = moves[s.id];
    if (to !== undefined && !s.stun && canMoveTo(next, s, to)) s.at = to;
  }
  next.forEach((s) => { s.stun = false; });
  const cells = [], seen = new Set(), sunk = [];
  for (const c of shots || []) {
    if (seen.has(c)) continue; seen.add(c);
    const s = next.find((t) => t.hp > 0 && t.at === c);
    if (s) { s.hp -= 1; s.stun = true; cells.push([c, 2]); if (s.hp <= 0) sunk.push({ id: s.id, at: s.at }); }
    else cells.push([c, alive(next).some((t) => cheb(t.at, c) <= 1) ? 1 : 0]);
  }
  return { fleet: next, rs: { cells, sunk, left: alive(next).length, dead: alive(next).length === 0 } };
}

export function round(gd, r) { return { pl: gd?.pl?.['r' + r] || {}, rs: gd?.rs?.['r' + r] || {} }; }
export function rounds(gd) { const out = []; for (let r = 0; ; r++) { const x = round(gd, r); if (!x.pl.p1 && !x.pl.p2) break; out.push({ r, ...x }); } return out; }
// shots player p may fire this round = their ships alive (from the foe-reported results)
export function shipsLeft(gd, p, r) { let left = FLEET.length; for (let i = 0; i < r; i++) { const x = round(gd, i).rs[p]; if (x) left = x.left; } return left; }

// Bot: track where the foe was seen (hits/near) and spread shots around it.
export function botPlan(gd, me, fleet, r, rand = Math.random) {
  const foe = other(me), shots = [], n = SHOTS;
  const heat = new Array(N * N).fill(1);
  for (let i = Math.max(0, r - 2); i < r; i++) {
    const res = round(gd, i).rs[foe]; if (!res) continue;
    const age = r - i;
    res.cells.forEach(([c, v]) => {
      if (v === 0) for (let k = 0; k < N * N; k++) if (cheb(k, c) <= 1) heat[k] *= age === 1 ? 0.25 : 0.6;
      if (v >= 1) for (let k = 0; k < N * N; k++) if (cheb(k, c) <= (v === 2 ? 1 : 2)) heat[k] += v === 2 ? 4 / age : 2 / age;
    });
  }
  while (shots.length < n) {
    const tot = heat.reduce((a, b, i) => a + (shots.includes(i) ? 0 : b), 0);
    let pick = rand() * tot, c = 0;
    for (; c < N * N; c++) { if (shots.includes(c)) continue; pick -= heat[c]; if (pick <= 0) break; }
    shots.push(Math.min(c, N * N - 1));
  }
  const moves = {};
  for (const s of alive(fleet)) { if (s.stun) continue; const opts = DIRS.map(([dx, dy]) => { const [x, y] = xy(s.at), a = x + dx, b = y + dy; return a >= 0 && b >= 0 && a < N && b < N ? idx(a, b) : -1; }).filter((c) => c >= 0 && canMoveTo(fleet, s, c)); moves[s.id] = opts[Math.floor(rand() * opts.length)]; }
  return { shots: [...new Set(shots)], moves };
}
