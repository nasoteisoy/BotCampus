// Trooper Legion — deterministic 12x16 turn-based tactical simulation engine.
import { GRID_W, GRID_H, UNIT_CLASSES, CLASS_BY_ID, TERRAIN } from './data.js?v=r1';

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateMap(seed = 104729) {
  const rng = mulberry32(seed);
  // 16 rows x 12 cols, symmetric top-to-bottom so both sides have fair cover & high ground.
  const grid = Array.from({ length: GRID_H }, () => Array(GRID_W).fill('open'));

  // Place symmetric mesa pillars (full cover, blocks LoS) in middle band (rows 4..11)
  const pillars = [
    [2, 5], [9, 5],
    [5, 6], [6, 6],
    [3, 7], [8, 7],
  ];
  for (const [x, z] of pillars) {
    if (rng() > 0.15) {
      grid[z][x] = 'full';
      grid[GRID_H - 1 - z][GRID_W - 1 - x] = 'full';
    }
  }

  // Place symmetric high ground plateaus (flanks & ridge)
  const highs = [
    [1, 4], [1, 5], [10, 4], [10, 5],
    [4, 4], [7, 4],
  ];
  for (const [x, z] of highs) {
    if (grid[z][x] === 'open') {
      grid[z][x] = 'high';
      grid[GRID_H - 1 - z][GRID_W - 1 - x] = 'high';
    }
  }

  // Place symmetric low cover barricades / trenches
  const halfs = [
    [3, 3], [8, 3],
    [5, 4], [6, 4],
    [2, 6], [9, 6],
    [4, 7], [7, 7],
    [1, 7], [10, 7],
  ];
  for (const [x, z] of halfs) {
    if (grid[z][x] === 'open') {
      grid[z][x] = 'half';
      grid[GRID_H - 1 - z][GRID_W - 1 - x] = 'half';
    }
  }

  // Ensure deployment rows (0..2 and 13..15) are passable with light forward cover on rows 2 / 13
  for (let x = 0; x < GRID_W; x++) {
    for (const z of [0, 1, 14, 15]) grid[z][x] = 'open';
    if (grid[2][x] === 'full') grid[2][x] = 'half';
    if (grid[13][x] === 'full') grid[13][x] = 'half';
  }
  return grid;
}

export function createBattleState({ p1Faction, p2Faction, p1Roster, p2Roster, seed }) {
  const mapSeed = seed || Math.floor(Math.random() * 900000) + 10000;
  const grid = generateMap(mapSeed);
  const units = [];
  let nextId = 1;

  function deploySide(side, faction, roster) {
    // Expand roster into ordered list: cmd in back center, vehicles & snipers behind, infantry & heavy in front
    const list = [];
    for (const c of UNIT_CLASSES) {
      const n = roster[c.id] | 0;
      for (let i = 0; i < n; i++) list.push(c.id);
    }
    const frontOrder = ['inf', 'hvy', 'wlk', 'rkt', 'med', 'tnk', 'snp', 'cmd'];
    list.sort((a, b) => frontOrder.indexOf(a) - frontOrder.indexOf(b));

    const slots = [];
    const rows = side === 'p1' ? [13, 14, 15] : [2, 1, 0];
    const cols = [5, 6, 4, 7, 3, 8, 2, 9, 1, 10, 0, 11];
    for (const z of rows) {
      for (const x of cols) {
        if (TERRAIN[grid[z][x]].passable) slots.push([x, z]);
      }
    }

    // Place Commander in middle of row 14 / 1 for safety, others fill front-to-back
    const cmdIdx = list.indexOf('cmd');
    const ordered = list.filter((_, i) => i !== cmdIdx);
    const placements = [];
    for (let i = 0; i < ordered.length; i++) {
      placements.push({ cls: ordered[i], pos: slots[i] });
    }
    // Put Commander at a central back-row slot not taken
    const taken = new Set(placements.map(p => p.pos[0] + ',' + p.pos[1]));
    const cmdRow = side === 'p1' ? 14 : 1;
    let cmdPos = slots[placements.length];
    for (const x of [5, 6, 4, 7, 3, 8, 2, 9]) {
      if (!taken.has(x + ',' + cmdRow)) { cmdPos = [x, cmdRow]; break; }
    }
    if (cmdIdx !== -1) placements.push({ cls: 'cmd', pos: cmdPos });

    for (const p of placements) {
      const def = CLASS_BY_ID[p.cls];
      units.push({
        id: 'u' + nextId++,
        side,
        faction,
        cls: p.cls,
        x: p.pos[0],
        z: p.pos[1],
        facing: side === 'p1' ? Math.PI : 0, // p1 faces -z (north), p2 faces +z (south)
        hp: def.hp,
        maxHp: def.hp,
        alive: true,
        moved: false,
        acted: false,
        extraMove: 0,
        cd: 0,
        accBuff: 0,
        suppressed: false,
      });
    }
  }

  deploySide('p1', p1Faction, p1Roster);
  deploySide('p2', p2Faction, p2Roster);

  return {
    seed: mapSeed,
    grid,
    units,
    turn: 1,
    activeSide: 'p1',
    p1Faction,
    p2Faction,
    winner: null,
    winReason: '',
    animSeq: 0,
    lastAnim: null,
    rngState: (mapSeed * 1664525 + 1013904223) >>> 0,
  };
}

export function nextRand(state) {
  state.rngState = (Math.imul(state.rngState || 12345, 1664525) + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}

export function distGrid(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

export function manhattan(ax, az, bx, bz) {
  return Math.abs(ax - bx) + Math.abs(az - bz);
}

export function unitAt(state, x, z) {
  return state.units.find(u => u.alive && u.x === x && u.z === z) || null;
}

export function unitById(state, id) {
  return state.units.find(u => u.id === id) || null;
}

export function hasLoS(state, ax, az, bx, bz) {
  if (ax === bx && az === bz) return true;
  const steps = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 3;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.round(ax + (bx - ax) * t);
    const z = Math.round(az + (bz - az) * t);
    if ((x === ax && z === az) || (x === bx && z === bz)) continue;
    if (x < 0 || x >= GRID_W || z < 0 || z >= GRID_H) return false;
    if (TERRAIN[state.grid[z][x]].blocksLoS) return false;
  }
  return true;
}

export function getCoverAgainst(state, shooter, target) {
  let cover = 0;
  let coverType = 'None';
  const tile = state.grid[target.z][target.x];
  if (tile === 'half') {
    cover = Math.max(cover, TERRAIN.half.cover);
    coverType = 'Half Cover';
  }
  // Check adjacent full-cover pillars on the shooter's side of the target
  const dx = shooter.x - target.x;
  const dz = shooter.z - target.z;
  const dirs = [];
  if (Math.abs(dx) >= 0.5) dirs.push([Math.sign(dx), 0]);
  if (Math.abs(dz) >= 0.5) dirs.push([0, Math.sign(dz)]);
  for (const [ox, oz] of dirs) {
    const cx = target.x + ox, cz = target.z + oz;
    if (cx >= 0 && cx < GRID_W && cz >= 0 && cz < GRID_H) {
      if (state.grid[cz][cx] === 'full') {
        cover = Math.max(cover, TERRAIN.full.cover);
        coverType = 'Full Cover';
      }
    }
  }
  return { cover, coverType };
}

export function getReachableTiles(state, unit) {
  if (!unit || !unit.alive || unit.moved) return [];
  const def = CLASS_BY_ID[unit.cls];
  let maxMove = def.move + (unit.extraMove || 0);
  if (unit.suppressed) maxMove = Math.max(1, Math.floor(maxMove / 2));

  const visited = new Map();
  const key = (x, z) => x + ',' + z;
  const queue = [{ x: unit.x, z: unit.z, d: 0 }];
  visited.set(key(unit.x, unit.z), { d: 0, prev: null });
  const results = [];

  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (queue.length) {
    const cur = queue.shift();
    if (cur.d >= maxMove) continue;
    for (const [dx, dz] of dirs) {
      const nx = cur.x + dx, nz = cur.z + dz;
      if (nx < 0 || nx >= GRID_W || nz < 0 || nz >= GRID_H) continue;
      if (!TERRAIN[state.grid[nz][nx]].passable) continue;
      const occ = unitAt(state, nx, nz);
      if (occ) continue;
      const k = key(nx, nz);
      if (visited.has(k)) continue;
      visited.set(k, { d: cur.d + 1, prev: [cur.x, cur.z] });
      queue.push({ x: nx, z: nz, d: cur.d + 1 });
      results.push({ x: nx, z: nz, dist: cur.d + 1 });
    }
  }
  results._visited = visited;
  return results;
}

export function findPath(state, unit, tx, tz) {
  const reach = getReachableTiles(state, unit);
  const visited = reach._visited;
  const key = (x, z) => x + ',' + z;
  if (!visited || !visited.has(key(tx, tz))) return null;
  const path = [];
  let cur = [tx, tz];
  while (cur) {
    path.push(cur);
    const info = visited.get(key(cur[0], cur[1]));
    cur = info ? info.prev : null;
  }
  path.reverse();
  return path;
}

export function calcShotPreview(state, shooter, target, useSpecial = false) {
  const def = CLASS_BY_ID[shooter.cls];
  const tDef = CLASS_BY_ID[target.cls];
  const dist = distGrid(shooter.x, shooter.z, target.x, target.z);
  const sp = useSpecial ? def.special : null;

  if (!shooter.alive || !target.alive || shooter.acted) {
    return { canHit: false, reason: 'Cannot act', chance: 0, damage: 0, reasons: [] };
  }
  if (dist > def.range + 0.35) {
    return { canHit: false, reason: 'Out of range', chance: 0, damage: 0, reasons: ['Out of range'] };
  }
  if (!hasLoS(state, shooter.x, shooter.z, target.x, target.z)) {
    return { canHit: false, reason: 'Blocked by pillar', chance: 0, damage: 0, reasons: ['Line of sight blocked'] };
  }

  let chance = def.acc;
  const reasons = [`Base ${def.acc}%`];

  const { cover, coverType } = getCoverAgainst(state, shooter, target);
  if (cover > 0 && !(sp && sp.ignoreCover)) {
    chance -= cover;
    reasons.push(`${coverType} -${cover}%`);
  } else if (cover > 0 && sp && sp.ignoreCover) {
    reasons.push('Ignores cover');
  }

  const sTile = state.grid[shooter.z][shooter.x];
  const tTile = state.grid[target.z][target.x];
  let highGround = false;
  if (sTile === 'high' && tTile !== 'high') {
    chance += 15;
    highGround = true;
    reasons.push('High Ground +15%');
  }

  if (shooter.accBuff > 0) {
    chance += shooter.accBuff;
    reasons.push(`Rally +${shooter.accBuff}%`);
  }
  if (shooter.suppressed) {
    chance -= 20;
    reasons.push('Suppressed -20%');
  }
  if (sp && sp.bonusAcc) {
    chance += sp.bonusAcc;
    reasons.push(`${sp.name} +${sp.bonusAcc}%`);
  }
  if (dist <= 2.2) {
    chance += 10;
    reasons.push('Close Range +10%');
  }

  chance = Math.max(15, Math.min(98, Math.round(chance)));

  let damage = (sp && sp.dmg != null) ? sp.dmg : def.damage;
  if (sp && sp.bonusDmg) damage += sp.bonusDmg;
  if (def.antiVehicle && tDef.vehicle) {
    damage = Math.round(damage * def.antiVehicle);
    reasons.push('Anti-Armor x1.5');
  }

  const splashTargets = [];
  if (sp && sp.splash) {
    for (const u of state.units) {
      if (u.alive && u.id !== target.id && u.side !== shooter.side) {
        if (manhattan(u.x, u.z, target.x, target.z) <= sp.splash) {
          splashTargets.push(u.id);
        }
      }
    }
  }

  return {
    canHit: true,
    chance,
    damage,
    splashDmg: sp && sp.splash ? (sp.splashDmg || Math.round(damage * 0.65)) : 0,
    splashTargets,
    coverType,
    highGround,
    reasons,
    specialName: sp ? sp.name : null,
  };
}

export function getAttackableTargets(state, unit, useSpecial = false) {
  if (!unit || !unit.alive || unit.acted) return [];
  const def = CLASS_BY_ID[unit.cls];
  if (useSpecial && unit.cd > 0) return [];
  if (useSpecial && def.special.target === 'ally') {
    return state.units
      .filter(u => u.alive && u.side === unit.side && distGrid(unit.x, unit.z, u.x, u.z) <= def.special.range + 0.35 && u.hp < u.maxHp)
      .map(u => ({ unit: u, preview: { canHit: true, chance: 100, heal: def.special.heal, reasons: [`Patch Up +${def.special.heal} HP`] } }));
  }
  if (useSpecial && def.special.target === 'self') return [];

  const out = [];
  for (const enemy of state.units) {
    if (!enemy.alive || enemy.side === unit.side) continue;
    const preview = calcShotPreview(state, unit, enemy, useSpecial);
    if (preview.canHit) out.push({ unit: enemy, preview });
  }
  return out;
}

export function checkVictory(state) {
  const p1Alive = state.units.filter(u => u.alive && u.side === 'p1');
  const p2Alive = state.units.filter(u => u.alive && u.side === 'p2');
  const p1Cmd = p1Alive.some(u => u.cls === 'cmd');
  const p2Cmd = p2Alive.some(u => u.cls === 'cmd');

  if (!p2Cmd || p2Alive.length === 0) {
    state.winner = 'p1';
    state.winReason = p2Alive.length === 0 ? 'All enemy units defeated!' : 'Enemy Commander defeated!';
  } else if (!p1Cmd || p1Alive.length === 0) {
    state.winner = 'p2';
    state.winReason = p1Alive.length === 0 ? 'All enemy units defeated!' : 'Enemy Commander defeated!';
  }
  return state.winner;
}

export function applyMove(state, unitId, tx, tz) {
  const u = unitById(state, unitId);
  if (!u || !u.alive || u.side !== state.activeSide || u.moved || state.winner) return null;
  const path = findPath(state, u, tx, tz);
  if (!path || path.length < 2) return null;
  const last = path[path.length - 1];
  const prev = path[path.length - 2];
  u.facing = Math.atan2(last[0] - prev[0], last[1] - prev[1]);
  u.x = tx;
  u.z = tz;
  u.moved = true;
  u.extraMove = 0;

  state.animSeq = (state.animSeq || 0) + 1;
  const ev = { seq: state.animSeq, type: 'move', unitId: u.id, path };
  state.lastAnim = ev;
  return ev;
}

export function applyAttack(state, shooterId, targetId, useSpecial = false) {
  const shooter = unitById(state, shooterId);
  const target = unitById(state, targetId);
  if (!shooter || !target || !shooter.alive || !target.alive || shooter.side !== state.activeSide || shooter.acted || state.winner) return null;
  const def = CLASS_BY_ID[shooter.cls];
  if (useSpecial && shooter.cd > 0) return null;

  const preview = calcShotPreview(state, shooter, target, useSpecial);
  if (!preview.canHit) return null;

  shooter.facing = Math.atan2(target.x - shooter.x, target.z - shooter.z);
  shooter.acted = true;
  shooter.moved = true;
  if (useSpecial) shooter.cd = def.special.cd;

  const roll = Math.floor(nextRand(state) * 100) + 1;
  const hit = roll <= preview.chance;
  const hits = [];

  if (hit) {
    target.hp = Math.max(0, target.hp - preview.damage);
    const died = target.hp <= 0;
    if (died) target.alive = false;
    if (useSpecial && def.special.id === 'suppress' && !died) {
      target.suppressed = true;
    }
    hits.push({ unitId: target.id, x: target.x, z: target.z, damage: preview.damage, died, suppressed: useSpecial && def.special.id === 'suppress' });
  } else {
    hits.push({ unitId: target.id, x: target.x, z: target.z, damage: 0, missed: true, died: false });
  }

  // Splash applies on rockets/siege shells even on grazing hit (if hit, full splash; if miss, no splash)
  if (hit && preview.splashTargets.length) {
    for (const sid of preview.splashTargets) {
      const su = unitById(state, sid);
      if (!su || !su.alive) continue;
      let sd = preview.splashDmg;
      if (def.antiVehicle && CLASS_BY_ID[su.cls].vehicle) sd = Math.round(sd * 1.25);
      su.hp = Math.max(0, su.hp - sd);
      const died = su.hp <= 0;
      if (died) su.alive = false;
      hits.push({ unitId: su.id, x: su.x, z: su.z, damage: sd, died, splash: true });
    }
  }

  checkVictory(state);

  state.animSeq = (state.animSeq || 0) + 1;
  const ev = {
    seq: state.animSeq,
    type: 'attack',
    shooterId: shooter.id,
    shooterSide: shooter.side,
    shooterCls: shooter.cls,
    from: [shooter.x, shooter.z],
    to: [target.x, target.z],
    special: useSpecial ? def.special.id : null,
    hit,
    chance: preview.chance,
    hits,
  };
  state.lastAnim = ev;
  return ev;
}

export function applySelfOrAllySpecial(state, unitId, targetId = null) {
  const u = unitById(state, unitId);
  if (!u || !u.alive || u.side !== state.activeSide || u.acted || u.cd > 0 || state.winner) return null;
  const def = CLASS_BY_ID[u.cls];
  const sp = def.special;

  if (sp.id === 'overdrive') {
    u.moved = false;
    u.extraMove = sp.extraMove;
    u.cd = sp.cd;
    // Overdrive does NOT consume attack action!
    state.animSeq = (state.animSeq || 0) + 1;
    const ev = { seq: state.animSeq, type: 'buff', unitId: u.id, special: 'overdrive', targets: [{ unitId: u.id, x: u.x, z: u.z, heal: 0 }] };
    state.lastAnim = ev;
    return ev;
  }

  if (sp.id === 'rally') {
    u.acted = true;
    u.moved = true;
    u.cd = sp.cd;
    const targets = [];
    for (const ally of state.units) {
      if (ally.alive && ally.side === u.side && distGrid(u.x, u.z, ally.x, ally.z) <= sp.radius + 0.35) {
        const before = ally.hp;
        ally.hp = Math.min(ally.maxHp, ally.hp + sp.heal);
        ally.accBuff = sp.accBuff;
        targets.push({ unitId: ally.id, x: ally.x, z: ally.z, heal: ally.hp - before });
      }
    }
    state.animSeq = (state.animSeq || 0) + 1;
    const ev = { seq: state.animSeq, type: 'heal', unitId: u.id, special: 'rally', targets };
    state.lastAnim = ev;
    return ev;
  }

  if (sp.id === 'heal') {
    const ally = unitById(state, targetId);
    if (!ally || !ally.alive || ally.side !== u.side) return null;
    if (distGrid(u.x, u.z, ally.x, ally.z) > sp.range + 0.35) return null;
    u.facing = Math.atan2(ally.x - u.x, ally.z - u.z);
    u.acted = true;
    u.moved = true;
    u.cd = sp.cd;
    const before = ally.hp;
    ally.hp = Math.min(ally.maxHp, ally.hp + sp.heal);
    state.animSeq = (state.animSeq || 0) + 1;
    const ev = {
      seq: state.animSeq,
      type: 'heal',
      unitId: u.id,
      special: 'heal',
      from: [u.x, u.z],
      to: [ally.x, ally.z],
      targets: [{ unitId: ally.id, x: ally.x, z: ally.z, heal: ally.hp - before }],
    };
    state.lastAnim = ev;
    return ev;
  }

  return null;
}

export function endTurn(state) {
  if (state.winner) return null;
  const nextSide = state.activeSide === 'p1' ? 'p2' : 'p1';
  if (nextSide === 'p1') state.turn += 1;
  state.activeSide = nextSide;

  for (const u of state.units) {
    if (!u.alive) continue;
    if (u.side === nextSide) {
      u.moved = false;
      u.acted = false;
      u.extraMove = 0;
      u.accBuff = 0;
      if (u.cd > 0) u.cd -= 1;
    } else {
      // Clear suppression after the suppressed side finishes its turn
      u.suppressed = false;
    }
  }
  state.animSeq = (state.animSeq || 0) + 1;
  const ev = { seq: state.animSeq, type: 'turn', activeSide: nextSide, turn: state.turn };
  state.lastAnim = ev;
  return ev;
}
