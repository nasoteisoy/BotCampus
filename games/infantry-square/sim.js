// Infantry Square r3 — Core Simulation, Combat, Capture-the-Flag, Far-Behind Respawn, AI & Serialization
import { MAP, heightAt, isWalkable, hasLineOfSight, nearCover, findPath, isInEnemySpawn, isInOwnSpawn, isRiverWater, keepOutOfRiver, riverCenterZ, HILLS } from './map.js?v=r4';
import { UNIT_TYPES, ARMY_ROSTER } from './units.js?v=r4';

export const CAPTURE_TIME = 10.0;   // seconds uncontested to capture enemy flag
export const RESPAWN_DELAY = 12.0;  // seconds before wiped squad respawns far behind allied flag
export const COVER_SPEED = 0.35;    // prone crawl speed multiplier
export const COVER_DMG_MULT = 0.50; // prone damage multiplier (50% reduction)
export const PROP_COVER_MULT = 0.65;// terrain cover damage multiplier (35% reduction)
export const SIM_SCALE = 0.5;       // r4: the battle runs at half speed (movement, fire, capture, respawn)
export const MOVE_MODES = ['crawl', 'move', 'contact'];
const GROUP_SPACING = 4.8;
const STRAGGLE_DIST = 7.0;          // leaders wait when a member falls this far behind its slot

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
    this.groups = [];
    this.nextGroupId = 1;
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
    this.groups = [];
    this.nextGroupId = 1;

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
          groupId: -1,
          mode: 'move',
          arrived: false,
          contactHold: false,
          soldiers,
        });
      }
    }
    this.makeStartingGroups();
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

  // ---------------- Groups ----------------
  // Starting layout: 3 groups of 5 per side, one lined up toward each lane.
  makeStartingGroups() {
    const lanes = [
      { lane: 'west', x: -43 },
      { lane: 'center', x: 0 },
      { lane: 'east', x: 43 },
    ];
    // Mixed composition per lane group (roster indices chosen for a mix of unit types)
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
        const slots = [[-GROUP_SPACING, -2.4], [0, -2.4], [GROUP_SPACING, -2.4], [-GROUP_SPACING * 0.5, 2.4], [GROUP_SPACING * 0.5, 2.4]];
        members.forEach((q, i) => {
          const [lx, lz] = slots[i] || [0, 0];
          // local -lz is forward (toward enemy). Blue forward is -Z, Red forward is +Z.
          q.x = ln.x * sign + lx * sign;
          q.z = (52 + lz) * sign;
          q.y = heightAt(q.x, q.z);
          q.lane = ln.lane;
        });
        this.createGroup(team, members.map(q => q.id), li);
      });
    }
  }

  createGroup(team, ids, symbol = null) {
    const id = this.nextGroupId++;
    if (symbol == null) {
      const usedSym = new Set(this.groups.filter(g => g.team === team).map(g => g.symbol));
      symbol = 0;
      while (usedSym.has(symbol)) symbol++;
    }
    const g = { id, team, symbol, members: [...ids], path: [], dest: null, mode: 'move', face: team === 0 ? Math.PI : 0, slots: {}, ax: 0, az: 0, column: false };
    for (const sid of ids) {
      const q = this.squads[sid];
      if (!q || q.team !== team) continue;
      if (q.groupId >= 0) this.removeFromGroup(q);
      q.groupId = id;
    }
    g.members = ids.filter(sid => this.squads[sid] && this.squads[sid].groupId === id);
    this.groups.push(g);
    this.assignSlots(g, true);
    const c = this.groupCenter(g);
    g.ax = c.x; g.az = c.z;
    return g;
  }

  removeFromGroup(q) {
    const g = this.groups.find(g => g.id === q.groupId);
    q.groupId = -1;
    if (!g) return;
    g.members = g.members.filter(id => id !== q.id);
    if (g.members.length < 2) {
      for (const id of g.members) { const m = this.squads[id]; if (m) m.groupId = -1; }
      this.groups = this.groups.filter(x => x !== g);
    }
  }

  groupOf(q) { return q && q.groupId >= 0 ? this.groups.find(g => g.id === q.groupId) || null : null; }

  groupAliveMembers(g) { return g.members.map(id => this.squads[id]).filter(q => q && q.alive); }

  groupCenter(g) {
    const ms = this.groupAliveMembers(g);
    const list = ms.length ? ms : g.members.map(id => this.squads[id]).filter(Boolean);
    if (!list.length) return { x: g.ax, z: g.az };
    let x = 0, z = 0;
    for (const q of list) { x += q.x; z += q.z; }
    return { x: x / list.length, z: z / list.length };
  }

  // Expand a selection so that any grouped squad brings its whole group.
  expandGroups(ids, team) {
    const out = new Set();
    for (const id of ids) {
      const q = this.squads[id];
      if (!q || q.team !== team) continue;
      const g = this.groupOf(q);
      if (g) for (const m of g.members) out.add(m);
      else out.add(q.id);
    }
    return [...out];
  }

  orderGroup(ids, team) {
    if (this.winner !== -1) return null;
    const list = [...new Set(ids)].map(id => this.squads[id]).filter(q => q && q.team === team);
    if (list.length < 2) return null;
    return this.createGroup(team, list.map(q => q.id));
  }

  orderUngroup(ids, team) {
    const done = new Set();
    for (const id of ids) {
      const q = this.squads[id];
      if (!q || q.team !== team) continue;
      const g = this.groupOf(q);
      if (!g || done.has(g.id)) continue;
      done.add(g.id);
      for (const m of g.members) { const mq = this.squads[m]; if (mq) mq.groupId = -1; }
      this.groups = this.groups.filter(x => x !== g);
    }
  }

  // Assign formation slots (local offsets). keepRelative keeps current arrangement when grouping in place.
  assignSlots(g, keepRelative = false) {
    const ms = g.members.map(id => this.squads[id]).filter(Boolean);
    const n = ms.length;
    g.slots = {};
    if (keepRelative) {
      const c = this.groupCenter(g);
      const cf = Math.cos(g.face), sf = Math.sin(g.face);
      for (const q of ms) {
        const dx = q.x - c.x, dz = q.z - c.z;
        // inverse rotation of slotWorld
        g.slots[q.id] = [dx * cf - dz * sf, dx * sf + dz * cf];
      }
      return;
    }
    const order = [...ms].sort((a, b) => a.id - b.id);
    if (g.column) {
      order.forEach((q, i) => { g.slots[q.id] = [(i % 2 === 0 ? -1.7 : 1.7), (i - (n - 1) / 2) * 3.9]; });
    } else {
      const cols = Math.min(3, n);
      const rows = Math.ceil(n / cols);
      order.forEach((q, i) => {
        const col = i % cols - (cols - 1) / 2;
        const row = Math.floor(i / cols) - (rows - 1) / 2;
        g.slots[q.id] = [col * GROUP_SPACING, row * GROUP_SPACING];
      });
    }
  }

  slotWorld(g, q, ax = g.ax, az = g.az) {
    const [lx, lz] = g.slots[q.id] || [0, 0];
    const cf = Math.cos(g.face), sf = Math.sin(g.face);
    return { x: ax + lx * cf + lz * sf, z: az - lx * sf + lz * cf };
  }

  groupSpeed(g) {
    let min = Infinity;
    for (const q of this.groupAliveMembers(g)) min = Math.min(min, UNIT_TYPES[q.type].speed);
    return min === Infinity ? 3 : min;
  }

  narrowAt(x, z) {
    // chokepoint if blocked terrain is close on both sides across X or across Z
    const probe = (dx, dz) => {
      for (let d = 2; d <= 9; d += 1.5) if (!isWalkable(x + dx * d, z + dz * d, -1)) return d;
      return 99;
    };
    const w = probe(1, 0) + probe(-1, 0);
    return w < 17;
  }

  // ---------------- Orders ----------------
  orderMove(squadIds, tx, tz, team, mode = 'move') {
    if (this.winner !== -1) return;
    if (!MOVE_MODES.includes(mode)) mode = 'move';
    const ids = this.expandGroups(squadIds, team);
    const list = ids.map(id => this.squads[id]).filter(q => q && q.alive);
    if (!list.length) return;
    tx = clamp(tx, -MAP.HALF_W + 3.5, MAP.HALF_W - 3.5);
    tz = clamp(tz, -MAP.HALF_L + 3.5, MAP.HALF_L - 3.5);

    const groupsDone = new Set();
    const singles = [];
    for (const q of list) {
      const g = this.groupOf(q);
      if (g && this.groupAliveMembers(g).length >= 1) groupsDone.add(g);
      else singles.push(q);
    }
    // ungrouped squads spread around the destination
    const cols = Math.ceil(Math.sqrt(singles.length || 1));
    singles.forEach((q, idx) => {
      const col = idx % cols - (cols - 1) * 0.5;
      const row = Math.floor(idx / cols) - (Math.ceil(singles.length / cols) - 1) * 0.5;
      const gx = clamp(tx + col * GROUP_SPACING, -MAP.HALF_W + 3.5, MAP.HALF_W - 3.5);
      const gz = clamp(tz + row * GROUP_SPACING, -MAP.HALF_L + 3.5, MAP.HALF_L - 3.5);
      q.targetId = -1;
      q.mode = mode;
      q.arrived = false;
      q.orderedMove = true;
      q.contactHold = false;
      q.path = findPath(q.x, q.z, gx, gz, team);
    });
    // groups: shared route from the group anchor, formation kept along the way
    let gi = 0;
    for (const g of groupsDone) {
      const c = this.groupCenter(g);
      g.ax = c.x; g.az = c.z;
      const off = groupsDone.size > 1 ? (gi++ - (groupsDone.size - 1) / 2) * 12 : 0;
      const dx = tx - c.x, dz = tz - c.z;
      const dl = Math.hypot(dx, dz) || 1;
      const gx = clamp(tx + (-dz / dl) * off, -MAP.HALF_W + 6, MAP.HALF_W - 6);
      const gz = clamp(tz + (dx / dl) * off, -MAP.HALF_L + 6, MAP.HALF_L - 6);
      g.dest = { x: gx, z: gz };
      g.mode = mode;
      g.path = findPath(g.ax, g.az, gx, gz, team);
      g.face = Math.atan2(dx, dz);
      g.column = false;
      this.assignSlots(g, false);
      for (const q of this.groupAliveMembers(g)) {
        q.targetId = -1;
        q.mode = mode;
        q.arrived = false;
        q.orderedMove = true;
        q.contactHold = false;
        q.path = [];
      }
    }
  }

  orderAttack(squadIds, targetId, team) {
    if (this.winner !== -1) return;
    const tgt = this.squads[targetId];
    if (!tgt || tgt.team === team || !tgt.alive) return;
    if (isInOwnSpawn(tgt.team, tgt.x, tgt.z)) return;
    for (const id of this.expandGroups(squadIds, team)) {
      const q = this.squads[id];
      if (!q || !q.alive) continue;
      const g = this.groupOf(q);
      if (g) g.path = [];
      q.targetId = targetId;
      q.contactHold = false;
      q.arrived = false;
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
    else if (order.kind === 'group') this.orderGroup(order.ids || [], team);
    else if (order.kind === 'ungroup') this.orderUngroup(order.ids || [], team);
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
        // March out of the far-behind spawn; grouped squads rejoin their group
        const g = this.groupOf(s);
        const mates = g ? this.groupAliveMembers(g).filter(q => q !== s) : [];
        if (mates.length) {
          const c = this.groupCenter({ ...g, members: mates.map(q => q.id) });
          s.rejoin = true;
          s.path = findPath(s.x, s.z, c.x, c.z, s.team);
        } else {
          s.rejoin = false;
          const rallyX = clamp(slotX * 0.85, -36, 36);
          const rallyZ = MAP.RALLY_Z[s.team];
          s.path = findPath(s.x, s.z, rallyX, rallyZ, s.team);
        }
        if (this.cb.onRespawn) this.cb.onRespawn(s);
      }
    }
  }

  stepMovement(dt) {
    this.stepGroups(dt);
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

      const g = this.groupOf(s);
      const grouped = !!(g && !s.rejoin && s.targetId < 0);
      let baseSpd = grouped ? this.groupSpeed(g) : def.speed;
      const spd = baseSpd * (s.cover ? COVER_SPEED : 1.0);
      s.moving = false;

      // Contact mode: stop and take cover once an enemy is in sight
      if (s.mode === 'contact' && !s.contactHold && (s.path.length || (g && g.path.length)) && this.enemyInSight(s)) {
        s.contactHold = true;
        s.path = [];
        if (g) g.path = [];
      }
      if (s.contactHold) { s.path = []; }

      if (grouped && !s.contactHold) {
        s.path = [];
        this.moveGroupedMember(s, g, spd, dt);
      } else if (s.rejoin && g) {
        // catch up with the group, then fall back into formation
        const c = this.groupCenter({ ...g, members: g.members.filter(id => id !== s.id) });
        if (!s.path.length && Math.hypot(c.x - s.x, c.z - s.z) > 6) s.path = findPath(s.x, s.z, c.x, c.z, s.team);
        if (Math.hypot(c.x - s.x, c.z - s.z) < 9) { s.rejoin = false; s.path = []; }
      }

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

      if (s.orderedMove && !s.moving && s.targetId < 0 && !s.path.length && !(grouped && g.path.length)) s.arrived = true;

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

  // Auto cover: prone while fighting; Crawl stays prone the whole way; Move takes cover on arrival;
  // Contact stops and takes cover on contact.
  updateCover() {
    for (const s of this.squads) {
      if (!s.alive) continue;
      const fighting = s.firing || s.underFireT > 0;
      let cover = fighting;
      if (s.mode === 'crawl') cover = true;
      if (s.mode === 'move' && s.arrived && !s.moving && !s.path.length) cover = true;
      // Move order: travel upright, take cover only on arrival
      if (s.mode === 'move' && s.orderedMove && !s.arrived && s.targetId < 0 && !s.rejoin) cover = false;
      if (s.contactHold) cover = true;
      if (isInOwnSpawn(s.team, s.x, s.z)) cover = false;
      s.cover = cover;
    }
  }

  stepGroups(dt) {
    for (const g of this.groups) {
      const ms = this.groupAliveMembers(g).filter(q => !q.rejoin && q.targetId < 0 && !q.contactHold);
      if (!ms.length || !g.path.length) continue;
      // contact mode: if any member made contact, the group holds
      if (g.mode === 'contact' && ms.some(q => this.enemyInSight(q))) {
        for (const q of ms) q.contactHold = true;
        g.path = [];
        continue;
      }
      const wp = g.path[0];
      const dx = wp.x - g.ax, dz = wp.z - g.az;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.8) { g.path.shift(); if (!g.path.length) for (const q of ms) q.arrived = true; continue; }
      const wantFace = Math.atan2(dx, dz);
      g.face += angleDiff(g.face, wantFace) * Math.min(1, dt * 4);

      // squeeze into a column through narrow spots (bridges, passages)
      const narrow = this.narrowAt(g.ax, g.az);
      if (narrow !== g.column) { g.column = narrow; this.assignSlots(g, false); }

      // leaders wait for stragglers
      let lag = 0;
      for (const q of ms) {
        const sl = this.slotWorld(g, q);
        lag = Math.max(lag, Math.hypot(sl.x - q.x, sl.z - q.z));
      }
      if (lag > STRAGGLE_DIST) continue;
      let spd = this.groupSpeed(g);
      const anyCover = ms.some(q => q.cover);
      if (anyCover) spd *= COVER_SPEED;
      if (lag > STRAGGLE_DIST * 0.55) spd *= 0.5;
      const stepDist = Math.min(dist, spd * dt);
      const nx = g.ax + (dx / dist) * stepDist;
      const nz = g.az + (dz / dist) * stepDist;
      if (!isInEnemySpawn(g.team, nx, nz)) { g.ax = nx; g.az = nz; }
      else g.path = [];
    }
  }

  moveGroupedMember(s, g, spd, dt) {
    const slot = this.slotWorld(g, s);
    let tx = slot.x, tz = slot.z;
    if (!isWalkable(tx, tz, s.team)) { tx = g.ax; tz = g.az; }
    const dx = tx - s.x, dz = tz - s.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.35) return;
    // members may use their own speed to catch up, but never lead the group pace by much
    const own = UNIT_TYPES[s.type].speed * (s.cover ? COVER_SPEED : 1);
    const pace = Math.min(own, Math.max(spd, spd * 1.35));
    const stepDist = Math.min(d, pace * dt * (d > 3 ? 1.25 : 1));
    const nx = s.x + (dx / d) * stepDist;
    const nz = s.z + (dz / d) * stepDist;
    if (isWalkable(nx, nz, s.team) || isWalkable(nx, s.z, s.team)) {
      if (isWalkable(nx, nz, s.team)) { s.x = nx; s.z = nz; }
      else if (isWalkable(nx, s.z, s.team)) s.x = nx;
      s.y = heightAt(s.x, s.z);
      s.moving = true;
      const wf = Math.atan2(dx, dz);
      s.face += angleDiff(s.face, wf) * Math.min(1, dt * 8);
    } else if (!s.path.length) {
      // blocked: route around toward the slot
      s.path = findPath(s.x, s.z, tx, tz, s.team);
    }
    if (g.path.length) s.arrived = false;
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
  // Uses its 3 starting lane groups: one group defends the flag when threatened, the others
  // advance down their lanes. Groups use Contact mode on the approach (stop and cover when
  // they meet the enemy) and Move mode for the final push onto the flag.
  stepAI() {
    const redFlag = MAP.FLAG_POS[1];
    const blueFlag = MAP.FLAG_POS[0];
    const threatsNearHome = this.squads.filter(
      q => q.team === 0 && q.alive && Math.hypot(q.x - redFlag.x, q.z - redFlag.z) < 36
    );
    const laneX = { west: -43, center: 0, east: 43 };
    const groups = this.groups.filter(g => g.team === 1);
    const grouped = new Set();
    for (const g of groups) for (const id of g.members) grouped.add(id);

    let defender = null;
    if (threatsNearHome.length) {
      let bd = Infinity;
      for (const g of groups) {
        const c = this.groupCenter(g);
        const d = Math.hypot(c.x - redFlag.x, c.z - redFlag.z);
        if (d < bd) { bd = d; defender = g; }
      }
    }

    for (const g of groups) {
      const ms = this.groupAliveMembers(g);
      if (!ms.length) continue;
      const c = this.groupCenter(g);
      const lane = ms[0].lane === 'guard' ? 'center' : ms[0].lane;
      if (g === defender) {
        const tgt = threatsNearHome.slice().sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[0];
        if (tgt && ms.some(q => q.targetId !== tgt.id)) this.orderAttack([ms[0].id], tgt.id, 1);
        continue;
      }
      const busy = g.path.length || ms.some(q => q.moving || q.firing || q.rejoin);
      if (busy) continue;
      // advance to next lane waypoint beyond current position, else the enemy flag
      const lx = laneX[lane] ?? 0;
      const wps = [{ x: lx, z: -18 }, { x: lx, z: 18 }, { x: lx * 0.55, z: 44 }, blueFlag];
      let next = blueFlag;
      for (const wp of wps) if (wp.z > c.z + 8) { next = wp; break; }
      const mode = next === blueFlag ? 'move' : 'contact';
      this.orderMove([ms[0].id], next.x, next.z, 1, mode);
    }

    // Ungrouped red squads: fall back to simple lane advance
    for (const s of this.squads) {
      if (s.team !== 1 || !s.alive || grouped.has(s.id)) continue;
      if (threatsNearHome.length && Math.hypot(s.x - redFlag.x, s.z - redFlag.z) < 40) {
        this.orderAttack([s.id], threatsNearHome[0].id, 1);
        continue;
      }
      if (!s.path.length && !s.moving && !s.firing) {
        const lx = laneX[s.lane] ?? 0;
        const next = s.z < 30 ? { x: lx, z: Math.min(30, s.z + 30) } : blueFlag;
        this.orderMove([s.id], next.x, next.z, 1, next === blueFlag ? 'move' : 'contact');
      }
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
      gr: this.groups.map(g => [g.id, g.team, g.symbol, ...g.members]),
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
      s.groupId = -1;
      s.alive = mask > 0;
      for (let j = 0; j < s.soldiers.length; j++) {
        const wasAlive = s.soldiers[j].alive;
        const nowAlive = !!(mask & (1 << j));
        s.soldiers[j].alive = nowAlive;
        if (wasAlive && !nowAlive) s.soldiers[j].deathT = 0.01;
        if (!wasAlive && nowAlive) s.soldiers[j].deathT = 0;
      }
    }
    if (Array.isArray(snap.gr)) {
      this.groups = snap.gr.map(a => ({ id: a[0], team: a[1], symbol: a[2], members: a.slice(3), path: [], slots: {}, ax: 0, az: 0, face: 0 }));
      for (const g of this.groups) for (const id of g.members) if (this.squads[id]) this.squads[id].groupId = g.id;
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
      v: 4,
      nextGroupId: this.nextGroupId,
      groups: this.groups.map(g => ({ id: g.id, team: g.team, symbol: g.symbol, members: [...g.members], path: g.path.slice(0, 8), dest: g.dest, mode: g.mode, face: g.face, ax: g.ax, az: g.az, slots: g.slots, column: g.column })),
      simTime: this.simTime,
      winner: this.winner,
      flagProgress: [...this.flagProgress],
      aiEnabled: this.aiEnabled,
      squads: this.squads.map(s => ({
        x: s.x, z: s.z, face: s.face, cover: s.cover, alive: s.alive,
        respawnTimer: s.respawnTimer, targetId: s.targetId,
        path: s.path.slice(0, 6),
        groupId: s.groupId, mode: s.mode, arrived: s.arrived, contactHold: s.contactHold, orderedMove: s.orderedMove, rejoin: !!s.rejoin,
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
      s.rejoin = !!d.rejoin;
      if (Array.isArray(d.hp)) {
        for (let j = 0; j < s.soldiers.length && j < d.hp.length; j++) {
          s.soldiers[j].hp = d.hp[j];
          s.soldiers[j].alive = d.hp[j] > 0;
          s.soldiers[j].deathT = d.hp[j] > 0 ? 0 : 1;
        }
      }
    }
    // Groups: r4 saves carry them; older r3 saves keep the 3 starting groups from reset
    if (Array.isArray(data.groups)) {
      for (const q of this.squads) q.groupId = -1;
      this.groups = [];
      for (const gd of data.groups) {
        if (!gd || !Array.isArray(gd.members)) continue;
        const members = gd.members.filter(id => this.squads[id] && this.squads[id].team === gd.team);
        if (members.length < 2) continue;
        const g = { id: gd.id, team: gd.team, symbol: gd.symbol | 0, members, path: Array.isArray(gd.path) ? gd.path : [], dest: gd.dest || null, mode: gd.mode || 'move', face: gd.face || 0, slots: gd.slots || {}, ax: gd.ax || 0, az: gd.az || 0, column: !!gd.column };
        for (const id of members) this.squads[id].groupId = g.id;
        if (!gd.slots) this.assignSlots(g, true);
        this.groups.push(g);
      }
      this.nextGroupId = data.nextGroupId || (this.groups.reduce((m, g) => Math.max(m, g.id), 0) + 1);
    }
    return true;
  }
}
