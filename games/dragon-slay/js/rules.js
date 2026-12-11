// rules.js: Wyrm & Wing game rules (a Here to Slay-style party game with dragon types).
// Pure functions over a plain JSON state (no DOM), shared by solo play, online play and the tests.

export const CLASSES = ['wyrm', 'hydra', 'wyvern', 'amph', 'drake', 'lung', 'coatl'];
export const CLASS_INFO = {
  wyrm: { name: 'Wyrm', body: 'No legs and no wings. It burrows.', power: 'Steals cards from hands.' },
  hydra: { name: 'Hydra', body: 'Many heads on one body.', power: 'Draws extra cards.' },
  wyvern: { name: 'Wyvern', body: 'Two legs and two wings.', power: 'Destroys enemy dragons.' },
  amph: { name: 'Amphiptere', body: 'A winged serpent with no legs.', power: 'Steals enemy dragons.' },
  drake: { name: 'Drake', body: 'Four legs and no wings.', power: 'Digs cards out of the discard pile.' },
  lung: { name: 'Lung', body: 'An eastern sky dragon.', power: 'Gives you extra actions.' },
  coatl: { name: 'Coatl', body: 'A feathered serpent.', power: 'Brings dragons back and makes others discard.' },
};
export const HAND_LIMIT = 7;
export const AP_PER_TURN = 3;
export const COST = { draw: 1, play: 1, roll: 1, attack: 2, redraw: 3 };
export const WIN_SLAIN = 3;

// ---------- card definitions ----------
// fx kinds: draw n · stealHand n · destroy · stealHero · dig what · ap n · revive · othersDiscard n
const hero = (key, cls, name, roll, fx, art) => ({ key, type: 'hero', cls, name, roll, fx, art });
const HEROES = [
  hero('h_wyrm1', 'wyrm', 'Gravelgut', 5, { k: 'stealHand', n: 1 }, 'wyrm2'),
  hero('h_wyrm2', 'wyrm', 'Mudcoil', 6, { k: 'stealHand', n: 1 }, 'wyrm'),
  hero('h_wyrm3', 'wyrm', 'Deepjaw', 8, { k: 'stealHand', n: 2 }, 'wyrm3'),
  hero('h_wyrm4', 'wyrm', 'Rootfang', 9, { k: 'stealHand', n: 3 }, 'wyrm4'),
  hero('h_hydra1', 'hydra', 'Tri-Maw', 6, { k: 'draw', n: 2 }, 'hydra2'),
  hero('h_hydra2', 'hydra', 'Snarlheads', 7, { k: 'draw', n: 2 }, 'hydra'),
  hero('h_hydra3', 'hydra', 'Hydrella', 8, { k: 'draw', n: 3 }, 'hydra3'),
  hero('h_hydra4', 'hydra', 'Fivefang', 10, { k: 'draw', n: 4 }, 'hydra4'),
  hero('h_wyvern1', 'wyvern', 'Barbtail', 7, { k: 'destroy' }, 'wyvern2'),
  hero('h_wyvern2', 'wyvern', 'Talonstrike', 8, { k: 'destroy' }, 'wyvern'),
  hero('h_wyvern3', 'wyvern', 'Cliffscreech', 9, { k: 'destroy' }, 'wyvern3'),
  hero('h_wyvern4', 'wyvern', 'Stormtalon', 10, { k: 'destroy' }, 'wyvern4'),
  hero('h_amph1', 'amph', 'Silkscale', 6, { k: 'stealHand', n: 1 }, 'amph2'),
  hero('h_amph2', 'amph', 'Glimmerwing', 8, { k: 'stealHero' }, 'amph'),
  hero('h_amph3', 'amph', 'Coilsong', 9, { k: 'stealHero' }, 'amph3'),
  hero('h_amph4', 'amph', 'Velvetfang', 10, { k: 'stealHero' }, 'amph4'),
  hero('h_drake1', 'drake', 'Brasshorn', 6, { k: 'dig', what: 'mod' }, 'drake'),
  hero('h_drake2', 'drake', 'Ironhide', 6, { k: 'dig', what: 'item' }, 'drake2'),
  hero('h_drake3', 'drake', 'Emberback', 7, { k: 'dig', what: 'magic' }, 'drake3'),
  hero('h_drake4', 'drake', 'Stonetusk', 9, { k: 'dig', what: 'hero' }, 'drake4'),
  hero('h_lung1', 'lung', 'Jadegale', 6, { k: 'ap', n: 2 }, 'lung'),
  hero('h_lung2', 'lung', 'Rainwhisker', 7, { k: 'ap', n: 2 }, 'lung2'),
  hero('h_lung3', 'lung', 'Pearlcloud', 8, { k: 'ap', n: 3 }, 'lung3'),
  hero('h_lung4', 'lung', 'Moonmist', 10, { k: 'ap', n: 4 }, 'lung4'),
  hero('h_coatl1', 'coatl', 'Featherdawn', 6, { k: 'revive' }, 'coatl2'),
  hero('h_coatl2', 'coatl', 'Quetzi', 7, { k: 'othersDiscard', n: 1 }, 'coatl'),
  hero('h_coatl3', 'coatl', 'Sunplume', 8, { k: 'revive' }, 'coatl3'),
  hero('h_coatl4', 'coatl', 'Jadeplume', 9, { k: 'othersDiscard', n: 2 }, 'coatl4'),
];
const LEADERS = [
  ['wyrm', 'Old Queen Coil'], ['hydra', 'King of Heads'], ['wyvern', 'Sky Marshal'], ['amph', 'Prism Queen'],
  ['drake', 'Iron Duke'], ['lung', 'Cloud Emperor'], ['coatl', 'Sun Priest'],
].map(([cls, name]) => ({ key: 'L_' + cls, type: 'leader', cls, name, art: 'L_' + cls }));
const OTHERS = [
  { key: 'i_scale', type: 'item', name: 'Scale Mail', plus: 1, art: 'i_scale', copies: 4 },
  { key: 'i_gem', type: 'item', name: 'Fire Gem', plus: 2, art: 'i_gem', copies: 2 },
  { key: 'g_fire', type: 'magic', name: 'Fire Rain', fx: { k: 'destroy' }, art: 'g_firerain', copies: 2 },
  { key: 'g_gust', type: 'magic', name: 'Wild Gust', fx: { k: 'draw', n: 2 }, art: 'g_gust', copies: 3 },
  { key: 'g_egg', type: 'magic', name: 'Egg of Return', fx: { k: 'revive' }, art: 'g_regrow', copies: 2 },
  { key: 'x_m22', type: 'mod', name: 'Lucky Dice', plus: 2, minus: 2, art: 'x_mod', copies: 6 },
  { key: 'x_m13', type: 'mod', name: 'Sly Dice', plus: 1, minus: 3, art: 'x_sly', copies: 4 },
  { key: 'x_m31', type: 'mod', name: 'Bold Dice', plus: 3, minus: 1, art: 'x_bold', copies: 4 },
  { key: 'x_ch', type: 'challenge', name: 'Challenge', art: 'x_challenge', copies: 7 },
];
// monsters: need = { cls: [classes], any: n heroes }; win on total >= win, penalty on total <= lose
const mon = (key, name, need, win, lose, pen, reward, art) => ({ key, type: 'monster', name, need, win, lose, pen, reward, art });
const MONSTERS = [
  mon('m_troll', 'Bog Troll', { cls: [], any: 2 }, 8, 4, 'discard2', 'drawStart', 'm_troll'),
  mon('m_golem', 'Stone Golem', { cls: ['drake'], any: 1 }, 8, 5, 'sacrifice', 'rollHero', 'm_golem'),
  mon('m_giant', 'Frost Giant', { cls: [], any: 3 }, 9, 6, 'sacrifice', 'ap', 'm_giant'),
  mon('m_kraken', 'Kraken', { cls: ['hydra'], any: 1 }, 8, 4, 'discard2', 'challenge', 'm_kraken'),
  mon('m_lich', 'Lich King', { cls: ['coatl', 'lung'], any: 0 }, 9, 5, 'sacrifice', 'rollHero', 'm_lich'),
  mon('m_manticore', 'Manticore', { cls: ['wyvern'], any: 1 }, 7, 4, 'discard2', 'attack', 'm_manticore'),
  mon('m_basilisk', 'Basilisk', { cls: ['wyrm', 'amph'], any: 0 }, 8, 5, 'sacrifice', 'drawStart', 'm_basilisk'),
  mon('m_knight', 'Black Knight', { cls: ['wyvern', 'drake'], any: 0 }, 9, 5, 'discard2', 'attack', 'm_knight'),
  mon('m_cyclops', 'Cyclops', { cls: ['lung'], any: 1 }, 8, 4, 'discard2', 'drawStart', 'm_cyclops'),
  mon('m_spider', 'Giant Spider', { cls: ['amph'], any: 1 }, 8, 5, 'sacrifice', 'challenge', 'm_spider'),
  mon('m_harpy', 'Harpy Queen', { cls: ['coatl'], any: 1 }, 8, 4, 'discard2', 'rollHero', 'm_harpy'),
  mon('m_wolf', 'Dire Wolf', { cls: ['wyrm'], any: 1 }, 8, 5, 'sacrifice', 'drawStart', 'm_wolf'),
];
export const REWARD_TEXT = {
  drawStart: 'Draw 1 free card at the start of each of your turns.',
  rollHero: 'Your dragons get +1 on their rolls.',
  ap: 'You get 1 extra action every turn.',
  challenge: 'You get +2 when you challenge or are challenged.',
  attack: 'You get +2 when you attack a monster.',
};
export const PENALTY_TEXT = { discard2: 'If you fail badly, you discard 2 cards.', sacrifice: 'If you fail badly, you lose one of your dragons.' };

export const DEFS = {};
for (const d of [...HEROES, ...LEADERS, ...OTHERS, ...MONSTERS]) DEFS[d.key] = d;
export const def = (id) => DEFS[String(id).split('#')[0]];

// ---------- plain-language card text (one sentence + for / against) ----------
const FX_TEXT = {
  draw: (f) => 'Draw ' + f.n + ' cards.',
  stealHand: (f) => 'Take ' + (f.n === 1 ? 'a random card' : f.n + ' random cards') + ' from another player.',
  destroy: () => 'Destroy a dragon in another party.',
  stealHero: () => 'Steal a dragon from another party.',
  dig: (f) => 'Take ' + ({ mod: 'a dice card', item: 'a gear card', magic: 'a magic card', hero: 'a dragon' }[f.what]) + ' back from the discard pile.',
  ap: (f) => 'Get ' + f.n + ' more actions this turn.',
  revive: () => 'Take a dragon back from the discard pile into your hand.',
  othersDiscard: (f) => 'Every other player discards ' + (f.n === 1 ? 'a random card' : f.n + ' random cards') + '.',
};
export const fxText = (f) => FX_TEXT[f.k](f);
export function cardText(d) {
  switch (d.type) {
    case 'hero': return { line: 'A ' + CLASS_INFO[d.cls].name + ' dragon. ' + CLASS_INFO[d.cls].body, good: 'Power: ' + fxText(d.fx), bad: 'Others can destroy or steal it.' };
    case 'leader': return { line: 'Your party leader. It counts as a ' + CLASS_INFO[d.cls].name + '.', good: 'Your ' + CLASS_INFO[d.cls].name + ' dragons get +1 on rolls.', bad: 'It can not fill an "any dragon" spot on a monster.' };
    case 'item': return { line: 'Gear you put on one of your dragons.', good: 'That dragon gets +' + d.plus + ' on its rolls.', bad: 'Lost if that dragon is destroyed.' };
    case 'magic': return { line: 'A one-time spell.', good: fxText(d.fx), bad: 'Can be challenged.' };
    case 'mod': return { line: 'Play it on any roll, even on another turn. It costs no action.', good: 'Add +' + d.plus + ' to a roll you want to win.', bad: 'Or take ' + d.minus + ' away from a roll you want to fail.' };
    case 'challenge': return { line: 'Stop a card another player is playing.', good: 'You both roll. If you tie or win, their card is thrown away.', bad: 'If you lose, their card still works.' };
    case 'monster': return { line: 'Slay it to win. You need ' + needText(d.need) + '.', good: REWARD_TEXT[d.reward], bad: 'Roll ' + d.lose + ' or less and it hurts you. ' + PENALTY_TEXT[d.pen] };
    default: return { line: '', good: '', bad: '' };
  }
}
export function needText(n) {
  const parts = n.cls.map((c) => CLASS_INFO[c].name);
  if (n.any) parts.push(n.any + ' more dragon' + (n.any > 1 ? 's' : ''));
  return parts.join(' + ');
}

// ---------- random numbers kept in the state (same result on every phone) ----------
export function rnd(s) {
  s.seed = (s.seed + 0x6D2B79F5) | 0; let t = s.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const die = (s) => 1 + Math.floor(rnd(s) * 6);
function shuffle(s, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const pickRandom = (s, a) => a.splice(Math.floor(rnd(s) * a.length), 1)[0];

// ---------- setup ----------
export function newGame(players, seed = (Math.random() * 2 ** 31) | 0) {
  const s = { v: 0, seed, turn: 0, turnNo: 1, ap: AP_PER_TURN, players: [], deck: [], discard: [], mdeck: [], monsters: [], stack: null, roll: null, need: null, ev: [], evId: 0, over: null };
  for (const h of HEROES) s.deck.push(h.key + '#0');
  for (const o of OTHERS) for (let i = 0; i < o.copies; i++) s.deck.push(o.key + '#' + i);
  shuffle(s, s.deck);
  s.mdeck = shuffle(s, MONSTERS.map((m) => m.key));
  s.monsters = s.mdeck.splice(0, 3);
  const leaders = shuffle(s, LEADERS.map((l) => l.key));
  players.forEach((p, i) => s.players.push({ seat: p.seat || 'p' + (i + 1), name: p.name || 'Player ' + (i + 1), bot: !!p.bot, leader: leaders[i], party: [], hand: [], slain: [] }));
  for (const p of s.players) drawCards(s, p, 5);
  s.turn = Math.floor(rnd(s) * s.players.length);
  s.ap = apFor(s, s.turn);
  s.need = { k: 'main', p: s.turn };
  event(s, { t: 'turn', p: s.turn, txt: s.players[s.turn].name + "'s turn" });
  return s;
}

// ---------- helpers ----------
export const rewards = (p, r) => p.slain.filter((m) => def(m).reward === r).length;
export const apFor = (s, i) => AP_PER_TURN + rewards(s.players[i], 'ap');
export function classesOf(p) { const c = new Set([def(p.leader).cls]); for (const h of p.party) c.add(def(h.c).cls); return c; }
export function heroBonus(s, i, slot) {
  const p = s.players[i], d = def(slot.c); let b = 0;
  if (def(p.leader).cls === d.cls) b += 1;
  for (const it of slot.items || []) b += def(it).plus;
  return b + rewards(p, 'rollHero');
}
export function findSlot(s, uid) {
  for (let i = 0; i < s.players.length; i++) { const k = s.players[i].party.findIndex((h) => h.c === uid); if (k >= 0) return { pi: i, k, slot: s.players[i].party[k] }; }
  return null;
}
export function canAttack(p, m) {
  const need = def(m).need; let leaderFree = true; const used = new Set();
  for (const c of need.cls) {
    if (leaderFree && def(p.leader).cls === c) { leaderFree = false; continue; }
    const h = p.party.find((x) => !used.has(x.c) && def(x.c).cls === c);
    if (!h) return false; used.add(h.c);
  }
  return p.party.length - used.size >= need.any;
}
export const p2d6 = (t) => { let n = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= t) n++; return n / 36; };
export const rollTotal = (r) => r.d[0] + r.d[1] + r.bonus + r.mods.reduce((a, m) => a + m.v, 0);
const others = (s, i) => s.players.map((_, k) => (i + k) % s.players.length).filter((k) => k !== i);
const hasType = (p, t) => p.hand.some((c) => def(c).type === t);

function event(s, e) { s.evId += 1; s.ev.push({ id: s.evId, ...e }); if (s.ev.length > 40) s.ev.shift(); }
function drawCards(s, p, n) {
  let got = 0;
  for (let i = 0; i < n; i++) {
    if (!s.deck.length) { if (!s.discard.length) break; s.deck = shuffle(s, s.discard); s.discard = []; }
    p.hand.push(s.deck.pop()); got++;
  }
  return got;
}
function discardSlot(s, pi, k) { const [h] = s.players[pi].party.splice(k, 1); s.discard.push(h.c, ...(h.items || [])); return h; }

// What a target-picking effect may hit. Returns [{ p, uid? }].
export function targetsFor(s, i, fx) {
  if (fx.k === 'stealHand') return others(s, i).filter((k) => s.players[k].hand.length).map((k) => ({ p: k }));
  if (fx.k === 'destroy' || fx.k === 'stealHero') return others(s, i).flatMap((k) => s.players[k].party.map((h) => ({ p: k, uid: h.c })));
  return [];
}
const digMatch = (fx) => (c) => (fx.k === 'revive' ? def(c).type === 'hero' : def(c).type === fx.what);

// Can player i play this card from hand right now? (main phase rules only)
export function playable(s, i, c) {
  const d = def(c), p = s.players[i];
  if (s.need?.k !== 'main' || s.need.p !== i || s.ap < COST.play) return false;
  if (d.type === 'hero') return true;
  if (d.type === 'item') return p.party.length > 0;
  if (d.type === 'magic') {
    if (d.fx.k === 'destroy') return targetsFor(s, i, d.fx).length > 0;
    if (d.fx.k === 'revive') return s.discard.some(digMatch(d.fx));
    return true;
  }
  return false;
}
export const canRoll = (s, i, uid) => { const f = findSlot(s, uid); return s.need?.k === 'main' && s.need.p === i && s.ap >= COST.roll && f && f.pi === i && f.slot.used !== s.turnNo; };

// ---------- the one entry point: apply an action, returns the new state ----------
// action: { p, t, ... }  t = draw | redraw | play{c,on} | roll{uid} | attack{m} | end | challenge{c} | mod{c,v} | pass | target{to,uid} | discard{c} | sacrifice{uid}
export function apply(state, a) {
  const s = JSON.parse(JSON.stringify(state));
  const n = s.need;
  if (!n || s.over) throw new Error('game over');
  if (a.p !== n.p) throw new Error('not your decision');
  const me = s.players[a.p];
  const fail = (m) => { throw new Error(m); };
  switch (n.k) {
    case 'main':
      if (a.t === 'draw') { if (s.ap < COST.draw) fail('no actions'); s.ap -= COST.draw; const got = drawCards(s, me, 1); event(s, { t: 'draw', p: a.p, n: got, txt: me.name + ' draws a card' }); return after(s); }
      if (a.t === 'redraw') { if (s.ap < COST.redraw) fail('no actions'); s.ap -= COST.redraw; s.discard.push(...me.hand); me.hand = []; const got = drawCards(s, me, 5); event(s, { t: 'draw', p: a.p, n: got, redraw: true, txt: me.name + ' throws away the hand and draws 5' }); return after(s); }
      if (a.t === 'end') { s.ap = 0; return after(s); }
      if (a.t === 'play') {
        const k = me.hand.indexOf(a.c); if (k < 0 || !playable(s, a.p, a.c)) fail('can not play');
        const d = def(a.c);
        if (d.type === 'item') { const f = findSlot(s, a.on); if (!f || f.pi !== a.p) fail('pick your dragon'); }
        me.hand.splice(k, 1); s.ap -= COST.play; s.stack = { c: a.c, from: a.p, on: a.on || null };
        event(s, { t: 'play', p: a.p, c: a.c, txt: me.name + ' plays ' + d.name });
        const q = others(s, a.p).filter((k2) => hasType(s.players[k2], 'challenge'));
        if (q.length) { s.need = { k: 'challenge', p: q[0], q: q.slice(1) }; return s; }
        return resolvePlay(s);
      }
      if (a.t === 'roll') {
        if (!canRoll(s, a.p, a.uid)) fail('can not roll');
        const f = findSlot(s, a.uid); f.slot.used = s.turnNo; s.ap -= COST.roll;
        s.roll = { kind: 'hero', p: a.p, uid: a.uid, d: [die(s), die(s)], bonus: heroBonus(s, a.p, f.slot), mods: [], need: def(a.uid).roll };
        event(s, { t: 'roll', p: a.p, c: a.uid, d: s.roll.d, bonus: s.roll.bonus, need: s.roll.need, txt: me.name + ' rolls for ' + def(a.uid).name });
        return openMods(s);
      }
      if (a.t === 'attack') {
        const m = s.monsters[a.m]; if (!m || s.ap < COST.attack || !canAttack(me, m)) fail('can not attack');
        s.ap -= COST.attack; const md = def(m);
        s.roll = { kind: 'attack', p: a.p, m, d: [die(s), die(s)], bonus: 2 * rewards(me, 'attack'), mods: [], need: md.win, lose: md.lose };
        event(s, { t: 'roll', p: a.p, c: m, d: s.roll.d, bonus: s.roll.bonus, need: s.roll.need, txt: me.name + ' attacks the ' + md.name });
        return openMods(s);
      }
      return fail('bad action');
    case 'free': {
      const f = findSlot(s, n.uid);
      if (a.t !== 'skip' && a.t !== 'roll') fail('bad action');
      if (a.t === 'skip' || !f || f.pi !== a.p) { s.need = null; return after(s); }
      f.slot.used = s.turnNo;
      s.roll = { kind: 'hero', p: a.p, uid: n.uid, free: true, d: [die(s), die(s)], bonus: heroBonus(s, a.p, f.slot), mods: [], need: def(n.uid).roll };
      event(s, { t: 'roll', p: a.p, c: n.uid, d: s.roll.d, bonus: s.roll.bonus, need: s.roll.need, txt: me.name + ' rolls for ' + def(n.uid).name + ' (free)' });
      return openMods(s);
    }
    case 'challenge': {
      if (a.t === 'pass') { if (n.q.length) { s.need = { k: 'challenge', p: n.q[0], q: n.q.slice(1) }; return s; } return resolvePlay(s); }
      if (a.t !== 'challenge') fail('bad action');
      const k = me.hand.findIndex((c) => def(c).type === 'challenge'); if (k < 0) fail('no challenge card');
      s.discard.push(me.hand.splice(k, 1)[0]);
      const from = s.stack.from, them = s.players[from];
      const mine = die(s) + die(s) + 2 * rewards(me, 'challenge'), theirs = die(s) + die(s) + 2 * rewards(them, 'challenge');
      const won = mine >= theirs;
      event(s, { t: 'challenge', p: a.p, vs: from, c: s.stack.c, a: mine, b: theirs, won, txt: me.name + ' challenges: ' + mine + ' vs ' + theirs + (won ? '. Card stopped!' : '. Card still works.') });
      if (won) { s.discard.push(s.stack.c); s.stack = null; s.need = null; return after(s); }
      return resolvePlay(s);
    }
    case 'mod': {
      if (a.t === 'pass') { if (n.q.length) { s.need = { k: 'mod', p: n.q[0], q: n.q.slice(1) }; return s; } return resolveRoll(s); }
      if (a.t !== 'mod') fail('bad action');
      const k = me.hand.indexOf(a.c); const d = def(a.c);
      if (k < 0 || d.type !== 'mod' || (a.v !== d.plus && a.v !== -d.minus)) fail('bad dice card');
      s.discard.push(me.hand.splice(k, 1)[0]); s.roll.mods.push({ p: a.p, v: a.v, c: a.c });
      event(s, { t: 'mod', p: a.p, v: a.v, txt: me.name + ' plays ' + (a.v > 0 ? '+' : '') + a.v });
      if (!hasType(me, 'mod')) return apply(s, { p: a.p, t: 'pass' });
      return s;
    }
    case 'target': {
      const ok = targetsFor(s, a.p, n.fx).some((x) => x.p === a.to && (x.uid || null) === (a.uid || null)); if (!ok) fail('bad target');
      s.need = null; doFx(s, a.p, n.fx, { p: a.to, uid: a.uid }); return after(s);
    }
    case 'discard': {
      const k = me.hand.indexOf(a.c); if (a.t !== 'discard' || k < 0) fail('pick a card');
      const dc = me.hand.splice(k, 1)[0]; s.discard.push(dc); n.n -= 1;
      event(s, { t: 'discard', p: a.p, c: dc, txt: me.name + ' discards ' + def(dc).name });
      if (n.n > 0 && me.hand.length) return s;
      s.need = null; return n.then === 'end' ? nextTurn(s) : after(s);
    }
    case 'sacrifice': {
      const k = me.party.findIndex((h) => h.c === a.uid); if (a.t !== 'sacrifice' || k < 0) fail('pick your dragon');
      const h = discardSlot(s, a.p, k); event(s, { t: 'destroy', p: a.p, c: h.c, txt: me.name + ' loses ' + def(h.c).name });
      s.need = null; return after(s);
    }
  }
  return fail('bad state');
}

function openMods(s) {
  const r = s.roll; const q = [r.p, ...others(s, r.p)].filter((k) => hasType(s.players[k], 'mod'));
  if (!q.length) return resolveRoll(s);
  s.need = { k: 'mod', p: q[0], q: q.slice(1) }; return s;
}
function resolvePlay(s) {
  const { c, from, on } = s.stack; s.stack = null; s.need = null; const d = def(c), p = s.players[from];
  if (d.type === 'hero') {
    p.party.push({ c, items: [], used: s.turnNo }); // placed this turn: its free roll is the one roll it gets this turn
    event(s, { t: 'join', p: from, c, txt: d.name + ' joins ' + p.name + "'s party" });
    if (winner(s)) { s.need = null; return after(s); } // the new dragon already won the game: no free roll
    s.need = { k: 'free', p: from, uid: c };
    return s;
  }
  else if (d.type === 'item') { const f = findSlot(s, on); if (f && f.pi === from) f.slot.items.push(c); else s.discard.push(c); event(s, { t: 'equip', p: from, c, txt: d.name + ' goes on ' + (f ? def(f.slot.c).name : 'nothing') }); }
  else if (d.type === 'magic') { s.discard.push(c); startFx(s, from, d.fx, c); }
  return s.need ? s : after(s);
}
function resolveRoll(s) {
  const r = s.roll; s.need = null; const total = rollTotal(r), p = s.players[r.p];
  if (r.kind === 'hero') {
    const ok = total >= r.need; r.done = ok ? 'win' : 'miss';
    event(s, { t: 'rollEnd', p: r.p, c: r.uid, total, ok, txt: def(r.uid).name + ' rolled ' + total + (ok ? ': success!' : ': missed') });
    s.roll = null;
    if (ok) startFx(s, r.p, def(r.uid).fx, r.uid);
  } else {
    const md = def(r.m);
    if (total >= r.need) {
      const k = s.monsters.indexOf(r.m); s.monsters.splice(k, 1); p.slain.push(r.m);
      if (s.mdeck.length) s.monsters.splice(k, 0, s.mdeck.shift());
      event(s, { t: 'slay', p: r.p, c: r.m, total, ok: true, txt: p.name + ' slays the ' + md.name + '!' });
    } else if (total <= r.lose) {
      event(s, { t: 'hurt', p: r.p, c: r.m, total, ok: false, txt: 'The ' + md.name + ' strikes back (' + total + ')' });
      if (md.pen === 'discard2' && p.hand.length) s.need = { k: 'discard', p: r.p, n: Math.min(2, p.hand.length), then: 'resume', src: r.m };
      if (md.pen === 'sacrifice' && p.party.length) s.need = { k: 'sacrifice', p: r.p, src: r.m };
    } else event(s, { t: 'rollEnd', p: r.p, c: r.m, total, ok: false, txt: 'The ' + md.name + ' survives (' + total + ')' });
    s.roll = null;
  }
  return s.need ? s : after(s);
}
// Effects that need a target ask the player (or pick the only one); others resolve at once.
function startFx(s, i, fx, src) {
  if (fx.k === 'stealHand' || fx.k === 'destroy' || fx.k === 'stealHero') {
    const t = targetsFor(s, i, fx);
    if (!t.length) { event(s, { t: 'fizzle', p: i, txt: 'No one to target' }); return; }
    if (t.length === 1) { doFx(s, i, fx, t[0]); return; }
    s.need = { k: 'target', p: i, fx, src: src || null }; return;
  }
  doFx(s, i, fx, null);
}
function doFx(s, i, fx, tg) {
  const p = s.players[i];
  switch (fx.k) {
    case 'draw': { const got = drawCards(s, p, fx.n); event(s, { t: 'draw', p: i, n: got, txt: p.name + ' draws ' + fx.n }); break; }
    case 'ap': s.ap += fx.n; event(s, { t: 'ap', p: i, txt: p.name + ' gets +' + fx.n + ' actions' }); break;
    case 'stealHand': { const v = s.players[tg.p]; let got = 0; for (let k = 0; k < fx.n && v.hand.length; k++) { p.hand.push(pickRandom(s, v.hand)); got++; } event(s, { t: 'stealHand', p: i, vs: tg.p, txt: p.name + ' takes ' + got + ' from ' + v.name }); break; }
    case 'destroy': { const f = findSlot(s, tg.uid); if (!f) break; const h = discardSlot(s, f.pi, f.k); event(s, { t: 'destroy', p: i, vs: f.pi, c: h.c, txt: p.name + ' destroys ' + def(h.c).name }); break; }
    case 'stealHero': { const f = findSlot(s, tg.uid); if (!f) break; const [h] = s.players[f.pi].party.splice(f.k, 1); h.used = s.turnNo; p.party.push(h); event(s, { t: 'steal', p: i, vs: f.pi, c: h.c, txt: p.name + ' steals ' + def(h.c).name }); break; }
    case 'dig': case 'revive': { const k = s.discard.map(digMatch(fx)).lastIndexOf(true); if (k < 0) { event(s, { t: 'fizzle', p: i, txt: 'Nothing to dig up' }); break; } const c = s.discard.splice(k, 1)[0]; p.hand.push(c); event(s, { t: 'dig', p: i, c, txt: p.name + ' takes back ' + def(c).name }); break; }
    case 'othersDiscard': for (const k of others(s, i)) { const v = s.players[k]; for (let x = 0; x < fx.n && v.hand.length; x++) s.discard.push(pickRandom(s, v.hand)); } event(s, { t: 'othersDiscard', p: i, txt: 'Everyone else discards ' + fx.n }); break;
  }
}
export function winner(s) {
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (p.slain.length >= WIN_SLAIN) return { p: i, why: 'slain' };
    if (classesOf(p).size >= CLASSES.length) return { p: i, why: 'classes' };
  }
  return null;
}
function after(s) {
  const w = winner(s);
  if (w) { s.over = w; s.need = { k: 'over', p: -1 }; event(s, { t: 'win', p: w.p, txt: s.players[w.p].name + (w.why === 'slain' ? ' slew 3 monsters and wins!' : ' has every dragon type and wins!') }); return s; }
  if (s.need && s.need.k !== 'main') return s;
  if (s.ap > 0) { s.need = { k: 'main', p: s.turn }; return s; }
  const p = s.players[s.turn];
  if (p.hand.length > HAND_LIMIT) { s.need = { k: 'discard', p: s.turn, n: p.hand.length - HAND_LIMIT, then: 'end' }; return s; }
  return nextTurn(s);
}
function nextTurn(s) {
  s.turn = (s.turn + 1) % s.players.length; s.turnNo += 1; s.ap = apFor(s, s.turn);
  const p = s.players[s.turn];
  event(s, { t: 'turn', p: s.turn, txt: p.name + "'s turn" });
  const extra = rewards(p, 'drawStart'); if (extra) { const got = drawCards(s, p, extra); if (got) event(s, { t: 'draw', p: s.turn, n: got, txt: p.name + ' draws ' + got + ' at the start of the turn' }); }
  s.need = { k: 'main', p: s.turn };
  return s;
}
