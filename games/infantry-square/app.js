// Infantry Square Battle: two 3x3 squares of the Army HQ normal trooper fight Empire at War style.
import * as THREE from 'three';
import { TeamLook, TROOPER_DEFAULT, buildParts } from './trooper.js';

// ---------------- utils ----------------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rng = mulberry32((Math.random() * 1e9) | 0);
const rr = (a, b) => a + (b - a) * rng();
const ri = (n) => Math.floor(rng() * n);

// ---------------- renderer / scene ----------------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#b39c78');
scene.fog = new THREE.Fog('#b39c78', 36, 90);
const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 240);

scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x6b5436, 1.55));
const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
key.position.set(6, 11, 5); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 });
key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
scene.add(key);
const rim = new THREE.DirectionalLight(0x8fb4ff, 0.9); rim.position.set(-5, 4, -6); scene.add(rim);

// ---------------- ground ----------------
function groundTexture() {
  const S = 1024, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#a48c67'; g.fillRect(0, 0, S, S);
  const R = mulberry32(7);
  for (let i = 0; i < 9000; i++) {
    const v = R(); g.fillStyle = v < 0.5 ? 'rgba(70,52,32,' + (0.05 + R() * 0.12) + ')' : 'rgba(235,215,180,' + (0.04 + R() * 0.12) + ')';
    const s = 1 + R() * 3; g.fillRect(R() * S, R() * S, s, s);
  }
  for (let i = 0; i < 70; i++) {
    const x = R() * S, y = R() * S, r = 30 + R() * 120;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, R() < 0.5 ? 'rgba(120,96,64,.16)' : 'rgba(214,192,152,.14)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 9; i++) { // faint old scorch marks near the far edges
    const x = R() * S, y = R() < 0.5 ? R() * S * 0.2 : S * 0.8 + R() * S * 0.2, r = 10 + R() * 26;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(28,22,16,.42)'); grd.addColorStop(0.6, 'rgba(40,30,20,.18)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3); t.anisotropy = 4;
  return t;
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), new THREE.MeshLambertMaterial({ map: groundTexture() }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

// a few low rocks + crates at the edges, only for scale
{
  const rockMat = new THREE.MeshLambertMaterial({ color: '#7d6a50', flatShading: true });
  const rockMat2 = new THREE.MeshLambertMaterial({ color: '#6e5d47', flatShading: true });
  const crateMat = new THREE.MeshLambertMaterial({ color: '#5d636b', flatShading: true });
  const crateTrim = new THREE.MeshLambertMaterial({ color: '#3d424a', flatShading: true });
  const R = mulberry32(3);
  const rock = (x, z, s, m) => { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), m); r.position.set(x, s * 0.42, z); r.rotation.set(R() * 3, R() * 3, R() * 3); r.scale.y = 0.62; r.castShadow = r.receiveShadow = true; scene.add(r); };
  rock(-8.8, -6.4, 0.9, rockMat); rock(-9.7, -5.4, 0.5, rockMat2); rock(-8.1, -7.4, 0.42, rockMat2);
  rock(9.4, 5.6, 0.8, rockMat2); rock(10.2, 6.5, 0.45, rockMat);
  rock(8.8, -9.2, 0.6, rockMat);
  const crate = (x, z, s, ry) => {
    const c = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.8, s), crateMat); c.position.set(x, s * 0.4, z); c.rotation.y = ry; c.castShadow = c.receiveShadow = true; scene.add(c);
    const band = new THREE.Mesh(new THREE.BoxGeometry(s * 1.02, s * 0.12, s * 1.02), crateTrim); band.position.set(x, s * 0.5, z); band.rotation.y = ry; scene.add(band);
  };
  crate(-9.2, 6.8, 1.0, 0.3); crate(-8.2, 7.5, 0.7, -0.2);
  crate(9.6, -3.6, 0.9, 0.15);
}

// ---------------- factions: the Army HQ normal trooper in Blue and Red ----------------
const FACTIONS = [
  { name: 'Blue', nat: { p: '#2f80ed', s: '#ffe14d', suit: 0, sym: 0, sc: 0, vis: 0, glow: 1 }, bolt: 0x3fa0ff, core: 0xe8f6ff },
  { name: 'Red', nat: { p: '#d8342a', s: '#23272e', suit: 0, sym: 0, sc: 0, vis: 1, glow: 1 }, bolt: 0xff4436, core: 0xfff0ea },
];
const looks = FACTIONS.map((f) => { const l = new TeamLook(); l.paint({ ...f.nat, skin: TROOPER_DEFAULT.skin }); return l; });

// ---------------- split the normal trooper into articulated pieces ----------------
const HIP_Y = 0.86, KNEE_Y = 0.47;
const TORSO_P = [0, 0.95, 0], HEAD_P = [0, 1.46, 0], ARMS_P = [0, 1.36, 0];
const RIFLE_P = [-0.085, 1.16, 0.25];

function buildSplitGeos() {
  const parts = buildParts({ ...TROOPER_DEFAULT });
  const buckets = {};
  const put = (k, mat, g, tris) => {
    const ng = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const src = g.attributes[name]; if (!src) continue;
      const it = src.itemSize, arr = new Float32Array(tris.length * 3 * it);
      let o = 0;
      for (const t of tris) for (let v = 0; v < 3; v++) for (let c = 0; c < it; c++) arr[o++] = src.array[(t + v) * it + c];
      ng.setAttribute(name, new THREE.BufferAttribute(arr, it));
    }
    ((buckets[k] ||= {})[mat] ||= []).push(ng);
  };
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    const pos = g.attributes.position;
    const groups = {};
    for (let i = 0; i < pos.count; i += 3) {
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
      let k;
      if (p.bone === 'legs') {
        if (cy > 0.8) k = 'pelvis';
        else { const side = cx >= 0 ? 'L' : 'R'; k = (cy > KNEE_Y ? 'thigh' : 'shin') + side; }
      } else if (p.bone === 'arms') k = p.tag === 'weapon' ? 'rifle' : 'arms';
      else k = p.bone;
      (groups[k] ||= []).push(i);
    }
    for (const [k, tris] of Object.entries(groups)) put(k, p.mat, g, tris);
  }
  const out = {};
  for (const [k, byMat] of Object.entries(buckets)) {
    out[k] = {};
    for (const [mat, list] of Object.entries(byMat)) {
      const merged = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const it = list[0].attributes[name].itemSize;
        let total = 0; for (const s of list) total += s.attributes[name].array.length;
        const arr = new Float32Array(total); let o = 0;
        for (const s of list) { arr.set(s.attributes[name].array, o); o += s.attributes[name].array.length; }
        merged.setAttribute(name, new THREE.BufferAttribute(arr, it));
      }
      out[k][mat] = merged;
    }
  }
  return out;
}
const GEO = buildSplitGeos();

function piece(name, look, pivot) {
  const grp = new THREE.Group();
  const set = GEO[name];
  if (!set) return grp;
  for (const mat of ['team', 'visor']) {
    if (!set[mat]) continue;
    const g = set[mat].clone();
    if (pivot) g.translate(-pivot[0], -pivot[1], -pivot[2]);
    const m = new THREE.Mesh(g, mat === 'team' ? look.team : look.visor);
    m.castShadow = true;
    grp.add(m);
  }
  return grp;
}

// root (placement + facing) > fall (tip over when killed) > pelvis, legs, torso > head, arms > rifle
function makeRig(team) {
  const look = looks[team];
  const root = new THREE.Group();
  const fall = new THREE.Group(); root.add(fall);
  fall.add(piece('pelvis', look));
  const legs = {};
  for (const [side, sx] of [['L', 1], ['R', -1]]) {
    const hip = new THREE.Group(); hip.position.set(sx * 0.115, HIP_Y, 0); fall.add(hip);
    hip.add(piece('thigh' + side, look, [sx * 0.115, HIP_Y, 0]));
    const knee = new THREE.Group(); knee.position.set(sx * 0.125 - sx * 0.115, KNEE_Y - HIP_Y, 0.03); hip.add(knee);
    knee.add(piece('shin' + side, look, [sx * 0.125, KNEE_Y, 0.03]));
    legs[side] = { hip, knee };
  }
  const torso = new THREE.Group(); torso.position.set(...TORSO_P); fall.add(torso);
  torso.add(piece('torso', look, TORSO_P));
  const head = new THREE.Group(); head.position.set(HEAD_P[0] - TORSO_P[0], HEAD_P[1] - TORSO_P[1], HEAD_P[2] - TORSO_P[2]); torso.add(head);
  head.add(piece('head', look, HEAD_P));
  const arms = new THREE.Group(); arms.position.set(ARMS_P[0] - TORSO_P[0], ARMS_P[1] - TORSO_P[1], ARMS_P[2] - TORSO_P[2]); torso.add(arms);
  arms.add(piece('arms', look, ARMS_P));
  const rifle = new THREE.Group(); rifle.position.set(RIFLE_P[0] - ARMS_P[0], RIFLE_P[1] - ARMS_P[1], RIFLE_P[2] - ARMS_P[2]); arms.add(rifle);
  rifle.add(piece('rifle', look, RIFLE_P));
  scene.add(root);
  return { root, fall, pelvisY: 0, legs, torso, head, arms, rifle };
}

// ---------------- battle state ----------------
const SPACING = 1.02;
const START_Z = 6.6;
const FIRE_RANGE = 7.0;      // center-to-center distance at which a halted square opens fire
const MARCH_SPEED = 1.25;
const COVER_SPEED = 0.35;    // Take Cover crawl: ~35% of march speed
const COVER_DAMAGE = 0.5;    // Take Cover: 50% damage reduction
const BOUND_X = 4.6, BOUND_Z = 8.2;
const squads = [[], []];
// squad-level command state: center, facing, order
const cmd = [
  { x: 0, z: START_Z, face: Math.PI, order: 'hold', tx: 0, tz: START_Z, moving: false, speed: 0 },
  { x: 0, z: -START_Z, face: 0, order: 'hold', tx: 0, tz: -START_Z, moving: false, speed: 0 },
];
let phase = 'ready'; // ready | fight | won (kept for readability; derived each frame)
let winner = -1;
let simTime = 0, endTime = 0;
let bolts = [], fx = [], scorches = [];
let stats = { shots: 0, hits: 0, misses: 0, blueDmgTaken: 0, blueHitsTaken: 0, blueShotsTaken: 0, blueOverhead: 0 };
let selected = true;
let cover = false;
let everFought = false;

function localSlot(col, row) {
  // row 0 = front rank (toward facing direction, local +z)
  return { lx: (col - 1) * SPACING, lz: (1 - row) * SPACING };
}
function slotWorld(team, t) {
  const c = cmd[team], s = localSlot(t.col, t.row);
  const sn = Math.sin(c.face), cs = Math.cos(c.face);
  return { x: c.x + s.lx * cs + s.lz * sn, z: c.z - s.lx * sn + s.lz * cs };
}
function slotPos(team, col, row) {
  const dir = team === 0 ? -1 : 1;
  const z = team === 0 ? START_Z : -START_Z;
  return { x: (col - 1) * SPACING, z: z + dir * (2 - row) * SPACING };
}

function spawnSquads() {
  for (const s of squads) for (const t of s) scene.remove(t.rig.root);
  squads[0] = []; squads[1] = [];
  for (let team = 0; team < 2; team++) {
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
      const rig = makeRig(team);
      const p = slotPos(team, col, row);
      const t = {
        team, row, col, rig, alive: true, hp: 100,
        x: p.x + rr(-0.07, 0.07), z: p.z + rr(-0.07, 0.07), jx: rr(-0.07, 0.07), jz: rr(-0.07, 0.07),
        face: team === 0 ? Math.PI : 0,
        phaseOff: rr(0, Math.PI * 2), stepRate: rr(0.92, 1.08),
        nextShot: 0, recoil: 0, flinch: 0, flash: 0,
        kneel: 0, aim: 0, walk: 0, prone: 0, moving: false,
        dying: -1, fallDir: 1, fallSide: 0, dead: false,
        speedJit: rr(0.94, 1.06),
      };
      squads[team].push(t);
    }
  }
}

function resetBattle() {
  rng = mulberry32((Math.random() * 1e9) | 0);
  for (const b of bolts) scene.remove(b.mesh);
  for (const f of fx) scene.remove(f.mesh);
  for (const s of scorches) scene.remove(s);
  bolts = []; fx = []; scorches = [];
  stats = { shots: 0, hits: 0, misses: 0, blueDmgTaken: 0, blueHitsTaken: 0, blueShotsTaken: 0, blueOverhead: 0 };
  Object.assign(cmd[0], { x: 0, z: START_Z, face: Math.PI, order: 'hold', tx: 0, tz: START_Z, moving: false, speed: 0 });
  Object.assign(cmd[1], { x: 0, z: -START_Z, face: 0, order: 'hold', tx: 0, tz: -START_Z, moving: false, speed: 0 });
  spawnSquads();
  phase = 'ready'; winner = -1; simTime = 0; endTime = 0; everFought = false;
  selected = true;
  setCover(false);
  clearMarkers();
  resultEl.classList.remove('show');
}

const alive = (team) => squads[team].filter((t) => t.alive);
const center = (team) => cmd[team].z;
const distSq = () => Math.hypot(cmd[0].x - cmd[1].x, cmd[0].z - cmd[1].z);
function angleTo(from, to) { return Math.atan2(to.x - from.x, to.z - from.z); }
function turnToward(c, target, rate, dt) {
  let d = target - c.face;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const step = rate * dt;
  c.face += Math.abs(d) <= step ? d : Math.sign(d) * step;
}
function clampArena(p) { p.x = clamp(p.x, -BOUND_X, BOUND_X); p.z = clamp(p.z, -BOUND_Z, BOUND_Z); return p; }

// ---------------- effects ----------------
const boltGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true); boltGeo.rotateX(Math.PI / 2);
const boltMats = FACTIONS.map((f) => new THREE.MeshBasicMaterial({ color: f.bolt }));
const coreMats = FACTIONS.map((f) => new THREE.MeshBasicMaterial({ color: f.core }));
const flashMats = FACTIONS.map((f) => new THREE.MeshBasicMaterial({ color: f.core, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
const flashGeo = new THREE.SphereGeometry(1, 6, 5);
const puffMat = new THREE.MeshLambertMaterial({ color: '#c9b08a', transparent: true, opacity: 0.8 });
const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffd27a' });
const hitMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
const scorchMat = new THREE.MeshBasicMaterial({ color: '#2a2018', transparent: true, opacity: 0.45, depthWrite: false });
const scorchGeo = new THREE.CircleGeometry(0.22, 10);

function addFx(mesh, life, update) { scene.add(mesh); fx.push({ mesh, life, age: 0, update }); }

function muzzleFlash(p, team) {
  const m = new THREE.Mesh(flashGeo, flashMats[team]);
  m.position.copy(p); m.scale.setScalar(0.13);
  addFx(m, 0.07, (f, k) => f.mesh.scale.setScalar(0.13 * (1 - k) + 0.02));
}
function dustPuff(x, z) {
  const m = new THREE.Mesh(flashGeo, puffMat.clone());
  m.position.set(x, 0.06, z); m.scale.set(0.12, 0.06, 0.12);
  addFx(m, 0.55, (f, k) => { f.mesh.scale.set(0.12 + k * 0.32, 0.06 + k * 0.3, 0.12 + k * 0.32); f.mesh.position.y = 0.06 + k * 0.18; f.mesh.material.opacity = 0.8 * (1 - k); });
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(flashGeo, sparkMat);
    s.scale.setScalar(0.035); s.position.set(x, 0.05, z);
    const v = new THREE.Vector3(rr(-1.2, 1.2), rr(1.4, 2.6), rr(-1.2, 1.2));
    addFx(s, 0.35, (f, k) => { f.mesh.position.addScaledVector(v, 0.016); v.y -= 0.12; f.mesh.scale.setScalar(0.035 * (1 - k)); });
  }
  if (scorches.length < 80) {
    const sc = new THREE.Mesh(scorchGeo, scorchMat);
    sc.rotation.x = -Math.PI / 2; sc.position.set(x, 0.012, z); sc.scale.setScalar(rr(0.6, 1.1));
    scene.add(sc); scorches.push(sc);
  }
}
function hitFlash(p) {
  const m = new THREE.Mesh(flashGeo, hitMat);
  m.position.copy(p); m.scale.setScalar(0.2);
  addFx(m, 0.12, (f, k) => f.mesh.scale.setScalar(0.2 * (1 - k * 0.6)));
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(flashGeo, sparkMat);
    s.scale.setScalar(0.03); s.position.copy(p);
    const v = new THREE.Vector3(rr(-1.6, 1.6), rr(0.4, 2.0), rr(-1.6, 1.6));
    addFx(s, 0.25, (f) => { f.mesh.position.addScaledVector(v, 0.016); v.y -= 0.1; });
  }
}

function muzzleOf(t, out) {
  t.rig.rifle.updateWorldMatrix(true, false);
  out.set(0, 0.02, 0.47).applyMatrix4(t.rig.rifle.matrixWorld);
  return out;
}

function fire(t) {
  const foes = alive(1 - t.team);
  if (!foes.length) return;
  const weights = foes.map((f) => (f.row === 0 ? 1.5 : f.row === 1 ? 1.1 : 0.9));
  let sum = weights.reduce((a, b) => a + b, 0), pick = rng() * sum, target = foes[0];
  for (let i = 0; i < foes.length; i++) { pick -= weights[i]; if (pick <= 0) { target = foes[i]; break; } }
  const from = muzzleOf(t, new THREE.Vector3());
  const targetCovered = target.team === 0 && cover;
  // prone troopers are a much smaller target: more bolts whiz overhead
  const hit = rng() < (targetCovered ? 0.36 : 0.62);
  const aimY = target.prone > 0.5 ? 0.32 : target.kneel > 0.5 ? 0.75 : 1.15;
  const to = new THREE.Vector3(target.x, aimY, target.z);
  let overhead = false;
  if (!hit) {
    const side = rng() < 0.5 ? -1 : 1;
    if (targetCovered) { // most misses sail just over the prone troopers and land behind them
      overhead = rng() < 0.75;
      if (overhead) {
        to.x += side * rr(0.1, 0.45);
        to.y = rr(0.55, 0.95);
        const dx = cmd[0].x - cmd[1].x, dz = cmd[0].z - cmd[1].z, dl = Math.hypot(dx, dz) || 1;
        to.x += (dx / dl) * rr(1.2, 2.6); to.z += (dz / dl) * rr(1.2, 2.6);
      } else { to.x += side * rr(0.5, 1.1); to.y = 0.02; }
    } else {
      to.x += side * rr(0.45, 1.1);
      if (rng() < 0.55) {
        to.y = 0.02;
        const dx = target.x - t.x, dz = target.z - t.z, dl = Math.hypot(dx, dz) || 1;
        to.x += (dx / dl) * rr(0.2, 1.6); to.z += (dz / dl) * rr(0.2, 1.6);
      } else to.y = rr(1.6, 2.1);
    }
  }
  if (target.team === 0) stats.blueShotsTaken++;
  const dir = to.clone().sub(from); const dist = dir.length(); dir.normalize();
  const mesh = new THREE.Group();
  const glow = new THREE.Mesh(boltGeo, boltMats[t.team]); glow.scale.set(0.11, 0.11, 0.95);
  const core = new THREE.Mesh(boltGeo, coreMats[t.team]); core.scale.set(0.045, 0.045, 1.0);
  mesh.add(glow, core);
  mesh.position.copy(from);
  mesh.lookAt(to);
  scene.add(mesh);
  // overhead misses travel past the target to the dirt beyond
  let left = dist;
  if (overhead) left = dist + 0.0;
  bolts.push({ mesh, dir, speed: 17, left, hit: hit ? target : null, team: t.team, ground: !hit && (to.y < 0.1 || overhead), overhead, targetTeam: target.team });
  muzzleFlash(from, t.team);
  t.recoil = 1;
  stats.shots++;
  sfx.pew(t.team);
}

// ---------------- sound (procedural, unlocked on first tap) ----------------
const sfx = {
  ctx: null, muted: false, master: null,
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.5; this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.5; },
  pew(team) {
    const c = this.ctx; if (!c || this.muted) return;
    const now = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'sawtooth';
    const f0 = team === 0 ? 1500 : 1250;
    o.frequency.setValueAtTime(f0 * rr(0.92, 1.08), now); o.frequency.exponentialRampToValueAtTime(f0 * 0.28, now + 0.13);
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.16, now + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    o.connect(g).connect(this.master); o.start(now); o.stop(now + 0.17);
  },
  hit() {
    const c = this.ctx; if (!c || this.muted) return;
    const now = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(320, now); o.frequency.exponentialRampToValueAtTime(90, now + 0.09);
    g.gain.setValueAtTime(0.12, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    o.connect(g).connect(this.master); o.start(now); o.stop(now + 0.11);
  },
  thud() {
    const c = this.ctx; if (!c || this.muted) return;
    const now = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(120, now); o.frequency.exponentialRampToValueAtTime(40, now + 0.22);
    g.gain.setValueAtTime(0.25, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    o.connect(g).connect(this.master); o.start(now); o.stop(now + 0.27);
  },
  order() {
    const c = this.ctx; if (!c || this.muted) return;
    const now = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(620, now); o.frequency.exponentialRampToValueAtTime(930, now + 0.08);
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.08, now + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    o.connect(g).connect(this.master); o.start(now); o.stop(now + 0.13);
  },
};

// ---------------- command markers (selection ring, move marker, target ring, cover ring) ----------------
function ringMesh(inner, outer, color, opacity) {
  const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 2;
  scene.add(m);
  return m;
}
const SEL_R = 2.25;
const selRing = ringMesh(SEL_R - 0.07, SEL_R, 0x4db4ff, 0.85);
const selGlow = ringMesh(SEL_R - 0.32, SEL_R + 0.02, 0x3fa0ff, 0.16);
const coverRing = ringMesh(SEL_R + 0.16, SEL_R + 0.27, 0x3fdc6e, 0.9);
coverRing.visible = false;

// move marker: ring + 4 inward chevrons, expands then fades
const moveMarker = new THREE.Group();
{
  const mat = new THREE.MeshBasicMaterial({ color: 0x8ad4ff, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.84, 48), mat); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 3;
  moveMarker.add(ring);
  const chevShape = new THREE.Shape();
  chevShape.moveTo(-0.26, 0.0); chevShape.lineTo(0, 0.24); chevShape.lineTo(0.26, 0.0); chevShape.lineTo(0.17, -0.09); chevShape.lineTo(0, 0.07); chevShape.lineTo(-0.17, -0.09); chevShape.closePath();
  const chevGeo = new THREE.ShapeGeometry(chevShape); chevGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(chevGeo, mat); c.renderOrder = 3;
    const a = (i * Math.PI) / 2;
    c.userData.a = a;
    moveMarker.add(c);
  }
  moveMarker.userData.mat = mat;
}
moveMarker.visible = false; scene.add(moveMarker);
let moveMarkerAge = 99;

// target ring under Red when ordered to attack
const targetRing = ringMesh(SEL_R - 0.02, SEL_R + 0.08, 0xff4a3a, 0.95);
targetRing.visible = false;
let targetRingAge = 99;

function clearMarkers() { moveMarker.visible = false; moveMarkerAge = 99; targetRing.visible = false; targetRingAge = 99; }
function showMoveMarker(x, z) { moveMarker.position.set(x, 0.03, z); moveMarker.visible = true; moveMarkerAge = 0; }
function showTargetRing() { targetRing.visible = true; targetRingAge = 0; }

function updateMarkers(dt) {
  const b = cmd[0];
  selRing.position.set(b.x, 0.02, b.z); selGlow.position.set(b.x, 0.018, b.z);
  const showSel = selected && phase !== 'won' ? 1 : 0;
  selRing.material.opacity = lerp(selRing.material.opacity, 0.85 * showSel, 1 - Math.exp(-dt * 8));
  selGlow.material.opacity = lerp(selGlow.material.opacity, 0.16 * showSel, 1 - Math.exp(-dt * 8));
  selRing.visible = selGlow.visible = selRing.material.opacity > 0.02;
  coverRing.position.set(b.x, 0.022, b.z);
  const pulse = 0.75 + 0.2 * Math.sin(simTime * 3.2);
  coverRing.material.opacity = lerp(coverRing.material.opacity, cover && phase !== 'won' ? pulse : 0, 1 - Math.exp(-dt * 8));
  coverRing.visible = coverRing.material.opacity > 0.02;

  if (moveMarker.visible) {
    moveMarkerAge += dt;
    const k = moveMarkerAge / 1.6;
    if (k >= 1) moveMarker.visible = false;
    else {
      const s = 1.55 - 0.55 * smooth(Math.min(1, k * 2.2));
      moveMarker.scale.setScalar(s);
      moveMarker.userData.mat.opacity = 0.95 * (1 - smooth(Math.max(0, (k - 0.45) / 0.55)));
      const slide = 0.95 - 0.25 * smooth(Math.min(1, k * 2.2));
      for (const c of moveMarker.children) {
        if (c.userData.a === undefined) continue;
        const a = c.userData.a;
        c.position.set(Math.sin(a) * slide, 0, Math.cos(a) * slide);
        c.rotation.y = a + Math.PI; // point inward
      }
    }
  }
  if (targetRing.visible) {
    targetRingAge += dt;
    targetRing.position.set(cmd[1].x, 0.025, cmd[1].z);
    const k = targetRingAge / 1.2;
    if (k >= 1 || phase === 'won') targetRing.visible = false;
    else {
      targetRing.scale.setScalar(1.35 - 0.35 * smooth(Math.min(1, k * 3)));
      targetRing.material.opacity = 0.95 * (1 - smooth(Math.max(0, (k - 0.5) / 0.5)));
    }
  }
}

// ---------------- orders ----------------
function orderMove(x, z) {
  if (phase === 'won') return;
  const p = clampArena({ x, z });
  const b = cmd[0];
  b.order = 'move'; b.tx = p.x; b.tz = p.z;
  selected = true;
  showMoveMarker(p.x, p.z);
  sfx.order();
}
function orderAttack() {
  if (phase === 'won') return;
  cmd[0].order = 'attack';
  selected = true;
  showTargetRing();
  sfx.order();
}
function setCover(on) {
  cover = !!on;
  coverBtn.classList.toggle('on', cover);
  coverBtn.setAttribute('aria-pressed', String(cover));
}

// ---------------- input ----------------
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _ndc = new THREE.Vector2(), _hit = new THREE.Vector3();
function groundAt(cx, cy) {
  _ndc.set((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(_ndc, camera);
  return raycaster.ray.intersectPlane(groundPlane, _hit) ? { x: _hit.x, z: _hit.z } : null;
}
function nearSquare(team, p) {
  // generous tap area around the square (and its troopers)
  if (Math.hypot(p.x - cmd[team].x, p.z - cmd[team].z) < 2.3) return true;
  return alive(team).some((t) => Math.hypot(p.x - t.x, p.z - t.z) < 0.9);
}
let downPt = null;
canvas.addEventListener('pointerdown', (e) => { downPt = { x: e.clientX, y: e.clientY, id: e.pointerId }; sfx.unlock(); });
canvas.addEventListener('pointercancel', () => { downPt = null; });
canvas.addEventListener('pointerup', (e) => {
  if (!downPt || downPt.id !== e.pointerId) return;
  const moved = Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y);
  downPt = null;
  if (moved > 14) return; // a drag, not a tap
  if (phase === 'won') return;
  const p = groundAt(e.clientX, e.clientY);
  if (!p) return;
  if (nearSquare(0, p)) { selected = true; return; }
  if (nearSquare(1, p) && alive(1).length) { orderAttack(); return; }
  orderMove(p.x, p.z);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------------- simulation ----------------
function kill(t) {
  t.alive = false; t.dying = 0;
  t.fallDir = rng() < 0.7 ? 1 : -1;
  t.fallSide = (rng() < 0.5 ? -1 : 1) * rr(0.55, 1.05);
  sfx.thud();
}

function squadSpeed(team) {
  return MARCH_SPEED * (team === 0 && cover ? COVER_SPEED : 1);
}

// returns true if the squad is moving this frame
function stepSquad(team, dt) {
  const c = cmd[team];
  const dx = c.tx - c.x, dz = c.tz - c.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.06) { c.x = c.tx; c.z = c.tz; c.moving = false; c.speed = 0; return false; }
  const sp = squadSpeed(team);
  const step = Math.min(d, sp * dt);
  c.x += (dx / d) * step; c.z += (dz / d) * step;
  turnToward(c, Math.atan2(dx, dz), team === 0 && cover ? 2.2 : 3.4, dt);
  c.moving = true; c.speed = sp;
  return true;
}

function updateSquads(dt) {
  if (phase === 'won') { cmd[0].moving = cmd[1].moving = false; return; }
  const b = cmd[0], r = cmd[1];
  const d = distSq();

  // ---- Blue (player) ----
  if (b.order === 'move') {
    if (!stepSquad(0, dt)) { b.order = 'hold'; }
  } else if (b.order === 'attack') {
    if (d > FIRE_RANGE) {
      // march toward Red, stopping at firing range
      const ux = (r.x - b.x) / d, uz = (r.z - b.z) / d;
      b.tx = r.x - ux * (FIRE_RANGE - 0.3); b.tz = r.z - uz * (FIRE_RANGE - 0.3);
      stepSquad(0, dt);
    } else { b.moving = false; b.tx = b.x; b.tz = b.z; }
  } else { b.moving = false; }

  // ---- Red (AI): advance into firing range of Blue and re-engage if Blue moves away ----
  const d2 = distSq();
  if (d2 > FIRE_RANGE + 0.15) {
    const ux = (b.x - r.x) / d2, uz = (b.z - r.z) / d2;
    const stop = FIRE_RANGE - 0.4;
    const p = clampArena({ x: b.x - ux * stop, z: b.z - uz * stop });
    r.tx = p.x; r.tz = p.z;
    stepSquad(1, dt);
  } else { r.moving = false; r.tx = r.x; r.tz = r.z; }

  // facing when halted: turn to face the enemy if in range (fighting), else keep facing
  const d3 = distSq();
  const inRange = d3 <= FIRE_RANGE + 0.2;
  if (!b.moving && inRange) turnToward(b, angleTo(b, r), 3.0, dt);
  if (!r.moving) turnToward(r, angleTo(r, b), 3.0, dt);

  // troopers follow their formation slots
  for (let team = 0; team < 2; team++) {
    const c = cmd[team];
    for (const t of squads[team]) {
      if (!t.alive) continue;
      const s = slotWorld(team, t);
      const sn = Math.sin(c.face), cs = Math.cos(c.face);
      const gx = s.x + t.jx * cs + t.jz * sn, gz = s.z - t.jx * sn + t.jz * cs;
      const k = 1 - Math.exp(-dt * (c.moving ? 7 : 5));
      const px = t.x, pz = t.z;
      t.x = lerp(t.x, gx, k); t.z = lerp(t.z, gz, k);
      const moved = Math.hypot(t.x - px, t.z - pz);
      t.moving = c.moving || moved > dt * 0.25;
      if (t.moving) t.walkPhase = (t.walkPhase || t.phaseOff) + dt * (team === 0 && cover ? 4.2 : 7.2) * t.stepRate;
      // facing: while moving follow the squad facing; halted in range face the enemy
      let want = c.face;
      if (!t.moving && inRange) want = Math.atan2(cmd[1 - team].x - t.x, cmd[1 - team].z - t.z);
      let df = want - t.face;
      while (df > Math.PI) df -= Math.PI * 2;
      while (df < -Math.PI) df += Math.PI * 2;
      t.face += df * (1 - Math.exp(-dt * 6));
    }
  }

  // firing: a halted squad in range of the enemy trades volleys
  b.firing = !b.moving && inRange && alive(1).length > 0;
  r.firing = !r.moving && inRange && alive(0).length > 0;
  // Blue that is moving does not fire; Red halts to fire (it stops when in range)
  for (let team = 0; team < 2; team++) {
    const c = cmd[team];
    for (const t of squads[team]) {
      if (!t.alive) continue;
      if (c.firing) {
        if (!t.nextShot) t.nextShot = simTime + rr(0.3, 1.2) + (t.row === 0 ? 0.2 : 0);
        if (simTime >= t.nextShot) { fire(t); t.nextShot = simTime + rr(0.75, 1.45); }
      } else t.nextShot = 0;
    }
  }
  if (b.firing || r.firing) everFought = true;
  phase = everFought ? 'fight' : 'ready';

  if (alive(0).length === 0 || alive(1).length === 0) {
    phase = 'won';
    winner = alive(0).length ? 0 : 1;
    endTime = simTime;
    b.moving = r.moving = false; b.firing = r.firing = false;
  }
}

function updateBolts(dt) {
  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i];
    const step = Math.min(b.left, b.speed * dt);
    b.mesh.position.addScaledVector(b.dir, step);
    b.left -= step;
    if (b.mesh.position.y < 0.02 && b.dir.y < 0) b.left = 0;
    if (b.left <= 1e-4) {
      const p = b.mesh.position;
      if (b.hit && b.hit.alive) {
        hitFlash(p.clone());
        const t = b.hit;
        let dmg = rr(24, 38);
        if (t.team === 0 && cover) dmg *= COVER_DAMAGE;
        t.hp -= dmg;
        if (t.team === 0) { stats.blueDmgTaken += dmg; stats.blueHitsTaken++; }
        t.flinch = 1;
        sfx.hit();
        stats.hits++;
        if (t.hp <= 0) kill(t);
      } else if (b.hit && !b.hit.alive) {
        dustPuff(p.x + b.dir.x * 0.8, p.z + b.dir.z * 0.8);
        stats.misses++;
      } else if (b.ground) {
        dustPuff(p.x, p.z);
        stats.misses++;
        if (b.overhead) stats.blueOverhead++;
      } else stats.misses++;
      scene.remove(b.mesh);
      bolts.splice(i, 1);
    }
  }
}

function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.age += dt;
    const k = f.age / f.life;
    if (k >= 1) { scene.remove(f.mesh); if (f.mesh.material && f.mesh.material !== sparkMat && f.mesh.material !== hitMat && !flashMats.includes(f.mesh.material)) f.mesh.material.dispose?.(); fx.splice(i, 1); continue; }
    f.update(f, k);
  }
}

// ---------------- posing ----------------
function poseTrooper(t, dt) {
  const r = t.rig;
  const c = cmd[t.team];
  const inRange = distSq() <= FIRE_RANGE + 0.2;
  const fighting = !!c.firing && t.alive && phase !== 'won';
  const wantCover = t.team === 0 && cover && t.alive;
  t.prone = lerp(t.prone, wantCover ? 1 : 0, 1 - Math.exp(-dt * 5));
  const wantKneel = fighting && t.row === 0 ? 1 : 0;
  const wantAim = fighting ? 1 : (phase === 'won' && t.alive ? 0.25 : 0);
  t.kneel = lerp(t.kneel, wantKneel, 1 - Math.exp(-dt * 5));
  const aimTarget = phase === 'won' ? 0.15 : wantAim;
  t.aim = lerp(t.aim, aimTarget, 1 - Math.exp(-dt * 4));
  t.recoil = Math.max(0, t.recoil - dt * 7);
  t.flinch = Math.max(0, t.flinch - dt * 4);

  r.root.position.set(t.x, 0, t.z);
  r.root.rotation.set(0, t.face, 0);

  // death fall
  if (!t.alive) {
    t.dying = Math.min(1.2, t.dying + dt);
    const k = smooth(t.dying / 0.55);
    const kick = Math.sin(Math.min(1, t.dying / 0.25) * Math.PI) * 0.12;
    r.fall.rotation.x = t.fallDir * k * 1.15;
    r.fall.rotation.z = t.fallSide * k;
    r.fall.position.y = kick - k * 0.02;
    r.fall.position.z = 0;
    r.legs.L.hip.rotation.x = lerp(r.legs.L.hip.rotation.x, 0.1, k);
    r.legs.R.hip.rotation.x = lerp(r.legs.R.hip.rotation.x, -0.15, k);
    r.legs.L.knee.rotation.x = lerp(r.legs.L.knee.rotation.x, 0.2, k);
    r.legs.R.knee.rotation.x = lerp(r.legs.R.knee.rotation.x, 0.35, k);
    r.arms.rotation.x = lerp(r.arms.rotation.x, 0.5, k * 0.6);
    if (t.dying >= 0.55) t.dead = true;
    return;
  }
  r.fall.rotation.set(0, 0, 0); r.fall.position.y = 0; r.fall.position.z = 0;

  const wp = t.walkPhase || 0;
  const walkAmt = t.moving && phase !== 'won' ? 1 : 0;
  const sw = Math.sin(wp) * walkAmt;
  const kn = t.kneel * (1 - t.prone);
  const pr = t.prone;

  const L = r.legs.L, R = r.legs.R;
  L.hip.rotation.x = sw * 0.55 + kn * -1.15;
  R.hip.rotation.x = -sw * 0.55 + kn * 0.55;
  L.knee.rotation.x = Math.max(0, -sw) * 0.7 * walkAmt + kn * 1.25;
  R.knee.rotation.x = Math.max(0, sw) * 0.7 * walkAmt + kn * 1.75;
  const drop = kn * 0.40;
  r.fall.position.y = -drop + Math.abs(Math.sin(wp)) * 0.035 * walkAmt;

  r.torso.rotation.x = 0.04 * walkAmt + kn * 0.08 - t.flinch * 0.18 + Math.sin(simTime * 2 + t.phaseOff) * 0.012;
  r.torso.position.y = 0.95;

  const aim = t.aim;
  r.arms.rotation.x = lerp(0, -0.42, aim) + t.recoil * 0.12 - t.flinch * 0.1;
  r.arms.rotation.y = lerp(0, -0.10, aim);
  r.rifle.rotation.x = lerp(0, -0.18, aim);
  r.head.rotation.y = Math.sin(simTime * 0.6 + t.phaseOff) * 0.08 * (1 - aim);
  r.head.rotation.x = lerp(0, -0.05, aim);

  if (pr > 0.001) {
    // Take Cover: drop flat / prone, face down, rifle braced forward.
    // Positive rotation.x about the feet tips the body forward (+z local = facing).
    const crawl = walkAmt * pr;
    const lie = pr * (Math.PI / 2 - 0.06);
    r.fall.rotation.x = lie;
    // keep the body centered on its slot: shift back along facing as it tips forward
    r.fall.position.z = -pr * 0.62;
    r.fall.position.y = pr * 0.20 + Math.abs(Math.sin(wp)) * 0.03 * crawl;
    // legs trail straight behind, slight alternating crawl kick
    L.hip.rotation.x = lerp(L.hip.rotation.x, 0.05 + Math.sin(wp) * 0.25 * crawl, pr);
    R.hip.rotation.x = lerp(R.hip.rotation.x, 0.05 - Math.sin(wp) * 0.25 * crawl, pr);
    L.knee.rotation.x = lerp(L.knee.rotation.x, 0.12 + Math.max(0, -Math.sin(wp)) * 0.5 * crawl, pr);
    R.knee.rotation.x = lerp(R.knee.rotation.x, 0.12 + Math.max(0, Math.sin(wp)) * 0.5 * crawl, pr);
    // chest slightly lifted so the rifle can brace forward, head up looking at the enemy
    r.torso.rotation.x = lerp(r.torso.rotation.x, -0.28, pr);
    r.head.rotation.x = lerp(r.head.rotation.x, -0.55, pr);
    // arms forward, rifle level ahead
    r.arms.rotation.x = lerp(r.arms.rotation.x, -0.55 + t.recoil * 0.1, pr);
    r.arms.rotation.y = lerp(r.arms.rotation.y, 0, pr);
    r.rifle.rotation.x = lerp(r.rifle.rotation.x, 0.25, pr);
  }
}

// ---------------- camera framing ----------------
const CAM_DIR = new THREE.Vector3(0.30, 0.50, 1.0).normalize();
function fitCamera() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // frame the whole maneuver area so there is room to move Blue around, while keeping squares readable
  const pts = [];
  const portrait = h > w;
  const ax = portrait ? 5.9 : 8.6, az = portrait ? 8.4 : 8.0;
  for (const z of [-az, az]) for (const x of [-ax, ax]) for (const y of [0, 1.2]) pts.push(new THREE.Vector3(x, y, z));
  for (const z of [START_Z + 1.3, -START_Z - 1.3]) for (const x of [-2.3, 2.3]) pts.push(new THREE.Vector3(x, 1.9, z));
  const target = new THREE.Vector3(0, 0.4, 0);
  let lo = 6, hi = 160;
  const marginX = portrait ? 0.95 : 0.92;
  const marginTop = 0.90, marginBot = portrait ? 0.80 : 0.80; // leave room for bottom buttons
  for (let it = 0; it < 30; it++) {
    const d = (lo + hi) / 2;
    camera.position.copy(target).addScaledVector(CAM_DIR, d);
    camera.lookAt(target);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    let ok = true;
    for (const p of pts) {
      const q = p.clone().project(camera);
      if (Math.abs(q.x) > marginX || q.y > marginTop || q.y < -marginBot) { ok = false; break; }
    }
    if (ok) hi = d; else lo = d;
  }
  camera.position.copy(target).addScaledVector(CAM_DIR, hi);
  camera.lookAt(target);
}

// ---------------- UI ----------------
const replayBtn = document.getElementById('replay');
const muteBtn = document.getElementById('mute');
const coverBtn = document.getElementById('cover');
const resultEl = document.getElementById('result');
replayBtn.addEventListener('click', (e) => { e.stopPropagation(); sfx.unlock(); resetBattle(); });
coverBtn.addEventListener('click', (e) => { e.stopPropagation(); sfx.unlock(); if (phase !== 'won') setCover(!cover); });
muteBtn.addEventListener('click', (e) => {
  e.stopPropagation(); sfx.unlock();
  sfx.setMuted(!sfx.muted);
  document.getElementById('sndOn').style.display = sfx.muted ? 'none' : 'block';
  document.getElementById('sndOff').style.display = sfx.muted ? 'block' : 'none';
  muteBtn.setAttribute('aria-pressed', String(sfx.muted));
  muteBtn.setAttribute('aria-label', sfx.muted ? 'Sound off' : 'Sound on');
});

// ---------------- loop ----------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  simTime += dt;
  updateSquads(dt);
  updateBolts(dt);
  updateFx(dt);
  updateMarkers(dt);
  for (const s of squads) for (const t of s) poseTrooper(t, dt);
  if (phase === 'won' && simTime - endTime > 1.0 && !resultEl.classList.contains('show')) {
    const n = alive(winner).length;
    resultEl.innerHTML = '<i style="background:' + (winner === 0 ? '#3fa0ff' : '#ff4436') + '"></i>' + FACTIONS[winner].name + ' square wins · ' + n + ' standing';
    resultEl.classList.add('show');
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

window.addEventListener('resize', fitCamera);

resetBattle();
fitCamera();
requestAnimationFrame(frame);

function screenOf(x, z) {
  const v = new THREE.Vector3(x, 0, z).project(camera);
  return { x: (v.x + 1) / 2 * window.innerWidth, y: (1 - v.y) / 2 * window.innerHeight };
}

window.__sq = {
  state() {
    const b = cmd[0], r = cmd[1];
    return {
      phase, winner, time: +simTime.toFixed(2),
      blue: alive(0).length, red: alive(1).length,
      blueTotal: squads[0].length, redTotal: squads[1].length,
      bolts: bolts.length, fallen: squads.flat().filter((t) => !t.alive).length,
      shots: stats.shots, hits: stats.hits, misses: stats.misses,
      blueDmgTaken: +stats.blueDmgTaken.toFixed(1), blueHitsTaken: stats.blueHitsTaken, blueShotsTaken: stats.blueShotsTaken, blueOverhead: stats.blueOverhead,
      gap: +distSq().toFixed(2),
      kneeling: squads.flat().filter((t) => t.alive && t.kneel > 0.8 && t.prone < 0.3).length,
      prone: squads[0].filter((t) => t.alive && t.prone > 0.8).length,
      cover, selected,
      bluePos: { x: +b.x.toFixed(2), z: +b.z.toFixed(2) }, redPos: { x: +r.x.toFixed(2), z: +r.z.toFixed(2) },
      blueTarget: { x: +b.tx.toFixed(2), z: +b.tz.toFixed(2) },
      blueOrder: b.order, blueMoving: b.moving, redMoving: r.moving,
      blueFiring: !!b.firing, redFiring: !!r.firing,
      blueFace: +b.face.toFixed(2), redFace: +r.face.toFixed(2),
      blueSpeed: +(b.moving ? squadSpeed(0) : 0).toFixed(3),
      moveMarker: moveMarker.visible, targetRing: targetRing.visible,
      selRing: selRing.visible, coverRing: coverRing.visible,
      blueScreen: screenOf(b.x, b.z), redScreen: screenOf(r.x, r.z),
    };
  },
  screenOf,
  replay: resetBattle,
};
