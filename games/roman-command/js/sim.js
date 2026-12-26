// Core 10,000-soldier Roman battlefield simulation:
// Slow coherent squares, human hesitation & courage, Leaders/Braves aura,
// General on horseback far back, and galloping Messengers.
import { WORLD_W, WORLD_H, SCENARIOS, buildArmySpecs } from "./scenarios.js";

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class BattleSim {
  constructor(scenarioId = "trebia", audio = null) {
    this.scenario = SCENARIOS[scenarioId] || SCENARIOS.trebia;
    this.audio = audio;
    this.time = 0;
    this.paused = false;
    this.speedMul = 1;
    this.outcome = null; // "victory" | "defeat" | null
    this.outcomeReason = "";

    // General on white horse far back on the ridge
    const gp = this.scenario.generalPos;
    this.general = {
      id: 0,
      side: "roman",
      type: "general",
      infoKey: "general",
      name: "You (Roman General)",
      isGeneral: true,
      nonCombatCount: true,
      x: gp.x,
      y: gp.y,
      tx: gp.x,
      ty: gp.y,
      angle: -Math.PI / 2,
      speed: 52,
      turnRate: 2.2,
      hp: 100,
      maxHp: 100,
      alive: true,
      moving: false,
      radius: 22
    };

    // Dispatch messengers pool (6 mounted riders)
    this.totalMessengers = 6;
    this.messengers = [];
    this.nextMessengerId = 1;
    this.unhorsedCooldowns = [];

    // Visual effects: projectiles, ring pulses, dust puffs, fallen marks
    this.projectiles = [];
    this.pulses = [];
    this.dust = [];
    this.fallen = [];

    // Build all 20,080+ soldiers
    this.units = buildArmySpecs(this.scenario.id).map((spec) => this._initUnit(spec));
    this.unitById = new Map(this.units.map((u) => [u.id, u]));

    // Enemy AI timer
    this._aiTimer = 1.2;
    this.ordersDelivered = 0;
    this.ordersSent = 0;

    // Initial counts
    this.romanAlive = 0;
    this.enemyAlive = 0;
    this.romanInitial = 0;
    this.enemyInitial = 0;
    this._recount();
    this.romanInitial = this.romanAlive;
    this.enemyInitial = this.enemyAlive;
  }

  _initUnit(spec) {
    const count = spec.maxMen;
    const aliveArr = new Uint8Array(count);
    aliveArr.fill(1);
    const phaseArr = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      phaseArr[i] = Math.random() * Math.PI * 2;
    }
    return {
      ...spec,
      aliveMen: count,
      aliveArr,
      phaseArr,
      casualtyPool: 0,
      order: "HOLD",
      pendingOrder: null,
      tx: spec.x,
      ty: spec.y,
      state: "HOLDING", // HOLDING | MARCHING | HESITATING | ENGAGING | MELEE | WAVERING | ROUTING
      encouraged: false,
      fireCooldown: Math.random() * 1.5,
      meleeTargetId: null,
      underFireTimer: 0,
      rallyGlow: 0,
      eliminated: false
    };
  }

  getAvailableMessengers() {
    const busy = this.messengers.length + this.unhorsedCooldowns.length;
    return Math.max(0, this.totalMessengers - busy);
  }

  // Direct General horse ride order (zero messenger delay)
  orderGeneralRide(tx, ty) {
    if (!this.general.alive || this.outcome) return false;
    this.general.tx = clamp(tx, 90, WORLD_W - 90);
    this.general.ty = clamp(ty, 90, WORLD_H - 90);
    this.general.moving = true;
    this.pulses.push({ x: this.general.tx, y: this.general.ty, color: "#3b82f6", r: 10, maxR: 46, life: 0.7, maxLife: 0.7 });
    if (this.audio) this.audio.playDispatch();
    return true;
  }

  // Dispatch a galloping messenger from the General's horse to a Roman unit!
  dispatchMessenger(unitId, order, tx = null, ty = null) {
    if (!this.general.alive || this.outcome) return { ok: false, reason: "Battle ended." };
    const unit = this.unitById.get(unitId);
    if (!unit || unit.side !== "roman" || unit.eliminated) {
      return { ok: false, reason: "Select a Roman unit first." };
    }
    if (this.getAvailableMessengers() <= 0) {
      return { ok: false, reason: "All 6 messengers are out riding! Wait for one to return." };
    }

    // Compute default target destination if none provided
    let destX = tx;
    let destY = ty;
    if (destX === null || destY === null) {
      if (order === "ADVANCE" || order === "ENGAGE") {
        // Advance toward nearest enemy or straight north
        const enemy = this._findNearestEnemy(unit);
        if (enemy) {
          destX = enemy.x;
          destY = enemy.y;
        } else {
          destX = unit.x;
          destY = Math.max(260, unit.y - 360);
        }
      } else if (order === "FALLBACK") {
        destX = unit.x;
        destY = Math.min(WORLD_H - 180, unit.y + 300);
      } else {
        destX = unit.x;
        destY = unit.y;
      }
    }

    destX = clamp(destX, 100, WORLD_W - 100);
    destY = clamp(destY, 100, WORLD_H - 100);

    const m = {
      id: this.nextMessengerId++,
      x: this.general.x,
      y: this.general.y,
      angle: Math.atan2(unit.y - this.general.y, unit.x - this.general.x),
      speed: 96,
      targetId: unit.id,
      order,
      tx: destX,
      ty: destY,
      returning: false,
      slowedTimer: 0
    };

    this.messengers.push(m);
    unit.pendingOrder = order;
    this.ordersSent++;
    if (this.audio) this.audio.playDispatch();
    return { ok: true, messenger: m };
  }

  _findNearestEnemy(unit, maxDist = Infinity) {
    let best = null;
    let bestD2 = maxDist * maxDist;
    for (let i = 0; i < this.units.length; i++) {
      const o = this.units[i];
      if (o.eliminated || o.side === unit.side || o.state === "ROUTING") continue;
      const dx = o.x - unit.x;
      const dy = o.y - unit.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = o;
      }
    }
    return best;
  }

  _inDeepRiver(x, y) {
    const r = this.scenario.river;
    if (!r) return false;
    if (Math.abs(y - r.y) > r.width * 0.5) return false;
    for (let i = 0; i < r.fords.length; i++) {
      if (Math.abs(x - r.fords[i]) <= r.fordWidth * 0.5) return false;
    }
    return true;
  }

  step(rawDt) {
    if (this.paused || this.outcome) return;
    const dt = Math.min(rawDt, 0.05) * this.speedMul;
    this.time += dt;

    this._updateGeneral(dt);
    this._updateMessengers(dt);
    this._updateEnemyAI(dt);
    this._updateUnits(dt);
    this._updateProjectiles(dt);
    this._updateEffects(dt);
    this._recount();
    this._checkOutcome();
  }

  _updateGeneral(dt) {
    const g = this.general;
    if (!g.alive) return;
    const dx = g.tx - g.x;
    const dy = g.ty - g.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 6) {
      g.moving = true;
      const want = Math.atan2(dy, dx);
      const diff = normAngle(want - g.angle);
      g.angle += clamp(diff, -g.turnRate * dt, g.turnRate * dt);
      const spd = this._inDeepRiver(g.x, g.y) ? g.speed * 0.45 : g.speed;
      const mv = Math.min(dist, spd * dt);
      g.x += Math.cos(g.angle) * mv;
      g.y += Math.sin(g.angle) * mv;
      if (Math.random() < 0.35) {
        this.dust.push({ x: g.x, y: g.y, r: 4, life: 0.55, maxLife: 0.55 });
      }
    } else {
      g.moving = false;
    }

    // Danger check if General rides right into enemy melee or cavalry
    for (let i = 0; i < this.units.length; i++) {
      const e = this.units[i];
      if (e.eliminated || e.side !== "enemy" || e.state === "ROUTING") continue;
      const d = Math.hypot(e.x - g.x, e.y - g.y);
      if (d < 55) {
        g.hp -= (e.type === "cavalry" ? 28 : 16) * dt;
      }
    }
    if (g.hp <= 0) {
      g.hp = 0;
      g.alive = false;
      this.outcome = "defeat";
      this.outcomeReason = "The Roman General fell in battle! Without your command, the army broke.";
      if (this.audio) this.audio.playWarn();
    }
  }

  _updateMessengers(dt) {
    // Recover unhorsed messengers
    for (let i = this.unhorsedCooldowns.length - 1; i >= 0; i--) {
      this.unhorsedCooldowns[i] -= dt;
      if (this.unhorsedCooldowns[i] <= 0) this.unhorsedCooldowns.splice(i, 1);
    }

    for (let i = this.messengers.length - 1; i >= 0; i--) {
      const m = this.messengers[i];
      let destX = this.general.x;
      let destY = this.general.y;
      let targetUnit = null;

      if (!m.returning) {
        targetUnit = this.unitById.get(m.targetId);
        if (!targetUnit || targetUnit.eliminated) {
          m.returning = true;
        } else {
          destX = targetUnit.x;
          destY = targetUnit.y;
        }
      }

      const dx = destX - m.x;
      const dy = destY - m.y;
      const dist = Math.hypot(dx, dy);
      m.angle = Math.atan2(dy, dx);

      // Battlefield friction: enemy cavalry / melee slows or unhorses messengers
      if (m.slowedTimer > 0) m.slowedTimer -= dt;
      let unhorsed = false;
      for (let j = 0; j < this.units.length; j++) {
        const e = this.units[j];
        if (e.eliminated || e.side !== "enemy" || e.state === "ROUTING") continue;
        const ed = Math.hypot(e.x - m.x, e.y - m.y);
        if (e.type === "cavalry" && ed < 44) {
          m.slowedTimer = 1.6;
          if (ed < 22 && Math.random() < 0.85 * dt) {
            unhorsed = true;
            break;
          }
        } else if (ed < 32) {
          m.slowedTimer = 1.1;
        }
      }

      if (unhorsed) {
        if (targetUnit && targetUnit.pendingOrder === m.order) targetUnit.pendingOrder = null;
        this.messengers.splice(i, 1);
        this.unhorsedCooldowns.push(14);
        this.pulses.push({ x: m.x, y: m.y, color: "#ef4444", r: 6, maxR: 34, life: 0.65, maxLife: 0.65 });
        if (this.audio) this.audio.playWarn();
        continue;
      }

      let spd = m.speed;
      if (m.slowedTimer > 0) spd *= 0.45;
      if (this._inDeepRiver(m.x, m.y)) spd *= 0.5;

      const mv = Math.min(dist, spd * dt);
      m.x += Math.cos(m.angle) * mv;
      m.y += Math.sin(m.angle) * mv;

      if (Math.random() < 0.45) {
        this.dust.push({ x: m.x, y: m.y, r: 3.2, life: 0.45, maxLife: 0.45 });
      }

      // Arrival!
      if (dist <= 26) {
        if (!m.returning && targetUnit) {
          this._deliverOrder(targetUnit, m);
          m.returning = true;
        } else {
          // Returned to General's horse — ready for next dispatch
          this.messengers.splice(i, 1);
        }
      }
    }
  }

  _deliverOrder(unit, m) {
    unit.order = m.order;
    unit.pendingOrder = null;
    unit.tx = m.tx;
    unit.ty = m.ty;
    this.ordersDelivered++;

    if (m.order === "RALLY") {
      unit.courage = clamp(unit.courage + 18, 0, 100);
      unit.rallyGlow = 2.4;
      if (unit.state === "ROUTING" && unit.courage >= 32) {
        unit.state = "HOLDING";
        unit.order = "HOLD";
      }
      // If a Leader receives Rally, boost all nearby Roman cohorts too!
      if (unit.isLeader) {
        for (let i = 0; i < this.units.length; i++) {
          const ally = this.units[i];
          if (ally.eliminated || ally.side !== "roman" || ally.id === unit.id) continue;
          if (Math.hypot(ally.x - unit.x, ally.y - unit.y) < 175) {
            ally.courage = clamp(ally.courage + 16, 0, 100);
            ally.rallyGlow = 2.2;
            if (ally.state === "ROUTING" && ally.courage >= 30) {
              ally.state = "HOLDING";
              ally.order = "HOLD";
            }
          }
        }
      }
      this.pulses.push({ x: unit.x, y: unit.y, color: "#eab308", r: 14, maxR: 88, life: 0.9, maxLife: 0.9 });
      if (this.audio) this.audio.playHorn(true);
    } else {
      this.pulses.push({ x: unit.x, y: unit.y, color: "#22c55e", r: 12, maxR: 62, life: 0.7, maxLife: 0.7 });
      if (this.audio) this.audio.playHorn(false);
    }
  }

  _updateEnemyAI(dt) {
    this._aiTimer -= dt;
    if (this._aiTimer > 0) return;
    this._aiTimer = 2.4;

    const aggr = this.scenario.enemyAggression;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.eliminated || u.side !== "enemy" || u.state === "ROUTING") continue;

      const nearest = this._findNearestEnemy(u);
      if (!nearest) continue;

      if (u.type === "archers") {
        // Skirmishers advance to ~240m range and loose arrows
        const d = Math.hypot(nearest.x - u.x, nearest.y - u.y);
        if (d > 255) {
          u.order = "ADVANCE";
          u.tx = nearest.x;
          u.ty = nearest.y - 210;
        } else if (d < 130) {
          u.order = "FALLBACK";
          u.tx = u.x;
          u.ty = Math.max(240, u.y - 180);
        } else {
          u.order = "HOLD";
        }
      } else if (u.type === "cavalry") {
        // Flank cavalry hunts Roman cavalry, archers, or exposed flanks
        let target = nearest;
        for (let j = 0; j < this.units.length; j++) {
          const r = this.units[j];
          if (r.eliminated || r.side !== "roman" || r.state === "ROUTING") continue;
          if (r.type === "archers" || r.type === "cavalry") {
            if (Math.hypot(r.x - u.x, r.y - u.y) < 550) {
              target = r;
              break;
            }
          }
        }
        u.order = "ENGAGE";
        u.tx = target.x;
        u.ty = target.y;
      } else if (u.isLeader) {
        // Enemy warlord rides behind hesitating enemy blocks
        let hesitant = null;
        for (let j = 0; j < this.units.length; j++) {
          const a = this.units[j];
          if (a.eliminated || a.side !== "enemy" || a.isLeader) continue;
          if (a.state === "HESITATING" || a.state === "WAVERING") {
            hesitant = a;
            break;
          }
        }
        if (hesitant) {
          u.order = "ADVANCE";
          u.tx = hesitant.x;
          u.ty = hesitant.y - 45;
        } else {
          u.order = "ADVANCE";
          u.tx = 1800;
          u.ty = Math.min(1200, u.y + 80);
        }
      } else {
        // Infantry & Elite Champions advance slowly down the valley
        if (this.time > (u.isBrave ? 3 : 6) || Math.random() < aggr) {
          u.order = u.isBrave ? "ENGAGE" : "ADVANCE";
          u.tx = nearest.x;
          u.ty = nearest.y;
        }
      }
    }
  }

  _updateUnits(dt) {
    const units = this.units;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.eliminated) continue;

      if (u.rallyGlow > 0) u.rallyGlow -= dt;
      if (u.underFireTimer > 0) u.underFireTimer -= dt;

      // 1) Find nearest enemy & check aura support
      let nearestEnemy = null;
      let nearestGap = Infinity;
      let allyFlankSupport = 0;
      let leaderBoost = 0;
      let braveBoost = 0;
      let enemyFlanking = false;

      for (let j = 0; j < units.length; j++) {
        if (i === j) continue;
        const o = units[j];
        if (o.eliminated) continue;

        const dx = o.x - u.x;
        const dy = o.y - u.y;
        const d = Math.hypot(dx, dy);

        if (o.side === u.side) {
          if (o.state === "ROUTING") continue;
          if (o.isLeader && d < 165) {
            leaderBoost = Math.max(leaderBoost, 17);
          } else if (o.isBrave && d < 195 && (o.state === "ENGAGING" || o.state === "MELEE" || o.order === "ENGAGE" || o.isEagle)) {
            braveBoost = Math.max(braveBoost, o.isEagle ? 16 : 13);
          } else if (!o.isLeader && d < 165) {
            allyFlankSupport = Math.min(2, allyFlankSupport + 1);
          }
        } else {
          if (o.state === "ROUTING") continue;
          const gap = d - (u.depth * 0.5 + o.depth * 0.5);
          if (gap < nearestGap) {
            nearestGap = gap;
            nearestEnemy = o;
          }
          // Flank threat check (enemy close to side or rear)
          if (d < 115 && !o.isLeader) {
            const angToEnemy = Math.atan2(dy, dx);
            const rel = Math.abs(normAngle(angToEnemy - u.angle));
            if (rel > 1.35) enemyFlanking = true;
          }
        }
      }

      // General's personal courage aura for Roman units!
      let generalBoost = 0;
      if (u.side === "roman" && this.general.alive) {
        const gd = Math.hypot(this.general.x - u.x, this.general.y - u.y);
        if (gd < 245) generalBoost = 22;
      }

      // 2) Courage dynamics (THE HEART OF THE GAME)
      let courageDelta = 0;
      const totalInspire = leaderBoost + braveBoost + generalBoost;
      u.encouraged = totalInspire > 0 || u.rallyGlow > 0;

      if (u.state === "ROUTING") {
        // Slowly recover if far from enemies and near leader/general
        if (totalInspire > 0 && nearestGap > 140) {
          courageDelta += totalInspire * 0.65;
        }
      } else {
        courageDelta += totalInspire;
        courageDelta += allyFlankSupport * 2.6;

        // Fear of dying when facing enemy lines up close
        if (nearestEnemy && nearestGap < 95 && !u.isLeader && !u.isBrave) {
          courageDelta -= 4.8;
        }
        if (u.underFireTimer > 0) {
          courageDelta -= u.isBrave ? 3.0 : 6.5;
        }
        if (enemyFlanking) {
          courageDelta -= u.isBrave ? 6.0 : 12.0;
        }
        // Heavy casualty morale shock
        const aliveFrac = u.aliveMen / u.maxMen;
        if (aliveFrac < 0.55) {
          courageDelta -= (0.55 - aliveFrac) * 14;
        }

        // Gentle drift toward baseline courage when calm and uninspired
        if (totalInspire === 0 && nearestGap > 110 && u.underFireTimer <= 0 && !enemyFlanking) {
          const base = u.isBrave ? 88 : u.type === "cavalry" ? 70 : 60;
          courageDelta += (base - u.courage) * 0.18;
        }
      }

      if (!u.isLeader) {
        u.courage = clamp(u.courage + courageDelta * dt, 0, 100);
      }

      // 3) State machine: Routing -> Wavering -> Melee -> Hesitating -> Engaging -> Marching -> Holding
      u.meleeTargetId = null;
      if (!u.isLeader && u.courage < 12) {
        u.state = "ROUTING";
      } else if (u.state === "ROUTING") {
        if (u.courage >= 34) {
          u.state = "HOLDING";
          u.order = "HOLD";
        }
      } else if (!u.isLeader && u.courage < 28) {
        u.state = "WAVERING";
      } else if (nearestEnemy && nearestGap <= 18 && !u.isLeader) {
        // True close-quarters shield-wall melee!
        u.state = "MELEE";
        u.meleeTargetId = nearestEnemy.id;
      } else if (
        nearestEnemy &&
        nearestGap < 68 &&
        !u.isLeader &&
        u.type !== "archers" &&
        (u.order === "ADVANCE" || u.order === "ENGAGE")
      ) {
        // THE HESITATION CHECK: Nobody wants to die!
        if (u.courage < u.engageThreshold) {
          u.state = "HESITATING";
        } else {
          u.state = "ENGAGING";
        }
      } else if (u.order === "HOLD" || u.order === "RALLY") {
        u.state = "HOLDING";
      } else {
        const distToGoal = Math.hypot(u.tx - u.x, u.ty - u.y);
        u.state = distToGoal > 14 ? "MARCHING" : "HOLDING";
      }

      // 4) Movement (slow, heavy, coherent blocks with gradual wheeling)
      let moveTargetX = u.tx;
      let moveTargetY = u.ty;
      let wantMove = false;
      let speedScale = 1.0;

      if (u.state === "ROUTING") {
        wantMove = true;
        speedScale = 1.35;
        moveTargetX = u.x;
        moveTargetY = u.side === "roman" ? WORLD_H - 60 : 60;
      } else if (u.state === "WAVERING") {
        wantMove = true;
        speedScale = 0.55;
        moveTargetX = u.x;
        moveTargetY = u.side === "roman" ? Math.min(WORLD_H - 120, u.y + 180) : Math.max(120, u.y - 180);
      } else if (u.state === "HESITATING") {
        // Stall at standoff! Face the enemy nervously without closing in
        if (nearestEnemy) {
          const wantAng = Math.atan2(nearestEnemy.y - u.y, nearestEnemy.x - u.x);
          const diff = normAngle(wantAng - u.angle);
          u.angle += clamp(diff, -u.turnRate * dt, u.turnRate * dt);
        }
        // Slight nervous step back if enemy pushes too close while hesitating
        if (nearestEnemy && nearestGap < 38) {
          const pushAng = Math.atan2(u.y - nearestEnemy.y, u.x - nearestEnemy.x);
          u.x += Math.cos(pushAng) * u.speed * 0.28 * dt;
          u.y += Math.sin(pushAng) * u.speed * 0.28 * dt;
        }
      } else if (u.state === "ENGAGING" && nearestEnemy) {
        wantMove = true;
        speedScale = u.isBrave ? 1.18 : 1.08;
        moveTargetX = nearestEnemy.x;
        moveTargetY = nearestEnemy.y;
      } else if (u.state === "MELEE" && nearestEnemy) {
        const wantAng = Math.atan2(nearestEnemy.y - u.y, nearestEnemy.x - u.x);
        const diff = normAngle(wantAng - u.angle);
        u.angle += clamp(diff, -u.turnRate * dt, u.turnRate * dt);
      } else if (u.state === "MARCHING") {
        wantMove = true;
        if (u.order === "ENGAGE" && nearestEnemy && Math.hypot(nearestEnemy.x - u.x, nearestEnemy.y - u.y) < 340) {
          moveTargetX = nearestEnemy.x;
          moveTargetY = nearestEnemy.y;
        }
      } else if (u.state === "HOLDING" && nearestEnemy && Math.hypot(nearestEnemy.x - u.x, nearestEnemy.y - u.y) < 360) {
        // Slowly wheel to face approaching enemy
        const wantAng = Math.atan2(nearestEnemy.y - u.y, nearestEnemy.x - u.x);
        const diff = normAngle(wantAng - u.angle);
        u.angle += clamp(diff, -u.turnRate * 0.7 * dt, u.turnRate * 0.7 * dt);
      }

      if (wantMove) {
        const dx = moveTargetX - u.x;
        const dy = moveTargetY - u.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 6) {
          const wantAng = Math.atan2(dy, dx);
          const diff = normAngle(wantAng - u.angle);
          u.angle += clamp(diff, -u.turnRate * dt, u.turnRate * dt);

          // Heavy blocks slow down while wheeling sharply
          const wheelPenalty = Math.max(0.35, Math.cos(diff));
          const riverPenalty = this._inDeepRiver(u.x, u.y) ? 0.42 : 1.0;
          const spd = u.speed * speedScale * wheelPenalty * riverPenalty;
          const mv = Math.min(dist, spd * dt);
          u.x = clamp(u.x + Math.cos(u.angle) * mv, 80, WORLD_W - 80);
          u.y = clamp(u.y + Math.sin(u.angle) * mv, 80, WORLD_H - 80);

          if (u.type === "cavalry" && Math.random() < 0.25) {
            this.dust.push({ x: u.x, y: u.y, r: 4.5, life: 0.5, maxLife: 0.5 });
          }
        }
      }

      // 5) Soft friendly separation so squares don't stack on top of each other
      if (!u.isLeader) {
        for (let j = i + 1; j < units.length; j++) {
          const o = units[j];
          if (o.eliminated || o.isLeader) continue;
          const dx = o.x - u.x;
          const dy = o.y - u.y;
          const d = Math.hypot(dx, dy);
          const minSep = o.side === u.side
            ? (u.width + o.width) * 0.46
            : (u.depth + o.depth) * 0.45;
          if (d > 0.1 && d < minSep) {
            const push = (minSep - d) * 0.5 * Math.min(1, dt * 3.5);
            const nx = dx / d;
            const ny = dy / d;
            u.x = clamp(u.x - nx * push, 80, WORLD_W - 80);
            u.y = clamp(u.y - ny * push, 80, WORLD_H - 80);
            o.x = clamp(o.x + nx * push, 80, WORLD_W - 80);
            o.y = clamp(o.y + ny * push, 80, WORLD_H - 80);
          }
        }
      }

      // 6) Ranged volleys (Archers + hesitant cohorts tossing nervous pilum!)
      if (u.range > 0 && u.state !== "ROUTING" && u.state !== "MELEE" && nearestEnemy) {
        u.fireCooldown -= dt;
        const distToEnemy = Math.hypot(nearestEnemy.x - u.x, nearestEnemy.y - u.y);
        if (u.fireCooldown <= 0 && distToEnemy <= u.range) {
          const isArcher = u.type === "archers";
          u.fireCooldown = isArcher ? 2.4 + Math.random() * 0.8 : 4.2 + Math.random() * 1.4;
          const count = isArcher ? 8 : 4;
          for (let k = 0; k < count; k++) {
            const sx = u.x + (Math.random() - 0.5) * u.width * 0.7;
            const sy = u.y + (Math.random() - 0.5) * u.depth * 0.4;
            const tx = nearestEnemy.x + (Math.random() - 0.5) * nearestEnemy.width * 0.8;
            const ty = nearestEnemy.y + (Math.random() - 0.5) * nearestEnemy.depth * 0.7;
            const flight = clamp(distToEnemy / 210, 0.45, 1.35);
            this.projectiles.push({
              x: sx, y: sy, sx, sy, tx, ty,
              t: 0, dur: flight,
              side: u.side,
              targetId: nearestEnemy.id,
              kind: isArcher ? "arrow" : "pilum",
              dmg: (isArcher ? 0.55 : 0.42) * (u.aliveMen / u.maxMen)
            });
          }
          if (this.audio) this.audio.playVolley();
        }
      }

      // 7) Close-quarters melee combat
      if (u.state === "MELEE" && u.meleeTargetId) {
        const target = this.unitById.get(u.meleeTargetId);
        if (target && !target.eliminated) {
          const ang = Math.atan2(u.y - target.y, u.x - target.x);
          const rel = Math.abs(normAngle(ang - target.angle));
          const flankBonus = rel > 1.3 ? 1.65 : 1.0;
          const cavVsArcher = u.type === "cavalry" && target.type === "archers" ? 2.4 : 1.0;
          const courageBonus = 0.7 + (u.courage / 100) * 0.55;
          const activeRatio = Math.max(0.25, u.aliveMen / u.maxMen);
          const killsPerSec = 5.2 * u.attackPower * activeRatio * flankBonus * cavVsArcher * courageBonus / target.defense;
          this._applyCasualties(target, killsPerSec * dt);
          if (Math.random() < 0.08 && this.audio) this.audio.playClash();
        }
      }
    }
  }

  _applyCasualties(unit, amount) {
    if (unit.eliminated || amount <= 0) return;
    if (unit.isLeader) {
      unit.hp -= amount * 4.5;
      if (unit.hp <= 0) {
        unit.hp = 0;
        unit.aliveMen = 0;
        unit.eliminated = true;
      }
      return;
    }

    unit.casualtyPool += amount;
    const toKill = Math.floor(unit.casualtyPool);
    if (toKill <= 0) return;
    unit.casualtyPool -= toKill;

    let killed = 0;
    // Prefer front-rank casualties first for realism
    const total = unit.aliveArr.length;
    for (let tries = 0; tries < toKill * 3 && killed < toKill && unit.aliveMen > 0; tries++) {
      const idx = tries < toKill
        ? Math.floor(Math.random() * Math.min(total, unit.cols * 4))
        : Math.floor(Math.random() * total);
      if (unit.aliveArr[idx] === 1) {
        unit.aliveArr[idx] = 0;
        unit.aliveMen--;
        killed++;
        if (this.fallen.length < 900 && Math.random() < 0.35) {
          this.fallen.push({
            x: unit.x + (Math.random() - 0.5) * unit.width * 0.9,
            y: unit.y + (Math.random() - 0.5) * unit.depth * 0.8,
            side: unit.side
          });
        }
      }
    }

    // Fallback scan if random sampling missed
    if (killed < toKill && unit.aliveMen > 0) {
      for (let k = 0; k < total && killed < toKill && unit.aliveMen > 0; k++) {
        if (unit.aliveArr[k] === 1) {
          unit.aliveArr[k] = 0;
          unit.aliveMen--;
          killed++;
        }
      }
    }

    if (unit.aliveMen <= 0) {
      unit.aliveMen = 0;
      unit.eliminated = true;
    }
  }

  _updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt;
      const frac = clamp(p.t / p.dur, 0, 1);
      p.x = p.sx + (p.tx - p.sx) * frac;
      p.y = p.sy + (p.ty - p.sy) * frac;
      if (frac >= 1) {
        const target = this.unitById.get(p.targetId);
        if (target && !target.eliminated) {
          target.underFireTimer = 2.6;
          this._applyCasualties(target, p.dmg);
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  _updateEffects(dt) {
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.life -= dt;
      if (p.life <= 0) this.pulses.splice(i, 1);
    }
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const d = this.dust[i];
      d.life -= dt;
      if (d.life <= 0) this.dust.splice(i, 1);
    }
  }

  _recount() {
    let r = 0;
    let e = 0;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.eliminated || u.nonCombatCount) continue;
      if (u.side === "roman") r += u.aliveMen;
      else e += u.aliveMen;
    }
    this.romanAlive = r;
    this.enemyAlive = e;
  }

  _checkOutcome() {
    if (this.outcome) return;
    let romanActive = 0;
    let enemyActive = 0;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.eliminated || u.nonCombatCount || u.state === "ROUTING") continue;
      if (u.side === "roman") romanActive += u.aliveMen;
      else enemyActive += u.aliveMen;
    }

    if (enemyActive < this.enemyInitial * 0.22) {
      this.outcome = "victory";
      this.outcomeReason = "The enemy army has broken and fled the valley. Rome holds the field!";
      if (this.audio) this.audio.playHorn(true);
    } else if (romanActive < this.romanInitial * 0.22) {
      this.outcome = "defeat";
      this.outcomeReason = "Too many Roman cohorts have broken. Regroup and lead the line again!";
      if (this.audio) this.audio.playWarn();
    }
  }

  // Hit-test world coordinates for tapping/selecting a Roman unit, General, or Enemy
  pickUnitAt(wx, wy) {
    // Check General first
    if (this.general.alive && Math.hypot(wx - this.general.x, wy - this.general.y) <= 44) {
      return this.general;
    }
    // Check Leaders next (smaller footprint)
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.eliminated || !u.isLeader) continue;
      if (Math.hypot(wx - u.x, wy - u.y) <= 38) return u;
    }
    // Check cohorts/squares
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (u.eliminated) continue;
      const dx = wx - u.x;
      const dy = wy - u.y;
      const rad = Math.max(u.width, u.depth) * 0.62;
      const d = Math.hypot(dx, dy);
      if (d <= rad && d < bestD) {
        bestD = d;
        best = u;
      }
    }
    return best;
  }
}
