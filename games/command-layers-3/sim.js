(function (global) {
  "use strict";

  const { WORLD_W, WORLD_H } = global.CL3_LEVELS;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
  function angleDiff(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function segDistToPoint(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
    function ccw(p1x, p1y, p2x, p2y, p3x, p3y) {
      return (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
    }
    return (
      ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
      ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
    );
  }

  function pointInBuilding(px, py, b, pad) {
    const p = pad || 0;
    return px >= b.x - p && px <= b.x + b.w + p && py >= b.y - p && py <= b.y + b.h + p;
  }

  function segmentIntersectsRect(ax, ay, bx, by, b) {
    const x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h;
    if (pointInBuilding(ax, ay, b, 0) || pointInBuilding(bx, by, b, 0)) return true;
    return (
      segmentsIntersect(ax, ay, bx, by, x1, y1, x2, y1) ||
      segmentsIntersect(ax, ay, bx, by, x2, y1, x2, y2) ||
      segmentsIntersect(ax, ay, bx, by, x2, y2, x1, y2) ||
      segmentsIntersect(ax, ay, bx, by, x1, y2, x1, y1)
    );
  }

  function hasLOS(level, ax, ay, bx, by) {
    for (let i = 0; i < level.buildings.length; i++) {
      const b = level.buildings[i];
      // Units garrisoned inside a building can fire out and be fired at
      if (pointInBuilding(ax, ay, b, 10) || pointInBuilding(bx, by, b, 10)) continue;
      if (segmentIntersectsRect(ax, ay, bx, by, b)) return false;
    }
    return true;
  }

  function getElevation(level, x, y) {
    let elev = 0;
    for (let i = 0; i < level.contours.length; i++) {
      const c = level.contours[i];
      const dx = x - c.x;
      const dy = y - c.y;
      const cos = Math.cos(-c.rot);
      const sin = Math.sin(-c.rot);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;
      if ((rx * rx) / (c.rx * c.rx) + (ry * ry) / (c.ry * c.ry) <= 1) {
        if (c.level > elev) elev = c.level;
      }
    }
    return elev;
  }

  function getCoverInfo(level, defender, attackerX, attackerY) {
    let cover = 0;
    let type = "open";

    // Building garrison cover
    for (let i = 0; i < level.buildings.length; i++) {
      const b = level.buildings[i];
      if (b.garrisonable && pointInBuilding(defender.x, defender.y, b, 10)) {
        cover = 0.72;
        type = "building";
        break;
      }
    }

    // Wall directional cover
    if (cover < 0.60) {
      for (let i = 0; i < level.walls.length; i++) {
        const w = level.walls[i];
        if (segDistToPoint(defender.x, defender.y, w.x1, w.y1, w.x2, w.y2) <= 38) {
          if (attackerX == null || segmentsIntersect(attackerX, attackerY, defender.x, defender.y, w.x1, w.y1, w.x2, w.y2)) {
            cover = Math.max(cover, 0.60);
            type = "wall";
            break;
          }
        }
      }
    }

    // Olive grove cover
    if (cover < 0.38) {
      for (let i = 0; i < level.groves.length; i++) {
        const g = level.groves[i];
        if (dist(defender.x, defender.y, g.x, g.y) <= g.r + 6) {
          cover = Math.max(cover, 0.38);
          type = "grove";
          break;
        }
      }
    }

    // Hold dug-in bonus
    if (defender.dugIn) {
      cover = Math.min(0.82, cover + 0.24);
      if (type === "open") type = "dugin";
    }

    return { cover, type };
  }

  function createSoldiers(count, cx, cy, isMg) {
    const soldiers = [];
    for (let i = 0; i < count; i++) {
      const ring = i === 0 ? 0 : i <= 5 ? 1 : 2;
      const angle = i === 0 ? 0 : (i / Math.max(1, count - 1)) * Math.PI * 2 + ring * 0.4;
      const rad = ring === 0 ? 0 : ring === 1 ? 13 : 21;
      const ox = Math.cos(angle) * rad;
      const oy = Math.sin(angle) * rad;
      soldiers.push({
        ox,
        oy,
        x: cx + ox,
        y: cy + oy,
        alive: true,
        hp: isMg ? 125 : 100,
        maxHp: isMg ? 125 : 100,
        phase: Math.random() * Math.PI * 2,
        recoil: 0
      });
    }
    return soldiers;
  }

  function createSquad(cfg, team, index) {
    const isMg = cfg.role === "mg";
    return {
      id: cfg.id || (team + "_" + index),
      index,
      name: cfg.name,
      team,
      role: cfg.role || "rifle",
      x: cfg.x,
      y: cfg.y,
      vx: 0,
      vy: 0,
      facing: team === "blue" ? -Math.PI / 2 : Math.PI / 2,
      maxSoldiers: cfg.soldiers,
      soldiers: createSoldiers(cfg.soldiers, cfg.x, cfg.y, isMg),
      suppression: 0,
      action: cfg.behavior === "hold" ? "hold" : "move",
      dugIn: cfg.behavior === "hold",
      order: null,
      fireTimer: Math.random() * 0.35,
      overwatchReady: false,
      overwatchAngle: team === "blue" ? -Math.PI / 2 : Math.PI / 2,
      overwatchCooldown: 0,
      overwatchFlash: 0,
      suppressActive: false,
      suppressTargetX: cfg.x,
      suppressTargetY: cfg.y,
      breachCooldown: 0,
      aiBehavior: cfg.behavior || "hold",
      aiTargetX: cfg.targetX != null ? cfg.targetX : cfg.x,
      aiTargetY: cfg.targetY != null ? cfg.targetY : cfg.y,
      aiDelay: cfg.delay || 0,
      inBuilding: !!cfg.inBuilding,
      coverType: "open",
      coverVal: 0
    };
  }

  function aliveCount(sq) {
    let n = 0;
    for (let i = 0; i < sq.soldiers.length; i++) if (sq.soldiers[i].alive) n++;
    return n;
  }

  function createBattleState(level) {
    const squads = [];
    level.playerSpawns.forEach((p, idx) => {
      const sq = createSquad(p, "blue", idx);
      sq.action = "hold";
      sq.dugIn = false;
      squads.push(sq);
    });
    level.enemies.forEach((e, idx) => {
      squads.push(createSquad(e, "red", idx));
    });

    const objectives = level.objectives.map((o) => ({
      ...o,
      progress: 0,
      captured: false,
      contested: false
    }));

    return {
      level,
      squads,
      objectives,
      tracers: [],
      puffs: [],
      callouts: [],
      elapsed: 0,
      paused: true,
      speed: 1,
      result: null, // null | 'victory' | 'defeat'
      stats: {
        enemyPinnedSec: 0,
        overwatchAmbushes: 0,
        coverSaves: 0,
        openGroundLosses: 0,
        cqbBreaches: 0,
        blueLosses: 0,
        redLosses: 0
      }
    };
  }

  function addCallout(state, x, y, text, color) {
    // Keep map clean: max 5 callouts alive, brief fade
    if (state.callouts.length > 5) state.callouts.shift();
    state.callouts.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  function addPuff(state, x, y, r, color) {
    if (state.puffs.length > 40) state.puffs.shift();
    state.puffs.push({ x, y, r, color: color || "rgba(210,185,140,0.65)", life: 0.42, maxLife: 0.42 });
  }

  function findNearestEnemyFromPoint(state, team, px, py, includeDelayed) {
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < state.squads.length; i++) {
      const s = state.squads[i];
      if (s.team === team || aliveCount(s) === 0) continue;
      if (!includeDelayed && s.aiDelay > state.elapsed) continue;
      const d = dist(px, py, s.x, s.y);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  function issueOrder(state, squadId, action, worldX, worldY) {
    const sq = state.squads.find((s) => s.id === squadId && s.team === "blue");
    if (!sq || aliveCount(sq) === 0) return false;

    const tx = clamp(worldX, 26, WORLD_W - 26);
    const ty = clamp(worldY, 26, WORLD_H - 26);

    sq.action = action;
    sq.dugIn = false;
    sq.overwatchReady = false;
    sq.suppressActive = false;

    // Check if tapping directly on/near an enemy
    let targetEnemy = null;
    for (let i = 0; i < state.squads.length; i++) {
      const e = state.squads[i];
      if (e.team !== "red" || aliveCount(e) === 0) continue;
      if (dist(tx, ty, e.x, e.y) <= 58) {
        targetEnemy = e;
        break;
      }
    }

    let watchAngle = Math.atan2(ty - sq.y, tx - sq.x);
    if (action === "overwatch") {
      // Aim toward nearest approaching/attacking enemy (flanks/roads), else nearest enemy
      let bestAttacker = null;
      let bestAttD = 420;
      for (let i = 0; i < state.squads.length; i++) {
        const e = state.squads[i];
        if (e.team === "red" && aliveCount(e) > 0 && e.aiBehavior === "attack") {
          const d = dist(tx, ty, e.x, e.y);
          if (d < bestAttD) { bestAttD = d; bestAttacker = e; }
        }
      }
      const nearE = bestAttacker || findNearestEnemyFromPoint(state, "blue", tx, ty, true);
      if (nearE) {
        watchAngle = Math.atan2(nearE.y - ty, nearE.x - tx);
      }
      sq.overwatchAngle = watchAngle;
    }

    sq.order = {
      action,
      x: targetEnemy && (action === "suppress" || action === "assault") ? targetEnemy.x : tx,
      y: targetEnemy && (action === "suppress" || action === "assault") ? targetEnemy.y : ty,
      targetId: targetEnemy ? targetEnemy.id : null,
      watchAngle,
      arrived: false
    };

    if (action === "suppress") {
      sq.suppressTargetX = sq.order.x;
      sq.suppressTargetY = sq.order.y;
    }

    // Hold in place if tapped close to self
    if (action === "hold" && dist(sq.x, sq.y, tx, ty) <= 32) {
      sq.order.x = sq.x;
      sq.order.y = sq.y;
      sq.order.arrived = true;
      sq.dugIn = true;
    }

    // Overwatch in place if tapped close to self
    if (action === "overwatch" && dist(sq.x, sq.y, tx, ty) <= 32) {
      sq.order.x = sq.x;
      sq.order.y = sq.y;
      sq.order.arrived = true;
      sq.overwatchReady = true;
    }

    return true;
  }

  function resolveObstaclePush(level, sq, nx, ny, allowGarrisonBuilding) {
    let x = clamp(nx, 24, WORLD_W - 24);
    let y = clamp(ny, 24, WORLD_H - 24);

    for (let i = 0; i < level.buildings.length; i++) {
      const b = level.buildings[i];
      if (allowGarrisonBuilding && b.garrisonable) continue;
      const pad = 16;
      if (x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad) {
        const left = Math.abs(x - (b.x - pad));
        const right = Math.abs(b.x + b.w + pad - x);
        const top = Math.abs(y - (b.y - pad));
        const bottom = Math.abs(b.y + b.h + pad - y);
        const m = Math.min(left, right, top, bottom);
        if (m === left) x = b.x - pad;
        else if (m === right) x = b.x + b.w + pad;
        else if (m === top) y = b.y - pad;
        else y = b.y + b.h + pad;
      }
    }
    return { x, y };
  }

  function fireShot(state, attacker, defender, opts) {
    const aliveAtt = attacker.soldiers.filter((s) => s.alive);
    const aliveDef = defender.soldiers.filter((s) => s.alive);
    if (!aliveAtt.length || !aliveDef.length) return;

    const shooter = aliveAtt[Math.floor(Math.random() * aliveAtt.length)];
    const victim = aliveDef[Math.floor(Math.random() * aliveDef.length)];

    shooter.recoil = 1.0;
    const d = dist(attacker.x, attacker.y, defender.x, defender.y);
    const rangeFactor = clamp(1.12 - d / 560, 0.42, 1.08);
    const elevBonus = getElevation(state.level, attacker.x, attacker.y) > getElevation(state.level, defender.x, defender.y) ? 1.14 : 1.0;

    // Suppression penalty on attacker
    let suppAcc = 1.0;
    if (attacker.suppression >= 70) suppAcc = 0.34;
    else if (attacker.suppression >= 40) suppAcc = 0.60;

    const covInfo = getCoverInfo(state.level, defender, attacker.x, attacker.y);
    let effectiveCover = covInfo.cover;
    if (opts.ignoreCoverRatio) {
      effectiveCover = effectiveCover * (1 - opts.ignoreCoverRatio);
    }

    // Moving in open penalty
    const defSpeed = Math.hypot(defender.vx, defender.vy);
    let openMult = 1.0;
    if (defSpeed > 15 && covInfo.cover === 0) {
      openMult = 1.28;
    }
    // Unsuppressed defenders punish raw Assault on approach
    if (defender.action === "assault" && d > 72 && attacker.suppression < 45) {
      openMult *= 1.32;
    }

    const hitChance = clamp(
      (opts.baseAcc || 0.46) * rangeFactor * elevBonus * suppAcc * (1 - effectiveCover * 0.65) * openMult,
      0.06,
      0.95
    );

    const spread = (1 - hitChance) * 28 + 5;
    const endX = victim.x + (Math.random() - 0.5) * spread;
    const endY = victim.y + (Math.random() - 0.5) * spread;

    state.tracers.push({
      x1: shooter.x,
      y1: shooter.y,
      x2: endX,
      y2: endY,
      color: opts.tracerColor || (attacker.team === "blue" ? "#93c5fd" : "#fca5a5"),
      width: opts.heavy ? 2.3 : 1.4,
      life: opts.heavy ? 0.14 : 0.11,
      maxLife: opts.heavy ? 0.14 : 0.11
    });

    if (global.CL3_AUDIO) {
      if (opts.ambush) global.CL3_AUDIO.ambush();
      else if (opts.breach) global.CL3_AUDIO.breach();
      else global.CL3_AUDIO.shot(!!opts.heavy);
    }

    // Apply suppression even on near misses!
    const prevSupp = defender.suppression;
    const suppGain = (opts.suppression || 5.5) * (defender.dugIn ? 0.72 : 1.0) * (effectiveCover > 0.5 ? 0.85 : 1.0);
    defender.suppression = clamp(defender.suppression + suppGain, 0, 100);
    if (prevSupp < 70 && defender.suppression >= 70 && defender.team === "red") {
      addCallout(state, defender.x, defender.y - 24, "PINNED", "#f87171");
    }

    if (Math.random() < hitChance) {
      const dmg = (opts.damage || 30) * (1 - effectiveCover * 0.55) * openMult;
      victim.hp -= dmg;
      addPuff(state, victim.x, victim.y, opts.breach ? 10 : 5, opts.breach ? "rgba(251,146,60,0.75)" : "rgba(218,196,154,0.72)");
      if (victim.hp <= 0) {
        victim.alive = false;
        victim.hp = 0;
        if (defender.team === "blue") {
          state.stats.blueLosses++;
          if (covInfo.cover === 0) state.stats.openGroundLosses++;
        } else {
          state.stats.redLosses++;
        }
      }
    } else if (covInfo.cover >= 0.38 && defender.team === "blue") {
      state.stats.coverSaves++;
    }
  }

  // r2: calmer default pacing. Every rate (movement, fire, suppression, capture,
  // AI delays) runs on the same scaled clock, so tactical ratios are unchanged.
  const PACE = 0.57;

  function stepSim(state, dt) {
    if (state.paused || state.result) return;
    dt *= PACE;
    state.elapsed += dt;

    const level = state.level;

    // 1. Update VFX
    for (let i = state.tracers.length - 1; i >= 0; i--) {
      state.tracers[i].life -= dt;
      if (state.tracers[i].life <= 0) state.tracers.splice(i, 1);
    }
    for (let i = state.puffs.length - 1; i >= 0; i--) {
      state.puffs[i].life -= dt;
      if (state.puffs[i].life <= 0) state.puffs.splice(i, 1);
    }
    for (let i = state.callouts.length - 1; i >= 0; i--) {
      state.callouts[i].life -= dt;
      state.callouts[i].y -= 14 * dt;
      if (state.callouts[i].life <= 0) state.callouts.splice(i, 1);
    }

    // 2. Update Squads (movement, stances, suppression recovery, combat)
    for (let i = 0; i < state.squads.length; i++) {
      const sq = state.squads[i];
      const alive = aliveCount(sq);
      if (alive === 0) {
        sq.vx = 0;
        sq.vy = 0;
        continue;
      }

      // Suppression decay
      const decay = sq.dugIn ? 12.5 : 8.2;
      sq.suppression = Math.max(0, sq.suppression - decay * dt);
      if (sq.team === "red" && sq.suppression >= 65) {
        state.stats.enemyPinnedSec += dt;
      }
      if (sq.overwatchCooldown > 0) sq.overwatchCooldown -= dt;
      if (sq.overwatchFlash > 0) sq.overwatchFlash -= dt;
      if (sq.breachCooldown > 0) sq.breachCooldown -= dt;

      // Refresh static cover status for HUD/rendering
      const cInfo = getCoverInfo(level, sq, null, null);
      sq.coverType = cInfo.type;
      sq.coverVal = cInfo.cover;

      const suppSpeedMult = sq.suppression >= 70 ? 0.35 : sq.suppression >= 40 ? 0.68 : 1.0;

      // Movement logic
      let moveX = null;
      let moveY = null;
      let baseSpeed = 66;
      let allowGarrison = false;

      if (sq.team === "blue" && sq.order) {
        const ord = sq.order;
        // Track moving enemy if suppressing/assaulting a targetId
        if (ord.targetId) {
          const tSq = state.squads.find((s) => s.id === ord.targetId);
          if (tSq && aliveCount(tSq) > 0) {
            ord.x = tSq.x;
            ord.y = tSq.y;
            if (ord.action === "suppress") {
              sq.suppressTargetX = tSq.x;
              sq.suppressTargetY = tSq.y;
            }
          } else {
            ord.targetId = null;
          }
        }

        const dToOrd = dist(sq.x, sq.y, ord.x, ord.y);

        if (ord.action === "move") {
          baseSpeed = 72;
          allowGarrison = true;
          if (dToOrd > 10) { moveX = ord.x; moveY = ord.y; }
          else { ord.arrived = true; }
        } else if (ord.action === "hold") {
          baseSpeed = 58;
          allowGarrison = true;
          if (dToOrd > 12) { moveX = ord.x; moveY = ord.y; sq.dugIn = false; }
          else { ord.arrived = true; sq.dugIn = true; }
        } else if (ord.action === "overwatch") {
          baseSpeed = 58;
          allowGarrison = true;
          if (dToOrd > 14) { moveX = ord.x; moveY = ord.y; sq.overwatchReady = false; }
          else {
            ord.arrived = true;
            sq.overwatchReady = true;
            // Re-center watch angle toward nearest live/incoming enemy if none in cone
            const nearE = findNearestEnemyFromPoint(state, "blue", sq.x, sq.y, false) || findNearestEnemyFromPoint(state, "blue", sq.x, sq.y, true);
            if (nearE) {
              const targetAng = Math.atan2(nearE.y - sq.y, nearE.x - sq.x);
              // Keep initial angle if close, otherwise gently track nearest threat
              if (Math.abs(angleDiff(sq.overwatchAngle, targetAng)) > 1.25) {
                sq.overwatchAngle = targetAng;
              }
            }
            sq.facing = sq.overwatchAngle;
          }
        } else if (ord.action === "suppress") {
          baseSpeed = 56;
          sq.suppressTargetX = ord.x;
          sq.suppressTargetY = ord.y;
          const hasLine = hasLOS(level, sq.x, sq.y, ord.x, ord.y);
          if (dToOrd > 315 || !hasLine) {
            moveX = ord.x;
            moveY = ord.y;
            sq.suppressActive = false;
          } else {
            sq.suppressActive = true;
            sq.facing = Math.atan2(ord.y - sq.y, ord.x - sq.x);
          }
        } else if (ord.action === "assault") {
          baseSpeed = 82;
          allowGarrison = true;
          // If an alive enemy is near order point, charge them directly
          let chargeX = ord.x;
          let chargeY = ord.y;
          for (let j = 0; j < state.squads.length; j++) {
            const e = state.squads[j];
            if (e.team === "red" && aliveCount(e) > 0 && dist(ord.x, ord.y, e.x, e.y) <= 75) {
              chargeX = e.x;
              chargeY = e.y;
              break;
            }
          }
          if (dist(sq.x, sq.y, chargeX, chargeY) > 22) {
            moveX = chargeX;
            moveY = chargeY;
          } else {
            ord.arrived = true;
          }
        }
      } else if (sq.team === "red") {
        // Enemy AI movement
        if (sq.aiBehavior === "attack" && state.elapsed >= sq.aiDelay) {
          baseSpeed = 50;
          sq.dugIn = false;
          // Advance toward targetX/Y or nearest blue squad if close
          const nearBlue = findNearestEnemyFromPoint(state, "red", sq.x, sq.y, true);
          let gx = sq.aiTargetX;
          let gy = sq.aiTargetY;
          if (nearBlue && dist(sq.x, sq.y, nearBlue.x, nearBlue.y) < 150) {
            gx = nearBlue.x;
            gy = nearBlue.y;
          }
          if (dist(sq.x, sq.y, gx, gy) > 48) {
            moveX = gx;
            moveY = gy;
          }
        } else if (sq.aiBehavior === "hold") {
          sq.dugIn = true;
        }
      }

      // Apply movement
      if (moveX != null && moveY != null) {
        const ang = Math.atan2(moveY - sq.y, moveX - sq.x);
        const spd = baseSpeed * suppSpeedMult;
        const step = Math.min(spd * dt, dist(sq.x, sq.y, moveX, moveY));
        const nextPos = resolveObstaclePush(level, sq, sq.x + Math.cos(ang) * step, sq.y + Math.sin(ang) * step, allowGarrison);
        sq.vx = (nextPos.x - sq.x) / Math.max(dt, 0.001);
        sq.vy = (nextPos.y - sq.y) / Math.max(dt, 0.001);
        sq.x = nextPos.x;
        sq.y = nextPos.y;
        sq.facing = ang;
      } else {
        sq.vx = 0;
        sq.vy = 0;
      }

      // Update individual soldier positions smoothly
      const moving = Math.hypot(sq.vx, sq.vy) > 6;
      for (let s = 0; s < sq.soldiers.length; s++) {
        const sol = sq.soldiers[s];
        if (!sol.alive) continue;
        if (sol.recoil > 0) sol.recoil = Math.max(0, sol.recoil - dt * 5);
        sol.phase += dt * (moving ? 9.5 : 1.8);
        const bobX = moving ? Math.cos(sol.phase) * 1.8 : 0;
        const bobY = moving ? Math.sin(sol.phase) * 1.8 : 0;
        const tx = sq.x + sol.ox + bobX;
        const ty = sq.y + sol.oy + bobY;
        sol.x += (tx - sol.x) * Math.min(1, dt * 10);
        sol.y += (ty - sol.y) * Math.min(1, dt * 10);
      }
    }

    // 3. Combat & Overwatch Ambush Pass
    for (let i = 0; i < state.squads.length; i++) {
      const sq = state.squads[i];
      const alive = aliveCount(sq);
      if (alive === 0) continue;
      if (sq.team === "red" && state.elapsed < sq.aiDelay) continue;

      const isMoving = Math.hypot(sq.vx, sq.vy) > 10;
      const suppRateMult = sq.suppression >= 70 ? 0.28 : sq.suppression >= 40 ? 0.56 : 1.0;

      // OVERWATCH AMBUSH CHECK (Blue)
      if (sq.team === "blue" && sq.overwatchReady && sq.overwatchCooldown <= 0) {
        let ambushTarget = null;
        let bestD = 305;
        for (let j = 0; j < state.squads.length; j++) {
          const e = state.squads[j];
          if (e.team !== "red" || aliveCount(e) === 0 || state.elapsed < e.aiDelay) continue;
          const eSpeed = Math.hypot(e.vx, e.vy);
          if (eSpeed < 8) continue;
          const d = dist(sq.x, sq.y, e.x, e.y);
          if (d > bestD) continue;
          const ang = Math.atan2(e.y - sq.y, e.x - sq.x);
          if (Math.abs(angleDiff(sq.overwatchAngle, ang)) <= 0.92 && hasLOS(level, sq.x, sq.y, e.x, e.y)) {
            bestD = d;
            ambushTarget = e;
          }
        }
        if (ambushTarget) {
          sq.facing = Math.atan2(ambushTarget.y - sq.y, ambushTarget.x - sq.x);
          sq.overwatchCooldown = 2.3;
          sq.overwatchFlash = 0.65;
          state.stats.overwatchAmbushes++;
          addCallout(state, ambushTarget.x, ambushTarget.y - 26, "AMBUSH!", "#facc15");
          for (let b = 0; b < 3; b++) {
            fireShot(state, sq, ambushTarget, {
              baseAcc: 0.78,
              damage: 44,
              suppression: 16,
              heavy: true,
              ambush: b === 0,
              tracerColor: "#fde047"
            });
          }
          continue;
        }
      }

      // ASSAULT CQB BREACH CHECK
      if (sq.team === "blue" && sq.action === "assault" && sq.breachCooldown <= 0) {
        let cqbTarget = null;
        let bestD = 72;
        for (let j = 0; j < state.squads.length; j++) {
          const e = state.squads[j];
          if (e.team !== "red" || aliveCount(e) === 0) continue;
          const d = dist(sq.x, sq.y, e.x, e.y);
          if (d <= bestD) {
            bestD = d;
            cqbTarget = e;
          }
        }
        if (cqbTarget) {
          sq.facing = Math.atan2(cqbTarget.y - sq.y, cqbTarget.x - sq.x);
          sq.breachCooldown = 0.55;
          state.stats.cqbBreaches++;
          if (Math.random() < 0.45) {
            addCallout(state, cqbTarget.x, cqbTarget.y - 24, "BREACH!", "#60a5fa");
          }
          const shots = Math.min(3, Math.max(1, Math.ceil(alive / 3)));
          for (let b = 0; b < shots; b++) {
            fireShot(state, sq, cqbTarget, {
              baseAcc: 0.80,
              damage: 58,
              suppression: 14,
              ignoreCoverRatio: 0.85,
              breach: b === 0,
              heavy: true,
              tracerColor: "#60a5fa"
            });
          }
          continue;
        }
      }

      // STANDARD / SUPPRESS FIRE
      sq.fireTimer -= dt * suppRateMult;
      if (sq.fireTimer > 0) continue;

      const maxRange = sq.role === "mg" ? 360 : sq.suppressActive ? 325 : 300;
      let target = null;

      if (sq.team === "blue" && sq.suppressActive) {
        // Pick enemy closest to suppression zone
        let bestZoneD = 92;
        for (let j = 0; j < state.squads.length; j++) {
          const e = state.squads[j];
          if (e.team !== "red" || aliveCount(e) === 0) continue;
          const dz = dist(sq.suppressTargetX, sq.suppressTargetY, e.x, e.y);
          if (dz < bestZoneD && dist(sq.x, sq.y, e.x, e.y) <= maxRange + 25 && hasLOS(level, sq.x, sq.y, e.x, e.y)) {
            bestZoneD = dz;
            target = e;
          }
        }
        // Even if no enemy directly in zone, fire visible suppression bursts into the zone!
        if (!target) {
          sq.fireTimer = 0.24;
          const aliveAtt = sq.soldiers.filter((s) => s.alive);
          const shooter = aliveAtt[Math.floor(Math.random() * aliveAtt.length)];
          if (shooter) {
            state.tracers.push({
              x1: shooter.x,
              y1: shooter.y,
              x2: sq.suppressTargetX + (Math.random() - 0.5) * 44,
              y2: sq.suppressTargetY + (Math.random() - 0.5) * 44,
              color: "#fbbf24",
              width: 2.0,
              life: 0.13,
              maxLife: 0.13
            });
          }
          continue;
        }
      } else {
        // Nearest visible enemy
        let bestD = maxRange;
        for (let j = 0; j < state.squads.length; j++) {
          const e = state.squads[j];
          if (e.team === sq.team || aliveCount(e) === 0) continue;
          if (e.team === "red" && state.elapsed < e.aiDelay) continue;
          const d = dist(sq.x, sq.y, e.x, e.y);
          if (d < bestD && hasLOS(level, sq.x, sq.y, e.x, e.y)) {
            bestD = d;
            target = e;
          }
        }
      }

      if (!target) {
        sq.fireTimer = 0.25;
        continue;
      }

      sq.facing = Math.atan2(target.y - sq.y, target.x - sq.x);

      if (sq.team === "blue" && sq.suppressActive) {
        sq.fireTimer = 0.20 + Math.random() * 0.08;
        fireShot(state, sq, target, {
          baseAcc: 0.34,
          damage: 18,
          suppression: 16.5,
          heavy: true,
          tracerColor: "#fbbf24"
        });
      } else if (sq.role === "mg") {
        sq.fireTimer = 0.19 + Math.random() * 0.08;
        fireShot(state, sq, target, {
          baseAcc: 0.52,
          damage: 32,
          suppression: 13.5,
          heavy: true,
          tracerColor: "#f87171"
        });
      } else {
        const sizeScale = clamp(1.35 - alive * 0.07, 0.55, 1.2);
        sq.fireTimer = (0.44 + Math.random() * 0.18) * sizeScale;
        const holdBonus = sq.dugIn ? 1.26 : 1.0;
        const movePen = isMoving ? 0.58 : 1.0;
        fireShot(state, sq, target, {
          baseAcc: 0.45 * holdBonus * movePen,
          damage: sq.team === "blue" ? 32 : 27,
          suppression: sq.team === "blue" ? 5.8 : 5.2,
          heavy: false
        });
      }
    }

    // 4. Objective Capture Progress
    let allCaptured = state.objectives.length > 0;
    for (let i = 0; i < state.objectives.length; i++) {
      const obj = state.objectives[i];
      let blueIn = false;
      let redIn = false;
      for (let j = 0; j < state.squads.length; j++) {
        const s = state.squads[j];
        if (aliveCount(s) === 0) continue;
        if (dist(s.x, s.y, obj.x, obj.y) <= obj.r + 12) {
          if (s.team === "blue") blueIn = true;
          else redIn = true;
        }
      }
      obj.contested = blueIn && redIn;
      if (blueIn && !redIn && obj.holdTime < 900) {
        obj.progress = clamp(obj.progress + dt / obj.holdTime, 0, 1);
        if (obj.progress >= 1) obj.captured = true;
      } else if (redIn && !blueIn && !obj.captured) {
        obj.progress = clamp(obj.progress - dt * 0.18, 0, 1);
      }
      if (!obj.captured) allCaptured = false;
    }

    // 5. Win / Loss Check
    const blueAlive = state.squads.filter((s) => s.team === "blue" && aliveCount(s) > 0).length;
    const redAlive = state.squads.filter((s) => s.team === "red" && aliveCount(s) > 0).length;

    if (blueAlive === 0) {
      state.result = "defeat";
      if (global.CL3_AUDIO) global.CL3_AUDIO.defeat();
    } else if (redAlive === 0 || (level.winType === "capture_or_clear" && allCaptured)) {
      state.result = "victory";
      if (global.CL3_AUDIO) global.CL3_AUDIO.victory();
    }
  }

  global.CL3_SIM = {
    createBattleState,
    issueOrder,
    stepSim,
    aliveCount,
    hasLOS
  };
})(window);
