(function (global) {
  "use strict";

  const { WORLD_W, WORLD_H, LEVELS } = global.CL3_LEVELS;
  const { createBattleState, issueOrder, stepSim, aliveCount } = global.CL3_SIM;
  const { renderBattle } = global.CL3_RENDER;
  const audio = global.CL3_AUDIO;

  const STORAGE_KEY = "cl3_platoon_progress_v1";

  const ACTION_META = {
    move: { label: "Move", hint: "Tap destination (fast relocate; use olive cover)", desc: "Move fast to a spot — low fire while running, use cover." },
    hold: { label: "Hold", hint: "Tap spot to dig in (+cover & accuracy)", desc: "Dig in behind cover — +50% defense & steady accurate fire." },
    suppress: { label: "Suppress", hint: "Tap enemy or zone to pin with LMG fire", desc: "Tap an enemy to pin them — cuts enemy fire by 70%." },
    overwatch: { label: "Overwatch", hint: "Tap vantage point to ambush moving enemies", desc: "Tap a spot to watch a lane — ambushes moving enemies." },
    assault: { label: "Assault", hint: "Tap enemy or building to breach at close range", desc: "Tap an enemy/building to storm up close — Suppress first!" }
  };

  // Hint cues: the combo each level teaches, as numbered map rings.
  const HINT_CUES = {
    1: [
      { x: 350, y: 315, r: 58, color: "blue", step: 1 },
      { x: 700, y: 370, r: 62, color: "blue", step: 1 },
      { x: 505, y: 176, r: 46, color: "green", step: 2 }
    ],
    2: [
      { x: 500, y: 122, r: 44, color: "red", step: 1 },
      { x: 215, y: 245, r: 60, color: "blue", step: 2 },
      { x: 785, y: 250, r: 58, color: "blue", step: 2 }
    ],
    3: [
      { x: 500, y: 300, r: 44, color: "green", step: 1 },
      { x: 400, y: 322, r: 46, color: "gold", step: 2 },
      { x: 600, y: 322, r: 46, color: "gold", step: 2 }
    ],
    4: [
      { x: 500, y: 160, r: 70, color: "red", step: 1 },
      { x: 500, y: 160, r: 92, color: "blue", step: 2 }
    ],
    5: [
      { x: 640, y: 400, r: 50, color: "gold", step: 1 },
      { x: 275, y: 335, r: 48, color: "blue", step: 2 },
      { x: 270, y: 150, r: 66, color: "red", step: 3 }
    ],
    6: [
      { x: 215, y: 122, r: 46, color: "red", step: 1 },
      { x: 790, y: 300, r: 50, color: "gold", step: 2 },
      { x: 325, y: 295, r: 54, color: "blue", step: 3 },
      { x: 534, y: 178, r: 70, color: "red", step: 4 }
    ]
  };

  const SPEED_STEPS = [0.5, 1, 2];

  let progress = loadProgress();
  let state = null;
  let currentLevelIdx = 0;
  let selectedSquadId = "blue_0";
  let selectedAction = "move";
  let debriefShown = false;

  // Camera state
  const camera = { scale: 1, tx: 0, ty: 0, panX: 0, panY: 0, rot: 0, minScale: 0.3, maxScale: 2.5 };
  let slowMo = false;
  let hintUntil = 0;
  let preview = null;
  let assaultTipTimer = null;
  let canvasW = 800;
  let canvasH = 500;
  let dpr = 1;

  // DOM refs
  const campaignScreen = document.getElementById("campaign-screen");
  const battleScreen = document.getElementById("battle-screen");
  const levelGrid = document.getElementById("level-grid");

  const hudLevelNum = document.getElementById("hud-level-num");
  const hudLevelName = document.getElementById("hud-level-name");
  const hudObjective = document.getElementById("hud-objective");
  const hudClock = document.getElementById("hud-clock");
  const orderPrompt = document.getElementById("order-prompt");
  const pauseBanner = document.getElementById("pause-banner");
  const comboToast = document.getElementById("combo-toast");

  const squadBar = document.getElementById("squad-bar");
  const actionButtons = Array.from(document.querySelectorAll(".action-btn"));

  const btnPlayPause = document.getElementById("btn-play-pause");
  const playIcon = document.getElementById("play-icon");
  const playLabel = document.getElementById("play-label");
  const btnSpeed = document.getElementById("btn-speed");
  const btnFit = document.getElementById("btn-fit");
  const btnMute = document.getElementById("btn-mute");
  const iconSoundOn = document.getElementById("icon-sound-on");
  const iconSoundOff = document.getElementById("icon-sound-off");

  const briefModal = document.getElementById("brief-modal");
  const briefKicker = document.getElementById("brief-kicker");
  const briefTitle = document.getElementById("brief-title");
  const briefGoal = document.getElementById("brief-goal");
  const briefCombo = document.getElementById("brief-combo");
  const briefWhyFail = document.getElementById("brief-why-fail");

  const debriefModal = document.getElementById("debrief-modal");
  const debriefKicker = document.getElementById("debrief-kicker");
  const debriefTitle = document.getElementById("debrief-title");
  const debriefStars = document.getElementById("debrief-stars");
  const debriefLesson = document.getElementById("debrief-lesson");
  const debriefStats = document.getElementById("debrief-stats");
  const btnDebriefNext = document.getElementById("btn-debrief-next");

  const doctrineDrawer = document.getElementById("doctrine-drawer");
  const drawerMissionBox = document.getElementById("drawer-mission-box");
  const drawerMissionCombo = document.getElementById("drawer-mission-combo");
  const drawerMissionText = document.getElementById("drawer-mission-text");

  const canvasWrap = document.getElementById("canvas-wrap");
  const canvas = document.getElementById("battle-canvas");
  const ctx = canvas.getContext("2d");

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch (_) {}
  }

  function renderCampaign() {
    levelGrid.innerHTML = "";
    LEVELS.forEach((lvl, idx) => {
      const stars = progress[lvl.id] || 0;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "level-card";
      card.dataset.levelId = String(lvl.id);

      let starsHtml = "";
      for (let s = 1; s <= 3; s++) {
        starsHtml += s <= stars ? "★" : '<span class="star-empty">★</span>';
      }

      card.innerHTML =
        '<div class="level-card-top">' +
          '<span class="level-op">' + lvl.code + "</span>" +
          '<span class="level-stars" aria-label="' + stars + ' of 3 stars">' + starsHtml + "</span>" +
        "</div>" +
        '<h2 class="level-card-title">' + lvl.name + "</h2>" +
        '<span class="level-combo-pill">' + lvl.comboTag + "</span>" +
        '<p class="level-card-desc">' + lvl.tagline + "</p>";

      card.addEventListener("click", () => {
        audio.unlock();
        audio.select();
        startLevel(idx);
      });
      levelGrid.appendChild(card);
    });
  }

  function showCampaign() {
    state = null;
    briefModal.classList.add("hidden");
    debriefModal.classList.add("hidden");
    battleScreen.classList.add("hidden");
    campaignScreen.classList.remove("hidden");
    renderCampaign();
  }

  function resizeCanvas() {
    const rect = canvasWrap.getBoundingClientRect();
    canvasW = Math.max(100, Math.floor(rect.width));
    canvasH = Math.max(100, Math.floor(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(canvasW * dpr);
    canvas.height = Math.floor(canvasH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fitCamera();
  }

  function isPortraitView() {
    return canvasH > canvasW * 1.08;
  }

  function fitCamera() {
    const pad = 8;
    // Portrait phones: turn the wide map so its long side runs down the screen,
    // filling the tall viewport instead of leaving tan bands.
    const portrait = isPortraitView();
    camera.rot = portrait ? Math.PI / 2 : 0;
    const bw = portrait ? WORLD_H : WORLD_W;
    const bh = portrait ? WORLD_W : WORLD_H;
    camera.scale = Math.min((canvasW - pad * 2) / bw, (canvasH - pad * 2) / bh);
    camera.minScale = camera.scale * 0.7;
    camera.maxScale = camera.scale * 3.2;
    camera.panX = 0;
    camera.panY = 0;
  }

  function worldToCanvasPoint(wx, wy) {
    const dx = wx - WORLD_W / 2;
    const dy = wy - WORLD_H / 2;
    const c = Math.cos(camera.rot);
    const sn = Math.sin(camera.rot);
    const rx = dx * c - dy * sn;
    const ry = dx * sn + dy * c;
    return {
      x: canvasW / 2 + camera.panX + rx * camera.scale,
      y: canvasH / 2 + camera.panY + ry * camera.scale
    };
  }

  function screenToWorld(sx, sy) {
    const rx = (sx - canvasW / 2 - camera.panX) / camera.scale;
    const ry = (sy - canvasH / 2 - camera.panY) / camera.scale;
    const c = Math.cos(camera.rot);
    const sn = Math.sin(camera.rot);
    return {
      x: rx * c + ry * sn + WORLD_W / 2,
      y: -rx * sn + ry * c + WORLD_H / 2
    };
  }

  // Generous touch radius: at least ~50 world units, and at least ~40 screen px.
  function touchRadius(worldUnits, screenPx) {
    return Math.max(worldUnits, screenPx / Math.max(0.05, camera.scale));
  }

  function coverSpots() {
    if (!state) return [];
    const lvl = state.level;
    const enemies = state.squads.filter((s) => s.team === "red" && aliveCount(s) > 0);
    function away(x, y) {
      let ex = 0, ey = 0;
      enemies.forEach((e) => { ex += e.x; ey += e.y; });
      if (!enemies.length) return { x: 0, y: 1 };
      ex /= enemies.length; ey /= enemies.length;
      const dx = x - ex, dy = y - ey;
      const len = Math.hypot(dx, dy) || 1;
      return { x: dx / len, y: dy / len };
    }
    const spots = [];
    lvl.groves.forEach((g) => spots.push({ x: g.x, y: g.y, kind: "grove" }));
    lvl.walls.forEach((w) => {
      const mx = (w.x1 + w.x2) / 2;
      const my = (w.y1 + w.y2) / 2;
      const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
      let px = -(w.y2 - w.y1) / len;
      let py = (w.x2 - w.x1) / len;
      const d = away(mx, my);
      if (px * d.x + py * d.y < 0) { px = -px; py = -py; }
      spots.push({ x: mx + px * 24, y: my + py * 24, kind: "wall" });
    });
    lvl.buildings.forEach((b) => {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      if (b.garrisonable) spots.push({ x: cx, y: cy, kind: "building" });
      else {
        const d = away(cx, cy);
        const off = Math.max(b.w, b.h) / 2 + 22;
        spots.push({ x: cx + d.x * off, y: cy + d.y * off, kind: "building" });
      }
    });
    return spots;
  }

  function nearestEnemy(x, y, radius) {
    let best = null;
    let bestD = radius;
    state.squads.forEach((e) => {
      if (e.team !== "red" || aliveCount(e) === 0) return;
      if (e.aiDelay > state.elapsed) return;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d <= bestD) { bestD = d; best = e; }
    });
    return best;
  }

  // Magnetic snap for the chosen action.
  function snapTarget(action, x, y) {
    const radius = touchRadius(50, 40);
    if (action === "suppress" || action === "assault") {
      const e = nearestEnemy(x, y, radius);
      if (e) return { x: e.x, y: e.y, snapped: true, enemy: e };
      return { x, y, snapped: false, enemy: null };
    }
    let best = null;
    let bestD = radius;
    coverSpots().forEach((c) => {
      const d = Math.hypot(c.x - x, c.y - y);
      if (d <= bestD) { bestD = d; best = c; }
    });
    if (best) return { x: best.x, y: best.y, snapped: true, enemy: null };
    return { x, y, snapped: false, enemy: null };
  }

  function findFriendlyAt(w, radius) {
    let best = null;
    let bestD = radius;
    state.squads.forEach((sq) => {
      if (sq.team !== "blue" || aliveCount(sq) === 0) return;
      const d = Math.hypot(w.x - sq.x, w.y - sq.y);
      if (d <= bestD) { bestD = d; best = sq; }
    });
    return best;
  }

  function setSlowMo(on) {
    slowMo = !!on && !!state && !state.paused && !state.result;
    const b = document.getElementById("slowmo-banner");
    b.classList.toggle("hidden", !slowMo);
    if (slowMo) pauseBanner.classList.add("hidden");
  }

  function enterSlowMoIfLive() {
    if (state && !state.paused && !state.result) setSlowMo(true);
  }

  function showAssaultTip() {
    const tip = document.getElementById("assault-tip");
    tip.classList.remove("hidden");
    if (assaultTipTimer) clearTimeout(assaultTipTimer);
    assaultTipTimer = setTimeout(() => tip.classList.add("hidden"), 3800);
  }

  function placeOrder(squadId, action, x, y) {
    const snap = snapTarget(action, x, y);
    const ok = issueOrder(state, squadId, action, snap.x, snap.y);
    if (!ok) return false;
    audio.order();
    const sq = state.squads.find((s) => s.id === squadId);
    if (sq) showToast(sq.name + " → " + ACTION_META[action].label);
    if (action === "assault" && state.level.id >= 4) {
      const e = snap.enemy || nearestEnemy(snap.x, snap.y, 80);
      if (e && (e.inBuilding || e.role === "garrison" || e.role === "mg") && e.suppression < 65) showAssaultTip();
    }
    setSlowMo(false);
    syncHud();
    return true;
  }

  function startLevel(idx) {
    currentLevelIdx = idx;
    const lvl = LEVELS[idx];
    state = createBattleState(lvl);
    selectedSquadId = "blue_0";
    selectedAction = idx === 1 ? "suppress" : idx === 2 ? "overwatch" : "move";
    debriefShown = false;

    campaignScreen.classList.add("hidden");
    battleScreen.classList.remove("hidden");
    debriefModal.classList.add("hidden");

    hudLevelNum.textContent = lvl.code;
    hudLevelName.textContent = lvl.name;
    hudObjective.textContent = lvl.objectiveText;
    state.speed = 1;
    btnSpeed.textContent = "1x";
    btnSpeed.classList.remove("fast");
    setSlowMo(false);
    preview = null;
    hintUntil = 0;
    document.getElementById("btn-hint").classList.remove("active");
    document.getElementById("assault-tip").classList.add("hidden");

    // Pre-battle brief
    briefKicker.textContent = lvl.code + " · " + lvl.comboTag.toUpperCase();
    briefTitle.textContent = lvl.name;
    briefGoal.textContent = lvl.briefGoal;
    briefCombo.textContent = lvl.briefCombo;
    briefWhyFail.textContent = lvl.briefWhyFail;
    briefModal.classList.remove("hidden");

    requestAnimationFrame(() => {
      resizeCanvas();
      syncHud();
    });
  }

  function setPaused(paused) {
    if (!state) return;
    state.paused = paused;
    if (!paused) setSlowMo(false);
    if (paused) {
      setSlowMo(false);
      btnPlayPause.classList.add("paused");
      btnPlayPause.classList.remove("running");
      playIcon.textContent = "▶";
      playLabel.textContent = "Play";
      pauseBanner.classList.remove("hidden");
    } else {
      btnPlayPause.classList.remove("paused");
      btnPlayPause.classList.add("running");
      playIcon.textContent = "❚❚";
      playLabel.textContent = "Pause";
      pauseBanner.classList.add("hidden");
    }
  }

  let toastTimer = null;
  function showToast(text) {
    comboToast.textContent = text;
    comboToast.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => comboToast.classList.add("hidden"), 2000);
  }

  function syncHud() {
    if (!state) return;

    // Clock
    const sec = Math.floor(state.elapsed);
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = String(sec % 60).padStart(2, "0");
    hudClock.textContent = mm + ":" + ss;

    // Play/Pause button
    if (state.paused) {
      btnPlayPause.classList.add("paused");
      btnPlayPause.classList.remove("running");
      playIcon.textContent = "▶";
      playLabel.textContent = "Play";
      pauseBanner.classList.remove("hidden");
    } else {
      btnPlayPause.classList.remove("paused");
      btnPlayPause.classList.add("running");
      playIcon.textContent = "❚❚";
      playLabel.textContent = "Pause";
      pauseBanner.classList.add("hidden");
    }

    // Objective live progress
    const redAlive = state.squads.filter((s) => s.team === "red" && aliveCount(s) > 0).length;
    const obj = state.objectives[0];
    if (state.level.winType === "clear_all") {
      hudObjective.textContent = "Hostiles remaining: " + redAlive + " · Hold Crossroads";
    } else if (obj && obj.progress > 0 && !obj.captured) {
      hudObjective.textContent = "Capturing " + obj.label + " (" + Math.round(obj.progress * 100) + "%)";
    } else {
      hudObjective.textContent = state.level.objectiveText + " · Hostiles: " + redAlive;
    }

    // Squad pills
    const blueSquads = state.squads.filter((s) => s.team === "blue");
    if (squadBar.children.length !== blueSquads.length) {
      squadBar.innerHTML = "";
      blueSquads.forEach((sq) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "squad-pill";
        btn.dataset.squadId = sq.id;
        btn.innerHTML =
          '<div class="squad-pill-top">' +
            '<span class="squad-num"><i class="squad-dot"></i><span>' + sq.name + "</span></span>" +
            '<span class="squad-count"></span>' +
          "</div>" +
          '<div class="squad-pill-sub">' +
            '<span class="squad-order-tag"></span>' +
            '<span class="supp-track"><span class="supp-fill"></span></span>' +
          "</div>";
        btn.addEventListener("click", () => {
          audio.unlock();
          audio.select();
          selectedSquadId = sq.id;
          enterSlowMoIfLive();
          syncHud();
        });
        squadBar.appendChild(btn);
      });
    }

    blueSquads.forEach((sq, idx) => {
      const pill = squadBar.children[idx];
      const alive = aliveCount(sq);
      pill.classList.toggle("selected", sq.id === selectedSquadId);
      pill.classList.toggle("dead", alive === 0);

      const cnt = pill.querySelector(".squad-count");
      cnt.textContent = alive + "/" + sq.maxSoldiers;
      cnt.classList.toggle("low", alive <= 3);

      const tag = pill.querySelector(".squad-order-tag");
      const actLabel = sq.order ? sq.order.action : sq.dugIn ? "hold" : "ready";
      tag.textContent = alive === 0 ? "LOST" : actLabel;

      const fill = pill.querySelector(".supp-fill");
      fill.style.width = Math.round(sq.suppression) + "%";
    });

    // Action buttons active state
    actionButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.action === selectedAction);
    });

    // Prompt line + always-visible plain-English action description
    const selSq = state.squads.find((s) => s.id === selectedSquadId);
    const meta = ACTION_META[selectedAction];
    if (selSq) {
      orderPrompt.innerHTML =
        "<strong>" + selSq.name + " → " + meta.label + "</strong> · tap the map, or drag from the squad";
    }
    const desc = document.getElementById("action-desc");
    desc.textContent = meta.desc;
    desc.dataset.action = selectedAction;
    if (slowMo) pauseBanner.classList.add("hidden");
  }

  function showDebrief() {
    if (!state || debriefShown) return;
    debriefShown = true;
    const isWin = state.result === "victory";
    const lvl = state.level;

    let stars = 0;
    if (isWin) {
      const totalBlue = lvl.playerSpawns.reduce((a, b) => a + b.soldiers, 0);
      const lossRatio = state.stats.blueLosses / Math.max(1, totalBlue);
      stars = lossRatio <= 0.22 ? 3 : lossRatio <= 0.5 ? 2 : 1;
      if ((progress[lvl.id] || 0) < stars) {
        progress[lvl.id] = stars;
        saveProgress();
      }
    }

    debriefKicker.textContent = isWin ? lvl.code + " · MISSION ACCOMPLISHED" : lvl.code + " · PLATOON DEFEATED";
    debriefTitle.textContent = isWin ? "Victory" : "Defeat";
    debriefLesson.textContent = isWin ? lvl.winDebrief : lvl.loseDebrief;

    let starHtml = "";
    for (let s = 1; s <= 3; s++) {
      starHtml += s <= stars ? "★" : '<span style="opacity:0.2">★</span>';
    }
    debriefStars.innerHTML = isWin ? starHtml : "";

    const st = state.stats;
    debriefStats.innerHTML =
      statCard(Math.round(st.enemyPinnedSec) + "s", "Enemy Pinned Time") +
      statCard(String(st.overwatchAmbushes), "Overwatch Ambushes") +
      statCard(String(st.coverSaves), "Cover Saves") +
      statCard(String(st.cqbBreaches), "CQB Breaches") +
      statCard(String(st.openGroundLosses), "Open-Ground Losses") +
      statCard(st.blueLosses + " / " + st.redLosses, "Losses (Blue / Red)");

    btnDebriefNext.classList.toggle("hidden", !isWin || currentLevelIdx >= LEVELS.length - 1);
    debriefModal.classList.remove("hidden");
  }

  function statCard(val, lbl) {
    return '<div class="stat-box"><div class="stat-val">' + val + '</div><div class="stat-lbl">' + lbl + "</div></div>";
  }

  function openDoctrine() {
    if (state) {
      drawerMissionBox.classList.remove("hidden");
      drawerMissionCombo.textContent = state.level.code + " · " + state.level.comboTag.toUpperCase();
      drawerMissionText.textContent = state.level.doctrineTip;
    } else {
      drawerMissionBox.classList.add("hidden");
    }
    doctrineDrawer.classList.remove("hidden");
  }

  // ==================== INPUT & CANVAS INTERACTION ====================
  let pointerDown = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let camStartPanX = 0;
  let camStartPanY = 0;
  let wasDragged = false;
  let dragSquadId = null;

  function canvasPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
  }

  function updatePreview(squadId, sx, sy) {
    const w = screenToWorld(sx, sy);
    const snap = snapTarget(selectedAction, w.x, w.y);
    let watchAngle = Math.atan2(snap.y - 0, snap.x - 0);
    if (selectedAction === "overwatch") {
      const near = nearestEnemy(snap.x, snap.y, 1e9);
      watchAngle = near ? Math.atan2(near.y - snap.y, near.x - snap.x) : 0;
    }
    preview = { squadId, x: snap.x, y: snap.y, action: selectedAction, snapped: snap.snapped, watchAngle };
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (!state || !briefModal.classList.contains("hidden")) return;
    audio.unlock();
    pointerDown = true;
    wasDragged = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    camStartPanX = camera.panX;
    camStartPanY = camera.panY;
    dragSquadId = null;
    preview = null;
    if (!state.result) {
      const p = canvasPoint(e);
      const sq = findFriendlyAt(screenToWorld(p.sx, p.sy), touchRadius(34, 30));
      if (sq) dragSquadId = sq.id;
    }
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!pointerDown) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (Math.hypot(dx, dy) > 9) wasDragged = true;
    if (!wasDragged) return;
    if (dragSquadId) {
      const p = canvasPoint(e);
      updatePreview(dragSquadId, p.sx, p.sy);
    } else {
      camera.panX = camStartPanX + dx;
      camera.panY = camStartPanY + dy;
    }
  });

  function endPointer(e, cancelled) {
    if (!pointerDown) return;
    pointerDown = false;
    const startedOn = dragSquadId;
    const dragged = wasDragged;
    const pv = preview;
    dragSquadId = null;
    preview = null;
    if (cancelled || !state || state.result) return;

    const p = canvasPoint(e);
    const w = screenToWorld(p.sx, p.sy);

    // Drag-from-squad: issue the selected action where the thumb lifts
    if (startedOn && dragged) {
      selectedSquadId = startedOn;
      const end = pv || snapTarget(selectedAction, w.x, w.y);
      placeOrder(startedOn, selectedAction, end.x, end.y);
      return;
    }
    if (dragged) return; // camera pan

    // Tap on a friendly squad selects it (generous radius)
    const tapped = findFriendlyAt(w, touchRadius(34, 30));
    if (tapped && tapped.id !== selectedSquadId) {
      selectedSquadId = tapped.id;
      audio.select();
      enterSlowMoIfLive();
      syncHud();
      return;
    }

    // Tap on the map issues the selected action (with magnetic snap)
    placeOrder(selectedSquadId, selectedAction, w.x, w.y);
  }

  canvas.addEventListener("pointerup", (e) => endPointer(e, false));
  canvas.addEventListener("pointercancel", (e) => endPointer(e, true));

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const newScale = Math.max(camera.minScale, Math.min(camera.maxScale, camera.scale * factor));
    const ratio = newScale / camera.scale;
    const ox = mx - canvasW / 2;
    const oy = my - canvasH / 2;
    camera.panX = ox - (ox - camera.panX) * ratio;
    camera.panY = oy - (oy - camera.panY) * ratio;
    camera.scale = newScale;
  }, { passive: false });

  // Action buttons
  actionButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      audio.unlock();
      audio.select();
      selectedAction = btn.dataset.action;
      enterSlowMoIfLive();
      syncHud();
    });
  });

  // Top bar buttons
  document.getElementById("btn-back-campaign").addEventListener("click", showCampaign);
  btnPlayPause.addEventListener("click", () => {
    audio.unlock();
    if (state) setPaused(!state.paused);
  });
  btnSpeed.addEventListener("click", () => {
    if (!state) return;
    const i = SPEED_STEPS.indexOf(state.speed);
    state.speed = SPEED_STEPS[(i + 1) % SPEED_STEPS.length];
    btnSpeed.textContent = state.speed + "x";
    btnSpeed.classList.toggle("fast", state.speed === 2);
    setSlowMo(false);
  });
  btnFit.addEventListener("click", fitCamera);
  document.getElementById("btn-hint").addEventListener("click", () => {
    if (!state) return;
    audio.unlock();
    hintUntil = performance.now() / 1000 + 4;
    document.getElementById("btn-hint").classList.add("active");
    setTimeout(() => document.getElementById("btn-hint").classList.remove("active"), 4000);
  });
  btnMute.addEventListener("click", () => {
    audio.setMuted(!audio.isMuted());
    iconSoundOn.classList.toggle("hidden", audio.isMuted());
    iconSoundOff.classList.toggle("hidden", !audio.isMuted());
  });
  document.getElementById("btn-doctrine").addEventListener("click", openDoctrine);
  document.getElementById("btn-campaign-doctrine").addEventListener("click", openDoctrine);
  document.getElementById("btn-close-doctrine").addEventListener("click", () => doctrineDrawer.classList.add("hidden"));
  doctrineDrawer.addEventListener("click", (e) => {
    if (e.target === doctrineDrawer) doctrineDrawer.classList.add("hidden");
  });

  // Brief buttons
  document.getElementById("btn-brief-back").addEventListener("click", showCampaign);
  document.getElementById("btn-brief-start").addEventListener("click", () => {
    audio.unlock();
    audio.select();
    briefModal.classList.add("hidden");
    setPaused(true);
    syncHud();
  });

  // Debrief buttons
  document.getElementById("btn-debrief-campaign").addEventListener("click", showCampaign);
  document.getElementById("btn-debrief-retry").addEventListener("click", () => startLevel(currentLevelIdx));
  btnDebriefNext.addEventListener("click", () => {
    if (currentLevelIdx + 1 < LEVELS.length) startLevel(currentLevelIdx + 1);
    else showCampaign();
  });

  // Desktop keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    if (!state || !briefModal.classList.contains("hidden")) return;
    if (e.key === "1") { selectedSquadId = "blue_0"; enterSlowMoIfLive(); syncHud(); }
    else if (e.key === "2") { selectedSquadId = "blue_1"; enterSlowMoIfLive(); syncHud(); }
    else if (e.key === "3") { selectedSquadId = "blue_2"; enterSlowMoIfLive(); syncHud(); }
    else if (e.key.toLowerCase() === "q") { selectedAction = "move"; enterSlowMoIfLive(); syncHud(); }
    else if (e.key.toLowerCase() === "w") { selectedAction = "hold"; enterSlowMoIfLive(); syncHud(); }
    else if (e.key.toLowerCase() === "e") { selectedAction = "suppress"; enterSlowMoIfLive(); syncHud(); }
    else if (e.key.toLowerCase() === "r") { selectedAction = "overwatch"; enterSlowMoIfLive(); syncHud(); }
    else if (e.key.toLowerCase() === "t") { selectedAction = "assault"; enterSlowMoIfLive(); syncHud(); }
    else if (e.code === "Space") { e.preventDefault(); setPaused(!state.paused); }
  });

  window.addEventListener("resize", () => {
    if (!battleScreen.classList.contains("hidden")) resizeCanvas();
  });

  // Main fixed-step loop
  let lastTs = performance.now();
  let accum = 0;
  let hudTick = 0;
  const FIXED_DT = 1 / 30;

  function loop(ts) {
    const rawDt = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;

    if (state) {
      if (!state.paused && !state.result) {
        accum += rawDt * (slowMo ? 0.2 : state.speed);
        let steps = 0;
        while (accum >= FIXED_DT && steps < 6) {
          stepSim(state, FIXED_DT);
          accum -= FIXED_DT;
          steps++;
        }
        hudTick += rawDt;
        if (hudTick >= 0.14) {
          hudTick = 0;
          syncHud();
        }
        if (state.result) {
          syncHud();
          showDebrief();
        }
      }
      if (hintUntil && ts / 1000 > hintUntil) hintUntil = 0;
      renderBattle(ctx, canvasW, canvasH, camera, state, selectedSquadId, ts / 1000, {
        action: selectedAction,
        showTargets: !state.result,
        coverSpots: coverSpots(),
        preview,
        hint: hintUntil ? { until: hintUntil, cues: HINT_CUES[state.level.id] || [] } : null
      });
    }

    requestAnimationFrame(loop);
  }

  // Expose light test hook for automated verification
  global.CL3_APP = {
    getState: () => state,
    startLevel,
    setPaused,
    issueOrder: (sqId, act, x, y) => {
      if (!state) return false;
      const ok = issueOrder(state, sqId, act, x, y);
      syncHud();
      return ok;
    },
    worldToCanvasPoint,
    getCamera: () => ({ scale: camera.scale, rot: camera.rot, panX: camera.panX, panY: camera.panY, w: canvasW, h: canvasH }),
    getUi: () => ({ selectedSquadId, selectedAction, slowMo, speed: state ? state.speed : null, hintUntil }),
    snapTarget,
    coverSpots
  };

  renderCampaign();
  requestAnimationFrame(loop);
})(window);
