// Main UI controller for Blind Wire — 3-Player Asymmetric Bomb Defusal
(function () {
  const { DIRS, generateLevel, MANUAL_HTML, getManualHtml, INFO_CARDS } = window.BlindRules;
  const Audio = window.BlindAudio;
  const Sync = window.BlindSync;

  let mode = "single"; // "single" | "online"
  let activeRole = "defuser"; // "defuser" | "spotter" | "expert"
  let lockedRole = null; // non-null in online mode
  let state = null;
  let activeManualTab = "wires";
  let tickInterval = null;
  let buttonHoldTimer = null;
  let buttonDownAt = 0;
  let pendingPassJoin = null;
  let currentInfoText = "";

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const screenLobby = $("screenLobby");
  const screenGame = $("screenGame");
  const headerSub = $("headerSub");
  const soundIcon = $("soundIcon");
  const singleLevelSelect = $("singleLevelSelect");
  const btnResumeSingle = $("btnResumeSingle");
  const resumeLabel = $("resumeLabel");
  const savedProgressMeta = $("savedProgressMeta");
  const onlineStatusPill = $("onlineStatusPill");
  const onlineBanner = $("onlineBanner");
  const openGamesList = $("openGamesList");

  const hudLevel = $("hudLevel");
  const hudTimer = $("hudTimer");
  const hudStrikes = $("hudStrikes");
  const hudSolved = $("hudSolved");
  const roleTabs = $("roleTabs");
  const btnRoleInfo = $("btnRoleInfo");
  const roleBanner = $("roleBanner");
  const spotterSignalStrip = $("spotterSignalStrip");
  const spotterFocusTag = $("spotterFocusTag");
  const spotterSignalsFeed = $("spotterSignalsFeed");
  const bombStage = $("bombStage");
  const bombChassis = $("bombChassis");
  const bombSerial = $("bombSerial");
  const bombBatteries = $("bombBatteries");
  const chassisTimer = $("chassisTimer");
  const chassisStrikes = $("chassisStrikes");
  const modulesGrid = $("modulesGrid");

  const expertStage = $("expertStage");
  const manualTabs = $("manualTabs");
  const manualContent = $("manualContent");
  const padModules = $("padModules");
  const padActions = $("padActions");
  const padNums = $("padNums");
  const padLastSent = $("padLastSent");

  const infoModal = $("infoModal");
  const resultModal = $("resultModal");
  const passModal = $("passModal");
  const toastEl = $("toast");

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2300);
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return mm + ":" + ss;
  }

  // ---- CLARITY MODAL ----
  function openInfo(key) {
    const card = INFO_CARDS[key];
    if (!card) return;
    $("infoIcon").textContent = card.icon;
    $("infoTitle").textContent = card.title;
    $("infoTag").textContent = card.tag;
    $("infoSentence").textContent = card.sentence;
    $("infoEffect").textContent = card.effect;
    currentInfoText = card.title + ". " + card.sentence + " " + card.effect;
    infoModal.classList.remove("hidden");
  }

  function closeInfo() {
    infoModal.classList.add("hidden");
    if (typeof window.speechSynthesis !== "undefined") {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
  }

  // ---- LOBBY ----
  function refreshLocalSaveUI() {
    const save = Sync.loadLocalSave();
    const hi = save.highestCleared || 0;
    savedProgressMeta.textContent = hi > 0 ? "Highest Cleared: Level " + hi : "Highest Cleared: None yet";
    if (save.savedGame && save.savedGame.status === "playing") {
      btnResumeSingle.classList.remove("hidden");
      resumeLabel.textContent = "Resume Lv " + save.savedGame.level;
    } else {
      btnResumeSingle.classList.add("hidden");
    }
  }

  async function refreshOnlineLobby() {
    onlineStatusPill.textContent = "Checking…";
    onlineStatusPill.className = "pill pill-gold";
    const res = await Sync.listPublicGames();
    if (!res.ok) {
      onlineStatusPill.textContent = "Local Mode";
      onlineStatusPill.className = "pill pill-gold";
      onlineBanner.textContent = res.note;
      onlineBanner.classList.remove("hidden");
      openGamesList.innerHTML = '<div class="empty-list">No live online games yet — use Single Play (Switch Roles) on the left right now!</div>';
      return;
    }
    onlineStatusPill.textContent = "Live";
    onlineStatusPill.className = "pill pill-green";
    onlineBanner.classList.add("hidden");
    if (!res.games.length) {
      openGamesList.innerHTML = '<div class="empty-list">No open public games right now. Host one above!</div>';
      return;
    }
    openGamesList.innerHTML = "";
    res.games.forEach((g) => {
      const row = document.createElement("div");
      row.className = "game-row";
      const seats = g.seats || {};
      const lv = g.state ? g.state.level : 1;
      const lockIco = g.hasPassword ? "🔒 " : "";
      row.innerHTML =
        '<div class="game-row-info">' +
          '<div class="game-row-title">' + lockIco + escapeHtml(g.name) + '</div>' +
          '<div class="game-row-meta">Level ' + lv + ' · Tap an open role to join</div>' +
        '</div>' +
        '<div class="game-row-seats">' +
          seatBtnHtml(g, "defuser", "🖐️ Defuser", seats.defuser) +
          seatBtnHtml(g, "spotter", "👁️ Spotter", seats.spotter) +
          seatBtnHtml(g, "expert", "📘 Expert", seats.expert) +
        '</div>';
      openGamesList.appendChild(row);
    });
  }

  function seatBtnHtml(g, role, label, occupant) {
    const taken = Boolean(occupant && occupant !== Sync.playerId);
    return '<button class="seat-btn' + (taken ? " taken" : "") + '" data-join-id="' + g.id + '" data-join-role="' + role + '" data-has-pass="' + (g.hasPassword ? "1" : "0") + '" data-pass="' + escapeHtml(g.password || "") + '"' + (taken ? " disabled" : "") + '>' + label + '</button>';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function showLobby() {
    stopTimer();
    Sync.leaveOnlineGame();
    screenGame.classList.add("hidden");
    resultModal.classList.add("hidden");
    screenLobby.classList.remove("hidden");
    headerSub.textContent = "3-Player Asymmetric Defusal";
    refreshLocalSaveUI();
    setOnlineLobbyIdle();
  }

  // ---- START / RESUME GAME ----
  function startSingleGame(levelNum, resumeObj) {
    mode = "single";
    lockedRole = null;
    activeRole = "defuser";
    state = resumeObj || generateLevel(levelNum);
    Sync.saveLocalProgress(state, 0);
    enterGameScreen();
  }

  function enterGameScreen() {
    screenLobby.classList.add("hidden");
    resultModal.classList.add("hidden");
    screenGame.classList.remove("hidden");
    headerSub.textContent = mode === "online" ? "Public Online · " + activeRole.toUpperCase() : "Single Play · Role Switch";
    renderAll();
    startTimer();
  }

  // ---- TIMER ----
  function startTimer() {
    stopTimer();
    tickInterval = setInterval(() => {
      if (!state || state.status !== "playing") return;
      state.remainingSec = Math.max(0, state.remainingSec - 1);
      updateTimerDisplay();
      if (activeRole === "spotter" && state.remainingSec > 0) {
        if (state.remainingSec <= 30 || state.remainingSec % 5 === 0) {
          Audio.playTick(state.remainingSec <= 20);
        }
      }
      if (state.remainingSec <= 0) {
        triggerBoom("Time ran out before all modules were defused.");
      } else if (mode === "single" && state.remainingSec % 5 === 0) {
        Sync.saveLocalProgress(state, 0);
      }
    }, 1000);
  }

  function stopTimer() {
    if (tickInterval) {
      clearInterval(tickInterval);
      tickInterval = null;
    }
  }

  function updateTimerDisplay() {
    const txt = formatTime(state.remainingSec);
    hudTimer.textContent = txt;
    chassisTimer.textContent = txt;
  }

  // ---- STATE MUTATIONS ----
  function commitState() {
    if (mode === "single") {
      Sync.saveLocalProgress(state, state.status === "won" ? state.level : 0);
    } else if (mode === "online") {
      Sync.pushGameState(state);
    }
  }

  function addStrike(reason) {
    state.strikes += 1;
    Audio.playStrike();
    bombChassis.classList.remove("shake");
    void bombChassis.offsetWidth;
    bombChassis.classList.add("shake");
    showToast("STRIKE " + state.strikes + "/" + state.maxStrikes + ": " + reason);
    if (state.strikes >= state.maxStrikes) {
      triggerBoom("3 Strikes! " + reason);
      return;
    }
    commitState();
    renderAll();
  }

  function markModuleSolved(modKey) {
    state.modules[modKey].solved = true;
    Audio.playSolved();
    const allSolved = state.moduleOrder.every((k) => state.modules[k].solved);
    if (allSolved) {
      state.status = "won";
      stopTimer();
      commitState();
      renderAll();
      showResultModal(true, "All " + state.moduleOrder.length + " modules neutralized with " + formatTime(state.remainingSec) + " left!");
      return;
    }
    showToast("Module Solved!");
    commitState();
    renderAll();
  }

  function triggerBoom(reason) {
    state.status = "lost";
    stopTimer();
    Audio.playBoom();
    commitState();
    renderAll();
    showResultModal(false, reason);
  }

  function showResultModal(won, desc) {
    $("resultIcon").textContent = won ? "✅" : "💥";
    $("resultTitle").textContent = won ? "LEVEL " + state.level + " DEFUSED!" : "BOOM — DETONATED!";
    $("resultTitle").style.color = won ? "var(--green)" : "var(--red)";
    $("resultDesc").textContent = desc;
    const solvedCount = state.moduleOrder.filter((k) => state.modules[k].solved).length;
    $("resultStats").innerHTML =
      '<div class="stat-box"><small>Level</small><strong>' + state.level + '</strong></div>' +
      '<div class="stat-box"><small>Time Left</small><strong>' + formatTime(state.remainingSec) + '</strong></div>' +
      '<div class="stat-box"><small>Solved</small><strong>' + solvedCount + '/' + state.moduleOrder.length + '</strong></div>';
    $("btnNextLevel").classList.toggle("hidden", !won);
    resultModal.classList.remove("hidden");
  }

  // ---- ROLE SWITCHING ----
  function setRole(role) {
    if (lockedRole && role !== lockedRole) {
      showToast("Locked to " + lockedRole.toUpperCase() + " in Online mode");
      return;
    }
    activeRole = role;
    Audio.playClick();
    renderAll();
  }

  // ---- RENDERING ----
  function renderAll() {
    if (!state) return;

    // HUD
    hudLevel.textContent = "LV " + state.level;
    updateTimerDisplay();
    const solvedCount = state.moduleOrder.filter((k) => state.modules[k].solved).length;
    hudSolved.textContent = solvedCount + " / " + state.moduleOrder.length;

    [hudStrikes, chassisStrikes].forEach((wrap) => {
      const leds = wrap.children;
      for (let i = 0; i < leds.length; i++) {
        leds[i].classList.toggle("lit", i < state.strikes);
      }
    });

    // Role tabs
    Array.from(roleTabs.querySelectorAll(".role-tab")).forEach((btn) => {
      const r = btn.dataset.role;
      btn.classList.toggle("active", r === activeRole);
      btn.classList.toggle("locked", Boolean(lockedRole && r !== lockedRole));
    });
    btnRoleInfo.dataset.info = "role-" + activeRole;

    // Role banner
    roleBanner.className = "role-banner is-" + activeRole;
    if (activeRole === "defuser") {
      roleBanner.innerHTML = '<span>🖐️ <strong>DEFUSER (Black &amp; White)</strong> — You touch the bomb &amp; hear Spotter. No colors or rulebook!</span>';
    } else if (activeRole === "spotter") {
      roleBanner.innerHTML = '<span>👁️ <strong>SPOTTER (Full Color + Audio)</strong> — Read-only view. Call out colors &amp; tones; watch Expert signals!</span>';
    } else {
      roleBanner.innerHTML = '<span>📘 <strong>EXPERT (Silent Rulebook)</strong> — No talking! Read rules &amp; flash silent signals to Spotter.</span>';
    }

    // Stage visibility
    const showBomb = activeRole === "defuser" || activeRole === "spotter";
    bombStage.classList.toggle("hidden", !showBomb);
    spotterSignalStrip.classList.toggle("hidden", activeRole !== "spotter");
    expertStage.classList.toggle("hidden", activeRole !== "expert");

    if (showBomb) {
      // STRICT grayscale for Defuser, full color for Spotter
      bombChassis.classList.toggle("bw-mode", activeRole === "defuser");
      bombSerial.textContent = state.serial;
      bombBatteries.textContent = "🔋".repeat(state.batteries) + " (" + state.batteries + ")";
      renderModules();
    }

    if (activeRole === "spotter") {
      renderSpotterSignals();
    }

    if (activeRole === "expert") {
      renderManual();
      renderSignalPadState();
    }
  }

  function renderSpotterSignals() {
    const modNames = { wires: "Wires", button: "Big Button", tones: "Audio Tones", switches: "Switches", dial: "Pressure Dial" };
    spotterFocusTag.textContent = state.pointedModule ? "Pointing at: " + modNames[state.pointedModule] : "No module pointed";
    const sigs = state.signals || [];
    if (!sigs.length) {
      spotterSignalsFeed.innerHTML = '<span class="signal-empty">Waiting for Expert signal…</span>';
      return;
    }
    spotterSignalsFeed.innerHTML = sigs
      .slice(-6)
      .map((s) => '<span class="signal-badge ' + (s.style || "") + '">' + escapeHtml(s.text) + '</span>')
      .join("");
  }

  function renderModules() {
    modulesGrid.innerHTML = "";
    const isDefuser = activeRole === "defuser";
    const isSpotter = activeRole === "spotter";

    state.moduleOrder.forEach((key) => {
      const mod = state.modules[key];
      const box = document.createElement("div");
      box.className = "module-box" + (mod.solved ? " solved" : "") + (isSpotter && state.pointedModule === key ? " pointed" : "") + (isSpotter ? " readonly" : "");
      box.dataset.mod = key;

      const titles = {
        wires: "⚡ Colored Wires",
        button: "🔴 Big Button",
        tones: "🔊 Audio Tone Keypad",
        switches: "🎚️ Toggle Switches",
        dial: "🧭 Pressure Dial",
      };

      const head = document.createElement("div");
      head.className = "mod-head";
      head.innerHTML =
        '<button class="mod-title-btn" data-info="mod-' + key + '">' + titles[key] + ' <span style="opacity:.65;font-size:11px">ℹ️</span></button>' +
        '<span class="mod-status-led' + (mod.solved ? " solved" : "") + '" title="' + (mod.solved ? "Solved" : "Active") + '"></span>';
      box.appendChild(head);

      if (key === "wires") box.appendChild(buildWiresModule(mod, isDefuser, isSpotter));
      else if (key === "button") box.appendChild(buildButtonModule(mod, isDefuser, isSpotter));
      else if (key === "tones") box.appendChild(buildTonesModule(mod, isDefuser, isSpotter));
      else if (key === "switches") box.appendChild(buildSwitchesModule(mod, isDefuser, isSpotter));
      else if (key === "dial") box.appendChild(buildDialModule(mod, isDefuser, isSpotter));

      modulesGrid.appendChild(box);
    });
  }

  // ---- MODULE 1: WIRES ----
  function buildWiresModule(mod, isDefuser, isSpotter) {
    const rack = document.createElement("div");
    rack.className = "wires-rack";
    mod.wires.forEach((color, idx) => {
      const row = document.createElement("button");
      row.className = "wire-row" + (isDefuser ? " mod-interactive" : "");
      row.disabled = !isDefuser || mod.solved || mod.cut[idx] || state.status !== "playing";
      const tagText = isSpotter ? color.toUpperCase() : (mod.cut[idx] ? "CUT" : "WIRE");
      row.innerHTML =
        '<span class="wire-num">#' + (idx + 1) + '</span>' +
        '<span class="wire-cable c-' + color + (mod.cut[idx] ? " cut" : "") + '"></span>' +
        '<span class="wire-tag">' + tagText + '</span>';
      row.addEventListener("click", () => {
        if (!isDefuser || mod.solved || mod.cut[idx] || state.status !== "playing") return;
        Audio.playSnip();
        mod.cut[idx] = true;
        if (idx === mod.targetIndex) {
          markModuleSolved("wires");
        } else {
          addStrike("Wrong wire (#" + (idx + 1) + ")!");
        }
      });
      rack.appendChild(row);
    });
    return rack;
  }

  // ---- MODULE 2: BIG BUTTON ----
  function buildButtonModule(mod, isDefuser, isSpotter) {
    const bay = document.createElement("div");
    bay.className = "button-bay";

    const btn = document.createElement("button");
    btn.className = "big-btn c-" + mod.color + (mod.holding ? " pressed" : "") + (isDefuser ? " mod-interactive" : "");
    btn.textContent = mod.label;
    btn.disabled = !isDefuser || mod.solved || state.status !== "playing";

    const stripCol = document.createElement("div");
    stripCol.className = "strip-column";
    const strip = document.createElement("div");
    strip.className = "led-strip" + (mod.holding ? " lit-" + mod.stripColor : "");
    const stripLbl = document.createElement("div");
    stripLbl.className = "strip-lbl";
    stripLbl.textContent = mod.holding
      ? (isSpotter ? mod.stripColor.toUpperCase() + " STRIP" : "HOLDING…")
      : (isSpotter ? mod.color.toUpperCase() + " BTN" : "LED STRIP");
    stripCol.appendChild(strip);
    stripCol.appendChild(stripLbl);

    if (isDefuser && !mod.solved && state.status === "playing") {
      const startHold = (e) => {
        e.preventDefault();
        if (mod.solved || state.status !== "playing") return;
        buttonDownAt = Date.now();
        btn.classList.add("pressed");
        Audio.playClick();
        clearTimeout(buttonHoldTimer);
        buttonHoldTimer = setTimeout(() => {
          mod.holding = true;
          strip.className = "led-strip lit-" + mod.stripColor;
          stripLbl.textContent = "HOLDING…";
          commitState();
        }, 280);
      };

      const endHold = (e) => {
        e.preventDefault();
        if (!buttonDownAt) return;
        const heldMs = Date.now() - buttonDownAt;
        buttonDownAt = 0;
        clearTimeout(buttonHoldTimer);
        btn.classList.remove("pressed");
        const wasHolding = mod.holding || heldMs >= 280;
        mod.holding = false;

        if (!wasHolding) {
          if (mod.expectedAction === "tap") {
            markModuleSolved("button");
          } else {
            addStrike("Button needed Press & Hold, not Quick Tap!");
          }
        } else {
          const timerStr = formatTime(state.remainingSec);
          if (mod.expectedAction === "hold" && timerStr.includes(mod.releaseDigit)) {
            markModuleSolved("button");
          } else if (mod.expectedAction === "tap") {
            addStrike("Button needed Quick Tap, not Hold!");
          } else {
            addStrike("Released on " + timerStr + " (needed digit " + mod.releaseDigit + ")!");
          }
        }
      };

      btn.addEventListener("pointerdown", startHold);
      btn.addEventListener("pointerup", endHold);
      btn.addEventListener("pointercancel", endHold);
    }

    bay.appendChild(btn);
    bay.appendChild(stripCol);
    return bay;
  }

  // ---- MODULE 3: AUDIO TONE KEYPAD ----
  function buildTonesModule(mod, isDefuser, isSpotter) {
    const bay = document.createElement("div");
    bay.className = "tones-bay";

    const top = document.createElement("div");
    top.className = "tones-top";
    const modeWrap = document.createElement("div");
    modeWrap.className = "mode-led-wrap";
    modeWrap.innerHTML = '<span class="mode-led c-' + mod.modeColor + '"></span><span>' + (isSpotter ? "MODE: " + mod.modeColor.toUpperCase() : "MODE LED") + '</span>';
    top.appendChild(modeWrap);

    if (isSpotter) {
      const playBtn = document.createElement("button");
      playBtn.className = "tone-play-btn";
      playBtn.textContent = "🔊 Play Tone";
      playBtn.style.pointerEvents = "auto";
      playBtn.addEventListener("click", () => {
        const pills = bay.querySelectorAll(".tone-pill");
        Audio.playToneSequence(mod.sequence, (idx) => {
          pills.forEach((p, i) => p.classList.toggle("playing", i === idx));
        });
      });
      top.appendChild(playBtn);
    } else {
      const mutedTag = document.createElement("span");
      mutedTag.style.cssText = "font-size:10.5px;color:var(--muted);font-weight:700;";
      mutedTag.textContent = "SPOTTER AUDIO";
      top.appendChild(mutedTag);
    }
    bay.appendChild(top);

    if (isSpotter) {
      const cueStrip = document.createElement("div");
      cueStrip.className = "tone-cue-strip";
      mod.sequence.forEach((t, i) => {
        const pill = document.createElement("span");
        pill.className = "tone-pill";
        pill.textContent = (i + 1) + ": " + t;
        cueStrip.appendChild(pill);
      });
      bay.appendChild(cueStrip);
    }

    const prog = document.createElement("div");
    prog.className = "keypad-progress";
    for (let i = 0; i < 3; i++) {
      const slot = document.createElement("div");
      slot.className = "kp-slot";
      slot.textContent = mod.entered[i] || "•";
      prog.appendChild(slot);
    }
    bay.appendChild(prog);

    const kp = document.createElement("div");
    kp.className = "keypad-grid";
    ["A", "B", "C", "D"].forEach((letter) => {
      const b = document.createElement("button");
      b.className = "kp-btn" + (isDefuser ? " mod-interactive" : "");
      b.textContent = letter;
      b.disabled = !isDefuser || mod.solved || state.status !== "playing";
      b.addEventListener("click", () => {
        if (!isDefuser || mod.solved || state.status !== "playing") return;
        Audio.playClick();
        const step = mod.entered.length;
        if (letter === mod.expectedCode[step]) {
          mod.entered.push(letter);
          if (mod.entered.length === 3) {
            markModuleSolved("tones");
          } else {
            commitState();
            renderAll();
          }
        } else {
          mod.entered = [];
          addStrike("Wrong keypad code (" + letter + ")!");
        }
      });
      kp.appendChild(b);
    });
    bay.appendChild(kp);
    return bay;
  }

  // ---- MODULE 4: TOGGLE SWITCHES ----
  function buildSwitchesModule(mod, isDefuser, isSpotter) {
    const bay = document.createElement("div");
    bay.className = "switches-bay";

    const row = document.createElement("div");
    row.className = "switches-row";
    mod.leds.forEach((color, idx) => {
      const col = document.createElement("div");
      col.className = "sw-col";

      const led = document.createElement("span");
      led.className = "sw-led c-" + color;
      led.title = isSpotter ? color.toUpperCase() : "LED";
      col.appendChild(led);

      const tog = document.createElement("button");
      tog.className = "sw-toggle " + (mod.states[idx] ? "up" : "down") + (isDefuser ? " mod-interactive" : "");
      tog.disabled = !isDefuser || mod.solved || state.status !== "playing";
      tog.innerHTML = '<span class="sw-handle">' + (mod.states[idx] ? "UP" : "DN") + '</span>';
      tog.addEventListener("click", () => {
        if (!isDefuser || mod.solved || state.status !== "playing") return;
        Audio.playSwitch();
        mod.states[idx] = !mod.states[idx];
        commitState();
        renderAll();
      });
      col.appendChild(tog);

      const lbl = document.createElement("span");
      lbl.className = "sw-lbl";
      lbl.textContent = isSpotter ? color.slice(0, 3).toUpperCase() : "S" + (idx + 1);
      col.appendChild(lbl);

      row.appendChild(col);
    });
    bay.appendChild(row);

    const arm = document.createElement("button");
    arm.className = "arm-btn" + (isDefuser ? " mod-interactive" : "");
    arm.textContent = mod.solved ? "✓ ARMED & SOLVED" : "🔒 ARM SWITCHES";
    arm.disabled = !isDefuser || mod.solved || state.status !== "playing";
    arm.addEventListener("click", () => {
      if (!isDefuser || mod.solved || state.status !== "playing") return;
      const ok = mod.states.every((v, i) => v === mod.expectedStates[i]);
      if (ok) {
        markModuleSolved("switches");
      } else {
        addStrike("Switch pattern mismatch!");
      }
    });
    bay.appendChild(arm);
    return bay;
  }

  // ---- MODULE 5: PRESSURE DIAL ----
  function buildDialModule(mod, isDefuser, isSpotter) {
    const bay = document.createElement("div");
    bay.className = "dial-bay";

    const face = document.createElement("div");
    face.className = "dial-face";
    DIRS.forEach((dir) => {
      const q = document.createElement("div");
      q.className = "dial-quad dial-q-" + dir + " c-" + mod.zones[dir];
      q.textContent = isSpotter ? dir + "·" + mod.zones[dir][0].toUpperCase() : dir;
      face.appendChild(q);
    });

    const deg = mod.pointerIndex * 90;
    const nw = document.createElement("div");
    nw.className = "dial-needle-wrap";
    nw.style.transform = "rotate(" + deg + "deg)";
    nw.innerHTML = '<div class="dial-needle"></div><div class="dial-hub"></div>';
    face.appendChild(nw);
    bay.appendChild(face);

    const ctrls = document.createElement("div");
    ctrls.className = "dial-controls";

    const rotBtn = document.createElement("button");
    rotBtn.className = "arm-btn" + (isDefuser ? " mod-interactive" : "");
    rotBtn.textContent = "↻ Turn (" + DIRS[mod.pointerIndex] + ")";
    rotBtn.disabled = !isDefuser || mod.solved || state.status !== "playing";
    rotBtn.addEventListener("click", () => {
      if (!isDefuser || mod.solved || state.status !== "playing") return;
      Audio.playSwitch();
      mod.pointerIndex = (mod.pointerIndex + 1) % 4;
      commitState();
      renderAll();
    });

    const lockBtn = document.createElement("button");
    lockBtn.className = "arm-btn" + (isDefuser ? " mod-interactive" : "");
    lockBtn.textContent = mod.solved ? "✓ LOCKED" : "🔒 LOCK";
    lockBtn.disabled = !isDefuser || mod.solved || state.status !== "playing";
    lockBtn.addEventListener("click", () => {
      if (!isDefuser || mod.solved || state.status !== "playing") return;
      const currentDir = DIRS[mod.pointerIndex];
      if (currentDir === mod.targetDir) {
        markModuleSolved("dial");
      } else {
        addStrike("Wrong dial zone (" + currentDir + ")!");
      }
    });

    ctrls.appendChild(rotBtn);
    ctrls.appendChild(lockBtn);
    bay.appendChild(ctrls);
    return bay;
  }

  // ---- EXPERT RULEBOOK & SIGNAL PAD ----
  function activeModuleKeys() {
    if (!state) return ["wires"];
    if (Array.isArray(state.moduleOrder) && state.moduleOrder.length) return state.moduleOrder.slice();
    return Object.keys(state.modules || { wires: true });
  }

  function renderManual() {
    const present = activeModuleKeys();
    if (!present.includes(activeManualTab)) {
      activeManualTab = present[0] || "wires";
    }
    Array.from(manualTabs.querySelectorAll(".manual-tab")).forEach((t) => {
      const onBomb = present.includes(t.dataset.tab);
      t.classList.toggle("hidden", !onBomb);
      t.classList.toggle("active", onBomb && t.dataset.tab === activeManualTab);
    });
    const wireCount = state && state.modules && state.modules.wires ? state.modules.wires.wires.length : 4;
    manualContent.innerHTML = getManualHtml(activeManualTab);
    Array.from(manualContent.querySelectorAll(".rule-row")).forEach((row) => {
      row.addEventListener("click", () => {
        row.classList.toggle("highlighted");
      });
    });
  }

  function renderSignalPadState() {
    const present = activeModuleKeys();
    Array.from(padModules.querySelectorAll(".pad-mod")).forEach((btn) => {
      btn.classList.toggle("hidden", !present.includes(btn.dataset.point));
      btn.classList.toggle("active-point", state && state.pointedModule === btn.dataset.point);
    });
    const wireCount = state && state.modules && state.modules.wires ? state.modules.wires.wires.length : 4;
    Array.from(padNums.querySelectorAll(".pad-btn")).forEach((btn) => {
      const sig = btn.dataset.sig || "";
      const m = /^#(\d+)$/.exec(sig);
      if (m) btn.classList.toggle("hidden", Number(m[1]) > wireCount);
    });
    const last = state && state.signals && state.signals.length ? state.signals[state.signals.length - 1] : null;
    padLastSent.textContent = last ? "Last signal sent to Spotter: " + last.text : "Last signal: None yet";
  }

  function sendExpertSignal(text, styleClass) {
    if (!state) return;
    state.signals = state.signals || [];
    state.signals.push({ id: Date.now(), text, style: styleClass || "", at: Date.now() });
    if (state.signals.length > 10) state.signals = state.signals.slice(-10);
    commitState();
    renderSignalPadState();
    showToast("Signal sent to Spotter: " + text);
  }

  // ---- EVENT WIRING ----
  $("btnSoundToggle").addEventListener("click", () => {
    const m = Audio.toggleMute();
    soundIcon.textContent = m ? "🔇" : "🔊";
  });

  $("btnLobby").addEventListener("click", () => {
    showLobby();
  });

  $("btnStartSingle").addEventListener("click", () => {
    const lv = parseInt(singleLevelSelect.value, 10) || 1;
    startSingleGame(lv, null);
  });

  btnResumeSingle.addEventListener("click", () => {
    const save = Sync.loadLocalSave();
    if (save.savedGame) {
      startSingleGame(save.savedGame.level, save.savedGame);
    }
  });

  $("btnRefreshGames").addEventListener("click", () => refreshOnlineLobby());

  $("btnHostOnline").addEventListener("click", async () => {
    const name = $("hostGameName").value.trim() || "Vault Alpha";
    const password = $("hostGamePass").value;
    const role = $("hostRoleSelect").value;
    const lv = parseInt(singleLevelSelect.value, 10) || 1;
    const init = generateLevel(lv);
    const res = await Sync.hostPublicGame({ name, password, role, initialState: init });
    if (!res.ok) {
      showToast("Online lobby unavailable — use Single Play!");
      refreshOnlineLobby();
      return;
    }
    mode = "online";
    lockedRole = role;
    activeRole = role;
    state = init;
    enterGameScreen();
    Sync.startPolling((remote) => {
      if (!remote) return;
      state = remote;
      renderAll();
    });
  });

  openGamesList.addEventListener("click", async (e) => {
    const btn = e.target.closest(".seat-btn");
    if (!btn || btn.disabled) return;
    const gameId = btn.dataset.joinId;
    const role = btn.dataset.joinRole;
    const hasPass = btn.dataset.hasPass === "1";
    const expectedPass = btn.dataset.pass || "";
    if (hasPass) {
      pendingPassJoin = { gameId, role, expectedPass };
      $("joinPassInput").value = "";
      passModal.classList.remove("hidden");
      return;
    }
    await completeOnlineJoin(gameId, role);
  });

  $("btnConfirmPass").addEventListener("click", async () => {
    if (!pendingPassJoin) return;
    if ($("joinPassInput").value.trim() !== pendingPassJoin.expectedPass) {
      showToast("Incorrect password");
      return;
    }
    const { gameId, role } = pendingPassJoin;
    pendingPassJoin = null;
    passModal.classList.add("hidden");
    await completeOnlineJoin(gameId, role);
  });

  $("btnCancelPass").addEventListener("click", () => {
    pendingPassJoin = null;
    passModal.classList.add("hidden");
  });

  async function completeOnlineJoin(gameId, role) {
    const res = await Sync.joinPublicGame(gameId, role);
    if (!res.ok) {
      showToast(res.note || "Could not join game");
      refreshOnlineLobby();
      return;
    }
    mode = "online";
    lockedRole = role;
    activeRole = role;
    state = res.game.state || generateLevel(1);
    enterGameScreen();
    Sync.startPolling((remote) => {
      if (!remote) return;
      state = remote;
      renderAll();
    });
  }

  roleTabs.addEventListener("click", (e) => {
    const tab = e.target.closest(".role-tab");
    if (!tab) return;
    setRole(tab.dataset.role);
  });

  manualTabs.addEventListener("click", (e) => {
    const tab = e.target.closest(".manual-tab");
    if (!tab) return;
    activeManualTab = tab.dataset.tab;
    renderManual();
  });

  padModules.addEventListener("click", (e) => {
    const btn = e.target.closest(".pad-mod");
    if (!btn || !state) return;
    state.pointedModule = btn.dataset.point;
    sendExpertSignal("LOOK: " + btn.textContent.trim(), "sig-blue");
  });

  padActions.addEventListener("click", (e) => {
    const btn = e.target.closest(".pad-btn");
    if (!btn) return;
    const sig = btn.dataset.sig;
    let cls = "";
    if (btn.classList.contains("pad-green")) cls = "sig-green";
    else if (btn.classList.contains("pad-red")) cls = "sig-red";
    else if (btn.classList.contains("pad-blue")) cls = "sig-blue";
    sendExpertSignal(sig, cls);
  });

  padNums.addEventListener("click", (e) => {
    const btn = e.target.closest(".pad-btn");
    if (!btn) return;
    sendExpertSignal(btn.dataset.sig, "");
  });

  // Global delegated info chip handler
  document.addEventListener("click", (e) => {
    const infoEl = e.target.closest("[data-info]");
    if (!infoEl) return;
    openInfo(infoEl.dataset.info);
  });

  $("btnCloseInfo").addEventListener("click", closeInfo);
  $("btnOkInfo").addEventListener("click", closeInfo);
  $("btnReadAloud").addEventListener("click", () => Audio.speak(currentInfoText));

  $("btnNextLevel").addEventListener("click", () => {
    const nextLv = (state ? state.level : 1) + 1;
    state = generateLevel(nextLv);
    resultModal.classList.add("hidden");
    commitState();
    renderAll();
    startTimer();
  });

  $("btnRetryLevel").addEventListener("click", () => {
    const lv = state ? state.level : 1;
    state = generateLevel(lv, Date.now() & 0xfffff);
    resultModal.classList.add("hidden");
    commitState();
    renderAll();
    startTimer();
  });

  $("btnResultMenu").addEventListener("click", () => showLobby());

  // Expose lightweight helper for automated verification
  window.BlindWireApp = {
    getState: () => state,
    getRole: () => activeRole,
  };

  function setOnlineLobbyIdle() {
    onlineStatusPill.textContent = "Ready";
    onlineStatusPill.className = "pill pill-blue";
    onlineBanner.classList.add("hidden");
    openGamesList.innerHTML = '<div class="empty-list">Tap <strong>↻ Refresh</strong> to load open public games, or host one above.</div>';
  }

  // Init
  refreshLocalSaveUI();
  setOnlineLobbyIdle();
})();
