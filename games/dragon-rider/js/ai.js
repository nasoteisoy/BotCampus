// Rival rider (computer). Easy: slow turns, slow to buy, breathes fire late. Normal: takes nests fast, defends, hatches as soon as it can.
import { NESTS, HOMES, ZONE_R, stats, buy, costOf, headTo, angDiff, targetsOf, inCone, eggsOf, babiesOf, HATCH_COST } from './rules.js';

export function newAiMem() { return { plan: null, think: 0, shop: 4, jit: 0 }; }

export function aiInput(st, team, level, mem, dt) {
  const easy = level === 'easy', j = st.dragons[team], foe = st.dragons[1 - team], T = st.teams[team], S = stats(st, team);
  // spending eggs: hatch when it can, with an upgrade now and then
  mem.shop -= dt;
  if (mem.shop <= 0) {
    mem.shop = easy ? 12 : 4;
    const eggs = eggsOf(st, team), babies = babiesOf(st, team);
    const ups = easy ? ['armor', 'fire', 'speed'] : ['fire', 'armor', 'speed', 'fire', 'armor'];
    const up = ups.find((k) => costOf(st, team, k) != null);
    const wantUp = up && (babies >= 1 + (T.up.fire + T.up.armor + T.up.speed)) && eggs >= costOf(st, team, up) + (easy ? 0 : 1);
    if (wantUp) buy(st, team, up);
    else if (eggs >= HATCH_COST && costOf(st, team, 'hatch') != null) buy(st, team, 'hatch');
  }
  if (!j.alive) return {};
  // fire whenever something is in the cone (easy only when close)
  const fire = targetsOf(st, team).some((t) => t.kind !== 'wild' || mem.plan?.k === 'wild' ? inCone(j.x, j.y, j.h, S.range * (easy ? 0.6 : 0.95), 0.36, t) : false);
  mem.think -= dt;
  if (mem.think <= 0 || !mem.plan) {
    mem.think = easy ? 2.2 : 0.9; mem.jit = easy ? (Math.random() - 0.5) * 0.8 : 0;
    const home = HOMES[team];
    const dFoe = foe.alive ? Math.hypot(foe.x - j.x, foe.y - j.y) : 1e9;
    const nests = st.nests.map((I, i) => ({ I, i, M: NESTS[i], d: Math.hypot(NESTS[i].x - j.x, NESTS[i].y - j.y) }));
    const robbed = nests.find((o) => o.I.owner === team && o.I.cap === -2);
    const egg = st.eggs.map((e) => ({ e, d: Math.hypot(e.x - j.x, e.y - j.y) })).sort((a, b) => a.d - b.d)[0];
    const strong = T.up.fire + T.up.armor >= (easy ? 6 : 2) && j.hp > S.maxHp * 0.7;
    const toTake = nests.filter((o) => o.I.owner !== team && (!o.M.guarded || !st.wild.alive || strong)).sort((a, b) => (a.d + (a.I.owner === -1 ? 0 : 50)) - (b.d + (b.I.owner === -1 ? 0 : 50)));
    if (j.hp < S.maxHp * (easy ? 0.2 : 0.35) && Math.hypot(home.x - j.x, home.y - j.y) > 60) mem.plan = { k: 'home' };
    else if (dFoe < (easy ? 80 : 115)) mem.plan = { k: 'fight' };
    else if (egg && egg.d < (easy ? 120 : 220)) mem.plan = { k: 'egg', id: egg.e.id };
    else if (!easy && robbed) mem.plan = { k: 'hunter', i: robbed.i };
    else if (toTake.length) mem.plan = { k: toTake[0].M.guarded && st.wild.alive ? 'wild' : 'take', i: toTake[0].i };
    else mem.plan = { k: 'fight' };
  }
  const p = mem.plan; let tx = j.x, ty = j.y, thr = 1;
  if (p.k === 'home') { tx = HOMES[team].x; ty = HOMES[team].y; }
  else if (p.k === 'fight') { if (!foe.alive) { mem.plan = null; return { fire }; } tx = foe.x; ty = foe.y; if (Math.hypot(tx - j.x, ty - j.y) < 40) thr = 0.4; }
  else if (p.k === 'egg') { const e = st.eggs.find((x) => x.id === p.id); if (!e) { mem.plan = null; return { fire }; } tx = e.x; ty = e.y; }
  else if (p.k === 'hunter') { const a = st.hunters.find((x) => x.tgt === p.i); if (!a) { mem.plan = null; return { fire }; } tx = a.x; ty = a.y; if (Math.hypot(tx - j.x, ty - j.y) < 36) thr = 0.3; }
  else if (p.k === 'wild') { const w = st.wild; if (!w.alive) { mem.plan = { k: 'take', i: p.i }; return { fire }; } tx = w.x; ty = w.y; if (Math.hypot(tx - j.x, ty - j.y) < 45) thr = 0.35; }
  else if (p.k === 'take') {
    const M = NESTS[p.i], I = st.nests[p.i]; if (I.owner === team) { mem.plan = null; return { fire }; }
    const d = Math.hypot(M.x - j.x, M.y - j.y); tx = M.x; ty = M.y;
    if (d < ZONE_R * 0.5) return { fire }; // hover on the nest
    thr = d < 60 ? 0.4 : 1;
  }
  const a = headTo(tx - j.x, ty - j.y) + mem.jit;
  if (Math.abs(angDiff(j.h, a)) > 1.6) thr = Math.min(thr, 0.5);
  return { ax: Math.sin(a) * thr * (easy ? 0.75 : 1), ay: -Math.cos(a) * thr * (easy ? 0.75 : 1), fire };
}
