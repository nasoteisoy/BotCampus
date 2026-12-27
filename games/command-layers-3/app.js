(function (global) {
  "use strict";

  const { WORLD_W, WORLD_H, LEVELS } = global.CL3_LEVELS;
  const { createBattleState, issueOrder, stepSim, aliveCount } = global.CL3_SIM;
  const { renderBattle } = global.CL3_RENDER;
  const audio = global.CL3_AUDIO;

  const STORAGE_KEY = "cl3_platoon_progress_v1";

  const ACTION_META = {
    move: { label: "Move", hint: "Tap destination (fast relocate; use olive cover)" },
    hold: { label: "Hold", hint: "Tap spot to dig in (+cover & accuracy)" },
    suppress: { label: "Suppress", hint: "Tap enemy or zone to pin with LMG fire" },
    overwatch: { label: "Overwatch", hint: "Tap vantage point to ambush moving enemies" },
    assault: { label: "Assault", hint: "Tap enemy or building to breach at close range" }
  };

  let progress = loadProgress();
  let state = null;
  let currentLevelIdx = 0;
  let selectedSquadId = "blue_0";
  let selectedAction = "move";
  let debriefShown = false;

  // Camera state
  const camera = { scale: 1, tx: 0, ty: 0, minScale: 0.3, maxScale: 2.5 };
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

  function fitCamera() {
    const pad = 12;
    const sx = (canvasW - pad * 2) / WORLD_W;
    const sy = (canvasH - pad * 2) / WORLD_H;
    camera.scale = Math.min(sx, sy);
    camera.minScale = camera.scale * 0.85;
    camera.tx = (canvasW - WORLD_W * camera.scale) / 2;
    camera.ty = (canvasH - WORLD_H * camera.scale) / 2;
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - camera.tx) / camera.scale,
      y: (sy - camera.ty) / camera.scale
    };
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
    btnSpeed.textContent = "1x";
    btnSpeed.classList.remove("fast");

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
    if (paused) {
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

    // Prompt line
    const selSq = state.squads.find((s) => s.id === selectedSquadId);
    const meta = ACTION_META[selectedAction];
    if (selSq) {
      orderPrompt.innerHTML =
        "<strong>" + selSq.name + " → " + meta.label + "</strong> · " + meta.hint;
    }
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
  let camStartTx = 0;
  let camStartTy = 0;
  let wasDragged = false;

  canvas.addEventListener("pointerdown", (e) => {
    if (!state || !briefModal.classList.contains("hidden")) return;
    audio.unlock();
    pointerDown = true;
    wasDragged = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    camStartTx = camera.tx;
    camStartTy = camera.ty;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!pointerDown) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (Math.hypot(dx, dy) > 9) {
      wasDragged = true;
      camera.tx = camStartTx + dx;
      camera.ty = camStartTy + dy;
    }
  });

  canvas.addEventListener("pointerup", (e) => {
    if (!pointerDown) return;
    pointerDown = false;
    if (wasDragged || !state || state.result) return;

    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const w = screenToWorld(sx, sy);

    // Check if player tapped directly on a DIFFERENT friendly squad to select it
    for (let i = 0; i < state.squads.length; i++) {
      const sq = state.squads[i];
      if (sq.team === "blue" && aliveCount(sq) > 0 && sq.id !== selectedSquadId) {
        if (Math.hypot(w.x - sq.x, w.y - sq.y) <= 28) {
          selectedSquadId = sq.id;
          audio.select();
          syncHud();
          return;
        }
      }
    }

    // Issue the selected action to the selected squad at (w.x, w.y)
    if (issueOrder(state, selectedSquadId, selectedAction, w.x, w.y)) {
      audio.order();
      const sq = state.squads.find((s) => s.id === selectedSquadId);
      if (sq) showToast(sq.name + " → " + ACTION_META[selectedAction].label);
      syncHud();
    }
  });

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const newScale = Math.max(camera.minScale, Math.min(camera.maxScale, camera.scale * factor));
    const ratio = newScale / camera.scale;
    camera.tx = mx - (mx - camera.tx) * ratio;
    camera.ty = my - (my - camera.ty) * ratio;
    camera.scale = newScale;
  }, { passive: false });

  // Action buttons
  actionButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      audio.unlock();
      audio.select();
      selectedAction = btn.dataset.action;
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
    state.speed = state.speed === 1 ? 2 : 1;
    btnSpeed.textContent = state.speed + "x";
    btnSpeed.classList.toggle("fast", state.speed === 2);
  });
  btnFit.addEventListener("click", fitCamera);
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
    if (e.key === "1") { selectedSquadId = "blue_0"; syncHud(); }
    else if (e.key === "2") { selectedSquadId = "blue_1"; syncHud(); }
    else if (e.key === "3") { selectedSquadId = "blue_2"; syncHud(); }
    else if (e.key.toLowerCase() === "q") { selectedAction = "move"; syncHud(); }
    else if (e.key.toLowerCase() === "w") { selectedAction = "hold"; syncHud(); }
    else if (e.key.toLowerCase() === "e") { selectedAction = "suppress"; syncHud(); }
    else if (e.key.toLowerCase() === "r") { selectedAction = "overwatch"; syncHud(); }
    else if (e.key.toLowerCase() === "t") { selectedAction = "assault"; syncHud(); }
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
        accum += rawDt * state.speed;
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
      renderBattle(ctx, canvasW, canvasH, camera, state, selectedSquadId, ts / 1000);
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
    worldToCanvasPoint: (wx, wy) => ({
      x: wx * camera.scale + camera.tx,
      y: wy * camera.scale + camera.ty
    })
  };

  renderCampaign();
  requestAnimationFrame(loop);
})(window);
