// Infantry Square r7 — Simulation: Combat, Capture-the-Flag, Squad Buildings (shoot to capture, steal, respawn at own building), AI & Serialization
import { MAP, BUILDINGS, heightAt, isWalkable, hasLineOfSight, nearCover, findPath, isRiverWater, keepOutOfRiver, riverCenterZ } from './map.js?v=r7';
import { UNIT_TYPES } from './units.js?v=r7';

export const CAPTURE_TIME = 10.0;   // seconds uncontested to capture enemy flag
export const RESPAWN_DELAY = 12.0;  // real seconds before a wiped squad reappears at its own building
export const BUILDING_HP = 600;     // building hold; shooting drains it, at 0 it flips to the shooter
const BUILDING_REGEN = 12;          // hold per real second recovered while nobody shoots it
export const BUILDING_RANGE_BONUS = 1.5;
const BUILDING_DMG = 0.8;          // share of weapon damage that wears down a building
export const COVER_SPEED = 0.35;    // prone crawl speed multiplier
export const COVER_DMG_MULT = 0.50; // prone damage multiplier (50% reduction)
const COVER_HIT_MULT = 0.65;      // prone squads are harder to hit
export const PROP_COVER_MULT = 0.65;// terrain cover damage multiplier (35% reduction)
export const SIM_SCALE = 0.5;       // r4: the battle runs at half speed (movement, fire, capture, respawn)
const FORMATION_SPACING = 4.8;

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angleDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class BattleSim {
  constructor(callbacks = {}) {
    this.cb = callbacks; // { onShot, onHit, onExplosion, onRespawn, onWin }
    this.rng = mulberry32(42);
    this.squads = [];
    this.flagProgress = [0, 0]; // [0] = Red progress on Blue flag, [1] = Blue progress on Red flag
    this.flagContested = [false, false];
    this.winner = -1; // -1 none, 0 Blue, 1 Red
    this.simTime = 0;
    this.aiTimer = 0;
    this.aiEnabled = true;
    this.matchId = 0;
    this.reset(42);
  }

  rr(a, b) { return a + (b - a) * this.rng(); }

  reset(seed = ((Math.random() * 1e9) | 0)) {
    this.rng = mulberry32(seed || 1);
    this.squads = [];
    this.flagProgress = [0, 0];
    this.flagContested = [false, false];
    this.winner = -1;
    this.simTime = 0;
    this.aiTimer = 0.5;

    this.buildings = BUILDINGS.map((b, i) => ({
      id: i, type: b.type, num: b.num, x: b.x, z: b.z, y: heightAt(b.x, b.z),
      owner: b.startOwner, hold: BUILDING_HP, hitBy: -1, quietT: 99,
    }));
    // One squad per building, same index. Neutral buildings' squads stay unspawned until captured.
    BUILDINGS.forEach((b, i) => {
      const team = b.startOwner;
      const sq = this.makeSquad(i, b.type, team < 0 ? 0 : team);
      sq.x = b.x; sq.z = b.z; sq.y = heightAt(b.x, b.z);
      if (team < 0) this.despawnSquad(sq);
      else this.spawnSquadAt(sq, team);
      this.squads.push(sq);
    });
  }

  makeSquad(id, type, team) {
    const def = UNIT_TYPES[type];
    return {
      id, buildingId: id, team, type,
      x: 0, z: 0, y: 0,
      face: team === 0 ? Math.PI : 0,
      path: [],
      targetId: -1,
      buildingTarget: -1,
      fireTarget: -1,
      fireBuilding: -1,
      cover: false,
      alive: true,
      spawned: true,
      respawnTimer: 0,
      moving: false,
      firing: false,
      inPropCover: false,
      underFireT: 0,
      soldiers: def.slots.map(([lx, lz], si) => ({
        idx: si, lx, lz, hp: def.hp, maxHp: def.hp, alive: true,
        cd: this.rr(0.15, def.fireRate), recoil: 0, deathT: 0,
        stride: this.rr(0, Math.PI * 2), prone: 0,
      })),
    };
  }

  // Spot just in front of the building (toward the middle of the map) where its squad appears.
  spawnPointFor(b) {
    // Prefer the side facing the middle of the map, then the other side, then the flanks.
    const dir = b.z >= 0 ? -1 : 1;
    for (const dz of [dir * 6.5, dir * 8, -dir * 6.5, -dir * 8]) {
      for (const dx of [0, 3, -3]) {
        const x = b.x + dx, z = b.z + dz;
        if (isWalkable(x, z)) return { x, z };
      }
    }
    for (const dx of [6.5, -6.5, 8.5, -8.5]) {
      if (isWalkable(b.x + dx, b.z)) return { x: b.x + dx, z: b.z };
    }
    return { x: b.x, z: b.z + dir * 6.5 };
  }

  spawnSquadAt(s, team) {
    const b = this.buildings[s.buildingId];
    const def = UNIT_TYPES[s.type];
    const p = this.spawnPointFor(b);
    s.team = team;
    s.x = p.x; s.z = p.z; s.y = heightAt(p.x, p.z);
    s.face = team === 0 ? Math.PI : 0;
    s.alive = true;
    s.spawned = true;
    s.cover = false;
    s.targetId = -1;
    s.buildingTarget = -1;
    s.fireTarget = -1;
    s.fireBuilding = -1;
    s.path = [];
    s.respawnTimer = 0;
    s.underFireT = 0;
    s.moving = false;
    s.firing = false;
    for (const u of s.soldiers) {
      u.hp = def.hp; u.maxHp = def.hp; u.alive = true; u.deathT = 0; u.recoil = 0; u.prone = 0;
      u.cd = this.rr(0.2, def.fireRate);
    }
  }

  // Squad is off the field and hidden (dead body faded, or never spawned).
  despawnSquad(s) {
    s.alive = false;
    s.spawned = false;
    s.path = [];
    s.targetId = -1;
    s.buildingTarget = -1;
    s.firing = false;
    s.fireTarget = -1;
    s.fireBuilding = -1;
    s.moving = false;
    for (const u of s.soldiers) { u.alive = false; u.hp = 0; u.deathT = 1; }
  }

  // Respawn only happens at the squad's own building, and only while one side owns it.
  respawnPending(b) {
    const s = this.squads[b.id];
    return !!s && !s.alive && s.respawnTimer > 0 && b.owner >= 0;
  }

  aliveSquadCount(team) {
    let n = 0;
    for (const s of this.squads) if (s.team === team && s.alive) n++;
    return n;
  }

  aliveSoldiers(s) {
    let n = 0;
    for (const u of s.soldiers) if (u.alive) n++;
    return n;
  }

  soldierWorldPos(s, u) {
    const cf = Math.cos(s.face), sf = Math.sin(s.face);
    let wx = s.x + u.lx * cf + u.lz * sf;
    let wz = s.z - u.lx * sf + u.lz * cf;
    if (isRiverWater(wx, wz)) {
      const k = keepOutOfRiver(wx, wz, 1.1);
      wx = k.x;
      // if still in water (squad not near a crossing) push to the nearest bank
      if (isRiverWater(wx, wz)) {
        const rz = riverCenterZ(wx);
        wz = rz + (wz >= rz ? 7.9 : -7.9);
      }
    }
    return { x: wx, y: heightAt(wx, wz), z: wz };
  }

  // Only the selected squads of this team receive an order.
  ownSquadIds(ids, team) {
    return [...new Set(ids)].filter(id => {
      const q = this.squads[id];
      return q && q.team === team;
    });
  }

  // ---------------- Orders ----------------
  orderMove(squadIds, tx, tz, team) {
    if (this.winner !== -1) return;
    const list = this.ownSquadIds(squadIds, team).map(id => this.squads[id]).filter(q => q && q.alive);
    if (!list.length) return;
    tx = clamp(tx, -MAP.HALF_W + 3.5, MAP.HALF_W - 3.5);
    tz = clamp(tz, -MAP.HALF_L + 3.5, MAP.HALF_L - 3.5);

    // Each squad gets its own destination, spread around the target so squads don't stack
    const cols = Math.ceil(Math.sqrt(list.length));
    const rows = Math.ceil(list.length / cols);
    const slots = [];
    for (let i = 0; i < list.length; i++) {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, list.length - row * cols);
      const col = i % cols - (inRow - 1) * 0.5;
      let x = clamp(tx + col * FORMATION_SPACING, -MAP.HALF_W + 3.5, MAP.HALF_W - 3.5);
      let z = clamp(tz + (row - (rows - 1) * 0.5) * FORMATION_SPACING, -MAP.HALF_L + 3.5, MAP.HALF_L - 3.5);
      if (!isWalkable(x, z, team)) {
        let found = false;
        for (let r = 1; r <= 8 && !found; r++) {
          for (let k = 0; k < 12; k++) {
            const a = k / 12 * Math.PI * 2;
            const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
            if (isWalkable(nx, nz, team) && slots.every(o => Math.hypot(o.x - nx, o.z - nz) >= 3)) {
              x = nx; z = nz; found = true; break;
            }
          }
        }
      }
      slots.push({ x, z });
    }
    // Match squads to nearby slots to limit crossing paths
    const pairs = [];
    for (const q of list) for (let i = 0; i < slots.length; i++) {
      pairs.push({ q, i, d: (q.x - slots[i].x) ** 2 + (q.z - slots[i].z) ** 2 });
    }
    pairs.sort((a, b) => a.d - b.d);
    const assigned = new Map(), used = new Set();
    for (const pr of pairs) {
      if (assigned.has(pr.q.id) || used.has(pr.i)) continue;
      assigned.set(pr.q.id, slots[pr.i]);
      used.add(pr.i);
    }
    for (const q of list) {
      const dest = assigned.get(q.id);
      q.targetId = -1;
      q.buildingTarget = -1;
      q.path = findPath(q.x, q.z, dest.x, dest.z, team);
    }
  }

  orderAttack(squadIds, targetId, team) {
    if (this.winner !== -1) return;
    const tgt = this.squads[targetId];
    if (!tgt || tgt.team === team || !tgt.alive) return;
    for (const id of this.ownSquadIds(squadIds, team)) {
      const q = this.squads[id];
      if (!q || !q.alive) continue;
      q.targetId = targetId;
      q.buildingTarget = -1;
      const def = UNIT_TYPES[q.type];
      const d = Math.hypot(tgt.x - q.x, tgt.z - q.z);
      if (d > def.range * 0.9 || !hasLineOfSight(q.x, q.z, tgt.x, tgt.z)) {
        q.path = findPath(q.x, q.z, tgt.x, tgt.z, team);
      } else {
        q.path = [];
      }
    }
  }

  // Shoot a building that is not ours until it flips to our side.
  orderAttackBuilding(squadIds, buildingId, team) {
    if (this.winner !== -1) return;
    const b = this.buildings[buildingId];
    if (!b || b.owner === team) return;
    for (const id of this.ownSquadIds(squadIds, team)) {
      const q = this.squads[id];
      if (!q || !q.alive) continue;
      q.targetId = -1;
      q.buildingTarget = buildingId;
      this.chaseBuilding(q);
    }
  }

  buildingRange(s) {
    return UNIT_TYPES[s.type].range + BUILDING_RANGE_BONUS;
  }

  canHitBuilding(s, b) {
    return Math.hypot(b.x - s.x, b.z - s.z) <= this.buildingRange(s) && hasLineOfSight(s.x, s.z, b.x, b.z);
  }

  // Walk toward the building's spawn spot (always reachable) until it can be shot.
  chaseBuilding(q) {
    const b = this.buildings[q.buildingTarget];
    if (this.canHitBuilding(q, b)) { q.path = []; return; }
    const p = this.spawnPointFor(b);
    q.path = findPath(q.x, q.z, p.x, p.z, q.team);
  }

  orderCover(squadIds, on, team) {
    if (this.winner !== -1) return;
    for (const id of this.ownSquadIds(squadIds, team)) {
      const q = this.squads[id];
      if (q && q.alive) q.cover = !!on;
    }
  }

  applyOrder(order, team) {
    if (!order || !order.kind) return;
    if (order.kind === 'move') this.orderMove(order.ids || [], order.x, order.z, team);
    else if (order.kind === 'attack') this.orderAttack(order.ids || [], order.targetId, team);
    else if (order.kind === 'cover') this.orderCover(order.ids || [], order.on, team);
    else if (order.kind === 'attackBuilding') this.orderAttackBuilding(order.ids || [], order.buildingId, team);
  }

    // ---------------- Main Step ----------------
  step(dt) {
    if (this.winner !== -1) return;
    dt = Math.min(dt, 0.08) * SIM_SCALE;
    this.simTime += dt;

    if (this.aiEnabled) {
      this.aiTimer -= dt;
      if (this.aiTimer <= 0) {
        this.aiTimer = 1.25;
        this.stepAI();
      }
    }

    const realDt = dt / SIM_SCALE;
    this.stepRespawns(realDt); // respawn wait stays 12 real seconds
    this.stepBuildings(realDt);
    this.stepMovement(dt);
    this.stepCombat(dt);
    this.stepFlags(dt);
  }

  stepRespawns(dt) {
    for (const b of this.buildings) {
      const s = this.squads[b.id];
      if (s.alive || s.respawnTimer <= 0) continue;
      if (b.owner < 0) { s.respawnTimer = 0; continue; }
      s.respawnTimer -= dt;
      if (s.respawnTimer <= 0) {
        // Whoever owns the building now gets the squad, wherever the building is.
        this.spawnSquadAt(s, b.owner);
        if (this.cb.onRespawn) this.cb.onRespawn(s, b);
      }
    }
  }

  // Buildings slowly recover their hold when nobody is shooting them.
  stepBuildings(dt) {
    for (const b of this.buildings) {
      b.quietT += dt;
      if (b.quietT > 3 && b.hold < BUILDING_HP) b.hold = Math.min(BUILDING_HP, b.hold + BUILDING_REGEN * dt);
    }
  }

  damageBuilding(b, dmg, team) {
    if (b.owner === team || this.winner !== -1) return;
    b.hold -= dmg;
    b.hitBy = team;
    b.quietT = 0;
    if (b.hold > 0) return;
    b.owner = team;
    b.hold = BUILDING_HP;
    b.hitBy = -1;
    const s = this.squads[b.id];
    if (s.alive) {
      // The old owner's squad, if still alive, keeps fighting but will not respawn here.
    } else if (!s.spawned) {
      // Neutral building captured for the first time: its squad appears right away.
      this.spawnSquadAt(s, team);
      if (this.cb.onRespawn) this.cb.onRespawn(s, b);
    } else if (s.respawnTimer <= 0) {
      s.respawnTimer = RESPAWN_DELAY;
    }
    if (this.cb.onCapture) this.cb.onCapture(b, team);
  }

  stepMovement(dt) {
    for (const s of this.squads) {
      if (!s.alive) {
        for (const u of s.soldiers) u.deathT = Math.min(1, u.deathT + dt * 2.2);
        continue;
      }
      const def = UNIT_TYPES[s.type];
      s.underFireT = Math.max(0, s.underFireT - dt);

      // Update attack chase path if target moved out of range
      if (s.targetId >= 0) {
        const tgt = this.squads[s.targetId];
        if (!tgt || !tgt.alive) {
          s.targetId = -1;
        } else {
          const d = Math.hypot(tgt.x - s.x, tgt.z - s.z);
          const effRange = this.effectiveRange(s, tgt);
          if (d <= effRange * 0.92 && hasLineOfSight(s.x, s.z, tgt.x, tgt.z)) {
            s.path = []; // in range & clear LOS -> halt and fire
          } else if (!s.path.length) {
            s.path = findPath(s.x, s.z, tgt.x, tgt.z, s.team);
          }
        }
      }

      // Ordered to shoot a building: close in until it can be hit, then hold and fire.
      if (s.buildingTarget >= 0) {
        const b = this.buildings[s.buildingTarget];
        if (!b || b.owner === s.team) {
          s.buildingTarget = -1;
        } else if (this.canHitBuilding(s, b)) {
          s.path = [];
        } else if (!s.path.length) {
          this.chaseBuilding(s);
        }
      }

      const spd = def.speed * (s.cover ? COVER_SPEED : 1.0);
      s.moving = false;

      if (s.path.length > 0) {
        const wp = s.path[0];
        const dx = wp.x - s.x, dz = wp.z - s.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.75) {
          s.path.shift();
        } else {
          const stepDist = Math.min(dist, spd * dt);
          const nx = s.x + (dx / dist) * stepDist;
          const nz = s.z + (dz / dist) * stepDist;
          s.x = nx;
          s.z = nz;
          s.y = heightAt(s.x, s.z);
          const wantFace = Math.atan2(dx, dz);
          s.face += angleDiff(s.face, wantFace) * Math.min(1, dt * 8);
          s.moving = true;
        }
      }

      // Soft separation between friendly squads so they don't overlap into one blob
      for (const o of this.squads) {
        if (o.id <= s.id || !o.alive) continue;
        const dx = s.x - o.x, dz = s.z - o.z;
        const d2 = dx * dx + dz * dz;
        const minD = 3.2;
        if (d2 > 0.001 && d2 < minD * minD) {
          const d = Math.sqrt(d2);
          const push = (minD - d) * 1.4 * dt;
          const px = (dx / d) * push, pz = (dz / d) * push;
          if (isWalkable(s.x + px, s.z + pz, s.team)) { s.x += px; s.z += pz; s.y = heightAt(s.x, s.z); }
          if (isWalkable(o.x - px, o.z - pz, o.team)) { o.x -= px; o.z -= pz; o.y = heightAt(o.x, o.z); }
        }
      }

      // Never let a squad stand in the river beside a crossing
      if (isRiverWater(s.x, s.z)) {
        const k = keepOutOfRiver(s.x, s.z, 1.6);
        s.x = k.x;
        s.y = heightAt(s.x, s.z);
      }

      s.inPropCover = nearCover(s.x, s.z);

      // Animate individual soldier stride, prone transition, recoil, death
      for (const u of s.soldiers) {
        if (!u.alive) {
          u.deathT = Math.min(1, u.deathT + dt * 2.5);
          continue;
        }
        const targetProne = s.cover ? 1 : 0;
        // Pose changes use real time, matching the guest's visual interpolation.
        u.prone += (targetProne - u.prone) * Math.min(1, dt * 12 / SIM_SCALE);
        if (Math.abs(targetProne - u.prone) < 0.005) u.prone = targetProne;
        u.recoil = Math.max(0, u.recoil - dt * 5);
        if (s.moving) u.stride += dt * (s.cover ? 4.2 : 8.5);
      }
    }
  }

  effectiveRange(attacker, target) {
    const def = UNIT_TYPES[attacker.type];
    const dy = attacker.y - target.y;
    // High ground advantage: +20% range when >= 1.2 units above target
    return dy >= 1.2 ? def.range * 1.2 : def.range;
  }

  stepCombat(dt) {
    for (const s of this.squads) {
      if (!s.alive) continue;
      // Units inside their own spawn protection zone don't engage from safety
      s.fireBuilding = -1;

      const def = UNIT_TYPES[s.type];
      let target = null;

      // Prefer explicit target if in range & LOS
      if (s.targetId >= 0) {
        const t = this.squads[s.targetId];
        if (t && t.alive) {
          const d = Math.hypot(t.x - s.x, t.z - s.z);
          if (d <= this.effectiveRange(s, t) && hasLineOfSight(s.x, s.z, t.x, t.z)) {
            target = t;
          }
        }
      }

      // An ordered building shot comes before picking a new enemy squad.
      const ordered = s.buildingTarget >= 0 ? this.buildings[s.buildingTarget] : null;
      if (!target && ordered && ordered.owner !== s.team && this.canHitBuilding(s, ordered)) {
        this.fireAtBuilding(s, ordered, def, dt);
        continue;
      }

      // Otherwise acquire nearest visible enemy in range
      if (!target) {
        let bestD = Infinity;
        for (const e of this.squads) {
          if (e.team === s.team || !e.alive) continue;
          const d = Math.hypot(e.x - s.x, e.z - s.z);
          if (d < bestD && d <= this.effectiveRange(s, e) && hasLineOfSight(s.x, s.z, e.x, e.z)) {
            bestD = d;
            target = e;
          }
        }
      }

      if (!target) {
        // No enemy squad in range: shoot the nearest building that is not ours, if any.
        let bb = null, bd = Infinity;
        for (const b of this.buildings) {
          if (b.owner === s.team) continue;
          const d = Math.hypot(b.x - s.x, b.z - s.z);
          if (d < bd && this.canHitBuilding(s, b)) { bd = d; bb = b; }
        }
        if (bb) { this.fireAtBuilding(s, bb, def, dt); continue; }
        s.firing = false;
        s.fireTarget = -1;
        continue;
      }

      s.firing = true;
      s.fireTarget = target.id;
      // Face target when halted
      if (!s.moving) {
        const wantFace = Math.atan2(target.x - s.x, target.z - s.z);
        s.face += angleDiff(s.face, wantFace) * Math.min(1, dt * 7);
      }

      const highGround = (s.y - target.y) >= 1.2;
      const movePenalty = s.moving ? 0.65 : 1.0;
      const proneBonus = s.cover ? 1.1 : 1.0;
      const hgBonus = highGround ? 1.15 : 1.0;
      const baseHit = clamp(def.accuracy * movePenalty * proneBonus * hgBonus, 0.15, 0.92);
      const hitChance = baseHit * (target.cover ? COVER_HIT_MULT : 1.0);

      for (const u of s.soldiers) {
        if (!u.alive) continue;
        u.cd -= dt;
        if (u.cd > 0) continue;
        u.cd = def.fireRate * this.rr(0.82, 1.18);
        u.recoil = 1.0;

        // Pick a random alive enemy soldier in target squad
        const aliveTargets = target.soldiers.filter(eu => eu.alive);
        if (!aliveTargets.length) break;
        const victim = aliveTargets[Math.floor(this.rng() * aliveTargets.length)];

        const from = this.soldierWorldPos(s, u);
        from.y += u.prone > 0.5 ? 0.42 : 1.18;
        const to = this.soldierWorldPos(target, victim);
        to.y += victim.prone > 0.5 ? 0.35 : 1.05;

        const hit = this.rng() < hitChance;
        if (!hit) {
          to.x += this.rr(-1.4, 1.4);
          to.z += this.rr(-1.4, 1.4);
        }

        if (this.cb.onShot) this.cb.onShot(s, from, to, hit, def);

        if (def.splash > 0) {
          // Explosive rocket AoE!
          this.applySplashDamage(s.team, to.x, to.z, def.dmg, def.splash);
          if (this.cb.onExplosion) this.cb.onExplosion(to.x, heightAt(to.x, to.z), to.z);
        } else if (hit) {
          this.applyDamage(target, victim, def.dmg, false);
          if (this.cb.onHit) this.cb.onHit(to);
        }
      }
    }
  }

  // Every shot at a building counts (buildings are big), scaled so capture takes a sensible time.
  fireAtBuilding(s, b, def, dt) {
    s.firing = true;
    s.fireTarget = -1;
    s.fireBuilding = b.id;
    if (!s.moving) {
      const wantFace = Math.atan2(b.x - s.x, b.z - s.z);
      s.face += angleDiff(s.face, wantFace) * Math.min(1, dt * 7);
    }
    const movePenalty = s.moving ? 0.65 : 1.0;
    for (const u of s.soldiers) {
      if (!u.alive) continue;
      u.cd -= dt;
      if (u.cd > 0) continue;
      u.cd = def.fireRate * this.rr(0.82, 1.18);
      u.recoil = 1.0;
      const from = this.soldierWorldPos(s, u);
      from.y += u.prone > 0.5 ? 0.42 : 1.18;
      const to = { x: b.x + this.rr(-1.6, 1.6), y: b.y + 1.6, z: b.z + this.rr(-1.6, 1.6) };
      if (this.cb.onShot) this.cb.onShot(s, from, to, true, def);
      const dmg = def.dmg * BUILDING_DMG * movePenalty * (def.splash > 0 ? 1.6 : 1.0);
      this.damageBuilding(b, dmg, s.team);
      if (def.splash > 0 && this.cb.onExplosion) this.cb.onExplosion(b.x, b.y, b.z);
      if (b.owner === s.team) break;
    }
  }

  applyDamage(targetSquad, victim, rawDmg, isExplosive) {
    if (!victim.alive || !targetSquad.alive) return;

    let mult = 1.0;
    if (targetSquad.cover) mult *= isExplosive ? 0.75 : COVER_DMG_MULT;
    if (targetSquad.inPropCover) mult *= isExplosive ? 0.82 : PROP_COVER_MULT;
    mult = Math.max(0.35, mult);

    victim.hp -= rawDmg * mult;
    targetSquad.underFireT = 2.5;
    if (victim.hp <= 0) {
      victim.hp = 0;
      victim.alive = false;
      victim.deathT = 0.01;
      // Check if whole squad wiped
      if (this.aliveSoldiers(targetSquad) === 0) {
        targetSquad.alive = false;
        targetSquad.spawned = true;
        // The timer runs at its own building; it only reappears if someone owns that building.
        targetSquad.respawnTimer = RESPAWN_DELAY;
        targetSquad.buildingTarget = -1;
        targetSquad.path = [];
        targetSquad.targetId = -1;
        targetSquad.firing = false;
        targetSquad.fireTarget = -1;
        targetSquad.moving = false;
      }
    }
  }

  applySplashDamage(attackerTeam, x, z, dmg, radius) {
    for (const b of this.buildings) {
      if (b.owner === attackerTeam) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d <= radius + 2.0) this.damageBuilding(b, dmg * BUILDING_DMG * 1.6 * (1 - 0.55 * Math.min(1, d / (radius + 2.0))), attackerTeam);
    }
    const r2 = radius * radius;
    for (const s of this.squads) {
      if (s.team === attackerTeam || !s.alive) continue;
      const dSq = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (dSq > (radius + 3.0) ** 2) continue;
      for (const u of s.soldiers) {
        if (!u.alive) continue;
        const p = this.soldierWorldPos(s, u);
        const du2 = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (du2 <= r2) {
          const falloff = 1 - 0.55 * (Math.sqrt(du2) / radius);
          this.applyDamage(s, u, dmg * falloff, true);
        }
      }
    }
  }

  stepFlags(dt) {
    for (let flagTeam = 0; flagTeam < 2; flagTeam++) {
      const fp = MAP.FLAG_POS[flagTeam];
      const atkTeam = 1 - flagTeam;
      let atkRate = 0, defCount = 0;
      const r2 = MAP.FLAG_RADIUS * MAP.FLAG_RADIUS;

      for (const s of this.squads) {
        if (!s.alive) continue;
        const d2 = (s.x - fp.x) ** 2 + (s.z - fp.z) ** 2;
        if (d2 <= r2) {
          if (s.team === atkTeam) atkRate += UNIT_TYPES[s.type].capRate;
          else defCount++;
        }
      }

      if (atkRate > 0 && defCount === 0) {
        this.flagContested[flagTeam] = false;
        const mult = Math.min(1.55, atkRate);
        this.flagProgress[flagTeam] = clamp(this.flagProgress[flagTeam] + (dt / CAPTURE_TIME) * mult, 0, 1);
        if (this.flagProgress[flagTeam] >= 1.0) {
          this.winner = atkTeam;
          if (this.cb.onWin) this.cb.onWin(atkTeam);
          return;
        }
      } else if (atkRate > 0 && defCount > 0) {
        this.flagContested[flagTeam] = true;
      } else {
        this.flagContested[flagTeam] = false;
        this.flagProgress[flagTeam] = Math.max(0, this.flagProgress[flagTeam] - (dt / CAPTURE_TIME) * 0.35);
      }
    }
  }

  // ---------------- Tactical AI (Red Team = 1, the solo opponent) ----------------
  // Squads defend the home flag when enemies are near it. Otherwise they go capture neutral
  // buildings or steal Blue buildings (spread out, at most two squads per building), and once
  // Red holds most buildings the spare squads push for the Blue flag.
  stepAI() {
    const team = 1;
    const homeFlag = MAP.FLAG_POS[team];
    const foeFlag = MAP.FLAG_POS[1 - team];
    const mine = this.squads.filter(q => q.team === team && q.alive);
    const threats = this.squads.filter(q => q.team !== team && q.alive && Math.hypot(q.x - homeFlag.x, q.z - homeFlag.z) < 36);
    const targets = this.buildings.filter(b => b.owner !== team);
    const owned = this.buildings.filter(b => b.owner === team).length;

    const defenders = new Set();
    if (threats.length) {
      mine.slice().sort((a, b) => Math.hypot(a.x - homeFlag.x, a.z - homeFlag.z) - Math.hypot(b.x - homeFlag.x, b.z - homeFlag.z))
        .slice(0, Math.min(mine.length, threats.length + 1)).forEach(q => defenders.add(q.id));
    }

    // Keep current building assignments, then hand free squads the nearest open building.
    const load = new Map();
    const free = [];
    for (const q of mine) {
      if (defenders.has(q.id)) continue;
      const b = q.buildingTarget >= 0 ? this.buildings[q.buildingTarget] : null;
      if (b && b.owner !== team && (load.get(b.id) || 0) < 2) load.set(b.id, (load.get(b.id) || 0) + 1);
      else free.push(q);
    }
    const pushFlag = [];
    for (const q of free) {
      let best = null, bestScore = Infinity;
      for (const b of targets) {
        const n = load.get(b.id) || 0;
        if (n >= 2) continue;
        // Prefer neutral buildings a little, and buildings closer to our side.
        const score = Math.hypot(b.x - q.x, b.z - q.z) + n * 30 + (b.owner < 0 ? 0 : 12);
        if (score < bestScore) { bestScore = score; best = b; }
      }
      const spare = owned >= Math.ceil(this.buildings.length * 0.6) && targets.length < mine.length;
      if (best && !(spare && (load.get(best.id) || 0) >= 1)) {
        load.set(best.id, (load.get(best.id) || 0) + 1);
        this.orderAttackBuilding([q.id], best.id, team);
      } else {
        pushFlag.push(q);
      }
    }

    for (const q of mine) {
      if (defenders.has(q.id)) {
        const tgt = threats.slice().sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))[0];
        if (tgt && q.targetId !== tgt.id) this.orderAttack([q.id], tgt.id, team);
      } else if (pushFlag.includes(q)) {
        if (!q.path.length && !q.moving && Math.hypot(q.x - foeFlag.x, q.z - foeFlag.z) > MAP.FLAG_RADIUS * 0.6) {
          this.orderMove([q.id], foeFlag.x + this.rr(-4, 4), foeFlag.z + this.rr(-4, 4), team);
        }
      }
      // Fighting from cover when shooting in place; move upright otherwise.
      q.cover = !q.moving && q.firing;
    }
  }

    // ---------------- Compact Sync & Full Save/Load ----------------
  serializeCompact(ackSeq = 0) {
    // Tiny payload for smooth multiplayer RTDB sync
    const sq = this.squads.map(s => {
      let mask = 0;
      for (let i = 0; i < s.soldiers.length; i++) if (s.soldiers[i].alive) mask |= (1 << i);
      return [
        Math.round(s.x * 10),
        Math.round(s.z * 10),
        Math.round(s.face * 100),
        mask,
        (s.cover ? 1 : 0) | (s.moving ? 2 : 0) | (s.firing ? 4 : 0) | (s.team === 1 ? 8 : 0) | (s.spawned ? 16 : 0),
        Math.round(s.respawnTimer * 10),
        s.firing && s.fireTarget >= 0 ? s.fireTarget : -1,
        s.firing && s.fireBuilding >= 0 ? s.fireBuilding : -1,
      ];
    });
    // Buildings: owner (-1/0/1), hold %, last shooter, respawn is on the squad timer above
    const bd = this.buildings.map(b => [b.owner, Math.round(b.hold / BUILDING_HP * 100), b.quietT < 1.5 ? b.hitBy : -1]);
    return {
      v: 7,
      t: Math.round(this.simTime * 10),
      w: this.winner,
      fp: [Math.round(this.flagProgress[0] * 1000), Math.round(this.flagProgress[1] * 1000)],
      fc: [this.flagContested[0] ? 1 : 0, this.flagContested[1] ? 1 : 0],
      ack: ackSeq,
      sq,
      bd,
      mid: this.matchId,
    };
  }

  applyCompact(snap) {
    if (!snap || !Array.isArray(snap.sq)) return;
    this.simTime = (snap.t || 0) / 10;
    this.winner = snap.w ?? -1;
    if (snap.mid != null) this.matchId = snap.mid;
    if (snap.fp) {
      this.flagProgress[0] = snap.fp[0] / 1000;
      this.flagProgress[1] = snap.fp[1] / 1000;
    }
    if (snap.fc) {
      this.flagContested[0] = !!snap.fc[0];
      this.flagContested[1] = !!snap.fc[1];
    }
    if (Array.isArray(snap.bd)) {
      for (let i = 0; i < this.buildings.length && i < snap.bd.length; i++) {
        const b = this.buildings[i], d = snap.bd[i];
        b.owner = d[0];
        b.hold = (d[1] ?? 100) / 100 * BUILDING_HP;
        b.hitBy = d[2] ?? -1;
      }
    }
    for (let i = 0; i < this.squads.length && i < snap.sq.length; i++) {
      const s = this.squads[i];
      const d = snap.sq[i];
      const tx = d[0] / 10, tz = d[1] / 10;
      s.netX = tx; s.netZ = tz; s.netFace = d[2] / 100;
      // Snap immediately if far (e.g. respawn or initial load)
      if (Math.hypot(tx - s.x, tz - s.z) > 12) {
        s.x = tx; s.z = tz; s.y = heightAt(tx, tz); s.face = s.netFace;
      }
      const mask = d[3];
      const flags = d[4];
      s.cover = !!(flags & 1);
      s.moving = !!(flags & 2);
      s.firing = !!(flags & 4);
      if (d.length > 4 && snap.v === 7) {
        s.team = (flags & 8) ? 1 : 0;
        s.spawned = !!(flags & 16);
      }
      s.respawnTimer = (d[5] || 0) / 10;
      s.fireTarget = d.length > 6 && d[6] != null ? d[6] : -1;
      s.fireBuilding = d.length > 7 && d[7] != null ? d[7] : -1;
      s.alive = mask > 0;
      for (let j = 0; j < s.soldiers.length; j++) {
        const wasAlive = s.soldiers[j].alive;
        const nowAlive = !!(mask & (1 << j));
        s.soldiers[j].alive = nowAlive;
        if (!s.spawned) s.soldiers[j].deathT = 1;
        else if (wasAlive && !nowAlive) s.soldiers[j].deathT = 0.01;
        if (!wasAlive && nowAlive) s.soldiers[j].deathT = 0;
      }
    }
  }

  // Smooth interpolation on Guest client between host snapshots
  stepClientVisuals(dt) {
    dt = Math.min(dt, 0.08);
    for (const s of this.squads) {
      if (s.netX !== undefined) {
        const k = Math.min(1, dt * 10);
        s.x += (s.netX - s.x) * k;
        s.z += (s.netZ - s.z) * k;
        s.y = heightAt(s.x, s.z);
        s.face += angleDiff(s.face, s.netFace) * k;
      }
      for (const u of s.soldiers) {
        if (!u.alive) {
          u.deathT = Math.min(1, u.deathT + dt * 2.5);
          continue;
        }
        const targetProne = s.cover ? 1 : 0;
        u.prone += (targetProne - u.prone) * Math.min(1, dt * 12);
        if (Math.abs(targetProne - u.prone) < 0.005) u.prone = targetProne;
        u.recoil = Math.max(0, u.recoil - dt * 5);
        if (s.moving) u.stride += dt * (s.cover ? 4.2 : 8.5);
      }
    }
  }

  serializeFull() {
    return {
      v: 7,
      simTime: this.simTime,
      winner: this.winner,
      flagProgress: [...this.flagProgress],
      aiEnabled: this.aiEnabled,
      buildings: this.buildings.map(b => ({ owner: b.owner, hold: Math.round(b.hold) })),
      squads: this.squads.map(s => ({
        team: s.team, spawned: s.spawned,
        x: s.x, z: s.z, face: s.face, cover: s.cover, alive: s.alive,
        respawnTimer: s.respawnTimer, targetId: s.targetId, buildingTarget: s.buildingTarget,
        path: s.path.slice(0, 6),
        hp: s.soldiers.map(u => Math.round(u.hp)),
      })),
    };
  }

  // Only r7 saves map onto the building layout. Older saves (15 squads per side, rear respawn)
  // cannot map cleanly, so the caller starts a fresh match instead.
  loadFull(data) {
    if (!data || data.v !== 7 || !Array.isArray(data.squads) || !Array.isArray(data.buildings)) return false;
    if (data.squads.length !== BUILDINGS.length || data.buildings.length !== BUILDINGS.length) return false;
    this.reset(42);
    this.simTime = data.simTime || 0;
    this.winner = data.winner ?? -1;
    if (Array.isArray(data.flagProgress)) this.flagProgress = [...data.flagProgress];
    if (typeof data.aiEnabled === 'boolean') this.aiEnabled = data.aiEnabled;
    this.buildings.forEach((b, i) => {
      const d = data.buildings[i] || {};
      b.owner = [-1, 0, 1].includes(d.owner) ? d.owner : b.owner;
      b.hold = Number.isFinite(d.hold) ? clamp(d.hold, 1, BUILDING_HP) : BUILDING_HP;
    });
    this.squads.forEach((s, i) => {
      const d = data.squads[i];
      if (!d) return;
      s.team = d.team === 1 ? 1 : 0;
      s.spawned = !!d.spawned;
      if (Number.isFinite(d.x) && Number.isFinite(d.z)) { s.x = d.x; s.z = d.z; s.y = heightAt(s.x, s.z); }
      s.face = d.face || 0;
      s.cover = !!d.cover;
      s.alive = !!d.alive && s.spawned;
      s.respawnTimer = d.respawnTimer || 0;
      s.targetId = d.targetId ?? -1;
      s.buildingTarget = d.buildingTarget ?? -1;
      s.path = Array.isArray(d.path) ? d.path : [];
      if (!s.spawned) { this.despawnSquad(s); return; }
      if (Array.isArray(d.hp)) {
        for (let j = 0; j < s.soldiers.length && j < d.hp.length; j++) {
          s.soldiers[j].hp = d.hp[j];
          s.soldiers[j].alive = d.hp[j] > 0;
          s.soldiers[j].deathT = d.hp[j] > 0 ? 0 : 1;
        }
      }
      if (!s.alive) for (const u of s.soldiers) { u.alive = false; u.deathT = 1; }
    });
    return true;
  }

}
