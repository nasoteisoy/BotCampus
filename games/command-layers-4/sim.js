(function (global) {
  "use strict";

  const WORLD_W = 1000;
  const WORLD_H = 620;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  // Stealth Recon tuning.
  // A squad on Recon is concealed: hostiles only notice it inside RECON_DETECT_RANGE.
  // Its visor scan reaches RECON_SCAN_RANGE (scaled by the unit's recon bonus), so it
  // spots hidden enemies well before they can spot it.
  const RECON_DETECT_RANGE = 85;
  const RECON_SCAN_RANGE = 220;
  const SPOTTED_DURATION = 14; // seconds a SPOTTED! enemy stays marked
  const SPOTTED_DAMAGE_MULT = 1.25; // friendly fire against a spotted enemy

  // Fog of War vision (world units). r8: directional raycast LOS cones, not circles.
  const VISION_NORMAL = 235;
  const VISION_RECON = 290;
  const VISION_OVERWATCH_CONE = 310;
  const DEG = Math.PI / 180;
  // Forward cone per action: half-angle + range.
  const LOS_CONE = {
    recon: { half: 78 * DEG, range: 325 },
    overwatch: { half: 42 * DEG, range: 345 },
    ambush: { half: 65 * DEG, range: 250 },
    normal: { half: 62 * DEG, range: 275 }
  };
  // Small 360-degree close-awareness bubble so troopers notice enemies right beside them.
  const LOS_CLOSE_RADIUS = 65;
  // Peek-over-own-cover: a hard wall this close to the squad center is ignored by its own rays.
  const LOS_PEEK_DIST = 28;
  // Squad facing turn rate (radians per game-second).
  const FACING_TURN_RATE = 5.5;
  const LOS_RAYS = 128;
  // Realistic weapon reach: nobody fires or draws a suppression beam across the map.
  const WEAPON_RANGE_CAP = 350;
  const WEAPON_RANGE_CAP_HEAVY = 380;

  function normAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  // Distance from point P to segment AB
  function pointSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
    let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  // Static exoplanet outpost terrain features
  function createMapFeatures() {
    return {
      // Composite alloy blast walls (provide strong cover!)
      walls: [
        { id: "rear_wall", label: "Rear Ridge Wall", x: 222, y: 310, w: 18, h: 124, coverBonus: 0.55 },
        { id: "fwd_wall", label: "Forward Blast Wall", x: 458, y: 300, w: 18, h: 138, coverBonus: 0.58 },
        { id: "north_barricade", label: "North Barricade", x: 525, y: 205, w: 68, h: 16, coverBonus: 0.48 },
        { id: "east_ridge", label: "East Ridge Wall", x: 668, y: 350, w: 18, h: 108, coverBonus: 0.52 }
      ],
      // Alien sage-moss crystal groves (concealment + cover for Recon & Ambush!)
      groves: [
        { id: "north_grove", label: "North Crystal Grove", x: 565, y: 135, r: 74, coverBonus: 0.42 },
        { id: "south_grove", label: "South Moss Grove", x: 335, y: 472, r: 68, coverBonus: 0.45 },
        { id: "se_grove", label: "East Moss Rocks", x: 715, y: 485, r: 54, coverBonus: 0.35 }
      ],
      // Fortified OpFor Comm-Bunker (final Assault objective)
      bunker: {
        id: "comm_bunker",
        label: "OpFor Comm-Bunker",
        x: 842,
        y: 305,
        w: 92,
        h: 112,
        coverBonus: 0.72
      },
      // Visual craters & causeway lanes
      craters: [
        { x: 355, y: 225, r: 26 },
        { x: 605, y: 315, r: 30 },
        { x: 485, y: 470, r: 24 },
        { x: 760, y: 175, r: 28 }
      ]
    };
  }

  function makeSoldiers(count, squadX, squadY, faction) {
    const list = [];
    for (let i = 0; i < count; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const ox = (col === 0 ? -12 : 12) + ((i * 7) % 5 - 2);
      const oy = (row - (count / 4 - 0.5)) * 16;
      list.push({
        id: i,
        x: squadX + ox,
        y: squadY + oy,
        ox,
        oy,
        facing: faction === "enemy" ? Math.PI : 0,
        bobPhase: i * 0.9,
        stance: "stand", // stand, walk, sneak, crouch, sprint, hidden
        fireCd: 0.15 + (i % 4) * 0.18,
        ammo: 6 + (i % 3),
        maxAmmo: 8,
        reloadTimer: 0,
        muzzleFlash: 0,
        alive: true
      });
    }
    return list;
  }

  class BattlefieldSim {
    constructor() {
      this.map = createMapFeatures();
      this.reset();
    }

    reset() {
      this.time = 0;
      this.paused = false;
      this.speed = 0.5; // default pace: 0.5x
      this.squads = [];
      this.projectiles = [];
      this.smokes = [];
      this.grenades = [];
      this.explosions = [];
      this.callouts = [];
      this.selectedSquadId = "alpha1";
      this.activeAction = "move";
      this.orderLog = [];
      this.nextId = 1;
      this.act3Medic = false;
    }

    spawnSquad(opts) {
      const types = global.CL4Units.UNIT_TYPES;
      const profile = types[opts.unitType || "pulse_rifle"] || types.pulse_rifle;
      const sq = {
        id: opts.id || "sq_" + this.nextId++,
        callsign: opts.callsign || "SQUAD",
        faction: opts.faction || "player", // player | ally | enemy
        unitType: profile.id,
        profile,
        x: opts.x,
        y: opts.y,
        tx: opts.x,
        ty: opts.y,
        facing: opts.facing != null ? opts.facing : (opts.faction === "enemy" ? Math.PI : 0),
        desiredFacing: opts.facing != null ? opts.facing : (opts.faction === "enemy" ? Math.PI : 0),
        hp: opts.hp != null ? opts.hp : profile.maxHp,
        maxHp: opts.maxHp != null ? opts.maxHp : profile.maxHp,
        suppression: 0, // 0..100
        action: opts.action || "hold",
        targetSquadId: null,
        coneAngle: opts.facing != null ? opts.facing : 0,
        coneRange: 255,
        coneHalfAngle: 0.42,
        inCover: false,
        coverBonus: 0,
        inGrove: false,
        hidden: !!opts.hidden,
        revealed: !opts.hidden,
        ambushReady: false,
        ambushSprungAt: -10,
        spottedTimer: 0, // >0 while marked SPOTTED! by an enemy recon scan
        smokeCd: 0,
        fragCd: 0,
        scanPulse: 0,
        overwatchFlash: 0,
        scriptedProtected: !!opts.scriptedProtected,
        alive: true,
        soldiers: makeSoldiers(profile.soldiers, opts.x, opts.y, opts.faction)
      };
      this.squads.push(sq);
      return sq;
    }

    getSquad(id) {
      return this.squads.find((s) => s.id === id) || null;
    }

    getVisibleEnemies(forFaction) {
      return this.squads.filter((s) => {
        if (!s.alive) return false;
        const hostile = forFaction === "enemy" ? s.faction !== "enemy" : s.faction === "enemy";
        if (!hostile) return false;
        if (s.hidden && !s.revealed) return false;
        return true;
      });
    }

    addCallout(x, y, text, color) {
      this.callouts.push({
        x,
        y,
        text,
        color: color || "#fbbf24",
        life: 1.85,
        maxLife: 1.85
      });
    }

    // Issue one of the 9 squad commands!
    issueOrder(squadId, action, target) {
      const sq = this.getSquad(squadId);
      if (!sq || !sq.alive) return false;

      const t = target || { x: sq.x, y: sq.y };
      const tx = clamp(t.x != null ? t.x : sq.x, 38, WORLD_W - 38);
      const ty = clamp(t.y != null ? t.y : sq.y, 42, WORLD_H - 42);

      sq.action = action;
      sq.targetSquadId = t.enemyId || null;

      if (action === "move" || action === "recon" || action === "fallback") {
        sq.tx = tx;
        sq.ty = ty;
        sq.hidden = false;
        sq.ambushReady = false;
      } else if (action === "hold") {
        if (dist(sq.x, sq.y, tx, ty) > 22) {
          sq.tx = tx;
          sq.ty = ty;
        } else {
          sq.tx = sq.x;
          sq.ty = sq.y;
        }
        sq.hidden = false;
        sq.ambushReady = false;
      } else if (action === "smoke") {
        // Pop thermal smoke canisters toward target point!
        sq.tx = sq.x;
        sq.ty = sq.y;
        sq.facing = Math.atan2(ty - sq.y, tx - sq.x);
        sq.desiredFacing = sq.facing;
        this.launchSmokeCanisters(sq, tx, ty);
      } else if (action === "ambush") {
        sq.tx = tx;
        sq.ty = ty;
        sq.ambushReady = true;
      } else if (action === "overwatch") {
        sq.tx = sq.x;
        sq.ty = sq.y;
        sq.coneAngle = Math.atan2(ty - sq.y, tx - sq.x);
        sq.facing = sq.coneAngle;
        sq.desiredFacing = sq.facing;
        sq.hidden = false;
        sq.ambushReady = false;
      } else if (action === "suppress") {
        sq.tx = sq.x;
        sq.ty = sq.y;
        sq.hidden = false;
        sq.ambushReady = false;
        if (!sq.targetSquadId) {
          const near = this.findNearestHostile(sq, tx, ty, 120);
          if (near) sq.targetSquadId = near.id;
        }
        const targetSq = sq.targetSquadId ? this.getSquad(sq.targetSquadId) : null;
        sq.facing = targetSq
          ? Math.atan2(targetSq.y - sq.y, targetSq.x - sq.x)
          : Math.atan2(ty - sq.y, tx - sq.x);
        sq.desiredFacing = sq.facing;
      } else if (action === "assault") {
        sq.hidden = false;
        sq.ambushReady = false;
        if (!sq.targetSquadId) {
          const near = this.findNearestHostile(sq, tx, ty, 130);
          if (near) sq.targetSquadId = near.id;
        }
        const targetSq = sq.targetSquadId ? this.getSquad(sq.targetSquadId) : null;
        sq.tx = targetSq ? targetSq.x - Math.cos(Math.atan2(targetSq.y - sq.y, targetSq.x - sq.x)) * 56 : tx;
        sq.ty = targetSq ? targetSq.y - Math.sin(Math.atan2(targetSq.y - sq.y, targetSq.x - sq.x)) * 56 : ty;
      }

      this.orderLog.push({
        time: this.time,
        squadId: sq.id,
        action,
        x: tx,
        y: ty,
        targetSquadId: sq.targetSquadId
      });

      if (sq.faction === "player" && global.CL4Audio) {
        global.CL4Audio.playOrder();
      }
      return true;
    }

    weaponRange(sq) {
      const cap = sq.unitType === "heavy_repeater" ? WEAPON_RANGE_CAP_HEAVY : WEAPON_RANGE_CAP;
      return Math.min(sq.profile.fireRange, cap);
    }

    getVisionRadius(sq) {
      if (!sq) return VISION_NORMAL;
      if (sq.action === "recon") return VISION_RECON;
      return VISION_NORMAL;
    }

    // ---- r8 directional Line of Sight -------------------------------------

    losCone(sq) {
      if (sq.action === "recon") return LOS_CONE.recon;
      if (sq.action === "overwatch") return LOS_CONE.overwatch;
      if (sq.action === "ambush") return LOS_CONE.ambush;
      return LOS_CONE.normal;
    }

    // Overwatch looks down its assigned sector; everyone else looks where they face.
    losDirection(sq) {
      if (sq.action === "overwatch" && sq.coneAngle != null) return sq.coneAngle;
      return sq.facing || 0;
    }

    losDefaultFacing(sq) {
      return sq.faction === "enemy" ? Math.PI : 0;
    }

    // Hard/tall cover rectangles (blast walls, barricades, ridge walls, bunker walls).
    // Low craters and moss groves do not block sight.
    losRects() {
      if (this._losRects && this._losRectsMap === this.map) return this._losRects;
      const rects = [];
      for (const w of this.map.walls) {
        rects.push({ id: w.id, x0: w.x - w.w / 2, y0: w.y - w.h / 2, x1: w.x + w.w / 2, y1: w.y + w.h / 2 });
      }
      const b = this.map.bunker;
      if (b) rects.push({ id: b.id, x0: b.x - b.w / 2, y0: b.y - b.h / 2, x1: b.x + b.w / 2, y1: b.y + b.h / 2 });
      this._losRects = rects;
      this._losRectsMap = this.map;
      return rects;
    }

    static rectDist(r, x, y) {
      const cx = clamp(x, r.x0, r.x1);
      const cy = clamp(y, r.y0, r.y1);
      return Math.hypot(x - cx, y - cy);
    }

    static pointInRect(r, x, y, pad) {
      const p = pad || 0;
      return x >= r.x0 - p && x <= r.x1 + p && y >= r.y0 - p && y <= r.y1 + p;
    }

    // Rectangles this squad's own rays ignore (hugging / standing inside that cover).
    losIgnoredRects(sq) {
      const out = [];
      for (const r of this.losRects()) {
        if (BattlefieldSim.rectDist(r, sq.x, sq.y) <= LOS_PEEK_DIST) out.push(r);
      }
      return out;
    }

    // Active smoke clouds block sight.
    losSmokes() {
      return this.smokes.filter((sm) => sm.alpha >= 0.25);
    }

    // Distance along ray (ox,oy)+t*(dx,dy) to segment AB, or Infinity.
    static raySeg(ox, oy, dx, dy, ax, ay, bx, by) {
      const ex = bx - ax;
      const ey = by - ay;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) return Infinity;
      const qx = ax - ox;
      const qy = ay - oy;
      const t = (qx * ey - qy * ex) / den;
      const u = (qx * dy - qy * dx) / den;
      if (t < 0 || u < -1e-6 || u > 1 + 1e-6) return Infinity;
      return t;
    }

    // Nearest distance along ray to a rectangle boundary (0 if origin inside), or Infinity.
    static rayRect(ox, oy, dx, dy, r) {
      if (BattlefieldSim.pointInRect(r, ox, oy, 0)) return 0;
      let best = Infinity;
      best = Math.min(best, BattlefieldSim.raySeg(ox, oy, dx, dy, r.x0, r.y0, r.x1, r.y0));
      best = Math.min(best, BattlefieldSim.raySeg(ox, oy, dx, dy, r.x1, r.y0, r.x1, r.y1));
      best = Math.min(best, BattlefieldSim.raySeg(ox, oy, dx, dy, r.x1, r.y1, r.x0, r.y1));
      best = Math.min(best, BattlefieldSim.raySeg(ox, oy, dx, dy, r.x0, r.y1, r.x0, r.y0));
      return best;
    }

    // Nearest distance along ray to a circle (0 if origin inside), or Infinity.
    static rayCircle(ox, oy, dx, dy, cx, cy, cr) {
      const fx = ox - cx;
      const fy = oy - cy;
      const c = fx * fx + fy * fy - cr * cr;
      if (c <= 0) return 0;
      const b = fx * dx + fy * dy;
      const disc = b * b - c;
      if (disc < 0) return Infinity;
      const t = -b - Math.sqrt(disc);
      return t >= 0 ? t : Infinity;
    }

    // Is the straight line from squad to (x,y) blocked by hard cover or smoke?
    losBlocked(sq, x, y, ignored) {
      const d = dist(sq.x, sq.y, x, y);
      if (d < 1e-6) return false;
      const dx = (x - sq.x) / d;
      const dy = (y - sq.y) / d;
      for (const sm of this.losSmokes()) {
        const t = BattlefieldSim.rayCircle(sq.x, sq.y, dx, dy, sm.x, sm.y, sm.r * 0.92);
        // Smoke hides anything behind it and anything standing inside it.
        if (t < d - 0.5 || dist(x, y, sm.x, sm.y) < sm.r * 0.92) return true;
      }
      const ign = ignored || this.losIgnoredRects(sq);
      for (const r of this.losRects()) {
        if (ign.indexOf(r) >= 0) continue;
        // A target standing inside a structure is seen once the line reaches that structure.
        if (BattlefieldSim.pointInRect(r, x, y, 1)) continue;
        const t = BattlefieldSim.rayRect(sq.x, sq.y, dx, dy, r);
        if (t < d - 0.5) return true;
      }
      return false;
    }

    // Can this friendly squad see world point (x, y)? Directional cone + close bubble + raycast shadows.
    squadSeesPoint(sq, x, y) {
      if (!sq || !sq.alive) return false;
      const d = dist(sq.x, sq.y, x, y);
      const cone = this.losCone(sq);
      let inCone = false;
      if (d <= cone.range) {
        const ang = Math.atan2(y - sq.y, x - sq.x);
        inCone = d < 1e-6 || Math.abs(normAngle(ang - this.losDirection(sq))) <= cone.half;
      }
      if (!inCone && d > LOS_CLOSE_RADIUS) return false;
      return !this.losBlocked(sq, x, y);
    }

    // Line-of-sight test kept for Captain gating and engagement (not for drawing).
    isPointVisibleToPlayer(x, y) {
      // r9: Fog of War removed — the player sees the whole battlefield.
      return true;
    }

    isPointInFriendlyLos(x, y) {
      for (const sq of this.squads) {
        if (!sq.alive) continue;
        if (sq.faction !== "player" && sq.faction !== "ally") continue;
        if (this.squadSeesPoint(sq, x, y)) return true;
      }
      return false;
    }

    isSquadVisibleToPlayer(sq) {
      // r9: Fog of War removed — every squad is shown to the player.
      return true;
    }

    // r9: is this squad drawn on the player's map? Always, while alive (no shroud).
    // Gameplay stealth (hidden / Recon / Ambush concealment) still governs enemy detection.
    isSquadShownToPlayer(sq) {
      return !!sq && sq.alive;
    }

    // r9: live action state for the compact state pill, from what the squad is doing now.
    squadStateLabel(sq) {
      if (!sq || !sq.alive) return "";
      if (sq.suppression >= 55) return "PINNED";
      const moving = dist(sq.x, sq.y, sq.tx, sq.ty) > 5;
      const sneakingToAmbush = sq.action === "ambush" && moving;
      if (moving) {
        if (sq.action === "recon" || sneakingToAmbush) return "SNEAKING";
        if (sq.action === "fallback") return "FALLING BACK";
        if (sq.action === "assault") return "RUNNING";
        return "MOVING";
      }
      const concealed = (sq.hidden && !sq.revealed) || sq.action === "recon";
      if (concealed) return "HIDING";
      if (sq.smokeShownUntil != null && this.time < sq.smokeShownUntil) return "SMOKING";
      if (sq.action === "suppress") return "SUPPRESSING";
      const firing = sq.lastFiredAt != null && this.time - sq.lastFiredAt < 0.9;
      if (sq.action === "overwatch" && !firing) return "OVERWATCH";
      if (firing) return "FIRING";
      if (sq.action === "overwatch") return "OVERWATCH";
      return "HOLDING";
    }

    // Visibility polygon for one squad: same cone + bubble + occlusion rules as squadSeesPoint.
    // Returns a flat array [x0, y0, x1, y1, ...] ordered around the squad.
    computeLosPolygon(sq) {
      const cone = this.losCone(sq);
      const dir = this.losDirection(sq);
      const maxR = Math.max(cone.range, LOS_CLOSE_RADIUS);
      const ign = this.losIgnoredRects(sq);
      const rects = this.losRects().filter((r) => ign.indexOf(r) < 0);
      const smokes = this.losSmokes();
      const ox = sq.x;
      const oy = sq.y;

      // Inside smoke: blind.
      for (const sm of smokes) {
        if (dist(ox, oy, sm.x, sm.y) < sm.r * 0.92) return [];
      }

      const cast = (ang) => {
        const dx = Math.cos(ang);
        const dy = Math.sin(ang);
        const inCone = Math.abs(normAngle(ang - dir)) <= cone.half + 1e-9;
        let reach = inCone ? cone.range : LOS_CLOSE_RADIUS;
        for (const r of rects) {
          const t = BattlefieldSim.rayRect(ox, oy, dx, dy, r);
          if (t < reach) reach = t;
        }
        for (const sm of smokes) {
          const t = BattlefieldSim.rayCircle(ox, oy, dx, dy, sm.x, sm.y, sm.r * 0.92);
          if (t < reach) reach = t;
        }
        return reach;
      };

      const angles = [];
      for (let i = 0; i < LOS_RAYS; i++) angles.push(-Math.PI + (i / LOS_RAYS) * Math.PI * 2);
      const E = 0.0006;
      angles.push(dir - cone.half - E, dir - cone.half + E, dir + cone.half - E, dir + cone.half + E);
      const addPointAngles = (px, py) => {
        const a = Math.atan2(py - oy, px - ox);
        if (dist(ox, oy, px, py) > maxR + 80) return;
        angles.push(a - E, a, a + E);
      };
      for (const r of rects) {
        addPointAngles(r.x0, r.y0);
        addPointAngles(r.x1, r.y0);
        addPointAngles(r.x1, r.y1);
        addPointAngles(r.x0, r.y1);
      }
      for (const sm of smokes) {
        const d = dist(ox, oy, sm.x, sm.y);
        const rr = sm.r * 0.92;
        if (d > maxR + rr + 40 || d <= rr) continue;
        const a = Math.atan2(sm.y - oy, sm.x - ox);
        const off = Math.asin(Math.min(1, rr / d));
        angles.push(a - off - E, a - off + E, a + off - E, a + off + E);
      }
      // Sort by wrapped angle around the squad.
      const wrapped = angles.map((a) => {
        let w = a + Math.PI;
        w = w - Math.floor(w / (Math.PI * 2)) * Math.PI * 2;
        return w;
      });
      wrapped.sort((a, b) => a - b);
      const pts = [];
      let prev = -1;
      for (const w of wrapped) {
        if (w - prev < 1e-7) continue;
        prev = w;
        const ang = w - Math.PI;
        const t = cast(ang);
        pts.push(ox + Math.cos(ang) * t, oy + Math.sin(ang) * t);
      }
      return pts;
    }

    // Structures whose interior is lit because a friendly can see inside them
    // (e.g. the bunker garrison), so the rendered shroud matches the sim.
    losLitStructures() {
      const out = [];
      for (const r of this.losRects()) {
        const cx = (r.x0 + r.x1) / 2;
        const cy = (r.y0 + r.y1) / 2;
        let lit = this.isPointVisibleToPlayer(cx, cy);
        if (!lit) {
          for (const s of this.squads) {
            if (s.alive && s.faction === "enemy" && BattlefieldSim.pointInRect(r, s.x, s.y, 1) && this.isEnemyVisibleToPlayer(s)) {
              lit = true;
              break;
            }
          }
        }
        if (lit) out.push(r);
      }
      return out;
    }

    isEnemyVisibleToPlayer(enemy) {
      if (!enemy || !enemy.alive) return false;
      if (enemy.hidden && !enemy.revealed) return false;
      if (enemy.spottedTimer > 0) return true; // Recon mark stays on tactical sensors
      // r9: the shroud is gone, but Captain situation gates and friendly engagement still
      // use the real line-of-sight rules, so mission pacing is unchanged.
      return this.isPointInFriendlyLos(enemy.x, enemy.y);
    }

    // Shooter may engage target only inside weapon range, with detection, and
    // (for friendly shooters) only if the enemy is actually visible to the player.
    canEngage(sq, target) {
      if (!target || !target.alive) return false;
      if (!this.canDetect(sq, target)) return false;
      if (dist(sq.x, sq.y, target.x, target.y) > this.weaponRange(sq)) return false;
      if (this.isLineBlockedBySmoke(sq.x, sq.y, target.x, target.y)) return false;
      if (sq.faction !== "enemy" && target.faction === "enemy" && !this.isEnemyVisibleToPlayer(target)) return false;
      return true;
    }

    // Can `observer` see `target` well enough to aim at it?
    // Hidden (unrevealed) squads are invisible; a squad on Recon is concealed unless
    // the observer is inside RECON_DETECT_RANGE.
    canDetect(observer, target) {
      if (!target || !target.alive) return false;
      if (target.hidden && !target.revealed) return false;
      // Sneaking into an Ambush spot uses the same Recon concealment while moving.
      const sneakingToAmbush = target.action === "ambush" && dist(target.x, target.y, target.tx, target.ty) > 5;
      if ((target.action === "recon" || sneakingToAmbush) && dist(observer.x, observer.y, target.x, target.y) > RECON_DETECT_RANGE) {
        return false;
      }
      return true;
    }

    isSpotted(sq) {
      return !!sq && sq.spottedTimer > 0;
    }

    findNearestHostile(sq, x, y, maxR) {
      const hostiles = this.getVisibleEnemies(sq.faction);
      let best = null;
      let bestD = maxR || 9999;
      for (const h of hostiles) {
        if (!this.canDetect(sq, h)) continue;
        if (sq.faction !== "enemy" && h.faction === "enemy" && !this.isEnemyVisibleToPlayer(h)) continue;
        const d = dist(x, y, h.x, h.y);
        if (d < bestD) {
          bestD = d;
          best = h;
        }
      }
      return best;
    }

    launchSmokeCanisters(sq, tx, ty) {
      const smokeMod = sq.profile.actionMods.smoke || 1.0;
      const offsets = [
        { dx: -26, dy: -16 },
        { dx: 0, dy: 0 },
        { dx: 26, dy: 18 }
      ];
      offsets.forEach((off, idx) => {
        const s = sq.soldiers[idx % sq.soldiers.length];
        this.grenades.push({
          kind: "smoke",
          faction: sq.faction,
          sx: s ? s.x : sq.x,
          sy: s ? s.y : sq.y,
          tx: clamp(tx + off.dx, 50, WORLD_W - 50),
          ty: clamp(ty + off.dy, 50, WORLD_H - 50),
          t: 0,
          dur: 0.55 + idx * 0.1,
          radius: 66 * smokeMod
        });
      });
      sq.smokeShownUntil = this.time + 2.6;
      if (global.CL4Audio) global.CL4Audio.playSmoke();
      this.addCallout(tx, ty - 24, "THERMAL SMOKE", "#fbbf24");
    }

    launchPulseFrag(sq, soldier, tx, ty, targetSq) {
      this.grenades.push({
        kind: "frag",
        faction: sq.faction,
        sx: soldier.x,
        sy: soldier.y,
        tx: tx + (Math.random() * 24 - 12),
        ty: ty + (Math.random() * 24 - 12),
        t: 0,
        dur: 0.62,
        radius: 54,
        targetId: targetSq ? targetSq.id : null,
        damage: 16 * (sq.profile.actionMods.assault || 1.0)
      });
    }

    isLineBlockedBySmoke(ax, ay, bx, by) {
      for (const sm of this.smokes) {
        if (sm.alpha < 0.25) continue;
        const d = pointSegDist(sm.x, sm.y, ax, ay, bx, by);
        if (d < sm.r * 0.92) return true;
      }
      return false;
    }

    evaluateCover(sq) {
      sq.inCover = false;
      sq.coverBonus = 0;
      sq.inGrove = false;

      for (const w of this.map.walls) {
        const cx = clamp(sq.x, w.x - w.w / 2, w.x + w.w / 2);
        const cy = clamp(sq.y, w.y - w.h / 2, w.y + w.h / 2);
        if (dist(sq.x, sq.y, cx, cy) <= 44) {
          sq.inCover = true;
          sq.coverBonus = Math.max(sq.coverBonus, w.coverBonus);
        }
      }
      for (const g of this.map.groves) {
        if (dist(sq.x, sq.y, g.x, g.y) <= g.r + 14) {
          sq.inCover = true;
          sq.inGrove = true;
          sq.coverBonus = Math.max(sq.coverBonus, g.coverBonus);
        }
      }
      const b = this.map.bunker;
      if (Math.abs(sq.x - b.x) <= b.w * 0.68 && Math.abs(sq.y - b.y) <= b.h * 0.68) {
        sq.inCover = true;
        sq.coverBonus = Math.max(sq.coverBonus, b.coverBonus);
      }
    }

    step(rawDt) {
      if (this.paused) return;
      const dt = Math.min(rawDt, 0.05) * this.speed;
      if (dt <= 0) return;

      this.time += dt;

      // Update squads
      for (const sq of this.squads) {
        if (!sq.alive) continue;
        this.updateSquad(sq, dt);
      }

      this.separateSquads();

      // Update grenades & smoke canisters
      for (let i = this.grenades.length - 1; i >= 0; i--) {
        const g = this.grenades[i];
        g.t += dt;
        if (g.t >= g.dur) {
          if (g.kind === "smoke") {
            this.smokes.push({
              x: g.tx,
              y: g.ty,
              r: g.radius,
              life: 16,
              maxLife: 16,
              alpha: 0.9,
              seed: Math.random() * 10
            });
          } else if (g.kind === "frag") {
            this.explosions.push({
              x: g.tx,
              y: g.ty,
              r: g.radius,
              t: 0,
              dur: 0.48
            });
            if (global.CL4Audio) global.CL4Audio.playFrag();
            // Apply frag blast damage (ignores cover!)
            for (const sq of this.squads) {
              if (!sq.alive) continue;
              const hostile = g.faction === "enemy" ? sq.faction !== "enemy" : sq.faction === "enemy";
              if (!hostile) continue;
              if (dist(g.tx, g.ty, sq.x, sq.y) <= g.radius + 36) {
                this.applyDamage(sq, g.damage, true);
                sq.suppression = clamp(sq.suppression + 26, 0, 100);
              }
            }
            this.addCallout(g.tx, g.ty - 18, "FRAG!", "#38bdf8");
          }
          this.grenades.splice(i, 1);
        }
      }

      // Update smoke clouds
      for (let i = this.smokes.length - 1; i >= 0; i--) {
        const sm = this.smokes[i];
        sm.life -= dt;
        if (sm.life <= 0) {
          this.smokes.splice(i, 1);
        } else {
          sm.alpha = sm.life < 2.5 ? (sm.life / 2.5) * 0.88 : 0.88;
        }
      }

      // Update projectiles
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        p.t += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.t >= p.dur) {
          this.projectiles.splice(i, 1);
        }
      }

      // Update explosions
      for (let i = this.explosions.length - 1; i >= 0; i--) {
        const ex = this.explosions[i];
        ex.t += dt;
        if (ex.t >= ex.dur) this.explosions.splice(i, 1);
      }

      // Update floating callouts
      for (let i = this.callouts.length - 1; i >= 0; i--) {
        const c = this.callouts[i];
        c.life -= dt;
        c.y -= 14 * dt;
        if (c.life <= 0) this.callouts.splice(i, 1);
      }
    }

    // Light separation: alive squads never sit on top of each other's center.
    separateSquads() {
      const minSep = 48;
      const alive = this.squads.filter((s) => s.alive);
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < alive.length; i++) {
          for (let j = i + 1; j < alive.length; j++) {
            const a = alive[i];
            const b = alive[j];
            let dx = b.x - a.x;
            let dy = b.y - a.y;
            let d = Math.hypot(dx, dy);
            if (d >= minSep) continue;
            if (d < 0.001) {
              dx = 1;
              dy = 0;
              d = 1;
            }
            const push = (minSep - d) / 2;
            const nx = dx / d;
            const ny = dy / d;
            // Squads entering from off the map edge are not snapped onto the field.
            a.x = clamp(a.x - nx * push, Math.min(38, a.x), Math.max(WORLD_W - 38, a.x));
            a.y = clamp(a.y - ny * push, Math.min(42, a.y), Math.max(WORLD_H - 42, a.y));
            b.x = clamp(b.x + nx * push, Math.min(38, b.x), Math.max(WORLD_W - 38, b.x));
            b.y = clamp(b.y + ny * push, Math.min(42, b.y), Math.max(WORLD_H - 42, b.y));
          }
        }
      }
    }

    updateSquad(sq, dt) {
      const mods = sq.profile.actionMods;
      sq.overwatchFlash = Math.max(0, sq.overwatchFlash - dt * 2.5);
      sq.fragCd = Math.max(0, sq.fragCd - dt);
      sq.spottedTimer = Math.max(0, (sq.spottedTimer || 0) - dt);

      // Act 3 field medic: ALPHA-1 recovers while in cover and out of fire for a moment.
      if (sq.faction === "player" && sq.scriptedProtected && sq.inCover && this.act3Medic) {
        const sinceHit = this.time - (sq.lastDamagedAt == null ? -99 : sq.lastDamagedAt);
        if (sinceHit > 1.6 && sq.hp < 78) {
          sq.hp = Math.min(78, sq.hp + 5.5 * dt);
          const aliveCount = Math.max(1, Math.ceil((sq.hp / sq.maxHp) * sq.soldiers.length));
          for (let i = 0; i < sq.soldiers.length; i++) sq.soldiers[i].alive = i < aliveCount;
        }
      }

      // Suppression decay (Hold rallies fastest!)
      const rallyRate = sq.action === "hold" ? 26 * mods.hold : sq.action === "fallback" ? 20 : 11;
      sq.suppression = Math.max(0, sq.suppression - rallyRate * dt);

      // Movement logic — r2 ground pace: ~38% of r1 so infantry walk/jog is readable.
      // Recon creeps at ~48% of Move; Fall Back bounds a bit slower than Move;
      // Assault sprints at ~1.25x Move. Same pace for player, allies, and enemies.
      const GROUND_PACE = 0.38;
      let speed = sq.profile.moveSpeed * GROUND_PACE;
      if (sq.action === "recon") speed *= 0.48 * mods.recon;
      else if (sq.action === "fallback") speed *= 0.88 * mods.fallback;
      else if (sq.action === "assault") speed *= 1.25 * Math.min(1.15, mods.assault);
      else if (sq.action === "ambush") speed *= 0.48 * mods.recon; // sneak in at Recon creep pace
      else speed *= mods.move;

      // Suppression slows normal move, NOT fallback!
      if (sq.suppression > 45 && sq.action !== "fallback") {
        speed *= 0.48;
      }

      // If assaulting a live target squad, track toward it
      if (sq.action === "assault" && sq.targetSquadId) {
        const tgt = this.getSquad(sq.targetSquadId);
        if (tgt && tgt.alive) {
          const ang = Math.atan2(tgt.y - sq.y, tgt.x - sq.x);
          const d = dist(sq.x, sq.y, tgt.x, tgt.y);
          if (d > 62) {
            sq.tx = tgt.x - Math.cos(ang) * 52;
            sq.ty = tgt.y - Math.sin(ang) * 52;
          } else {
            sq.tx = sq.x;
            sq.ty = sq.y;
          }
        }
      }

      const dToTarget = dist(sq.x, sq.y, sq.tx, sq.ty);
      let isMoving = false;
      if (dToTarget > 5) {
        isMoving = true;
        const stepDist = Math.min(dToTarget, speed * dt);
        const moveAng = Math.atan2(sq.ty - sq.y, sq.tx - sq.x);
        sq.x += Math.cos(moveAng) * stepDist;
        sq.y += Math.sin(moveAng) * stepDist;
        // On fallback, keep facing toward threat while bounding backward!
        if (sq.action === "fallback") {
          const near = this.findNearestHostile(sq, sq.x, sq.y, 450);
          sq.desiredFacing = near ? Math.atan2(near.y - sq.y, near.x - sq.x) : moveAng + Math.PI;
        } else {
          sq.desiredFacing = moveAng;
        }
      } else if (sq.action === "overwatch") {
        sq.desiredFacing = sq.coneAngle;
      } else if (sq.action === "recon") {
        // Keep the last heading while scouting.
      } else if (sq.action === "ambush") {
        // Waiting in ambush: watch the front line (east for friendlies, west for enemies).
        sq.desiredFacing = this.losDefaultFacing(sq);
      } else {
        // Idle: face the front line (east for friendlies, west for enemies).
        sq.desiredFacing = this.losDefaultFacing(sq);
      }

      this.evaluateCover(sq);

      // Recon scanner pulse & hidden enemy spotting!
      if (sq.action === "recon") {
        sq.scanPulse = (sq.scanPulse + dt * 0.9) % 1;
        const spotRange = RECON_SCAN_RANGE * mods.recon;
        for (const other of this.squads) {
          if (!other.alive || !other.hidden || other.revealed) continue;
          const hostile = sq.faction === "enemy" ? other.faction !== "enemy" : other.faction === "enemy";
          if (hostile && dist(sq.x, sq.y, other.x, other.y) <= spotRange) {
            this.markSpotted(other);
            if (global.CL4Audio) global.CL4Audio.playComms();
          }
        }
      } else {
        sq.scanPulse = 0;
      }

      // Ambush stealth state & surprise spring!
      if (sq.action === "ambush" && !isMoving) {
        const ambushRadius = 140;
        const prey = this.findNearestHostile(sq, sq.x, sq.y, ambushRadius);
        if (this.isSpotted(sq)) {
          // Spotted by Recon: stealth is blown, so no surprise crit.
          sq.hidden = false;
          sq.revealed = true;
          if (prey && !this.isLineBlockedBySmoke(sq.x, sq.y, prey.x, prey.y)) {
            sq.ambushReady = false;
            sq.action = "hold";
          }
        } else {
          sq.hidden = true;
          sq.revealed = false;
          if (prey && !this.isLineBlockedBySmoke(sq.x, sq.y, prey.x, prey.y)) {
            // Spring the ambush!
            sq.hidden = false;
            sq.revealed = true;
            sq.ambushReady = false;
            sq.ambushSprungAt = this.time;
            sq.facing = Math.atan2(prey.y - sq.y, prey.x - sq.x);
            sq.desiredFacing = sq.facing;
            this.fireAmbushVolley(sq, prey);
            sq.action = "hold";
          }
        }
      }

      // Combat targeting & firing
      this.updateCombat(sq, dt, isMoving);

      // Smoothly turn toward the desired facing so LOS cones swing naturally.
      if (sq.desiredFacing == null) sq.desiredFacing = sq.facing;
      const turn = normAngle(sq.desiredFacing - sq.facing);
      const maxTurn = FACING_TURN_RATE * dt;
      sq.facing = Math.abs(turn) <= maxTurn ? sq.desiredFacing : normAngle(sq.facing + Math.sign(turn) * maxTurn);

      // Update individual soldiers
      this.updateSoldiers(sq, dt, isMoving);
    }

    // Recon reveal: strip hidden/ambush stealth and mark the enemy SPOTTED!.
    markSpotted(target) {
      target.revealed = true;
      target.hidden = false;
      target.spottedTimer = SPOTTED_DURATION;
      this.addCallout(target.x, target.y - 26, "SPOTTED!", "#34d399");
    }

    fireAmbushVolley(sq, prey) {
      const ambushMult = 2.4 * (sq.profile.actionMods.ambush || 1.0);
      this.addCallout(sq.x, sq.y - 28, "AMBUSH!", "#10b981");
      if (global.CL4Audio) global.CL4Audio.playAmbush();

      for (const s of sq.soldiers) {
        if (!s.alive) continue;
        s.muzzleFlash = 0.22;
        sq.lastFiredAt = this.time;
        s.facing = Math.atan2(prey.y - s.y, prey.x - s.x);
        this.spawnBolt(sq.faction, s.x, s.y, prey.x + (Math.random() * 26 - 13), prey.y + (Math.random() * 26 - 13), "#34d399");
      }
      this.applyDamage(prey, 28 * ambushMult, true);
      prey.suppression = clamp(prey.suppression + 65, 0, 100);
    }

    updateCombat(sq, dt, isMoving) {
      // Hidden ambushers hold fire completely!
      if (sq.action === "ambush" && sq.hidden) return;
      // Sneaking into the ambush spot: hold fire so the squad keeps its cover.
      if (sq.action === "ambush" && isMoving) return;
      // Concealed enemies (e.g. hidden scouts) stay silent until Recon spots them,
      // otherwise firing would give their position away.
      if (sq.hidden && !sq.revealed) return;
      // Pure move / recon focuses on movement/scouting
      if (sq.action === "move" && isMoving) return;
      if (sq.action === "recon") return;

      const mods = sq.profile.actionMods;
      let target = null;

      if (sq.action === "overwatch") {
        // Only fire on enemies inside the Overwatch cone!
        const hostiles = this.getVisibleEnemies(sq.faction);
        for (const h of hostiles) {
          if (!this.canEngage(sq, h)) continue;
          const d = dist(sq.x, sq.y, h.x, h.y);
          if (d > Math.min(sq.coneRange, this.weaponRange(sq))) continue;
          const ang = Math.atan2(h.y - sq.y, h.x - sq.x);
          if (Math.abs(normAngle(ang - sq.coneAngle)) <= sq.coneHalfAngle) {
            if (!this.isLineBlockedBySmoke(sq.x, sq.y, h.x, h.y)) {
              target = h;
              break;
            }
          }
        }
        if (target) sq.overwatchFlash = 1.0;
      } else if (sq.targetSquadId) {
        const t = this.getSquad(sq.targetSquadId);
        if (t && this.canEngage(sq, t)) {
          target = t;
        }
      }

      if (!target && sq.action !== "overwatch") {
        const near = this.findNearestHostile(sq, sq.x, sq.y, this.weaponRange(sq));
        if (near && this.canEngage(sq, near)) {
          target = near;
        }
      }

      if (!target) return;

      sq.facing = Math.atan2(target.y - sq.y, target.x - sq.x);
      sq.desiredFacing = sq.facing;

      // Automatic individual pulse-frag toss during close Assault!
      if (sq.action === "assault" && sq.fragCd <= 0 && dist(sq.x, sq.y, target.x, target.y) <= 165) {
        const thrower = sq.soldiers.find((s) => s.alive);
        if (thrower) {
          this.launchPulseFrag(sq, thrower, target.x, target.y, target);
          sq.fragCd = 2.4 / Math.max(0.8, mods.assault);
        }
      }

      // Suppression cuts return fire by ~70%!
      const pinnedPenalty = sq.suppression >= 55 ? 0.3 : 1.0;
      const rateMult =
        sq.action === "suppress" ? 2.1 * mods.suppress :
        sq.action === "overwatch" ? 1.45 * mods.overwatch :
        sq.action === "assault" ? 1.35 * mods.assault :
        sq.action === "fallback" ? 0.65 :
        1.0 * mods.hold;

      for (const s of sq.soldiers) {
        if (!s.alive) continue;
        if (s.reloadTimer > 0) {
          s.reloadTimer -= dt;
          continue;
        }
        s.fireCd -= dt * sq.profile.fireRate * rateMult * pinnedPenalty;
        if (s.fireCd <= 0) {
          s.fireCd = 0.68 + Math.random() * 0.42;
          s.ammo--;
          if (s.ammo <= 0) {
            s.reloadTimer = sq.action === "hold" ? 0.95 : 1.35;
            s.ammo = s.maxAmmo;
          }
          s.muzzleFlash = 0.14;
          sq.lastFiredAt = this.time;
          s.facing = Math.atan2(target.y - s.y, target.x - s.x);

          const boltColor =
            sq.faction === "enemy" ? "#f87171" :
            sq.action === "overwatch" ? "#fbbf24" :
            sq.action === "suppress" ? "#fb923c" : "#38bdf8";

          this.spawnBolt(
            sq.faction,
            s.x,
            s.y,
            target.x + (Math.random() * 28 - 14),
            target.y + (Math.random() * 28 - 14),
            boltColor
          );

          if (global.CL4Audio) {
            global.CL4Audio.playPulse(sq.faction === "enemy", sq.unitType === "heavy_repeater");
          }

          // Damage & suppression application
          let dmg = 1.9 * sq.profile.damage;
          let sup = 4.2;

          if (sq.action === "suppress") {
            dmg *= 0.55;
            sup *= 3.4 * mods.suppress;
          } else if (sq.action === "overwatch") {
            dmg *= 1.55 * mods.overwatch;
            sup *= 1.8;
          } else if (sq.action === "assault") {
            dmg *= 1.45 * mods.assault;
            sup *= 1.2;
          } else if (sq.action === "fallback") {
            dmg *= 0.5;
            sup *= 0.6;
          } else if (sq.action === "hold") {
            dmg *= 1.15 * mods.hold;
          }

          const ignoreCover = sq.action === "assault" && dist(sq.x, sq.y, target.x, target.y) < 110;
          // Spotted enemies take +25% from the side that spotted them.
          if (this.isSpotted(target) && sq.faction !== "enemy" && target.faction === "enemy") {
            dmg *= SPOTTED_DAMAGE_MULT;
          }
          this.applyDamage(target, dmg, ignoreCover);
          target.suppression = clamp(target.suppression + sup, 0, 100);
        }
      }
    }

    spawnBolt(faction, sx, sy, tx, ty, color) {
      const d = Math.max(10, dist(sx, sy, tx, ty));
      const speed = 560;
      const dur = d / speed;
      this.projectiles.push({
        faction,
        x: sx,
        y: sy,
        vx: (tx - sx) / dur,
        vy: (ty - sy) / dur,
        t: 0,
        dur,
        color
      });
    }

    applyDamage(target, rawDmg, ignoreCover) {
      if (!target.alive) return;
      let dmg = rawDmg / (target.profile.armor || 1.0);
      if (target.inCover && !ignoreCover) {
        let coverCut = target.coverBonus;
        // Training cover: ALPHA-1 gets a stronger cut while braced in cover.
        if (target.faction === "player" && target.scriptedProtected) coverCut = Math.min(0.78, coverCut + 0.16);
        dmg *= 1 - coverCut;
      }
      if (target.faction === "player" && target.scriptedProtected) {
        dmg *= 0.72;
      }
      if (target.action === "fallback") {
        dmg *= 0.38; // bounding low, weaving under covering fire
      } else if (target.action === "recon" && !target.inCover) {
        dmg *= 0.7; // low-profile creep (only reachable inside detection range)
      }
      target.hp = Math.max(0, target.hp - dmg);

      target.lastDamagedAt = this.time;

      // Training stim floor for player squad in Level: Squad so player can never soft-lock.
      // ALPHA-1 stays in fighting shape (about 5 of 8 troopers) instead of a 2-man wreck.
      if (target.scriptedProtected && target.faction === "player" && target.hp < 62) {
        target.hp = 62;
      } else if (target.scriptedProtected && target.hp < 34) {
        target.hp = 34;
      }

      // Sync visible alive soldiers with HP ratio
      const aliveCount = Math.max(
        target.hp > 0 ? 1 : 0,
        Math.ceil((target.hp / target.maxHp) * target.soldiers.length)
      );
      for (let i = 0; i < target.soldiers.length; i++) {
        target.soldiers[i].alive = i < aliveCount;
      }

      if (target.hp <= 0) {
        target.alive = false;
        this.addCallout(target.x, target.y - 16, target.callsign + " DOWN", target.faction === "enemy" ? "#34d399" : "#f87171");
      }
    }

    updateSoldiers(sq, dt, isMoving) {
      const cos = Math.cos(sq.facing);
      const sin = Math.sin(sq.facing);
      for (const s of sq.soldiers) {
        if (!s.alive) continue;
        s.muzzleFlash = Math.max(0, s.muzzleFlash - dt);

        // Formation offset rotated slightly to squad facing
        const spread = sq.inCover && !isMoving ? 0.72 : 1.0;
        const gx = sq.x + (s.ox * cos - s.oy * sin) * spread;
        const gy = sq.y + (s.ox * sin + s.oy * cos) * spread;

        // Recon, and moving into an Ambush spot, both use the slow stealth creep.
        const creeping = sq.action === "recon" || (sq.action === "ambush" && isMoving);
        const followRate = sq.action === "assault" ? 8.5 : creeping ? 4.2 : 6.2;
        s.x += (gx - s.x) * Math.min(1, followRate * dt);
        s.y += (gy - s.y) * Math.min(1, followRate * dt);

        if (isMoving) {
          s.bobPhase += dt * (sq.action === "assault" ? 13 : creeping ? 5.5 : 9);
          s.stance =
            creeping ? "sneak" :
            sq.action === "assault" ? "sprint" :
            sq.action === "fallback" ? "crouch" : "walk";
        } else {
          s.stance = sq.hidden ? "hidden" : (sq.inCover || sq.action === "hold" ? "crouch" : "stand");
        }
        s.facing = sq.facing;
      }
    }
  }

  global.CL4Sim = {
    WORLD_W,
    WORLD_H,
    RECON_DETECT_RANGE,
    RECON_SCAN_RANGE,
    SPOTTED_DURATION,
    VISION_NORMAL,
    VISION_RECON,
    VISION_OVERWATCH_CONE,
    LOS_CLOSE_RADIUS,
    BattlefieldSim,
    dist
  };
})(window);
