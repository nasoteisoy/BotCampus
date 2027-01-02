// Trooper Legion — tactical AI roster builder and turn planner.
import { UNIT_CLASSES, CLASS_BY_ID, BUDGET, MAX_UNITS, TERRAIN } from './data.js?v=r1';
import {
  distGrid, getReachableTiles, getAttackableTargets, calcShotPreview,
  applyMove, applyAttack, applySelfOrAllySpecial, endTurn,
} from './sim.js?v=r1';

export function buildAiRoster(seed = Date.now()) {
  const r = {};
  for (const c of UNIT_CLASSES) r[c.id] = c.min;
  let left = BUDGET - UNIT_CLASSES.reduce((s, c) => s + c.min * c.cost, 0);
  let count = UNIT_CLASSES.reduce((s, c) => s + c.min, 0);

  // Pick a balanced, fun 1000-pt mix: always try to include 1 medic + 1 vehicle or heavy + sniper/rocket
  const pools = [
    ['tnk', 'med', 'snp', 'rkt', 'inf'],
    ['wlk', 'hvy', 'snp', 'med', 'rkt', 'inf'],
    ['tnk', 'wlk', 'med', 'rkt', 'inf'],
  ];
  const pick = pools[Math.abs(seed) % pools.length];
  for (const id of pick) {
    const c = CLASS_BY_ID[id];
    if (left >= c.cost && count < MAX_UNITS && r[id] < c.max) {
      r[id] += 1;
      left -= c.cost;
      count += 1;
    }
  }
  // Fill remaining points with useful units
  const fillOrder = ['rkt', 'hvy', 'snp', 'med', 'inf'];
  let guard = 0;
  while (left >= 60 && count < MAX_UNITS && guard++ < 20) {
    let bought = false;
    for (const id of fillOrder) {
      const c = CLASS_BY_ID[id];
      if (left >= c.cost && r[id] < c.max) {
        r[id] += 1;
        left -= c.cost;
        count += 1;
        bought = true;
        break;
      }
    }
    if (!bought) break;
  }
  return r;
}

function tileDefenseScore(state, x, z, enemies) {
  let score = 0;
  const t = state.grid[z][x];
  if (t === 'half') score += 18;
  if (t === 'high') score += 14;
  // Adjacent full cover facing nearest enemy
  if (enemies.length) {
    let nearest = enemies[0], bestD = 999;
    for (const e of enemies) {
      const d = distGrid(x, z, e.x, e.z);
      if (d < bestD) { bestD = d; nearest = e; }
    }
    const dx = Math.sign(nearest.x - x), dz = Math.sign(nearest.z - z);
    const check = [[x + dx, z], [x, z + dz]];
    for (const [cx, cz] of check) {
      if (cx >= 0 && cx < state.grid[0].length && cz >= 0 && cz < state.grid.length) {
        if (state.grid[cz][cx] === 'full') score += 26;
      }
    }
  }
  return score;
}

function targetValue(shooter, enemy, preview) {
  const eDef = CLASS_BY_ID[enemy.cls];
  let val = (preview.chance / 100) * preview.damage;
  if (enemy.cls === 'cmd') val *= 1.65; // focus enemy commander
  if (enemy.hp <= preview.damage) val += 35; // finish wounded units
  if (eDef.vehicle && CLASS_BY_ID[shooter.cls].antiVehicle) val *= 1.3;
  if (preview.splashTargets && preview.splashTargets.length) val += preview.splashTargets.length * 22;
  return val;
}

// Plans and executes one AI unit action at a time so animations play smoothly.
export function stepAiUnit(state, aiSide = 'p2') {
  if (state.winner || state.activeSide !== aiSide) return { done: true, events: [] };
  const ready = state.units.filter(u => u.alive && u.side === aiSide && !u.acted);
  if (!ready.length) {
    const ev = endTurn(state);
    return { done: true, events: ev ? [ev] : [] };
  }

  // Act with Medics & Commanders first if allies are wounded, then heavy hitters
  const prio = { med: 0, cmd: 1, snp: 2, tnk: 3, rkt: 4, wlk: 5, hvy: 6, inf: 7 };
  ready.sort((a, b) => (prio[a.cls] ?? 9) - (prio[b.cls] ?? 9));
  const u = ready[0];
  const def = CLASS_BY_ID[u.cls];
  const enemies = state.units.filter(e => e.alive && e.side !== aiSide);
  const allies = state.units.filter(a => a.alive && a.side === aiSide);
  const events = [];

  // 1. Commander Rally if 2+ nearby allies are hurt or Commander is hurt
  if (u.cls === 'cmd' && u.cd === 0) {
    const hurtNear = allies.filter(a => distGrid(u.x, u.z, a.x, a.z) <= 3.35 && a.hp < a.maxHp * 0.85);
    if (hurtNear.length >= 2 || u.hp < u.maxHp * 0.7) {
      const ev = applySelfOrAllySpecial(state, u.id);
      if (ev) return { done: false, events: [ev] };
    }
  }

  // 2. Medic healing priority
  if (u.cls === 'med' && u.cd === 0) {
    const wounded = allies.filter(a => a.hp < a.maxHp * 0.85).sort((a, b) => (a.cls === 'cmd' ? -1 : b.cls === 'cmd' ? 1 : (a.hp / a.maxHp) - (b.hp / b.maxHp)));
    if (wounded.length) {
      const patient = wounded[0];
      if (distGrid(u.x, u.z, patient.x, patient.z) <= 3.35) {
        const ev = applySelfOrAllySpecial(state, u.id, patient.id);
        if (ev) return { done: false, events: [ev] };
      } else if (!u.moved) {
        const reach = getReachableTiles(state, u);
        let best = null, bestScore = -9999;
        for (const t of reach) {
          const d = distGrid(t.x, t.z, patient.x, patient.z);
          const sc = (d <= 3.35 ? 100 : -d * 10) + tileDefenseScore(state, t.x, t.z, enemies) * 0.5;
          if (sc > bestScore) { bestScore = sc; best = t; }
        }
        if (best) {
          const mev = applyMove(state, u.id, best.x, best.z);
          if (mev) events.push(mev);
          if (distGrid(u.x, u.z, patient.x, patient.z) <= 3.35) {
            const hev = applySelfOrAllySpecial(state, u.id, patient.id);
            if (hev) events.push(hev);
            return { done: false, events };
          }
        }
      }
    }
  }

  // 3. Evaluate best tile to move to + best shot (regular or special)
  const candidates = [{ x: u.x, z: u.z, stay: true }];
  if (!u.moved) {
    for (const t of getReachableTiles(state, u)) candidates.push({ x: t.x, z: t.z, stay: false });
  }

  let bestPlan = null;
  const origX = u.x, origZ = u.z;
  const isCmd = u.cls === 'cmd';

  for (const c of candidates) {
    u.x = c.x; u.z = c.z;
    let score = tileDefenseScore(state, c.x, c.z, enemies);
    if (isCmd) score *= 1.8; // Commander strongly prefers cover

    // Distance to nearest enemy (encourage advancing if no shot, keep snipers/commanders at range)
    let minD = 999;
    for (const e of enemies) {
      const d = distGrid(c.x, c.z, e.x, e.z);
      if (d < minD) minD = d;
    }
    const idealDist = isCmd ? def.range : (u.cls === 'snp' ? def.range - 1 : Math.max(3, def.range - 1));
    score -= Math.abs(minD - idealDist) * 3.5;

    // Evaluate attacks from this position
    let bestShot = null, bestShotVal = 0;
    for (const useSp of (u.cd === 0 && def.special.target === 'enemy' ? [false, true] : [false])) {
      for (const e of enemies) {
        const prev = calcShotPreview(state, u, e, useSp);
        if (!prev.canHit) continue;
        const val = targetValue(u, e, prev);
        if (val > bestShotVal) {
          bestShotVal = val;
          bestShot = { enemyId: e.id, useSp };
        }
      }
    }
    score += bestShotVal * 1.4;
    if (!bestPlan || score > bestPlan.score) {
      bestPlan = { score, x: c.x, z: c.z, stay: c.stay, shot: bestShot };
    }
  }
  u.x = origX; u.z = origZ;

  if (bestPlan && !bestPlan.stay && !u.moved) {
    const mev = applyMove(state, u.id, bestPlan.x, bestPlan.z);
    if (mev) events.push(mev);
  }
  if (bestPlan && bestPlan.shot && !state.winner) {
    const aev = applyAttack(state, u.id, bestPlan.shot.enemyId, bestPlan.shot.useSp);
    if (aev) events.push(aev);
  } else {
    u.acted = true;
    u.moved = true;
  }

  return { done: false, events };
}
