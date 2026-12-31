// Infantry Square r3 — Renderer, Instanced Army HQ Troopers, Camera, Controls, Minimap & Multiplayer Glue
import * as THREE from 'three';
import { TeamLook, TROOPER_DEFAULT } from './trooper.js?v=r7';
import { MAP, HILLS, CLIFFS, COVERS, BUILDINGS, buildingLabel, heightAt, buildTerrainMesh, riverCenterZ } from './map.js?v=r7';

// View colors: the local player's army is always blue, the opponent always red.
let viewFlip = false;
const viewIdx = (team) => (viewFlip ? 1 - team : team);
import { UNIT_TYPES, UNIT_TYPE_KEYS, buildAllUnitGeometries } from './units.js?v=r7';
import { BattleSim, SIM_SCALE, RESPAWN_DELAY, BUILDING_HP } from './sim.js?v=r7';
import { Net } from './net.js?v=r7';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------- Renderer & Scene ----------------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#b39c78');
scene.fog = new THREE.Fog('#b39c78', 220, 620);

const camera = new THREE.PerspectiveCamera(38, 1, 0.8, 900);

scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x6b5436, 1.55));
const key = new THREE.DirectionalLight(0xfff1dc, 2.35);
key.position.set(35, 62, 28);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -90, right: 90, top: 190, bottom: -190, near: 5, far: 260 });
key.shadow.bias = -0.0005;
key.shadow.normalBias = 0.04;
scene.add(key);
const rim = new THREE.DirectionalLight(0x8fb4ff, 0.85);
rim.position.set(-25, 24, -30);
scene.add(rim);

// Build 3D terrain, river, bridges, cliffs, cover, spawn pads & flags
const { flagVisuals } = buildTerrainMesh(scene);

// ---------------- Squad Buildings (r7) ----------------
// Small barracks: stone base, walls, roof tinted by owner (blue = you, red = enemy, gray = neutral).
const buildingViews = [];
{
  const baseGeo = new THREE.BoxGeometry(5.2, 0.5, 4.4);
  const wallGeo = new THREE.BoxGeometry(4.2, 2.6, 3.4);
  const roofGeo = new THREE.ConeGeometry(3.3, 1.9, 4);
  roofGeo.rotateY(Math.PI / 4);
  const doorGeo = new THREE.BoxGeometry(1.0, 1.6, 0.12);
  const baseMat = new THREE.MeshLambertMaterial({ color: 0x6f6a62, flatShading: true });
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xb9ad98, flatShading: true });
  const doorMat = new THREE.MeshLambertMaterial({ color: 0x3a332b });
  BUILDINGS.forEach((b, i) => {
    const g = new THREE.Group();
    const y = heightAt(b.x, b.z);
    const base = new THREE.Mesh(baseGeo, baseMat); base.position.y = 0.25;
    const wall = new THREE.Mesh(wallGeo, wallMat); wall.position.y = 0.5 + 1.3;
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x8d9299, flatShading: true });
    const roof = new THREE.Mesh(roofGeo, roofMat); roof.position.y = 3.1 + 0.95;
    const door = new THREE.Mesh(doorGeo, doorMat);
    door.position.set(0, 0.5 + 0.8, (b.z >= 0 ? -1 : 1) * 1.72);
    for (const m of [base, wall, roof]) { m.castShadow = true; m.receiveShadow = true; }
    g.add(base, wall, roof, door);
    g.position.set(b.x, y, b.z);
    scene.add(g);
    buildingViews.push({ group: g, roofMat, owner: null });
  });
}
const OWNER_COLORS = [0x2f80ed, 0xd8342a];
function ownerViewColor(owner) {
  if (owner < 0) return 0x8d9299;
  return OWNER_COLORS[viewIdx(owner)];
}
function ownerCss(owner) {
  if (owner < 0) return '#9aa0a8';
  return viewIdx(owner) === 0 ? '#2f80ed' : '#d8342a';
}

// Bars above buildings (HTML overlay): capture/hold bar, plus respawn loading bar while its squad is dead.
const bldgBarsEl = document.createElement('div');
bldgBarsEl.id = 'bldgBars';
document.body.appendChild(bldgBarsEl);
const bldgBars = BUILDINGS.map(() => {
  const el = document.createElement('div');
  el.className = 'bbar';
  el.innerHTML = '<div class="bhold"><i></i></div><div class="bresp"><i></i></div>';
  bldgBarsEl.appendChild(el);
  return { el, hold: el.querySelector('.bhold i'), resp: el.querySelector('.bresp'), respFill: el.querySelector('.bresp i') };
});
const _bp = new THREE.Vector3();
function updateBuildingViews() {
  const playing = mode !== 'menu';
  BUILDINGS.forEach((def, i) => {
    const b = sim.buildings[i];
    const v = buildingViews[i];
    if (!b) return;
    if (v.owner !== b.owner || v.flip !== viewFlip) {
      v.owner = b.owner; v.flip = viewFlip;
      v.roofMat.color.set(ownerViewColor(b.owner));
    }
    const bar = bldgBars[i];
    if (!playing) { bar.el.style.display = 'none'; return; }
    _bp.set(b.x, b.y + 6.2, b.z).project(camera);
    if (_bp.z > 1 || Math.abs(_bp.x) > 1.15 || Math.abs(_bp.y) > 1.15) { bar.el.style.display = 'none'; return; }
    bar.el.style.display = 'block';
    bar.el.style.left = ((_bp.x * 0.5 + 0.5) * window.innerWidth) + 'px';
    bar.el.style.top = ((-_bp.y * 0.5 + 0.5) * window.innerHeight) + 'px';
    const frac = clamp(b.hold / BUILDING_HP, 0, 1);
    bar.hold.style.width = Math.round(frac * 100) + '%';
    // Bar shows the owner's color; while an enemy is wearing it down it turns the shooter's color.
    const col = (frac < 0.999 && b.hitBy >= 0) ? ownerCss(b.hitBy) : ownerCss(b.owner);
    bar.hold.style.background = col;
    const sq = sim.squads[b.id];
    const pending = sq && !sq.alive && sq.respawnTimer > 0 && b.owner >= 0;
    bar.resp.style.display = pending ? 'block' : 'none';
    if (pending) {
      bar.respFill.style.width = Math.round(clamp(1 - sq.respawnTimer / RESPAWN_DELAY, 0, 1) * 100) + '%';
      bar.respFill.style.background = ownerCss(b.owner);
    }
  });
}

// ---------------- Factions & Instanced Army HQ Troopers ----------------
const FACTIONS = [
  { name: 'Blue', nat: { p: '#2f80ed', s: '#ffe14d', suit: 0, sym: 0, sc: 0, vis: 0, glow: 1 }, bolt: 0x3fa0ff, core: 0xe8f6ff },
  { name: 'Red',  nat: { p: '#d8342a', s: '#23272e', suit: 0, sym: 0, sc: 0, vis: 1, glow: 1 }, bolt: 0xff4436, core: 0xfff0ea },
];
const looks = FACTIONS.map(f => {
  const l = new TeamLook();
  l.paint({ ...f.nat, skin: TROOPER_DEFAULT.skin });
  return l;
});

const unitGeos = buildAllUnitGeometries();
// 2 teams x 5 unit types = 10 instanced pairs (20 draw calls total for 132 soldiers!)
const instancedPools = [{}, {}];
for (let team = 0; team < 2; team++) {
  for (const typeKey of UNIT_TYPE_KEYS) {
    const maxCount = 40; // plenty for all squads of this type
    const g = unitGeos[typeKey];
    const teamMesh = new THREE.InstancedMesh(g.team, looks[team].team, maxCount);
    teamMesh.castShadow = true;
    teamMesh.receiveShadow = true;
    teamMesh.frustumCulled = false;
    teamMesh.count = 0;
    scene.add(teamMesh);

    const visorMesh = new THREE.InstancedMesh(g.visor, looks[team].visor, maxCount);
    visorMesh.frustumCulled = false;
    visorMesh.count = 0;
    scene.add(visorMesh);

    instancedPools[team][typeKey] = { teamMesh, visorMesh, idx: 0 };
  }
}

// ---------------- Clean Ground Rings (Selection, Cover, Target, Move Marker) ----------------
function makeRingGeo(inner, outer) {
  const g = new THREE.RingGeometry(inner, outer, 28);
  g.rotateX(-Math.PI / 2);
  return g;
}
const selRingGeo = makeRingGeo(2.2, 2.29);
const selRingMat = new THREE.MeshBasicMaterial({ color: 0x6cc0ff, transparent: true, opacity: 0.62, depthWrite: false });
const covRingGeo = makeRingGeo(2.44, 2.53);
const covRingMat = new THREE.MeshBasicMaterial({ color: 0x3fdc6e, transparent: true, opacity: 0.6, depthWrite: false });
const tgtRingGeo = makeRingGeo(2.25, 2.52);
const tgtRingMat = new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.92, depthWrite: false });

const selPool = new THREE.InstancedMesh(selRingGeo, selRingMat, 30);
selPool.frustumCulled = false; selPool.count = 0; scene.add(selPool);
const covPool = new THREE.InstancedMesh(covRingGeo, covRingMat, 30);
covPool.frustumCulled = false; covPool.count = 0; scene.add(covPool);
const tgtPool = new THREE.InstancedMesh(tgtRingGeo, tgtRingMat, 30);
tgtPool.frustumCulled = false; tgtPool.count = 0; scene.add(tgtPool);

// Move command chevron marker
const moveMarker = new THREE.Group();
const mmRing = new THREE.Mesh(makeRingGeo(0.9, 1.15), new THREE.MeshBasicMaterial({ color: 0x4db4ff, transparent: true, opacity: 0.9, depthWrite: false }));
moveMarker.add(mmRing);
moveMarker.visible = false;
scene.add(moveMarker);
let moveMarkerAge = 99;

// ---------------- Procedural Audio ----------------
const sfx = {
  ctx: null, muted: false, master: null, lastPew: 0,
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC(); this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.4;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.4; },
  pew(team, isRocket = false) {
    const c = this.ctx; if (!c || this.muted) return;
    const now = c.currentTime;
    if (!isRocket && now - this.lastPew < 0.045) return;
    this.lastPew = now;
    const o = c.createOscillator(), g = c.createGain();
    o.type = isRocket ? 'sawtooth' : 'triangle';
    const f0 = isRocket ? 260 : (team === 0 ? 1420 : 1180);
    o.frequency.setValueAtTime(f0 * (0.93 + Math.random() * 0.14), now);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.25, now + (isRocket ? 0.25 : 0.11));
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(isRocket ? 0.22 : 0.11, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (isRocket ? 0.28 : 0.13));
    o.connect(g).connect(this.master); o.start(now); o.stop(now + (isRocket ? 0.3 : 0.15));
  },
  boom() {
    const c = this.ctx; if (!c || this.muted) return;
    const now = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(115, now); o.frequency.exponentialRampToValueAtTime(32, now + 0.32);
    g.gain.setValueAtTime(0.28, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    o.connect(g).connect(this.master); o.start(now); o.stop(now + 0.37);
  },
  order() {
    const c = this.ctx; if (!c || this.muted) return;
    const now = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(640, now); o.frequency.exponentialRampToValueAtTime(920, now + 0.07);
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.08, now + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    o.connect(g).connect(this.master); o.start(now); o.stop(now + 0.11);
  },
};

// ---------------- Visual Bolts & Explosions ----------------
const boltGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.35, 5, 1, true);
boltGeo.rotateX(Math.PI / 2);
const boltMats = [
  new THREE.MeshBasicMaterial({ color: FACTIONS[0].bolt }),
  new THREE.MeshBasicMaterial({ color: FACTIONS[1].bolt }),
  new THREE.MeshBasicMaterial({ color: 0xffa834 }), // rocket
];
const boomGeo = new THREE.SphereGeometry(1, 8, 6);
const boomMat = new THREE.MeshBasicMaterial({ color: 0xff7b24, transparent: true, opacity: 0.9 });
const bolts = [];
const booms = [];

function spawnBolt(team, from, to, isRocket) {
  if (bolts.length > 90) return;
  const m = new THREE.Mesh(boltGeo, isRocket ? boltMats[2] : boltMats[viewIdx(team)]);
  if (isRocket) m.scale.set(2.2, 2.2, 1.4);
  m.position.set(from.x, from.y, from.z);
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const dist = Math.hypot(dx, dy, dz) || 1;
  m.lookAt(to.x, to.y, to.z);
  scene.add(m);
  const speed = isRocket ? 34 : 62;
  bolts.push({ mesh: m, vx: (dx / dist) * speed, vy: (dy / dist) * speed, vz: (dz / dist) * speed, life: dist / speed, age: 0 });
}

function spawnBoom(x, y, z) {
  if (booms.length > 24) return;
  const m = new THREE.Mesh(boomGeo, boomMat.clone());
  m.position.set(x, y + 0.6, z);
  m.scale.setScalar(0.4);
  scene.add(m);
  booms.push({ mesh: m, age: 0, life: 0.42 });
}

// ---------------- Game Session & Simulation ----------------
const SOLO_SAVE_KEY = 'isq_r3_solo_save';
let mode = 'menu'; // menu | solo | mp-host | mp-guest
let myTeam = 0;    // 0 = Blue, 1 = Red
let mpGameId = null;
let mpGameName = '';
let mpSyncTimer = 0;
let mpOrderSeq = 0;
let mpLastAppliedSeq = 0;
let mpOpponentOnline = false;
let mpPaused = false;
let selectedIds = new Set();
let boxMode = false;       // phone: Box toggle makes a one-finger drag draw a selection box
let sideMenuOpen = false;

const sim = new BattleSim({
  onShot(s, from, to, hit, def) {
    spawnBolt(s.team, from, to, def.splash > 0);
    // Play sound if near camera target
    if (Math.hypot(s.x - camTarget.x, s.z - camTarget.z) < 55) {
      sfx.pew(viewIdx(s.team), def.splash > 0);
    }
  },
  onExplosion(x, y, z) {
    spawnBoom(x, y, z);
    if (Math.hypot(x - camTarget.x, z - camTarget.z) < 60) sfx.boom();
  },
  onRespawn(s, b) {
    if (s.team === myTeam) showToast(buildingLabel(b) + ' squad ready');
  },
  onCapture(b, team) {
    if (team === myTeam) showToast(buildingLabel(b) + ' captured');
    else showToast(buildingLabel(b) + ' lost');
  },
  onWin(w) {
    showEnd(w);
  },
});

// ---------------- Camera (Pan, Pinch Zoom, Home Jump) ----------------
const camTarget = new THREE.Vector3(0, 0, 56);
let camDist = 52;
const CAM_PITCH = 0.86; // radians above horizon (~49 deg)
const keysDown = new Set();

function jumpHome() {
  const fp = MAP.FLAG_POS[myTeam];
  // Pulled back far enough to see the flag and both rifle buildings on a phone.
  camTarget.set(fp.x, 0, fp.z + (myTeam === 0 ? -8 : 8));
  camDist = window.innerWidth < 520 ? 124 : 84;
}

function updateCamera(dt) {
  // Keyboard WASD / Arrows pan
  const panSpd = (camDist * 0.95) * dt;
  const dir = myTeam === 0 ? 1 : -1;
  if (keysDown.has('KeyW') || keysDown.has('ArrowUp'))    camTarget.z -= panSpd * dir;
  if (keysDown.has('KeyS') || keysDown.has('ArrowDown'))  camTarget.z += panSpd * dir;
  if (keysDown.has('KeyA') || keysDown.has('ArrowLeft'))  camTarget.x -= panSpd * dir;
  if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) camTarget.x += panSpd * dir;

  camTarget.x = clamp(camTarget.x, -MAP.HALF_W + 6, MAP.HALF_W - 6);
  camTarget.z = clamp(camTarget.z, -MAP.HALF_L + 6, MAP.HALF_L - 6);
  camDist = clamp(camDist, 22, 460);

  const zSign = myTeam === 0 ? 1 : -1; // Blue looks north (-Z), Red looks south (+Z)
  const hDist = Math.cos(CAM_PITCH) * camDist;
  const vDist = Math.sin(CAM_PITCH) * camDist;
  camera.position.set(camTarget.x, vDist, camTarget.z + hDist * zSign);
  camera.lookAt(camTarget.x, 0.5, camTarget.z);
}

// ---------------- Raycasting & Input (Phone Touch + Desktop Mouse) ----------------
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _ndc = new THREE.Vector2(), _hit = new THREE.Vector3();

function groundAt(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  _ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(_ndc, camera);
  return raycaster.ray.intersectPlane(groundPlane, _hit) ? _hit.clone() : null;
}

function squadAt(worldPt, teamFilter = -1, radius = 3.6) {
  let best = null, bestD = radius;
  for (const s of sim.squads) {
    if (!s.alive) continue;
    if (teamFilter >= 0 && s.team !== teamFilter) continue;
    const d = Math.hypot(s.x - worldPt.x, s.z - worldPt.z);
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

function issueOrder(order) {
  if (mode === 'mp-guest') {
    mpOrderSeq++;
    Net.sendGuestOrder(mpGameId, mpOrderSeq, order).catch(() => {});
  } else {
    sim.applyOrder(order, myTeam);
  }
  sfx.order();
}

// Double tap / double click on your own squad selects all your living squads of its type
const DOUBLE_TAP_MS = 400;
let lastFriendlyTap = null;

function selectSameType(squad) {
  selectedIds.clear();
  for (const q of sim.squads) {
    if (q.team === myTeam && q.alive && q.type === squad.type) selectedIds.add(q.id);
  }
  syncHudButtons();
}

// Building under a screen point: near its footprint on the ground or on its body/roof.
function buildingAtScreen(clientX, clientY, pt) {
  let best = -1, bestD = Infinity;
  for (const b of sim.buildings) {
    const d = Math.hypot(b.x - pt.x, b.z - pt.z);
    let sd = Infinity;
    for (const h of [0.5, 3, 5]) {
      const v = new THREE.Vector3(b.x, b.y + h, b.z).project(camera);
      const sx = (v.x * 0.5 + 0.5) * window.innerWidth, sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
      sd = Math.min(sd, Math.hypot(sx - clientX, sy - clientY));
    }
    const score = Math.min(d * 6, sd);
    if ((d < 4.2 || sd < 26) && score < bestD) { bestD = score; best = b.id; }
  }
  return best;
}

function handleTap(clientX, clientY, isRightClick = false, shiftKey = false) {
  if (mode === 'menu' || sim.winner !== -1) return;
  sfx.unlock();
  const pt = groundAt(clientX, clientY);
  if (!pt) return;

  const now = performance.now();
  const prev = lastFriendlyTap;
  lastFriendlyTap = null;

  if (!isRightClick) {
    // Check if tapping a friendly squad
    const friendly = squadAt(pt, myTeam, 3.8);
    const prevSquad = prev ? sim.squads[prev.id] : null;
    if (prevSquad && prevSquad.alive && prevSquad.team === myTeam && !shiftKey && now - prev.time <= DOUBLE_TAP_MS) {
      const nearPrev = Math.hypot(clientX - prev.x, clientY - prev.y) <= 40;
      // The second tap may land just beside a moving squad; never turn it into a move order
      if ((friendly && friendly.id === prevSquad.id) || (nearPrev && (!friendly || friendly.type === prevSquad.type))) {
        selectSameType(prevSquad);
        return;
      }
    }
    if (friendly) {
      if (shiftKey) {
        if (selectedIds.has(friendly.id)) selectedIds.delete(friendly.id);
        else selectedIds.add(friendly.id);
      } else {
        selectedIds.clear();
        selectedIds.add(friendly.id);
        lastFriendlyTap = { id: friendly.id, time: now, x: clientX, y: clientY };
      }
      syncHudButtons();
      return;
    }
  }

  const bid = buildingAtScreen(clientX, clientY, pt);

  // If we have squads selected, tapping enemy attacks, tapping ground moves
  if (selectedIds.size > 0) {
    const enemy = squadAt(pt, 1 - myTeam, 4.2);
    const ids = [...selectedIds].filter(id => sim.squads[id] && sim.squads[id].alive);
    if (!ids.length) return;
    if (!enemy && bid >= 0 && sim.buildings[bid].owner !== myTeam) {
      // Shoot the building until it is ours
      issueOrder({ kind: 'attackBuilding', ids, buildingId: bid });
      moveMarker.position.set(sim.buildings[bid].x, sim.buildings[bid].y + 0.12, sim.buildings[bid].z);
      moveMarker.visible = true;
      moveMarkerAge = 0;
    } else if (enemy) {
      issueOrder({ kind: 'attack', ids, targetId: enemy.id });
    } else {
      issueOrder({ kind: 'move', ids, x: pt.x, z: pt.z });
      moveMarker.position.set(pt.x, heightAt(pt.x, pt.z) + 0.12, pt.z);
      moveMarker.visible = true;
      moveMarkerAge = 0;
    }
    return;
  }

  // Nothing selected: tapping a building opens its info card
  if (bid >= 0) openInfoCard(bid);
  else closeInfoCard();
}

// Pointer & Touch State
const activePointers = new Map();
let panLast = null;
let pinchStartDist = 0, pinchStartCam = 50;
let dragStart = null;
let isBoxSelecting = false;
let isPanning = false;
const selBoxEl = document.getElementById('selBox');

canvas.addEventListener('contextmenu', e => e.preventDefault());

canvas.addEventListener('pointerdown', e => {
  if (mode === 'menu') return;
  sfx.unlock();
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

  if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    pinchStartCam = camDist;
    isPanning = false;
    isBoxSelecting = false;
    selBoxEl.style.display = 'none';
    return;
  }

  dragStart = { x: e.clientX, y: e.clientY, button: e.button, type: e.pointerType, shift: e.shiftKey };
  panLast = { x: e.clientX, y: e.clientY };
  isPanning = false;
  isBoxSelecting = false;
});

canvas.addEventListener('pointermove', e => {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

  // Two-finger pinch zoom
  if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (pinchStartDist > 10) {
      camDist = clamp(pinchStartCam * (pinchStartDist / d), 22, 460);
    }
    return;
  }

  if (!dragStart) return;
  const moved = Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y);
  if (moved > 8) {
    // Touch 1-finger drag OR desktop right/middle drag = PAN camera
    if ((dragStart.type === 'touch' && !boxMode) || dragStart.button === 1 || dragStart.button === 2) {
      isPanning = true;
      const dx = e.clientX - panLast.x;
      const dy = e.clientY - panLast.y;
      const scale = camDist * 0.0018;
      const dir = myTeam === 0 ? 1 : -1;
      camTarget.x -= dx * scale * dir;
      camTarget.z -= dy * scale * dir * 1.3;
    } else if (dragStart.button === 0) {
      // Desktop left-drag, or phone drag while Box is on = box select
      isBoxSelecting = true;
      const x0 = Math.min(dragStart.x, e.clientX), y0 = Math.min(dragStart.y, e.clientY);
      const w = Math.abs(e.clientX - dragStart.x), h = Math.abs(e.clientY - dragStart.y);
      selBoxEl.style.display = 'block';
      selBoxEl.style.left = x0 + 'px'; selBoxEl.style.top = y0 + 'px';
      selBoxEl.style.width = w + 'px'; selBoxEl.style.height = h + 'px';
    }
  }
  panLast = { x: e.clientX, y: e.clientY };
});

function finishPointer(e) {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.delete(e.pointerId);

  if (isBoxSelecting && dragStart) {
    const x0 = Math.min(dragStart.x, e.clientX), x1 = Math.max(dragStart.x, e.clientX);
    const y0 = Math.min(dragStart.y, e.clientY), y1 = Math.max(dragStart.y, e.clientY);
    if (!dragStart.shift) selectedIds.clear();
    for (const s of sim.squads) {
      if (s.team !== myTeam || !s.alive) continue;
      const sp = screenOf(s.x, s.z);
      if (sp.x >= x0 && sp.x <= x1 && sp.y >= y0 && sp.y <= y1) selectedIds.add(s.id);
    }
    selBoxEl.style.display = 'none';
    isBoxSelecting = false;
    syncHudButtons();
  } else if (!isPanning && dragStart && activePointers.size === 0) {
    const moved = Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y);
    if (moved <= 10) {
      handleTap(e.clientX, e.clientY, dragStart.button === 2, dragStart.shift);
    }
  }
  if (activePointers.size === 0) { dragStart = null; isPanning = false; }
}
canvas.addEventListener('pointerup', finishPointer);
canvas.addEventListener('pointercancel', finishPointer);

canvas.addEventListener('wheel', e => {
  if (mode === 'menu') return;
  e.preventDefault();
  camDist = clamp(camDist * (1 + Math.sign(e.deltaY) * 0.1), 22, 460);
}, { passive: false });

window.addEventListener('keydown', e => {
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  keysDown.add(e.code);
  if (e.code === 'KeyH') jumpHome();
});
window.addEventListener('keyup', e => keysDown.delete(e.code));

// ---------------- Minimap ----------------
const miniCv = document.getElementById('minimap');
const miniCtx = miniCv.getContext('2d');

function mapToMini(x, z) {
  const w = miniCv.width, h = miniCv.height;
  // Flip orientation if playing Red so your base is always at the bottom of the minimap
  const mx = myTeam === 0 ? ((x + MAP.HALF_W) / (MAP.HALF_W * 2)) * w : ((MAP.HALF_W - x) / (MAP.HALF_W * 2)) * w;
  const mz = myTeam === 0 ? ((z + MAP.HALF_L) / (MAP.HALF_L * 2)) * h : ((MAP.HALF_L - z) / (MAP.HALF_L * 2)) * h;
  return [mx, mz];
}

function miniToWorld(clientX, clientY) {
  const r = miniCv.getBoundingClientRect();
  const nx = clamp((clientX - r.left) / r.width, 0, 1);
  const nz = clamp((clientY - r.top) / r.height, 0, 1);
  const x = myTeam === 0 ? -MAP.HALF_W + nx * MAP.HALF_W * 2 : MAP.HALF_W - nx * MAP.HALF_W * 2;
  const z = myTeam === 0 ? -MAP.HALF_L + nz * MAP.HALF_L * 2 : MAP.HALF_L - nz * MAP.HALF_L * 2;
  return { x, z };
}

let miniDragging = false;
miniCv.addEventListener('pointerdown', e => {
  miniDragging = true;
  miniCv.setPointerCapture(e.pointerId);
  const p = miniToWorld(e.clientX, e.clientY);
  camTarget.set(p.x, 0, p.z);
});
miniCv.addEventListener('pointermove', e => {
  if (!miniDragging) return;
  const p = miniToWorld(e.clientX, e.clientY);
  camTarget.set(p.x, 0, p.z);
});
miniCv.addEventListener('pointerup', () => { miniDragging = false; });

function drawMinimap() {
  const w = miniCv.width, h = miniCv.height;
  const g = miniCtx;
  g.fillStyle = '#9e8764';
  g.fillRect(0, 0, w, h);

  // Squad buildings (small squares in the owner's color, gray if neutral)
  for (const b of sim.buildings) {
    const [mx, mz] = mapToMini(b.x, b.z);
    g.fillStyle = ownerCss(b.owner);
    g.fillRect(mx - 2.6, mz - 2.6, 5.2, 5.2);
  }

  // River
  g.strokeStyle = '#3f7ea3';
  g.lineWidth = 5;
  g.beginPath();
  for (let i = 0; i <= 20; i++) {
    const wx = -MAP.HALF_W + (i / 20) * MAP.HALF_W * 2;
    const [mx, mz] = mapToMini(wx, riverCenterZ(wx));
    if (i === 0) g.moveTo(mx, mz); else g.lineTo(mx, mz);
  }
  g.stroke();

  // Bridges
  g.fillStyle = '#cbb996';
  for (const b of MAP.BRIDGES) {
    const [mx, mz] = mapToMini(b.x, riverCenterZ(b.x));
    g.fillRect(mx - 4, mz - 4, 8, 8);
  }

  // Cliffs
  g.fillStyle = '#5e4d3a';
  for (const c of CLIFFS) {
    const [mx, mz] = mapToMini(c.x, c.z);
    g.beginPath();
    g.arc(mx, mz, 3.2, 0, Math.PI * 2);
    g.fill();
  }

  // Flags (gold diamonds)
  for (let t = 0; t < 2; t++) {
    const fp = MAP.FLAG_POS[t];
    const [mx, mz] = mapToMini(fp.x, fp.z);
    g.fillStyle = '#f4c430';
    g.beginPath();
    g.arc(mx, mz, 4.2, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = viewIdx(t) === 0 ? '#2f80ed' : '#d8342a';
    g.lineWidth = 1.6;
    g.stroke();
  }

  // Squads
  for (const s of sim.squads) {
    if (!s.alive) continue;
    const [mx, mz] = mapToMini(s.x, s.z);
    g.fillStyle = viewIdx(s.team) === 0 ? '#4db4ff' : '#ff5547';
    g.beginPath();
    g.arc(mx, mz, selectedIds.has(s.id) ? 3.2 : 2.2, 0, Math.PI * 2);
    g.fill();
    if (selectedIds.has(s.id)) {
      g.strokeStyle = '#fff';
      g.lineWidth = 1;
      g.stroke();
    }
  }

  // Camera viewport box
  const [cx, cz] = mapToMini(camTarget.x, camTarget.z);
  const bw = (camDist * 0.72 / (MAP.HALF_W * 2)) * w;
  const bh = (camDist * 0.65 / (MAP.HALF_L * 2)) * h;
  g.strokeStyle = 'rgba(255,255,255,.85)';
  g.lineWidth = 1.2;
  g.strokeRect(cx - bw * 0.5, cz - bh * 0.5, bw, bh);
}

// ---------------- Render Sync (Instanced Troopers + Rings + Flags) ----------------
// Lowest point of each model through the transition into a flat prone pose.
for (const typeKey of UNIT_TYPE_KEYS) {
  const g = unitGeos[typeKey];
  const lows = [];
  for (let j = 0; j <= 32; j++) {
    const pr = j / 32;
    const a = pr * Math.PI / 2;
    const thickness = 1 - 0.4 * pr;
    const cy = Math.cos(a), sy = Math.sin(a);
    let low = Infinity;
    for (const geo of [g.team, g.visor]) {
      const attr = geo.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        low = Math.min(low, attr.getY(i) * cy - attr.getZ(i) * sy * thickness);
      }
    }
    lows.push(low);
  }
  for (let team = 0; team < 2; team++) instancedPools[team][typeKey].proneLows = lows;
}
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

// Obstacles a lying body should not sink into: cliff rocks, cover walls/crates, buildings.
function obstacleAt(px, pz) {
  for (const c of CLIFFS) {
    const dx = (px - c.x) / (c.rx + 0.6), dz = (pz - c.z) / (c.rz + 0.6);
    if (dx * dx + dz * dz <= 1) return { x: c.x, z: c.z };
  }
  for (const c of COVERS) {
    const r = c.w * 0.5 + 0.7;
    if ((px - c.x) ** 2 + (pz - c.z) ** 2 <= r * r) return { x: c.x, z: c.z };
  }
  for (const b of BUILDINGS) {
    if (Math.abs(px - b.x) < 3.0 && Math.abs(pz - b.z) < 2.6) return { x: b.x, z: b.z };
  }
  return null;
}

// Slide a lying body out of any obstacle, away from that obstacle's center.
function clearOfObstacles(x, z, sx, sz) {
  let px = x, pz = z;
  for (let iter = 0; iter < 4; iter++) {
    const o = obstacleAt(px, pz);
    if (!o) return { x: px, z: pz };
    let dx = px - o.x, dz = pz - o.z;
    let d = Math.hypot(dx, dz);
    if (d < 0.01) { dx = sx - o.x; dz = sz - o.z; d = Math.hypot(dx, dz) || 1; }
    px += (dx / d) * 0.6;
    pz += (dz / d) * 0.6;
  }
  return obstacleAt(px, pz) ? { x: sx, z: sz } : { x: px, z: pz };
}

const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _scl = new THREE.Vector3();

function renderSync(dt) {
  // Reset instance counts
  for (let t = 0; t < 2; t++) {
    for (const k of UNIT_TYPE_KEYS) instancedPools[t][k].idx = 0;
  }

  let selIdx = 0, covIdx = 0, tgtIdx = 0;
  const targetSet = new Set();
  for (const id of selectedIds) {
    const s = sim.squads[id];
    if (s && s.alive && s.targetId >= 0) targetSet.add(s.targetId);
  }

  for (const s of sim.squads) {
    const def = UNIT_TYPES[s.type];
    const pool = instancedPools[s.team][s.type];

    // Soldiers
    for (const u of s.soldiers) {
      if (!u.alive && u.deathT >= 1) continue;
      const wp = sim.soldierWorldPos(s, u);
      const scale = def.scale * (u.alive ? 1 : Math.max(0.01, 1 - u.deathT * 0.25));
      const bob = (u.alive && s.moving) ? Math.abs(Math.sin(u.stride)) * (s.cover ? 0.04 : 0.14) : 0;
      const sway = (u.alive && s.moving && !s.cover) ? Math.sin(u.stride) * 0.09 : 0;

      if (!u.alive) {
        _pos.set(wp.x, wp.y + 0.18, wp.z);
        _euler.set(Math.PI * 0.48 * Math.min(1, u.deathT * 2), s.face, 0.2);
      } else if (u.prone > 0.001) {
        // Both camera views look along the battle axis. Lying straight forward
        // therefore projects almost like standing, so angle prone troopers across
        // the screen. This changes only the rendered pose, not movement or aiming.
        const pr = clamp(u.prone, 0, 1);
        const viewSign = myTeam === 0 ? 1 : -1;
        const depth = -Math.cos(s.face) * viewSign;
        const crawlTarget = s.moving ? 1 : 0;
        u.crawlBlend = (u.crawlBlend || 0) + (crawlTarget - (u.crawlBlend || 0)) * Math.min(1, dt * 10);
        const crawl = Math.sin(u.stride) * u.crawlBlend;

        // Spread into two columns so neighboring prone bodies remain visible.
        const col = u.idx % 2;
        const row = Math.floor(u.idx / 2);
        const rows = Math.ceil(def.count / 2);
        const side = col === 0 ? -1 : 1;
        const lastAlone = col === 0 && u.idx === def.count - 1;
        const targetX = s.x + (lastAlone ? 0 : side) * viewSign * 1.05 * scale;
        const targetZ = s.z + (row - (rows - 1) / 2) * viewSign * 1.15 * scale;
        // Near walls the sideways spread would push bodies into the obstacle, so stay in formation there.
        const spread = (obstacleAt(targetX, targetZ) || obstacleAt(wp.x, wp.z)) ? 0 : pr;
        const cx = wp.x + (targetX - wp.x) * spread;
        const cz = wp.z + (targetZ - wp.z) * spread;

        // Every prone trooper lies the same way, so heads line up on one side instead of feet meeting.
        const targetYaw = viewSign * Math.PI / 2 + depth * 0.12;
        const yaw = s.face + wrapAngle(targetYaw - s.face) * pr + crawl * 0.18 * pr;
        _euler.set(pr * Math.PI / 2, yaw, 0);

        // Pivot around the body's center and keep every part above the ground.
        const mid = 0.85 * scale;
        const sample = pr * 32;
        const lo = Math.min(31, Math.floor(sample));
        const low = pool.proneLows[lo] + (pool.proneLows[lo + 1] - pool.proneLows[lo]) * (sample - lo);
        const ground = wp.y + (heightAt(cx, cz) - wp.y) * pr;
        const crawlLift = Math.abs(Math.sin(u.stride)) * 0.035 * u.crawlBlend * pr;
        _pos.set(
          cx - Math.sin(yaw) * Math.sin(pr * Math.PI / 2) * mid + Math.sin(s.face) * crawl * 0.10 * pr * scale,
          ground + (1 - pr) * bob - low * scale + crawlLift,
          cz - Math.cos(yaw) * Math.sin(pr * Math.PI / 2) * mid + Math.cos(s.face) * crawl * 0.10 * pr * scale
        );
      } else {
        _pos.set(wp.x, wp.y + bob, wp.z);
        _euler.set(-u.recoil * 0.14, s.face, sway);
      }

      if (u.alive && u.prone > 0.001) {
        // Keep lying bodies out of cliff rocks and cover walls/crates.
        const push = clearOfObstacles(_pos.x, _pos.z, s.x, s.z);
        _pos.x = push.x; _pos.z = push.z;
      }
      _quat.setFromEuler(_euler);
      _scl.setScalar(scale);
      if (u.alive && u.prone > 0.001) _scl.z *= 1 - 0.4 * clamp(u.prone, 0, 1);
      _mat.compose(_pos, _quat, _scl);

      const i = pool.idx++;
      pool.teamMesh.setMatrixAt(i, _mat);
      pool.visorMesh.setMatrixAt(i, _mat);
    }

    if (!s.alive) continue;

    // Ground rings (clean, subtle, no floating text)
    if (selectedIds.has(s.id) && s.team === myTeam) {
      _pos.set(s.x, s.y + 0.12, s.z);
      _quat.identity();
      _scl.setScalar(def.ringR / 2.25);
      _mat.compose(_pos, _quat, _scl);
      selPool.setMatrixAt(selIdx++, _mat);
    }
    if (s.cover) {
      _pos.set(s.x, s.y + 0.1, s.z);
      _quat.identity();
      _scl.setScalar(def.ringR / 2.25);
      _mat.compose(_pos, _quat, _scl);
      covPool.setMatrixAt(covIdx++, _mat);
    }
    if (targetSet.has(s.id)) {
      _pos.set(s.x, s.y + 0.13, s.z);
      _quat.identity();
      _scl.setScalar(def.ringR / 2.25);
      _mat.compose(_pos, _quat, _scl);
      tgtPool.setMatrixAt(tgtIdx++, _mat);
    }
  }

  for (let t = 0; t < 2; t++) {
    for (const k of UNIT_TYPE_KEYS) {
      const p = instancedPools[t][k];
      p.teamMesh.count = p.idx;
      p.visorMesh.count = p.idx;
      p.teamMesh.instanceMatrix.needsUpdate = true;
      p.visorMesh.instanceMatrix.needsUpdate = true;
    }
  }
  selPool.count = selIdx; selPool.instanceMatrix.needsUpdate = true;
  covPool.count = covIdx; covPool.instanceMatrix.needsUpdate = true;
  tgtPool.count = tgtIdx; tgtPool.instanceMatrix.needsUpdate = true;

  // Move marker pulse
  if (moveMarker.visible) {
    moveMarkerAge += dt;
    const sc = 1 + moveMarkerAge * 0.9;
    moveMarker.scale.setScalar(sc);
    mmRing.material.opacity = Math.max(0, 0.9 - moveMarkerAge * 1.3);
    if (moveMarkerAge > 0.72) moveMarker.visible = false;
  }

  // Flag banners flutter & lower as captured
  const tNow = performance.now() * 0.003;
  for (let t = 0; t < 2; t++) {
    const fv = flagVisuals[t];
    const prog = sim.flagProgress[t];
    fv.banner.position.y = fv.baseY + 6.8 - prog * 4.4;
    fv.banner.rotation.y = Math.sin(tNow + t * 2) * 0.18;
    if (prog > 0.005) {
      fv.fill.visible = true;
      fv.fill.scale.setScalar(Math.max(0.05, prog));
    } else {
      fv.fill.visible = false;
    }
  }

  // Bolts & explosions
  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i];
    b.age += dt;
    b.mesh.position.x += b.vx * dt;
    b.mesh.position.y += b.vy * dt;
    b.mesh.position.z += b.vz * dt;
    if (b.age >= b.life) { scene.remove(b.mesh); bolts.splice(i, 1); }
  }
  for (let i = booms.length - 1; i >= 0; i--) {
    const b = booms[i];
    b.age += dt;
    const p = b.age / b.life;
    b.mesh.scale.setScalar(0.5 + p * 3.1);
    b.mesh.material.opacity = Math.max(0, (1 - p) * 0.85);
    if (b.age >= b.life) { scene.remove(b.mesh); b.mesh.material.dispose(); booms.splice(i, 1); }
  }
}

// ---------------- Building Info Card (tap a building with nothing selected) ----------------
const infoCard = document.getElementById('infoCard');
let infoBuilding = -1;
const TYPE_ROLE = {
  rifle: 'Rifle squad', heavy: 'Heavy squad', sniper: 'Sniper squad', scout: 'Scout squad', rocket: 'Rocket squad',
};
function ownerName(owner) {
  if (owner < 0) return 'Nobody (neutral)';
  return owner === myTeam ? 'You' : 'Enemy';
}
function openInfoCard(bid) {
  infoBuilding = bid;
  updateInfoCard();
  infoCard.classList.remove('hidden');
}
function closeInfoCard() {
  infoBuilding = -1;
  infoCard.classList.add('hidden');
}
function buildingCardText(b) {
  const label = buildingLabel(b);
  const sq = sim.squads[b.id];
  const owner = ownerName(b.owner);
  let state;
  if (b.owner < 0) state = 'Shoot it until it is yours to get its squad.';
  else if (b.owner === myTeam) state = 'Yours. Its squad comes back here when wiped out.';
  else state = 'Enemy held. Shoot it until it is yours to steal its squad.';
  if (sq && !sq.alive && sq.respawnTimer > 0 && b.owner >= 0) state += ' Squad returning in ' + Math.ceil(sq.respawnTimer) + 's.';
  return { label, owner, state, role: TYPE_ROLE[b.type] };
}
function updateInfoCard() {
  if (infoBuilding < 0) return;
  const b = sim.buildings[infoBuilding];
  const t = buildingCardText(b);
  document.getElementById('infoTitle').textContent = t.label;
  document.getElementById('infoOwner').textContent = 'Owner: ' + t.owner;
  document.getElementById('infoOwner').style.color = ownerCss(b.owner) === '#9aa0a8' ? '#d5d9de' : ownerCss(b.owner);
  document.getElementById('infoText').textContent = 'Gives one ' + t.role + '. ' + t.state;
  const pic = document.getElementById('infoPic');
  pic.style.background = ownerCss(b.owner);
}
function speak(text) {
  try {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  } catch (_) {}
}
document.getElementById('infoSpeak').addEventListener('click', () => {
  if (infoBuilding < 0) return;
  const t = buildingCardText(sim.buildings[infoBuilding]);
  speak(t.label + '. Owner: ' + t.owner + '. Gives one ' + t.role + '. ' + t.state);
});
document.getElementById('infoClose').addEventListener('click', closeInfoCard);

// ---------------- HUD & Lobby UI ----------------
const topbar = document.getElementById('topbar');
const minimapWrap = document.getElementById('minimapWrap');
const coverBtn = document.getElementById('cover');
const sideMenu = document.getElementById('sideMenu');
const botBar = document.getElementById('botBar');
const menuOverlay = document.getElementById('menuOverlay');
const bSqEl = document.getElementById('bSq');
const rSqEl = document.getElementById('rSq');
const bCapEl = document.getElementById('bCap');
const rCapEl = document.getElementById('rCap');
const netBadgeEl = document.getElementById('netBadge');
const resultEl = document.getElementById('result');
const boxModeBtn = document.getElementById('boxMode');
const soundBtn = document.getElementById('soundBtn');
const btnResumeSolo = document.getElementById('btnResumeSolo');
const gameListEl = document.getElementById('gameList');
const lobbyErrEl = document.getElementById('lobbyErr');

let toastTimer = null;
function showToast(msg) {
  resultEl.textContent = msg;
  resultEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { if (sim.winner === -1) resultEl.classList.remove('show'); }, 2400);
}
function showResult(msg) {
  clearTimeout(toastTimer);
  resultEl.textContent = msg;
  resultEl.classList.add('show');
}

function setHudVisible(show) {
  for (const el of [topbar, minimapWrap, botBar]) {
    el.classList.toggle('hudHidden', !show);
  }
  menuOverlay.classList.toggle('hidden', show);
  if (!show) closeSideMenu();
}

function clearSelection() {
  selectedIds.clear();
  syncHudButtons();
}

function syncHudButtons() {
  // Prune dead squads from selection
  for (const id of [...selectedIds]) {
    if (!sim.squads[id] || !sim.squads[id].alive) selectedIds.delete(id);
  }
  const sel = [...selectedIds];
  const allCover = sel.length > 0 && sel.every(id => sim.squads[id] && sim.squads[id].cover);
  coverBtn.disabled = sel.length === 0;
  coverBtn.classList.toggle('on', allCover);
  coverBtn.setAttribute('aria-pressed', String(allCover));
  boxModeBtn.classList.toggle('on', boxMode);
  boxModeBtn.setAttribute('aria-pressed', String(boxMode));
}

function updateTopHud() {
  const me = myTeam, foe = 1 - myTeam;
  bSqEl.textContent = String(sim.aliveSquadCount(me));
  rSqEl.textContent = String(sim.aliveSquadCount(foe));
  // Left bar = my progress capturing the enemy flag; right bar = enemy progress on my flag
  bCapEl.style.width = Math.round(sim.flagProgress[foe] * 100) + '%';
  rCapEl.style.width = Math.round(sim.flagProgress[me] * 100) + '%';
  if (mode === 'mp-host' || mode === 'mp-guest') {
    netBadgeEl.style.display = 'inline';
    netBadgeEl.textContent = mpOpponentOnline ? '2P · Blue' : 'Waiting...';
  } else {
    netBadgeEl.style.display = 'none';
  }
}

// Button handlers
boxModeBtn.addEventListener('click', () => { sfx.unlock(); boxMode = !boxMode; syncHudButtons(); });
coverBtn.addEventListener('click', () => {
  sfx.unlock();
  const ids = [...selectedIds].filter(id => sim.squads[id] && sim.squads[id].alive && sim.squads[id].team === myTeam);
  if (!ids.length) return;
  const allCover = ids.every(id => sim.squads[id].cover);
  issueOrder({ kind: 'cover', ids, on: !allCover });
  syncHudButtons();
});
document.getElementById('home').addEventListener('click', () => { sfx.unlock(); jumpHome(); });

function openSideMenu() { sideMenuOpen = true; sideMenu.classList.remove('hidden'); }
function closeSideMenu() { sideMenuOpen = false; sideMenu.classList.add('hidden'); }
document.getElementById('menuBtn').addEventListener('click', () => { sfx.unlock(); openSideMenu(); });
document.getElementById('resumeBtn').addEventListener('click', () => closeSideMenu());
sideMenu.addEventListener('pointerdown', e => { if (e.target === sideMenu) closeSideMenu(); });
soundBtn.addEventListener('click', () => {
  sfx.unlock();
  sfx.setMuted(!sfx.muted);
  soundBtn.textContent = sfx.muted ? 'Sound Off' : 'Sound On';
});
document.getElementById('saveBtn').addEventListener('click', async () => {
  sfx.unlock();
  if (mode === 'solo') {
    try {
      localStorage.setItem(SOLO_SAVE_KEY, JSON.stringify(sim.serializeFull()));
      showToast('Game saved');
    } catch (_) { showToast('Save failed'); }
  } else if ((mode === 'mp-host' || mode === 'mp-guest') && mpGameId) {
    try {
      await Net.saveGame(mpGameId, sim.serializeFull());
      showToast('Online game saved');
    } catch (_) { showToast('Save failed'); }
  }
  closeSideMenu();
});
document.getElementById('exitBtn').addEventListener('click', () => {
  closeSideMenu();
  mode = 'menu';
  selectedIds.clear();
  resultEl.classList.remove('show');
  setHudVisible(false);
  refreshLobby();
});

// Units reference (view only; never selects units). Stats come from UNIT_TYPES.
const UNIT_DESC = {
  rifle: 'Balanced squad that fights well at medium range.',
  heavy: 'Tough and slow, with a rapid chaingun for steady fire.',
  sniper: 'Hits hard from very far away, but fragile up close.',
  scout: 'Fast runner that captures flags quicker than others.',
  rocket: 'Slow rockets blast groups of enemies and ignore some cover.',
};
function buildUnitList() {
  const list = document.getElementById('unitList');
  const keys = UNIT_TYPE_KEYS;
  const dps = k => UNIT_TYPES[k].dmg / UNIT_TYPES[k].fireRate;
  const max = {
    hp: Math.max(...keys.map(k => UNIT_TYPES[k].hp)),
    range: Math.max(...keys.map(k => UNIT_TYPES[k].range)),
    speed: Math.max(...keys.map(k => UNIT_TYPES[k].speed)),
    dmg: Math.max(...keys.map(dps)),
  };
  list.innerHTML = '';
  for (const k of keys) {
    const u = UNIT_TYPES[k];
    const row = document.createElement('div');
    row.className = 'unitRow';
    const stat = (label, v, m) => '<div class="stat"><span>' + label + '</span><i><b style="width:' + Math.round(v / m * 100) + '%"></b></i><span>' + v + '</span></div>';
    row.innerHTML = '<canvas class="unitPic" width="116" height="116" data-type="' + k + '"></canvas><div style="flex:1;min-width:0">' +
      '<div class="unitName">' + u.label + ' <span style="opacity:.6;font-weight:600">x' + u.count + '</span></div>' +
      '<div class="unitDesc">' + UNIT_DESC[k] + '</div>' +
      stat('Health', u.hp, max.hp) + stat('Range', u.range, max.range) + stat('Speed', u.speed, max.speed) +
      stat('Damage', Math.round(dps(k)), max.dmg) + '</div>';
    list.appendChild(row);
  }
  const bRow = document.createElement('div');
  bRow.className = 'unitRow';
  bRow.innerHTML = '<div class="bldgPic" aria-hidden="true"><i></i></div><div style="flex:1;min-width:0">' +
    '<div class="unitName">Buildings</div>' +
    '<div class="unitDesc">Each side starts with its flag and Rifle 1 and Rifle 2. Other buildings are neutral.</div>' +
    '<div class="unitDesc">Shoot a building until its bar runs out to capture it and get its squad. The enemy can steal it back the same way.</div>' +
    '<div class="unitDesc">A wiped squad returns only at its own building. A loading bar above the building fills first.</div></div>';
  list.appendChild(bRow);
  drawUnitPics();
}
buildUnitList();

// ---------------- Start Screen & Lobby ----------------
function checkSoloSave() {
  try {
    btnResumeSolo.style.display = localStorage.getItem(SOLO_SAVE_KEY) ? '' : 'none';
  } catch (_) { btnResumeSolo.style.display = 'none'; }
}

function startSolo(resume = false) {
  sfx.unlock();
  mode = 'solo';
  myTeam = 0;
  applyViewColors();
  mpGameId = null;
  sim.aiEnabled = true;
  if (resume) {
    try {
      const raw = JSON.parse(localStorage.getItem(SOLO_SAVE_KEY));
      if (!sim.loadFull(raw)) sim.reset();
    } catch (_) { sim.reset(); }
  } else {
    sim.reset();
  }
  resultEl.classList.remove('show');
  clearSelection();
  jumpHome();
  setHudVisible(true);
  drawMinimap();
}

document.getElementById('btnSolo').addEventListener('click', () => startSolo(false));
btnResumeSolo.addEventListener('click', () => startSolo(true));

async function refreshLobby() {
  checkSoloSave();
  lobbyErrEl.textContent = '';
  gameListEl.innerHTML = '<div class="gmeta" style="padding:6px 2px">Loading open games...</div>';
  try {
    const list = await Net.listGames();
    gameListEl.innerHTML = '';
    if (!list.length) {
      gameListEl.innerHTML = '<div class="gmeta" style="padding:6px 2px">No open games yet. Create one above!</div>';
      return;
    }
    for (const g of list) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'gitem';
      const statusLabel = g.status === 'saved' ? 'Saved' : (g.status === 'playing' ? 'Active' : 'Open');
      const lock = g.hasPassword ? '🔒 ' : '';
      const yours = (g.hostId === Net.clientId || g.guestId === Net.clientId) ? ' · Your game' : '';
      item.innerHTML = `<div><div class="gname">${lock}${escapeHtml(g.name || 'Battle')}</div><div class="gmeta">${statusLabel}${yours}</div></div><span class="tag ${g.status === 'saved' ? 'saved' : ''}">${g.status === 'saved' ? 'Resume' : 'Join'}</span>`;
      item.addEventListener('click', () => joinFromLobby(g));
      gameListEl.appendChild(item);
    }
  } catch (e) {
    gameListEl.innerHTML = '<div class="gmeta" style="padding:6px 2px">Offline — Solo play available.</div>';
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function createPublicGame() {
  lobbyErrEl.textContent = '';
  const name = document.getElementById('inpName').value.trim() || 'Desert Battle';
  const password = document.getElementById('inpPass').value;
  try {
    sim.reset();
    sim.aiEnabled = false;
    const res = await Net.createGame({ name, password, initialFull: sim.serializeFull() });
    enterMultiplayer(res);
  } catch (e) {
    lobbyErrEl.textContent = e.message || 'Could not create game';
  }
}

async function joinFromLobby(g) {
  lobbyErrEl.textContent = '';
  let pw = '';
  if (g.hasPassword) {
    pw = window.prompt('Enter password for "' + g.name + '"') || '';
    if (!pw) return;
  }
  try {
    const res = await Net.joinGame(g.id, pw);
    enterMultiplayer(res);
  } catch (e) {
    lobbyErrEl.textContent = e.message || 'Could not join game';
  }
}

function applyViewColors() {
  viewFlip = myTeam === 1;
  for (let team = 0; team < 2; team++) {
    const look = looks[viewIdx(team)];
    for (const typeKey of UNIT_TYPE_KEYS) {
      const p = instancedPools[team][typeKey];
      p.teamMesh.material = look.team;
      p.visorMesh.material = look.visor;
    }
    const fv = flagVisuals[team];
    if (fv && fv.banner) fv.banner.material.color.set(viewIdx(team) === 0 ? 0x2f80ed : 0xd8342a);
  }
}

function enterMultiplayer(res) {
  sfx.unlock();
  mpGameId = res.id;
  mpGameName = res.name;
  myTeam = res.team;
  applyViewColors();
  mode = res.role === 'host' ? 'mp-host' : 'mp-guest';
  sim.aiEnabled = false;
  mpOrderSeq = 0;
  mpLastAppliedSeq = 0;
  guestMatchId = 0;
  hideEnd();
  mpOpponentOnline = (res.role === 'guest');
  mpSyncTimer = 0;

  if (res.saved) sim.loadFull(res.saved);
  else if (res.state) sim.applyCompact(res.state);
  else if (res.role === 'host') sim.reset();

  resultEl.classList.remove('show');
  clearSelection();
  jumpHome();
  setHudVisible(true);
  drawMinimap();
  if (res.role === 'host') {
    Net.pushHostState(mpGameId, sim.serializeCompact(0), 'open').catch(() => {});
  }
}

document.getElementById('btnCreate').addEventListener('click', createPublicGame);
document.getElementById('btnRefresh').addEventListener('click', refreshLobby);

// ---------------- Multiplayer Sync Loop ----------------
let mpInFlight = false;
async function stepMultiplayer(dt) {
  if (!mpGameId || mpInFlight) return;
  mpSyncTimer -= dt;
  if (mpSyncTimer > 0) return;
  mpSyncTimer = 0.18; // ~5.5 Hz modest bandwidth sync
  mpInFlight = true;
  try {
    if (mode === 'mp-host') {
      const [ord, meta] = await Promise.all([
        Net.readGuestOrder(mpGameId),
        Net.readMeta(mpGameId),
      ]);
      const now = Date.now();
      mpOpponentOnline = !!(meta && meta.guestId && (now - (meta.guestSeen || 0) < 12000));
      if (ord && ord.seq > mpLastAppliedSeq && ord.order) {
        mpLastAppliedSeq = ord.seq;
        if (ord.order.kind === 'restart') restartMatch();
        else sim.applyOrder(ord.order, 1);
      }
      const status = sim.winner !== -1 ? 'done' : (mpOpponentOnline ? 'playing' : 'open');
      await Net.pushHostState(mpGameId, sim.serializeCompact(mpLastAppliedSeq), status);
    } else if (mode === 'mp-guest') {
      const { state, meta } = await Net.pollForGuest(mpGameId);
      const now = Date.now();
      mpOpponentOnline = !!(meta && (now - (meta.hostSeen || 0) < 12000));
      if (state) {
        if (state.mid != null && state.mid !== guestMatchId) {
          guestMatchId = state.mid;
          resetLocalView();
          for (const q of sim.squads) q.netX = undefined;
        }
        sim.applyCompact(state);
        if (sim.winner !== -1 && !endShown) showEnd(sim.winner);
      }
    }
  } catch (_) {}
  mpInFlight = false;
}

// ---------------- Resize & Screen Projection ----------------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function screenOf(x, z) {
  const v = new THREE.Vector3(x, heightAt(x, z) + 0.8, z).project(camera);
  return {
    x: (v.x * 0.5 + 0.5) * window.innerWidth,
    y: (-v.y * 0.5 + 0.5) * window.innerHeight,
  };
}


// Small top-down pictures of each unit type for the Units menu (view only)
function drawUnitPics() {
  document.querySelectorAll('.unitPic').forEach(cv => {
    const k = cv.dataset.type;
    const u = UNIT_TYPES[k];
    const g = cv.getContext('2d');
    const S = cv.width, c = S / 2;
    g.clearRect(0, 0, S, S);
    const heavy = u.armor === 1;
    const body = heavy ? 25 : 21;
    g.fillStyle = '#1b1f26';
    g.beginPath(); g.ellipse(c, c + 6, body * 0.95, body * 0.75, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2f80ed';
    g.beginPath(); g.ellipse(c, c + 4, body * 0.8, body * 0.62, 0, 0, Math.PI * 2); g.fill();
    if (u.pads) { g.fillStyle = '#245fb8'; g.beginPath(); g.arc(c - body * 0.8, c + 4, 7, 0, Math.PI * 2); g.arc(c + body * 0.8, c + 4, 7, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#f2f4f7';
    g.beginPath(); g.arc(c, c - 8, 17, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2f80ed'; g.lineWidth = 3; g.stroke();
    if (u.helm === 4) { g.fillStyle = '#2f80ed'; g.fillRect(c - 3, c - 25, 6, 16); g.fillStyle = '#222'; g.fillRect(c - 9, c - 12, 18, 6); }
    else if (u.helm === 3) { g.fillStyle = '#3a3f47'; g.fillRect(c - 11, c - 12, 9, 7); g.fillRect(c + 2, c - 12, 9, 7); }
    else if (u.helm === 2) { g.fillStyle = '#ffe14d'; g.fillRect(c - 2.5, c - 25, 5, 20); }
    else if (u.helm === 1) { g.fillStyle = '#d7dbe0'; g.fillRect(c - 15, c - 12, 30, 5); }
    else { g.fillStyle = '#1b2533'; g.fillRect(c - 11, c - 12, 22, 6); }
    g.fillStyle = '#2a2e35';
    if (u.weapon === 1) { g.fillRect(c + 12, c - 30, 9, 44); g.fillStyle = '#c0392b'; g.fillRect(c + 12, c - 34, 9, 6); }
    else if (u.weapon === 2) { g.fillRect(c + 14, c - 40, 4, 62); g.fillStyle = '#555'; g.fillRect(c + 11, c - 22, 10, 5); }
    else if (u.weapon === 4) { g.fillRect(c + 13, c - 28, 7, 46); g.fillStyle = '#555'; g.fillRect(c + 11, c - 6, 11, 10); }
    else { g.fillRect(c + 14, c - 26, 5, 40); }
    if (u.extra === 1) { g.fillStyle = '#ffe14d'; g.beginPath(); g.moveTo(c - 12, c + 8); g.lineTo(c + 12, c + 8); g.lineTo(c + 8, c + 30); g.lineTo(c - 8, c + 30); g.fill(); }
    if (u.extra === 2) { g.fillStyle = '#ffe14d'; g.fillRect(c - 12, c + 6, 24, 5); }
    if (u.gadget === 3) { g.fillStyle = '#8a9099'; g.fillRect(c - 24, c + 8, 7, 16); g.fillRect(c + 17, c + 8, 7, 16); }
  });
}

// ---------------- Guest cosmetic combat (bolts, rockets, sounds from snapshot firing/target) ----------------
const guestShotCd = new Float32Array(64);
const pendingBooms = [];
let guestBoltsSpawned = 0, guestBoomsSpawned = 0;
function stepGuestCombat(dt) {
  for (let i = 0; i < sim.squads.length; i++) {
    const s = sim.squads[i];
    if (s.alive && s.firing && s.fireBuilding != null && s.fireBuilding >= 0 && sim.buildings[s.fireBuilding]) {
      const b = sim.buildings[s.fireBuilding];
      const def = UNIT_TYPES[s.type];
      guestShotCd[i] -= dt;
      if (guestShotCd[i] > 0) continue;
      guestShotCd[i] = (def.fireRate / Math.max(1, sim.aliveSoldiers(s))) * (0.8 + Math.random() * 0.4) / SIM_SCALE;
      const shooters = s.soldiers.filter(u => u.alive);
      if (!shooters.length) continue;
      const u = shooters[Math.floor(Math.random() * shooters.length)];
      const from = sim.soldierWorldPos(s, u);
      from.y += u.prone > 0.5 ? 0.42 : 1.18;
      const to = { x: b.x + (Math.random() - 0.5) * 3, y: b.y + 1.6, z: b.z + (Math.random() - 0.5) * 3 };
      const rocket = def.splash > 0;
      spawnBolt(s.team, from, to, rocket);
      guestBoltsSpawned++;
      if (rocket) pendingBooms.push({ x: b.x, z: b.z, t: Math.hypot(to.x - from.x, to.z - from.z) / 34 });
      if (Math.hypot(s.x - camTarget.x, s.z - camTarget.z) < 55) sfx.pew(viewIdx(s.team), rocket);
      continue;
    }
    if (!s.alive || !s.firing || s.fireTarget == null || s.fireTarget < 0) { guestShotCd[i] = 0; continue; }
    const tgt = sim.squads[s.fireTarget];
    if (!tgt || !tgt.alive) continue;
    const def = UNIT_TYPES[s.type];
    guestShotCd[i] -= dt;
    if (guestShotCd[i] > 0) continue;
    const aliveN = Math.max(1, sim.aliveSoldiers(s));
    guestShotCd[i] = (def.fireRate / aliveN) * (0.8 + Math.random() * 0.4) / SIM_SCALE;
    const shooters = s.soldiers.filter(u => u.alive);
    const victims = tgt.soldiers.filter(u => u.alive);
    if (!shooters.length) continue;
    const u = shooters[Math.floor(Math.random() * shooters.length)];
    const v = victims.length ? victims[Math.floor(Math.random() * victims.length)] : tgt.soldiers[0];
    const from = sim.soldierWorldPos(s, u);
    from.y += u.prone > 0.5 ? 0.42 : 1.18;
    const to = sim.soldierWorldPos(tgt, v);
    to.y += v.prone > 0.5 ? 0.35 : 1.05;
    if (Math.random() > def.accuracy) { to.x += (Math.random() - 0.5) * 2.8; to.z += (Math.random() - 0.5) * 2.8; }
    const rocket = def.splash > 0;
    spawnBolt(s.team, from, to, rocket);
    guestBoltsSpawned++;
    if (rocket) {
      const dist = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
      pendingBooms.push({ x: to.x, z: to.z, t: dist / 34 });
    }
    if (Math.hypot(s.x - camTarget.x, s.z - camTarget.z) < 55) sfx.pew(viewIdx(s.team), rocket);
  }
  for (let i = pendingBooms.length - 1; i >= 0; i--) {
    const b = pendingBooms[i];
    b.t -= dt;
    if (b.t <= 0) {
      spawnBoom(b.x, heightAt(b.x, b.z), b.z);
      guestBoomsSpawned++;
      if (Math.hypot(b.x - camTarget.x, b.z - camTarget.z) < 60) sfx.boom();
      pendingBooms.splice(i, 1);
    }
  }
}


// ---------------- Restart / Play Again ----------------
let guestMatchId = 0;
let endShown = false;
const endPanel = document.getElementById('endPanel');
function showEnd(w) {
  endShown = true;
  const msg = w === myTeam ? 'Victory! Enemy flag captured' : 'Defeat! Your flag was captured';
  showResult(msg);
  document.getElementById('endText').textContent = msg;
  endPanel.classList.remove('hidden');
}
function hideEnd() {
  endShown = false;
  endPanel.classList.add('hidden');
  resultEl.classList.remove('show');
}
function resetLocalView() {
  closeInfoCard();
  lastFriendlyTap = null;
  selectedIds.clear();
  hideEnd();
  for (let i = bolts.length - 1; i >= 0; i--) { scene.remove(bolts[i].mesh); }
  bolts.length = 0;
  for (let i = booms.length - 1; i >= 0; i--) { scene.remove(booms[i].mesh); }
  booms.length = 0;
  pendingBooms.length = 0;
  moveMarker.visible = false;
  closeSideMenu();
}
// Fresh match with the same setup. In multiplayer only the host resets; guests follow the new match id.
function restartMatch() {
  if (mode === 'solo') {
    const ai = sim.aiEnabled;
    sim.reset();
    sim.aiEnabled = ai;
  } else if (mode === 'mp-host') {
    sim.reset();
    sim.aiEnabled = false;
    sim.matchId = (sim.matchId || 0) + 1;
    Net.pushHostState(mpGameId, sim.serializeCompact(mpLastAppliedSeq), 'playing').catch(() => {});
  } else {
    return;
  }
  resetLocalView();
  jumpHome();
  syncHudButtons();
  drawMinimap();
}
function requestRestart() {
  sfx.unlock();
  if (mode === 'mp-guest') {
    mpOrderSeq++;
    Net.sendGuestOrder(mpGameId, mpOrderSeq, { kind: 'restart' }).catch(() => {});
    closeSideMenu();
    showToast('Restart requested');
    return;
  }
  restartMatch();
}
document.getElementById('restartBtn').addEventListener('click', requestRestart);
document.getElementById('playAgainBtn').addEventListener('click', requestRestart);
document.getElementById('endMenuBtn').addEventListener('click', () => {
  hideEnd();
  mode = 'menu';
  selectedIds.clear();
  setHudVisible(false);
  refreshLobby();
});

// ---------------- Main Loop ----------------
let last = performance.now();
let hudTick = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  if (mode === 'solo' || mode === 'mp-host') {
    sim.step(dt);
  } else if (mode === 'mp-guest') {
    sim.stepClientVisuals(dt);
    stepGuestCombat(dt);
  } else {
    // Gentle camera orbit over battlefield behind start menu
    const a = now * 0.00012;
    camTarget.set(Math.sin(a) * 18, 0, Math.cos(a) * 28);
    camDist = 72;
  }

  if (mode === 'mp-host' || mode === 'mp-guest') {
    stepMultiplayer(dt);
  }

  updateCamera(dt);
  renderSync(dt);
  renderer.render(scene, camera);
  updateBuildingViews();

  if (mode !== 'menu') {
    hudTick += dt;
    if (hudTick > 0.1) {
      hudTick = 0;
      updateTopHud();
      syncHudButtons();
      drawMinimap();
    }
  }
}

// Test & debug handle
window.__sq = {
  selectIds(ids) { selectedIds.clear(); for (const id of ids) selectedIds.add(id); syncHudButtons(); },
  sim,
  MAP,
  Net,
  UNIT_TYPES,
  startSolo,
  jumpHome,
  screenOf,
  setCam(x, z, dist = 52) { camTarget.set(x, 0, z); camDist = dist; },
  fx() { return { bolts: bolts.length, booms: booms.length, guestBoltsSpawned, guestBoomsSpawned, viewFlip }; },
  viewColorOf(team) { return viewIdx(team); },
  state() {
    return {
      mode, myTeam, mpGameId, mpOpponentOnline,
      simTime: sim.simTime,
      winner: sim.winner,
      flagProgress: [...sim.flagProgress],
      blueAlive: sim.aliveSquadCount(0),
      redAlive: sim.aliveSquadCount(1),
      selected: [...selectedIds],
      buildings: sim.buildings.map(b => ({ id: b.id, label: buildingLabel(b), type: b.type, x: b.x, z: b.z, owner: b.owner, hold: b.hold })),
      squads: sim.squads.map(s => ({
        id: s.id, team: s.team, type: s.type, x: s.x, z: s.z, y: s.y, spawned: s.spawned, buildingTarget: s.buildingTarget,
        alive: s.alive, cover: s.cover, respawnTimer: s.respawnTimer,
        moving: s.moving, firing: s.firing, soldiers: sim.aliveSoldiers(s),
      })),
    };
  },
};

// Auto-start helper for quick testing if ?auto=solo is passed
const params = new URLSearchParams(window.location.search);
if (params.get('auto') === 'solo') {
  startSolo(false);
} else {
  setHudVisible(false);
  refreshLobby();
}

requestAnimationFrame(frame);
