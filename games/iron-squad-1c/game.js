(() => {
  "use strict";

  // =========================================================================
  // CONSTANTS, RANKS, ROLES & VEHICLE SPECS (38A COMBINED ARMS)
  // =========================================================================
  const WORLD_W = 1120;
  const WORLD_H = 740;

  const RANKS = [
    { id: 0, code: "PVT", name: "Private",    chevText: "^",    maxHp: 100, rof: 1.00, dmg: 12, acc: 0.86, xpNext: 35,  auraRof: 1.00, auraDmg: 1.00 },
    { id: 1, code: "CPL", name: "Corporal",   chevText: "^^",   maxHp: 125, rof: 1.18, dmg: 15, acc: 0.91, xpNext: 85,  auraRof: 1.00, auraDmg: 1.00 },
    { id: 2, code: "SGT", name: "Sergeant",   chevText: "^^^",  maxHp: 155, rof: 1.35, dmg: 18, acc: 0.95, xpNext: 155, auraRof: 1.00, auraDmg: 1.00 },
    { id: 3, code: "LT",  name: "Lieutenant", chevText: "▬",    maxHp: 190, rof: 1.50, dmg: 22, acc: 0.98, xpNext: 245, auraRof: 1.22, auraDmg: 1.05 },
    { id: 4, code: "CPT", name: "Captain",    chevText: "▬▬★",  maxHp: 230, rof: 1.68, dmg: 26, acc: 1.00, xpNext: 9999, auraRof: 1.32, auraDmg: 1.15 }
  ];

  const SQUAD_META = {
    alpha: { name: "ALPHA", color: "#3b9eff", dark: "#173c66", light: "#93c5fd" },
    bravo: { name: "BRAVO", color: "#2dd4bf", dark: "#134e4a", light: "#99f6e4" }
  };

  const ROLE_BY_SLOT = ["rifle", "mg", "at", "medic"];
  const INIT_RANK_BY_SLOT = [2, 1, 1, 0]; // SGT Rifle, CPL MG, CPL AT, PVT MED

  const ROLE_META = {
    rifle: { tag: "",    short: "RIF", color: "#fde047", cw: 37, ch: 56, ax: 18.5, ay: 47, range: 210, baseReload: 0.62, speed: 88 },
    mg:    { tag: "MG",  short: "MG",  color: "#fbbf24", cw: 50, ch: 51, ax: 25,   ay: 46, range: 230, baseReload: 0.85, speed: 80 },
    at:    { tag: "AT",  short: "AT",  color: "#fb923c", cw: 46, ch: 51, ax: 23,   ay: 46, range: 250, baseReload: 1.85, speed: 82 },
    medic: { tag: "MED", short: "MED", color: "#4ade80", cw: 34, ch: 51, ax: 17,   ay: 46, range: 185, baseReload: 0.92, speed: 92 }
  };

  const VEHICLE_SPECS = {
    tank: {
      labelPlayer: "TANK 1C", labelEnemy: "ENEMY 1C", tag: "1C",
      hullW: 90, hullH: 66, anchorX: 45, anchorY: 46,
      turretW: 88, turretH: 44, treadRows: 4, radius: 30,
      shadowRx: 34, shadowRy: 21, ringRx: 38, ringRy: 24,
      muzzleDist: 38, muzzleYOff: -10, labelYOff: -48,
      hp: 550, speed: 74, range: 295, reloadTime: 1.35, turnRate: 2.6, turretTurn: 3.4
    },
    halftrack: {
      labelPlayer: "HALF-TRACK", labelEnemy: "FOE HT", tag: "HT",
      hullW: 79, hullH: 49, anchorX: 39.5, anchorY: 35,
      turretW: 54, turretH: 27, treadRows: 1, radius: 26,
      shadowRx: 30, shadowRy: 18, ringRx: 34, ringRy: 21,
      muzzleDist: 28, muzzleYOff: -14, labelYOff: -40,
      hp: 360, speed: 104, range: 245, reloadTime: 0.60, turnRate: 3.5, turretTurn: 5.2
    },
    rocket_tank: {
      labelPlayer: "ROCKET TANK", labelEnemy: "FOE RKT", tag: "RKT",
      hullW: 94, hullH: 64, anchorX: 47, anchorY: 47,
      turretW: 48, turretH: 40, treadRows: 1, radius: 32,
      shadowRx: 36, shadowRy: 22, ringRx: 40, ringRy: 25,
      muzzleDist: 24, muzzleYOff: -22, labelYOff: -54,
      hp: 480, speed: 62, range: 355, reloadTime: 3.0, turnRate: 2.1, turretTurn: 2.8
    }
  };

  const REINFORCE_COST = 50;
  const ROCKET_COST = 100;
  const MAX_ROCKET_TANKS = 2;
  const MAX_WAVES = 5;

  // =========================================================================
  // AUDIO (LIGHTWEIGHT WEB AUDIO SFX)
  // =========================================================================
  class SoundFX {
    constructor() {
      this.enabled = true;
      this.ctx = null;
    }
    ensure() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    playRifle(pitchVar = 1) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(310 * pitchVar, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.055);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
    }
    playRocket() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.22), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + 0.21);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(filter).connect(g).connect(ctx.destination);
      src.start(now);
    }
    playHeal() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
      g.gain.setValueAtTime(0.055, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    }
    playCannon() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.24);
      g.gain.setValueAtTime(0.20, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.16), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.13, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      src.connect(ng).connect(ctx.destination);
      src.start(now);
    }
    playExplosion() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(90, now);
      osc.frequency.exponentialRampToValueAtTime(22, now + 0.34);
      g.gain.setValueAtTime(0.15, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.37);
    }
    playOrder() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.setValueAtTime(760, now + 0.045);
      g.gain.setValueAtTime(0.055, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    }
    playPromote() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + i * 0.065);
        g.gain.setValueAtTime(0.085, now + i * 0.065);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.065 + 0.18);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + i * 0.065);
        osc.stop(now + i * 0.065 + 0.19);
      });
    }
  }

  const sfx = new SoundFX();

  // =========================================================================
  // ASSET LOADING
  // =========================================================================
  const ASSETS = {
    vehicles: {
      tank:        { friendlyHull: null, friendlyTurret: null, enemyHull: null, enemyTurret: null, turretOffsets: [] },
      halftrack:   { friendlyHull: null, friendlyTurret: null, enemyHull: null, enemyTurret: null, turretOffsets: [] },
      rocket_tank: { friendlyHull: null, friendlyTurret: null, enemyHull: null, enemyTurret: null, turretOffsets: [] }
    },
    soldiers: {
      rifle: { friendly: null, enemy: null },
      mg:    { friendly: null, enemy: null },
      at:    { friendly: null, enemy: null },
      medic: { friendly: null, enemy: null }
    },
    ready: false
  };

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error("Failed to load " + src));
      im.src = src;
    });
  }

  async function loadAllAssets() {
    const [
      tankFH, tankFT, tankEH, tankET,
      htFH, htFT, htEH, htET,
      rtFH, rtFT, rtEH, rtET,
      sRifleF, sRifleE,
      sMgF, sMgE,
      sAtF, sAtE,
      sMedF, sMedE,
      turretMeta,
      units38Meta
    ] = await Promise.all([
      loadImage("assets/tank_hull_treads_32x4.png"),
      loadImage("assets/sheet_turret_32.png"),
      loadImage("assets/enemy_tank_hull_treads_32x4.png"),
      loadImage("assets/enemy_tank_turret_32.png"),
      loadImage("assets/halftrack_friendly_hull_32.png"),
      loadImage("assets/halftrack_friendly_turret_32.png"),
      loadImage("assets/halftrack_enemy_hull_32.png"),
      loadImage("assets/halftrack_enemy_turret_32.png"),
      loadImage("assets/rocket_tank_friendly_hull_32.png"),
      loadImage("assets/rocket_tank_friendly_turret_32.png"),
      loadImage("assets/rocket_tank_enemy_hull_32.png"),
      loadImage("assets/rocket_tank_enemy_turret_32.png"),
      loadImage("assets/soldier_37c_friendly_16x4.png"),
      loadImage("assets/soldier_37c_enemy_16x4.png"),
      loadImage("assets/soldier_mg_friendly_16x4.png"),
      loadImage("assets/soldier_mg_enemy_16x4.png"),
      loadImage("assets/soldier_at_friendly_16x4.png"),
      loadImage("assets/soldier_at_enemy_16x4.png"),
      loadImage("assets/soldier_medic_friendly_16x4.png"),
      loadImage("assets/soldier_medic_enemy_16x4.png"),
      fetch("assets/turret_meta.json").then(r => r.json()),
      fetch("assets/units_38_meta.json").then(r => r.json())
    ]);

    ASSETS.vehicles.tank = {
      friendlyHull: tankFH, friendlyTurret: tankFT,
      enemyHull: tankEH, enemyTurret: tankET,
      turretOffsets: turretMeta.turret_offset_px_by_hull_heading
    };
    ASSETS.vehicles.halftrack = {
      friendlyHull: htFH, friendlyTurret: htFT,
      enemyHull: htEH, enemyTurret: htET,
      turretOffsets: units38Meta.vehicles.halftrack.turret_offset_px_by_hull_heading
    };
    ASSETS.vehicles.rocket_tank = {
      friendlyHull: rtFH, friendlyTurret: rtFT,
      enemyHull: rtEH, enemyTurret: rtET,
      turretOffsets: units38Meta.vehicles.rocket_tank.turret_offset_px_by_hull_heading
    };

    ASSETS.soldiers.rifle = { friendly: sRifleF, enemy: sRifleE };
    ASSETS.soldiers.mg    = { friendly: sMgF,    enemy: sMgE };
    ASSETS.soldiers.at    = { friendly: sAtF,    enemy: sAtE };
    ASSETS.soldiers.medic = { friendly: sMedF,   enemy: sMedE };

    ASSETS.ready = true;
  }

  // =========================================================================
  // MATH & SPRITE HEADING HELPERS
  // =========================================================================
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
  function angleDiff(a, b) {
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  function angleToHeading32(rad) {
    const norm = (rad - Math.PI / 2) / (Math.PI * 2);
    return ((Math.round(norm * 32) % 32) + 32) % 32;
  }
  function angleToHeading16(rad) {
    const norm = (rad - Math.PI / 2) / (Math.PI * 2);
    return ((Math.round(norm * 16) % 16) + 16) % 16;
  }

  // =========================================================================
  // MAP PROPS
  // =========================================================================
  const SANDBAGS = [
    { x: 350, y: 310, w: 66, h: 18, dir: "h" },
    { x: 520, y: 245, w: 72, h: 18, dir: "h" },
    { x: 710, y: 320, w: 66, h: 18, dir: "h" },
    { x: 410, y: 470, w: 68, h: 18, dir: "h" },
    { x: 650, y: 465, w: 68, h: 18, dir: "h" },
    { x: 250, y: 415, w: 20, h: 58, dir: "v" },
    { x: 855, y: 405, w: 20, h: 58, dir: "v" }
  ];

  const CRATES = [
    { x: 295, y: 245, s: 22 },
    { x: 318, y: 252, s: 18 },
    { x: 790, y: 245, s: 22 },
    { x: 775, y: 520, s: 20 },
    { x: 330, y: 545, s: 20 }
  ];

  const CRATERS = [
    { x: 470, y: 355, r: 22 },
    { x: 640, y: 385, r: 26 },
    { x: 560, y: 170, r: 18 },
    { x: 220, y: 295, r: 20 },
    { x: 895, y: 280, r: 24 },
    { x: 515, y: 565, r: 19 }
  ];

  const TUFTS = [];
  for (let i = 0; i < 140; i++) {
    const sx = ((i * 197 + 43) % (WORLD_W - 60)) + 30;
    const sy = ((i * 311 + 89) % (WORLD_H - 60)) + 30;
    TUFTS.push({ x: sx, y: sy, kind: i % 3 });
  }

  // =========================================================================
  // GAME STATE
  // =========================================================================
  const state = {
    mode: "start",
    time: 0,
    wave: 1,
    waveDelay: 0,
    req: 120,
    kills: 0,
    promotions: 0,
    highestRank: 2,
    healsCount: 0,
    rocketsFired: 0,
    mgBurstsFired: 0,
    selection: "all", // all | armor | alpha | bravo
    formation: "wedge", // wedge | line
    squadOrders: {
      alpha: { mode: "escort", x: 460, y: 485, facing: -Math.PI / 2, focusId: null },
      bravo: { mode: "escort", x: 660, y: 485, facing: -Math.PI / 2, focusId: null }
    },
    armorOrder: { x: 560, y: 485, active: false, focusId: null },
    waypointFx: [],
    vehicles: [],
    soldiers: [],
    enemies: [],
    projectiles: [],
    particles: [],
    healPulses: [],
    dynamicCraters: [],
    floatTexts: [],
    screenShake: 0,
    nextEntityId: 1,
    cam: { x: 560, y: 445, zoom: 0.64, zoomTarget: 0.64 }
  };

  // =========================================================================
  // ENTITY FACTORIES
  // =========================================================================
  function createFriendlyVehicle(vehicleType, x, y, slotIdx) {
    const spec = VEHICLE_SPECS[vehicleType];
    return {
      id: state.nextEntityId++,
      kind: "vehicle",
      vehicleType,
      team: "player",
      slotIdx,
      x, y,
      vx: 0, vy: 0,
      hullAngle: -Math.PI / 2,
      turretAngle: -Math.PI / 2,
      treadDist: 0,
      hp: spec.hp,
      maxHp: spec.hp,
      speed: spec.speed,
      range: spec.range,
      reload: 0.25,
      reloadTime: spec.reloadTime,
      burstLeft: 0,
      burstCd: 0,
      salvoTarget: null,
      recoil: 0,
      muzzleFlash: 0,
      alive: true,
      radius: spec.radius,
      orderX: x,
      orderY: y,
      orderActive: false
    };
  }

  function createFriendlySoldier(squad, slotIdx, rankId, x, y, roleOverride) {
    const r = RANKS[rankId];
    const role = roleOverride || ROLE_BY_SLOT[slotIdx % 4];
    const rm = ROLE_META[role];
    return {
      id: state.nextEntityId++,
      kind: "soldier",
      team: "player",
      squad,
      slotIdx,
      role,
      rankId,
      xp: 0,
      hp: r.maxHp,
      maxHp: r.maxHp,
      x, y,
      vx: 0, vy: 0,
      facingX: 1,
      headingAngle: -Math.PI / 2,
      walkPhase: 1,
      speed: rm.speed,
      range: rm.range,
      reload: Math.random() * 0.35,
      baseReload: rm.baseReload,
      burstLeft: 0,
      burstCd: 0,
      healCd: 1.4 + Math.random() * 0.6,
      pinTimer: 0,
      muzzleFlash: 0,
      inCover: false,
      isLeader: false,
      auraBuffed: false,
      alive: true,
      radius: 13
    };
  }

  function createEnemySoldier(x, y, squadId, role = "rifle") {
    const rm = ROLE_META[role] || ROLE_META.rifle;
    const hpBase = role === "mg" ? 82 : role === "at" ? 76 : role === "medic" ? 72 : 68;
    const dmgBase = role === "at" ? 22 : role === "mg" ? 7 : role === "medic" ? 6 : 8;
    return {
      id: state.nextEntityId++,
      kind: "soldier",
      team: "enemy",
      role,
      squadId,
      x, y,
      vx: 0, vy: 0,
      facingX: -1,
      headingAngle: Math.PI / 2,
      walkPhase: 1,
      hp: hpBase + state.wave * 8,
      maxHp: hpBase + state.wave * 8,
      speed: role === "mg" ? 52 : role === "medic" ? 62 : 58,
      range: role === "at" ? 220 : role === "mg" ? 205 : 185,
      reload: 0.4 + Math.random() * 0.6,
      baseReload: role === "at" ? 2.25 : role === "mg" ? 1.05 : 1.05,
      burstLeft: 0,
      burstCd: 0,
      healCd: 2.2 + Math.random() * 0.8,
      pinTimer: 0,
      dmg: dmgBase + Math.floor(state.wave * 1.2),
      muzzleFlash: 0,
      alive: true,
      radius: 13
    };
  }

  function createEnemyVehicle(vehicleType, x, y) {
    const spec = VEHICLE_SPECS[vehicleType];
    const hp = vehicleType === "halftrack"
      ? 195 + state.wave * 28
      : vehicleType === "rocket_tank"
        ? 290 + state.wave * 38
        : 270 + state.wave * 40;
    const spd = vehicleType === "halftrack" ? 68 : vehicleType === "rocket_tank" ? 38 : 44;
    const dmg = vehicleType === "halftrack"
      ? 10 + state.wave
      : vehicleType === "rocket_tank"
        ? 28 + state.wave * 3
        : 32 + state.wave * 4;
    return {
      id: state.nextEntityId++,
      kind: "vehicle",
      vehicleType,
      team: "enemy",
      x, y,
      vx: 0, vy: 0,
      hullAngle: Math.PI / 2,
      turretAngle: Math.PI / 2,
      treadDist: 0,
      hp,
      maxHp: hp,
      speed: spd,
      range: vehicleType === "rocket_tank" ? 315 : vehicleType === "halftrack" ? 220 : 255,
      reload: 1.0,
      reloadTime: vehicleType === "halftrack" ? 0.95 : vehicleType === "rocket_tank" ? 3.5 : 2.1,
      burstLeft: 0,
      burstCd: 0,
      salvoTarget: null,
      dmg,
      recoil: 0,
      muzzleFlash: 0,
      alive: true,
      radius: spec.radius
    };
  }

  function getPrimaryArmor() {
    const alive = state.vehicles.filter(v => v.alive);
    if (alive.length === 0) return null;
    return alive.find(v => v.vehicleType === "tank")
      || alive.find(v => v.vehicleType === "halftrack")
      || alive[0];
  }

  function getArmorSlots(anchorX, anchorY, facing, count) {
    const fwdX = Math.cos(facing), fwdY = Math.sin(facing);
    const rightX = -fwdY, rightY = fwdX;
    // Staggered armored column so Tank 1C, Half-Track, and Rocket Tank never overlap
    const offsets = [
      { f:  14, r:   0 },   // Lead Tank 1C
      { f: -20, r: -72 },   // Half-Track flank
      { f: -58, r:  62 },   // Rocket Tank support
      { f: -84, r: -26 }    // 2nd Rocket Tank rear
    ];
    const out = [];
    for (let i = 0; i < count; i++) {
      const o = offsets[i % offsets.length];
      out.push({
        x: clamp(anchorX + fwdX * o.f + rightX * o.r, 56, WORLD_W - 56),
        y: clamp(anchorY + fwdY * o.f + rightY * o.r, 56, WORLD_H - 56)
      });
    }
    return out;
  }

  // =========================================================================
  // FORMATION SLOT CALCULATOR (WEDGE / LINE / ARMOR ESCORT)
  // =========================================================================
  function getSquadSlots(squadName, anchorX, anchorY, facing, mode) {
    const fwdX = Math.cos(facing);
    const fwdY = Math.sin(facing);
    const rightX = -fwdY;
    const rightY = fwdX;

    const lead = getPrimaryArmor();
    if (mode === "escort" && lead) {
      const tx = lead.x;
      const ty = lead.y;
      const tf = lead.hullAngle;
      const tfx = Math.cos(tf), tfy = Math.sin(tf);
      const trx = -tfy, try_ = tfx;
      const side = squadName === "alpha" ? -1 : 1;
      const offsets = [
        { f:  58, r: side * 116 },
        { f:   6, r: side * 150 },
        { f: -48, r: side * 124 },
        { f: -98, r: side * 154 }
      ];
      return offsets.map(o => ({
        x: clamp(tx + tfx * o.f + trx * o.r, 42, WORLD_W - 42),
        y: clamp(ty + tfy * o.f + try_ * o.r, 42, WORLD_H - 42)
      }));
    }

    if (mode === "line") {
      const lat = [-72, -24, 24, 72];
      return lat.map(l => ({
        x: clamp(anchorX + rightX * l, 42, WORLD_W - 42),
        y: clamp(anchorY + rightY * l, 42, WORLD_H - 42)
      }));
    }

    const wedge = [
      { f:  38, r:   0 },
      { f: -10, r: -52 },
      { f: -10, r:  52 },
      { f: -54, r:   0 }
    ];
    return wedge.map(o => ({
      x: clamp(anchorX + fwdX * o.f + rightX * o.r, 42, WORLD_W - 42),
      y: clamp(anchorY + fwdY * o.f + rightY * o.r, 42, WORLD_H - 42)
    }));
  }

  function updateSquadLeaders() {
    for (const sq of ["alpha", "bravo"]) {
      const members = state.soldiers.filter(s => s.squad === sq && s.alive);
      members.forEach(m => { m.isLeader = false; });
      if (members.length === 0) continue;
      members.sort((a, b) => (b.rankId - a.rankId) || (b.xp - a.xp) || (a.slotIdx - b.slotIdx));
      members[0].isLeader = true;
    }
  }

  // =========================================================================
  // COMBINED-ARMS WAVE SPAWNING & RESET
  // =========================================================================
  function spawnWave(waveNum) {
    state.wave = waveNum;

    const spawnPoints = [
      { x: 240, y: 68 },
      { x: 560, y: 58 },
      { x: 880, y: 68 },
      { x: 1020, y: 200 }
    ];

    // Combined-arms enemy infantry squads
    const squadComps = {
      1: [ ["rifle", "mg", "rifle"], ["rifle", "medic", "at"] ],
      2: [ ["rifle", "mg", "at"], ["rifle", "medic", "mg"] ],
      3: [ ["rifle", "mg", "at", "medic"], ["rifle", "mg", "rifle"], ["rifle", "at", "medic"] ],
      4: [ ["rifle", "mg", "at", "medic"], ["rifle", "mg", "at", "medic"], ["rifle", "mg", "at"] ],
      5: [ ["rifle", "mg", "at", "medic"], ["rifle", "mg", "at", "medic"], ["rifle", "mg", "at", "medic"], ["rifle", "mg", "at"] ]
    };

    const squads = squadComps[waveNum] || squadComps[5];
    squads.forEach((roles, sIdx) => {
      const sp = spawnPoints[sIdx % spawnPoints.length];
      roles.forEach((role, i) => {
        const ox = (i - (roles.length - 1) / 2) * 36;
        const oy = (i % 2) * 24;
        state.enemies.push(createEnemySoldier(
          clamp(sp.x + ox, 50, WORLD_W - 50),
          clamp(sp.y + oy, 45, WORLD_H - 45),
          sIdx,
          role
        ));
      });
    });

    // Combined-arms enemy armor per wave
    const armorWaves = {
      1: [ { type: "halftrack", x: 560, y: 74 } ],
      2: [ { type: "halftrack", x: 350, y: 76 }, { type: "tank", x: 740, y: 74 } ],
      3: [ { type: "halftrack", x: 260, y: 80 }, { type: "tank", x: 560, y: 74 }, { type: "rocket_tank", x: 850, y: 70 } ],
      4: [ { type: "halftrack", x: 240, y: 80 }, { type: "tank", x: 500, y: 72 }, { type: "halftrack", x: 740, y: 82 }, { type: "rocket_tank", x: 920, y: 70 } ],
      5: [ { type: "halftrack", x: 210, y: 82 }, { type: "tank", x: 430, y: 72 }, { type: "rocket_tank", x: 640, y: 68 }, { type: "tank", x: 830, y: 72 }, { type: "halftrack", x: 970, y: 86 } ]
    };

    (armorWaves[waveNum] || armorWaves[5]).forEach(v => {
      state.enemies.push(createEnemyVehicle(v.type, v.x, v.y));
    });

    showBanner(`WAVE ${waveNum}/${MAX_WAVES} — COMBINED ARMS INCOMING!`);
  }

  function resetGame(startPlaying = false) {
    state.mode = startPlaying ? "play" : "start";
    state.time = 0;
    state.wave = 1;
    state.waveDelay = 0;
    state.req = 120;
    state.kills = 0;
    state.promotions = 0;
    state.highestRank = 2;
    state.healsCount = 0;
    state.rocketsFired = 0;
    state.mgBurstsFired = 0;
    state.selection = "all";
    state.formation = "wedge";
    state.projectiles = [];
    state.particles = [];
    state.healPulses = [];
    state.dynamicCraters = [];
    state.floatTexts = [];
    state.waypointFx = [];
    state.enemies = [];
    state.screenShake = 0;

    // Starting friendly armor: Tank 1C + Half-Track
    state.vehicles = [
      createFriendlyVehicle("tank", 560, 485, 0),
      createFriendlyVehicle("halftrack", 478, 512, 1)
    ];

    state.armorOrder = { x: 560, y: 485, active: false, focusId: null };
    state.squadOrders.alpha = { mode: "escort", x: 440, y: 485, facing: -Math.PI / 2, focusId: null };
    state.squadOrders.bravo = { mode: "escort", x: 680, y: 485, facing: -Math.PI / 2, focusId: null };

    state.soldiers = [];
    const alphaSlots = getSquadSlots("alpha", 440, 485, -Math.PI / 2, "escort");
    const bravoSlots = getSquadSlots("bravo", 680, 485, -Math.PI / 2, "escort");
    for (let i = 0; i < 4; i++) {
      state.soldiers.push(createFriendlySoldier("alpha", i, INIT_RANK_BY_SLOT[i], alphaSlots[i].x, alphaSlots[i].y, ROLE_BY_SLOT[i]));
      state.soldiers.push(createFriendlySoldier("bravo", i, INIT_RANK_BY_SLOT[i], bravoSlots[i].x, bravoSlots[i].y, ROLE_BY_SLOT[i]));
    }
    updateSquadLeaders();

    spawnWave(1);
    state.cam.x = 560;
    state.cam.y = 445;

    document.getElementById("overlay-start").classList.toggle("hidden", startPlaying);
    document.getElementById("overlay-end").classList.add("hidden");
    updateSelectionUI();
    updateHudDOM();
  }

  // =========================================================================
  // XP, LIVE PROMOTION & FX
  // =========================================================================
  function awardXP(soldier, amount) {
    if (!soldier || !soldier.alive) return;
    soldier.xp += amount;
    while (soldier.rankId < RANKS.length - 1 && soldier.xp >= RANKS[soldier.rankId].xpNext) {
      soldier.xp -= RANKS[soldier.rankId].xpNext;
      soldier.rankId += 1;
      const nr = RANKS[soldier.rankId];
      soldier.maxHp = nr.maxHp;
      soldier.hp = Math.min(soldier.maxHp, soldier.hp + 40);
      state.promotions += 1;
      if (soldier.rankId > state.highestRank) state.highestRank = soldier.rankId;
      sfx.playPromote();
      const roleSuffix = ROLE_META[soldier.role].tag ? " " + ROLE_META[soldier.role].tag : "";
      addFloatText(soldier.x, soldier.y - 72, `PROMOTED! ${nr.code}${roleSuffix}`, "#fde047", 1.7, true);
      spawnBurst(soldier.x, soldier.y - 10, "#facc15", 14, 75);
      updateSquadLeaders();
    }
  }

  function addFloatText(x, y, text, color, ttl = 1.2, big = false) {
    state.floatTexts.push({ x, y, text, color, ttl, maxTtl: ttl, big });
  }

  function spawnBurst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.3 + Math.random() * 0.7) * speed;
      state.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 2 + Math.floor(Math.random() * 3),
        color,
        ttl: 0.25 + Math.random() * 0.35,
        maxTtl: 0.6
      });
    }
  }

  function spawnSmoke(x, y, count = 2) {
    for (let i = 0; i < count; i++) {
      state.particles.push({
        x: x + (Math.random() - 0.5) * 4,
        y: y + (Math.random() - 0.5) * 4,
        vx: (Math.random() - 0.5) * 16,
        vy: -10 - Math.random() * 14,
        size: 3 + Math.floor(Math.random() * 3),
        color: i % 2 === 0 ? "#cbd5e1" : "#94a3b8",
        ttl: 0.35 + Math.random() * 0.25,
        maxTtl: 0.6
      });
    }
  }

  // =========================================================================
  // ORDERS & PLAYER INPUT
  // =========================================================================
  let bannerTimer = null;
  function showBanner(msg) {
    const el = document.getElementById("banner-toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => el.classList.add("hidden"), 2100);
  }

  function selectUnit(sel) {
    state.selection = sel;
    sfx.playOrder();
    updateSelectionUI();
  }

  function updateSelectionUI() {
    document.querySelectorAll(".squad-card").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.select === state.selection);
    });
    const formBtn = document.getElementById("ord-form");
    formBtn.textContent = state.formation === "wedge" ? "WEDGE" : "LINE";
    const escortActive = state.squadOrders.alpha.mode === "escort" && state.squadOrders.bravo.mode === "escort";
    document.getElementById("ord-escort").classList.toggle("active-mode", escortActive);
  }

  function getSelectedSquads() {
    if (state.selection === "all") return ["alpha", "bravo"];
    if (state.selection === "alpha") return ["alpha"];
    if (state.selection === "bravo") return ["bravo"];
    return [];
  }

  function issueArmorMove(wx, wy) {
    const aliveArmor = state.vehicles.filter(v => v.alive);
    if (aliveArmor.length === 0) return [];
    const lead = getPrimaryArmor();
    const facing = lead ? Math.atan2(wy - lead.y, wx - lead.x) : -Math.PI / 2;
    const slots = getArmorSlots(wx, wy, facing, aliveArmor.length);
    aliveArmor.forEach((v, i) => {
      v.orderX = slots[i].x;
      v.orderY = slots[i].y;
      v.orderActive = true;
    });
    state.armorOrder.x = wx;
    state.armorOrder.y = wy;
    state.armorOrder.active = true;
    state.armorOrder.focusId = null;
    return slots;
  }

  function issueMapCommand(wx, wy) {
    if (state.mode !== "play") return;
    wx = clamp(wx, 44, WORLD_W - 44);
    wy = clamp(wy, 44, WORLD_H - 44);

    let tappedEnemy = null;
    let bestD = 36;
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const d = dist(wx, wy, e.x, e.y);
      if (d < bestD + (e.kind === "vehicle" ? 16 : 0)) {
        bestD = d;
        tappedEnemy = e;
      }
    }

    sfx.playOrder();

    if (tappedEnemy) {
      if (state.selection === "all" || state.selection === "armor") {
        state.armorOrder.focusId = tappedEnemy.id;
      }
      for (const sq of getSelectedSquads()) {
        state.squadOrders[sq].focusId = tappedEnemy.id;
      }
      state.waypointFx.push({ x: tappedEnemy.x, y: tappedEnemy.y, color: "#ef4444", ttl: 0.75, maxTtl: 0.75, slots: [], isTarget: true });
      addFloatText(tappedEnemy.x, tappedEnemy.y - 26, "FOCUS FIRE!", "#fca5a5", 0.9, false);
      return;
    }

    const sel = state.selection;
    const allSlots = [];

    if (sel === "all" || sel === "armor") {
      allSlots.push(...issueArmorMove(wx, wy));
    }

    if (sel === "all") {
      const lead = getPrimaryArmor();
      for (const sq of ["alpha", "bravo"]) {
        const ord = state.squadOrders[sq];
        ord.focusId = null;
        if (ord.mode === "escort") {
          const side = sq === "alpha" ? -92 : 92;
          allSlots.push(...getSquadSlots(sq, wx + side, wy + 10, -Math.PI / 2, state.formation));
        } else {
          const side = sq === "alpha" ? -96 : 96;
          const ax = clamp(wx + side, 50, WORLD_W - 50);
          const ay = clamp(wy + 12, 50, WORLD_H - 50);
          ord.x = ax;
          ord.y = ay;
          ord.facing = Math.atan2(ay - (lead ? lead.y : wy), ax - (lead ? lead.x : wx));
          ord.mode = state.formation;
          allSlots.push(...getSquadSlots(sq, ax, ay, ord.facing, ord.mode));
        }
      }
    } else if (sel === "alpha" || sel === "bravo") {
      const ord = state.squadOrders[sel];
      const members = state.soldiers.filter(s => s.squad === sel && s.alive);
      const cx = members.length ? members.reduce((a, m) => a + m.x, 0) / members.length : ord.x;
      const cy = members.length ? members.reduce((a, m) => a + m.y, 0) / members.length : ord.y;
      ord.x = wx;
      ord.y = wy;
      ord.facing = Math.atan2(wy - cy, wx - cx);
      ord.mode = state.formation;
      ord.focusId = null;
      allSlots.push(...getSquadSlots(sel, wx, wy, ord.facing, ord.mode));
    }

    const col = sel === "alpha" ? SQUAD_META.alpha.color : sel === "bravo" ? SQUAD_META.bravo.color : sel === "armor" ? "#a3e635" : "#facc15";
    state.waypointFx.push({ x: wx, y: wy, color: col, ttl: 0.9, maxTtl: 0.9, slots: allSlots, isTarget: false });
    updateSelectionUI();
  }

  function handleQuickOrder(kind) {
    if (state.mode !== "play") return;
    sfx.playOrder();

    if (kind === "escort") {
      const sqs = state.selection === "armor" ? ["alpha", "bravo"] : getSelectedSquads();
      for (const sq of sqs) {
        state.squadOrders[sq].mode = "escort";
        state.squadOrders[sq].focusId = null;
      }
      showBanner("SQUADS ESCORTING ARMOR");
      updateSelectionUI();
      return;
    }

    if (kind === "form") {
      state.formation = state.formation === "wedge" ? "line" : "wedge";
      for (const sq of getSelectedSquads()) {
        if (state.squadOrders[sq].mode !== "escort") {
          state.squadOrders[sq].mode = state.formation;
        }
      }
      updateSelectionUI();
      return;
    }

    if (kind === "cover") {
      const sqs = state.selection === "armor" ? ["alpha", "bravo"] : getSelectedSquads();
      sqs.forEach((sq, idx) => {
        const members = state.soldiers.filter(s => s.squad === sq && s.alive);
        const cx = members.length ? members.reduce((a, m) => a + m.x, 0) / members.length : 560;
        const cy = members.length ? members.reduce((a, m) => a + m.y, 0) / members.length : 450;
        const sorted = [...SANDBAGS].sort((a, b) => dist(cx, cy, a.x, a.y) - dist(cx, cy, b.x, b.y));
        const bag = sorted[idx % sorted.length];
        const ord = state.squadOrders[sq];
        ord.x = bag.x;
        ord.y = bag.y + (bag.dir === "h" ? 18 : 0);
        ord.facing = -Math.PI / 2;
        ord.mode = "line";
        ord.focusId = null;
        state.waypointFx.push({
          x: ord.x, y: ord.y,
          color: SQUAD_META[sq].color,
          ttl: 0.9, maxTtl: 0.9,
          slots: getSquadSlots(sq, ord.x, ord.y, ord.facing, "line"),
          isTarget: false
        });
      });
      showBanner("TAKING SANDBAG COVER!");
      updateSelectionUI();
      return;
    }

    if (kind === "advance") {
      const aliveEnemies = state.enemies.filter(e => e.alive);
      if (aliveEnemies.length === 0) return;
      const lead = getPrimaryArmor();
      const refX = lead ? lead.x : 560;
      const refY = lead ? lead.y : 450;
      aliveEnemies.sort((a, b) => dist(refX, refY, a.x, a.y) - dist(refX, refY, b.x, b.y));
      const foe = aliveEnemies[0];
      const ang = Math.atan2(refY - foe.y, refX - foe.x);
      const tx = clamp(foe.x + Math.cos(ang) * 165, 70, WORLD_W - 70);
      const ty = clamp(foe.y + Math.sin(ang) * 165, 70, WORLD_H - 70);
      issueMapCommand(tx, ty);
      showBanner("ADVANCING ON CONTACT!");
      return;
    }

    if (kind === "reinforce") {
      if (state.req < REINFORCE_COST) {
        showBanner("NEED 50 REQ TO REINFORCE");
        return;
      }
      const order = state.selection === "bravo" ? ["bravo", "alpha"] : ["alpha", "bravo"];
      const lead = getPrimaryArmor();
      for (const sq of order) {
        const aliveSlots = new Set(state.soldiers.filter(s => s.squad === sq && s.alive).map(s => s.slotIdx));
        for (let slot = 0; slot < 4; slot++) {
          if (!aliveSlots.has(slot)) {
            state.req -= REINFORCE_COST;
            const role = ROLE_BY_SLOT[slot];
            const spawnX = clamp((lead ? lead.x : 560) + (sq === "alpha" ? -70 : 70), 60, WORLD_W - 60);
            const spawnY = WORLD_H - 46;
            const rookie = createFriendlySoldier(sq, slot, 0, spawnX, spawnY, role);
            state.soldiers.push(rookie);
            updateSquadLeaders();
            const rTag = ROLE_META[role].tag ? " " + ROLE_META[role].tag : "";
            addFloatText(spawnX, spawnY - 24, `+PVT${rTag} ${SQUAD_META[sq].name}`, "#86efac", 1.4, true);
            spawnBurst(spawnX, spawnY, "#4ade80", 10, 60);
            showBanner(`REINFORCED ${SQUAD_META[sq].name} WITH PVT${rTag}`);
            updateHudDOM();
            return;
          }
        }
      }
      // If all squads full, field-repair damaged armor!
      const damaged = state.vehicles.filter(v => v.alive && v.hp < v.maxHp);
      if (damaged.length > 0) {
        state.req -= REINFORCE_COST;
        damaged.forEach(v => {
          v.hp = Math.min(v.maxHp, v.hp + 150);
          addFloatText(v.x, v.y - 36, "+150 REPAIR", "#86efac", 1.3, true);
          spawnBurst(v.x, v.y, "#a3e635", 10, 65);
        });
        showBanner("ARMOR FIELD REPAIRED!");
        updateHudDOM();
      } else {
        showBanner("ALL SQUADS & ARMOR FULL");
      }
      return;
    }

    if (kind === "rocket") {
      if (state.req < ROCKET_COST) {
        showBanner("NEED 100 REQ FOR ROCKET TANK");
        return;
      }
      const aliveRockets = state.vehicles.filter(v => v.alive && v.vehicleType === "rocket_tank").length;
      if (aliveRockets < MAX_ROCKET_TANKS) {
        state.req -= ROCKET_COST;
        const lead = getPrimaryArmor();
        const spawnX = clamp((lead ? lead.x : 560) + (aliveRockets === 0 ? 78 : -78), 75, WORLD_W - 75);
        const spawnY = WORLD_H - 54;
        const rkt = createFriendlyVehicle("rocket_tank", spawnX, spawnY, state.vehicles.length);
        // Roll forward into battle support position
        rkt.orderX = clamp(spawnX, 85, WORLD_W - 85);
        rkt.orderY = clamp((lead ? lead.y : 485) + 46, 120, WORLD_H - 80);
        rkt.orderActive = true;
        state.vehicles.push(rkt);
        sfx.playPromote();
        addFloatText(spawnX, spawnY - 40, "+ROCKET TANK DEPLOYED!", "#fdba74", 1.6, true);
        spawnBurst(spawnX, spawnY, "#f97316", 16, 80);
        showBanner("HEAVY ROCKET TANK DEPLOYED!");
        updateHudDOM();
      } else {
        // At cap: heavy armor overhaul!
        const damaged = state.vehicles.filter(v => v.alive && v.hp < v.maxHp);
        if (damaged.length === 0) {
          showBanner("ROCKET CAP (2) — ARMOR FULL HP");
          return;
        }
        state.req -= ROCKET_COST;
        damaged.forEach(v => {
          v.hp = Math.min(v.maxHp, v.hp + 240);
          addFloatText(v.x, v.y - 38, "+240 OVERHAUL", "#86efac", 1.3, true);
          spawnBurst(v.x, v.y, "#a3e635", 14, 70);
        });
        showBanner("HEAVY ARMOR REPAIRED!");
        updateHudDOM();
      }
    }
  }

  // =========================================================================
  // COMBAT & AI UPDATE
  // =========================================================================
  function isNearSandbag(x, y) {
    for (const b of SANDBAGS) {
      if (Math.abs(x - b.x) < b.w / 2 + 22 && Math.abs(y - b.y) < b.h / 2 + 26) {
        return true;
      }
    }
    return false;
  }

  function findBestTarget(unit, candidates, focusId, preferArmor = false) {
    let focus = null;
    let best = null;
    let bestScore = Infinity;
    for (const c of candidates) {
      if (!c.alive) continue;
      const d = dist(unit.x, unit.y, c.x, c.y);
      if (c.id === focusId && d <= unit.range + 45) focus = c;
      if (d <= unit.range) {
        const armorBonus = (preferArmor && c.kind === "vehicle") ? -120 : 0;
        const score = d + armorBonus;
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      }
    }
    return focus || best;
  }

  function fireProjectile(shooter, target, opts = {}) {
    const kind = opts.kind || "bullet"; // bullet | shell | rocket | at_rocket
    const ang = Math.atan2(target.y - shooter.y, target.x - shooter.x);
    const spread = opts.spread != null ? opts.spread : (kind === "shell" ? 0.03 : kind === "rocket" ? 0.09 : 0.08);
    const a = ang + (Math.random() - 0.5) * spread;
    const speed = opts.speed || (kind === "shell" ? 430 : kind === "rocket" ? 315 : kind === "at_rocket" ? 340 : 520);

    let dmg = opts.dmg;
    if (dmg == null) {
      if (shooter.team === "player" && shooter.kind === "soldier") {
        dmg = RANKS[shooter.rankId].dmg * (shooter.auraBuffed ? 1.12 : 1.0);
      } else {
        dmg = shooter.dmg || 12;
      }
    }

    const startDist = shooter.kind === "vehicle"
      ? (VEHICLE_SPECS[shooter.vehicleType].muzzleDist || 32)
      : 16;
    const startYOff = shooter.kind === "vehicle"
      ? (VEHICLE_SPECS[shooter.vehicleType].muzzleYOff || -10)
      : -18;

    state.projectiles.push({
      x: shooter.x + Math.cos(a) * startDist,
      y: shooter.y + startYOff + Math.sin(a) * startDist * 0.75,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      team: shooter.team,
      kind,
      dmg,
      splash: opts.splash || (kind === "shell" ? 54 : kind === "rocket" ? 66 : kind === "at_rocket" ? 30 : 0),
      antiArmorMult: opts.antiArmorMult || (kind === "at_rocket" ? 2.5 : 1.0),
      antiInfantryMult: opts.antiInfantryMult || 1.0,
      suppresses: Boolean(opts.suppresses),
      leavesCrater: Boolean(opts.leavesCrater),
      shooter,
      ttl: opts.ttl || (kind === "rocket" ? 1.45 : kind === "at_rocket" ? 1.05 : 0.95),
      smokeTimer: 0
    });

    shooter.muzzleFlash = (kind === "shell" || kind === "rocket") ? 0.14 : 0.08;
    if (shooter.kind === "vehicle") {
      shooter.recoil = (kind === "shell" || kind === "rocket") ? 1.0 : 0.35;
    }

    if (kind === "shell") {
      sfx.playCannon();
      state.screenShake = Math.max(state.screenShake, 5);
    } else if (kind === "rocket" || kind === "at_rocket") {
      sfx.playRocket();
      state.rocketsFired += 1;
      if (kind === "rocket") state.screenShake = Math.max(state.screenShake, 3);
    } else {
      sfx.playRifle(0.85 + Math.random() * 0.35);
    }
  }

  function damageTarget(target, dmg, attacker, opts = {}) {
    if (!target || !target.alive) return;
    let finalDmg = dmg;
    if (target.kind === "vehicle" && opts.antiArmorMult && opts.antiArmorMult > 1) {
      finalDmg *= opts.antiArmorMult;
    }
    if (target.kind === "soldier" && opts.antiInfantryMult && opts.antiInfantryMult > 1) {
      finalDmg *= opts.antiInfantryMult;
    }
    if (target.team === "player" && target.kind === "soldier" && target.inCover) {
      finalDmg *= 0.6;
    }
    finalDmg = Math.max(1, Math.round(finalDmg));
    target.hp -= finalDmg;

    // Heavy MG suppression slows/pins enemy infantry
    if (opts.suppresses && target.kind === "soldier") {
      target.pinTimer = Math.max(target.pinTimer || 0, 1.6);
    }

    if (target.kind === "vehicle" && opts.antiArmorMult > 1.5 && target.team === "enemy") {
      addFloatText(target.x, target.y - 34, `-${finalDmg} AT!`, "#fb923c", 0.75, false);
    }

    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      const isBig = target.kind === "vehicle";
      spawnBurst(target.x, target.y, isBig ? "#f97316" : "#ef4444", isBig ? 28 : 10, isBig ? 120 : 65);
      if (isBig) {
        spawnBurst(target.x, target.y, "#fde047", 14, 80);
        sfx.playExplosion();
        state.screenShake = Math.max(state.screenShake, 8);
      }

      if (target.team === "enemy") {
        state.kills += 1;
        const reqGain = target.kind === "vehicle"
          ? (target.vehicleType === "rocket_tank" ? 55 : target.vehicleType === "tank" ? 45 : 32)
          : (target.role === "rifle" ? 12 : 16);
        state.req += reqGain;
        addFloatText(target.x, target.y - 18, `+${reqGain} REQ`, "#86efac", 0.95, false);

        if (attacker && attacker.team === "player" && attacker.kind === "soldier") {
          const xpGain = target.kind === "vehicle" ? 45 : 20;
          awardXP(attacker, xpGain);
          for (const mate of state.soldiers) {
            if (mate.alive && mate.squad === attacker.squad && mate.id !== attacker.id && dist(mate.x, mate.y, attacker.x, attacker.y) < 170) {
              awardXP(mate, Math.round(xpGain * 0.45));
            }
          }
        } else {
          for (const s of state.soldiers) {
            if (s.alive && dist(s.x, s.y, target.x, target.y) < 320) {
              awardXP(s, target.kind === "vehicle" ? 20 : 10);
            }
          }
        }
      } else {
        updateSquadLeaders();
      }
    }
  }

  function updateFriendlyVehicles(dt) {
    for (const v of state.vehicles) {
      if (!v.alive) continue;
      const spec = VEHICLE_SPECS[v.vehicleType];
      v.recoil = Math.max(0, v.recoil - dt * 5.5);
      v.muzzleFlash = Math.max(0, v.muzzleFlash - dt);
      v.reload = Math.max(0, v.reload - dt);
      v.burstCd = Math.max(0, v.burstCd - dt);

      // Movement toward vehicle's slot order
      if (v.orderActive) {
        const dx = v.orderX - v.x;
        const dy = v.orderY - v.y;
        const d = Math.hypot(dx, dy);
        if (d > 10) {
          const desired = Math.atan2(dy, dx);
          const diff = angleDiff(v.hullAngle, desired);
          v.hullAngle += clamp(diff, -spec.turnRate * dt, spec.turnRate * dt);
          const moveFactor = Math.abs(diff) < 1.15 ? 1.0 : 0.35;
          const step = Math.min(d, v.speed * moveFactor * dt);
          v.x = clamp(v.x + Math.cos(v.hullAngle) * step, 52, WORLD_W - 52);
          v.y = clamp(v.y + Math.sin(v.hullAngle) * step, 52, WORLD_H - 52);
          v.treadDist += step;
        } else {
          v.orderActive = false;
        }
      }

      // Soft separation between friendly vehicles
      for (const other of state.vehicles) {
        if (other === v || !other.alive) continue;
        const d = dist(v.x, v.y, other.x, other.y);
        const minD = v.radius + other.radius + 8;
        if (d > 0.1 && d < minD) {
          const push = (minD - d) * 1.4 * dt;
          v.x = clamp(v.x + ((v.x - other.x) / d) * push, 52, WORLD_W - 52);
          v.y = clamp(v.y + ((v.y - other.y) / d) * push, 52, WORLD_H - 52);
        }
      }

      // Independent turret targeting & firing
      const target = findBestTarget(v, state.enemies, state.armorOrder.focusId, v.vehicleType === "tank");

      // Continue active Half-Track burst or Rocket Tank 4-rocket salvo
      if (v.burstLeft > 0 && v.burstCd <= 0) {
        const salvoT = (v.salvoTarget && v.salvoTarget.alive) ? v.salvoTarget : target;
        if (salvoT) {
          const aim = Math.atan2(salvoT.y - v.y, salvoT.x - v.x);
          v.turretAngle += clamp(angleDiff(v.turretAngle, aim), -spec.turretTurn * dt, spec.turretTurn * dt);
          if (v.vehicleType === "rocket_tank") {
            fireProjectile(v, salvoT, { kind: "rocket", dmg: 58, splash: 66, spread: 0.12, leavesCrater: true });
            v.burstLeft -= 1;
            v.burstCd = 0.14;
          } else if (v.vehicleType === "halftrack") {
            fireProjectile(v, salvoT, { kind: "bullet", dmg: 15, antiInfantryMult: 1.35, spread: 0.08, speed: 560, suppresses: true });
            v.burstLeft -= 1;
            v.burstCd = 0.10;
          }
        } else {
          v.burstLeft = 0;
        }
      } else if (target) {
        const aim = Math.atan2(target.y - v.y, target.x - v.x);
        const diff = angleDiff(v.turretAngle, aim);
        v.turretAngle += clamp(diff, -spec.turretTurn * dt, spec.turretTurn * dt);
        if (Math.abs(diff) < 0.24 && v.reload <= 0) {
          if (v.vehicleType === "tank") {
            fireProjectile(v, target, { kind: "shell", dmg: 88, splash: 54 });
            v.reload = v.reloadTime;
          } else if (v.vehicleType === "halftrack") {
            v.salvoTarget = target;
            v.burstLeft = 3;
            v.burstCd = 0;
            v.reload = v.reloadTime;
          } else if (v.vehicleType === "rocket_tank") {
            v.salvoTarget = target;
            v.burstLeft = 4;
            v.burstCd = 0;
            v.reload = v.reloadTime;
          }
        }
      } else {
        const diff = angleDiff(v.turretAngle, v.hullAngle);
        v.turretAngle += clamp(diff, -2.0 * dt, 2.0 * dt);
      }
    }
  }

  function updateFriendlySoldiers(dt) {
    const commanders = state.soldiers.filter(s => s.alive && s.rankId >= 3);

    for (const sq of ["alpha", "bravo"]) {
      const ord = state.squadOrders[sq];
      const slots = getSquadSlots(sq, ord.x, ord.y, ord.facing, ord.mode);
      const members = state.soldiers.filter(s => s.squad === sq && s.alive);
      members.sort((a, b) => (b.isLeader ? 1 : 0) - (a.isLeader ? 1 : 0) || (b.rankId - a.rankId));

      members.forEach((s, idx) => {
        const slot = slots[idx % slots.length];
        s.muzzleFlash = Math.max(0, s.muzzleFlash - dt);
        s.reload = Math.max(0, s.reload - dt);
        s.burstCd = Math.max(0, s.burstCd - dt);
        s.healCd = Math.max(0, s.healCd - dt);
        s.pinTimer = Math.max(0, s.pinTimer - dt);

        // Officer aura check (LT / CPT within 175px)
        let auraRof = 1.0;
        s.auraBuffed = false;
        for (const cmd of commanders) {
          if (cmd.id !== s.id && dist(s.x, s.y, cmd.x, cmd.y) < 175) {
            auraRof = Math.max(auraRof, RANKS[cmd.rankId].auraRof);
            s.auraBuffed = true;
          }
        }

        // Move toward assigned formation slot
        const dx = slot.x - s.x;
        const dy = slot.y - s.y;
        const d = Math.hypot(dx, dy);
        if (d > 5) {
          const spd = s.speed * (s.pinTimer > 0 ? 0.55 : 1.0);
          const step = Math.min(d, spd * dt);
          s.vx = (dx / d) * spd;
          s.vy = (dy / d) * spd;
          s.x = clamp(s.x + (dx / d) * step, 34, WORLD_W - 34);
          s.y = clamp(s.y + (dy / d) * step, 34, WORLD_H - 34);
          if (Math.abs(dx) > 1.5) s.facingX = dx >= 0 ? 1 : -1;
          s.headingAngle = Math.atan2(dy, dx);
          s.walkPhase = (s.walkPhase + dt * 9.5) % 4;
        } else {
          s.vx = 0;
          s.vy = 0;
          s.walkPhase = 1;
        }

        // Soft separation from teammates & armor
        for (const other of state.soldiers) {
          if (other === s || !other.alive) continue;
          const od = dist(s.x, s.y, other.x, other.y);
          const minD = other.squad !== s.squad ? 40 : 32;
          if (od > 0.1 && od < minD) {
            const push = (minD - od) * (other.squad !== s.squad ? 3.2 : 2.1) * dt;
            s.x = clamp(s.x + ((s.x - other.x) / od) * push, 34, WORLD_W - 34);
            s.y = clamp(s.y + ((s.y - other.y) / od) * push, 34, WORLD_H - 34);
          }
        }
        for (const v of state.vehicles) {
          if (!v.alive) continue;
          const vd = dist(s.x, s.y, v.x, v.y);
          const minD = v.radius + 28;
          if (vd > 0.1 && vd < minD) {
            const push = (minD - vd) * 3.0 * dt;
            s.x = clamp(s.x + ((s.x - v.x) / vd) * push, 34, WORLD_W - 34);
            s.y = clamp(s.y + ((s.y - v.y) / vd) * push, 34, WORLD_H - 34);
          }
        }

        s.inCover = isNearSandbag(s.x, s.y);

        // Field Medic healing pulse for nearby wounded squadmates!
        if (s.role === "medic" && s.healCd <= 0) {
          let patient = null;
          let lowestRatio = 0.94;
          for (const ally of state.soldiers) {
            if (!ally.alive || ally.hp >= ally.maxHp) continue;
            const dAlly = dist(s.x, s.y, ally.x, ally.y);
            const ratio = ally.hp / ally.maxHp;
            if (dAlly <= 155 && ratio < lowestRatio) {
              lowestRatio = ratio;
              patient = ally;
            }
          }
          if (patient) {
            const healAmt = 18 + s.rankId * 3;
            patient.hp = Math.min(patient.maxHp, patient.hp + healAmt);
            s.healCd = 2.3;
            state.healsCount += 1;
            sfx.playHeal();
            state.healPulses.push({ x: patient.x, y: patient.y, r: 6, maxR: 34, ttl: 0.45, maxTtl: 0.45, color: "#4ade80" });
            addFloatText(patient.x, patient.y - 34, `+${healAmt} HP`, "#4ade80", 1.0, false);
            spawnBurst(patient.x, patient.y - 12, "#86efac", 6, 38);
            awardXP(s, 12); // Medics earn XP toward promotions by healing!
          }
        }

        // Engage targets
        const target = findBestTarget(s, state.enemies, ord.focusId, s.role === "at");
        const rank = RANKS[s.rankId];

        if (s.role === "mg" && s.burstLeft > 0 && s.burstCd <= 0) {
          if (target) {
            s.headingAngle = Math.atan2(target.y - s.y, target.x - s.x);
            s.facingX = target.x >= s.x ? 1 : -1;
            fireProjectile(s, target, {
              kind: "bullet",
              dmg: Math.round(rank.dmg * 0.72 * (s.auraBuffed ? 1.12 : 1.0)),
              spread: 0.11,
              speed: 550,
              suppresses: true
            });
            s.burstLeft -= 1;
            s.burstCd = 0.095;
          } else {
            s.burstLeft = 0;
          }
        } else if (target) {
          s.facingX = target.x >= s.x ? 1 : -1;
          s.headingAngle = Math.atan2(target.y - s.y, target.x - s.x);
          if (s.reload <= 0) {
            if (s.role === "mg") {
              s.burstLeft = 4;
              s.burstCd = 0;
              state.mgBurstsFired += 1;
              s.reload = s.baseReload / (rank.rof * auraRof);
            } else if (s.role === "at") {
              fireProjectile(s, target, {
                kind: "at_rocket",
                dmg: Math.round(rank.dmg * 2.1 * (s.auraBuffed ? 1.12 : 1.0)),
                antiArmorMult: 2.5,
                splash: 32,
                spread: 0.05
              });
              s.reload = s.baseReload / (rank.rof * auraRof);
            } else {
              const dmgScale = s.role === "medic" ? 0.75 : 1.0;
              fireProjectile(s, target, {
                kind: "bullet",
                dmg: Math.round(rank.dmg * dmgScale * (s.auraBuffed ? 1.12 : 1.0))
              });
              s.reload = s.baseReload / (rank.rof * auraRof);
            }
          }
        }
      });
    }
  }

  function updateEnemies(dt) {
    const targets = [];
    for (const v of state.vehicles) if (v.alive) targets.push(v);
    for (const s of state.soldiers) if (s.alive) targets.push(s);
    if (targets.length === 0) return;

    for (const e of state.enemies) {
      if (!e.alive) continue;
      e.muzzleFlash = Math.max(0, e.muzzleFlash - dt);
      e.reload = Math.max(0, e.reload - dt);
      e.burstCd = Math.max(0, e.burstCd - dt);
      if (e.pinTimer > 0) e.pinTimer = Math.max(0, e.pinTimer - dt);
      if (e.healCd > 0) e.healCd = Math.max(0, e.healCd - dt);
      if (e.kind === "vehicle") e.recoil = Math.max(0, e.recoil - dt * 5.5);

      // Enemy Medic heals wounded nearby enemy infantry
      if (e.kind === "soldier" && e.role === "medic" && e.healCd <= 0) {
        let patient = null;
        let lowRatio = 0.85;
        for (const ally of state.enemies) {
          if (!ally.alive || ally.kind !== "soldier" || ally.hp >= ally.maxHp) continue;
          const dA = dist(e.x, e.y, ally.x, ally.y);
          if (dA < 130 && ally.hp / ally.maxHp < lowRatio) {
            lowRatio = ally.hp / ally.maxHp;
            patient = ally;
          }
        }
        if (patient) {
          patient.hp = Math.min(patient.maxHp, patient.hp + 15);
          e.healCd = 3.0;
          state.healPulses.push({ x: patient.x, y: patient.y, r: 5, maxR: 26, ttl: 0.4, maxTtl: 0.4, color: "#f87171" });
        }
      }

      // Find nearest player target (AT prefers armor)
      let nearest = targets[0];
      let bestScore = Infinity;
      for (const t of targets) {
        const d = dist(e.x, e.y, t.x, t.y);
        const bonus = (e.role === "at" && t.kind === "vehicle") ? -110 : 0;
        if (d + bonus < bestScore) { bestScore = d + bonus; nearest = t; }
      }
      const nd = dist(e.x, e.y, nearest.x, nearest.y);

      const stopDist = e.kind === "vehicle"
        ? (e.vehicleType === "rocket_tank" ? 260 : e.vehicleType === "halftrack" ? 170 : 195)
        : (e.role === "at" ? 170 : 138);

      if (nd > stopDist) {
        const dx = nearest.x - e.x;
        const dy = nearest.y - e.y;
        const desired = Math.atan2(dy, dx);
        if (e.kind === "vehicle") {
          const diff = angleDiff(e.hullAngle, desired);
          e.hullAngle += clamp(diff, -2.1 * dt, 2.1 * dt);
          const step = e.speed * dt;
          e.x = clamp(e.x + Math.cos(e.hullAngle) * step, 52, WORLD_W - 52);
          e.y = clamp(e.y + Math.sin(e.hullAngle) * step, 52, WORLD_H - 52);
          e.treadDist += step;
        } else {
          const spd = e.speed * (e.pinTimer > 0 ? 0.45 : 1.0);
          const step = spd * dt;
          e.x = clamp(e.x + (dx / nd) * step, 34, WORLD_W - 34);
          e.y = clamp(e.y + (dy / nd) * step, 34, WORLD_H - 34);
          e.facingX = dx >= 0 ? 1 : -1;
          e.headingAngle = desired;
          e.walkPhase = (e.walkPhase + dt * 7.5) % 4;
        }
      } else if (e.kind === "soldier") {
        e.walkPhase = 1;
      }

      // Soft separation among enemies; different infantry squads push apart harder
      for (const other of state.enemies) {
        if (other === e || !other.alive) continue;
        const od = dist(e.x, e.y, other.x, other.y);
        const bothInf = e.kind === "soldier" && other.kind === "soldier";
        const otherSquad = bothInf && other.squadId !== e.squadId;
        const minD = (e.kind === "vehicle" || other.kind === "vehicle") ? 58 : (otherSquad ? 46 : 30);
        if (od > 0.1 && od < minD) {
          const push = (minD - od) * (otherSquad ? 2.4 : 1.5) * dt;
          e.x = clamp(e.x + ((e.x - other.x) / od) * push, 36, WORLD_W - 36);
          e.y = clamp(e.y + ((e.y - other.y) / od) * push, 36, WORLD_H - 36);
        }
      }

      // Keep enemy infantry grouped with its own squad centroid
      if (e.kind === "soldier") {
        const mates = state.enemies.filter(o => o.alive && o.kind === "soldier" && o.squadId === e.squadId);
        if (mates.length > 1) {
          const cx = mates.reduce((a, o) => a + o.x, 0) / mates.length;
          const cy = mates.reduce((a, o) => a + o.y, 0) / mates.length;
          const cd = dist(e.x, e.y, cx, cy);
          if (cd > 62) {
            const pull = Math.min(cd - 62, 46 * dt);
            e.x = clamp(e.x + ((cx - e.x) / cd) * pull, 34, WORLD_W - 34);
            e.y = clamp(e.y + ((cy - e.y) / cd) * pull, 34, WORLD_H - 34);
          }
        }
      }

      // Aim & fire
      if (e.kind === "vehicle") {
        const aim = Math.atan2(nearest.y - e.y, nearest.x - e.x);
        const diff = angleDiff(e.turretAngle, aim);
        e.turretAngle += clamp(diff, -2.5 * dt, 2.5 * dt);

        if (e.burstLeft > 0 && e.burstCd <= 0) {
          if (e.vehicleType === "rocket_tank") {
            fireProjectile(e, nearest, { kind: "rocket", dmg: e.dmg, splash: 54, spread: 0.15, leavesCrater: true });
            e.burstLeft -= 1;
            e.burstCd = 0.18;
          } else if (e.vehicleType === "halftrack") {
            fireProjectile(e, nearest, { kind: "bullet", dmg: e.dmg, spread: 0.10, speed: 500 });
            e.burstLeft -= 1;
            e.burstCd = 0.12;
          }
        } else if (nd <= e.range && Math.abs(diff) < 0.25 && e.reload <= 0) {
          if (e.vehicleType === "tank") {
            fireProjectile(e, nearest, { kind: "shell", dmg: e.dmg, splash: 46 });
            e.reload = e.reloadTime;
          } else if (e.vehicleType === "halftrack") {
            e.burstLeft = 3;
            e.burstCd = 0;
            e.reload = e.reloadTime;
          } else if (e.vehicleType === "rocket_tank") {
            e.burstLeft = 3;
            e.burstCd = 0;
            e.reload = e.reloadTime;
          }
        }
      } else if (nd <= e.range) {
        e.facingX = nearest.x >= e.x ? 1 : -1;
        e.headingAngle = Math.atan2(nearest.y - e.y, nearest.x - e.x);
        if (e.role === "mg" && e.burstLeft > 0 && e.burstCd <= 0) {
          fireProjectile(e, nearest, { kind: "bullet", dmg: e.dmg, spread: 0.12, suppresses: true });
          e.burstLeft -= 1;
          e.burstCd = 0.11;
        } else if (e.reload <= 0) {
          if (e.role === "mg") {
            e.burstLeft = 3;
            e.burstCd = 0;
            e.reload = e.baseReload;
          } else if (e.role === "at") {
            fireProjectile(e, nearest, { kind: "at_rocket", dmg: e.dmg, antiArmorMult: 2.0, splash: 26 });
            e.reload = e.baseReload;
          } else {
            fireProjectile(e, nearest, { kind: "bullet", dmg: e.dmg });
            e.reload = e.baseReload;
          }
        }
      }
    }
  }

  function updateProjectiles(dt) {
    const alivePlayerUnits = [];
    for (const v of state.vehicles) if (v.alive) alivePlayerUnits.push(v);
    for (const s of state.soldiers) if (s.alive) alivePlayerUnits.push(s);

    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.ttl -= dt;

      // Smoke trail for Rocket Tank salvos and Bazooka AT rockets
      if (p.kind === "rocket" || p.kind === "at_rocket") {
        p.smokeTimer -= dt;
        if (p.smokeTimer <= 0) {
          spawnSmoke(p.x, p.y, p.kind === "rocket" ? 2 : 1);
          p.smokeTimer = 0.032;
        }
      }

      if (p.ttl <= 0 || p.x < 0 || p.x > WORLD_W || p.y < 0 || p.y > WORLD_H) {
        if (p.kind === "rocket" && p.leavesCrater) {
          spawnBurst(p.x, p.y, "#f97316", 12, 85);
          addDynamicCrater(p.x, p.y, 16);
        }
        state.projectiles.splice(i, 1);
        continue;
      }

      const targets = p.team === "player" ? state.enemies : alivePlayerUnits;
      let hit = null;
      const hitPad = (p.kind === "shell" || p.kind === "rocket") ? 7 : p.kind === "at_rocket" ? 5 : 2;
      for (const t of targets) {
        if (!t.alive) continue;
        if (dist(p.x, p.y, t.x, t.y) <= t.radius + hitPad) {
          hit = t;
          break;
        }
      }

      if (hit) {
        if (p.splash > 0) {
          spawnBurst(p.x, p.y, "#f97316", p.kind === "rocket" ? 18 : 14, 95);
          spawnBurst(p.x, p.y, "#fde047", 8, 65);
          sfx.playExplosion();
          if (p.leavesCrater) {
            addDynamicCrater(p.x, p.y, 15 + Math.floor(Math.random() * 6));
          }
          for (const t of targets) {
            if (!t.alive) continue;
            const d = dist(p.x, p.y, t.x, t.y);
            if (d <= p.splash + t.radius) {
              const falloff = d < t.radius ? 1.0 : Math.max(0.42, 1 - d / (p.splash + t.radius + 10));
              damageTarget(t, Math.round(p.dmg * falloff), p.shooter, {
                antiArmorMult: p.antiArmorMult,
                antiInfantryMult: p.antiInfantryMult,
                suppresses: p.suppresses
              });
            }
          }
        } else {
          spawnBurst(p.x, p.y, "#fef08a", 3, 40);
          damageTarget(hit, p.dmg, p.shooter, {
            antiArmorMult: p.antiArmorMult,
            antiInfantryMult: p.antiInfantryMult,
            suppresses: p.suppresses
          });
        }
        state.projectiles.splice(i, 1);
      }
    }
  }

  function addDynamicCrater(x, y, r) {
    state.dynamicCraters.push({ x: clamp(x, 30, WORLD_W - 30), y: clamp(y, 30, WORLD_H - 30), r });
    if (state.dynamicCraters.length > 28) state.dynamicCraters.shift();
  }

  function updateFxAndWaves(dt) {
    state.screenShake = Math.max(0, state.screenShake - dt * 24);

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.92;
      pt.vy *= 0.92;
      pt.ttl -= dt;
      if (pt.ttl <= 0) state.particles.splice(i, 1);
    }

    for (let i = state.healPulses.length - 1; i >= 0; i--) {
      const hp = state.healPulses[i];
      hp.ttl -= dt;
      hp.r = hp.maxR * (1 - hp.ttl / hp.maxTtl);
      if (hp.ttl <= 0) state.healPulses.splice(i, 1);
    }

    for (let i = state.floatTexts.length - 1; i >= 0; i--) {
      const ft = state.floatTexts[i];
      ft.y -= 24 * dt;
      ft.ttl -= dt;
      if (ft.ttl <= 0) state.floatTexts.splice(i, 1);
    }

    for (let i = state.waypointFx.length - 1; i >= 0; i--) {
      state.waypointFx[i].ttl -= dt;
      if (state.waypointFx[i].ttl <= 0) state.waypointFx.splice(i, 1);
    }

    const anyAlivePlayer = state.vehicles.some(v => v.alive) || state.soldiers.some(s => s.alive);
    if (!anyAlivePlayer) {
      endGame(false);
      return;
    }

    const aliveEnemies = state.enemies.filter(e => e.alive).length;
    if (aliveEnemies === 0) {
      if (state.wave >= MAX_WAVES) {
        endGame(true);
        return;
      }
      if (state.waveDelay <= 0) {
        state.waveDelay = 2.6;
        state.req += 75;
        for (const v of state.vehicles) {
          if (v.alive) v.hp = Math.min(v.maxHp, v.hp + 90);
        }
        showBanner(`WAVE ${state.wave} CLEARED! +75 REQ`);
      } else {
        state.waveDelay -= dt;
        if (state.waveDelay <= 0) {
          state.enemies = [];
          spawnWave(state.wave + 1);
        }
      }
    }
  }

  function endGame(victory) {
    state.mode = victory ? "victory" : "defeat";
    document.getElementById("end-tag").textContent = victory ? "SECTOR SECURED" : "FORCE OVERRUN";
    document.getElementById("end-title").textContent = victory ? "VICTORY!" : "DEFEAT";
    document.getElementById("end-summary").textContent = victory
      ? "Your combined-arms armor and specialist squads crushed all 5 enemy waves!"
      : `Your squads held out until Wave ${state.wave}. Regroup and redeploy!`;
    document.getElementById("end-stats").innerHTML = `
      <div class="stat-box"><div class="sv">${state.kills}</div><div class="sl">FOES DEFEATED</div></div>
      <div class="stat-box"><div class="sv">${RANKS[state.highestRank].code}</div><div class="sl">TOP RANK</div></div>
      <div class="stat-box"><div class="sv">${state.promotions}</div><div class="sl">PROMOTIONS</div></div>
    `;
    document.getElementById("overlay-end").classList.remove("hidden");
  }

  // =========================================================================
  // CAMERA & COORDINATE MAPPING
  // =========================================================================
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || (window.innerHeight - 170);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const layout = w < 520 ? "phone" : "desktop";
    if (zoomLayout !== layout) {
      zoomLayout = layout;
      const z = defaultZoom();
      state.cam.zoom = z;
      state.cam.zoomTarget = z;
    }
  }

  // 39A zoom: wide tactical default, player can zoom in/out
  const ZOOM_MIN = 0.50;
  const ZOOM_MAX = 1.25;
  let zoomLayout = null;
  function defaultZoom() {
    const w = canvas.clientWidth || window.innerWidth;
    return w < 520 ? 0.64 : 0.85;
  }
  function setZoomTarget(z) {
    state.cam.zoomTarget = clamp(z, ZOOM_MIN, ZOOM_MAX);
  }
  function stepZoom(dir) {
    // dir +1 = zoom in, -1 = zoom out
    const base = state.cam.zoomTarget || state.cam.zoom;
    setZoomTarget(base * (dir > 0 ? 1.16 : 1 / 1.16));
  }
  // Keep rank badges / labels readable on screen when zoomed out
  function labelScale() {
    return clamp(0.92 / state.cam.zoom, 0.9, 1.7);
  }

  function updateCamera(dt) {
    let tx = 560, ty = 440;
    const lead = getPrimaryArmor();
    if (state.selection === "armor" && lead) {
      tx = lead.x; ty = lead.y;
    } else if (state.selection === "alpha" || state.selection === "bravo") {
      const m = state.soldiers.filter(s => s.squad === state.selection && s.alive);
      if (m.length) {
        tx = m.reduce((a, u) => a + u.x, 0) / m.length;
        ty = m.reduce((a, u) => a + u.y, 0) / m.length;
      }
    } else {
      const units = [...state.vehicles.filter(v => v.alive), ...state.soldiers.filter(s => s.alive)];
      if (units.length) {
        tx = units.reduce((a, u) => a + u.x, 0) / units.length;
        ty = units.reduce((a, u) => a + u.y, 0) / units.length - 30;
      }
    }

    const viewW = (canvas.clientWidth || 390) / state.cam.zoom;
    const viewH = (canvas.clientHeight || 600) / state.cam.zoom;
    const halfW = Math.min(WORLD_W / 2, viewW / 2);
    const halfH = Math.min(WORLD_H / 2, viewH / 2);
    tx = clamp(tx, halfW, WORLD_W - halfW);
    ty = clamp(ty, halfH, WORLD_H - halfH);

    const zk = Math.min(1, dt * 12);
    state.cam.zoom += (state.cam.zoomTarget - state.cam.zoom) * zk;
    if (Math.abs(state.cam.zoomTarget - state.cam.zoom) < 0.002) state.cam.zoom = state.cam.zoomTarget;

    const k = Math.min(1, dt * 4.5);
    state.cam.x += (tx - state.cam.x) * k;
    state.cam.y += (ty - state.cam.y) * k;
  }

  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const wx = (sx - rect.width / 2) / state.cam.zoom + state.cam.x;
    const wy = (sy - rect.height / 2) / state.cam.zoom + state.cam.y;
    return { x: wx, y: wy };
  }

  // =========================================================================
  // RENDERING (TOY PIXEL 38A BATTLEFIELD)
  // =========================================================================
  function drawTerrain() {
    // Outer ground (same grass) so a wide zoom never shows a black void past the map edge
    const PAD = 1400;
    ctx.fillStyle = "#52643e";
    ctx.fillRect(-PAD, -PAD, WORLD_W + PAD * 2, WORLD_H + PAD * 2);
    ctx.fillStyle = "rgba(30, 40, 22, 0.18)";
    for (let gx = -PAD; gx < WORLD_W + PAD; gx += 64) {
      for (let gy = -PAD; gy < WORLD_H + PAD; gy += 64) {
        const inside = gx >= 0 && gy >= 0 && gx < WORLD_W && gy < WORLD_H;
        if (inside) continue;
        if (((Math.floor(gx / 64) + Math.floor(gy / 64)) % 2) === 0) ctx.fillRect(gx, gy, 64, 64);
      }
    }

    ctx.fillStyle = "#5c6f46";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    for (let gx = 0; gx < WORLD_W; gx += 64) {
      for (let gy = 0; gy < WORLD_H; gy += 64) {
        if (((gx + gy) / 64) % 2 === 0) {
          ctx.fillStyle = "rgba(42, 54, 30, 0.16)";
          ctx.fillRect(gx, gy, 64, 64);
        }
      }
    }

    ctx.fillStyle = "#8a7858";
    ctx.fillRect(508, 0, 104, WORLD_H);
    ctx.fillStyle = "#766549";
    ctx.fillRect(508, 0, 8, WORLD_H);
    ctx.fillRect(604, 0, 8, WORLD_H);
    ctx.fillStyle = "rgba(70, 56, 38, 0.35)";
    ctx.fillRect(528, 0, 10, WORLD_H);
    ctx.fillRect(582, 0, 10, WORLD_H);

    ctx.fillStyle = "#8a7858";
    ctx.fillRect(0, 344, WORLD_W, 74);
    ctx.fillStyle = "#766549";
    ctx.fillRect(0, 344, WORLD_W, 7);
    ctx.fillRect(0, 411, WORLD_W, 7);

    for (const c of CRATERS) {
      ctx.fillStyle = "#483f2f";
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.r, c.r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#332c21";
      ctx.beginPath();
      ctx.ellipse(c.x + 2, c.y + 2, c.r * 0.62, c.r * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dynamic rocket salvo craters
    for (const c of state.dynamicCraters) {
      ctx.fillStyle = "rgba(38, 30, 22, 0.85)";
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.r, c.r * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(18, 14, 10, 0.85)";
      ctx.beginPath();
      ctx.ellipse(c.x + 1, c.y + 1, c.r * 0.55, c.r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const t of TUFTS) {
      if (t.x > 498 && t.x < 622) continue;
      if (t.y > 336 && t.y < 426) continue;
      ctx.fillStyle = t.kind === 0 ? "#475933" : t.kind === 1 ? "#6f8454" : "#3d4d2c";
      ctx.fillRect(t.x, t.y, 4, 2);
      ctx.fillRect(t.x + 2, t.y - 2, 2, 4);
      if (t.kind === 2) ctx.fillRect(t.x - 2, t.y - 1, 2, 3);
    }

    for (const b of SANDBAGS) {
      const bx = b.x - b.w / 2;
      const by = b.y - b.h / 2;
      ctx.fillStyle = "rgba(10, 14, 8, 0.4)";
      ctx.fillRect(bx + 2, by + 4, b.w, b.h);
      ctx.fillStyle = "#1d1a14";
      ctx.fillRect(bx - 1, by - 1, b.w + 2, b.h + 2);
      ctx.fillStyle = "#c2a878";
      ctx.fillRect(bx, by, b.w, b.h);
      ctx.fillStyle = "#9e8559";
      if (b.dir === "h") {
        for (let sx = bx + 11; sx < bx + b.w - 4; sx += 12) ctx.fillRect(sx, by, 2, b.h);
        ctx.fillRect(bx, by + b.h - 5, b.w, 5);
      } else {
        for (let sy = by + 11; sy < by + b.h - 4; sy += 12) ctx.fillRect(bx, sy, b.w, 2);
        ctx.fillRect(bx + b.w - 5, by, 5, b.h);
      }
      ctx.fillStyle = "#dfd0a8";
      ctx.fillRect(bx + 1, by + 1, b.w - 2, 3);
    }

    for (const cr of CRATES) {
      const s = cr.s;
      ctx.fillStyle = "rgba(10, 14, 8, 0.42)";
      ctx.fillRect(cr.x - s / 2 + 3, cr.y - s / 2 + 4, s, s);
      ctx.fillStyle = "#1b140d";
      ctx.fillRect(cr.x - s / 2 - 1, cr.y - s / 2 - 1, s + 2, s + 2);
      ctx.fillStyle = "#8f6a3e";
      ctx.fillRect(cr.x - s / 2, cr.y - s / 2, s, s);
      ctx.fillStyle = "#b58b56";
      ctx.fillRect(cr.x - s / 2 + 2, cr.y - s / 2 + 2, s - 4, 4);
      ctx.fillStyle = "#614524";
      ctx.fillRect(cr.x - s / 2 + 2, cr.y - 1, s - 4, 2);
      ctx.fillRect(cr.x - 1, cr.y - s / 2 + 2, 2, s - 4);
    }

    ctx.strokeStyle = "#2b3622";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, WORLD_W - 8, WORLD_H - 8);
    ctx.strokeStyle = "#8a7858";
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, WORLD_W - 20, WORLD_H - 20);
  }


  function drawSquadBanners() {
    const ls = labelScale();

    // Friendly ALPHA (blue) and BRAVO (teal) leader banners
    for (const sq of ["alpha", "bravo"]) {
      const meta = SQUAD_META[sq];
      const members = state.soldiers.filter(s => s.squad === sq && s.alive);
      if (!members.length) continue;
      const leader = members.find(m => m.isLeader) || members[0];
      const label = sq === "alpha" ? "ALPHA" : "BRAVO";
      const selected = state.selection === sq || state.selection === "all";
      ctx.save();
      ctx.translate(leader.x, leader.y - 64);
      ctx.scale(ls, ls);
      const tw = 46;
      const th = 13;
      const top = -22;
      ctx.fillStyle = "rgba(8, 12, 8, 0.92)";
      ctx.fillRect(-tw / 2 - 1, top - 1, tw + 2, th + 2);
      ctx.fillStyle = meta.dark;
      ctx.fillRect(-tw / 2, top, tw, th);
      ctx.strokeStyle = selected ? "#fef08a" : meta.color;
      ctx.lineWidth = selected && state.selection === sq ? 2 : 1.4;
      ctx.strokeRect(-tw / 2 + 0.5, top + 0.5, tw - 1, th - 1);
      // small pointer down to the leader badge
      ctx.fillStyle = meta.color;
      ctx.fillRect(-3, top + th, 6, 3);
      ctx.fillStyle = meta.light;
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillText(label, 0, top + 10);
      ctx.restore();
    }

    // Enemy infantry squad tags (crimson), one per distinct squad
    const groups = new Map();
    for (const e of state.enemies) {
      if (!e.alive || e.kind !== "soldier") continue;
      if (!groups.has(e.squadId)) groups.set(e.squadId, []);
      groups.get(e.squadId).push(e);
    }
    for (const [sid, members] of groups) {
      const cx = members.reduce((a, o) => a + o.x, 0) / members.length;
      const topY = Math.min(...members.map(o => o.y)) - 62;
      const label = "FOE " + (Number(sid) + 1);
      ctx.save();
      ctx.translate(cx, topY);
      ctx.scale(ls, ls);
      const tw = 40;
      const th = 12;
      ctx.fillStyle = "rgba(18, 8, 8, 0.92)";
      ctx.fillRect(-tw / 2 - 1, -th - 1, tw + 2, th + 2);
      ctx.fillStyle = "#5a1d1d";
      ctx.fillRect(-tw / 2, -th, tw, th);
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-tw / 2 + 0.5, -th + 0.5, tw - 1, th - 1);
      ctx.fillStyle = "#fecaca";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.fillText(label, 0, -3);
      ctx.restore();

      // faint squad ring so the group reads as one squad
      if (members.length >= 2) {
        let rad = 28;
        const cy = members.reduce((a, o) => a + o.y, 0) / members.length;
        for (const m of members) rad = Math.max(rad, dist(cx, cy, m.x, m.y) + 18);
        ctx.save();
        ctx.strokeStyle = "rgba(248, 113, 113, 0.38)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.ellipse(cx, cy + 4, rad, rad * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawCohesionAndWaypoints() {
    for (const sq of ["alpha", "bravo"]) {
      const meta = SQUAD_META[sq];
      const members = state.soldiers.filter(s => s.squad === sq && s.alive);
      if (members.length < 2) continue;
      const leader = members.find(m => m.isLeader) || members[0];
      const isSelected = state.selection === "all" || state.selection === sq;
      ctx.save();
      ctx.strokeStyle = meta.color;
      ctx.globalAlpha = isSelected ? 0.34 : 0.16;
      ctx.lineWidth = isSelected ? 2 : 1.2;
      ctx.setLineDash([5, 5]);
      for (const m of members) {
        if (m === leader) continue;
        ctx.beginPath();
        ctx.moveTo(leader.x, leader.y + 4);
        ctx.lineTo(m.x, m.y + 4);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawSquadBanners();

    // Active vehicle movement lines
    for (const v of state.vehicles) {
      if (!v.alive || !v.orderActive) continue;
      ctx.save();
      ctx.strokeStyle = "rgba(163, 230, 53, 0.38)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(v.x, v.y);
      ctx.lineTo(v.orderX, v.orderY);
      ctx.stroke();
      ctx.restore();
    }

    for (const w of state.waypointFx) {
      const p = w.ttl / w.maxTtl;
      ctx.save();
      ctx.globalAlpha = clamp(p * 1.2, 0, 1);
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 2;
      const rad = w.isTarget ? 18 + (1 - p) * 14 : 10 + (1 - p) * 20;
      ctx.beginPath();
      ctx.arc(w.x, w.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      if (w.isTarget) {
        ctx.beginPath();
        ctx.moveTo(w.x - 10, w.y); ctx.lineTo(w.x + 10, w.y);
        ctx.moveTo(w.x, w.y - 10); ctx.lineTo(w.x, w.y + 10);
        ctx.stroke();
      }
      ctx.fillStyle = w.color;
      for (const sl of w.slots) {
        ctx.beginPath();
        ctx.arc(sl.x, sl.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const hp of state.healPulses) {
      ctx.save();
      ctx.globalAlpha = clamp(hp.ttl / hp.maxTtl, 0, 1);
      ctx.strokeStyle = hp.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(hp.x, hp.y - 6, hp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawRankInsigniaPx(x, y, rankId) {
    ctx.fillStyle = "#facc15";
    if (rankId === 0) {
      ctx.fillRect(x + 3, y + 3, 3, 2);
      ctx.fillRect(x + 1, y + 5, 2, 2);
      ctx.fillRect(x + 6, y + 5, 2, 2);
    } else if (rankId === 1) {
      for (let i = 0; i < 2; i++) {
        const oy = y + 1 + i * 4;
        ctx.fillRect(x + 3, oy, 3, 2);
        ctx.fillRect(x + 1, oy + 2, 2, 2);
        ctx.fillRect(x + 6, oy + 2, 2, 2);
      }
    } else if (rankId === 2) {
      for (let i = 0; i < 3; i++) {
        const oy = y + i * 3;
        ctx.fillRect(x + 3, oy, 3, 1);
        ctx.fillRect(x + 1, oy + 1, 2, 2);
        ctx.fillRect(x + 6, oy + 1, 2, 2);
      }
    } else if (rankId === 3) {
      ctx.fillStyle = "#fde047";
      ctx.fillRect(x + 1, y + 3, 7, 4);
      ctx.fillStyle = "#ca8a04";
      ctx.fillRect(x + 1, y + 6, 7, 1);
    } else {
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(x + 3, y, 3, 2);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(x + 1, y + 3, 7, 2);
      ctx.fillRect(x + 1, y + 6, 7, 2);
    }
  }

  function drawVehicleEntity(v) {
    if (!v || !v.alive) return;
    const isPlayer = v.team === "player";
    const spec = VEHICLE_SPECS[v.vehicleType];
    const asset = ASSETS.vehicles[v.vehicleType];
    if (!spec || !asset) return;
    const hullImg = isPlayer ? asset.friendlyHull : asset.enemyHull;
    const turImg = isPlayer ? asset.friendlyTurret : asset.enemyTurret;
    if (!hullImg || !turImg) return;

    const hk = angleToHeading32(v.hullAngle);
    const tk = angleToHeading32(v.turretAngle);
    const phase = spec.treadRows > 1 ? (Math.floor(v.treadDist / 6) % spec.treadRows) : 0;

    // Ground shadow
    ctx.fillStyle = "rgba(8, 12, 6, 0.42)";
    ctx.beginPath();
    ctx.ellipse(v.x, v.y + 8, spec.shadowRx, spec.shadowRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Selection ring for friendly armor
    if (isPlayer && (state.selection === "all" || state.selection === "armor")) {
      ctx.strokeStyle = v.vehicleType === "rocket_tank" ? "#fb923c" : v.vehicleType === "halftrack" ? "#60a5fa" : "#a3e635";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(v.x, v.y + 6, spec.ringRx, spec.ringRy, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw hull cell anchored at spec.anchorX, spec.anchorY
    const drawX = Math.round(v.x - spec.anchorX);
    const drawY = Math.round(v.y - spec.anchorY);
    ctx.drawImage(hullImg, hk * spec.hullW, phase * spec.hullH, spec.hullW, spec.hullH, drawX, drawY, spec.hullW, spec.hullH);

    // Draw independent turret cell using exact turret_offset_px_by_hull_heading + recoil kick
    const off = asset.turretOffsets[hk] || [0, -8];
    const recX = -Math.cos(v.turretAngle) * v.recoil * 3.2;
    const recY = -Math.sin(v.turretAngle) * v.recoil * 3.2;
    const tx = Math.round(drawX + off[0] + recX);
    const ty = Math.round(drawY + off[1] + recY);
    ctx.drawImage(turImg, tk * spec.turretW, 0, spec.turretW, spec.turretH, tx, ty, spec.turretW, spec.turretH);

    // Muzzle flash
    if (v.muzzleFlash > 0) {
      const mx = v.x + Math.cos(v.turretAngle) * spec.muzzleDist;
      const my = v.y + spec.muzzleYOff + Math.sin(v.turretAngle) * (spec.muzzleDist * 0.78);
      const r = v.vehicleType === "halftrack" ? 5 : 9;
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.arc(mx, my, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vehicle label + HP bar (screen-readable when zoomed out)
    const label = isPlayer ? spec.labelPlayer : spec.labelEnemy;
    const bw = Math.max(54, label.length * 6 + 8);
    const ls = labelScale();
    ctx.save();
    ctx.translate(v.x, v.y + spec.labelYOff);
    ctx.scale(ls, ls);
    ctx.translate(-v.x, -(v.y + spec.labelYOff));
    const bx = Math.round(v.x - bw / 2);
    const by = Math.round(v.y + spec.labelYOff);
    ctx.fillStyle = "rgba(12, 16, 12, 0.88)";
    ctx.fillRect(bx - 1, by - 11, bw + 2, 16);
    ctx.fillStyle = isPlayer
      ? (v.vehicleType === "rocket_tank" ? "#fdba74" : v.vehicleType === "halftrack" ? "#93c5fd" : "#d9f99d")
      : "#fca5a5";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.fillText(label, v.x, by - 2);
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(bx + 1, by, bw - 2, 4);
    ctx.fillStyle = isPlayer ? "#84cc16" : "#ef4444";
    ctx.fillRect(bx + 1, by, Math.round((bw - 2) * clamp(v.hp / v.maxHp, 0, 1)), 4);
    ctx.restore();
  }

  function drawSoldierEntity(s) {
    if (!s.alive) return;
    const isPlayer = s.team === "player";
    const rm = ROLE_META[s.role] || ROLE_META.rifle;
    const asset = ASSETS.soldiers[s.role] || ASSETS.soldiers.rifle;
    const sheet = isPlayer ? asset.friendly : asset.enemy;
    if (!sheet) return;

    const sx = Math.round(s.x);
    const sy = Math.round(s.y);

    // Shadow
    ctx.fillStyle = "rgba(8, 12, 6, 0.40)";
    ctx.beginPath();
    ctx.ellipse(sx, sy + 6, 15, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ground ring
    if (isPlayer) {
      const meta = SQUAD_META[s.squad];
      const isSelected = state.selection === "all" || state.selection === s.squad;
      if (s.rankId >= 3) {
        ctx.strokeStyle = "rgba(250, 204, 21, 0.28)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy + 4, 26 + Math.sin(state.time * 4) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = s.isLeader ? "#facc15" : meta.color;
      ctx.lineWidth = isSelected ? 2 : 1.2;
      ctx.beginPath();
      ctx.ellipse(sx, sy + 5, 17, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = s.pinTimer > 0 ? "#fbbf24" : "rgba(239, 68, 68, 0.65)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(sx, sy + 5, 15, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw crisp 360° 3D voxel soldier (16 headings x 4 walk poses)
    const hk = angleToHeading16(s.headingAngle);
    const pose = Math.floor(s.walkPhase) % 4;
    ctx.drawImage(sheet, hk * rm.cw, pose * rm.ch, rm.cw, rm.ch, Math.round(sx - rm.ax), Math.round(sy - rm.ay), rm.cw, rm.ch);

    // Muzzle flash
    if (s.muzzleFlash > 0) {
      const fx = Math.round(sx + Math.cos(s.headingAngle) * 20);
      const fy = Math.round(sy - 19 + Math.sin(s.headingAngle) * 11);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(fx - 4, fy - 4, 8, 8);
      ctx.fillStyle = "#f97316";
      ctx.fillRect(fx - 2, fy - 2, 4, 4);
    }

    // Friendly RANK + ROLE BADGE + HP + XP sliver
    if (isPlayer) {
      const meta = SQUAD_META[s.squad];
      const rank = RANKS[s.rankId];
      const hasTag = rm.tag.length > 0;
      const pillW = hasTag ? 58 : 40;
      const pillH = 14;
      const ls = labelScale();
      ctx.save();
      ctx.translate(sx, sy - 64);
      ctx.scale(ls, ls);
      ctx.translate(-sx, -(sy - 64));
      const px = Math.round(sx - pillW / 2);
      const py = Math.round(sy - 64);

      ctx.fillStyle = "rgba(12, 17, 14, 0.90)";
      ctx.fillRect(px, py, pillW, pillH);
      ctx.strokeStyle = s.isLeader ? "#facc15" : meta.color;
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, pillW - 1, pillH - 1);

      drawRankInsigniaPx(px + 2, py + 2, s.rankId);

      ctx.fillStyle = s.isLeader ? "#fef08a" : "#fde047";
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "left";
      ctx.fillText(rank.code, px + 13, py + 10);

      if (hasTag) {
        ctx.fillStyle = rm.color;
        ctx.fillText(rm.tag, px + 34, py + 10);
      }

      if (s.isLeader) {
        ctx.fillStyle = "#facc15";
        ctx.fillRect(sx - 2, py - 4, 4, 3);
      }

      if (s.inCover) {
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(px + pillW + 2, py + 2, 5, 7);
        ctx.fillStyle = "#e0f2fe";
        ctx.fillRect(px + pillW + 3, py + 3, 3, 3);
      }

      ctx.fillStyle = "#181f18";
      ctx.fillRect(px, py + pillH + 1, pillW, 4);
      const hpRatio = clamp(s.hp / s.maxHp, 0, 1);
      ctx.fillStyle = hpRatio > 0.5 ? "#4ade80" : hpRatio > 0.25 ? "#facc15" : "#ef4444";
      ctx.fillRect(px, py + pillH + 1, Math.round(pillW * hpRatio), 3);
      if (s.rankId < RANKS.length - 1) {
        const xpRatio = clamp(s.xp / rank.xpNext, 0, 1);
        ctx.fillStyle = "#eab308";
        ctx.fillRect(px, py + pillH + 4, Math.round(pillW * xpRatio), 1);
      }
      ctx.restore();
    } else {
      // Compact enemy HP bar + specialist role/pinned tag
      const bw = 26;
      const lsE = labelScale();
      ctx.save();
      ctx.translate(sx, sy - 52);
      ctx.scale(lsE, lsE);
      ctx.translate(-sx, -(sy - 52));
      const bx = Math.round(sx - bw / 2);
      const by = Math.round(sy - 52);
      if (rm.tag) {
        ctx.fillStyle = "rgba(18, 10, 10, 0.85)";
        ctx.fillRect(bx - 1, by - 10, bw + 2, 9);
        ctx.fillStyle = rm.color;
        ctx.font = "bold 8px monospace";
        ctx.textAlign = "center";
        ctx.fillText(rm.tag, sx, by - 3);
      }
      ctx.fillStyle = "rgba(15, 10, 10, 0.85)";
      ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(bx, by, Math.round(bw * clamp(s.hp / s.maxHp, 0, 1)), 3);
      if (s.pinTimer > 0) {
        ctx.fillStyle = "#fbbf24";
        ctx.font = "bold 7px monospace";
        ctx.textAlign = "center";
        ctx.fillText("PIN", sx, by - (rm.tag ? 12 : 3));
      }
      ctx.restore();
    }
  }

  function render() {
    const viewW = canvas.clientWidth || 390;
    const viewH = canvas.clientHeight || 600;
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = "#1b2416";
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    const shakeX = state.screenShake > 0 ? (Math.random() * 2 - 1) * state.screenShake : 0;
    const shakeY = state.screenShake > 0 ? (Math.random() * 2 - 1) * state.screenShake : 0;
    ctx.translate(Math.round(viewW / 2 + shakeX), Math.round(viewH / 2 + shakeY));
    ctx.scale(state.cam.zoom, state.cam.zoom);
    ctx.translate(Math.round(-state.cam.x), Math.round(-state.cam.y));

    drawTerrain();
    drawCohesionAndWaypoints();

    // Y-sort all units (vehicles + soldiers)
    const drawList = [];
    for (const v of state.vehicles) if (v.alive) drawList.push(v);
    for (const s of state.soldiers) if (s.alive) drawList.push(s);
    for (const e of state.enemies) if (e.alive) drawList.push(e);
    drawList.sort((a, b) => a.y - b.y);

    for (const u of drawList) {
      if (u.kind === "vehicle") drawVehicleEntity(u);
      else drawSoldierEntity(u);
    }

    // Projectiles
    for (const p of state.projectiles) {
      if (p.kind === "shell") {
        ctx.strokeStyle = p.team === "player" ? "#fde047" : "#fb7185";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(p.x - 2), Math.round(p.y - 2), 4, 4);
      } else if (p.kind === "rocket" || p.kind === "at_rocket") {
        ctx.strokeStyle = p.kind === "rocket" ? "#fb923c" : "#f97316";
        ctx.lineWidth = p.kind === "rocket" ? 3.5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
        ctx.stroke();
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(Math.round(p.x - 2.5), Math.round(p.y - 2.5), 5, 5);
      } else {
        ctx.strokeStyle = p.team === "player" ? "#fef08a" : "#fca5a5";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022);
        ctx.stroke();
      }
    }

    // Particles
    for (const pt of state.particles) {
      ctx.globalAlpha = clamp(pt.ttl / pt.maxTtl, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x - pt.size / 2), Math.round(pt.y - pt.size / 2), pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Floating combat / promotion / heal callouts
    ctx.textAlign = "center";
    for (const ft of state.floatTexts) {
      ctx.globalAlpha = clamp(ft.ttl / ft.maxTtl * 1.4, 0, 1);
      ctx.font = ft.big ? "bold 12px monospace" : "bold 10px monospace";
      ctx.fillStyle = "#090c08";
      ctx.fillText(ft.text, Math.round(ft.x) + 1, Math.round(ft.y) + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  // =========================================================================
  // HUD DOM SYNC
  // =========================================================================
  let lastHudSync = 0;
  function updateHudDOM() {
    const aliveEnemies = state.enemies.filter(e => e.alive).length;
    const aliveArmor = state.vehicles.filter(v => v.alive);
    const aliveSoldiers = state.soldiers.filter(s => s.alive).length;

    document.getElementById("hud-wave").textContent = `WAVE ${state.wave}/${MAX_WAVES}`;
    document.getElementById("hud-enemies").textContent = `FOES: ${aliveEnemies}`;
    document.getElementById("hud-req").textContent = `REQ: ${state.req}`;
    document.getElementById("hud-score").textContent = `KILLS: ${state.kills}`;

    document.getElementById("all-summary").textContent = `${aliveArmor.length}A + ${aliveSoldiers}T`;

    const reinBtn = document.getElementById("ord-reinforce");
    reinBtn.disabled = state.req < REINFORCE_COST;

    const rktBtn = document.getElementById("ord-rocket");
    const aliveRockets = state.vehicles.filter(v => v.alive && v.vehicleType === "rocket_tank").length;
    rktBtn.textContent = aliveRockets >= MAX_ROCKET_TANKS ? "REPAIR (100)" : "+ROCKET (100)";
    rktBtn.disabled = state.req < ROCKET_COST;

    // Armor card mini-bars
    const armEl = document.getElementById("armor-list");
    armEl.innerHTML = state.vehicles.slice(0, 3).map(v => {
      const spec = VEHICLE_SPECS[v.vehicleType];
      const pct = v.alive ? Math.round(clamp((v.hp / v.maxHp) * 100, 0, 100)) : 0;
      const cls = v.vehicleType === "halftrack" ? "ht" : v.vehicleType === "rocket_tank" ? "rkt" : "";
      const barCol = pct > 50 ? "#a3e635" : pct > 25 ? "#facc15" : "#ef4444";
      return `<div class="arm-row ${v.alive ? "" : "dead"}"><span class="arm-tag ${cls}">${spec.tag}</span><div class="arm-track"><div class="arm-fill" style="width:${pct}%;background:${barCol}"></div></div></div>`;
    }).join("");

    // Alpha & Bravo squad member cards (Rank + Role + HP)
    for (const sq of ["alpha", "bravo"]) {
      const grid = document.getElementById(`${sq}-members`);
      const bySlot = new Map();
      state.soldiers.filter(s => s.squad === sq && s.alive).forEach(s => bySlot.set(s.slotIdx, s));
      const slots = [0, 1, 2, 3].map(slot => {
        const m = bySlot.get(slot);
        if (!m) {
          const rTag = ROLE_META[ROLE_BY_SLOT[slot]].tag || "RIF";
          return `<div class="mem-pill dead"><div class="mem-top"><span class="mem-rank">KIA</span><span class="mem-role">${rTag}</span></div><div class="mem-hp"><div class="mem-hp-bar" style="width:0%"></div></div></div>`;
        }
        const r = RANKS[m.rankId];
        const rm = ROLE_META[m.role];
        const hpPct = Math.round(clamp((m.hp / m.maxHp) * 100, 0, 100));
        const col = hpPct > 50 ? "#4ade80" : hpPct > 25 ? "#facc15" : "#ef4444";
        const roleCls = m.role === "mg" ? "mg" : m.role === "at" ? "at" : m.role === "medic" ? "med" : "";
        const rightSpan = rm.tag
          ? `<span class="mem-role ${roleCls}">${rm.tag}</span>`
          : `<span class="mem-chev">${r.chevText}</span>`;
        return `<div class="mem-pill ${m.isLeader ? "leader" : ""}"><div class="mem-top"><span class="mem-rank">${r.code}</span>${rightSpan}</div><div class="mem-hp"><div class="mem-hp-bar" style="width:${hpPct}%;background:${col}"></div></div></div>`;
      });
      grid.innerHTML = slots.join("");
    }
  }

  // =========================================================================
  // EVENT WIRING
  // =========================================================================
  // Tap issues a map order on release. A two-finger pinch zooms and never issues an order.
  const activePointers = new Map();
  let pinchState = null;
  let gesturePinched = false;
  let tapStart = null;

  function pointerDist() {
    const pts = [...activePointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (state.mode !== "play") return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 1) {
      gesturePinched = false;
      tapStart = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
    if (activePointers.size >= 2) {
      gesturePinched = true;
      tapStart = null;
      pinchState = { dist: pointerDist(), zoom: state.cam.zoomTarget };
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size >= 2 && pinchState && pinchState.dist > 8) {
      gesturePinched = true;
      const d = pointerDist();
      setZoomTarget(pinchState.zoom * (d / pinchState.dist));
      // follow the pinch live so it feels immediate
      state.cam.zoom = state.cam.zoomTarget;
    }
  });

  function endPointer(e) {
    if (!activePointers.has(e.pointerId)) return;
    const singleTap = activePointers.size === 1 && !gesturePinched && tapStart && tapStart.id === e.pointerId;
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) pinchState = null;
    if (singleTap && state.mode === "play" && e.type !== "pointercancel") {
      const moved = Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y);
      if (moved < 22) {
        const w = screenToWorld(e.clientX, e.clientY);
        issueMapCommand(w.x, w.y);
      }
    }
    if (activePointers.size === 0) {
      tapStart = null;
      gesturePinched = false;
    }
  }
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  canvas.addEventListener("wheel", (e) => {
    if (state.mode !== "play") return;
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0016);
    setZoomTarget(state.cam.zoomTarget * factor);
  }, { passive: false });

  document.getElementById("btn-zoom-out").addEventListener("click", (e) => {
    e.preventDefault();
    stepZoom(-1);
  });
  document.getElementById("btn-zoom-in").addEventListener("click", (e) => {
    e.preventDefault();
    stepZoom(1);
  });

  document.querySelectorAll(".squad-card").forEach(btn => {
    btn.addEventListener("click", () => selectUnit(btn.dataset.select));
  });

  document.querySelectorAll(".order-btn").forEach(btn => {
    btn.addEventListener("click", () => handleQuickOrder(btn.dataset.order));
  });

  document.getElementById("btn-start").addEventListener("click", () => {
    sfx.ensure();
    sfx.playOrder();
    state.mode = "play";
    document.getElementById("overlay-start").classList.add("hidden");
    showBanner("WAVE 1 — TAP MAP OR CALL +ROCKET (100)!");
  });

  document.getElementById("btn-restart").addEventListener("click", () => {
    sfx.ensure();
    resetGame(true);
  });

  document.getElementById("btn-sfx").addEventListener("click", () => {
    sfx.enabled = !sfx.enabled;
    const btn = document.getElementById("btn-sfx");
    btn.textContent = sfx.enabled ? "SFX ON" : "SFX OFF";
    btn.classList.toggle("muted", !sfx.enabled);
  });

  window.addEventListener("keydown", (e) => {
    if (state.mode !== "play") return;
    const k = e.key.toLowerCase();
    if (k === "a") selectUnit("all");
    else if (k === "1") selectUnit("armor");
    else if (k === "2") selectUnit("alpha");
    else if (k === "3") selectUnit("bravo");
    else if (k === "e") handleQuickOrder("escort");
    else if (k === "c") handleQuickOrder("cover");
    else if (k === "v") handleQuickOrder("advance");
    else if (k === "f") handleQuickOrder("form");
    else if (k === "r") handleQuickOrder("reinforce");
    else if (k === "t") handleQuickOrder("rocket");
    else if (k === "-" || k === "_" ) stepZoom(-1);
    else if (k === "+" || k === "=") stepZoom(1);
  });

  window.addEventListener("resize", resizeCanvas);

  // =========================================================================
  // MAIN LOOP
  // =========================================================================
  let lastTs = performance.now();
  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    if (ASSETS.ready) {
      if (state.mode === "play") {
        state.time += dt;
        updateFriendlyVehicles(dt);
        updateFriendlySoldiers(dt);
        updateEnemies(dt);
        updateProjectiles(dt);
        updateFxAndWaves(dt);
        if (ts - lastHudSync > 120) {
          updateHudDOM();
          lastHudSync = ts;
        }
      }
      updateCamera(dt);
      render();
    }

    requestAnimationFrame(loop);
  }

  resizeCanvas();
  loadAllAssets()
    .then(() => {
      resetGame(false);
      requestAnimationFrame(loop);
    })
    .catch((err) => {
      console.error("Asset load failed:", err);
      showBanner("ASSET LOAD ERROR");
    });
})();
