// Infantry Square r3 — Core Simulation, Combat, Capture-the-Flag, Far-Behind Respawn, AI & Serialization
import { MAP, heightAt, isWalkable, hasLineOfSight, nearCover, findPath, isInEnemySpawn, isInOwnSpawn, isRiverWater, keepOutOfRiver, riverCenterZ, HILLS } from './map.js?v=r5';
import { UNIT_TYPES, ARMY_ROSTER } from './units.js?v=r5';

export const CAPTURE_TIME = 10.0;   // seconds uncontested to capture enemy flag
export const RESPAWN_DELAY = 12.0;  // seconds before wiped squad respawns far behind allied flag
export const COVER_SPEED = 0.35;    // prone crawl speed multiplier
export const COVER_DMG_MULT = 0.50; // prone damage multiplier (50% reduction)
export const PROP_COVER_MULT = 0.65;// terrain cover damage multiplier (35% reduction)
export const SIM_SCALE = 0.5;       // r4: the battle runs at half speed (movement, fire, capture, respawn)
export const MOVE_MODES = ['crawl', 'move', 'contact'];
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

    let id = 0;
    for (let team = 0; team < 2; team++) {
      const sign = team === 0 ? 1 : -1;
      for (let i = 0; i < ARMY_ROSTER.length; i++) {
        const r = ARMY_ROSTER[i];
        const def = UNIT_TYPES[r.type];
        const x = r.x * sign;
        const z = r.z * sign;
        const face = team === 0 ? Math.PI : 0; // Blue faces -Z (north), Red faces +Z (south)
        const soldiers = def.slots.map(([lx, lz], si) => ({
          idx: si,
          lx, lz,
          hp: def.hp,
          maxHp: def.hp,
          alive: true,
          cd: this.rr(0.15, def.fireRate),
          recoil: 0,
          deathT: 0,
          stride: this.rr(0, Math.PI * 2),
          prone: 0,
        }));
        this.squads.push({
          id: id++,
          rosterIdx: i,
          team,
          type: r.type,
          lane: r.lane,
          x, z,
          y: heightAt(x, z),
          face,
          path: [],
          targetId: -1,
          fireTarget: -1,
          cover: false,
          alive: true,
          respawnTimer: 0,
          moving: false,
          firing: false,
          inPropCover: false,
          underFireT: 0,
          mode: 'move',
          arrived: false,
          contactHold: false,
          soldiers,
        });
      }
    }
    this.placeStartingSquads();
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

  // Starting layout: 5 individual squads per side lined up toward each lane.
  placeStartingSquads() {
    const lanes = [
      { lane: 'west', x: -43 },
      { lane: 'center', x: 0 },
      { lane: 'east', x: 43 },
    ];
    // Mixed composition per lane (roster indices chosen for a mix of unit types)
    const comp = {
      west:   ['scout', 'rifle', 'heavy', 'sniper', 'rifle'],
      center: ['rifle', 'rifle', 'heavy', 'rocket', 'sniper'],
      east:   ['scout', 'rifle', 'heavy', 'scout', 'rocket'],
    };
    for (let team = 0; team < 2; team++) {
      const sign = team === 0 ? 1 : -1;
      const pool = this.squads.filter(q => q.team === team);
      const used = new Set();
      lanes.forEach((ln, li) => {
        const members = [];
        for (const type of comp[ln.lane]) {
          const q = pool.find(q => q.type === type && !used.has(q.id));
          if (q) { used.add(q.id); members.push(q); }
        }
        // formation: 3 in front row, 2 behind, facing the enemy
        const slots = [[-FORMATION_SPACING, -2.4], [0, -2.4], [FORMATION_SPACING, -2.4], [-FORMATION_SPACING * 0.5, 2.4], [FORMATION_SPACING * 0.5, 2.4]];
        members.forEach((q, i) => {
          const [lx, lz] = slots[i] || [0, 0];
          // local -lz is forward (toward enemy). Blue forward is -Z, Red forward is +Z.
          q.x = ln.x * sign + lx * sign;
          q.z = (52 + lz) * sign;
          q.y = heightAt(q.x, q.z);
          q.lane = ln.lane;
        });
      });
    }
  }

  // Only the selected squads of this team receive an order.
  ownSquadIds(ids, team) {
    return [...new Set(ids)].filter(id => {
      const q = this.squads[id];
      return q && q.team === team;
    });
  }

  // ---------------- Orders ----------------
  orderMove(squadIds, tx, tz, team, mode = 'move') {
    if (this.winner !== -1) return;
    if (!MOVE_MODES.includes(mode)) mode = 'move';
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
      q.mode = mode;
      q.arrived = false;
      q.orderedMove = true;
      q.contactHold = false;
      q.path = findPath(q.x, q.z, dest.x, dest.z, team);
    }
  }

  orderAttack(squadIds, targetId, team) {
    if (this.winner !== -1) return;
    const tgt = this.squads[targetId];
    if (!tgt || tgt.team === team || !tgt.alive) return;
    if (isInOwnSpawn(tgt.team, tgt.x, tgt.z)) return;
    for (const id of this.ownSquadIds(squadIds, team)) {
      const q = this.squads[id];
      if (!q || !q.alive) continue;
      q.targetId = targetId;
      q.contactHold = false;
      q.arrived = false;
      q.orderedMove = false;
      const def = UNIT_TYPES[q.type];
      const d = Math.hypot(tgt.x - q.x, tgt.z - q.z);
      if (d > def.range * 0.9 || !hasLineOfSight(q.x, q.z, tgt.x, tgt.z)) {
        q.path = findPath(q.x, q.z, tgt.x, tgt.z, team);
      } else {
        q.path = [];
      }
    }
  }

  applyOrder(order, team) {
    if (!order || !order.kind) return;
    if (order.kind === 'move') this.orderMove(order.ids || [], order.x, order.z, team, order.mode || 'move');
    else if (order.kind === 'attack') this.orderAttack(order.ids || [], order.targetId, team);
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

    this.stepRespawns(dt / SIM_SCALE); // respawn wait stays 12 real seconds
    this.stepMovement(dt);
    this.stepCombat(dt);
    this.stepFlags(dt);
  }

  stepRespawns(dt) {
    for (const s of this.squads) {
      if (s.alive) continue;
      s.respawnTimer -= dt;
      if (s.respawnTimer <= 0) {
        const def = UNIT_TYPES[s.type];
        // Spread respawn X across the far-behind staging pad
        const slotX = ((s.rosterIdx % 5) - 2) * 8.5 + (s.team === 0 ? 0 : 0);
        const slotZ = MAP.SPAWN_Z[s.team] + (Math.floor(s.rosterIdx / 5) - 1) * 3.5;
        s.x = clamp(slotX, -42, 42);
        s.z = clamp(slotZ, -MAP.HALF_L + 4, MAP.HALF_L - 4);
        s.y = heightAt(s.x, s.z);
        s.face = s.team === 0 ? Math.PI : 0;
        s.alive = true;
        s.cover = false;
        s.targetId = -1;
        s.underFireT = 0;
        s.arrived = false;
        s.contactHold = false;
        for (const u of s.soldiers) {
          u.hp = def.hp;
          u.maxHp = def.hp;
          u.alive = true;
          u.deathT = 0;
          u.recoil = 0;
          u.prone = 0;
          u.cd = this.rr(0.2, def.fireRate);
        }
        // March out of the far-behind spawn to the rally line
        const rallyX = clamp(slotX * 0.85, -36, 36);
        const rallyZ = MAP.RALLY_Z[s.team];
        s.mode = 'move';
        s.orderedMove = true;
        s.path = findPath(s.x, s.z, rallyX, rallyZ, s.team);
        if (this.cb.onRespawn) this.cb.onRespawn(s);
      }
    }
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
        if (!tgt || !tgt.alive || isInOwnSpawn(tgt.team, tgt.x, tgt.z)) {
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

      const spd = def.speed * (s.cover ? COVER_SPEED : 1.0);
      s.moving = false;

      // Contact mode: stop and take cover once an enemy is in sight
      if (s.mode === 'contact' && !s.contactHold && s.path.length && this.enemyInSight(s)) {
        s.contactHold = true;
        s.path = [];
      }
      if (s.contactHold) { s.path = []; }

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
          // Enforce spawn protection barrier
          if (!isInEnemySpawn(s.team, nx, nz)) {
            s.x = nx;
            s.z = nz;
            s.y = heightAt(s.x, s.z);
            const wantFace = Math.atan2(dx, dz);
            s.face += angleDiff(s.face, wantFace) * Math.min(1, dt * 8);
            s.moving = true;
          } else {
            s.path = [];
          }
        }
      }

      if (s.orderedMove && !s.moving && s.targetId < 0 && !s.path.length) s.arrived = true;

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
        u.prone += (targetProne - u.prone) * Math.min(1, dt * 7);
        u.recoil = Math.max(0, u.recoil - dt * 5);
        if (s.moving) u.stride += dt * (s.cover ? 4.2 : 8.5);
      }
    }
    this.updateCover();
  }

  enemyInSight(s) {
    for (const e of this.squads) {
      if (e.team === s.team || !e.alive) continue;
      if (isInOwnSpawn(e.team, e.x, e.z)) continue;
      const d = Math.hypot(e.x - s.x, e.z - s.z);
      if (d <= this.effectiveRange(s, e) + 2 && hasLineOfSight(s.x, s.z, e.x, e.z)) return true;
    }
    return false;
  }

  // Cover comes only from the movement mode: Crawl stays prone; Move takes cover on arrival;
  // Contact takes cover when it stops for an enemy.
  updateCover() {
    for (const s of this.squads) {
      if (!s.alive) continue;
      let cover = false;
      if (s.mode === 'crawl') cover = true;
      else if (s.mode === 'move' && s.arrived && !s.moving && !s.path.length) cover = true;
      else if (s.mode === 'contact' && s.contactHold) cover = true;
      if (isInOwnSpawn(s.team, s.x, s.z)) cover = false;
      s.cover = cover;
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
      if (isInOwnSpawn(s.team, s.x, s.z)) { s.firing = false; s.fireTarget = -1; continue; }

      const def = UNIT_TYPES[s.type];
      let target = null;

      // Prefer explicit target if in range & LOS
      if (s.targetId >= 0) {
        const t = this.squads[s.targetId];
        if (t && t.alive && !isInOwnSpawn(t.team, t.x, t.z)) {
          const d = Math.hypot(t.x - s.x, t.z - s.z);
          if (d <= this.effectiveRange(s, t) && hasLineOfSight(s.x, s.z, t.x, t.z)) {
            target = t;
          }
        }
      }

      // Otherwise acquire nearest visible enemy in range
      if (!target) {
        let bestD = Infinity;
        for (const e of this.squads) {
          if (e.team === s.team || !e.alive) continue;
          if (isInOwnSpawn(e.team, e.x, e.z)) continue;
          const d = Math.hypot(e.x - s.x, e.z - s.z);
          if (d < bestD && d <= this.effectiveRange(s, e) && hasLineOfSight(s.x, s.z, e.x, e.z)) {
            bestD = d;
            target = e;
          }
        }
      }

      if (!target) {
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
      const hitChance = clamp(def.accuracy * movePenalty * proneBonus * hgBonus, 0.15, 0.92);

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

  applyDamage(targetSquad, victim, rawDmg, isExplosive) {
    if (!victim.alive || !targetSquad.alive) return;
    if (isInOwnSpawn(targetSquad.team, targetSquad.x, targetSquad.z)) return;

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
        targetSquad.respawnTimer = RESPAWN_DELAY;
        targetSquad.path = [];
        targetSquad.targetId = -1;
        targetSquad.firing = false;
        targetSquad.fireTarget = -1;
        targetSquad.moving = false;
      }
    }
  }

  applySplashDamage(attackerTeam, x, z, dmg, radius) {
    const r2 = radius * radius;
    for (const s of this.squads) {
      if (s.team === attackerTeam || !s.alive) continue;
      if (isInOwnSpawn(s.team, s.x, s.z)) continue;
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

  // ---------------- Tactical AI (Red Team = 1) ----------------
  // Each squad acts on its own: nearby squads defend the home flag when threatened, the others
  // advance down their lanes. Squads use Contact mode on the approach and Move mode for the
  // final push onto the flag.
  stepAI() {
    const redFlag = MAP.FLAG_POS[1];
    const blueFlag = MAP.FLAG_POS[0];
    const threatsNearHome = this.squads.filter(
      q => q.team === 0 && q.alive && Math.hypot(q.x - redFlag.x, q.z - redFlag.z) < 36
    );
    const laneX = { west: -43, center: 0, east: 43 };

    for (const s of this.squads) {
      if (s.team !== 1 || !s.alive) continue;
      if (threatsNearHome.length && Math.hypot(s.x - redFlag.x, s.z - redFlag.z) < 40) {
        const tgt = threatsNearHome.slice().sort((a, b) =>
          Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0];
        if (tgt && s.targetId !== tgt.id) this.orderAttack([s.id], tgt.id, 1);
        continue;
      }
      if (s.path.length || s.moving || s.firing) continue;
      const lx = laneX[s.lane] ?? 0;
      const spreadX = ((s.rosterIdx % 5) - 2) * 3.6;
      const spreadZ = (Math.floor(s.rosterIdx / 5) - 1) * 3.6;
      const wps = [{ x: lx, z: -18 }, { x: lx, z: 18 }, { x: lx * 0.55, z: 44 }];
      let next = null;
      for (const wp of wps) if (wp.z > s.z + 8) { next = wp; break; }
      if (next) this.orderMove([s.id], next.x + spreadX, next.z + spreadZ, 1, 'contact');
      else this.orderMove([s.id], blueFlag.x + spreadX, blueFlag.z + spreadZ, 1, 'move');
    }
  }

    // ---------------- Compact Sync & Full Save/Load ----------------
  serializeCompact(ackSeq = 0) {
    // Tiny payload (~1.5 KB) for smooth multiplayer RTDB sync
    const sq = this.squads.map(s => {
      let mask = 0;
      for (let i = 0; i < s.soldiers.length; i++) if (s.soldiers[i].alive) mask |= (1 << i);
      return [
        Math.round(s.x * 10),
        Math.round(s.z * 10),
        Math.round(s.face * 100),
        mask,
        (s.cover ? 1 : 0) | (s.moving ? 2 : 0) | (s.firing ? 4 : 0),
        Math.round(s.respawnTimer * 10),
        s.firing && s.fireTarget >= 0 ? s.fireTarget : -1,
      ];
    });
    return {
      t: Math.round(this.simTime * 10),
      w: this.winner,
      fp: [Math.round(this.flagProgress[0] * 1000), Math.round(this.flagProgress[1] * 1000)],
      fc: [this.flagContested[0] ? 1 : 0, this.flagContested[1] ? 1 : 0],
      ack: ackSeq,
      sq,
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
      s.respawnTimer = (d[5] || 0) / 10;
      s.fireTarget = d.length > 6 && d[6] != null ? d[6] : -1;
      s.alive = mask > 0;
      for (let j = 0; j < s.soldiers.length; j++) {
        const wasAlive = s.soldiers[j].alive;
        const nowAlive = !!(mask & (1 << j));
        s.soldiers[j].alive = nowAlive;
        if (wasAlive && !nowAlive) s.soldiers[j].deathT = 0.01;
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
        u.prone += ((s.cover ? 1 : 0) - u.prone) * Math.min(1, dt * 7);
        u.recoil = Math.max(0, u.recoil - dt * 5);
        if (s.moving) u.stride += dt * (s.cover ? 4.2 : 8.5);
      }
    }
  }

  serializeFull() {
    return {
      v: 5,
      simTime: this.simTime,
      winner: this.winner,
      flagProgress: [...this.flagProgress],
      aiEnabled: this.aiEnabled,
      squads: this.squads.map(s => ({
        x: s.x, z: s.z, face: s.face, cover: s.cover, alive: s.alive,
        respawnTimer: s.respawnTimer, targetId: s.targetId,
        path: s.path.slice(0, 6),
        mode: s.mode, arrived: s.arrived, contactHold: s.contactHold, orderedMove: s.orderedMove,
        hp: s.soldiers.map(u => Math.round(u.hp)),
      })),
    };
  }

  loadFull(data) {
    if (!data || !Array.isArray(data.squads)) return false;
    this.reset(42);
    this.simTime = data.simTime || 0;
    this.winner = data.winner ?? -1;
    if (Array.isArray(data.flagProgress)) this.flagProgress = [...data.flagProgress];
    if (typeof data.aiEnabled === 'boolean') this.aiEnabled = data.aiEnabled;
    for (let i = 0; i < this.squads.length && i < data.squads.length; i++) {
      const s = this.squads[i], d = data.squads[i];
      s.x = d.x; s.z = d.z; s.y = heightAt(s.x, s.z);
      s.face = d.face || 0;
      s.cover = !!d.cover;
      s.alive = !!d.alive;
      s.respawnTimer = d.respawnTimer || 0;
      s.targetId = d.targetId ?? -1;
      s.path = Array.isArray(d.path) ? d.path : [];
      s.mode = MOVE_MODES.includes(d.mode) ? d.mode : 'move';
      s.arrived = !!d.arrived;
      s.contactHold = !!d.contactHold;
      s.orderedMove = !!d.orderedMove;
      if (Array.isArray(d.hp)) {
        for (let j = 0; j < s.soldiers.length && j < d.hp.length; j++) {
          s.soldiers[j].hp = d.hp[j];
          s.soldiers[j].alive = d.hp[j] > 0;
          s.soldiers[j].deathT = d.hp[j] > 0 ? 0 : 1;
        }
      }
    }
    // Older saves: squads in a moving group stored their route on the group. Give each one
    // its own route to that destination; the groups themselves are discarded.
    if (Array.isArray(data.groups) && this.winner === -1) {
      for (const gd of data.groups) {
        if (!gd || !Array.isArray(gd.members) || !Array.isArray(gd.path) || !gd.path.length) continue;
        const end = gd.dest && Number.isFinite(gd.dest.x) && Number.isFinite(gd.dest.z) ? gd.dest : gd.path[gd.path.length - 1];
        if (!end || !Number.isFinite(end.x) || !Number.isFinite(end.z)) continue;
        const members = gd.members.map(id => this.squads[id]).filter(q =>
          q && q.alive && q.team === gd.team && q.targetId < 0 && !q.contactHold && !(data.squads[q.id] && data.squads[q.id].rejoin));
        if (members.length) this.orderMove(members.map(q => q.id), end.x, end.z, gd.team, gd.mode || 'move');
      }
    }
    this.updateCover();
    return true;
  }
}
