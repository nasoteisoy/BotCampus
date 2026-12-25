(() => {
  "use strict";

  // =========================================================================
  // IRON SQUAD 1C — 41A BIG-MAP BASE & SQUAD BUILDER
  // =========================================================================
  const WORLD_W = 3840;
  const WORLD_H = 2880;
  const MAX_INF_SIZE = 9;
  const MAX_ARMOR_SIZE = 3;

  const ZOOM_MIN = 0.32;
  const ZOOM_MAX = 1.20;

  const RANKS = [
    { id: 0, code: "PVT", name: "Private",    maxHp: 100, rof: 1.00, dmg: 12, acc: 0.86, xpNext: 35,  auraRof: 1.00, auraDmg: 1.00 },
    { id: 1, code: "CPL", name: "Corporal",   maxHp: 125, rof: 1.18, dmg: 15, acc: 0.91, xpNext: 85,  auraRof: 1.00, auraDmg: 1.00 },
    { id: 2, code: "SGT", name: "Sergeant",   maxHp: 155, rof: 1.35, dmg: 18, acc: 0.95, xpNext: 155, auraRof: 1.00, auraDmg: 1.00 },
    { id: 3, code: "LT",  name: "Lieutenant", maxHp: 190, rof: 1.50, dmg: 22, acc: 0.98, xpNext: 245, auraRof: 1.22, auraDmg: 1.05 },
    { id: 4, code: "CPT", name: "Captain",    maxHp: 230, rof: 1.68, dmg: 26, acc: 1.00, xpNext: 9999, auraRof: 1.32, auraDmg: 1.15 }
  ];

  const INF_NAMES = ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO", "FOXTROT", "GOLF", "HOTEL", "INDIA", "JULIET", "KILO", "LIMA"];
  const INF_COLORS = [
    { color: "#3b9eff", dark: "#173c66", light: "#93c5fd" },
    { color: "#2dd4bf", dark: "#134e4a", light: "#99f6e4" },
    { color: "#a78bfa", dark: "#3b2369", light: "#ddd6fe" },
    { color: "#f472b6", dark: "#6b1f48", light: "#fbcfe8" },
    { color: "#38bdf8", dark: "#164663", light: "#bae6fd" },
    { color: "#fbbf24", dark: "#5c4110", light: "#fef08a" },
    { color: "#34d399", dark: "#14523a", light: "#a7f3d0" },
    { color: "#fb923c", dark: "#633112", light: "#fed7aa" }
  ];

  const ARMOR_COLORS = [
    { color: "#a3e635", dark: "#365314", light: "#d9f99d" },
    { color: "#facc15", dark: "#5c490d", light: "#fef08a" },
    { color: "#fb923c", dark: "#663110", light: "#fed7aa" },
    { color: "#60a5fa", dark: "#1e3a5f", light: "#bfdbfe" }
  ];

  const ROLE_META = {
    rifle: { tag: "",    short: "RIF", color: "#fde047", cw: 37, ch: 56, ax: 18.5, ay: 47, range: 225, baseReload: 0.62, speed: 94 },
    mg:    { tag: "MG",  short: "MG",  color: "#fbbf24", cw: 50, ch: 51, ax: 25,   ay: 46, range: 245, baseReload: 0.85, speed: 88 },
    at:    { tag: "AT",  short: "AT",  color: "#fb923c", cw: 46, ch: 51, ax: 23,   ay: 46, range: 265, baseReload: 1.85, speed: 88 },
    medic: { tag: "MED", short: "MED", color: "#4ade80", cw: 34, ch: 51, ax: 17,   ay: 46, range: 195, baseReload: 0.92, speed: 96 }
  };

  const VEHICLE_SPECS = {
    tank: {
      labelPlayer: "TANK 1C", labelEnemy: "ENEMY 1C", tag: "1C",
      hullW: 90, hullH: 66, anchorX: 45, anchorY: 46,
      turretW: 88, turretH: 44, treadRows: 4, radius: 30,
      shadowRx: 34, shadowRy: 21, ringRx: 38, ringRy: 24,
      muzzleDist: 38, muzzleYOff: -10, labelYOff: -48,
      hp: 550, speed: 84, range: 310, reloadTime: 1.35, turnRate: 2.8, turretTurn: 3.6
    },
    halftrack: {
      labelPlayer: "HALF-TRACK", labelEnemy: "FOE HT", tag: "HT",
      hullW: 79, hullH: 49, anchorX: 39.5, anchorY: 35,
      turretW: 54, turretH: 27, treadRows: 1, radius: 26,
      shadowRx: 30, shadowRy: 18, ringRx: 34, ringRy: 21,
      muzzleDist: 28, muzzleYOff: -14, labelYOff: -40,
      hp: 360, speed: 112, range: 260, reloadTime: 0.60, turnRate: 3.6, turretTurn: 5.2
    },
    rocket_tank: {
      labelPlayer: "ROCKET TANK", labelEnemy: "FOE RKT", tag: "RKT",
      hullW: 94, hullH: 64, anchorX: 47, anchorY: 47,
      turretW: 48, turretH: 40, treadRows: 1, radius: 32,
      shadowRx: 36, shadowRy: 22, ringRx: 40, ringRy: 25,
      muzzleDist: 24, muzzleYOff: -22, labelYOff: -54,
      hp: 480, speed: 70, range: 375, reloadTime: 2.9, turnRate: 2.2, turretTurn: 3.0
    }
  };

  const BUILDING_SPECS = {
    hq: {
      label: "HQ", title: "COMMAND HQ",
      w: 120, h: 135, anchorX: 60, anchorY: 112, radius: 56,
      spawnOffX: 0, spawnOffY: 48, maxHp: 1200, color: "#fde047"
    },
    barracks: {
      label: "BARRACKS", title: "INFANTRY BARRACKS",
      w: 120, h: 84, anchorX: 60, anchorY: 66, radius: 54,
      spawnOffX: 0, spawnOffY: 38, maxHp: 700, color: "#4ade80"
    },
    factory: {
      label: "FACTORY", title: "ARMOR FACTORY",
      w: 152, h: 126, anchorX: 76, anchorY: 104, radius: 68,
      spawnOffX: 0, spawnOffY: 50, maxHp: 900, color: "#fb923c"
    },
    bunker: {
      label: "BUNKER", title: "DEFENSE BUNKER",
      w: 88, h: 68, anchorX: 44, anchorY: 54, radius: 42,
      spawnOffX: 0, spawnOffY: 32, maxHp: 850, color: "#93c5fd"
    }
  };

  const FORMATIONS = ["box", "wedge", "line"];
  const FORMATION_LABELS = { box: "BOX 3×3", wedge: "WEDGE", line: "LINE" };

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
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    playClick(freq = 440) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.35, now + 0.05);
      g.gain.setValueAtTime(0.05, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
    }
    playBuild() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.12);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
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
      gain.gain.setValueAtTime(0.032, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
    }
    playCannon() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(130, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.2);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    }
    playRocket() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(880, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.19);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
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
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.13);
      g.gain.setValueAtTime(0.05, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    }
    playPromote() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f, now + idx * 0.055);
        g.gain.setValueAtTime(0.06, now + idx * 0.055);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.14);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + idx * 0.055);
        osc.stop(now + idx * 0.055 + 0.15);
      });
    }
  }
  const sfx = new SoundFX();

  // =========================================================================
  // ASSETS
  // =========================================================================
  const ASSETS = {
    vehicles: { tank: null, halftrack: null, rocket_tank: null },
    soldiers: {
      rifle: { friendly: null, enemy: null },
      mg:    { friendly: null, enemy: null },
      at:    { friendly: null, enemy: null },
      medic: { friendly: null, enemy: null }
    },
    buildings: { hq: null, barracks: null, factory: null, bunker: null },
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
      bHq, bBarracks, bFactory, bBunker,
      turretMeta, units38Meta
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
      loadImage("assets/bldg_hq.png"),
      loadImage("assets/bldg_barracks.png"),
      loadImage("assets/bldg_factory.png"),
      loadImage("assets/bldg_bunker.png"),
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
    ASSETS.buildings.hq       = bHq;
    ASSETS.buildings.barracks = bBarracks;
    ASSETS.buildings.factory  = bFactory;
    ASSETS.buildings.bunker   = bBunker;
    ASSETS.ready = true;
  }

  // =========================================================================
  // MATH & HEADING HELPERS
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
  // BIG MAP TERRAIN PROPS (3840 x 2880)
  // =========================================================================
  const OUTPOSTS = [
    { name: "CENTRAL BASE", x: 1920, y: 1440, r: 340 },
    { name: "NW OUTPOST",   x: 840,  y: 720,  r: 220 },
    { name: "NE OUTPOST",   x: 3000, y: 720,  r: 220 },
    { name: "SW OUTPOST",   x: 840,  y: 2160, r: 220 },
    { name: "SE OUTPOST",   x: 3000, y: 2160, r: 220 }
  ];

  const PONDS = [
    { x: 1320, y: 860,  rx: 120, ry: 74 },
    { x: 2560, y: 900,  rx: 112, ry: 68 },
    { x: 1260, y: 2040, rx: 118, ry: 72 },
    { x: 2620, y: 2020, rx: 128, ry: 76 }
  ];

  const SANDBAGS = [
    { x: 1920, y: 1020, w: 84, h: 18, dir: "h" },
    { x: 1920, y: 1880, w: 84, h: 18, dir: "h" },
    { x: 1420, y: 1440, w: 20, h: 74, dir: "v" },
    { x: 2420, y: 1440, w: 20, h: 74, dir: "v" },
    { x: 840,  y: 540,  w: 76, h: 18, dir: "h" },
    { x: 640,  y: 720,  w: 20, h: 66, dir: "v" },
    { x: 3000, y: 540,  w: 76, h: 18, dir: "h" },
    { x: 3200, y: 720,  w: 20, h: 66, dir: "v" },
    { x: 840,  y: 2340, w: 76, h: 18, dir: "h" },
    { x: 640,  y: 2160, w: 20, h: 66, dir: "v" },
    { x: 3000, y: 2340, w: 76, h: 18, dir: "h" },
    { x: 3200, y: 2160, w: 20, h: 66, dir: "v" }
  ];

  const CRATES = [
    { x: 1740, y: 1210, s: 22 }, { x: 1766, y: 1218, s: 18 },
    { x: 2110, y: 1215, s: 22 }, { x: 890,  y: 660,  s: 22 },
    { x: 2950, y: 660,  s: 22 }, { x: 890,  y: 2210, s: 22 },
    { x: 2950, y: 2210, s: 22 }, { x: 1980, y: 950,  s: 20 },
    { x: 1860, y: 1940, s: 20 }, { x: 1350, y: 1380, s: 20 },
    { x: 2490, y: 1500, s: 20 }
  ];

  const CRATERS = [
    { x: 1620, y: 1090, r: 24 }, { x: 2280, y: 1120, r: 26 },
    { x: 1650, y: 1780, r: 22 }, { x: 2260, y: 1790, r: 25 },
    { x: 1150, y: 1440, r: 24 }, { x: 2720, y: 1440, r: 24 },
    { x: 840,  y: 980,  r: 22 }, { x: 3000, y: 980,  r: 22 },
    { x: 840,  y: 1900, r: 22 }, { x: 3000, y: 1900, r: 22 }
  ];

  const TREES = [];
  const TREE_CLUSTERS = [
    [420, 420], [1480, 420], [2380, 420], [3440, 420],
    [360, 1180], [3480, 1180], [360, 1720], [3480, 1720],
    [420, 2500], [1480, 2500], [2380, 2500], [3440, 2500],
    [1380, 1140], [2480, 1140], [1380, 1760], [2480, 1760]
  ];
  for (let c = 0; c < TREE_CLUSTERS.length; c++) {
    const [cx, cy] = TREE_CLUSTERS[c];
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2 + (c % 3) * 0.4;
      const rad = 28 + ((c * 17 + k * 29) % 58);
      TREES.push({
        x: Math.round(cx + Math.cos(ang) * rad),
        y: Math.round(cy + Math.sin(ang) * rad * 0.72),
        r: 18 + ((c + k) % 3) * 4
      });
    }
  }

  // =========================================================================
  // GAME STATE
  // =========================================================================
  let nextId = 1;
  const uid = (prefix) => prefix + "_" + (nextId++);

  const state = {
    mode: "start",
    time: 0,
    kills: 0,
    promotions: 0,
    highestRank: 2,

    selection: "all",
    activeInfSquadId: null,
    activeArmorSquadId: null,
    selectedBuildingId: null,
    toolMode: "command",     // "command" | "build" | "foe"
    buildType: "barracks",   // "hq" | "barracks" | "factory" | "bunker"
    foeType: "squad4",       // "squad4" | "squad9" | "tank" | "tank3" | "halftrack" | "rocket_tank"
    formation: "box",        // "box" | "wedge" | "line"

    buildings: [],
    infSquads: [],
    armorSquads: [],
    soldiers: [],
    vehicles: [],
    enemies: [],             // player-spawned only!
    nextEnemySquadNum: 1,

    projectiles: [],
    explosions: [],
    healPulses: [],
    floatTexts: [],
    waypointFx: [],
    smokePuffs: [],
    screenShake: 0,

    cam: {
      x: 1920,
      y: 1440,
      zoom: 0.72,
      zoomTarget: 0.72
    },

    hoverWorld: { x: 1920, y: 1520, active: false }
  };

  // =========================================================================
  // BANNER & FLOATING TEXT
  // =========================================================================
  let bannerTimer = 0;
  function showBanner(text, dur = 2.0) {
    const el = document.getElementById("banner");
    el.textContent = text;
    el.classList.remove("hidden");
    bannerTimer = dur;
  }

  function addFloatText(x, y, text, color = "#fef08a", size = 11) {
    state.floatTexts.push({ x, y, text, color, size, ttl: 1.25, maxTtl: 1.25 });
  }

  function addWaypointFx(x, y, color, slots = [], isTarget = false) {
    state.waypointFx.push({ x, y, color, slots, isTarget, ttl: 0.75, maxTtl: 0.75 });
  }

  // =========================================================================
  // SQUAD MANAGEMENT (INFANTRY UP TO 9, ARMOR UP TO 3)
  // =========================================================================
  function createInfSquad(x, y, selectIt = true) {
    const idx = state.infSquads.length;
    const name = idx < INF_NAMES.length ? INF_NAMES[idx] : ("SQUAD " + (idx + 1));
    const pal = INF_COLORS[idx % INF_COLORS.length];
    const sq = {
      id: uid("inf"),
      name,
      color: pal.color,
      dark: pal.dark,
      light: pal.light,
      x: clamp(x, 120, WORLD_W - 120),
      y: clamp(y, 120, WORLD_H - 120),
      targetX: clamp(x, 120, WORLD_W - 120),
      targetY: clamp(y, 120, WORLD_H - 120),
      facing: Math.PI / 2,
      mode: "move",
      formation: state.formation,
      escortArmorId: null,
      escortSide: -1
    };
    state.infSquads.push(sq);
    state.activeInfSquadId = sq.id;
    if (selectIt) state.selection = sq.id;
    rebuildSquadDock();
    return sq;
  }

  function createArmorSquad(x, y, selectIt = true) {
    const idx = state.armorSquads.length;
    const pal = ARMOR_COLORS[idx % ARMOR_COLORS.length];
    const sq = {
      id: uid("arm"),
      name: "ARMOR " + (idx + 1),
      color: pal.color,
      dark: pal.dark,
      light: pal.light,
      x: clamp(x, 140, WORLD_W - 140),
      y: clamp(y, 140, WORLD_H - 140),
      targetX: clamp(x, 140, WORLD_W - 140),
      targetY: clamp(y, 140, WORLD_H - 140),
      facing: Math.PI / 2,
      mode: "move",
      formation: state.formation
    };
    state.armorSquads.push(sq);
    state.activeArmorSquadId = sq.id;
    if (selectIt) state.selection = sq.id;
    rebuildSquadDock();
    return sq;
  }

  function getInfSquad(id) { return state.infSquads.find(s => s.id === id) || null; }
  function getArmorSquad(id) { return state.armorSquads.find(s => s.id === id) || null; }
  function getInfMembers(sqId) { return state.soldiers.filter(s => s.alive && s.squadId === sqId); }
  function getArmorMembers(sqId) { return state.vehicles.filter(v => v.alive && v.squadId === sqId); }

  function pickTargetInfSquad(rallyX, rallyY) {
    let sq = getInfSquad(state.selection);
    if (sq && getInfMembers(sq.id).length < MAX_INF_SIZE) return sq;
    sq = getInfSquad(state.activeInfSquadId);
    if (sq && getInfMembers(sq.id).length < MAX_INF_SIZE) return sq;
    sq = state.infSquads.find(s => getInfMembers(s.id).length < MAX_INF_SIZE);
    if (sq) { state.activeInfSquadId = sq.id; return sq; }
    return createInfSquad(rallyX, rallyY, false);
  }

  function pickTargetArmorSquad(rallyX, rallyY) {
    let sq = getArmorSquad(state.selection);
    if (sq && getArmorMembers(sq.id).length < MAX_ARMOR_SIZE) return sq;
    sq = getArmorSquad(state.activeArmorSquadId);
    if (sq && getArmorMembers(sq.id).length < MAX_ARMOR_SIZE) return sq;
    sq = state.armorSquads.find(s => getArmorMembers(s.id).length < MAX_ARMOR_SIZE);
    if (sq) { state.activeArmorSquadId = sq.id; return sq; }
    return createArmorSquad(rallyX, rallyY, false);
  }

  // =========================================================================
  // FORMATION SLOT MATH (9-MAN INFANTRY & 3-VEHICLE ARMOR)
  // =========================================================================
  function getInfantrySlotOffset(slotIdx, count, formation, facing) {
    let lx = 0, ly = 0;
    if (formation === "box") {
      const col = (slotIdx % 3) - 1;
      const row = Math.floor(slotIdx / 3);
      lx = col * 58;
      ly = (1 - row) * 54;
    } else if (formation === "wedge") {
      const wedgePts = [
        [0, 48],
        [-44, 14], [44, 14],
        [-84, -22], [84, -22],
        [-38, -28], [38, -28],
        [-78, -64], [78, -64]
      ];
      const pt = wedgePts[slotIdx % wedgePts.length];
      lx = pt[0];
      ly = pt[1];
    } else {
      const isBack = slotIdx >= 5;
      const rowCount = isBack ? Math.max(1, count - 5) : Math.min(5, count);
      const posInRow = isBack ? (slotIdx - 5) : slotIdx;
      lx = (posInRow - (rowCount - 1) / 2) * 48;
      ly = isBack ? -42 : 14;
    }
    const fx = Math.cos(facing), fy = Math.sin(facing);
    const rx = -fy, ry = fx;
    return { dx: rx * lx + fx * ly, dy: ry * lx + fy * ly };
  }

  function getArmorSlotOffset(slotIdx, count, formation, facing) {
    let lx = 0, ly = 0;
    if (formation === "line") {
      lx = (slotIdx - (count - 1) / 2) * 98;
      ly = 0;
    } else if (formation === "wedge") {
      const pts = [[0, 36], [-86, -48], [86, -48]];
      const pt = pts[slotIdx % 3];
      lx = pt[0];
      ly = pt[1];
    } else {
      const pts = [[0, 44], [-58, -48], [58, -48]];
      const pt = pts[slotIdx % 3];
      lx = pt[0];
      ly = pt[1];
    }
    const fx = Math.cos(facing), fy = Math.sin(facing);
    const rx = -fy, ry = fx;
    return { dx: rx * lx + fx * ly, dy: ry * lx + fy * ly };
  }

  // =========================================================================
  // BUILDING PLACEMENT & SPAWNING FROM BUILDINGS
  // =========================================================================
  function canPlaceBuilding(type, wx, wy) {
    const spec = BUILDING_SPECS[type];
    if (!spec) return false;
    if (wx < 120 || wx > WORLD_W - 120 || wy < 140 || wy > WORLD_H - 120) return false;
    for (const b of state.buildings) {
      if (!b.alive) continue;
      const bSpec = BUILDING_SPECS[b.type];
      if (dist(wx, wy, b.x, b.y) < spec.radius + bSpec.radius + 18) return false;
    }
    for (const p of PONDS) {
      const nx = (wx - p.x) / (p.rx + spec.radius * 0.7);
      const ny = (wy - p.y) / (p.ry + spec.radius * 0.7);
      if (nx * nx + ny * ny < 1) return false;
    }
    return true;
  }

  function placeBuilding(type, wx, wy, silent = false) {
    if (!canPlaceBuilding(type, wx, wy)) {
      if (!silent) showBanner("BLOCKED — PICK OPEN GROUND", 1.3);
      return null;
    }
    const spec = BUILDING_SPECS[type];
    const b = {
      id: uid("bldg"),
      type,
      x: Math.round(wx),
      y: Math.round(wy),
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      alive: true,
      rallyX: Math.round(wx),
      rallyY: Math.round(clamp(wy + spec.spawnOffY + 86, 120, WORLD_H - 120)),
      fireCd: 0
    };
    state.buildings.push(b);
    if (!silent) {
      sfx.playBuild();
      state.explosions.push({ x: b.x, y: b.y + 8, r: 10, maxR: 44, ttl: 0.35, maxTtl: 0.35, color: "#cfbd72" });
      addFloatText(b.x, b.y - 46, spec.label + " BUILT!", "#fef08a", 12);
      if (type === "barracks" || type === "factory") {
        state.selectedBuildingId = b.id;
        state.toolMode = "command";
        updateContextDrawer();
      }
      updateHud();
    }
    return b;
  }

  function spawnSoldierFromBuilding(bldg, role = "rifle", forcedSquad = null) {
    const spec = BUILDING_SPECS[bldg.type];
    const doorX = bldg.x + spec.spawnOffX + (Math.random() - 0.5) * 14;
    const doorY = bldg.y + spec.spawnOffY;

    const sq = forcedSquad || pickTargetInfSquad(bldg.rallyX, bldg.rallyY);
    const members = getInfMembers(sq.id);
    if (members.length >= MAX_INF_SIZE) {
      showBanner(sq.name + " IS FULL (9/9)!", 1.4);
      return null;
    }

    if (members.length === 0) {
      sq.x = bldg.rallyX;
      sq.y = bldg.rallyY;
      sq.targetX = bldg.rallyX;
      sq.targetY = bldg.rallyY;
      sq.facing = Math.PI / 2;
    }

    const slotIdx = members.length;
    const isLeader = slotIdx === 0;
    const initRankId = isLeader ? 2 : (role === "mg" || role === "at" ? 1 : 0);
    const rank = RANKS[initRankId];
    const rm = ROLE_META[role] || ROLE_META.rifle;

    const s = {
      id: uid("sol"),
      kind: "soldier",
      team: "player",
      squadId: sq.id,
      slotIdx,
      isLeader,
      role,
      rankId: initRankId,
      xp: 0,
      x: doorX,
      y: doorY,
      hp: rank.maxHp,
      maxHp: rank.maxHp,
      alive: true,
      headingAngle: Math.PI / 2,
      walkPhase: 1,
      reloadCd: 0.2,
      healCd: 0,
      muzzleFlash: 0,
      inCover: false,
      pinTimer: 0,
      speed: rm.speed
    };
    state.soldiers.push(s);
    state.activeInfSquadId = sq.id;
    sfx.playClick(520);
    addFloatText(doorX, doorY - 26, "+" + rank.code + (rm.tag ? " " + rm.tag : ""), sq.light, 10);
    rebuildSquadDock();
    updateHud();
    updateContextDrawer();
    return s;
  }

  function spawnFullInfSquadFromBuilding(bldg) {
    let sq = pickTargetInfSquad(bldg.rallyX, bldg.rallyY);
    if (getInfMembers(sq.id).length >= MAX_INF_SIZE) {
      sq = createInfSquad(bldg.rallyX, bldg.rallyY, true);
    }
    const roster = ["rifle", "mg", "at", "medic", "rifle", "rifle", "mg", "at", "rifle"];
    const startIdx = getInfMembers(sq.id).length;
    for (let i = startIdx; i < MAX_INF_SIZE; i++) {
      spawnSoldierFromBuilding(bldg, roster[i], sq);
    }
    state.selection = sq.id;
    showBanner(sq.name + " DEPLOYED (9/9)!", 1.8);
    rebuildSquadDock();
  }

  function spawnVehicleFromBuilding(bldg, vehicleType = "tank", forcedSquad = null) {
    const spec = BUILDING_SPECS[bldg.type];
    const bayX = bldg.x + spec.spawnOffX + (Math.random() - 0.5) * 16;
    const bayY = bldg.y + spec.spawnOffY;

    const sq = forcedSquad || pickTargetArmorSquad(bldg.rallyX, bldg.rallyY + 24);
    const members = getArmorMembers(sq.id);
    if (members.length >= MAX_ARMOR_SIZE) {
      showBanner(sq.name + " IS FULL (3/3)!", 1.4);
      return null;
    }

    if (members.length === 0) {
      sq.x = bldg.rallyX;
      sq.y = clamp(bldg.rallyY + 24, 140, WORLD_H - 140);
      sq.targetX = sq.x;
      sq.targetY = sq.y;
      sq.facing = Math.PI / 2;
    }

    const vSpec = VEHICLE_SPECS[vehicleType];
    const v = {
      id: uid("veh"),
      kind: "vehicle",
      team: "player",
      vehicleType,
      squadId: sq.id,
      slotIdx: members.length,
      x: bayX,
      y: bayY,
      hullAngle: Math.PI / 2,
      turretAngle: Math.PI / 2,
      treadDist: 0,
      hp: vSpec.hp,
      maxHp: vSpec.hp,
      alive: true,
      reloadCd: 0.3,
      recoil: 0,
      muzzleFlash: 0
    };
    state.vehicles.push(v);
    state.activeArmorSquadId = sq.id;
    sfx.playBuild();
    addFloatText(bayX, bayY - 34, "+" + vSpec.labelPlayer, "#d9f99d", 11);
    rebuildSquadDock();
    updateHud();
    updateContextDrawer();
    return v;
  }

  function spawnThreeTanksFromBuilding(bldg) {
    let sq = pickTargetArmorSquad(bldg.rallyX, bldg.rallyY + 24);
    if (getArmorMembers(sq.id).length >= MAX_ARMOR_SIZE) {
      sq = createArmorSquad(bldg.rallyX, bldg.rallyY + 24, true);
    }
    const startIdx = getArmorMembers(sq.id).length;
    for (let i = startIdx; i < MAX_ARMOR_SIZE; i++) {
      spawnVehicleFromBuilding(bldg, "tank", sq);
    }
    state.selection = sq.id;
    showBanner(sq.name + " DEPLOYED (3/3 TANKS)!", 1.8);
    rebuildSquadDock();
  }

  // =========================================================================
  // ON-DEMAND ENEMY SPAWNER (ZERO AUTO SPAWNING!)
  // =========================================================================
  function spawnEnemyAt(foeType, wx, wy) {
    wx = clamp(wx, 100, WORLD_W - 100);
    wy = clamp(wy, 100, WORLD_H - 100);

    if (foeType === "squad4" || foeType === "squad9") {
      const count = foeType === "squad9" ? 9 : 4;
      const sid = state.nextEnemySquadNum++;
      const roles = ["rifle", "mg", "at", "medic", "rifle", "rifle", "mg", "at", "rifle"];
      for (let i = 0; i < count; i++) {
        const off = getInfantrySlotOffset(i, count, "box", Math.PI / 2);
        const role = roles[i % roles.length];
        const rm = ROLE_META[role];
        state.enemies.push({
          id: uid("foe"),
          kind: "soldier",
          team: "enemy",
          squadId: sid,
          role,
          x: clamp(wx + off.dx, 60, WORLD_W - 60),
          y: clamp(wy + off.dy, 60, WORLD_H - 60),
          hp: 95,
          maxHp: 95,
          alive: true,
          headingAngle: Math.PI / 2,
          walkPhase: 1,
          reloadCd: 0.4 + Math.random() * 0.5,
          healCd: 0,
          muzzleFlash: 0,
          pinTimer: 0,
          speed: rm.speed * 0.85
        });
      }
      addFloatText(wx, wy - 44, "FOE " + sid + " (" + count + " TROOPS)", "#fca5a5", 12);
      sfx.playClick(260);
    } else if (foeType === "tank3") {
      for (let i = 0; i < 3; i++) {
        const off = getArmorSlotOffset(i, 3, "wedge", Math.PI / 2);
        const vSpec = VEHICLE_SPECS.tank;
        state.enemies.push({
          id: uid("foev"),
          kind: "vehicle",
          team: "enemy",
          vehicleType: "tank",
          x: clamp(wx + off.dx, 80, WORLD_W - 80),
          y: clamp(wy + off.dy, 80, WORLD_H - 80),
          hullAngle: Math.PI / 2,
          turretAngle: Math.PI / 2,
          treadDist: 0,
          hp: vSpec.hp * 0.85,
          maxHp: vSpec.hp * 0.85,
          alive: true,
          reloadCd: 0.8 + i * 0.2,
          recoil: 0,
          muzzleFlash: 0
        });
      }
      addFloatText(wx, wy - 50, "FOE 3× TANK 1C", "#fca5a5", 12);
      sfx.playCannon();
    } else {
      const vType = foeType === "halftrack" ? "halftrack" : foeType === "rocket_tank" ? "rocket_tank" : "tank";
      const vSpec = VEHICLE_SPECS[vType];
      state.enemies.push({
        id: uid("foev"),
        kind: "vehicle",
        team: "enemy",
        vehicleType: vType,
        x: wx,
        y: wy,
        hullAngle: Math.PI / 2,
        turretAngle: Math.PI / 2,
        treadDist: 0,
        hp: vSpec.hp * 0.85,
        maxHp: vSpec.hp * 0.85,
        alive: true,
        reloadCd: 0.8,
        recoil: 0,
        muzzleFlash: 0
      });
      addFloatText(wx, wy - 44, "SPAWNED " + vSpec.labelEnemy, "#fca5a5", 11);
      sfx.playCannon();
    }
    updateHud();
  }

  function clearAllFoes() {
    state.enemies = [];
    state.projectiles = state.projectiles.filter(p => p.team === "player");
    showBanner("ALL FOES CLEARED", 1.5);
    updateHud();
  }

  // =========================================================================
  // COMBAT, PROMOTIONS & PROJECTILES
  // =========================================================================
  function grantXp(soldier, amount) {
    if (!soldier || !soldier.alive || soldier.team !== "player") return;
    soldier.xp += amount;
    while (soldier.rankId < RANKS.length - 1 && soldier.xp >= RANKS[soldier.rankId].xpNext) {
      soldier.rankId += 1;
      const newRank = RANKS[soldier.rankId];
      soldier.maxHp = newRank.maxHp;
      soldier.hp = Math.min(soldier.maxHp, soldier.hp + 40);
      state.promotions += 1;
      if (soldier.rankId > state.highestRank) state.highestRank = soldier.rankId;
      sfx.playPromote();
      addFloatText(soldier.x, soldier.y - 76, "PROMOTED " + newRank.code + "!", "#fef08a", 12);
      rebuildSquadDock();
    }
  }

  function getLeadershipAura(soldier) {
    let rof = 1, dmg = 1;
    for (const o of state.soldiers) {
      if (!o.alive || o.squadId !== soldier.squadId || o.rankId < 3) continue;
      if (dist(soldier.x, soldier.y, o.x, o.y) <= 150) {
        const r = RANKS[o.rankId];
        rof = Math.max(rof, r.auraRof);
        dmg = Math.max(dmg, r.auraDmg);
      }
    }
    return { rof, dmg };
  }

  function findNearestTarget(x, y, maxRange, targetList) {
    let best = null, bestD = maxRange;
    for (const t of targetList) {
      if (!t.alive) continue;
      const d = dist(x, y, t.x, t.y);
      if (d < bestD) { bestD = d; best = t; }
    }
    return best;
  }

  function fireProjectile(from, tx, ty, opts) {
    const ang = Math.atan2(ty - from.y, tx - from.x) + (Math.random() - 0.5) * (opts.spread || 0);
    state.projectiles.push({
      x: opts.sx !== undefined ? opts.sx : from.x,
      y: opts.sy !== undefined ? opts.sy : (from.y - 16),
      vx: Math.cos(ang) * opts.speed,
      vy: Math.sin(ang) * opts.speed,
      team: from.team,
      shooter: from,
      dmg: opts.dmg,
      vsArmorMul: opts.vsArmorMul || 1,
      splashR: opts.splashR || 0,
      pinDur: opts.pinDur || 0,
      color: opts.color || "#fef08a",
      size: opts.size || 3,
      smoke: !!opts.smoke,
      ttl: opts.ttl || 1.1
    });
  }

  function applyDamage(target, dmg, attacker, isArmorBonus = 1) {
    if (!target || !target.alive) return;
    let finalDmg = dmg;
    if (target.kind === "vehicle") finalDmg *= isArmorBonus;
    if (target.inCover && target.kind === "soldier") finalDmg *= 0.68;
    target.hp -= finalDmg;
    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      const big = target.kind === "vehicle" || target.type;
      state.explosions.push({
        x: target.x, y: target.y - (big ? 12 : 6),
        r: 6, maxR: big ? 44 : 18, ttl: big ? 0.45 : 0.25, maxTtl: big ? 0.45 : 0.25,
        color: big ? "#f97316" : "#fbbf24"
      });
      if (big) state.screenShake = Math.max(state.screenShake, 5);
      if (target.team === "enemy") {
        state.kills += 1;
        if (attacker && attacker.kind === "soldier" && attacker.team === "player") {
          grantXp(attacker, target.kind === "vehicle" ? 55 : 28);
          for (const mate of getInfMembers(attacker.squadId)) {
            if (mate !== attacker) grantXp(mate, 10);
          }
        }
      }
      if (target.kind === "soldier" && target.team === "player" && target.isLeader) {
        const rem = getInfMembers(target.squadId);
        if (rem.length) {
          rem.sort((a, b) => b.rankId - a.rankId);
          rem[0].isLeader = true;
        }
      }
      rebuildSquadDock();
      updateHud();
    }
  }

  // =========================================================================
  // ORDERS & SQUAD COMMANDS
  // =========================================================================
  function getSelectedInfSquads() {
    if (state.selection === "all") return state.infSquads.filter(sq => getInfMembers(sq.id).length > 0);
    const sq = getInfSquad(state.selection);
    return sq ? [sq] : [];
  }

  function getSelectedArmorSquads() {
    if (state.selection === "all") return state.armorSquads.filter(sq => getArmorMembers(sq.id).length > 0);
    const sq = getArmorSquad(state.selection);
    return sq ? [sq] : [];
  }

  function issueMoveOrder(wx, wy) {
    wx = clamp(wx, 80, WORLD_W - 80);
    wy = clamp(wy, 80, WORLD_H - 80);
    const infList = getSelectedInfSquads();
    const armList = getSelectedArmorSquads();
    if (!infList.length && !armList.length) return;

    const slotsPreview = [];
    const totalGroups = armList.length + infList.length;
    let gIdx = 0;

    for (const sq of armList) {
      const spreadX = totalGroups > 1 ? (gIdx - (totalGroups - 1) / 2) * 320 : 0;
      const tx = clamp(wx + spreadX, 100, WORLD_W - 100);
      const ty = clamp(wy, 100, WORLD_H - 100);
      sq.mode = "move";
      sq.targetX = tx;
      sq.targetY = ty;
      sq.facing = Math.atan2(ty - sq.y, tx - sq.x);
      const mem = getArmorMembers(sq.id);
      mem.forEach((_, idx) => {
        const off = getArmorSlotOffset(idx, mem.length, sq.formation, sq.facing);
        slotsPreview.push({ x: tx + off.dx, y: ty + off.dy });
      });
      gIdx++;
    }

    for (const sq of infList) {
      const spreadX = totalGroups > 1 ? (gIdx - (totalGroups - 1) / 2) * 320 : 0;
      const tx = clamp(wx + spreadX, 100, WORLD_W - 100);
      const ty = clamp(wy, 100, WORLD_H - 100);
      sq.mode = "move";
      sq.escortArmorId = null;
      sq.targetX = tx;
      sq.targetY = ty;
      sq.facing = Math.atan2(ty - sq.y, tx - sq.x);
      const mem = getInfMembers(sq.id);
      mem.forEach((_, idx) => {
        const off = getInfantrySlotOffset(idx, mem.length, sq.formation, sq.facing);
        slotsPreview.push({ x: tx + off.dx, y: ty + off.dy });
      });
      gIdx++;
    }

    addWaypointFx(wx, wy, "#a3e635", slotsPreview, false);
    sfx.playClick(380);
  }

  function cycleFormation() {
    const nextIdx = (FORMATIONS.indexOf(state.formation) + 1) % FORMATIONS.length;
    state.formation = FORMATIONS[nextIdx];
    for (const sq of getSelectedInfSquads()) sq.formation = state.formation;
    for (const sq of getSelectedArmorSquads()) sq.formation = state.formation;
    const selInf = getInfSquad(state.selection);
    if (selInf) selInf.formation = state.formation;
    const selArm = getArmorSquad(state.selection);
    if (selArm) selArm.formation = state.formation;
    document.getElementById("btn-formation").textContent = FORMATION_LABELS[state.formation];
    showBanner("FORMATION: " + FORMATION_LABELS[state.formation], 1.2);
    sfx.playClick(480);
  }

  function orderHold() {
    for (const sq of getSelectedInfSquads()) {
      sq.mode = "hold";
      sq.targetX = sq.x;
      sq.targetY = sq.y;
    }
    for (const sq of getSelectedArmorSquads()) {
      sq.mode = "hold";
      sq.targetX = sq.x;
      sq.targetY = sq.y;
    }
    showBanner("HOLDING POSITION", 1.2);
    sfx.playClick(320);
  }

  function orderEscort() {
    const targetArmor = state.armorSquads.find(a => getArmorMembers(a.id).length > 0);
    if (!targetArmor) {
      showBanner("BUILD AN ARMOR SQUAD FIRST", 1.5);
      return;
    }
    const infList = getSelectedInfSquads();
    if (!infList.length) {
      showBanner("SELECT AN INFANTRY SQUAD", 1.4);
      return;
    }
    infList.forEach((sq, i) => {
      sq.mode = "escort";
      sq.escortArmorId = targetArmor.id;
      sq.escortSide = i % 2 === 0 ? -1 : 1;
    });
    showBanner("ESCORTING " + targetArmor.name, 1.4);
    sfx.playClick(540);
  }

  // =========================================================================
  // UPDATE LOOP
  // =========================================================================
  function isNearSandbag(x, y) {
    for (const sb of SANDBAGS) {
      if (Math.abs(x - sb.x) < sb.w / 2 + 26 && Math.abs(y - sb.y) < sb.h / 2 + 26) return true;
    }
    return false;
  }

  function update(dt) {
    state.time += dt;
    if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - 18 * dt);
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) document.getElementById("banner").classList.add("hidden");
    }

    // Keyboard camera panning (WASD / Arrows)
    const panSpeed = 620 / state.cam.zoom;
    let panX = 0, panY = 0;
    if (keysDown.has("KeyW") || keysDown.has("ArrowUp")) panY -= 1;
    if (keysDown.has("KeyS") || keysDown.has("ArrowDown")) panY += 1;
    if (keysDown.has("KeyA") || keysDown.has("ArrowLeft")) panX -= 1;
    if (keysDown.has("KeyD") || keysDown.has("ArrowRight")) panX += 1;
    if (panX || panY) {
      const mag = Math.hypot(panX, panY);
      state.cam.x += (panX / mag) * panSpeed * dt;
      state.cam.y += (panY / mag) * panSpeed * dt;
    }

    const zk = Math.min(1, dt * 12);
    state.cam.zoom += (state.cam.zoomTarget - state.cam.zoom) * zk;
    if (Math.abs(state.cam.zoomTarget - state.cam.zoom) < 0.002) state.cam.zoom = state.cam.zoomTarget;
    clampCamera();

    if (state.mode !== "playing") return;

    const aliveEnemies = state.enemies.filter(e => e.alive);
    const aliveFriendlies = [
      ...state.vehicles.filter(v => v.alive),
      ...state.soldiers.filter(s => s.alive)
    ];

    // 1. Armor Squad Anchors
    for (const sq of state.armorSquads) {
      const mem = getArmorMembers(sq.id);
      if (!mem.length) continue;
      const d = dist(sq.x, sq.y, sq.targetX, sq.targetY);
      if (sq.mode === "move" && d > 8) {
        const ang = Math.atan2(sq.targetY - sq.y, sq.targetX - sq.x);
        sq.facing = ang;
        const spd = Math.min(...mem.map(v => VEHICLE_SPECS[v.vehicleType].speed));
        const step = Math.min(d, spd * dt);
        sq.x += Math.cos(ang) * step;
        sq.y += Math.sin(ang) * step;
      }
    }

    // 2. Infantry Squad Anchors
    for (const sq of state.infSquads) {
      const mem = getInfMembers(sq.id);
      if (!mem.length) continue;
      if (sq.mode === "escort" && sq.escortArmorId) {
        const arm = getArmorSquad(sq.escortArmorId);
        if (arm && getArmorMembers(arm.id).length) {
          const rx = -Math.sin(arm.facing), ry = Math.cos(arm.facing);
          const side = sq.escortSide || -1;
          sq.targetX = clamp(arm.x + rx * side * 165, 100, WORLD_W - 100);
          sq.targetY = clamp(arm.y + ry * side * 165, 100, WORLD_H - 100);
        }
      }
      const d = dist(sq.x, sq.y, sq.targetX, sq.targetY);
      if (sq.mode !== "hold" && d > 8) {
        const ang = Math.atan2(sq.targetY - sq.y, sq.targetX - sq.x);
        sq.facing = ang;
        const step = Math.min(d, 86 * dt);
        sq.x += Math.cos(ang) * step;
        sq.y += Math.sin(ang) * step;
      }
    }

    // 3. Friendly Vehicles
    for (const v of state.vehicles) {
      if (!v.alive) continue;
      const spec = VEHICLE_SPECS[v.vehicleType];
      const sq = getArmorSquad(v.squadId);
      if (v.recoil > 0) v.recoil = Math.max(0, v.recoil - 6 * dt);
      if (v.muzzleFlash > 0) v.muzzleFlash = Math.max(0, v.muzzleFlash - dt);
      if (v.reloadCd > 0) v.reloadCd -= dt;

      if (sq) {
        const mem = getArmorMembers(sq.id);
        const myIdx = mem.indexOf(v);
        const off = getArmorSlotOffset(Math.max(0, myIdx), mem.length, sq.formation, sq.facing);
        const gx = clamp(sq.x + off.dx, 70, WORLD_W - 70);
        const gy = clamp(sq.y + off.dy, 70, WORLD_H - 70);
        const d = dist(v.x, v.y, gx, gy);
        if (d > 7) {
          const wantAng = Math.atan2(gy - v.y, gx - v.x);
          const diff = angleDiff(v.hullAngle, wantAng);
          v.hullAngle += clamp(diff, -spec.turnRate * dt, spec.turnRate * dt);
          const moveSpd = spec.speed * (Math.abs(diff) > 1.2 ? 0.35 : 1.0);
          const step = Math.min(d, moveSpd * dt);
          v.x += Math.cos(v.hullAngle) * step;
          v.y += Math.sin(v.hullAngle) * step;
          v.treadDist += step;
        }
      }

      for (const o of state.vehicles) {
        if (!o.alive || o === v) continue;
        const dd = dist(v.x, v.y, o.x, o.y);
        if (dd > 0.1 && dd < 62) {
          const push = (62 - dd) * 2.0 * dt;
          v.x += ((v.x - o.x) / dd) * push;
          v.y += ((v.y - o.y) / dd) * push;
        }
      }

      const tgt = findNearestTarget(v.x, v.y, spec.range, aliveEnemies);
      if (tgt) {
        const wantT = Math.atan2(tgt.y - v.y, tgt.x - v.x);
        const td = angleDiff(v.turretAngle, wantT);
        v.turretAngle += clamp(td, -spec.turretTurn * dt, spec.turretTurn * dt);
        if (Math.abs(td) < 0.25 && v.reloadCd <= 0) {
          v.reloadCd = spec.reloadTime;
          v.recoil = 1;
          v.muzzleFlash = 0.11;
          const mx = v.x + Math.cos(v.turretAngle) * spec.muzzleDist;
          const my = v.y + spec.muzzleYOff + Math.sin(v.turretAngle) * (spec.muzzleDist * 0.78);
          if (v.vehicleType === "rocket_tank") {
            sfx.playRocket();
            for (let r = 0; r < 4; r++) {
              fireProjectile(v, tgt.x + (Math.random() - 0.5) * 38, tgt.y + (Math.random() - 0.5) * 38, {
                sx: mx, sy: my, speed: 340, dmg: 38, splashR: 48, color: "#fb923c", size: 4, smoke: true, ttl: 1.35
              });
            }
          } else if (v.vehicleType === "halftrack") {
            sfx.playRifle(0.85);
            fireProjectile(v, tgt.x, tgt.y, {
              sx: mx, sy: my, speed: 460, dmg: 18, pinDur: 0.7, color: "#fde047", size: 3, spread: 0.08
            });
          } else {
            sfx.playCannon();
            fireProjectile(v, tgt.x, tgt.y, {
              sx: mx, sy: my, speed: 420, dmg: 65, vsArmorMul: 1.35, splashR: 28, color: "#fef08a", size: 4.5, ttl: 1.15
            });
          }
        }
      } else {
        const td = angleDiff(v.turretAngle, v.hullAngle);
        v.turretAngle += clamp(td, -spec.turretTurn * 0.7 * dt, spec.turretTurn * 0.7 * dt);
      }
    }

    // 4. Friendly Soldiers
    for (const s of state.soldiers) {
      if (!s.alive) continue;
      const rm = ROLE_META[s.role] || ROLE_META.rifle;
      const rank = RANKS[s.rankId];
      if (s.muzzleFlash > 0) s.muzzleFlash = Math.max(0, s.muzzleFlash - dt);
      if (s.reloadCd > 0) s.reloadCd -= dt;
      if (s.healCd > 0) s.healCd -= dt;

      const sq = getInfSquad(s.squadId);
      let moving = false;
      if (sq) {
        const mem = getInfMembers(sq.id);
        const myIdx = mem.indexOf(s);
        const off = getInfantrySlotOffset(Math.max(0, myIdx), mem.length, sq.formation, sq.facing);
        const gx = clamp(sq.x + off.dx, 50, WORLD_W - 50);
        const gy = clamp(sq.y + off.dy, 50, WORLD_H - 50);
        const d = dist(s.x, s.y, gx, gy);
        if (d > 5) {
          moving = true;
          const ang = Math.atan2(gy - s.y, gx - s.x);
          const step = Math.min(d, rm.speed * 1.15 * dt);
          s.x += Math.cos(ang) * step;
          s.y += Math.sin(ang) * step;
          s.headingAngle = ang;
          s.walkPhase = (s.walkPhase + dt * 8.5) % 4;
        } else {
          s.walkPhase = 1;
        }
      }

      for (const o of state.soldiers) {
        if (!o.alive || o === s) continue;
        const dd = dist(s.x, s.y, o.x, o.y);
        if (dd > 0.1 && dd < 26) {
          const push = (26 - dd) * 3.5 * dt;
          s.x += ((s.x - o.x) / dd) * push;
          s.y += ((s.y - o.y) / dd) * push;
        }
      }

      s.inCover = isNearSandbag(s.x, s.y);

      if (s.role === "medic" && s.healCd <= 0) {
        let wounded = null, bestRatio = 0.94;
        for (const mate of state.soldiers) {
          if (!mate.alive || mate.squadId !== s.squadId) continue;
          if (dist(s.x, s.y, mate.x, mate.y) <= 130) {
            const ratio = mate.hp / mate.maxHp;
            if (ratio < bestRatio) { bestRatio = ratio; wounded = mate; }
          }
        }
        if (wounded) {
          wounded.hp = Math.min(wounded.maxHp, wounded.hp + 28);
          s.healCd = 2.4;
          sfx.playHeal();
          state.healPulses.push({ x: wounded.x, y: wounded.y, r: 6, maxR: 28, ttl: 0.45, maxTtl: 0.45, color: "#4ade80" });
          addFloatText(wounded.x, wounded.y - 42, "+28 HP", "#4ade80", 9);
          grantXp(s, 14);
        }
      }

      const tgt = findNearestTarget(s.x, s.y, rm.range, aliveEnemies);
      if (tgt) {
        if (!moving) s.headingAngle = Math.atan2(tgt.y - s.y, tgt.x - s.x);
        if (s.reloadCd <= 0) {
          const aura = getLeadershipAura(s);
          s.reloadCd = rm.baseReload / (rank.rof * aura.rof);
          s.muzzleFlash = 0.08;
          const dmg = rank.dmg * aura.dmg;
          if (s.role === "at") {
            sfx.playRocket();
            fireProjectile(s, tgt.x, tgt.y, {
              speed: 350, dmg: dmg * 1.4, vsArmorMul: 2.5, splashR: 24, color: "#fb923c", size: 4, smoke: true, ttl: 1.0
            });
          } else if (s.role === "mg") {
            sfx.playRifle(0.9);
            for (let b = 0; b < 3; b++) {
              fireProjectile(s, tgt.x, tgt.y, {
                speed: 450, dmg: dmg * 0.6, pinDur: 1.1, color: "#fbbf24", size: 2.5, spread: 0.14
              });
            }
          } else {
            sfx.playRifle(1.0 + (Math.random() - 0.5) * 0.14);
            fireProjectile(s, tgt.x, tgt.y, {
              speed: 460, dmg, color: "#fef08a", size: 2.5, spread: (1 - rank.acc) * 0.25
            });
          }
        }
      }
    }

    // 5. Defensive Bunkers
    for (const b of state.buildings) {
      if (!b.alive || b.type !== "bunker") continue;
      if (b.fireCd > 0) b.fireCd -= dt;
      const tgt = findNearestTarget(b.x, b.y, 280, aliveEnemies);
      if (tgt && b.fireCd <= 0) {
        b.fireCd = 0.45;
        sfx.playRifle(0.8);
        fireProjectile({ x: b.x, y: b.y - 12, team: "player", kind: "bunker" }, tgt.x, tgt.y, {
          sx: b.x, sy: b.y - 12, speed: 460, dmg: 16, color: "#93c5fd", size: 3, spread: 0.08
        });
      }
    }

    // 6. Player-Spawned Enemies
    for (const e of aliveEnemies) {
      if (e.muzzleFlash > 0) e.muzzleFlash = Math.max(0, e.muzzleFlash - dt);
      if (e.reloadCd > 0) e.reloadCd -= dt;
      if (e.recoil > 0) e.recoil = Math.max(0, e.recoil - 6 * dt);
      if (e.pinTimer > 0) e.pinTimer = Math.max(0, e.pinTimer - dt);

      const tgt = findNearestTarget(e.x, e.y, 2600, aliveFriendlies);
      if (e.kind === "vehicle") {
        const spec = VEHICLE_SPECS[e.vehicleType];
        if (tgt) {
          const d = dist(e.x, e.y, tgt.x, tgt.y);
          const ang = Math.atan2(tgt.y - e.y, tgt.x - e.x);
          const td = angleDiff(e.turretAngle, ang);
          e.turretAngle += clamp(td, -spec.turretTurn * dt, spec.turretTurn * dt);
          if (d > spec.range * 0.78) {
            const hd = angleDiff(e.hullAngle, ang);
            e.hullAngle += clamp(hd, -spec.turnRate * dt, spec.turnRate * dt);
            const step = spec.speed * 0.65 * dt;
            e.x = clamp(e.x + Math.cos(e.hullAngle) * step, 70, WORLD_W - 70);
            e.y = clamp(e.y + Math.sin(e.hullAngle) * step, 70, WORLD_H - 70);
            e.treadDist += step;
          }
          if (d <= spec.range && Math.abs(td) < 0.3 && e.reloadCd <= 0) {
            e.reloadCd = spec.reloadTime * 1.25;
            e.recoil = 1;
            e.muzzleFlash = 0.11;
            const mx = e.x + Math.cos(e.turretAngle) * spec.muzzleDist;
            const my = e.y + spec.muzzleYOff + Math.sin(e.turretAngle) * (spec.muzzleDist * 0.78);
            fireProjectile(e, tgt.x, tgt.y, {
              sx: mx, sy: my, speed: 370, dmg: e.vehicleType === "halftrack" ? 12 : 34,
              splashR: e.vehicleType === "rocket_tank" ? 36 : 16, color: "#f87171", size: 4, smoke: e.vehicleType === "rocket_tank"
            });
          }
        }
      } else {
        const rm = ROLE_META[e.role] || ROLE_META.rifle;
        if (tgt) {
          const d = dist(e.x, e.y, tgt.x, tgt.y);
          const ang = Math.atan2(tgt.y - e.y, tgt.x - e.x);
          e.headingAngle = ang;
          if (d > rm.range * 0.8 && e.pinTimer <= 0) {
            const step = e.speed * 0.78 * dt;
            e.x = clamp(e.x + Math.cos(ang) * step, 50, WORLD_W - 50);
            e.y = clamp(e.y + Math.sin(ang) * step, 50, WORLD_H - 50);
            e.walkPhase = (e.walkPhase + dt * 7.5) % 4;
          } else {
            e.walkPhase = 1;
          }
          if (d <= rm.range && e.reloadCd <= 0) {
            e.reloadCd = rm.baseReload * (e.pinTimer > 0 ? 1.8 : 1.25);
            e.muzzleFlash = 0.08;
            fireProjectile(e, tgt.x, tgt.y, {
              speed: 410, dmg: e.role === "at" ? 18 : 9, vsArmorMul: e.role === "at" ? 2.0 : 1,
              color: "#f87171", size: 2.8, spread: 0.14
            });
          }
        }
        for (const o of aliveEnemies) {
          if (o === e || o.kind !== "soldier") continue;
          const dd = dist(e.x, e.y, o.x, o.y);
          if (dd > 0.1 && dd < 26) {
            e.x += ((e.x - o.x) / dd) * (26 - dd) * 3 * dt;
            e.y += ((e.y - o.y) / dd) * (26 - dd) * 3 * dt;
          }
        }
      }
    }

    // 7. Projectiles & FX
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.ttl -= dt;
      if (p.smoke && Math.random() < 0.55) {
        state.smokePuffs.push({ x: p.x, y: p.y, r: 3, ttl: 0.35, maxTtl: 0.35 });
      }
      const targets = p.team === "player" ? aliveEnemies : aliveFriendlies;
      let hit = null;
      for (const t of targets) {
        if (!t.alive) continue;
        const rad = t.kind === "vehicle" ? 28 : 16;
        if (dist(p.x, p.y, t.x, t.y - 12) <= rad) { hit = t; break; }
      }
      if (hit || p.ttl <= 0) {
        if (hit) {
          if (p.splashR > 0) {
            state.explosions.push({ x: p.x, y: p.y, r: 6, maxR: p.splashR, ttl: 0.3, maxTtl: 0.3, color: "#fb923c" });
            for (const t of targets) {
              if (!t.alive) continue;
              if (dist(p.x, p.y, t.x, t.y) <= p.splashR + 14) {
                applyDamage(t, p.dmg, p.shooter, p.vsArmorMul);
              }
            }
          } else {
            applyDamage(hit, p.dmg, p.shooter, p.vsArmorMul);
            if (p.pinDur && hit.kind === "soldier") hit.pinTimer = Math.max(hit.pinTimer || 0, p.pinDur);
          }
        }
        state.projectiles.splice(i, 1);
      }
    }

    for (let i = state.explosions.length - 1; i >= 0; i--) {
      const ex = state.explosions[i];
      ex.ttl -= dt;
      ex.r = ex.maxR * (1 - ex.ttl / ex.maxTtl);
      if (ex.ttl <= 0) state.explosions.splice(i, 1);
    }
    for (let i = state.smokePuffs.length - 1; i >= 0; i--) {
      const sm = state.smokePuffs[i];
      sm.ttl -= dt;
      sm.r += 10 * dt;
      if (sm.ttl <= 0) state.smokePuffs.splice(i, 1);
    }
    for (let i = state.healPulses.length - 1; i >= 0; i--) {
      const hp = state.healPulses[i];
      hp.ttl -= dt;
      hp.r = hp.maxR * (1 - hp.ttl / hp.maxTtl);
      if (hp.ttl <= 0) state.healPulses.splice(i, 1);
    }
    for (let i = state.floatTexts.length - 1; i >= 0; i--) {
      const ft = state.floatTexts[i];
      ft.y -= 22 * dt;
      ft.ttl -= dt;
      if (ft.ttl <= 0) state.floatTexts.splice(i, 1);
    }
    for (let i = state.waypointFx.length - 1; i >= 0; i--) {
      state.waypointFx[i].ttl -= dt;
      if (state.waypointFx[i].ttl <= 0) state.waypointFx.splice(i, 1);
    }
  }

  // =========================================================================
  // CAMERA & COORDINATES
  // =========================================================================
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const miniCanvas = document.getElementById("minimap-canvas");
  const mctx = miniCanvas.getContext("2d");

  let zoomLayout = null;
  function defaultZoom() {
    const w = canvas.clientWidth || window.innerWidth;
    return w < 520 ? 0.62 : 0.82;
  }
  function setZoomTarget(z) {
    state.cam.zoomTarget = clamp(z, ZOOM_MIN, ZOOM_MAX);
  }
  function stepZoom(dir) {
    const base = state.cam.zoomTarget || state.cam.zoom;
    setZoomTarget(base * (dir > 0 ? 1.18 : 1 / 1.18));
  }
  function labelScale() {
    return clamp(0.92 / state.cam.zoom, 0.85, 1.85);
  }

  function clampCamera() {
    const viewW = (canvas.clientWidth || 390) / state.cam.zoom;
    const viewH = (canvas.clientHeight || 600) / state.cam.zoom;
    const halfW = Math.min(WORLD_W / 2, viewW / 2);
    const halfH = Math.min(WORLD_H / 2, viewH / 2);
    state.cam.x = clamp(state.cam.x, halfW, WORLD_W - halfW);
    state.cam.y = clamp(state.cam.y, halfH, WORLD_H - halfH);
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || (window.innerHeight - 160);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    const mw = miniCanvas.clientWidth || 108;
    const mh = miniCanvas.clientHeight || 81;
    miniCanvas.width = Math.round(mw * dpr);
    miniCanvas.height = Math.round(mh * dpr);
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mctx.imageSmoothingEnabled = false;

    const layout = w < 520 ? "phone" : "desktop";
    if (zoomLayout !== layout) {
      zoomLayout = layout;
      const z = defaultZoom();
      state.cam.zoom = z;
      state.cam.zoomTarget = z;
    }
    clampCamera();
  }

  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - rect.width / 2) / state.cam.zoom + state.cam.x,
      y: (sy - rect.height / 2) / state.cam.zoom + state.cam.y
    };
  }

  // =========================================================================
  // RENDERING — BIG MAP TERRAIN, BUILDINGS, UNITS & MINIMAP
  // =========================================================================
  function drawTerrain(viewW, viewH) {
    const minX = Math.max(0, Math.floor((state.cam.x - viewW / 2 / state.cam.zoom) / 64) * 64);
    const maxX = Math.min(WORLD_W, Math.ceil((state.cam.x + viewW / 2 / state.cam.zoom) / 64) * 64);
    const minY = Math.max(0, Math.floor((state.cam.y - viewH / 2 / state.cam.zoom) / 64) * 64);
    const maxY = Math.min(WORLD_H, Math.ceil((state.cam.y + viewH / 2 / state.cam.zoom) / 64) * 64);

    ctx.fillStyle = "#546b42";
    ctx.fillRect(minX, minY, maxX - minX, maxY - minY);

    ctx.fillStyle = "#4d633d";
    for (let y = minY; y < maxY; y += 64) {
      for (let x = minX; x < maxX; x += 64) {
        if (((x >> 6) + (y >> 6)) % 2 === 0) ctx.fillRect(x, y, 64, 64);
      }
    }

    // Secondary dirt trails connecting outposts
    ctx.strokeStyle = "#7a6849";
    ctx.lineWidth = 68;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(840, 720); ctx.lineTo(3000, 720);
    ctx.moveTo(840, 2160); ctx.lineTo(3000, 2160);
    ctx.moveTo(840, 720); ctx.lineTo(840, 2160);
    ctx.moveTo(3000, 720); ctx.lineTo(3000, 2160);
    ctx.stroke();

    ctx.strokeStyle = "#8a7654";
    ctx.lineWidth = 52;
    ctx.beginPath();
    ctx.moveTo(840, 720); ctx.lineTo(3000, 720);
    ctx.moveTo(840, 2160); ctx.lineTo(3000, 2160);
    ctx.moveTo(840, 720); ctx.lineTo(840, 2160);
    ctx.moveTo(3000, 720); ctx.lineTo(3000, 2160);
    ctx.stroke();

    // Main Crossroads Highway
    ctx.fillStyle = "#6e5d41";
    ctx.fillRect(1920 - 84, 0, 168, WORLD_H);
    ctx.fillRect(0, 1440 - 84, WORLD_W, 168);
    ctx.fillStyle = "#877554";
    ctx.fillRect(1920 - 70, 0, 140, WORLD_H);
    ctx.fillRect(0, 1440 - 70, WORLD_W, 140);
    ctx.fillStyle = "#7a694b";
    ctx.fillRect(1920 - 34, 0, 14, WORLD_H);
    ctx.fillRect(1920 + 20, 0, 14, WORLD_H);
    ctx.fillRect(0, 1440 - 34, WORLD_W, 14);
    ctx.fillRect(0, 1440 + 20, WORLD_W, 14);

    for (const op of OUTPOSTS) {
      ctx.fillStyle = "rgba(138, 120, 86, 0.32)";
      ctx.beginPath();
      ctx.ellipse(op.x, op.y, op.r, op.r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of PONDS) {
      ctx.fillStyle = "#4c4331";
      ctx.beginPath(); ctx.ellipse(p.x, p.y, p.rx + 8, p.ry + 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#2d5f78";
      ctx.beginPath(); ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#3b7c9c";
      ctx.beginPath(); ctx.ellipse(p.x - 10, p.y - 6, p.rx * 0.72, p.ry * 0.68, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(190, 230, 245, 0.25)";
      ctx.fillRect(p.x - 36, p.y - 12, 34, 4);
      ctx.fillRect(p.x + 6, p.y + 10, 26, 4);
    }

    for (const c of CRATERS) {
      ctx.fillStyle = "rgba(42, 33, 22, 0.55)";
      ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r, c.r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(25, 20, 14, 0.62)";
      ctx.beginPath(); ctx.ellipse(c.x, c.y + 2, c.r * 0.6, c.r * 0.36, 0, 0, Math.PI * 2); ctx.fill();
    }

    for (const sb of SANDBAGS) {
      ctx.fillStyle = "rgba(10, 14, 8, 0.35)";
      ctx.fillRect(sb.x - sb.w / 2 + 3, sb.y - sb.h / 2 + 5, sb.w, sb.h);
      ctx.fillStyle = "#050301";
      ctx.fillRect(sb.x - sb.w / 2 - 1, sb.y - sb.h / 2 - 1, sb.w + 2, sb.h + 2);
      ctx.fillStyle = "#cfbd72";
      ctx.fillRect(sb.x - sb.w / 2, sb.y - sb.h / 2, sb.w, sb.h);
      ctx.fillStyle = "#e6d899";
      ctx.fillRect(sb.x - sb.w / 2 + 2, sb.y - sb.h / 2 + 2, sb.w - 4, 4);
    }

    for (const cr of CRATES) {
      const s = cr.s;
      ctx.fillStyle = "#050301";
      ctx.fillRect(cr.x - s / 2 - 1, cr.y - s / 2 - 1, s + 2, s + 2);
      ctx.fillStyle = "#8a6838";
      ctx.fillRect(cr.x - s / 2, cr.y - s / 2, s, s);
      ctx.fillStyle = "#614524";
      ctx.fillRect(cr.x - s / 2 + 2, cr.y - 1, s - 4, 2);
      ctx.fillRect(cr.x - 1, cr.y - s / 2 + 2, 2, s - 4);
    }

    ctx.strokeStyle = "#26311d";
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, WORLD_W - 14, WORLD_H - 14);
    ctx.strokeStyle = "#9d8962";
    ctx.lineWidth = 4;
    ctx.strokeRect(16, 16, WORLD_W - 32, WORLD_H - 32);
  }

  function drawTree(t) {
    ctx.fillStyle = "rgba(8, 12, 6, 0.35)";
    ctx.beginPath(); ctx.ellipse(t.x + 4, t.y + 8, t.r * 1.05, t.r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#3f2e1d";
    ctx.fillRect(t.x - 4, t.y - 4, 8, 12);
    ctx.fillStyle = "#050301";
    ctx.beginPath(); ctx.arc(t.x, t.y - 12, t.r + 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#3a522a";
    ctx.beginPath(); ctx.arc(t.x, t.y - 12, t.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#527039";
    ctx.beginPath(); ctx.arc(t.x - 4, t.y - 16, t.r * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#708e4e";
    ctx.beginPath(); ctx.arc(t.x - 7, t.y - 19, t.r * 0.36, 0, Math.PI * 2); ctx.fill();
  }

  function drawBuilding(b) {
    const spec = BUILDING_SPECS[b.type];
    const im = ASSETS.buildings[b.type];
    if (!im) return;

    const isSelected = state.selectedBuildingId === b.id;

    ctx.fillStyle = "rgba(8, 12, 6, 0.42)";
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + 10, spec.radius * 1.05, spec.radius * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isSelected) {
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y + 6, spec.radius + 8, (spec.radius + 8) * 0.54, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (b.type === "barracks" || b.type === "factory") {
        ctx.save();
        ctx.strokeStyle = "rgba(250, 204, 21, 0.55)";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(b.x + spec.spawnOffX, b.y + spec.spawnOffY);
        ctx.lineTo(b.rallyX, b.rallyY);
        ctx.stroke();
        ctx.fillStyle = "#facc15";
        ctx.beginPath();
        ctx.arc(b.rallyX, b.rallyY, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.drawImage(im, Math.round(b.x - spec.anchorX), Math.round(b.y - spec.anchorY));

    const ls = labelScale();
    ctx.save();
    ctx.translate(b.x, b.y - spec.anchorY - 6);
    ctx.scale(ls, ls);
    const label = spec.label;
    const tw = Math.max(46, label.length * 6.5 + 10);
    ctx.fillStyle = "rgba(12, 16, 12, 0.90)";
    ctx.fillRect(-tw / 2, -13, tw, 13);
    ctx.strokeStyle = isSelected ? "#fef08a" : spec.color;
    ctx.lineWidth = isSelected ? 1.8 : 1.1;
    ctx.strokeRect(-tw / 2 + 0.5, -12.5, tw - 1, 12);
    ctx.fillStyle = isSelected ? "#fef08a" : spec.color;
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.fillText(label, 0, -3);
    ctx.restore();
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
    const isPlayer = v.team === "player";
    const spec = VEHICLE_SPECS[v.vehicleType];
    const asset = ASSETS.vehicles[v.vehicleType];
    if (!spec || !asset) return;

    const hullImg = isPlayer ? asset.friendlyHull : asset.enemyHull;
    const turImg = isPlayer ? asset.friendlyTurret : asset.enemyTurret;
    const hk = angleToHeading32(v.hullAngle);
    const tk = angleToHeading32(v.turretAngle);
    const phase = spec.treadRows > 1 ? (Math.floor(v.treadDist / 6) % spec.treadRows) : 0;

    ctx.fillStyle = "rgba(8, 12, 6, 0.42)";
    ctx.beginPath();
    ctx.ellipse(v.x, v.y + 8, spec.shadowRx, spec.shadowRy, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isPlayer) {
      const sq = getArmorSquad(v.squadId);
      const isSelected = state.selection === "all" || state.selection === v.squadId;
      ctx.strokeStyle = sq ? sq.color : "#a3e635";
      ctx.lineWidth = isSelected ? 2.2 : 1.2;
      ctx.beginPath();
      ctx.ellipse(v.x, v.y + 6, spec.ringRx, spec.ringRy, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const drawX = Math.round(v.x - spec.anchorX);
    const drawY = Math.round(v.y - spec.anchorY);
    ctx.drawImage(hullImg, hk * spec.hullW, phase * spec.hullH, spec.hullW, spec.hullH, drawX, drawY, spec.hullW, spec.hullH);

    const off = asset.turretOffsets[hk] || [0, -8];
    const recX = -Math.cos(v.turretAngle) * v.recoil * 3.2;
    const recY = -Math.sin(v.turretAngle) * v.recoil * 3.2;
    ctx.drawImage(turImg, tk * spec.turretW, 0, spec.turretW, spec.turretH, Math.round(drawX + off[0] + recX), Math.round(drawY + off[1] + recY), spec.turretW, spec.turretH);

    if (v.muzzleFlash > 0) {
      const mx = v.x + Math.cos(v.turretAngle) * spec.muzzleDist;
      const my = v.y + spec.muzzleYOff + Math.sin(v.turretAngle) * (spec.muzzleDist * 0.78);
      ctx.fillStyle = "#fef08a";
      ctx.beginPath(); ctx.arc(mx, my, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f97316";
      ctx.beginPath(); ctx.arc(mx, my, 4.5, 0, Math.PI * 2); ctx.fill();
    }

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
    ctx.fillStyle = isPlayer ? "#d9f99d" : "#fca5a5";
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
    const isPlayer = s.team === "player";
    const rm = ROLE_META[s.role] || ROLE_META.rifle;
    const asset = ASSETS.soldiers[s.role] || ASSETS.soldiers.rifle;
    const sheet = isPlayer ? asset.friendly : asset.enemy;
    if (!sheet) return;

    const sx = Math.round(s.x);
    const sy = Math.round(s.y);

    ctx.fillStyle = "rgba(8, 12, 6, 0.40)";
    ctx.beginPath(); ctx.ellipse(sx, sy + 6, 14, 6, 0, 0, Math.PI * 2); ctx.fill();

    if (isPlayer) {
      const sq = getInfSquad(s.squadId);
      const isSelected = state.selection === "all" || state.selection === s.squadId;
      ctx.strokeStyle = s.isLeader ? "#facc15" : (sq ? sq.color : "#3b9eff");
      ctx.lineWidth = isSelected ? 2 : 1.2;
      ctx.beginPath(); ctx.ellipse(sx, sy + 5, 16, 7.5, 0, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.strokeStyle = s.pinTimer > 0 ? "#fbbf24" : "rgba(239, 68, 68, 0.65)";
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(sx, sy + 5, 14, 6.5, 0, 0, Math.PI * 2); ctx.stroke();
    }

    const hk = angleToHeading16(s.headingAngle);
    const pose = Math.floor(s.walkPhase) % 4;
    ctx.drawImage(sheet, hk * rm.cw, pose * rm.ch, rm.cw, rm.ch, Math.round(sx - rm.ax), Math.round(sy - rm.ay), rm.cw, rm.ch);

    if (s.muzzleFlash > 0) {
      const fx = Math.round(sx + Math.cos(s.headingAngle) * 20);
      const fy = Math.round(sy - 19 + Math.sin(s.headingAngle) * 11);
      ctx.fillStyle = "#fef08a"; ctx.fillRect(fx - 4, fy - 4, 8, 8);
      ctx.fillStyle = "#f97316"; ctx.fillRect(fx - 2, fy - 2, 4, 4);
    }

    if (isPlayer) {
      const sq = getInfSquad(s.squadId);
      const rank = RANKS[s.rankId];
      const hasTag = rm.tag.length > 0;
      const pillW = hasTag ? 56 : 38;
      const pillH = 13;
      const ls = labelScale();
      ctx.save();
      ctx.translate(sx, sy - 60);
      ctx.scale(ls, ls);
      ctx.translate(-sx, -(sy - 60));
      const px = Math.round(sx - pillW / 2);
      const py = Math.round(sy - 60);

      ctx.fillStyle = "rgba(12, 17, 14, 0.90)";
      ctx.fillRect(px, py, pillW, pillH);
      ctx.strokeStyle = s.isLeader ? "#facc15" : (sq ? sq.color : "#3b9eff");
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, pillW - 1, pillH - 1);

      drawRankInsigniaPx(px + 2, py + 2, s.rankId);
      ctx.fillStyle = s.isLeader ? "#fef08a" : "#fde047";
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "left";
      ctx.fillText(rank.code, px + 12, py + 10);
      if (hasTag) {
        ctx.fillStyle = rm.color;
        ctx.fillText(rm.tag, px + 33, py + 10);
      }

      ctx.fillStyle = "#181f18";
      ctx.fillRect(px, py + pillH + 1, pillW, 3);
      const hpRatio = clamp(s.hp / s.maxHp, 0, 1);
      ctx.fillStyle = hpRatio > 0.5 ? "#4ade80" : hpRatio > 0.25 ? "#facc15" : "#ef4444";
      ctx.fillRect(px, py + pillH + 1, Math.round(pillW * hpRatio), 3);
      ctx.restore();
    } else {
      const bw = 26;
      const lsE = labelScale();
      ctx.save();
      ctx.translate(sx, sy - 50);
      ctx.scale(lsE, lsE);
      ctx.translate(-sx, -(sy - 50));
      const bx = Math.round(sx - bw / 2);
      const by = Math.round(sy - 50);
      ctx.fillStyle = "rgba(15, 10, 10, 0.85)";
      ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(bx, by, Math.round(bw * clamp(s.hp / s.maxHp, 0, 1)), 3);
      ctx.restore();
    }
  }

  function drawSquadOverlays() {
    const ls = labelScale();

    for (const sq of state.infSquads) {
      const mem = getInfMembers(sq.id);
      if (!mem.length) continue;
      const isSelected = state.selection === "all" || state.selection === sq.id;
      const cx = mem.reduce((a, m) => a + m.x, 0) / mem.length;
      const cy = mem.reduce((a, m) => a + m.y, 0) / mem.length;
      const topY = Math.min(...mem.map(m => m.y)) - 76;

      if (mem.length >= 2) {
        let rad = 36;
        for (const m of mem) rad = Math.max(rad, dist(cx, cy, m.x, m.y) + 20);
        ctx.save();
        ctx.strokeStyle = sq.color;
        ctx.globalAlpha = isSelected ? 0.36 : 0.16;
        ctx.lineWidth = isSelected ? 2 : 1.2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.ellipse(cx, cy + 4, rad, rad * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (sq.mode === "move" && dist(sq.x, sq.y, sq.targetX, sq.targetY) > 16) {
        ctx.save();
        ctx.strokeStyle = sq.color;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(sq.targetX, sq.targetY); ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(cx, topY);
      ctx.scale(ls, ls);
      const label = sq.name + " (" + mem.length + "/" + MAX_INF_SIZE + ")";
      const tw = Math.max(66, label.length * 6.1 + 10);
      ctx.fillStyle = "rgba(8, 12, 8, 0.92)";
      ctx.fillRect(-tw / 2 - 1, -15, tw + 2, 15);
      ctx.fillStyle = sq.dark;
      ctx.fillRect(-tw / 2, -14, tw, 13);
      ctx.strokeStyle = isSelected ? "#fef08a" : sq.color;
      ctx.lineWidth = state.selection === sq.id ? 2 : 1.2;
      ctx.strokeRect(-tw / 2 + 0.5, -13.5, tw - 1, 12);
      ctx.fillStyle = sq.light;
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillText(label, 0, -4);
      ctx.restore();
    }

    for (const sq of state.armorSquads) {
      const mem = getArmorMembers(sq.id);
      if (!mem.length) continue;
      const isSelected = state.selection === "all" || state.selection === sq.id;
      const cx = mem.reduce((a, m) => a + m.x, 0) / mem.length;
      const cy = mem.reduce((a, m) => a + m.y, 0) / mem.length;
      const topY = Math.min(...mem.map(m => m.y)) - 72;

      if (sq.mode === "move" && dist(sq.x, sq.y, sq.targetX, sq.targetY) > 16) {
        ctx.save();
        ctx.strokeStyle = sq.color;
        ctx.globalAlpha = 0.48;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([8, 5]);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(sq.targetX, sq.targetY); ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(cx, topY);
      ctx.scale(ls, ls);
      const label = sq.name + " (" + mem.length + "/" + MAX_ARMOR_SIZE + ")";
      const tw = Math.max(72, label.length * 6.1 + 10);
      ctx.fillStyle = "rgba(8, 12, 8, 0.92)";
      ctx.fillRect(-tw / 2 - 1, -15, tw + 2, 15);
      ctx.fillStyle = sq.dark;
      ctx.fillRect(-tw / 2, -14, tw, 13);
      ctx.strokeStyle = isSelected ? "#fef08a" : sq.color;
      ctx.lineWidth = state.selection === sq.id ? 2 : 1.2;
      ctx.strokeRect(-tw / 2 + 0.5, -13.5, tw - 1, 12);
      ctx.fillStyle = sq.light;
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillText(label, 0, -4);
      ctx.restore();
    }

    const foeGroups = new Map();
    for (const e of state.enemies) {
      if (!e.alive || e.kind !== "soldier") continue;
      if (!foeGroups.has(e.squadId)) foeGroups.set(e.squadId, []);
      foeGroups.get(e.squadId).push(e);
    }
    for (const [sid, members] of foeGroups) {
      const cx = members.reduce((a, o) => a + o.x, 0) / members.length;
      const topY = Math.min(...members.map(o => o.y)) - 62;
      ctx.save();
      ctx.translate(cx, topY);
      ctx.scale(ls, ls);
      const label = "FOE " + sid + " (" + members.length + ")";
      const tw = Math.max(54, label.length * 6 + 8);
      ctx.fillStyle = "#5a1d1d";
      ctx.fillRect(-tw / 2, -13, tw, 13);
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-tw / 2 + 0.5, -12.5, tw - 1, 12);
      ctx.fillStyle = "#fecaca";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.fillText(label, 0, -3);
      ctx.restore();
    }
  }

  function drawPlacementGhost() {
    if (!state.hoverWorld.active) return;
    const { x, y } = state.hoverWorld;

    if (state.toolMode === "build") {
      const spec = BUILDING_SPECS[state.buildType];
      const im = ASSETS.buildings[state.buildType];
      if (!spec || !im) return;
      const ok = canPlaceBuilding(state.buildType, x, y);
      ctx.save();
      ctx.globalAlpha = 0.68;
      ctx.drawImage(im, Math.round(x - spec.anchorX), Math.round(y - spec.anchorY));
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = ok ? "#4ade80" : "#ef4444";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y + 6, spec.radius + 6, (spec.radius + 6) * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (state.toolMode === "foe") {
      ctx.save();
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(x, y, 42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 14, y); ctx.lineTo(x + 14, y);
      ctx.moveTo(x, y - 14); ctx.lineTo(x, y + 14);
      ctx.stroke();
      ctx.restore();
    }
  }

  function renderMinimap() {
    const mw = miniCanvas.clientWidth || 108;
    const mh = miniCanvas.clientHeight || 81;
    const sx = mw / WORLD_W;
    const sy = mh / WORLD_H;

    mctx.fillStyle = "#3f5332";
    mctx.fillRect(0, 0, mw, mh);

    mctx.strokeStyle = "#7a6849";
    mctx.lineWidth = 2;
    mctx.strokeRect(840 * sx, 720 * sy, (3000 - 840) * sx, (2160 - 720) * sy);
    mctx.fillStyle = "#8d7a58";
    mctx.fillRect(1920 * sx - 2, 0, 4, mh);
    mctx.fillRect(0, 1440 * sy - 2, mw, 4);

    mctx.fillStyle = "#337596";
    for (const p of PONDS) {
      mctx.beginPath();
      mctx.ellipse(p.x * sx, p.y * sy, Math.max(2, p.rx * sx), Math.max(2, p.ry * sy), 0, 0, Math.PI * 2);
      mctx.fill();
    }

    for (const b of state.buildings) {
      if (!b.alive) continue;
      mctx.fillStyle = b.type === "hq" ? "#fde047" : "#4ade80";
      mctx.fillRect(b.x * sx - 2.5, b.y * sy - 2.5, 5, 5);
    }

    for (const s of state.soldiers) {
      if (!s.alive) continue;
      const sq = getInfSquad(s.squadId);
      mctx.fillStyle = sq ? sq.color : "#3b9eff";
      mctx.fillRect(s.x * sx - 1.5, s.y * sy - 1.5, 3, 3);
    }

    for (const v of state.vehicles) {
      if (!v.alive) continue;
      mctx.fillStyle = "#d9f99d";
      mctx.fillRect(v.x * sx - 2, v.y * sy - 2, 4, 4);
    }

    mctx.fillStyle = "#ef4444";
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const sz = e.kind === "vehicle" ? 4 : 3;
      mctx.fillRect(e.x * sx - sz / 2, e.y * sy - sz / 2, sz, sz);
    }

    const viewW = (canvas.clientWidth || 390) / state.cam.zoom;
    const viewH = (canvas.clientHeight || 600) / state.cam.zoom;
    const vx = (state.cam.x - viewW / 2) * sx;
    const vy = (state.cam.y - viewH / 2) * sy;
    mctx.strokeStyle = "#fef08a";
    mctx.lineWidth = 1.5;
    mctx.strokeRect(vx, vy, viewW * sx, viewH * sy);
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

    drawTerrain(viewW, viewH);

    for (const w of state.waypointFx) {
      const p = w.ttl / w.maxTtl;
      ctx.save();
      ctx.globalAlpha = clamp(p * 1.2, 0, 1);
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(w.x, w.y, 12 + (1 - p) * 24, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = w.color;
      for (const sl of w.slots) {
        ctx.beginPath(); ctx.arc(sl.x, sl.y, 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    for (const hp of state.healPulses) {
      ctx.save();
      ctx.globalAlpha = clamp(hp.ttl / hp.maxTtl, 0, 1);
      ctx.strokeStyle = hp.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(hp.x, hp.y - 6, hp.r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    const drawList = [];
    for (const b of state.buildings) if (b.alive) drawList.push({ y: b.y, fn: () => drawBuilding(b) });
    for (const t of TREES) drawList.push({ y: t.y, fn: () => drawTree(t) });
    for (const v of state.vehicles) if (v.alive) drawList.push({ y: v.y, fn: () => drawVehicleEntity(v) });
    for (const s of state.soldiers) if (s.alive) drawList.push({ y: s.y, fn: () => drawSoldierEntity(s) });
    for (const e of state.enemies) {
      if (!e.alive) continue;
      drawList.push({ y: e.y, fn: () => e.kind === "vehicle" ? drawVehicleEntity(e) : drawSoldierEntity(e) });
    }
    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.fn();

    drawSquadOverlays();
    drawPlacementGhost();

    for (const sm of state.smokePuffs) {
      ctx.fillStyle = "rgba(210, 210, 198, " + ((sm.ttl / sm.maxTtl) * 0.5) + ")";
      ctx.beginPath(); ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2); ctx.fill();
    }

    for (const p of state.projectiles) {
      ctx.fillStyle = "#050301";
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size + 1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }

    for (const ex of state.explosions) {
      const a = clamp(ex.ttl / ex.maxTtl, 0, 1);
      ctx.fillStyle = ex.color;
      ctx.globalAlpha = a * 0.85;
      ctx.beginPath(); ctx.arc(ex.x, ex.y, ex.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fef9c3";
      ctx.beginPath(); ctx.arc(ex.x, ex.y, ex.r * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }

    const ls = labelScale();
    for (const ft of state.floatTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(ft.ttl / ft.maxTtl, 0, 1);
      ctx.translate(ft.x, ft.y);
      ctx.scale(ls, ls);
      ctx.font = "bold " + ft.size + "px monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#050301";
      ctx.fillText(ft.text, 1, 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
    renderMinimap();
  }

  // =========================================================================
  // UI: HUD, CONTEXTUAL DRAWER & SCROLLABLE SQUAD DOCK
  // =========================================================================
  function updateHud() {
    const bCount = state.buildings.filter(b => b.alive).length;
    const uCount = state.soldiers.filter(s => s.alive).length + state.vehicles.filter(v => v.alive).length;
    const fCount = state.enemies.filter(e => e.alive).length;

    document.getElementById("hud-bldg").textContent = "BLDG: " + bCount;
    document.getElementById("hud-units").textContent = "UNITS: " + uCount;
    const foeEl = document.getElementById("hud-foes");
    foeEl.textContent = "FOES: " + fCount;
    foeEl.classList.toggle("active", fCount > 0);
  }

  function updateModePill() {
    const pill = document.getElementById("mode-pill");
    document.getElementById("btn-mode-build").classList.toggle("active", state.toolMode === "build");
    document.getElementById("btn-mode-foe").classList.toggle("active", state.toolMode === "foe");

    if (state.toolMode === "build") {
      pill.textContent = "BUILD: TAP MAP TO PLACE " + BUILDING_SPECS[state.buildType].label;
      pill.classList.remove("hidden", "foe-mode");
    } else if (state.toolMode === "foe") {
      const labels = {
        squad4: "FOE SQUAD (4)", squad9: "FOE SQUAD (9)",
        tank: "FOE TANK 1C", tank3: "FOE 3 TANKS",
        halftrack: "FOE HALF-TRACK", rocket_tank: "FOE ROCKET"
      };
      pill.textContent = "SPAWN FOE: TAP MAP TO DROP " + (labels[state.foeType] || "FOE");
      pill.classList.remove("hidden");
      pill.classList.add("foe-mode");
    } else {
      pill.classList.add("hidden");
    }
  }

  function updateContextDrawer() {
    const bar = document.getElementById("context-bar");
    const title = document.getElementById("context-title");
    const sub = document.getElementById("context-sub");
    const btns = document.getElementById("context-buttons");
    btns.innerHTML = "";
    bar.classList.remove("foe-drawer");

    if (state.toolMode === "build") {
      bar.classList.remove("hidden");
      title.textContent = "BUILD STRUCTURE";
      sub.textContent = "Pick & tap open ground";
      const items = [
        { type: "barracks", label: "BARRACKS", cls: "ctx-accent" },
        { type: "factory",  label: "FACTORY",  cls: "ctx-armor" },
        { type: "hq",       label: "HQ",       cls: "" },
        { type: "bunker",   label: "BUNKER",   cls: "" }
      ];
      for (const it of items) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ctx-btn " + it.cls + (state.buildType === it.type ? " active" : "");
        b.dataset.buildType = it.type;
        b.textContent = it.label;
        b.addEventListener("click", () => {
          state.buildType = it.type;
          sfx.playClick(460);
          updateContextDrawer();
          updateModePill();
        });
        btns.appendChild(b);
      }
      updateModePill();
      return;
    }

    if (state.toolMode === "foe") {
      bar.classList.remove("hidden");
      bar.classList.add("foe-drawer");
      title.textContent = "SPAWN FOES";
      sub.textContent = "Pick & tap map to drop";
      const items = [
        { type: "squad4",      label: "SQUAD (4)" },
        { type: "squad9",      label: "SQUAD (9)" },
        { type: "tank",        label: "TANK 1C" },
        { type: "tank3",       label: "3 TANKS" },
        { type: "halftrack",   label: "HALF-TRACK" },
        { type: "rocket_tank", label: "ROCKET" }
      ];
      for (const it of items) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ctx-btn ctx-foe" + (state.foeType === it.type ? " active" : "");
        b.dataset.foeType = it.type;
        b.textContent = it.label;
        b.addEventListener("click", () => {
          state.foeType = it.type;
          sfx.playClick(300);
          updateContextDrawer();
          updateModePill();
        });
        btns.appendChild(b);
      }
      const clr = document.createElement("button");
      clr.type = "button";
      clr.id = "btn-clear-foes";
      clr.className = "ctx-btn ctx-danger";
      clr.textContent = "CLEAR FOES";
      clr.addEventListener("click", clearAllFoes);
      btns.appendChild(clr);
      updateModePill();
      return;
    }

    const bldg = state.buildings.find(b => b.alive && b.id === state.selectedBuildingId);
    if (bldg) {
      bar.classList.remove("hidden");
      const spec = BUILDING_SPECS[bldg.type];
      title.textContent = spec.title;

      if (bldg.type === "barracks") {
        const activeSq = getInfSquad(state.selection) || getInfSquad(state.activeInfSquadId);
        const cnt = activeSq ? getInfMembers(activeSq.id).length : 0;
        sub.textContent = activeSq ? ("→ " + activeSq.name + " (" + cnt + "/9)") : "Spawns into Infantry Squad";
        const spawns = [
          { role: "rifle", label: "+RIFLE" },
          { role: "mg",    label: "+MG" },
          { role: "at",    label: "+BAZOOKA" },
          { role: "medic", label: "+MEDIC" }
        ];
        for (const sp of spawns) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "ctx-btn";
          b.dataset.spawnRole = sp.role;
          b.textContent = sp.label;
          b.addEventListener("click", () => spawnSoldierFromBuilding(bldg, sp.role));
          btns.appendChild(b);
        }
        const fullBtn = document.createElement("button");
        fullBtn.type = "button";
        fullBtn.id = "btn-spawn-full9";
        fullBtn.className = "ctx-btn ctx-accent";
        fullBtn.textContent = "+FULL SQUAD (9)";
        fullBtn.addEventListener("click", () => spawnFullInfSquadFromBuilding(bldg));
        btns.appendChild(fullBtn);
      } else if (bldg.type === "factory") {
        const activeSq = getArmorSquad(state.selection) || getArmorSquad(state.activeArmorSquadId);
        const cnt = activeSq ? getArmorMembers(activeSq.id).length : 0;
        sub.textContent = activeSq ? ("→ " + activeSq.name + " (" + cnt + "/3)") : "Spawns into Armor Squad";
        const spawns = [
          { vType: "tank",        label: "+TANK 1C" },
          { vType: "halftrack",   label: "+HALF-TRACK" },
          { vType: "rocket_tank", label: "+ROCKET TANK" }
        ];
        for (const sp of spawns) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "ctx-btn";
          b.dataset.spawnVehicle = sp.vType;
          b.textContent = sp.label;
          b.addEventListener("click", () => spawnVehicleFromBuilding(bldg, sp.vType));
          btns.appendChild(b);
        }
        const full3 = document.createElement("button");
        full3.type = "button";
        full3.id = "btn-spawn-full3";
        full3.className = "ctx-btn ctx-armor";
        full3.textContent = "+3 TANKS";
        full3.addEventListener("click", () => spawnThreeTanksFromBuilding(bldg));
        btns.appendChild(full3);
      } else if (bldg.type === "hq") {
        sub.textContent = "Base Command Center";
        const mkB = (label, bType, cls) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "ctx-btn " + cls;
          b.textContent = label;
          b.addEventListener("click", () => {
            state.selectedBuildingId = null;
            state.toolMode = "build";
            state.buildType = bType;
            updateContextDrawer();
          });
          btns.appendChild(b);
        };
        mkB("BUILD BARRACKS", "barracks", "ctx-accent");
        mkB("BUILD FACTORY", "factory", "ctx-armor");
        mkB("BUILD BUNKER", "bunker", "");
      } else {
        sub.textContent = "Auto-fires MG at nearby foes";
      }
      updateModePill();
      return;
    }

    bar.classList.add("hidden");
    updateModePill();
  }

  function rebuildSquadDock() {
    const row = document.getElementById("squads-row");
    row.innerHTML = "";

    const totalInf = state.soldiers.filter(s => s.alive).length;
    const totalArm = state.vehicles.filter(v => v.alive).length;

    const allCard = document.createElement("button");
    allCard.type = "button";
    allCard.className = "squad-card" + (state.selection === "all" ? " selected" : "");
    allCard.dataset.select = "all";
    allCard.innerHTML =
      '<div class="sc-head"><span class="sc-title"><span class="dot" style="background:#facc15"></span>ALL</span></div>' +
      '<div class="sc-sub">' + totalArm + 'A • ' + totalInf + 'T</div>';
    allCard.addEventListener("click", () => {
      state.selection = "all";
      sfx.playClick(420);
      rebuildSquadDock();
    });
    row.appendChild(allCard);

    for (const sq of state.armorSquads) {
      const mem = getArmorMembers(sq.id);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "squad-card" + (state.selection === sq.id ? " selected" : "");
      card.dataset.select = sq.id;
      const tags = mem.map(v => VEHICLE_SPECS[v.vehicleType].tag).join(" ") || "EMPTY";
      const pips = mem.map(v => '<div class="mini-pip armor-pip"><span style="width:' + Math.round(v.hp / v.maxHp * 100) + '%"></span></div>').join("");
      card.innerHTML =
        '<div class="sc-head"><span class="sc-title"><span class="dot" style="background:' + sq.color + '"></span>' + sq.name + '</span>' +
        '<span class="sc-count">' + mem.length + '/' + MAX_ARMOR_SIZE + '</span></div>' +
        '<div class="sc-sub">' + tags + '</div>' +
        (pips ? '<div class="sc-bars">' + pips + '</div>' : '');
      card.addEventListener("click", () => {
        const wasSel = state.selection === sq.id;
        state.selection = sq.id;
        state.activeArmorSquadId = sq.id;
        if (wasSel && mem.length) {
          state.cam.x = sq.x; state.cam.y = sq.y; clampCamera();
        }
        sfx.playClick(450);
        rebuildSquadDock();
        updateContextDrawer();
      });
      row.appendChild(card);
    }

    for (const sq of state.infSquads) {
      const mem = getInfMembers(sq.id);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "squad-card" + (state.selection === sq.id ? " selected" : "");
      card.dataset.select = sq.id;
      const topRank = mem.length ? RANKS[Math.max(...mem.map(m => m.rankId))].code : "EMPTY";
      const pips = mem.map(m => '<div class="mini-pip"><span style="width:' + Math.round(m.hp / m.maxHp * 100) + '%"></span></div>').join("");
      card.innerHTML =
        '<div class="sc-head"><span class="sc-title"><span class="dot" style="background:' + sq.color + '"></span>' + sq.name + '</span>' +
        '<span class="sc-count">' + mem.length + '/' + MAX_INF_SIZE + '</span></div>' +
        '<div class="sc-sub">' + (mem.length ? ("LEAD " + topRank) : "READY") + '</div>' +
        (pips ? '<div class="sc-bars">' + pips + '</div>' : '');
      card.addEventListener("click", () => {
        const wasSel = state.selection === sq.id;
        state.selection = sq.id;
        state.activeInfSquadId = sq.id;
        if (wasSel && mem.length) {
          state.cam.x = sq.x; state.cam.y = sq.y; clampCamera();
        }
        sfx.playClick(480);
        rebuildSquadDock();
        updateContextDrawer();
      });
      row.appendChild(card);
    }

    const addInf = document.createElement("button");
    addInf.type = "button";
    addInf.id = "btn-add-inf";
    addInf.className = "squad-card card-add";
    addInf.textContent = "+INF SQUAD";
    addInf.addEventListener("click", () => {
      const sq = createInfSquad(state.cam.x, state.cam.y, true);
      showBanner("CREATED " + sq.name + " (0/9)", 1.3);
      sfx.playClick(560);
      updateContextDrawer();
    });
    row.appendChild(addInf);

    const addArm = document.createElement("button");
    addArm.type = "button";
    addArm.id = "btn-add-armor";
    addArm.className = "squad-card card-add";
    addArm.textContent = "+ARMOR SQUAD";
    addArm.addEventListener("click", () => {
      const sq = createArmorSquad(state.cam.x, state.cam.y, true);
      showBanner("CREATED " + sq.name + " (0/3)", 1.3);
      sfx.playClick(560);
      updateContextDrawer();
    });
    row.appendChild(addArm);
  }

  // =========================================================================
  // INPUT: MAP TAP, PANNING, PINCH ZOOM & MINIMAP
  // =========================================================================
  function handleMapTap(wx, wy) {
    if (state.mode !== "playing") return;

    if (state.toolMode === "build") {
      placeBuilding(state.buildType, wx, wy);
      return;
    }

    if (state.toolMode === "foe") {
      spawnEnemyAt(state.foeType, wx, wy);
      return;
    }

    for (const b of state.buildings) {
      if (!b.alive) continue;
      const spec = BUILDING_SPECS[b.type];
      if (dist(wx, wy, b.x, b.y - 12) <= spec.radius + 10) {
        state.selectedBuildingId = b.id;
        sfx.playClick(500);
        updateContextDrawer();
        return;
      }
    }

    const clickedEnemy = state.enemies.find(e => e.alive && dist(wx, wy, e.x, e.y) <= 34);
    if (clickedEnemy) {
      issueMoveOrder(clickedEnemy.x, clickedEnemy.y);
      addWaypointFx(clickedEnemy.x, clickedEnemy.y, "#f87171", [], true);
      return;
    }

    if (state.selectedBuildingId) {
      state.selectedBuildingId = null;
      updateContextDrawer();
    }

    issueMoveOrder(wx, wy);
  }

  const activePointers = new Map();
  let pinchStartDist = 0;
  let pinchStartZoom = 1;
  let wasPinching = false;
  let dragInfo = null;
  const keysDown = new Set();

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointerdown", (e) => {
    if (state.mode !== "playing") return;
    canvas.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      pinchStartZoom = state.cam.zoom;
      wasPinching = true;
      dragInfo = null;
      return;
    }

    const isPanBtn = e.button === 1 || e.button === 2 || keysDown.has("Space");
    dragInfo = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      isPanBtn
    };
  });

  canvas.addEventListener("pointermove", (e) => {
    const w = screenToWorld(e.clientX, e.clientY);
    state.hoverWorld = { x: w.x, y: w.y, active: true };

    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const z = clamp(pinchStartZoom * (curDist / pinchStartDist), ZOOM_MIN, ZOOM_MAX);
      state.cam.zoom = z;
      state.cam.zoomTarget = z;
      clampCamera();
      return;
    }

    if (dragInfo && dragInfo.id === e.pointerId) {
      const totalMove = Math.hypot(e.clientX - dragInfo.startX, e.clientY - dragInfo.startY);
      if (totalMove > 10 || dragInfo.isPanBtn) {
        dragInfo.moved = true;
        const dx = e.clientX - dragInfo.lastX;
        const dy = e.clientY - dragInfo.lastY;
        state.cam.x -= dx / state.cam.zoom;
        state.cam.y -= dy / state.cam.zoom;
        clampCamera();
      }
      dragInfo.lastX = e.clientX;
      dragInfo.lastY = e.clientY;
    }
  });

  function onPointerEnd(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2 && wasPinching) {
      if (activePointers.size === 0) wasPinching = false;
      dragInfo = null;
      return;
    }
    if (dragInfo && dragInfo.id === e.pointerId) {
      if (!dragInfo.moved && !dragInfo.isPanBtn) {
        const w = screenToWorld(e.clientX, e.clientY);
        handleMapTap(w.x, w.y);
      }
      dragInfo = null;
    }
  }
  canvas.addEventListener("pointerup", onPointerEnd);
  canvas.addEventListener("pointercancel", onPointerEnd);
  canvas.addEventListener("pointerleave", () => { state.hoverWorld.active = false; });

  canvas.addEventListener("wheel", (e) => {
    if (state.mode !== "playing") return;
    e.preventDefault();
    stepZoom(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });

  let miniDragging = false;
  function panFromMinimap(clientX, clientY) {
    const rect = miniCanvas.getBoundingClientRect();
    const nx = clamp((clientX - rect.left) / rect.width, 0, 1);
    const ny = clamp((clientY - rect.top) / rect.height, 0, 1);
    state.cam.x = nx * WORLD_W;
    state.cam.y = ny * WORLD_H;
    clampCamera();
  }
  miniCanvas.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    miniCanvas.setPointerCapture(e.pointerId);
    miniDragging = true;
    panFromMinimap(e.clientX, e.clientY);
  });
  miniCanvas.addEventListener("pointermove", (e) => {
    if (!miniDragging) return;
    e.stopPropagation();
    panFromMinimap(e.clientX, e.clientY);
  });
  miniCanvas.addEventListener("pointerup", () => { miniDragging = false; });
  miniCanvas.addEventListener("pointercancel", () => { miniDragging = false; });

  window.addEventListener("keydown", (e) => {
    keysDown.add(e.code);
    if (state.mode !== "playing") return;
    if (e.key === "+" || e.key === "=") stepZoom(1);
    else if (e.key === "-" || e.key === "_") stepZoom(-1);
    else if (e.key === "Escape") {
      state.toolMode = "command";
      state.selectedBuildingId = null;
      updateContextDrawer();
    }
  });
  window.addEventListener("keyup", (e) => { keysDown.delete(e.code); });

  // =========================================================================
  // BUTTON WIRING & BOOT
  // =========================================================================
  function startNewSandbox() {
    state.mode = "playing";
    state.buildings = [];
    state.infSquads = [];
    state.armorSquads = [];
    state.soldiers = [];
    state.vehicles = [];
    state.enemies = [];
    state.projectiles = [];
    state.explosions = [];
    state.healPulses = [];
    state.floatTexts = [];
    state.waypointFx = [];
    state.smokePuffs = [];
    state.toolMode = "command";
    state.selectedBuildingId = null;

    placeBuilding("hq", 1920, 1340, true);
    createInfSquad(1920, 1520, false);
    createArmorSquad(1920, 1600, false);
    state.selection = "all";

    state.cam.x = 1920;
    state.cam.y = 1440;
    const z = defaultZoom();
    state.cam.zoom = z;
    state.cam.zoomTarget = z;
    clampCamera();

    document.getElementById("overlay-start").classList.add("hidden");
    rebuildSquadDock();
    updateHud();
    updateContextDrawer();
    showBanner("BASE READY — TAP BUILD TO PLACE BARRACKS & FACTORY", 2.8);
  }

  document.getElementById("btn-start").addEventListener("click", () => {
    sfx.ensure();
    startNewSandbox();
  });

  document.getElementById("btn-zoom-in").addEventListener("click", () => stepZoom(1));
  document.getElementById("btn-zoom-out").addEventListener("click", () => stepZoom(-1));
  document.getElementById("btn-sfx").addEventListener("click", () => {
    sfx.enabled = !sfx.enabled;
    document.getElementById("btn-sfx").textContent = sfx.enabled ? "SFX ON" : "SFX OFF";
  });

  document.getElementById("btn-mode-build").addEventListener("click", () => {
    state.selectedBuildingId = null;
    state.toolMode = state.toolMode === "build" ? "command" : "build";
    sfx.playClick(460);
    updateContextDrawer();
  });

  document.getElementById("btn-mode-foe").addEventListener("click", () => {
    state.selectedBuildingId = null;
    state.toolMode = state.toolMode === "foe" ? "command" : "foe";
    sfx.playClick(300);
    updateContextDrawer();
  });

  document.getElementById("btn-context-close").addEventListener("click", () => {
    state.toolMode = "command";
    state.selectedBuildingId = null;
    updateContextDrawer();
  });

  document.getElementById("btn-formation").addEventListener("click", cycleFormation);
  document.getElementById("btn-ord-hold").addEventListener("click", orderHold);
  document.getElementById("btn-ord-escort").addEventListener("click", orderEscort);

  window.addEventListener("resize", resizeCanvas);

  let lastTs = 0;
  function loop(ts) {
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    update(dt);
    if (ASSETS.ready) render();
    requestAnimationFrame(loop);
  }

  resizeCanvas();
  loadAllAssets().then(() => {
    requestAnimationFrame(loop);
  }).catch((err) => {
    console.error(err);
  });
})();
