// ai.js: computer players for Wyrm & Wing. decide(state, i) returns one action for the decision player i owns.
import { def, apply, canAttack, canRoll, playable, targetsFor, p2d6, rollTotal, classesOf, rewards, heroBonus, findSlot, COST } from './rules.js';

const score = (s, k) => { const p = s.players[k]; return p.slain.length * 3 + classesOf(p).size + p.party.length * 0.5; };
const leader = (s, me) => s.players.map((_, k) => k).filter((k) => k !== me).sort((a, b) => score(s, b) - score(s, a))[0];
const fxUseful = (s, i, fx) => {
  if (fx.k === 'stealHand' || fx.k === 'destroy' || fx.k === 'stealHero') return targetsFor(s, i, fx).length > 0;
  if (fx.k === 'dig') return s.discard.some((c) => def(c).type === fx.what);
  if (fx.k === 'revive') return s.discard.some((c) => def(c).type === 'hero');
  if (fx.k === 'ap') return fx.n >= 2;
  return true;
};
function cardValue(s, i, c) { // higher = keep
  const d = def(c), have = classesOf(s.players[i]);
  if (d.type === 'hero') return have.has(d.cls) ? 5 : 9;
  return { magic: 6, item: 4, challenge: 5, mod: 3 }[d.type] || 1;
}

export function decide(s, i) {
  const n = s.need, me = s.players[i];
  if (n.k === 'main') return mainMove(s, i);
  if (n.k === 'free') return { p: i, t: fxUseful(s, i, def(n.uid).fx) ? 'roll' : 'skip' };
  if (n.k === 'challenge') {
    const from = s.stack.from, d = def(s.stack.c);
    let want = 0.3;
    if (d.type === 'hero' && !classesOf(s.players[from]).has(d.cls) && classesOf(s.players[from]).size >= 5) want = 1;
    if (d.type === 'magic' && d.fx.k === 'destroy') want = 0.7;
    if (from === leader(s, i)) want += 0.2;
    return Math.random() < want ? { p: i, t: 'challenge' } : { p: i, t: 'pass' };
  }
  if (n.k === 'mod') return modMove(s, i);
  if (n.k === 'target') {
    const t = targetsFor(s, i, n.fx); const top = leader(s, i);
    const best = t.slice().sort((a, b) => (b.p === top) - (a.p === top) || heroWorth(s, b) - heroWorth(s, a))[0];
    return { p: i, t: 'target', to: best.p, uid: best.uid };
  }
  if (n.k === 'discard') { const c = me.hand.slice().sort((a, b) => cardValue(s, i, a) - cardValue(s, i, b))[0]; return { p: i, t: 'discard', c }; }
  if (n.k === 'sacrifice') { const h = me.party.slice().sort((a, b) => def(b.c).roll - def(a.c).roll)[0]; return { p: i, t: 'sacrifice', uid: h.c }; }
  return null;
}
const heroWorth = (s, t) => { if (!t.uid) return s.players[t.p].hand.length; const f = findSlot(s, t.uid); return (f.slot.items.length * 2) + (12 - def(t.uid).roll); };

function mainMove(s, i) {
  const me = s.players[i];
  if (s.ap >= COST.attack) {
    let best = null;
    s.monsters.forEach((m, k) => { if (!canAttack(me, m)) return; const pr = p2d6(def(m).win - 2 * rewards(me, 'attack')); if (!best || pr > best.pr) best = { k, pr }; });
    const hasPlus = me.hand.some((c) => def(c).type === 'mod');
    if (best && (best.pr >= 0.4 || (best.pr >= 0.25 && (hasPlus || s.turnNo > 12 * s.players.length)) || (best.pr > 0 && s.turnNo > 30 * s.players.length))) return { p: i, t: 'attack', m: best.k };
  }
  const have = classesOf(me);
  const heroes = me.hand.filter((c) => def(c).type === 'hero' && playable(s, i, c)).sort((a, b) => (have.has(def(a).cls) - have.has(def(b).cls)));
  if (heroes.length) return { p: i, t: 'play', c: heroes[0] };
  const rolls = me.party.filter((h) => canRoll(s, i, h.c) && fxUseful(s, i, def(h.c).fx))
    .map((h) => ({ h, pr: p2d6(def(h.c).roll - heroBonus(s, i, h)) })).filter((x) => x.pr >= 0.4).sort((a, b) => b.pr - a.pr);
  if (rolls.length) return { p: i, t: 'roll', uid: rolls[0].h.c };
  const magic = me.hand.find((c) => def(c).type === 'magic' && playable(s, i, c));
  if (magic) return { p: i, t: 'play', c: magic };
  const item = me.hand.find((c) => def(c).type === 'item' && playable(s, i, c));
  if (item) { const h = me.party.slice().sort((a, b) => def(b.c).roll - def(a.c).roll)[0]; return { p: i, t: 'play', c: item, on: h.c }; }
  if (s.ap >= COST.draw) return { p: i, t: 'draw' };
  return { p: i, t: 'end' };
}

function modMove(s, i) {
  const r = s.roll, me = s.players[i], total = rollTotal(r);
  const mods = me.hand.filter((c) => def(c).type === 'mod');
  const mine = r.p === i;
  if (mine) {
    const goal = total < r.need ? r.need : (r.kind === 'attack' && total <= r.lose ? r.lose + 1 : null);
    if (goal != null) { const c = mods.filter((m) => total + def(m).plus >= goal).sort((a, b) => def(a).plus - def(b).plus)[0]; if (c) return { p: i, t: 'mod', c, v: def(c).plus }; }
    return { p: i, t: 'pass' };
  }
  if (total >= r.need) {
    const danger = r.kind === 'attack' ? 0.9 : 0.6;
    const c = mods.filter((m) => total - def(m).minus < r.need).sort((a, b) => def(a).minus - def(b).minus)[0];
    if (c && Math.random() < danger) return { p: i, t: 'mod', c, v: -def(c).minus };
  }
  return { p: i, t: 'pass' };
}

// Plays a whole game with computer players only (used by the tests). Returns { state, steps }.
export function autoplay(state, maxSteps = 4000) {
  let s = state, steps = 0;
  while (!s.over && steps < maxSteps) { s = apply(s, decide(s, s.need.p)); steps++; }
  return { state: s, steps };
}
