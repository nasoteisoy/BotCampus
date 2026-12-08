// Forbidden Jungle (fan version) — rules engine. Pure functions on a plain JSON state.
// Every action: act(state, who, action) → { ok, st, ev, err }. Nothing here touches the DOM or network.
// Rule references (R-xx) point to RULES-CHECKLIST.md.

// ---------- static data ----------
export const COLORS = ['blue', 'red', 'yellow', 'grey'];          // ids kept so saved rooms still load. On screen: 0 white square · 1 orange circle · 2 violet star · 3 teal triangle
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];             // side 0 up · 1 right · 2 down · 3 left
export const ROLES = {
  navigator: { hp: 3, color: '#f2c230', label: 'Guide' },
  explorer: { hp: 3, color: '#3fbf5a', label: 'Ranger' },
  healer: { hp: 3, color: '#f07a2a', label: 'Mender' },
  spelunker: { hp: 3, color: '#2b2b33', label: 'Digger' },
  biologist: { hp: 2, color: '#2f6fe0', label: 'Hunter' },
  chemist: { hp: 0, color: '#f2f2f2', label: 'Brewer' },          // R-62 immune to stings, no health meter
};
export const DIFFS = ['Novice', 'Normal', 'Elite', 'Legendary'];
// R-40 danger meter: cards per turn at each tick, top = burst (lose). Ticks 0-3 = Novice/Normal/Elite/Legendary start.
// Read off the rulebook's meter picture: 3 ticks of 2, 5 of 3, 5 of 4, 4 of 5, then the burst (see GAP-1).
export const LADDER = [2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 5, 5, 5, 5, 'burst'];
export const SUPPLY = { eggs: 20, hatch: 15, adults: 12, webs: 24 };  // R-03

// 24 tiles. n = printed number (Collapse removes lowest explored), gear = equipment symbols.
// kind: machine/feature on the explored side. Crystal tiles: crystal 'lit' (illuminated) or 'broken'.
const T = (n, name, o = {}) => ({ n, name, machine: null, nest: false, tunnel: false, crystal: null, gear: 0, electrifier: false, workshop: false, landing: false, ...o });
export const TILE_DEFS = [
  T(1, 'Crash Site', { landing: true }),
  T(2, 'Blaster', { machine: 'destruct', tunnel: true }),
  T(3, 'Blaster', { machine: 'destruct' }),
  T(4, 'Herder', { machine: 'compel', gear: 1 }),
  T(5, 'Herder', { machine: 'compel', tunnel: true, gear: 1 }),
  T(6, 'Slider', { machine: 'config', nest: true }),
  T(7, 'Slider', { machine: 'config' }),
  T(8, 'Skygate', { machine: 'portal', nest: true }),
  T(9, 'Skygate', { machine: 'portal', nest: true }),
  T(10, 'Slider', { machine: 'config' }),
  T(11, 'Herder', { machine: 'compel', gear: 1 }),
  T(12, 'Slider', { machine: 'config' }),
  T(13, 'Skygate', { machine: 'portal', tunnel: true }),
  T(14, 'Skygate', { machine: 'portal' }),
  T(15, 'Gear Shed', { workshop: true, gear: 2 }),
  T(16, 'Zapper', { electrifier: true, gear: 1 }),
  T(17, 'Dead Gem', { crystal: 'broken', gear: 1 }),
  T(18, 'Den', { nest: true, gear: 1 }),
  T(19, 'Dead Gem', { crystal: 'broken', tunnel: true, gear: 1 }),
  T(20, 'Burrow', { tunnel: true, gear: 1 }),
  T(21, 'Glow Gem', { crystal: 'lit', nest: true }),
  T(22, 'Glow Gem', { crystal: 'lit', tunnel: true }),
  T(23, 'Glow Gem', { crystal: 'lit', nest: true }),
  T(24, 'Glow Gem', { crystal: 'lit' }),
];
export const DEF = Object.fromEntries(TILE_DEFS.map((d) => [d.n, d]));
// Each face prints the 4 color symbols around its edges. faces[n] = [unexploredSides, exploredSides] (color index per side).
const PERMS = [[0, 1, 2, 3], [0, 2, 1, 3], [1, 0, 3, 2], [1, 3, 0, 2], [2, 0, 3, 1], [2, 3, 1, 0], [3, 1, 2, 0], [3, 2, 0, 1], [0, 3, 2, 1], [1, 2, 3, 0], [2, 1, 0, 3], [3, 0, 1, 2]];
export const FACES = Object.fromEntries(TILE_DEFS.map((d) => [d.n, [PERMS[(d.n * 5) % 12], PERMS[(d.n * 7 + 3) % 12]]]));

// Basic set-up (R-10): rows top→bottom. 'C' = crystal slot, 'J' = jungle slot, 'L' = Crash Site, '.' = empty.
export const LAYOUT = [
  '...J...',
  '..CJC..',
  '.JJJJJ.',
  'JCJ.JCJ',
  '.JJJJJ.',
  '..CJC..',
  '...L...',
];
// R-11 starting creatures [x, y, kind]
export const START_PIECES = [[3, 0, 'eggs'], [3, 1, 'adults'], [1, 2, 'eggs'], [2, 2, 'adults'], [3, 2, 'hatch'], [4, 2, 'adults'], [5, 2, 'eggs'], [2, 3, 'hatch'], [4, 3, 'hatch']];

// Jungle deck (R-41..R-52): 17 cards.
export const THREAT_CARDS = [
  ...COLORS.map((c) => ({ id: 'move-' + c, kind: 'move', color: COLORS.indexOf(c) })),
  ...COLORS.map((c) => ({ id: 'web-' + c, kind: 'web', color: COLORS.indexOf(c) })),
  { id: 'spawn', kind: 'spawn' }, { id: 'hatch', kind: 'hatch' }, { id: 'grow', kind: 'grow' },
  { id: 'eggs', kind: 'eggs' }, { id: 'hatchemerge', kind: 'hatchemerge' }, { id: 'adultemerge', kind: 'adultemerge' },
  { id: 'collapse', kind: 'collapse' }, { id: 'rise', kind: 'rise' }, { id: 'riseshuffle', kind: 'riseshuffle' },
];
export const TCARD = Object.fromEntries(THREAT_CARDS.map((c) => [c.id, c]));
// Equipment deck: 13 cards (R-30). Card faces are not in the rulebook — see checklist GAP-3.
export const EQUIP_KINDS = {
  jet: { label: 'Wing Pack', n: 5 },        // move to any tile, may bring 1 adventurer from your tile
  throttle: { label: 'Hourglass', n: 4 }, // +3 actions on your turn
  boom: { label: 'Boom Charge', n: 4 },     // remove an adjacent tile and everything on it (no adventurers)
};

// ---------- rng ----------
export function rng(st) { // mulberry32 stored in state so replays are exact
  let t = (st.seed = (st.seed + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(st, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng(st) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------- setup ----------
// Map shapes (tile-free prototype). Diamond = the rulebook's basic layout (R-10). Line, Triangle and Cross are our own variants
// (the rulebook only says other spaceport layouts exist). Every shape: 24 tiles = Landing + 6 crystal slots (C) + 17 jungle slots (J).
export const SHAPES = {
  diamond: { label: 'Diamond', rows: LAYOUT },
  line: { label: 'Line', rows: ['JCJJCJJC', 'JJJJJJJC', 'CJJLJCJJ'] },
  triangle: { label: 'Triangle', rows: ['....JCJ....', '...CJCJC...', '..JJJJJJJ..', '.CJJJLJJJC.'] },
  cross: { label: 'Cross', rows: ['...C...', '..JCJ..', '.JJCJJ.', 'CJJLJJC', '.JJJJJ.', '..JCJ..'] },
};
// starting aliens for the new shapes: same counts as the basic set-up (3 eggs, 3 adults, 3 hatchlings), on jungle slots away from the Landing
const SHAPE_PIECES = {
  line: [[0, 0, 'eggs'], [6, 0, 'adults'], [5, 0, 'eggs'], [0, 1, 'adults'], [6, 1, 'hatch'], [7, 2, 'adults'], [2, 0, 'eggs'], [1, 1, 'hatch'], [5, 1, 'hatch']],
  triangle: [[4, 0, 'eggs'], [6, 0, 'adults'], [2, 2, 'eggs'], [8, 2, 'adults'], [4, 1, 'hatch'], [6, 1, 'adults'], [3, 2, 'eggs'], [7, 2, 'hatch'], [2, 3, 'hatch']],
  cross: [[2, 1, 'eggs'], [4, 1, 'adults'], [1, 2, 'eggs'], [5, 2, 'adults'], [1, 4, 'hatch'], [5, 4, 'adults'], [2, 5, 'eggs'], [4, 5, 'hatch'], [2, 2, 'hatch']],
};
export function newGame({ seed, diff = 0, roles = null, first = 'p1', solo = false, shape = 'diamond' }) {
  if (!SHAPES[shape]) shape = 'diamond';
  const st = { seed: seed >>> 0, shape, v: 1, diff, rate: diff, turn: first, acts: 4, phase: 'act', tiles: {}, webs: {}, heroes: {},
    threat: { draw: [], disc: [], cur: [], left: 0 }, eqDeck: [], eqUsed: [], pending: null, over: null, solo, turnNo: 1, ev: [], evId: 0, log: [] };
  const crystals = shuffle(st, TILE_DEFS.filter((d) => d.crystal).map((d) => d.n));       // R-10 crystal tiles in crystal slots
  const jungle = shuffle(st, TILE_DEFS.filter((d) => !d.crystal && !d.landing).map((d) => d.n));
  SHAPES[shape].rows.forEach((row, y) => [...row].forEach((ch, x) => {
    let n = null;
    if (ch === 'C') n = crystals.pop(); else if (ch === 'J') n = jungle.pop(); else if (ch === 'L') n = 1;
    if (n) st.tiles[n] = { n, x, y, exp: n === 1, rot: n === 1 ? 0 : Math.floor(rng(st) * 4), eggs: 0, hatch: 0, adults: 0 }; // R-12 random orientation
  }));
  for (const [x, y, k] of (SHAPE_PIECES[shape] || START_PIECES)) { const t = tileAt(st, x, y); if (t) t[k] += 1; }
  st.threat.draw = shuffle(st, THREAT_CARDS.map((c) => c.id));
  for (const [k, d] of Object.entries(EQUIP_KINDS)) for (let i = 0; i < d.n; i++) st.eqDeck.push(k + i);
  shuffle(st, st.eqDeck);
  const pick = roles || shuffle(st, Object.keys(ROLES)).slice(0, 2);                       // R-20 random adventurers
  ['p1', 'p2'].forEach((p, i) => { st.heroes[p] = { role: pick[i], at: 1, hp: ROLES[pick[i]].hp, eq: [] }; });
  return st;
}

// ---------- board queries ----------
export const tileAt = (st, x, y) => Object.values(st.tiles).find((t) => t.x === x && t.y === y) || null;
export const def = (t) => DEF[t.n];
export const tunnelTiles = (st) => Object.values(st.tiles).filter((t) => t.exp && def(t).tunnel).map((t) => t.n);
export function neighbor(st, n, side) { const t = st.tiles[n]; return tileAt(st, t.x + DIRS[side][0], t.y + DIRS[side][1]); }
export function neighbors(st, n) { return [0, 1, 2, 3].map((s) => neighbor(st, n, s)).filter(Boolean); }
export const edgeKey = (a, b) => (a < b ? a + '~' + b : b + '~' + a);
export const webCount = (st, a, b) => st.webs[edgeKey(a, b)] || 0;
export function tileWebs(st, n) { return Object.entries(st.webs).filter(([k, v]) => v > 0 && k.split('~').map(Number).includes(n)); }
export function tileWebTotal(st, n) { return tileWebs(st, n).reduce((s, [, v]) => s + v, 0); }
// color symbol on a side, honoring which face is up and its rotation
export function sideColor(st, n, side) { const t = st.tiles[n]; const face = FACES[n][t.exp ? 1 : 0]; const r = t.exp ? 0 : t.rot; return face[(side - r + 4) % 4]; }
export function sideOf(st, n, color) { for (let s = 0; s < 4; s++) if (sideColor(st, n, s) === color) return s; return -1; }
export function onBoard(st, kind) { return Object.values(st.tiles).reduce((s, t) => s + t[kind], 0); }
export function supplyLeft(st, kind) { return kind === 'webs' ? SUPPLY.webs - Object.values(st.webs).reduce((s, v) => s + v, 0) : SUPPLY[kind] - onBoard(st, kind); }
export const heroesOn = (st, n) => Object.entries(st.heroes).filter(([, h]) => h.at === n).map(([p]) => p);
export const maxHp = (h) => ROLES[h.role].hp;
export const threatRate = (st) => LADDER[st.rate];
export const other = (p) => (p === 'p1' ? 'p2' : 'p1');
export function machineOf(st, n) { const t = st.tiles[n]; return t && t.exp ? def(t).machine : null; }

// ---------- movement (R-21..R-24, R-60..R-63) ----------
// One step from tile `from` for adventurer `p`. nav=true when the Navigator is moving them.
export function steps(st, p, from, nav = false) {
  const out = new Set();
  for (let s = 0; s < 4; s++) { const nb = neighbor(st, from, s); if (nb && webCount(st, from, nb.n) === 0) out.add(nb.n); } // R-21 no diagonals, no webs, no gaps
  const ft = st.tiles[from];
  if (ft.exp && def(ft).tunnel) {
    for (const n of tunnelTiles(st)) if (n !== from) out.add(n);                       // R-22 tunnel to tunnel
    if (st.heroes[p].role === 'spelunker') for (const t of Object.values(st.tiles)) if (t.n !== from && (!nav || t.exp)) out.add(t.n); // R-63
  }
  return [...out];
}
// all tiles reachable in exactly 1..k steps (for Explorer double move / Navigator)
export function reach(st, p, from, k, nav = false) {
  const dist = { [from]: 0 }, q = [from];
  while (q.length) { const c = q.shift(); if (dist[c] >= k) continue; for (const n of steps(st, p, c, nav)) if (dist[n] === undefined) { dist[n] = dist[c] + 1; q.push(n); } }
  delete dist[from]; return Object.keys(dist).map(Number);
}
export function moveTargets(st, p) { const h = st.heroes[p]; return h.role === 'explorer' ? reach(st, p, h.at, 2) : steps(st, p, h.at); }

// ---------- events / loss ----------
function ev(st, e) { st.ev.push(e); }
function lose(st, why) { if (!st.over) { st.over = { win: false, why }; st.phase = 'over'; ev(st, { t: 'lose', why }); } }
function add(st, n, kind, k) { // R-53 overrun if the supply runs dry
  if (k <= 0 || st.over) return true;
  if (supplyLeft(st, kind) < k) { lose(st, 'overrun'); return false; }
  st.tiles[n][kind] += k; return true;
}
function addWeb(st, a, b, k) { if (supplyLeft(st, 'webs') < k) { lose(st, 'overrun'); return false; } st.webs[edgeKey(a, b)] = webCount(st, a, b) + k; return true; }
function clearTileWebs(st, n) { for (const [k] of tileWebs(st, n)) delete st.webs[k]; }
function zap(st, n) { const t = st.tiles[n]; if (def(t).electrifier && t.exp && (t.adults || t.hatch)) { ev(st, { t: 'zap', n, a: t.adults, h: t.hatch }); t.adults = 0; t.hatch = 0; } } // R-35
function checkMarooned(st) { // R-55
  const tiles = Object.values(st.tiles);
  const lit = tiles.filter((t) => def(t).crystal === 'lit').length;
  const portals = tiles.filter((t) => def(t).machine === 'portal').length;
  if (lit < 4 || portals === 0) lose(st, 'marooned');
}
function removeTile(st, n, why) {
  const t = st.tiles[n]; clearTileWebs(st, n);
  ev(st, { t: 'gone', n, why, x: t.x, y: t.y, name: def(t).name, lit: def(t).crystal === 'lit' && !t.exp });
  delete st.tiles[n]; checkMarooned(st);
}

// ---------- player actions ----------
// action: {a:'move', to, bring?} | {a:'remove', what:'adults'|'hatch'|'eggs'|'web', edge?} | {a:'explore'}
//  | {a:'config', tile, dir, dist} | {a:'compel', from, to} | {a:'destruct', tile} | {a:'portal'}
//  | {a:'heal', target} | {a:'clearbugs'} | {a:'clearwebs'} | {a:'nav', target, to, bring?}
//  | free: {a:'pass', card, to} | {a:'jet', card, to, bring?} | {a:'throttle', card} | {a:'boom', card, tile}
//  | {a:'end'} | pending: {a:'flee', to} | {a:'fleejet', card, to}
const COST = { move: 1, remove: 1, explore: 1, config: 1, compel: 1, destruct: 1, portal: 1, heal: 1, clearbugs: 1, clearwebs: 1, nav: 1 };

export function act(st0, who, A) {
  const st = clone(st0); st.ev = [];
  const fail = (err) => ({ ok: false, err, st: st0, ev: [] });
  if (st.over) return fail('Game over');
  const me = st.heroes[who]; if (!me) return fail('Not a player');
  const free = ['pass', 'jet', 'throttle', 'boom'].includes(A.a);
  if (st.phase === 'pending') {
    const pd = st.pending;
    if (A.a === 'flee' || A.a === 'fleejet') return resolvePending(st, who, A, fail);
    if (!(free && A.a === 'pass')) return fail('Waiting for ' + (pd ? 'a choice' : '...'));
  }
  if (st.phase === 'threat' && !(A.a === 'pass')) return fail('The jungle is moving');
  if (!free && st.turn !== who) return fail('Not your turn');
  if (COST[A.a] && st.acts < 1) return fail('No actions left');
  const at = me.at, tile = st.tiles[at];
  switch (A.a) {
    case 'move': {
      let ok;
      if (me.role === 'explorer') ok = reach(st, who, at, 2).includes(A.to); else ok = steps(st, who, at).includes(A.to); // R-61
      if (!ok) return fail('Can\'t move there');
      if (A.bring) { // R-62 Healer brings one adventurer from the same tile
        if (me.role !== 'healer') return fail('Only the Mender brings others');
        if (st.heroes[A.bring]?.at !== at || A.bring === who) return fail('They are not on your tile');
        st.heroes[A.bring].at = A.to;
      }
      me.at = A.to; ev(st, { t: 'move', who, from: at, to: A.to, bring: A.bring || null }); break;
    }
    case 'remove': { // R-23
      if (A.what === 'web') {
        const k = A.edge; if (!k || !st.webs[k] || !k.split('~').map(Number).includes(at)) return fail('No web there');
        st.webs[k] -= 1; if (!st.webs[k]) delete st.webs[k];
      } else {
        if (!['adults', 'hatch', 'eggs'].includes(A.what) || tile[A.what] < 1) return fail('Nothing to remove');
        tile[A.what] -= 1;
      }
      ev(st, { t: 'remove', who, n: at, what: A.what, edge: A.edge || null }); break;
    }
    case 'explore': { // R-24
      if (tile.exp) return fail('Already explored');
      if (tile.adults || tile.hatch || tile.eggs || tileWebTotal(st, at)) return fail('Clear the tile first');
      tile.exp = true; tile.rot = 0;
      const got = [];
      for (let i = 0; i < def(tile).gear; i++) if (st.eqDeck.length) { const c = st.eqDeck.pop(); me.eq.push(c); got.push(c); } // R-30/31
      ev(st, { t: 'explore', who, n: at, name: def(tile).name, got }); break;
    }
    case 'config': { // R-32
      if (machineOf(st, at) !== 'config') return fail('No Slider here');
      const r = slideCheck(st, A.tile, A.dir, A.dist); if (r) return fail(r);
      const t = st.tiles[A.tile]; clearTileWebs(st, A.tile);
      const from = [t.x, t.y]; t.x += DIRS[A.dir][0] * A.dist; t.y += DIRS[A.dir][1] * A.dist;
      ev(st, { t: 'slide', who, n: A.tile, from, to: [t.x, t.y] }); break;
    }
    case 'compel': { // R-33
      if (machineOf(st, at) !== 'compel') return fail('No Herder here');
      const src = st.tiles[A.from], dst = st.tiles[A.to];
      if (!src || !dst || A.from === A.to) return fail('Pick two tiles');
      if (!src.adults && !src.hatch) return fail('No aliens to move');
      const adj = neighbors(st, A.from).some((x) => x.n === A.to);
      const tun = src.exp && def(src).tunnel && dst.exp && def(dst).tunnel;
      if (!adj && !tun) return fail('Must be next to it (or burrow to burrow)');
      dst.adults += src.adults; dst.hatch += src.hatch; ev(st, { t: 'herd', who, from: A.from, to: A.to, a: src.adults, h: src.hatch });
      src.adults = 0; src.hatch = 0; zap(st, A.to); break;
    }
    case 'destruct': { // R-34
      if (machineOf(st, at) !== 'destruct') return fail('No Blaster here');
      if (!st.tiles[A.tile]) return fail('Pick a tile');
      if (heroesOn(st, A.tile).length) return fail('Heroes are on it');
      removeTile(st, A.tile, 'destruct'); break;
    }
    case 'portal': { // R-36 / R-70
      if (machineOf(st, at) !== 'portal') return fail('No skygate here');
      const miss = portalMissing(st, at); if (miss.length) return fail(miss.join(' · '));
      st.acts -= 1; st.over = { win: true, why: 'portal' }; st.phase = 'over'; ev(st, { t: 'win', n: at });
      return { ok: true, st, ev: st.ev };
    }
    case 'heal': { // R-62
      if (me.role !== 'healer') return fail('Only the Mender heals');
      const h = st.heroes[A.target]; if (!h || h.at !== at) return fail('Must share your tile');
      if (!maxHp(h)) return fail('The Brewer has no health to heal');
      if (h.hp >= maxHp(h)) return fail('Already full');
      h.hp = maxHp(h); ev(st, { t: 'heal', who, target: A.target }); break;
    }
    case 'clearbugs': { // R-64
      if (me.role !== 'biologist') return fail('Only the Hunter can sweep');
      if (!tile.adults && !tile.hatch) return fail('No hatchlings or adults here');
      ev(st, { t: 'clearbugs', who, n: at, a: tile.adults, h: tile.hatch }); tile.adults = 0; tile.hatch = 0; break;
    }
    case 'clearwebs': { // R-65
      if (me.role !== 'chemist') return fail('Only the Brewer can unweb');
      if (!tileWebTotal(st, at)) return fail('No webs here');
      ev(st, { t: 'clearwebs', who, n: at, k: tileWebTotal(st, at) }); clearTileWebs(st, at); break;
    }
    case 'nav': { // R-60
      if (me.role !== 'navigator') return fail('Only the Guide can send');
      const tg = st.heroes[A.target]; if (!tg || A.target === who) return fail('Pick the other hero');
      const k = tg.role === 'explorer' ? 4 : 2;
      if (!reach(st, A.target, tg.at, k, true).includes(A.to)) return fail('Too far');
      const from = tg.at;
      if (A.bring) {
        if (tg.role !== 'healer') return fail('Only a Mender can bring someone');
        if (st.heroes[A.bring]?.at !== from || A.bring === A.target) return fail('Not on the Mender\'s tile');
        st.heroes[A.bring].at = A.to;
      }
      tg.at = A.to; ev(st, { t: 'move', who: A.target, from, to: A.to, bring: A.bring || null, by: who }); break;
    }
    case 'pass': { // R-37 free, same tile, any time
      const to = st.heroes[A.to]; if (!to || A.to === who) return fail('Pick a teammate');
      if (to.at !== me.at) return fail('Must share a tile');
      const i = me.eq.indexOf(A.card); if (i < 0) return fail('Not your card');
      me.eq.splice(i, 1); to.eq.push(A.card); ev(st, { t: 'pass', who, to: A.to, card: A.card }); break;
    }
    case 'jet': case 'throttle': case 'boom': {
      const i = me.eq.indexOf(A.card); if (i < 0 || !A.card.startsWith(A.a)) return fail('Not your card');
      if (st.phase !== 'act') return fail('Not now');
      if (A.a === 'throttle') { if (st.turn !== who) return fail('Use it on your turn'); st.acts += 3; }
      if (A.a === 'jet') {
        if (!st.tiles[A.to] || A.to === me.at) return fail('Pick a tile');
        if (A.bring) { if (st.heroes[A.bring]?.at !== me.at || A.bring === who) return fail('Not on your tile'); st.heroes[A.bring].at = A.to; }
        ev(st, { t: 'move', who, from: me.at, to: A.to, bring: A.bring || null, jet: true }); me.at = A.to;
      }
      if (A.a === 'boom') {
        if (!neighbors(st, me.at).some((x) => x.n === A.tile)) return fail('Must be next to you');
        if (heroesOn(st, A.tile).length) return fail('Heroes are on it');
        removeTile(st, A.tile, 'boom');
      }
      me.eq.splice(i, 1); st.eqUsed.push(A.card); ev(st, { t: 'equip', who, card: A.card }); break;
    }
    case 'end': {
      if (st.turn !== who) return fail('Not your turn');
      st.phase = 'threat'; st.threat.left = threatRate(st); st.threat.cur = []; ev(st, { t: 'threatstart', k: st.threat.left });
      return { ok: true, st, ev: st.ev };
    }
    default: return fail('Unknown action');
  }
  if (COST[A.a]) st.acts -= 1;
  return { ok: true, st, ev: st.ev };
}

export function portalMissing(st, n) {
  const miss = [];
  for (let s = 0; s < 4; s++) { const nb = neighbor(st, n, s); if (!nb || !nb.exp || def(nb).crystal !== 'lit') { miss.push('Crystal missing'); break; } }
  const t = st.tiles[n]; if (t.adults || t.hatch || t.eggs) miss.push('Aliens on portal');
  if (Object.values(st.heroes).some((h) => h.at !== n)) miss.push('Everyone must be here');
  return miss;
}
export function litAround(st, n) { let k = 0; for (let s = 0; s < 4; s++) { const nb = neighbor(st, n, s); if (nb && nb.exp && def(nb).crystal === 'lit') k++; } return k; }

// R-32 slide: 1+ spaces in one direction through empty spaces; must end next to at least one other tile.
export function slideCheck(st, n, dir, dist) {
  const t = st.tiles[n]; if (!t) return 'Pick a tile';
  if (!(dist >= 1) || !(dir >= 0 && dir < 4)) return 'Pick a direction';
  for (let i = 1; i <= dist; i++) if (tileAt(st, t.x + DIRS[dir][0] * i, t.y + DIRS[dir][1] * i)) return 'Blocked';
  const fx = t.x + DIRS[dir][0] * dist, fy = t.y + DIRS[dir][1] * dist;
  const touching = DIRS.some(([dx, dy]) => { const o = tileAt(st, fx + dx, fy + dy); return o && o.n !== n; });
  return touching ? null : 'Must end next to a tile';
}
export function slideOptions(st, n) {
  const out = []; const t = st.tiles[n]; if (!t) return out;
  for (let d = 0; d < 4; d++) for (let k = 1; k < 12; k++) {
    if (tileAt(st, t.x + DIRS[d][0] * k, t.y + DIRS[d][1] * k)) break;
    if (!slideCheck(st, n, d, k)) out.push({ dir: d, dist: k, x: t.x + DIRS[d][0] * k, y: t.y + DIRS[d][1] * k });
  }
  return out;
}

// ---------- threat phase (R-40..R-54) ----------
// Draws and applies ONE card. Caller loops while st.phase === 'threat'.
export function threatStep(st0) {
  const st = clone(st0); st.ev = [];
  if (st.phase !== 'threat' || st.over) return { st, ev: [] };
  if (st.threat.left <= 0) return endThreat(st);
  if (!st.threat.draw.length) { // R-54 deck runs out: shuffle discards + cards drawn this turn
    st.threat.draw = shuffle(st, [...st.threat.disc, ...st.threat.cur]); st.threat.disc = []; st.threat.cur = []; ev(st, { t: 'reshuffle' });
  }
  const id = st.threat.draw.shift(); st.threat.cur.push(id); st.threat.left -= 1;
  const c = TCARD[id]; ev(st, { t: 'card', id });
  applyThreat(st, c);
  if (!st.over && st.phase === 'threat' && st.threat.left <= 0) return endThreat(st);
  return { st, ev: st.ev };
}
function endThreat(st) {
  st.threat.disc.push(...st.threat.cur); st.threat.cur = [];
  st.turn = other(st.turn); st.acts = 4; st.phase = 'act'; st.turnNo += 1; ev(st, { t: 'turn', who: st.turn });
  return { st, ev: st.ev };
}
const tilesWith = (st, k) => Object.values(st.tiles).filter((t) => t[k] > 0);
function applyThreat(st, c) {
  switch (c.kind) {
    case 'move': { // R-41 everyone moves at once by each tile's own symbol; webs don't stop them; no gaps
      const moves = [];
      for (const t of Object.values(st.tiles)) {
        if (!t.adults && !t.hatch) continue;
        const nb = neighbor(st, t.n, sideOf(st, t.n, c.color));
        if (nb) moves.push([t.n, nb.n, t.adults, t.hatch]);
      }
      for (const [f, , a, h] of moves) { st.tiles[f].adults -= a; st.tiles[f].hatch -= h; }
      for (const [f, to, a, h] of moves) { st.tiles[to].adults += a; st.tiles[to].hatch += h; ev(st, { t: 'crawl', from: f, to, a, h }); }
      for (const [, to] of moves) zap(st, to);
      for (const [p, h] of Object.entries(st.heroes)) { // R-42 every adult stings every adventurer on its tile
        const k = st.tiles[h.at]?.adults || 0; if (!k) continue;
        if (h.role === 'chemist') { ev(st, { t: 'immune', who: p, n: h.at, k }); continue; }
        h.hp = Math.max(0, h.hp - k); ev(st, { t: 'sting', who: p, n: h.at, k, hp: h.hp });
        if (h.hp <= 0) lose(st, 'poisoned');                                                   // R-56
      }
      break;
    }
    case 'web': { // R-43
      for (const t of tilesWith(st, 'adults')) {
        const nb = neighbor(st, t.n, sideOf(st, t.n, c.color)); if (!nb) continue;
        if (!addWeb(st, t.n, nb.n, t.adults)) return;
        ev(st, { t: 'web', a: t.n, b: nb.n, k: t.adults });
      }
      break;
    }
    case 'spawn': { const need = tilesWith(st, 'adults'); for (const t of need) { if (!add(st, t.n, 'eggs', t.adults)) return; ev(st, { t: 'spawn', n: t.n, k: t.adults }); } break; } // R-44
    case 'hatch': { // R-45
      const total = onBoard(st, 'eggs'); if (total > SUPPLY.hatch - onBoard(st, 'hatch')) { lose(st, 'overrun'); return; }
      for (const t of tilesWith(st, 'eggs')) { ev(st, { t: 'hatch', n: t.n, k: t.eggs }); t.hatch += t.eggs; t.eggs = 0; } break;
    }
    case 'grow': { // R-46
      const total = onBoard(st, 'hatch'); if (total > SUPPLY.adults - onBoard(st, 'adults')) { lose(st, 'overrun'); return; }
      for (const t of tilesWith(st, 'hatch')) { ev(st, { t: 'grow', n: t.n, k: t.hatch }); t.adults += t.hatch; t.hatch = 0; } break;
    }
    case 'eggs': for (const t of Object.values(st.tiles)) if (t.exp && def(t).nest) { if (!add(st, t.n, 'eggs', 1)) return; ev(st, { t: 'spawn', n: t.n, k: 1, nest: true }); } break; // R-47
    case 'hatchemerge': for (const t of Object.values(st.tiles)) if (t.exp && def(t).tunnel) { if (!add(st, t.n, 'hatch', 1)) return; ev(st, { t: 'emerge', n: t.n, kind: 'hatch' }); } break; // R-48
    case 'adultemerge': for (const t of Object.values(st.tiles)) if (t.exp && def(t).machine === 'portal') { if (!add(st, t.n, 'adults', 1)) return; ev(st, { t: 'emerge', n: t.n, kind: 'adults' }); } break; // R-49 no sting
    case 'collapse': { // R-50
      const ex = Object.values(st.tiles).filter((t) => t.exp).sort((a, b) => a.n - b.n)[0];
      if (!ex) { ev(st, { t: 'nocollapse' }); break; }
      const who = heroesOn(st, ex.n); const nbs = neighbors(st, ex.n).map((t) => t.n);
      const pos = [ex.x, ex.y];
      if (who.length) {
        st.pending = { type: 'flee', tile: ex.n, who, opts: nbs }; st.phase = 'pending';
        ev(st, { t: 'collapsing', n: ex.n, who });
        if (!nbs.length && !who.some((p) => st.heroes[p].eq.some((c) => c.startsWith('jet')))) { st.pending = null; st.phase = 'threat'; removeTile(st, ex.n, 'collapse'); lose(st, 'sinkhole'); } // R-57
        return;
      }
      removeTile(st, ex.n, 'collapse'); ev(st, { t: 'collapsed', pos });
      break;
    }
    case 'rise': rise(st); break;                                                                // R-51
    case 'riseshuffle': { // R-52
      rise(st); if (st.over) return;
      const pile = shuffle(st, [...st.threat.disc, ...st.threat.cur]); st.threat.disc = []; st.threat.cur = [];
      st.threat.draw.push(...pile); ev(st, { t: 'shuffleunder', k: pile.length }); break;
    }
  }
}
function rise(st) { st.rate = Math.min(LADDER.length - 1, st.rate + 1); ev(st, { t: 'rise', rate: st.rate }); if (LADDER[st.rate] === 'burst') lose(st, 'burst'); } // R-58

// Collapse: each adventurer on the falling tile picks an adjacent tile (or plays a Jet Pack when none).
function resolvePending(st, who, A, fail) {
  const pd = st.pending; if (!pd || pd.type !== 'flee') return fail('Nothing to choose');
  const mover = st.solo ? pd.who[0] : who;
  if (!pd.who.includes(mover)) return fail('Not your choice');
  const h = st.heroes[mover];
  if (A.a === 'flee') { if (!pd.opts.includes(A.to)) return fail('Pick a tile next to you'); h.at = A.to; ev(st, { t: 'move', who: mover, from: pd.tile, to: A.to }); pd.who = pd.who.filter((p) => p !== mover); }
  else {
    if (pd.opts.length) return fail('Step to a tile next to you');
    const holder = pd.who.find((p) => st.heroes[p].eq.includes(A.card)); if (!holder || !A.card.startsWith('jet')) return fail('Need the Wings');
    if (!st.tiles[A.to] || A.to === pd.tile) return fail('Pick a tile');
    const hh = st.heroes[holder]; hh.eq.splice(hh.eq.indexOf(A.card), 1); st.eqUsed.push(A.card);
    const riders = pd.who.slice(0, 2); // a Jet Pack carries the holder + 1 more
    for (const p of riders) { st.heroes[p].at = A.to; ev(st, { t: 'move', who: p, from: pd.tile, to: A.to, jet: true }); }
    pd.who = pd.who.filter((p) => !riders.includes(p));
  }
  if (!pd.who.length) { const t = st.tiles[pd.tile]; const pos = [t.x, t.y]; st.pending = null; st.phase = 'threat'; removeTile(st, pd.tile, 'collapse'); ev(st, { t: 'collapsed', pos }); }
  return { ok: true, st, ev: st.ev };
}

export const LOSE_TEXT = { overrun: 'Out of pieces', burst: 'Danger maxed', poisoned: 'Poisoned', sinkhole: 'Lost in a sinkhole', marooned: 'Stranded' };
