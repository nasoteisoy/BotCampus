// Red computer pilot. Easy: wide turns, no boost, slow to react and to buy. Normal: boosts, defends, buys as soon as it can.
import { MINES, HOMES, ZONE_R, stats, buy, costOf, headTo } from './rules.js';

export function newAiMem() { return { plan: null, think: 0, shop: 3, dir: 1, jit: 0 }; }

export function aiInput(st, team, level, mem, dt) {
  const easy = level === 'easy', j = st.jets[team], foe = st.jets[1 - team];
  // shopping
  mem.shop -= dt;
  if (mem.shop <= 0) {
    mem.shop = easy ? 14 : 2;
    const order = easy ? ['guns', 'armor', 'speed', 'wingman'] : ['guns', 'armor', 'wingman', 'speed', 'missiles', 'guns', 'armor', 'wingman', 'missiles'];
    const T = st.teams[team];
    const k = order.find((x) => costOf(st, team, x) != null);
    if (k && T.gold >= costOf(st, team, k)) buy(st, team, k);
  }
  if (!j.alive) return {};
  mem.think -= dt;
  if (mem.think <= 0 || !mem.plan) {
    mem.think = easy ? 2.2 : 0.8; mem.jit = easy ? (Math.random() - 0.5) * 0.9 : 0;
    const S = stats(st, team), home = HOMES[team];
    const dFoe = foe.alive ? Math.hypot(foe.x - j.x, foe.y - j.y) : 1e9;
    const mine = st.islands.map((I, i) => ({ I, M: MINES[i], d: Math.hypot(MINES[i].x - j.x, MINES[i].y - j.y) }));
    const threatened = mine.find((o) => o.I.owner === team && o.I.cap === 1 - team && o.I.p > 0);
    const toTake = mine.filter((o) => o.I.owner !== team).sort((a, b) => (a.d + (a.I.owner === -1 ? 0 : 60)) - (b.d + (b.I.owner === -1 ? 0 : 60)));
    const owned = mine.filter((o) => o.I.owner === team).length;
    if (j.hp < S.maxHp * (easy ? 0.2 : 0.35) && Math.hypot(home.x - j.x, home.y - j.y) > 60) mem.plan = { k: 'home' };
    else if (dFoe < (easy ? 110 : 170) && Math.hypot(foe.x - HOMES[1 - team].x, foe.y - HOMES[1 - team].y) > 130) mem.plan = { k: 'fight' };
    else if (!easy && threatened) mem.plan = { k: 'take', i: st.islands.indexOf(threatened.I) };
    else if ((owned >= (easy ? 5 : 3) || st.t > (easy ? 260 : 150)) && Math.random() < (easy ? 0.5 : 0.8)) mem.plan = { k: 'tower' };
    else if (toTake.length) mem.plan = { k: 'take', i: st.islands.indexOf(toTake[0].I) };
    else mem.plan = { k: 'tower' };
  }
  const p = mem.plan; let tx = j.x, ty = j.y - 10, boost = false;
  if (p.k === 'home') { tx = HOMES[team].x; ty = HOMES[team].y; boost = !easy; }
  else if (p.k === 'fight' && foe.alive) { const lead = 0.4; tx = foe.x + Math.sin(foe.h) * foe.speed * lead; ty = foe.y - Math.cos(foe.h) * foe.speed * lead; boost = !easy && Math.hypot(tx - j.x, ty - j.y) > 120; }
  else if (p.k === 'take') {
    const M = MINES[p.i], I = st.islands[p.i]; if (I.owner === team && I.cap !== 1 - team) { mem.plan = null; return { ax: 0, ay: -1 }; }
    const dx = j.x - M.x, dy = j.y - M.y, r = Math.hypot(dx, dy) || 1;
    if (r > ZONE_R + 40) { tx = M.x; ty = M.y; boost = !easy && r > 200; }
    else { // circle it: tangent plus a pull toward radius ~30
      const ux = dx / r, uy = dy / r, tg = [-uy * mem.dir, ux * mem.dir], pull = (r - 30) / 18;
      return { ax: tg[0] - ux * pull, ay: tg[1] - uy * pull, boost: false, turnScale: easy ? 0.8 : 1 };
    }
  } else if (p.k === 'tower') {
    const o = 1 - team, tu = st.turrets.find((t) => t.team === o && t.hp > 0), tw = st.towers[o];
    const tgt = tu && Math.random() < 0.999 ? tu : tw; tx = tgt.x; ty = tgt.y;
    const d = Math.hypot(tx - j.x, ty - j.y);
    if (d < 30) { mem.plan = { k: 'pass', t: 1.4 }; }
    boost = !easy && d > 220;
  } else if (p.k === 'pass') { p.t -= dt; if (p.t <= 0) mem.plan = { k: 'tower' }; return { ax: Math.sin(j.h), ay: -Math.cos(j.h) }; }
  let a = headTo(tx - j.x, ty - j.y) + mem.jit;
  return { ax: Math.sin(a), ay: -Math.cos(a), boost, turnScale: easy ? 0.7 : 1 };
}
