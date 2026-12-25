(() => {
  "use strict";

  // =========================================================================
  // CONSTANTS & RANK DEFINITIONS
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

  const REINFORCE_COST = 50;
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
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
    }
    playCannon() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      // Low thump
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.24);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);
      // Noise burst
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.16), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.14, now);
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
      g.gain.setValueAtTime(0.16, now);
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
      g.gain.setValueAtTime(0.06, now);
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
        g.gain.setValueAtTime(0.09, now + i * 0.065);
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
    tankHull: null,
    tankTurret: null,
    enemyTankHull: null,
    enemyTankTurret: null,
    playerSoldier: null,
    enemySoldier: null,
    turretOffsets: [],
    ready: false
  };

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = (e) => reject(new Error("Failed to load " + src));
      im.src = src;
    });
  }

  async function loadAllAssets() {
    const [
      tankHull,
      tankTurret,
      enemyTankHull,
      enemyTankTurret,
      playerSoldier,
      enemySoldier,
      turretMeta
    ] = await Promise.all([
      loadImage("assets/tank_hull_treads_32x4.png"),
      loadImage("assets/sheet_turret_32.png"),
      loadImage("assets/enemy_tank_hull_treads_32x4.png"),
      loadImage("assets/enemy_tank_turret_32.png"),
      loadImage("assets/soldier_37c_friendly_16x4.png"),
      loadImage("assets/soldier_37c_enemy_16x4.png"),
      fetch("assets/turret_meta.json").then(r => r.json())
    ]);
    ASSETS.tankHull = tankHull;
    ASSETS.tankTurret = tankTurret;
    ASSETS.enemyTankHull = enemyTankHull;
    ASSETS.enemyTankTurret = enemyTankTurret;
    ASSETS.playerSoldier = playerSoldier;
    ASSETS.enemySoldier = enemySoldier;
    ASSETS.turretOffsets = turretMeta.turret_offset_px_by_hull_heading;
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
  // Heading 0 = nose toward camera (+Y = +PI/2), increasing clockwise (k=8 is left/+PI, k=16 is up/-PI/2, k=24 is right/0)
  function angleToHeading32(rad) {
    const norm = (rad - Math.PI / 2) / (Math.PI * 2);
    return ((Math.round(norm * 32) % 32) + 32) % 32;
  }
  function angleToHeading16(rad) {
    const norm = (rad - Math.PI / 2) / (Math.PI * 2);
    return ((Math.round(norm * 16) % 16) + 16) % 16;
  }

  // =========================================================================
  // MAP PROPS (SANDBAGS, CRATES, CRATERS, ROAD, GRASS TUFTS)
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

  // Deterministic grass tufts so terrain looks crisp and hand-crafted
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
    mode: "start", // start | play | victory | defeat
    time: 0,
    wave: 1,
    waveDelay: 0,
    req: 100,
    kills: 0,
    promotions: 0,
    highestRank: 2, // starts with SGT
    selection: "all", // all | tank | alpha | bravo
    formation: "wedge", // wedge | line
    squadOrders: {
      alpha: { mode: "escort", x: 460, y: 460, facing: -Math.PI / 2, focusId: null },
      bravo: { mode: "escort", x: 660, y: 460, facing: -Math.PI / 2, focusId: null }
    },
    tankOrder: { x: 560, y: 455, active: false, focusId: null },
    waypointFx: [], // { x, y, color, ttl, maxTtl, slots: [{x,y}] }
    tank: null,
    soldiers: [],
    enemies: [],
    projectiles: [],
    particles: [],
    floatTexts: [],
    screenShake: 0,
    nextEntityId: 1,
    cam: { x: 560, y: 440, zoom: 1.15 }
  };

  // =========================================================================
  // ENTITY FACTORIES
  // =========================================================================
  function createFriendlyTank(x, y) {
    return {
      id: state.nextEntityId++,
      kind: "tank",
      team: "player",
      x, y,
      vx: 0, vy: 0,
      hullAngle: -Math.PI / 2,
      turretAngle: -Math.PI / 2,
      treadDist: 0,
      hp: 550,
      maxHp: 550,
      speed: 74,
      range: 290,
      reload: 0,
      reloadTime: 1.35,
      recoil: 0,
      muzzleFlash: 0,
      alive: true,
      radius: 30
    };
  }

  function createFriendlySoldier(squad, slotIdx, rankId, x, y) {
    const r = RANKS[rankId];
    return {
      id: state.nextEntityId++,
      kind: "soldier",
      team: "player",
      squad,
      slotIdx,
      rankId,
      xp: 0,
      hp: r.maxHp,
      maxHp: r.maxHp,
      x, y,
      vx: 0, vy: 0,
      facingX: 1,
      headingAngle: -Math.PI / 2,
      walkPhase: 1,
      speed: 88,
      range: 210,
      reload: Math.random() * 0.4,
      baseReload: 0.62,
      muzzleFlash: 0,
      inCover: false,
      isLeader: false,
      auraBuffed: false,
      alive: true,
      radius: 13
    };
  }

  function createEnemySoldier(x, y, squadId) {
    return {
      id: state.nextEntityId++,
      kind: "soldier",
      team: "enemy",
      squadId,
      x, y,
      vx: 0, vy: 0,
      facingX: -1,
      headingAngle: Math.PI / 2,
      walkPhase: 1,
      hp: 68 + state.wave * 8,
      maxHp: 68 + state.wave * 8,
      speed: 58,
      range: 190,
      reload: 0.4 + Math.random() * 0.6,
      baseReload: 1.05,
      dmg: 8 + Math.floor(state.wave * 1.2),
      muzzleFlash: 0,
      alive: true,
      radius: 13
    };
  }

  function createEnemyTank(x, y) {
    const hp = 270 + state.wave * 45;
    return {
      id: state.nextEntityId++,
      kind: "tank",
      team: "enemy",
      x, y,
      vx: 0, vy: 0,
      hullAngle: Math.PI / 2,
      turretAngle: Math.PI / 2,
      treadDist: 0,
      hp,
      maxHp: hp,
      speed: 44,
      range: 255,
      reload: 1.0,
      reloadTime: 2.1,
      dmg: 32 + state.wave * 4,
      recoil: 0,
      muzzleFlash: 0,
      alive: true,
      radius: 30
    };
  }

  // =========================================================================
  // FORMATION SLOT CALCULATOR (WEDGE / LINE / TANK ESCORT)
  // =========================================================================
  function getSquadSlots(squadName, anchorX, anchorY, facing, mode) {
    const fwdX = Math.cos(facing);
    const fwdY = Math.sin(facing);
    const rightX = -fwdY;
    const rightY = fwdX;

    if (mode === "escort" && state.tank && state.tank.alive) {
      const tx = state.tank.x;
      const ty = state.tank.y;
      const tf = state.tank.hullAngle;
      const tfx = Math.cos(tf), tfy = Math.sin(tf);
      const trx = -tfy, try_ = tfx;
      const side = squadName === "alpha" ? -1 : 1;
      // 4-man staggered flanking column alongside the 1C tank (never overlapping tank or each other)
      const offsets = [
        { f:  50, r: side * 68 }, // point flanker
        { f:   2, r: side * 100 }, // mid outer
        { f: -48, r: side * 66 }, // rear inner
        { f: -96, r: side * 98 }  // rear guard
      ];
      return offsets.map(o => ({
        x: clamp(tx + tfx * o.f + trx * o.r, 42, WORLD_W - 42),
        y: clamp(ty + tfy * o.f + try_ * o.r, 42, WORLD_H - 42)
      }));
    }

    if (mode === "line") {
      const lat = [-68, -22, 22, 68];
      return lat.map(l => ({
        x: clamp(anchorX + rightX * l, 42, WORLD_W - 42),
        y: clamp(anchorY + rightY * l, 42, WORLD_H - 42)
      }));
    }

    // Default: WEDGE formation (Leader at point, wings left/right, rear guard)
    const wedge = [
      { f:  36, r:   0 },
      { f: -10, r: -48 },
      { f: -10, r:  48 },
      { f: -52, r:   0 }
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
  // WAVE SPAWNING & RESET
  // =========================================================================
  function spawnWave(waveNum) {
    state.wave = waveNum;
    const infantrySquads = waveNum === 1 ? 2 : waveNum === 2 ? 2 : waveNum === 3 ? 3 : waveNum === 4 ? 3 : 4;
    const tanks = waveNum === 1 ? 0 : waveNum <= 3 ? 1 : 2;

    const spawnPoints = [
      { x: 250, y: 65 },
      { x: 560, y: 55 },
      { x: 870, y: 65 },
      { x: 1030, y: 210 }
    ];

    for (let s = 0; s < infantrySquads; s++) {
      const sp = spawnPoints[s % spawnPoints.length];
      const count = waveNum >= 4 ? 4 : 3;
      for (let i = 0; i < count; i++) {
        const ox = (i - (count - 1) / 2) * 34;
        const oy = (i % 2) * 24;
        state.enemies.push(createEnemySoldier(
          clamp(sp.x + ox, 50, WORLD_W - 50),
          clamp(sp.y + oy, 45, WORLD_H - 45),
          s
        ));
      }
    }

    for (let t = 0; t < tanks; t++) {
      const tx = tanks === 1 ? 560 : (t === 0 ? 340 : 780);
      state.enemies.push(createEnemyTank(tx, 70));
    }

    showBanner(`WAVE ${waveNum}/${MAX_WAVES} INCOMING!`);
  }

  function resetGame(startPlaying = false) {
    state.mode = startPlaying ? "play" : "start";
    state.time = 0;
    state.wave = 1;
    state.waveDelay = 0;
    state.req = 100;
    state.kills = 0;
    state.promotions = 0;
    state.highestRank = 2;
    state.selection = "all";
    state.formation = "wedge";
    state.projectiles = [];
    state.particles = [];
    state.floatTexts = [];
    state.waypointFx = [];
    state.enemies = [];
    state.screenShake = 0;

    state.tank = createFriendlyTank(560, 485);
    state.tankOrder = { x: 560, y: 485, active: false, focusId: null };
    state.squadOrders.alpha = { mode: "escort", x: 470, y: 485, facing: -Math.PI / 2, focusId: null };
    state.squadOrders.bravo = { mode: "escort", x: 650, y: 485, facing: -Math.PI / 2, focusId: null };

    state.soldiers = [];
    const alphaSlots = getSquadSlots("alpha", 470, 485, -Math.PI / 2, "escort");
    const bravoSlots = getSquadSlots("bravo", 650, 485, -Math.PI / 2, "escort");
    // Initial ranks: SGT (leader), CPL, PVT, PVT
    const initRanks = [2, 1, 0, 0];
    for (let i = 0; i < 4; i++) {
      state.soldiers.push(createFriendlySoldier("alpha", i, initRanks[i], alphaSlots[i].x, alphaSlots[i].y));
      state.soldiers.push(createFriendlySoldier("bravo", i, initRanks[i], bravoSlots[i].x, bravoSlots[i].y));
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
  // XP & LIVE PROMOTION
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
      addFloatText(soldier.x, soldier.y - 72, `PROMOTED! ${nr.code}`, "#fde047", 1.7, true);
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

  function issueMapCommand(wx, wy) {
    if (state.mode !== "play") return;
    wx = clamp(wx, 44, WORLD_W - 44);
    wy = clamp(wy, 44, WORLD_H - 44);

    // Check if tapped/clicked near an enemy for Focus-Fire
    let tappedEnemy = null;
    let bestD = 36;
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const d = dist(wx, wy, e.x, e.y);
      if (d < bestD + (e.kind === "tank" ? 14 : 0)) {
        bestD = d;
        tappedEnemy = e;
      }
    }

    sfx.playOrder();

    if (tappedEnemy) {
      if (state.selection === "all" || state.selection === "tank") {
        state.tankOrder.focusId = tappedEnemy.id;
      }
      for (const sq of getSelectedSquads()) {
        state.squadOrders[sq].focusId = tappedEnemy.id;
      }
      state.waypointFx.push({ x: tappedEnemy.x, y: tappedEnemy.y, color: "#ef4444", ttl: 0.75, maxTtl: 0.75, slots: [], isTarget: true });
      addFloatText(tappedEnemy.x, tappedEnemy.y - 26, "FOCUS FIRE!", "#fca5a5", 0.9, false);
      return;
    }

    // Move / Attack-Move command
    const sel = state.selection;
    const allSlots = [];

    if (sel === "all" || sel === "tank") {
      state.tankOrder.x = wx;
      state.tankOrder.y = wy;
      state.tankOrder.active = true;
      state.tankOrder.focusId = null;
    }

    if (sel === "all") {
      // Keep squads escorting if they are in escort mode, otherwise flank the target point
      for (const sq of ["alpha", "bravo"]) {
        const ord = state.squadOrders[sq];
        ord.focusId = null;
        if (ord.mode === "escort") {
          // Escort automatically moves with tank; show preview slots at destination
          const side = sq === "alpha" ? -82 : 82;
          allSlots.push(...getSquadSlots(sq, wx + side, wy + 10, -Math.PI / 2, state.formation));
        } else {
          const side = sq === "alpha" ? -86 : 86;
          const ax = clamp(wx + side, 50, WORLD_W - 50);
          const ay = clamp(wy + 12, 50, WORLD_H - 50);
          ord.x = ax;
          ord.y = ay;
          ord.facing = Math.atan2(ay - (state.tank ? state.tank.y : wy), ax - (state.tank ? state.tank.x : wx));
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

    const col = sel === "alpha" ? SQUAD_META.alpha.color : sel === "bravo" ? SQUAD_META.bravo.color : "#facc15";
    state.waypointFx.push({ x: wx, y: wy, color: col, ttl: 0.9, maxTtl: 0.9, slots: allSlots, isTarget: false });
    updateSelectionUI();
  }

  function handleQuickOrder(kind) {
    if (state.mode !== "play") return;
    sfx.playOrder();

    if (kind === "escort") {
      const sqs = state.selection === "tank" ? ["alpha", "bravo"] : getSelectedSquads();
      for (const sq of sqs) {
        state.squadOrders[sq].mode = "escort";
        state.squadOrders[sq].focusId = null;
      }
      showBanner("SQUADS ESCORTING TANK 1C");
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
      const sqs = state.selection === "tank" ? ["alpha", "bravo"] : getSelectedSquads();
      sqs.forEach((sq, idx) => {
        const members = state.soldiers.filter(s => s.squad === sq && s.alive);
        const cx = members.length ? members.reduce((a, m) => a + m.x, 0) / members.length : 560;
        const cy = members.length ? members.reduce((a, m) => a + m.y, 0) / members.length : 450;
        // Pick nearest sandbag (avoid both picking identical bag)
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
      const refX = state.tank && state.tank.alive ? state.tank.x : 560;
      const refY = state.tank && state.tank.alive ? state.tank.y : 450;
      aliveEnemies.sort((a, b) => dist(refX, refY, a.x, a.y) - dist(refX, refY, b.x, b.y));
      const foe = aliveEnemies[0];
      // Advance to firing range (150px shy of enemy)
      const ang = Math.atan2(refY - foe.y, refX - foe.x);
      const tx = clamp(foe.x + Math.cos(ang) * 145, 70, WORLD_W - 70);
      const ty = clamp(foe.y + Math.sin(ang) * 145, 70, WORLD_H - 70);
      issueMapCommand(tx, ty);
      showBanner("ADVANCING ON CONTACT!");
      return;
    }

    if (kind === "reinforce") {
      if (state.req < REINFORCE_COST) {
        showBanner("NEED 50 REQ TO REINFORCE");
        return;
      }
      // Find a missing squad slot first (prefer selected squad)
      const order = state.selection === "bravo" ? ["bravo", "alpha"] : ["alpha", "bravo"];
      for (const sq of order) {
        const aliveSlots = new Set(state.soldiers.filter(s => s.squad === sq && s.alive).map(s => s.slotIdx));
        for (let slot = 0; slot < 4; slot++) {
          if (!aliveSlots.has(slot)) {
            state.req -= REINFORCE_COST;
            const spawnX = clamp((state.tank ? state.tank.x : 560) + (sq === "alpha" ? -70 : 70), 60, WORLD_W - 60);
            const spawnY = WORLD_H - 46;
            const rookie = createFriendlySoldier(sq, slot, 0, spawnX, spawnY);
            state.soldiers.push(rookie);
            updateSquadLeaders();
            addFloatText(spawnX, spawnY - 24, `+PVT ${SQUAD_META[sq].name}`, "#86efac", 1.3, true);
            spawnBurst(spawnX, spawnY, "#4ade80", 10, 60);
            showBanner(`REINFORCED ${SQUAD_META[sq].name} WITH PVT`);
            updateHudDOM();
            return;
          }
        }
      }
      // If all squads full, field-repair Tank 1C!
      if (state.tank && state.tank.alive && state.tank.hp < state.tank.maxHp) {
        state.req -= REINFORCE_COST;
        state.tank.hp = Math.min(state.tank.maxHp, state.tank.hp + 160);
        addFloatText(state.tank.x, state.tank.y - 36, "+160 REPAIR", "#86efac", 1.3, true);
        spawnBurst(state.tank.x, state.tank.y, "#a3e635", 12, 65);
        showBanner("TANK 1C FIELD REPAIRED!");
        updateHudDOM();
      } else {
        showBanner("ALL SQUADS AT FULL STRENGTH");
      }
    }
  }

  // =========================================================================
  // COMBAT & AI UPDATE
  // =========================================================================
  function isNearSandbag(x, y) {
    for (const b of SANDBAGS) {
      if (Math.abs(x - b.x) < (b.w * 0.65 + 16) && Math.abs(y - b.y) < (b.h * 0.65 + 24)) {
        return true;
      }
    }
    return false;
  }

  function findBestTarget(unit, candidates, focusId) {
    if (focusId) {
      const f = candidates.find(c => c.alive && c.id === focusId);
      if (f && dist(unit.x, unit.y, f.x, f.y) <= unit.range * 1.25) return f;
    }
    let best = null;
    let bestScore = Infinity;
    for (const c of candidates) {
      if (!c.alive) continue;
      const d = dist(unit.x, unit.y, c.x, c.y);
      if (d <= unit.range) {
        // Tanks prefer enemy tanks slightly
        const prio = (unit.kind === "tank" && c.kind === "tank") ? d * 0.72 : d;
        if (prio < bestScore) {
          bestScore = prio;
          best = c;
        }
      }
    }
    return best;
  }

  function fireBullet(shooter, target, isShell) {
    const ang = Math.atan2(target.y - shooter.y, target.x - shooter.x);
    const spread = isShell ? 0.03 : (shooter.team === "player" ? (1 - RANKS[shooter.rankId].acc) * 0.35 : 0.12);
    const finalAng = ang + (Math.random() * 2 - 1) * spread;
    const speed = isShell ? 390 : 450;

    let dmg = 10;
    if (isShell) {
      dmg = shooter.team === "player" ? 72 : shooter.dmg;
    } else if (shooter.team === "player") {
      dmg = Math.round(RANKS[shooter.rankId].dmg * (shooter.auraDmgMult || 1));
    } else {
      dmg = shooter.dmg;
    }

    const muzzleDist = isShell ? 34 : 14;
    const sx = shooter.x + Math.cos(finalAng) * muzzleDist;
    const sy = shooter.y + Math.sin(finalAng) * muzzleDist - (isShell ? 10 : 4);

    state.projectiles.push({
      team: shooter.team,
      shooter,
      isShell,
      x: sx, y: sy,
      vx: Math.cos(finalAng) * speed,
      vy: Math.sin(finalAng) * speed,
      dmg,
      splash: isShell ? 52 : 0,
      ttl: 1.4
    });

    shooter.muzzleFlash = isShell ? 0.14 : 0.08;
    if (isShell) {
      shooter.recoil = 1.0;
      sfx.playCannon();
      spawnBurst(sx, sy, "#fde047", 7, 55);
      spawnBurst(sx, sy, "#d6d3d1", 5, 35);
      if (shooter.team === "player") state.screenShake = Math.max(state.screenShake, 4);
    } else {
      sfx.playRifle(shooter.team === "player" ? 1.05 : 0.85);
    }
  }

  function damageTarget(target, dmg, attacker) {
    if (!target.alive) return;
    let finalDmg = dmg;
    if (target.kind === "soldier" && target.team === "player" && target.inCover) {
      finalDmg = Math.max(2, Math.round(dmg * 0.6));
    }
    target.hp -= finalDmg;

    // Grant hit XP to friendly soldier
    if (attacker && attacker.team === "player" && attacker.kind === "soldier" && attacker.alive) {
      awardXP(attacker, 4);
    }

    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      if (target.kind === "tank") {
        sfx.playExplosion();
        state.screenShake = Math.max(state.screenShake, 9);
        spawnBurst(target.x, target.y, "#f97316", 24, 130);
        spawnBurst(target.x, target.y, "#fde047", 14, 90);
        spawnBurst(target.x, target.y, "#292524", 12, 55);
      } else {
        spawnBurst(target.x, target.y, target.team === "enemy" ? "#ef4444" : "#93c5fd", 9, 65);
      }

      if (target.team === "enemy") {
        state.kills += 1;
        const reqGain = target.kind === "tank" ? 45 : 15;
        state.req += reqGain;
        addFloatText(target.x, target.y - 16, `+${reqGain} REQ`, "#86efac", 0.95, false);

        // Award kill XP + squad assist XP
        const xpKill = target.kind === "tank" ? 42 : 22;
        if (attacker && attacker.team === "player" && attacker.kind === "soldier") {
          awardXP(attacker, xpKill);
          // Share assist XP with alive squadmates
          for (const mate of state.soldiers) {
            if (mate.alive && mate.id !== attacker.id && mate.squad === attacker.squad) {
              awardXP(mate, Math.round(xpKill * 0.45));
            }
          }
        } else {
          // Tank kill shares combat XP with nearby escorting soldiers!
          for (const s of state.soldiers) {
            if (s.alive && dist(s.x, s.y, target.x, target.y) < 310) {
              awardXP(s, target.kind === "tank" ? 18 : 10);
            }
          }
        }
      } else {
        updateSquadLeaders();
      }
    }
  }

  function updateTank(tank, dt) {
    if (!tank || !tank.alive) return;
    tank.recoil = Math.max(0, tank.recoil - dt * 5.5);
    tank.muzzleFlash = Math.max(0, tank.muzzleFlash - dt);
    tank.reload = Math.max(0, tank.reload - dt);

    // Move toward tankOrder if active
    let moving = false;
    if (state.tankOrder.active) {
      const dx = state.tankOrder.x - tank.x;
      const dy = state.tankOrder.y - tank.y;
      const d = Math.hypot(dx, dy);
      if (d > 10) {
        const desired = Math.atan2(dy, dx);
        const diff = angleDiff(tank.hullAngle, desired);
        const turnRate = 2.6;
        tank.hullAngle += clamp(diff, -turnRate * dt, turnRate * dt);
        const moveFactor = Math.abs(diff) < 1.1 ? 1.0 : 0.35;
        const step = Math.min(d, tank.speed * moveFactor * dt);
        tank.x = clamp(tank.x + Math.cos(tank.hullAngle) * step, 50, WORLD_W - 50);
        tank.y = clamp(tank.y + Math.sin(tank.hullAngle) * step, 50, WORLD_H - 50);
        tank.treadDist += step;
        moving = true;
      } else {
        state.tankOrder.active = false;
      }
    }

    // Turret targets nearest enemy (or focus target)
    const target = findBestTarget(tank, state.enemies, state.tankOrder.focusId);
    if (target) {
      const aim = Math.atan2(target.y - tank.y, target.x - tank.x);
      const diff = angleDiff(tank.turretAngle, aim);
      tank.turretAngle += clamp(diff, -3.4 * dt, 3.4 * dt);
      if (Math.abs(diff) < 0.22 && tank.reload <= 0) {
        fireBullet(tank, target, true);
        tank.reload = tank.reloadTime;
      }
    } else if (moving) {
      const diff = angleDiff(tank.turretAngle, tank.hullAngle);
      tank.turretAngle += clamp(diff, -2.0 * dt, 2.0 * dt);
    }
  }

  function updateFriendlySoldiers(dt) {
    // Compute commander auras (LT / CPT buff nearby squadmates)
    const commanders = state.soldiers.filter(s => s.alive && s.rankId >= 3);

    // Compute formation slots per squad
    const slotsBySquad = {};
    for (const sq of ["alpha", "bravo"]) {
      const ord = state.squadOrders[sq];
      slotsBySquad[sq] = getSquadSlots(sq, ord.x, ord.y, ord.facing, ord.mode);
    }

    for (const s of state.soldiers) {
      if (!s.alive) continue;
      s.muzzleFlash = Math.max(0, s.muzzleFlash - dt);
      s.reload = Math.max(0, s.reload - dt);

      // Aura check
      let auraRof = 1.0;
      let auraDmg = 1.0;
      for (const cmd of commanders) {
        if (cmd.squad === s.squad && dist(s.x, s.y, cmd.x, cmd.y) <= 150) {
          auraRof = Math.max(auraRof, RANKS[cmd.rankId].auraRof);
          auraDmg = Math.max(auraDmg, RANKS[cmd.rankId].auraDmg);
        }
      }
      s.auraBuffed = auraRof > 1.0;
      s.auraDmgMult = auraDmg;

      // Move toward assigned formation slot
      const slot = slotsBySquad[s.squad][s.slotIdx] || { x: s.x, y: s.y };
      let vx = 0, vy = 0;
      const dx = slot.x - s.x;
      const dy = slot.y - s.y;
      const d = Math.hypot(dx, dy);
      if (d > 5) {
        const sp = d > 18 ? s.speed : s.speed * (d / 18);
        vx += (dx / d) * sp;
        vy += (dy / d) * sp;
      }

      // Soft separation so soldiers NEVER stack on one pixel
      for (const other of state.soldiers) {
        if (!other.alive || other.id === s.id) continue;
        const od = dist(s.x, s.y, other.x, other.y);
        if (od > 0.1 && od < 38) {
          const push = (38 - od) * 3.8;
          vx += ((s.x - other.x) / od) * push;
          vy += ((s.y - other.y) / od) * push;
        }
      }
      // Keep clear of tank hull
      if (state.tank && state.tank.alive) {
        const td = dist(s.x, s.y, state.tank.x, state.tank.y);
        if (td > 0.1 && td < 56) {
          const push = (56 - td) * 4.5;
          vx += ((s.x - state.tank.x) / td) * push;
          vy += ((s.y - state.tank.y) / td) * push;
        }
      }

      s.x = clamp(s.x + vx * dt, 30, WORLD_W - 30);
      s.y = clamp(s.y + vy * dt, 30, WORLD_H - 30);
      const speedNow = Math.hypot(vx, vy);
      if (speedNow > 10) {
        s.walkPhase = (s.walkPhase + dt * (speedNow * 0.11)) % 4;
        if (Math.abs(vx) > 6) s.facingX = vx > 0 ? 1 : -1;
      } else {
        s.walkPhase = 1;
      }

      s.inCover = isNearSandbag(s.x, s.y);

      // Combat + smooth 360° heading turn toward target or march direction
      const ord = state.squadOrders[s.squad];
      const target = findBestTarget(s, state.enemies, ord.focusId);
      if (target) {
        const aim = Math.atan2(target.y - s.y, target.x - s.x);
        s.headingAngle += clamp(angleDiff(s.headingAngle, aim), -9.0 * dt, 9.0 * dt);
        if (Math.abs(target.x - s.x) > 4) s.facingX = target.x > s.x ? 1 : -1;
        if (s.reload <= 0) {
          fireBullet(s, target, false);
          const rof = RANKS[s.rankId].rof * auraRof;
          s.reload = s.baseReload / rof;
        }
      } else if (speedNow > 10) {
        const moveAng = Math.atan2(vy, vx);
        s.headingAngle += clamp(angleDiff(s.headingAngle, moveAng), -8.0 * dt, 8.0 * dt);
      }
    }
  }

  function updateEnemies(dt) {
    const playerUnits = [];
    if (state.tank && state.tank.alive) playerUnits.push(state.tank);
    for (const s of state.soldiers) if (s.alive) playerUnits.push(s);
    if (playerUnits.length === 0) return;

    for (const e of state.enemies) {
      if (!e.alive) continue;
      e.muzzleFlash = Math.max(0, e.muzzleFlash - dt);
      e.reload = Math.max(0, e.reload - dt);
      if (e.kind === "tank") e.recoil = Math.max(0, e.recoil - dt * 5);

      // Nearest player target
      let nearest = playerUnits[0];
      let bestD = dist(e.x, e.y, nearest.x, nearest.y);
      for (let i = 1; i < playerUnits.length; i++) {
        const d = dist(e.x, e.y, playerUnits[i].x, playerUnits[i].y);
        if (d < bestD) { bestD = d; nearest = playerUnits[i]; }
      }

      const desiredRange = e.kind === "tank" ? 215 : 155;
      if (e.kind === "tank") {
        if (bestD > desiredRange) {
          const aim = Math.atan2(nearest.y - e.y, nearest.x - e.x);
          const diff = angleDiff(e.hullAngle, aim);
          e.hullAngle += clamp(diff, -1.8 * dt, 1.8 * dt);
          const step = e.speed * dt;
          e.x = clamp(e.x + Math.cos(e.hullAngle) * step, 50, WORLD_W - 50);
          e.y = clamp(e.y + Math.sin(e.hullAngle) * step, 50, WORLD_H - 50);
          e.treadDist += step;
        }
        const tAim = Math.atan2(nearest.y - e.y, nearest.x - e.x);
        const tDiff = angleDiff(e.turretAngle, tAim);
        e.turretAngle += clamp(tDiff, -2.4 * dt, 2.4 * dt);
        if (bestD <= e.range && Math.abs(tDiff) < 0.24 && e.reload <= 0) {
          fireBullet(e, nearest, true);
          e.reload = e.reloadTime;
        }
      } else {
        let vx = 0, vy = 0;
        if (bestD > desiredRange) {
          const ang = Math.atan2(nearest.y - e.y, nearest.x - e.x);
          vx += Math.cos(ang) * e.speed;
          vy += Math.sin(ang) * e.speed;
        }
        // Soft separation among enemy infantry
        for (const o of state.enemies) {
          if (!o.alive || o.id === e.id) continue;
          const od = dist(e.x, e.y, o.x, o.y);
          const minSep = o.kind === "tank" ? 48 : 26;
          if (od > 0.1 && od < minSep) {
            vx += ((e.x - o.x) / od) * (minSep - od) * 3.5;
            vy += ((e.y - o.y) / od) * (minSep - od) * 3.5;
          }
        }
        e.x = clamp(e.x + vx * dt, 30, WORLD_W - 30);
        e.y = clamp(e.y + vy * dt, 30, WORLD_H - 30);
        const sp = Math.hypot(vx, vy);
        const aimE = Math.atan2(nearest.y - e.y, nearest.x - e.x);
        if (sp > 8) {
          e.walkPhase = (e.walkPhase + dt * sp * 0.11) % 4;
          const mAng = bestD <= e.range ? aimE : Math.atan2(vy, vx);
          e.headingAngle += clamp(angleDiff(e.headingAngle, mAng), -8.0 * dt, 8.0 * dt);
          if (Math.abs(vx) > 4) e.facingX = vx > 0 ? 1 : -1;
        } else {
          e.walkPhase = 1;
          e.headingAngle += clamp(angleDiff(e.headingAngle, aimE), -8.0 * dt, 8.0 * dt);
          e.facingX = nearest.x > e.x ? 1 : -1;
        }
        if (bestD <= e.range && e.reload <= 0) {
          fireBullet(e, nearest, false);
          e.reload = e.baseReload;
        }
      }
    }
  }

  function updateProjectiles(dt) {
    const alivePlayerUnits = [];
    if (state.tank && state.tank.alive) alivePlayerUnits.push(state.tank);
    for (const s of state.soldiers) if (s.alive) alivePlayerUnits.push(s);

    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.ttl -= dt;

      if (p.ttl <= 0 || p.x < 0 || p.x > WORLD_W || p.y < 0 || p.y > WORLD_H) {
        state.projectiles.splice(i, 1);
        continue;
      }

      const targets = p.team === "player" ? state.enemies : alivePlayerUnits;
      let hit = null;
      for (const t of targets) {
        if (!t.alive) continue;
        if (dist(p.x, p.y, t.x, t.y) <= t.radius + (p.isShell ? 6 : 2)) {
          hit = t;
          break;
        }
      }

      if (hit) {
        if (p.isShell) {
          spawnBurst(p.x, p.y, "#f97316", 14, 95);
          spawnBurst(p.x, p.y, "#fde047", 8, 65);
          sfx.playExplosion();
          for (const t of targets) {
            if (!t.alive) continue;
            const d = dist(p.x, p.y, t.x, t.y);
            if (d <= p.splash + t.radius) {
              const falloff = d < t.radius ? 1.0 : Math.max(0.45, 1 - d / (p.splash + t.radius + 10));
              damageTarget(t, Math.round(p.dmg * falloff), p.shooter);
            }
          }
        } else {
          spawnBurst(p.x, p.y, "#fef08a", 3, 40);
          damageTarget(hit, p.dmg, p.shooter);
        }
        state.projectiles.splice(i, 1);
      }
    }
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

    // Check defeat
    const anyAlivePlayer = (state.tank && state.tank.alive) || state.soldiers.some(s => s.alive);
    if (!anyAlivePlayer) {
      endGame(false);
      return;
    }

    // Check wave clear
    const aliveEnemies = state.enemies.filter(e => e.alive).length;
    if (aliveEnemies === 0) {
      if (state.wave >= MAX_WAVES) {
        endGame(true);
        return;
      }
      if (state.waveDelay <= 0) {
        state.waveDelay = 2.6;
        state.req += 60;
        if (state.tank && state.tank.alive) {
          state.tank.hp = Math.min(state.tank.maxHp, state.tank.hp + 90);
        }
        showBanner(`WAVE ${state.wave} CLEARED! +60 REQ`);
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
    document.getElementById("end-tag").textContent = victory ? "SECTOR SECURED" : "SQUAD OVERRUN";
    document.getElementById("end-title").textContent = victory ? "VICTORY!" : "DEFEAT";
    document.getElementById("end-summary").textContent = victory
      ? "Tank 1C and your squads crushed all 5 enemy waves!"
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
    const wrap = document.getElementById("stage-wrap");
    const rect = wrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    canvas.style.width = rect.width + "px";
    canvas.style.height = rect.height + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }

  function updateCamera(dt) {
    const viewW = canvas.clientWidth || 390;
    const viewH = canvas.clientHeight || 600;
    // Choose crisp zoom so sprites & rank chevrons are big and unmistakable on phone AND desktop
    const isPhone = viewW < 560;
    const targetZoom = isPhone ? 1.04 : Math.min(1.18, Math.max(1.0, viewW / 1020));
    state.cam.zoom = targetZoom;

    // Follow centroid of selected units
    let pts = [];
    if ((state.selection === "all" || state.selection === "tank") && state.tank && state.tank.alive) {
      pts.push({ x: state.tank.x, y: state.tank.y });
    }
    for (const sq of getSelectedSquads()) {
      for (const s of state.soldiers) {
        if (s.alive && s.squad === sq) pts.push({ x: s.x, y: s.y });
      }
    }
    if (pts.length === 0 && state.tank) pts.push({ x: state.tank.x, y: state.tank.y });

    let tx = WORLD_W / 2, ty = WORLD_H / 2;
    if (pts.length) {
      tx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
      ty = pts.reduce((a, p) => a + p.y, 0) / pts.length - (isPhone ? 55 : 35);
    }

    const halfW = (viewW / targetZoom) * 0.5;
    const halfH = (viewH / targetZoom) * 0.5;
    if (halfW * 2 >= WORLD_W) tx = WORLD_W / 2;
    else tx = clamp(tx, halfW, WORLD_W - halfW);
    if (halfH * 2 >= WORLD_H) ty = WORLD_H / 2;
    else ty = clamp(ty, halfH, WORLD_H - halfH);

    const k = 1 - Math.exp(-5.5 * dt);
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
  // RENDERING (CRISP TOY PIXEL, imageSmoothingEnabled = false)
  // =========================================================================
  function drawTerrain() {
    // Olive grass base
    ctx.fillStyle = "#485832";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle tile checker shading
    ctx.fillStyle = "#42522d";
    for (let y = 0; y < WORLD_H; y += 64) {
      for (let x = ((y / 64) % 2) * 64; x < WORLD_W; x += 128) {
        ctx.fillRect(x, y, 64, 64);
      }
    }

    // Dirt road running north-south with a subtle crossroad
    ctx.fillStyle = "#7c6745";
    ctx.fillRect(512, 0, 96, WORLD_H);
    ctx.fillRect(0, 345, WORLD_W, 68);
    // Inner packed dirt track
    ctx.fillStyle = "#8d7650";
    ctx.fillRect(522, 0, 76, WORLD_H);
    ctx.fillRect(0, 355, WORLD_W, 48);
    // Tire ruts
    ctx.fillStyle = "#6e5a3b";
    ctx.fillRect(536, 0, 6, WORLD_H);
    ctx.fillRect(578, 0, 6, WORLD_H);

    // Grass tufts
    for (const t of TUFTS) {
      if ((t.x > 505 && t.x < 615) || (t.y > 340 && t.y < 418)) continue;
      ctx.fillStyle = t.kind === 0 ? "#384625" : t.kind === 1 ? "#596c3e" : "#303d1f";
      ctx.fillRect(t.x, t.y, 4, 2);
      ctx.fillRect(t.x + 2, t.y - 2, 2, 2);
      ctx.fillRect(t.x - 2, t.y - 1, 2, 2);
    }

    // Shell craters
    for (const c of CRATERS) {
      ctx.fillStyle = "#363322";
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#262317";
      ctx.beginPath();
      ctx.arc(c.x + 2, c.y + 2, c.r * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sandbag cover positions
    for (const b of SANDBAGS) {
      const x0 = Math.round(b.x - b.w / 2);
      const y0 = Math.round(b.y - b.h / 2);
      // Shadow
      ctx.fillStyle = "rgba(10, 14, 8, 0.4)";
      ctx.fillRect(x0 + 2, y0 + 4, b.w, b.h);
      // Outline
      ctx.fillStyle = "#18130a";
      ctx.fillRect(x0 - 1, y0 - 1, b.w + 2, b.h + 2);
      // Individual sandbags
      if (b.dir === "h") {
        const count = Math.max(3, Math.floor(b.w / 14));
        const bw = b.w / count;
        for (let i = 0; i < count; i++) {
          const bx = Math.round(x0 + i * bw);
          ctx.fillStyle = "#c2a673";
          ctx.fillRect(bx + 1, y0 + 1, Math.round(bw) - 2, b.h - 2);
          ctx.fillStyle = "#dfca9b";
          ctx.fillRect(bx + 2, y0 + 2, Math.round(bw) - 4, 4);
          ctx.fillStyle = "#8c7248";
          ctx.fillRect(bx + 1, y0 + b.h - 5, Math.round(bw) - 2, 4);
        }
      } else {
        const count = Math.max(3, Math.floor(b.h / 14));
        const bh = b.h / count;
        for (let i = 0; i < count; i++) {
          const by = Math.round(y0 + i * bh);
          ctx.fillStyle = "#c2a673";
          ctx.fillRect(x0 + 1, by + 1, b.w - 2, Math.round(bh) - 2);
          ctx.fillStyle = "#dfca9b";
          ctx.fillRect(x0 + 2, by + 2, b.w - 4, 4);
        }
      }
    }

    // Wooden crates
    for (const cr of CRATES) {
      const s = cr.s;
      const x0 = Math.round(cr.x - s / 2);
      const y0 = Math.round(cr.y - s / 2);
      ctx.fillStyle = "rgba(10,14,8,0.4)";
      ctx.fillRect(x0 + 3, y0 + 4, s, s);
      ctx.fillStyle = "#181006";
      ctx.fillRect(x0 - 1, y0 - 1, s + 2, s + 2);
      ctx.fillStyle = "#8b5a2b";
      ctx.fillRect(x0, y0, s, s);
      ctx.fillStyle = "#a9713b";
      ctx.fillRect(x0 + 2, y0 + 2, s - 4, s - 4);
      ctx.fillStyle = "#6b421c";
      ctx.fillRect(x0 + 2, y0 + Math.floor(s / 2) - 1, s - 4, 2);
    }

    // Battlefield border
    ctx.strokeStyle = "#252f1c";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, WORLD_W - 4, WORLD_H - 4);
  }

  function drawCohesionAndWaypoints() {
    // Draw squad cohesion lines for selected squads
    const selSquads = getSelectedSquads();
    for (const sq of selSquads) {
      const meta = SQUAD_META[sq];
      const members = state.soldiers.filter(s => s.squad === sq && s.alive);
      if (members.length < 2) continue;
      const leader = members.find(m => m.isLeader) || members[0];
      ctx.save();
      ctx.strokeStyle = meta.color;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      for (const m of members) {
        if (m.id === leader.id) continue;
        ctx.beginPath();
        ctx.moveTo(Math.round(leader.x), Math.round(leader.y + 4));
        ctx.lineTo(Math.round(m.x), Math.round(m.y + 4));
        ctx.stroke();
      }
      // If escorting tank, link leader subtly to tank
      if (state.squadOrders[sq].mode === "escort" && state.tank && state.tank.alive) {
        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        ctx.moveTo(Math.round(leader.x), Math.round(leader.y + 4));
        ctx.lineTo(Math.round(state.tank.x), Math.round(state.tank.y + 4));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw animated waypoint & formation slots
    for (const wp of state.waypointFx) {
      const a = clamp(wp.ttl / wp.maxTtl, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = wp.color;
      ctx.lineWidth = 2;
      const r = wp.isTarget ? 16 + (1 - a) * 10 : 8 + (1 - a) * 18;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, r, 0, Math.PI * 2);
      ctx.stroke();
      if (wp.isTarget) {
        ctx.beginPath();
        ctx.moveTo(wp.x - 14, wp.y); ctx.lineTo(wp.x + 14, wp.y);
        ctx.moveTo(wp.x, wp.y - 14); ctx.lineTo(wp.x, wp.y + 14);
        ctx.stroke();
      } else {
        for (const sl of wp.slots) {
          ctx.fillStyle = wp.color;
          ctx.fillRect(Math.round(sl.x) - 3, Math.round(sl.y) - 3, 6, 6);
        }
      }
      ctx.restore();
    }
  }

  // Pixel-crisp gold rank insignia icon drawn on battlefield badge
  function drawRankInsigniaPx(x, y, rankId) {
    ctx.fillStyle = "#facc15";
    if (rankId === 0) {
      // PVT: 1 crisp chevron ^
      ctx.fillRect(x + 3, y + 3, 3, 2);
      ctx.fillRect(x + 1, y + 5, 2, 2);
      ctx.fillRect(x + 6, y + 5, 2, 2);
    } else if (rankId === 1) {
      // CPL: 2 crisp chevrons ^^
      for (let i = 0; i < 2; i++) {
        const oy = y + 1 + i * 4;
        ctx.fillRect(x + 3, oy, 3, 2);
        ctx.fillRect(x + 1, oy + 2, 2, 2);
        ctx.fillRect(x + 6, oy + 2, 2, 2);
      }
    } else if (rankId === 2) {
      // SGT: 3 crisp chevrons ^^^
      for (let i = 0; i < 3; i++) {
        const oy = y + i * 3;
        ctx.fillRect(x + 3, oy, 3, 1);
        ctx.fillRect(x + 1, oy + 1, 2, 2);
        ctx.fillRect(x + 6, oy + 1, 2, 2);
      }
    } else if (rankId === 3) {
      // LT: bold gold officer bar
      ctx.fillStyle = "#fde047";
      ctx.fillRect(x + 1, y + 3, 7, 4);
      ctx.fillStyle = "#ca8a04";
      ctx.fillRect(x + 1, y + 6, 7, 1);
    } else {
      // CPT: double gold bar + bright top star pip
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(x + 3, y, 3, 2);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(x + 1, y + 3, 7, 2);
      ctx.fillRect(x + 1, y + 6, 7, 2);
    }
  }

  function drawTankEntity(tank) {
    if (!tank || !tank.alive) return;
    const isPlayer = tank.team === "player";
    const hullImg = isPlayer ? ASSETS.tankHull : ASSETS.enemyTankHull;
    const turImg = isPlayer ? ASSETS.tankTurret : ASSETS.enemyTankTurret;
    if (!hullImg || !turImg) return;

    const hk = angleToHeading32(tank.hullAngle);
    const tk = angleToHeading32(tank.turretAngle);
    const phase = Math.floor(tank.treadDist / 6) % 4;

    // Ground shadow
    ctx.fillStyle = "rgba(8, 12, 6, 0.42)";
    ctx.beginPath();
    ctx.ellipse(tank.x, tank.y + 8, 34, 21, 0, 0, Math.PI * 2);
    ctx.fill();

    // Selection ring for friendly Tank 1C
    if (isPlayer && (state.selection === "all" || state.selection === "tank")) {
      ctx.strokeStyle = "#a3e635";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(tank.x, tank.y + 6, 38, 24, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw hull cell (90x66), anchor at (45, 49) inside hull cell (meta anchor was 45, 52.86 in 70px cell, offset 4px)
    const drawX = Math.round(tank.x - 45);
    const drawY = Math.round(tank.y - 46);
    ctx.drawImage(hullImg, hk * 90, phase * 66, 90, 66, drawX, drawY, 90, 66);

    // Draw turret cell (88x44) at exact offset from turret_meta.json + recoil kick
    const off = ASSETS.turretOffsets[hk] || [0, -7];
    const recX = -Math.cos(tank.turretAngle) * tank.recoil * 3.5;
    const recY = -Math.sin(tank.turretAngle) * tank.recoil * 3.5;
    const tx = Math.round(drawX + off[0] + recX);
    const ty = Math.round(drawY + off[1] + recY);
    ctx.drawImage(turImg, tk * 88, 0, 88, 44, tx, ty, 88, 44);

    // Muzzle flash
    if (tank.muzzleFlash > 0) {
      const mx = tank.x + Math.cos(tank.turretAngle) * 38;
      const my = tank.y - 10 + Math.sin(tank.turretAngle) * 32;
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(mx, my, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.arc(mx, my, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tank label + HP bar
    const bw = 54;
    const bx = Math.round(tank.x - bw / 2);
    const by = Math.round(tank.y - 48);
    ctx.fillStyle = "rgba(12, 16, 12, 0.88)";
    ctx.fillRect(bx - 1, by - 11, bw + 2, 16);
    ctx.fillStyle = isPlayer ? "#d9f99d" : "#fca5a5";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.fillText(isPlayer ? "TANK 1C" : "ENEMY 1C", tank.x, by - 2);
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(bx + 1, by, bw - 2, 4);
    ctx.fillStyle = isPlayer ? "#84cc16" : "#ef4444";
    ctx.fillRect(bx + 1, by, Math.round((bw - 2) * (tank.hp / tank.maxHp)), 4);
  }

  function drawSoldierEntity(s) {
    if (!s.alive) return;
    const isPlayer = s.team === "player";
    const sheet = isPlayer ? ASSETS.playerSoldier : ASSETS.enemySoldier;
    if (!sheet) return;

    const sx = Math.round(s.x);
    const sy = Math.round(s.y);

    // Shadow
    ctx.fillStyle = "rgba(8, 12, 6, 0.40)";
    ctx.beginPath();
    ctx.ellipse(sx, sy + 6, 15, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Friendly ground ring (squad color, gold halo for Squad Leader / LT / CPT)
    if (isPlayer) {
      const meta = SQUAD_META[s.squad];
      const isSelected = state.selection === "all" || state.selection === s.squad;
      if (s.rankId >= 3) {
        // Subtle pulsing commander aura ring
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
      ctx.strokeStyle = "rgba(239, 68, 68, 0.65)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(sx, sy + 5, 15, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw crisp 37C Heavy 360° 3D voxel soldier (16 headings x 4 walk poses, 37x56 cell, anchor 18.5, 51.2)
    const cw = 37, ch = 56;
    const hk = angleToHeading16(s.headingAngle);
    const pose = Math.floor(s.walkPhase) % 4;
    ctx.drawImage(sheet, hk * cw, pose * ch, cw, ch, Math.round(sx - 18.5), Math.round(sy - 47), cw, ch);

    // Muzzle flash at aimed rifle barrel
    if (s.muzzleFlash > 0) {
      const fx = Math.round(sx + Math.cos(s.headingAngle) * 19);
      const fy = Math.round(sy - 19 + Math.sin(s.headingAngle) * 11);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(fx - 4, fy - 4, 8, 8);
      ctx.fillStyle = "#f97316";
      ctx.fillRect(fx - 2, fy - 2, 4, 4);
    }

    // Friendly RANK BADGE + HP + XP sliver (crisp & elevated cleanly above 37C helmet & antenna!)
    if (isPlayer) {
      const meta = SQUAD_META[s.squad];
      const rank = RANKS[s.rankId];
      const pillW = 40;
      const pillH = 14;
      const px = Math.round(sx - pillW / 2);
      const py = Math.round(sy - 66);

      // Badge background + squad border (gold border if Squad Leader)
      ctx.fillStyle = "rgba(12, 17, 14, 0.90)";
      ctx.fillRect(px, py, pillW, pillH);
      ctx.strokeStyle = s.isLeader ? "#facc15" : meta.color;
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, pillW - 1, pillH - 1);

      // Pixel-crisp gold chevron / bar icon on left
      drawRankInsigniaPx(px + 2, py + 2, s.rankId);

      // Rank code text on right
      ctx.fillStyle = s.isLeader ? "#fef08a" : "#fde047";
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "left";
      ctx.fillText(rank.code, px + 13, py + 10);

      // Squad Leader tiny gold star pip above badge
      if (s.isLeader) {
        ctx.fillStyle = "#facc15";
        ctx.fillRect(sx - 2, py - 4, 4, 3);
      }

      // Cover shield indicator on right of badge
      if (s.inCover) {
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(px + pillW + 2, py + 2, 5, 7);
        ctx.fillStyle = "#e0f2fe";
        ctx.fillRect(px + pillW + 3, py + 3, 3, 3);
      }

      // HP bar + XP sliver directly under badge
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
    } else {
      // Compact enemy HP bar
      const bw = 24;
      const bx = Math.round(sx - bw / 2);
      const by = Math.round(sy - 54);
      ctx.fillStyle = "rgba(15, 10, 10, 0.85)";
      ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(bx, by, Math.round(bw * clamp(s.hp / s.maxHp, 0, 1)), 3);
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

    // Depth-sort all living units by Y for clean top-down overlap
    const drawList = [];
    if (state.tank && state.tank.alive) drawList.push(state.tank);
    for (const s of state.soldiers) if (s.alive) drawList.push(s);
    for (const e of state.enemies) if (e.alive) drawList.push(e);
    drawList.sort((a, b) => a.y - b.y);

    for (const ent of drawList) {
      if (ent.kind === "tank") drawTankEntity(ent);
      else drawSoldierEntity(ent);
    }

    // Projectiles
    for (const p of state.projectiles) {
      if (p.isShell) {
        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = p.team === "player" ? "#fde047" : "#f87171";
        ctx.lineWidth = 2;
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
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Floating callouts (PROMOTED! CPL, +REQ, FOCUS FIRE!)
    for (const ft of state.floatTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(ft.ttl / ft.maxTtl * 1.4, 0, 1);
      ctx.font = ft.big ? "900 12px monospace" : "bold 10px monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#0b0f0a";
      ctx.fillText(ft.text, Math.round(ft.x) + 1, Math.round(ft.y) + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
      ctx.restore();
    }

    ctx.restore();
  }

  // =========================================================================
  // HUD DOM SYNC
  // =========================================================================
  let lastHudSync = 0;
  function updateHudDOM() {
    document.getElementById("hud-wave").textContent = `WAVE ${state.wave}/${MAX_WAVES}`;
    const aliveEnemies = state.enemies.filter(e => e.alive).length;
    document.getElementById("hud-enemies").textContent = `FOES: ${aliveEnemies}`;
    document.getElementById("hud-req").textContent = `REQ: ${state.req}`;
    document.getElementById("hud-score").textContent = `KILLS: ${state.kills}`;

    const aliveTroops = state.soldiers.filter(s => s.alive).length;
    document.getElementById("all-summary").textContent = `${state.tank && state.tank.alive ? "1C + " : ""}${aliveTroops}`;

    if (state.tank) {
      const pct = clamp((state.tank.hp / state.tank.maxHp) * 100, 0, 100);
      document.getElementById("tank-hp-fill").style.width = pct.toFixed(0) + "%";
      document.getElementById("tank-hp-txt").textContent = state.tank.alive ? `${state.tank.hp}/${state.tank.maxHp}` : "DESTROYED";
    }

    const reinfBtn = document.getElementById("ord-reinforce");
    reinfBtn.disabled = state.req < REINFORCE_COST;

    for (const sq of ["alpha", "bravo"]) {
      const grid = document.getElementById(sq + "-members");
      const slots = [0, 1, 2, 3].map(idx => {
        const m = state.soldiers.find(s => s.squad === sq && s.slotIdx === idx && s.alive);
        if (!m) {
          return `<div class="mem-pill dead"><div class="mem-top"><span class="mem-rank">KIA</span><span class="mem-chev">—</span></div><div class="mem-hp"><div class="mem-hp-bar" style="width:0%"></div></div></div>`;
        }
        const r = RANKS[m.rankId];
        const hpPct = Math.round(clamp((m.hp / m.maxHp) * 100, 0, 100));
        const col = hpPct > 50 ? "#4ade80" : hpPct > 25 ? "#facc15" : "#ef4444";
        return `<div class="mem-pill ${m.isLeader ? "leader" : ""}"><div class="mem-top"><span class="mem-rank">${r.code}</span><span class="mem-chev">${r.chevText}</span></div><div class="mem-hp"><div class="mem-hp-bar" style="width:${hpPct}%;background:${col}"></div></div></div>`;
      });
      grid.innerHTML = slots.join("");
    }
  }

  // =========================================================================
  // EVENT WIRING (DESKTOP CLICK + HOTKEYS + PHONE TOUCH)
  // =========================================================================
  canvas.addEventListener("pointerdown", (e) => {
    if (state.mode !== "play") return;
    e.preventDefault();
    const w = screenToWorld(e.clientX, e.clientY);
    issueMapCommand(w.x, w.y);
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
    showBanner("WAVE 1 — TAP MAP TO COMMAND!");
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
    else if (k === "1") selectUnit("tank");
    else if (k === "2") selectUnit("alpha");
    else if (k === "3") selectUnit("bravo");
    else if (k === "e") handleQuickOrder("escort");
    else if (k === "c") handleQuickOrder("cover");
    else if (k === "v") handleQuickOrder("advance");
    else if (k === "f") handleQuickOrder("form");
    else if (k === "r") handleQuickOrder("reinforce");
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
        updateTank(state.tank, dt);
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

  // Boot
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
