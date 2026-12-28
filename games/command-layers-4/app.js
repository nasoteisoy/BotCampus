(function (global) {
  "use strict";

  const { ACTION_DEFS } = global.CL4Units;
  const { BattlefieldSim, dist } = global.CL4Sim;
  const { LevelSquadDirector } = global.CL4Script;
  const { SciFiRenderer } = global.CL4Render;

  const canvas = document.getElementById("battlefield");
  const stepPill = document.getElementById("step-pill");
  const btnPause = document.getElementById("btn-pause");
  const btnSpeed = document.getElementById("btn-speed");
  const btnMute = document.getElementById("btn-mute");

  const captainPanel = document.getElementById("captain-panel");
  const captainTag = document.getElementById("captain-tag");
  const captainText = document.getElementById("captain-text");
  const btnSkipStep = document.getElementById("btn-skip-step");
  const btnToggleCap = document.getElementById("btn-toggle-cap");

  const selectionStatus = document.getElementById("selection-status");
  const actionDescText = document.getElementById("action-desc-text");
  const actionButtonsEl = document.getElementById("action-buttons");

  const victoryOverlay = document.getElementById("victory-overlay");
  const btnReplay = document.getElementById("btn-replay");
  const btnInspect = document.getElementById("btn-inspect");

  const sim = new BattlefieldSim();
  const renderer = new SciFiRenderer(canvas);
  const speeds = [0.5, 1.0, 2.0];
  let speedIdx = 0; // speeds[0] = 0.5x default

  const dragState = {
    pointerDown: false,
    dragging: false,
    startX: 0,
    startY: 0,
    wx: 0,
    wy: 0
  };

  let latestUi = null;

  const director = new LevelSquadDirector(sim, (ui) => {
    latestUi = ui;
    renderUi(ui);
  });

  function renderUi(ui) {
    stepPill.textContent = ui.missionComplete
      ? "COMPLETE"
      : ui.act + " · " + (ui.stepIndex + 1) + "/" + ui.totalSteps;

    captainTag.textContent = ui.captainTag;
    captainTag.classList.toggle("behavior", !!ui.captainIsBehavior);
    captainText.innerHTML = ui.captainText;

    if (ui.flashCaptain) {
      captainPanel.classList.remove("flash");
      void captainPanel.offsetWidth;
      captainPanel.classList.add("flash");
      setTimeout(() => captainPanel.classList.remove("flash"), 850);
    }

    victoryOverlay.classList.toggle("hidden", !ui.missionComplete);

    // Rebuild unlocked command buttons (progressive 1 -> 9)
    actionButtonsEl.innerHTML = "";
    for (const actId of ui.unlockedActions) {
      const def = ACTION_DEFS[actId];
      if (!def) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "act-btn";
      btn.dataset.action = actId;
      if (sim.activeAction === actId) btn.classList.add("selected");
      if (ui.recommendedAction === actId) btn.classList.add("recommended");

      btn.innerHTML =
        '<span class="act-dot" style="background:' + def.color + '"></span>' +
        '<svg viewBox="0 0 24 24" aria-hidden="true">' + def.icon + "</svg>" +
        "<span>" + def.label + "</span>";

      btn.addEventListener("click", () => {
        sim.activeAction = actId;
        updateActionBarState();
      });
      actionButtonsEl.appendChild(btn);
    }

    updateActionBarState();
  }

  function updateActionBarState() {
    const sq = sim.getSquad(sim.selectedSquadId);
    const def = ACTION_DEFS[sim.activeAction];
    if (sq && sq.alive) {
      selectionStatus.textContent = sq.callsign + " · " + (def ? def.label : "");
    } else {
      selectionStatus.textContent = "Tap your blue squad on the field";
    }
    actionDescText.textContent = def ? def.shortDesc : "";

    const btns = actionButtonsEl.querySelectorAll(".act-btn");
    btns.forEach((b) => {
      b.classList.toggle("selected", b.dataset.action === sim.activeAction);
    });
  }

  function getCanvasPos(ev) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top
    };
  }

  function findPlayerSquadAt(wx, wy) {
    let best = null;
    let bestD = 48; // generous 48-unit touch hitbox
    for (const sq of sim.squads) {
      if (!sq.alive || sq.faction !== "player") continue;
      const d = dist(wx, wy, sq.x, sq.y);
      if (d < bestD) {
        bestD = d;
        best = sq;
      }
    }
    return best;
  }

  function findAllyAt(wx, wy) {
    let best = null;
    let bestD = 48;
    for (const sq of sim.squads) {
      if (!sq.alive || sq.faction !== "ally") continue;
      const d = dist(wx, wy, sq.x, sq.y);
      if (d < bestD) {
        bestD = d;
        best = sq;
      }
    }
    return best;
  }

  let allyHintTimer = 0;
  function showAllyHint(ally) {
    // Bottom hint bar only (no map clutter): allied squads are AI controlled.
    selectionStatus.textContent = ally.callsign + " · Allied squad, AI controlled";
    clearTimeout(allyHintTimer);
    allyHintTimer = setTimeout(updateActionBarState, 2200);
  }

  function findEnemyAt(wx, wy) {
    let best = null;
    let bestD = 54;
    // r9: no Fog of War — every alive enemy on the map can be tapped.
    for (const sq of sim.squads) {
      if (!sq.alive || sq.faction !== "enemy") continue;
      const d = dist(wx, wy, sq.x, sq.y);
      if (d < bestD) {
        bestD = d;
        best = sq;
      }
    }
    return best;
  }

  function commitOrderAt(wx, wy) {
    const sq = sim.getSquad(sim.selectedSquadId) || sim.getSquad("alpha1");
    if (!sq || !sq.alive) return;
    sim.selectedSquadId = sq.id;

    // Magnetic snap to current gold objective beacon if tapping reasonably close!
    let tx = wx;
    let ty = wy;
    let enemyId = null;

    const hitEnemy = findEnemyAt(wx, wy);
    if (hitEnemy) {
      enemyId = hitEnemy.id;
      tx = hitEnemy.x;
      ty = hitEnemy.y;
    } else if (director.beacon && dist(wx, wy, director.beacon.x, director.beacon.y) < director.beacon.r + 48) {
      tx = director.beacon.x;
      ty = director.beacon.y;
      if (director.beacon.enemyId) enemyId = director.beacon.enemyId;
    }

    sim.issueOrder(sq.id, sim.activeAction, { x: tx, y: ty, enemyId });
    director.onPlayerOrder({
      squadId: sq.id,
      action: sim.activeAction,
      x: tx,
      y: ty,
      enemyId
    });
    updateActionBarState();
  }

  // Direct on-screen RTS tap & drag-from-squad controls
  canvas.addEventListener("pointerdown", (ev) => {
    canvas.setPointerCapture(ev.pointerId);
    const pos = getCanvasPos(ev);
    const w = renderer.screenToWorld(pos.x, pos.y);
    dragState.pointerDown = true;
    dragState.dragging = false;
    dragState.startX = pos.x;
    dragState.startY = pos.y;
    dragState.wx = w.x;
    dragState.wy = w.y;

    const hitSq = findPlayerSquadAt(w.x, w.y);
    if (hitSq) {
      sim.selectedSquadId = hitSq.id;
      updateActionBarState();
      dragState.startedOnSquad = true;
    } else {
      dragState.startedOnSquad = false;
    }
  });

  canvas.addEventListener("pointermove", (ev) => {
    if (!dragState.pointerDown) return;
    const pos = getCanvasPos(ev);
    const w = renderer.screenToWorld(pos.x, pos.y);
    dragState.wx = w.x;
    dragState.wy = w.y;
    if (Math.hypot(pos.x - dragState.startX, pos.y - dragState.startY) > 14 && dragState.startedOnSquad) {
      dragState.dragging = true;
    }
  });

  canvas.addEventListener("pointerup", (ev) => {
    if (!dragState.pointerDown) return;
    const pos = getCanvasPos(ev);
    const w = renderer.screenToWorld(pos.x, pos.y);
    const wasDragging = dragState.dragging;
    const startedOnSquad = dragState.startedOnSquad;

    dragState.pointerDown = false;
    dragState.dragging = false;
    dragState.startedOnSquad = false;

    const issuedOrder = wasDragging || !startedOnSquad;
    if (issuedOrder) {
      commitOrderAt(w.x, w.y);
    }
    // Tapping an AI ally never selects it; just explain in the bottom hint bar.
    if (!wasDragging) {
      const ally = findAllyAt(w.x, w.y);
      if (ally && !findPlayerSquadAt(w.x, w.y)) showAllyHint(ally);
    }
  });

  // Topbar controls
  btnPause.addEventListener("click", () => {
    sim.paused = !sim.paused;
    btnPause.textContent = sim.paused ? "▶" : "⏸";
    btnPause.classList.toggle("active", sim.paused);
  });

  btnSpeed.addEventListener("click", () => {
    speedIdx = (speedIdx + 1) % speeds.length;
    sim.speed = speeds[speedIdx];
    btnSpeed.textContent = sim.speed + "x";
  });

  btnMute.addEventListener("click", () => {
    const muted = !global.CL4Audio.muted;
    global.CL4Audio.setMuted(muted);
    btnMute.textContent = muted ? "🔇" : "🔊";
    btnMute.classList.toggle("active", muted);
  });

  btnSkipStep.addEventListener("click", () => {
    director.skipStep();
  });

  btnToggleCap.addEventListener("click", () => {
    const collapsed = captainPanel.classList.toggle("collapsed");
    btnToggleCap.textContent = collapsed ? "▸" : "▾";
  });

  btnReplay.addEventListener("click", () => {
    director.reset(); // sim.reset() restores the 0.5x default pace
    speedIdx = 0;
    btnSpeed.textContent = sim.speed + "x";
  });

  btnInspect.addEventListener("click", () => {
    victoryOverlay.classList.add("hidden");
  });

  // Main animation loop
  let lastTs = performance.now();
  function frame(ts) {
    const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    sim.step(rawDt);
    director.update(rawDt);
    renderer.render(sim, director, dragState);

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Clean read-only helper for verification scripts
  global.__CL4 = {
    sim,
    director,
    renderer,
    worldToClient: (wx, wy) => {
      const rect = canvas.getBoundingClientRect();
      const s = renderer.worldToScreen(wx, wy);
      return { x: rect.left + s.x, y: rect.top + s.y };
    }
  };
})(window);
