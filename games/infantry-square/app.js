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
const STOP_GAP = 6.4; // distance between square centers when they halt
const squads = [[], []];
let phase = 'march'; // march | fight | won
let winner = -1;
let simTime = 0, endTime = 0;
let bolts = [], fx = [], scorches = [];
let stats = { shots: 0, hits: 0, misses: 0 };

function slotPos(team, col, row) {
  // row 0 = front rank (closest to the enemy)
  const dir = team === 0 ? -1 : 1; // blue starts at +z and faces -z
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
        kneel: 0, aim: 0, walk: 1,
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
  stats = { shots: 0, hits: 0, misses: 0 };
  spawnSquads();
  phase = 'march'; winner = -1; simTime = 0; endTime = 0;
  resultEl.classList.remove('show');
  marchClock = 0;
}
let marchClock = 0;

const alive = (team) => squads[team].filter((t) => t.alive);
const center = (team) => {
  const a = squads[team]; let z = 0; for (const t of a) z += t.slotZ ?? t.z; return z / a.length;
};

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

const _fwd = new THREE.Vector3(), _muzzle = new THREE.Vector3();
function muzzleOf(t, out) {
  t.rig.rifle.updateWorldMatrix(true, false);
  // barrel tip in rifle-local space (rifle rest transform already baked into geometry; local +z is barrel)
  out.set(0, 0.02, 0.47).applyMatrix4(t.rig.rifle.matrixWorld);
  return out;
}

function fire(t) {
  const foes = alive(1 - t.team);
  if (!foes.length) return;
  // pick a target across the opposing square, preferring the front ranks a little
  const weights = foes.map((f) => (f.row === 0 ? 1.5 : f.row === 1 ? 1.1 : 0.9));
  let sum = weights.reduce((a, b) => a + b, 0), pick = rng() * sum, target = foes[0];
  for (let i = 0; i < foes.length; i++) { pick -= weights[i]; if (pick <= 0) { target = foes[i]; break; } }
  const from = muzzleOf(t, new THREE.Vector3());
  const hit = rng() < 0.62;
  const aimY = target.kneel > 0.5 ? 0.75 : 1.15;
  const to = new THREE.Vector3(target.x, aimY, target.z);
  if (!hit) { // miss: pass beside or over, land on the ground behind / beside
    const side = rng() < 0.5 ? -1 : 1;
    to.x += side * rr(0.45, 1.1);
    if (rng() < 0.55) { to.y = 0.02; to.z += (t.team === 0 ? -1 : 1) * rr(0.2, 1.6); }
    else to.y = rr(1.6, 2.1);
  }
  const dir = to.clone().sub(from); const dist = dir.length(); dir.normalize();
  const mesh = new THREE.Group();
  const glow = new THREE.Mesh(boltGeo, boltMats[t.team]); glow.scale.set(0.11, 0.11, 0.95);
  const core = new THREE.Mesh(boltGeo, coreMats[t.team]); core.scale.set(0.045, 0.045, 1.0);
  mesh.add(glow, core);
  mesh.position.copy(from);
  mesh.lookAt(to);
  scene.add(mesh);
  bolts.push({ mesh, dir, speed: 17, left: dist, hit: hit ? target : null, team: t.team, ground: !hit && to.y < 0.1 });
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
};

// ---------------- simulation ----------------
function kill(t) {
  t.alive = false; t.dying = 0;
  t.fallDir = rng() < 0.7 ? 1 : -1; // mostly fall backward
  t.fallSide = (rng() < 0.5 ? -1 : 1) * rr(0.55, 1.05);
  sfx.thud();
}

function updateMarch(dt) {
  marchClock += dt;
  const gap = Math.abs(squads[0][4].z - squads[1][4].z);
  const speed = 1.25;
  for (let team = 0; team < 2; team++) {
    const dir = team === 0 ? -1 : 1;
    for (const t of squads[team]) {
      t.z += dir * speed * t.speedJit * dt;
      t.walkPhase = (t.walkPhase || t.phaseOff) + dt * 7.2 * t.stepRate;
    }
  }
  if (gap <= STOP_GAP) {
    phase = 'fight';
    for (let team = 0; team < 2; team++) for (const t of squads[team]) {
      t.anchorX = t.x; t.anchorZ = t.z;
      t.nextShot = simTime + rr(0.35, 1.3) + (t.row === 0 ? 0.25 : 0);
    }
  }
}

function updateFight(dt) {
  for (let team = 0; team < 2; team++) {
    const foes = alive(1 - team);
    for (const t of squads[team]) {
      if (!t.alive) continue;
      // hold the square: ease back to anchor slot
      t.x = lerp(t.x, t.anchorX, 1 - Math.exp(-dt * 3));
      t.z = lerp(t.z, t.anchorZ, 1 - Math.exp(-dt * 3));
      if (phase === 'fight' && foes.length && simTime >= t.nextShot) {
        fire(t);
        t.nextShot = simTime + rr(0.75, 1.45);
      }
    }
  }
  if (phase === 'fight' && (alive(0).length === 0 || alive(1).length === 0)) {
    phase = 'won';
    winner = alive(0).length ? 0 : 1;
    endTime = simTime;
  }
}

function updateBolts(dt) {
  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i];
    const step = Math.min(b.left, b.speed * dt);
    b.mesh.position.addScaledVector(b.dir, step);
    b.left -= step;
    if (b.left <= 1e-4) {
      const p = b.mesh.position;
      if (b.hit && b.hit.alive) {
        hitFlash(p.clone());
        const t = b.hit;
        t.hp -= rr(24, 38);
        t.flinch = 1;
        sfx.hit();
        stats.hits++;
        if (t.hp <= 0) kill(t);
      } else if (b.hit && !b.hit.alive) {
        // target already down: bolt carries on into the dirt behind
        dustPuff(p.x + b.dir.x * 0.8, p.z + b.dir.z * 0.8);
        stats.misses++;
      } else if (b.ground) {
        dustPuff(p.x, p.z);
        stats.misses++;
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
  const fighting = phase !== 'march';
  const wantKneel = fighting && t.row === 0 && t.alive ? 1 : 0;
  const wantAim = fighting && t.alive ? 1 : (phase === 'won' && t.alive ? 0.25 : 0);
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
    // settle limbs
    r.legs.L.hip.rotation.x = lerp(r.legs.L.hip.rotation.x, 0.1, k);
    r.legs.R.hip.rotation.x = lerp(r.legs.R.hip.rotation.x, -0.15, k);
    r.legs.L.knee.rotation.x = lerp(r.legs.L.knee.rotation.x, 0.2, k);
    r.legs.R.knee.rotation.x = lerp(r.legs.R.knee.rotation.x, 0.35, k);
    r.arms.rotation.x = lerp(r.arms.rotation.x, 0.5, k * 0.6);
    if (t.dying >= 0.55) t.dead = true;
    return;
  }
  r.fall.rotation.set(0, 0, 0); r.fall.position.y = 0;

  const wp = t.walkPhase || 0;
  const walkAmt = phase === 'march' ? 1 : 0;
  const sw = Math.sin(wp) * walkAmt;
  const kn = t.kneel;

  // legs: march swing, then kneel (left knee up, right knee down)
  const L = r.legs.L, R = r.legs.R;
  L.hip.rotation.x = sw * 0.55 + kn * -1.15;
  R.hip.rotation.x = -sw * 0.55 + kn * 0.55;
  L.knee.rotation.x = Math.max(0, -sw) * 0.7 * walkAmt + kn * 1.25;
  R.knee.rotation.x = Math.max(0, sw) * 0.7 * walkAmt + kn * 1.75;
  // lower the body onto the down knee
  const drop = kn * 0.40;
  r.fall.position.y = -drop + Math.abs(Math.sin(wp)) * 0.035 * walkAmt;
  // keep the planted foot from sinking: handled by knee bend approximation

  // torso lean
  r.torso.rotation.x = 0.04 * walkAmt + kn * 0.08 - t.flinch * 0.18 + Math.sin(simTime * 2 + t.phaseOff) * 0.012;
  r.torso.position.y = 0.95;

  // arms/rifle: carried ready while marching, shouldered while firing
  const aim = t.aim;
  r.arms.rotation.x = lerp(0, -0.42, aim) + t.recoil * 0.12 - t.flinch * 0.1;
  r.arms.rotation.y = lerp(0, -0.10, aim);
  r.rifle.rotation.x = lerp(0, -0.18, aim);
  r.head.rotation.y = Math.sin(simTime * 0.6 + t.phaseOff) * 0.08 * (1 - aim);
  r.head.rotation.x = lerp(0, -0.05, aim);
}

// ---------------- camera framing ----------------
const CAM_DIR = new THREE.Vector3(0.22, 0.72, 1.0).normalize(); // angled tactical view, slightly from the side
function fitCamera() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // points that must stay in frame: both squares at their start positions, plus height
  const pts = [];
  for (const z of [START_Z + 1.3, START_Z - 2.4, -START_Z - 1.3, -START_Z + 2.4]) for (const x of [-2.3, 2.3]) for (const y of [0, 1.9]) pts.push(new THREE.Vector3(x, y, z));
  const target = new THREE.Vector3(0, 0.6, 0);
  let lo = 6, hi = 120;
  const margin = w < 700 ? 0.94 : 0.90;
  for (let it = 0; it < 28; it++) {
    const d = (lo + hi) / 2;
    camera.position.copy(target).addScaledVector(CAM_DIR, d);
    camera.lookAt(target);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    let ok = true;
    for (const p of pts) { const q = p.clone().project(camera); if (Math.abs(q.x) > margin || Math.abs(q.y) > margin) { ok = false; break; } }
    if (ok) hi = d; else lo = d;
  }
  camera.position.copy(target).addScaledVector(CAM_DIR, hi);
  camera.lookAt(target);
}

// ---------------- UI ----------------
const replayBtn = document.getElementById('replay');
const muteBtn = document.getElementById('mute');
const resultEl = document.getElementById('result');
replayBtn.addEventListener('click', (e) => { e.stopPropagation(); sfx.unlock(); resetBattle(); });
muteBtn.addEventListener('click', (e) => {
  e.stopPropagation(); sfx.unlock();
  sfx.setMuted(!sfx.muted);
  muteBtn.textContent = sfx.muted ? '🔇' : '🔊';
  muteBtn.setAttribute('aria-pressed', String(sfx.muted));
  muteBtn.setAttribute('aria-label', sfx.muted ? 'Sound off' : 'Sound on');
});
window.addEventListener('pointerdown', () => {
  sfx.unlock();
  if (phase === 'won' && simTime - endTime > 1.2) resetBattle();
});

// ---------------- loop ----------------
let last = performance.now();
let resultShown = false;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  simTime += dt;
  if (phase === 'march') updateMarch(dt);
  else updateFight(dt);
  updateBolts(dt);
  updateFx(dt);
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

window.__sq = {
  state() {
    return {
      phase, winner, time: +simTime.toFixed(2),
      blue: alive(0).length, red: alive(1).length,
      blueTotal: squads[0].length, redTotal: squads[1].length,
      bolts: bolts.length, fallen: squads.flat().filter((t) => !t.alive).length,
      shots: stats.shots, hits: stats.hits, misses: stats.misses,
      gap: +Math.abs(squads[0][4].z - squads[1][4].z).toFixed(2),
      kneeling: squads.flat().filter((t) => t.alive && t.kneel > 0.8).length,
    };
  },
  replay: resetBattle,
};
