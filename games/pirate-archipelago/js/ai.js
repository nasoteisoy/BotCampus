// Red computer captain. Easy: slow to react, fires late, buys slowly. Normal: lines up broadsides, defends ports, buys as soon as it can.
import { PORTS, HOMES, stats, buy, costOf, headTo, angDiff, inBroadside, broadsideTarget, fortsLeft } from './rules.js';

export function newAiMem() { return { plan: null, think: 0, shop: 3, dir: 1, jit: 0, fireWait: 0 }; }

export function aiInput(st, team, level, mem, dt) {
  const easy = level === 'easy', j = st.ships[team], o = 1 - team, foe = st.ships[o];
  mem.shop -= dt;
  if (mem.shop <= 0) {
    mem.shop = easy ? 14 : 2;
    const order = easy ? ['cannons', 'armor', 'sails', 'ship'] : ['cannons', 'armor', 'ship', 'crew', 'sails', 'cannons', 'armor', 'ship', 'crew'];
    const k = order.find((x) => costOf(st, team, x) != null);
    if (k && st.teams[team].gold >= costOf(st, team, k)) buy(st, team, k);
  }
  if (!j.alive) return {};
  // fire whichever side has a target (Easy waits a little first)
  let fire = null;
  for (const side of ['L', 'R']) { if ((side === 'L' ? j.cdL : j.cdR) > 0) continue; const tg = broadsideTarget(st, team, j.x, j.y, j.h, side, easy ? 100 : 120); if (tg) { mem.fireWait += dt; if (mem.fireWait > (easy ? 0.9 : 0.15)) { fire = side; mem.fireWait = 0; } break; } }
  mem.think -= dt;
  if (mem.think <= 0 || !mem.plan) {
    mem.think = easy ? 2.4 : 0.9; mem.jit = easy ? (Math.random() - 0.5) * 0.8 : 0;
    const S = stats(st, team), home = HOMES[team];
    const dFoe = foe.alive ? Math.hypot(foe.x - j.x, foe.y - j.y) : 1e9;
    const ports = st.ports.map((I, i) => ({ I, P: PORTS[i], i, d: Math.hypot(PORTS[i].x - j.x, PORTS[i].y - j.y) }));
    const threatened = ports.find((x) => x.I.owner === team && x.I.cap === o && x.I.p > 0);
    const toTake = ports.filter((x) => x.I.owner !== team).sort((a, b) => (a.d + (a.I.owner === -1 ? 0 : 60)) - (b.d + (b.I.owner === -1 ? 0 : 60)));
    const owned = ports.length - toTake.length;
    if (j.hp < S.maxHp * (easy ? 0.2 : 0.35) && Math.hypot(home.x - j.x, home.y - j.y) > home.zone - 20) mem.plan = { k: 'home' };
    else if (st.homes[team].p > 0) mem.plan = { k: 'fight' };
    else if (dFoe < (easy ? 120 : 180) && Math.hypot(foe.x - HOMES[o].x, foe.y - HOMES[o].y) > 150) mem.plan = { k: 'fight' };
    else if (st.chest && Math.hypot(st.chest.x - j.x, st.chest.y - j.y) < 150) mem.plan = { k: 'chest' };
    else if (!easy && threatened) mem.plan = { k: 'take', i: threatened.i };
    else if ((owned >= (easy ? 5 : 3) || st.t > (easy ? 300 : 170)) && Math.random() < (easy ? 0.5 : 0.8)) mem.plan = { k: 'raid' };
    else if (toTake.length) mem.plan = { k: 'take', i: toTake[0].i };
    else mem.plan = { k: 'raid' };
  }
  const p = mem.plan; let tx = j.x, ty = j.y - 10;
  // put a target beside the ship: circle it at about 85 px
  const orbit = (x, y, r0 = 85) => { const dx = j.x - x, dy = j.y - y, r = Math.hypot(dx, dy) || 1; if (r > r0 + 60) return [x, y]; const ux = dx / r, uy = dy / r, pull = (r - r0) / 30; return [j.x + (-uy * mem.dir - ux * pull) * 50, j.y + (ux * mem.dir - uy * pull) * 50]; };
  if (p.k === 'home') { tx = HOMES[team].x; ty = HOMES[team].y; }
  else if (p.k === 'chest') { if (!st.chest) mem.plan = null; else { tx = st.chest.x; ty = st.chest.y; } }
  else if (p.k === 'fight' && foe.alive) [tx, ty] = orbit(foe.x, foe.y);
  else if (p.k === 'take') {
    const P = PORTS[p.i], I = st.ports[p.i]; if (I.owner === team && I.cap !== o) { mem.plan = null; }
    else { const dx = j.x - P.x, dy = j.y - P.y, r = Math.hypot(dx, dy) || 1; if (r > P.zone + 30) { tx = P.x; ty = P.y; } else { const ux = dx / r, uy = dy / r, want = (P.land + P.zone) / 2 + 4, pull = (r - want) / 16; tx = j.x + (-uy * mem.dir - ux * pull) * 40; ty = j.y + (ux * mem.dir - uy * pull) * 40; } }
  } else if (p.k === 'raid') {
    const f = st.forts.find((x) => x.team === o && x.hp > 0);
    if (f) [tx, ty] = orbit(f.x, f.y, 80);
    else { const H = HOMES[o], dx = j.x - H.x, dy = j.y - H.y, r = Math.hypot(dx, dy) || 1; if (r > H.zone - 10) { tx = H.x; ty = H.y; } else { const ux = dx / r, uy = dy / r, want = (H.land + H.zone) / 2, pull = (r - want) / 16; tx = j.x + (-uy * mem.dir - ux * pull) * 40; ty = j.y + (ux * mem.dir - uy * pull) * 40; } }
  }
  const a = headTo(tx - j.x, ty - j.y) + mem.jit;
  return { ax: Math.sin(a), ay: -Math.cos(a), fire };
}
