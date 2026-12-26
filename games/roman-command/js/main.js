// Roman Command — Main controller, camera, touch/mouse input, HUD & Info Cards
import { WORLD_W, WORLD_H } from "./scenarios.js";
import { BattleSim } from "./sim.js";
import { BattleRenderer } from "./render.js";
import { BattleAudio } from "./audio.js";
import { INFO_CARDS } from "./icons.js";

const canvas = document.getElementById("battleCanvas");
const topHud = document.getElementById("topHud");
const bottomDock = document.getElementById("bottomDock");
const titleOverlay = document.getElementById("titleOverlay");
const infoModal = document.getElementById("infoModal");
const endModal = document.getElementById("endModal");
const toastEl = document.getElementById("toast");

const romanCountEl = document.getElementById("romanCount");
const enemyCountEl = document.getElementById("enemyCount");
const riderCountEl = document.getElementById("riderCount");
const zoomPctEl = document.getElementById("zoomPct");
const speedLabelEl = document.getElementById("speedLabel");
const soundIcoEl = document.getElementById("soundIco");

const unitBadgeEl = document.getElementById("unitBadge");
const unitNameEl = document.getElementById("unitName");
const unitMenEl = document.getElementById("unitMen");
const unitMetersEl = document.getElementById("unitMeters");
const courageFillEl = document.getElementById("courageFill");
const courageValEl = document.getElementById("courageVal");
const unitStatePillEl = document.getElementById("unitStatePill");
const btnRide = document.getElementById("btnRide");

const audio = new BattleAudio();
const renderer = new BattleRenderer(canvas);

let chosenScenario = "trebia";
let sim = null;
let selectedId = null;
let pendingMapOrder = null; // when user taps Ride or wants to place exact destination
let toastTimer = null;

// Camera state
const cam = {
  x: 1800,
  y: 1420,
  zoom: 0.42,
  minZoom: 0.24,
  maxZoom: 2.6
};

// Keyboard pan state
const keys = new Set();

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function showToast(msg, ms = 2400) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), ms);
}

function screenToWorld(sx, sy) {
  const rect = canvas.getBoundingClientRect();
  const cx = sx - rect.left - rect.width * 0.5;
  const cy = sy - rect.top - rect.height * 0.5;
  return {
    x: cam.x + cx / cam.zoom,
    y: cam.y + cy / cam.zoom
  };
}

function setZoom(newZoom, focusX = null, focusY = null) {
  const prev = cam.zoom;
  const next = clamp(newZoom, cam.minZoom, cam.maxZoom);
  if (focusX !== null && focusY !== null) {
    const before = screenToWorld(focusX, focusY);
    cam.zoom = next;
    const after = screenToWorld(focusX, focusY);
    cam.x += before.x - after.x;
    cam.y += before.y - after.y;
  } else {
    cam.zoom = next;
  }
  cam.x = clamp(cam.x, 100, WORLD_W - 100);
  cam.y = clamp(cam.y, 100, WORLD_H - 100);
  zoomPctEl.textContent = Math.round(cam.zoom * 100) + "%";
  return prev !== next;
}

function fitBattlefieldCamera() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  // Frame from General's rear ridge up to the enemy front
  const z = clamp(Math.min(w / 2450, h / 1850), 0.25, 0.7);
  cam.x = 1800;
  cam.y = 1360;
  setZoom(z);
}

function startBattle(scenarioId) {
  audio.unlock();
  sim = new BattleSim(scenarioId, audio);
  selectedId = null;
  pendingMapOrder = null;
  titleOverlay.classList.add("hidden");
  endModal.classList.add("hidden");
  topHud.classList.remove("hidden");
  bottomDock.classList.remove("hidden");
  document.getElementById("btnPause").classList.remove("active");
  speedLabelEl.textContent = "1×";
  fitBattlefieldCamera();
  updateHud();
  updateSelectionDock();
  showToast("Tap a Roman square, then send a galloping messenger!");
}

function selectEntity(ent) {
  pendingMapOrder = null;
  if (!ent) {
    selectedId = null;
  } else {
    selectedId = ent.id;
  }
  updateSelectionDock();
}

function getSelectedEntity() {
  if (!sim || selectedId === null) return null;
  if (selectedId === 0) return sim.general;
  const u = sim.unitById.get(selectedId);
  return u && !u.eliminated ? u : null;
}

function handleOrderButton(order) {
  if (!sim || sim.outcome) return;
  audio.unlock();
  const sel = getSelectedEntity();
  if (!sel) {
    showToast("Tap a Roman square, Leader, or your General first.");
    return;
  }

  if (sel.isGeneral) {
    if (order === "RIDE") {
      pendingMapOrder = "RIDE";
      showToast("Tap anywhere on the valley to ride your horse there.");
    } else if (order === "RALLY") {
      // General shouts encouragement to all nearby cohorts immediately
      let count = 0;
      for (const u of sim.units) {
        if (!u.eliminated && u.side === "roman" && Math.hypot(u.x - sel.x, u.y - sel.y) < 260) {
          u.courage = clamp(u.courage + 18, 0, 100);
          u.rallyGlow = 2.5;
          count++;
        }
      }
      sim.pulses.push({ x: sel.x, y: sel.y, color: "#eab308", r: 18, maxR: 240, life: 0.9, maxLife: 0.9 });
      audio.playHorn(true);
      showToast(count > 0 ? `General rallied ${count} nearby Roman units!` : "Ride closer to your cohorts to rally them!");
    } else {
      pendingMapOrder = "RIDE";
      showToast("Tap anywhere on the valley to ride your General there.");
    }
    return;
  }

  if (sel.side !== "roman") {
    showToast("That is an enemy square—tap Info to inspect or pick a Roman unit.");
    return;
  }

  const res = sim.dispatchMessenger(sel.id, order);
  if (res.ok) {
    showToast(`Messenger galloping to ${sel.name}: ${order}`);
  } else {
    showToast(res.reason);
  }
  updateHud();
  updateSelectionDock();
}

function stateLabel(u) {
  switch (u.state) {
    case "HESITATING": return { txt: "Hesitating", cls: "badge-red" };
    case "ENGAGING": return { txt: "Surging!", cls: "badge-green" };
    case "MELEE": return { txt: "In Melee", cls: "badge-green" };
    case "MARCHING": return { txt: "Marching", cls: "badge-blue" };
    case "WAVERING": return { txt: "Wavering", cls: "badge-red" };
    case "ROUTING": return { txt: "Routing!", cls: "badge-red" };
    default: return { txt: "Holding", cls: "badge-blue" };
  }
}

function updateSelectionDock() {
  const sel = getSelectedEntity();
  const orderBtns = document.querySelectorAll(".ord-btn[data-order]");

  if (!sel) {
    unitBadgeEl.className = "unit-badge badge-blue";
    unitBadgeEl.textContent = "Command";
    unitNameEl.textContent = "Tap any Roman square or your General";
    unitMenEl.textContent = "";
    unitMetersEl.classList.add("hidden");
    btnRide.classList.add("hidden");
    orderBtns.forEach((b) => b.classList.remove("selected"));
    return;
  }

  if (sel.isGeneral) {
    unitBadgeEl.className = "unit-badge badge-blue";
    unitBadgeEl.textContent = "General";
    unitNameEl.textContent = "You on Horseback";
    unitMenEl.textContent = `HP ${Math.round(sel.hp)}%`;
    unitMetersEl.classList.add("hidden");
    btnRide.classList.remove("hidden");
    return;
  }

  btnRide.classList.add("hidden");
  if (sel.side === "enemy") {
    unitBadgeEl.className = "unit-badge badge-red";
    unitBadgeEl.textContent = "Enemy";
  } else if (sel.isLeader || sel.isBrave) {
    unitBadgeEl.className = "unit-badge badge-gold";
    unitBadgeEl.textContent = sel.isLeader ? "Leader" : (sel.isEagle ? "Eagle" : "Braves");
  } else {
    unitBadgeEl.className = "unit-badge badge-blue";
    unitBadgeEl.textContent = sel.type === "cavalry" ? "Cavalry" : sel.type === "archers" ? "Archers" : "Cohort";
  }

  unitNameEl.textContent = sel.name;
  unitMenEl.textContent = sel.isLeader ? `HP ${Math.round(sel.hp)}%` : `${sel.aliveMen}/${sel.maxMen} men`;

  unitMetersEl.classList.remove("hidden");
  const cVal = Math.round(sel.courage);
  courageValEl.textContent = String(cVal);
  courageFillEl.style.width = cVal + "%";
  courageFillEl.style.background =
    cVal >= sel.engageThreshold ? "#22c55e" : cVal < 30 ? "#ef4444" : sel.state === "HESITATING" ? "#ef4444" : "#3b82f6";

  const st = stateLabel(sel);
  unitStatePillEl.textContent = sel.pendingOrder ? `Rider → ${sel.pendingOrder}` : st.txt;
  unitStatePillEl.className = `state-pill ${st.cls}`;
}

function updateHud() {
  if (!sim) return;
  romanCountEl.textContent = sim.romanAlive.toLocaleString();
  enemyCountEl.textContent = sim.enemyAlive.toLocaleString();
  riderCountEl.textContent = `${sim.getAvailableMessengers()}/${sim.totalMessengers}`;
}

// ============================================================================
// INFO CARD MODAL + READ ALOUD (Chumi Clarity Standard)
// ============================================================================
let activeInfoKey = "cohort";

function renderInfoCard(key) {
  const card = INFO_CARDS[key] || INFO_CARDS.cohort;
  activeInfoKey = card.id;
  document.getElementById("infoTitle").textContent = card.title;
  document.getElementById("infoArt").innerHTML = card.svg;
  document.getElementById("infoSentence").textContent = card.sentence;
  document.getElementById("infoFor").textContent = card.forYou;
  document.getElementById("infoAgainst").textContent = card.againstYou;

  const tabsEl = document.getElementById("infoTabs");
  tabsEl.innerHTML = "";
  const order = [
    ["cohort", "Cohort"],
    ["brave", "Braves"],
    ["leader", "Leader"],
    ["cavalry", "Cavalry"],
    ["archers", "Archers"],
    ["general", "General"],
    ["messenger", "Messengers"],
    ["enemy", "Enemy"]
  ];
  order.forEach(([k, label]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "info-tab" + (k === activeInfoKey ? " active" : "");
    b.textContent = label;
    b.addEventListener("click", () => renderInfoCard(k));
    tabsEl.appendChild(b);
  });
}

function openInfoModal(key = null) {
  const sel = getSelectedEntity();
  const targetKey = key || (sel ? sel.infoKey : "messenger");
  renderInfoCard(targetKey);
  infoModal.classList.remove("hidden");
}

function closeInfoModal() {
  infoModal.classList.add("hidden");
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}

function speakCurrentInfo() {
  const card = INFO_CARDS[activeInfoKey] || INFO_CARDS.cohort;
  const text = `${card.title}. ${card.sentence} For you: ${card.forYou} Watch out: ${card.againstYou}`;
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.rate = 1.0;
    window.speechSynthesis.speak(utt);
  }
}

// ============================================================================
// POINTER, TOUCH PINCH-ZOOM & KEYBOARD CONTROLS
// ============================================================================
const activePointers = new Map();
let dragStart = null;
let didDrag = false;
let pinchStartDist = 0;
let pinchStartZoom = 1;

canvas.addEventListener("pointerdown", (e) => {
  if (!sim) return;
  audio.unlock();
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 1) {
    dragStart = { x: e.clientX, y: e.clientY, camX: cam.x, camY: cam.y };
    didDrag = false;
  } else if (activePointers.size === 2) {
    const pts = Array.from(activePointers.values());
    pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    pinchStartZoom = cam.zoom;
    didDrag = true;
  }
});

canvas.addEventListener("pointermove", (e) => {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 2) {
    const pts = Array.from(activePointers.values());
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (pinchStartDist > 10) {
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      setZoom(pinchStartZoom * (dist / pinchStartDist), midX, midY);
    }
    return;
  }

  if (dragStart && activePointers.size === 1) {
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    if (Math.hypot(dx, dy) > 8) didDrag = true;
    if (didDrag) {
      cam.x = clamp(dragStart.camX - dx / cam.zoom, 100, WORLD_W - 100);
      cam.y = clamp(dragStart.camY - dy / cam.zoom, 100, WORLD_H - 100);
    }
  }
});

canvas.addEventListener("pointerup", (e) => {
  activePointers.delete(e.pointerId);
  if (activePointers.size === 0 && !didDrag && sim && !sim.outcome) {
    const w = screenToWorld(e.clientX, e.clientY);
    if (pendingMapOrder === "RIDE") {
      sim.orderGeneralRide(w.x, w.y);
      pendingMapOrder = null;
      showToast("Your General is riding to the new ridge!");
      return;
    }

    const hit = sim.pickUnitAt(w.x, w.y);
    if (hit) {
      selectEntity(hit);
    } else {
      // If a Roman unit is selected and user taps empty ground, send a messenger to march there!
      const sel = getSelectedEntity();
      if (sel && sel.isGeneral) {
        sim.orderGeneralRide(w.x, w.y);
        showToast("Your General is riding there!");
      } else if (sel && sel.side === "roman") {
        const res = sim.dispatchMessenger(sel.id, "ADVANCE", w.x, w.y);
        showToast(res.ok ? `Messenger galloping to ${sel.name}` : res.reason);
        updateHud();
        updateSelectionDock();
      }
    }
  }
  if (activePointers.size === 0) dragStart = null;
});

canvas.addEventListener("pointercancel", (e) => {
  activePointers.delete(e.pointerId);
  if (activePointers.size === 0) dragStart = null;
});

canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.15 : 0.87;
  setZoom(cam.zoom * factor, e.clientX, e.clientY);
}, { passive: false });

window.addEventListener("keydown", (e) => {
  keys.add(e.key.toLowerCase());
  if (e.key === " " && sim && !sim.outcome) {
    e.preventDefault();
    togglePause();
  } else if (e.key === "+" || e.key === "=") {
    setZoom(cam.zoom * 1.2);
  } else if (e.key === "-") {
    setZoom(cam.zoom / 1.2);
  }
});

window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

// ============================================================================
// UI BUTTON BINDINGS
// ============================================================================
document.querySelectorAll(".battle-opt").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".battle-opt").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    chosenScenario = btn.dataset.battle;
  });
});

document.getElementById("btnStartBattle").addEventListener("click", () => startBattle(chosenScenario));
document.getElementById("btnPlayAgain").addEventListener("click", () => {
  endModal.classList.add("hidden");
  titleOverlay.classList.remove("hidden");
});

function togglePause() {
  if (!sim) return;
  sim.paused = !sim.paused;
  document.getElementById("btnPause").classList.toggle("active", sim.paused);
}

document.getElementById("btnPause").addEventListener("click", togglePause);
document.getElementById("btnSpeed").addEventListener("click", () => {
  if (!sim) return;
  sim.speedMul = sim.speedMul === 1 ? 2 : 1;
  speedLabelEl.textContent = sim.speedMul + "×";
});

document.getElementById("btnZoomIn").addEventListener("click", () => setZoom(cam.zoom * 1.28));
document.getElementById("btnZoomOut").addEventListener("click", () => setZoom(cam.zoom / 1.28));

document.getElementById("btnGeneral").addEventListener("click", () => {
  if (!sim || !sim.general.alive) return;
  cam.x = sim.general.x;
  cam.y = sim.general.y;
  if (cam.zoom < 0.72) setZoom(0.75);
  selectEntity(sim.general);
  showToast("Centered on your General's horse.");
});

document.getElementById("btnSound").addEventListener("click", () => {
  const muted = audio.toggleMute();
  soundIcoEl.textContent = muted ? "🔇" : "🔊";
});

document.getElementById("btnGuide").addEventListener("click", () => openInfoModal("messenger"));
document.getElementById("btnUnitInfo").addEventListener("click", () => openInfoModal());
document.getElementById("btnCloseInfo").addEventListener("click", closeInfoModal);
document.getElementById("btnDoneInfo").addEventListener("click", closeInfoModal);
document.getElementById("btnReadAloud").addEventListener("click", speakCurrentInfo);

document.querySelectorAll(".ord-btn[data-order]").forEach((btn) => {
  btn.addEventListener("click", () => handleOrderButton(btn.dataset.order));
});

// ============================================================================
// MAIN LOOP
// ============================================================================
function onResize() {
  renderer.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener("resize", onResize);
onResize();

let lastTs = performance.now();
let hudAccum = 0;
let endShown = false;

function showEndModal() {
  endShown = true;
  document.getElementById("endCrest").textContent = sim.outcome === "victory" ? "🦅" : "🛡";
  document.getElementById("endTitle").textContent = sim.outcome === "victory" ? "Victory for Rome" : "Defeat on the Field";
  document.getElementById("endSummary").textContent = sim.outcomeReason;
  document.getElementById("endStats").innerHTML = `
    <div class="end-stat"><span>Roman Survivors</span><strong>${sim.romanAlive.toLocaleString()}</strong></div>
    <div class="end-stat"><span>Enemy Survivors</span><strong>${sim.enemyAlive.toLocaleString()}</strong></div>
    <div class="end-stat"><span>Orders Delivered</span><strong>${sim.ordersDelivered}</strong></div>
    <div class="end-stat"><span>Battle Time</span><strong>${Math.round(sim.time)}s</strong></div>
  `;
  endModal.classList.remove("hidden");
}

function frame(ts) {
  const dt = Math.min((ts - lastTs) / 1000, 0.05);
  lastTs = ts;

  // Keyboard panning
  const panSpeed = (560 / cam.zoom) * dt;
  if (keys.has("w") || keys.has("arrowup")) cam.y = clamp(cam.y - panSpeed, 100, WORLD_H - 100);
  if (keys.has("s") || keys.has("arrowdown")) cam.y = clamp(cam.y + panSpeed, 100, WORLD_H - 100);
  if (keys.has("a") || keys.has("arrowleft")) cam.x = clamp(cam.x - panSpeed, 100, WORLD_W - 100);
  if (keys.has("d") || keys.has("arrowright")) cam.x = clamp(cam.x + panSpeed, 100, WORLD_W - 100);

  if (sim) {
    sim.step(dt);
    renderer.render(sim, cam, selectedId);

    hudAccum += dt;
    if (hudAccum >= 0.15) {
      hudAccum = 0;
      updateHud();
      updateSelectionDock();
    }

    if (sim.outcome && !endShown) {
      showEndModal();
    } else if (!sim.outcome) {
      endShown = false;
    }
  } else {
    // Subtle live background battlefield preview behind title screen
    if (!window.__previewSim) {
      window.__previewSim = new BattleSim("trebia", null);
    }
    renderer.render(window.__previewSim, cam, null);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Clean inspection hook for automated Playwright testing
window.__romanCommand = {
  get sim() { return sim; },
  get cam() { return cam; },
  setZoom,
  selectEntity,
  startBattle,
  openInfoModal,
  closeInfoModal
};
