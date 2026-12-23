// Block Factory 3D - main game
import * as THREE from 'three';
import { ICON } from './icons.js';
import { initAudio, setMuted, isMuted, sfx, engineStart, engineSet, engineStop } from './audio.js';

// ---------------- constants ----------------
const CELL = 2.0;
const HALF = 10;               // grid -10..10
const ISLAND_R = 22.5;
const SAVE_KEY = 'blockFactory3d.save.v1';
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
const RES_KEYS = ['wood', 'stone', 'metal', 'gear', 'engine'];
const RES_NAME = { wood: 'Wood', stone: 'Stone', metal: 'Metal', gear: 'Gear', engine: 'Engine' };

const BUILDINGS = {
  lumber: { name: 'Lumber Mill', combo: ['wood', 'gear'], out: { wood: 1 }, every: 5, desc: 'A mill with a spinning saw that cuts fresh Wood for you.', good: 'Gives you +1 Wood every 5 seconds.', bad: 'Uses up the Wood and Gear blocks you snapped together.' },
  quarry: { name: 'Stone Quarry', combo: ['stone', 'gear'], out: { stone: 1 }, every: 5, desc: 'A quarry with a bobbing crusher that breaks out fresh Stone.', good: 'Gives you +1 Stone every 5 seconds.', bad: 'Uses up the Stone and Gear blocks you snapped together.' },
  smelter: { name: 'Iron Smelter', combo: ['stone', 'stone', 'gear'], out: { metal: 1, gear: 1 }, every: 7, desc: 'A hot furnace with a smoking chimney that melts ore into Metal and Gears.', good: 'Gives you +1 Metal and +1 Gear every 7 seconds.', bad: 'Needs two Stone blocks plus a Gear.' },
  power: { name: 'Power Plant', combo: ['metal', 'metal', 'gear'], out: { engine: 1 }, every: 12, desc: 'A plant with a spinning turbine that sends green power to nearby buildings.', good: 'Nearby buildings make things twice as fast, and it makes +1 Engine every 12 seconds.', bad: 'Needs two Metal blocks plus a Gear.' },
  garage: { name: 'Vehicle Garage', combo: ['metal', 'metal', 'engine'], out: {}, every: 0, desc: 'A garage with a glowing gold launch pad that builds drivable vehicles.', good: 'Builds Scout Buggies, Cargo Trucks and Heavy Tanks. Your first Scout Buggy is free!', bad: 'Vehicles after the first one cost resources.' },
};
const VEHICLES = {
  buggy: { name: 'Scout Buggy', cost: { wood: 2, metal: 2, engine: 1 }, speed: 11, desc: 'A fast, nimble 4-wheeler for zooming around the island.', good: 'Drives fastest and boosts well.', bad: 'Does not gather resources.' },
  truck: { name: 'Cargo Truck', cost: { metal: 3, gear: 1, engine: 1 }, speed: 8, desc: 'A big hauler that gathers from trees, rocks and ore as you drive by.', good: 'Driving past trees and rocks gathers Wood, Stone and Metal fast.', bad: 'Slower than the buggy.' },
  tank: { name: 'Heavy Tank', cost: { metal: 4, engine: 1 }, speed: 6.5, desc: 'An armored treaded beast whose turret blasts boulders into instant Metal.', good: 'Blast or drive into boulders and ore to get lots of Metal, and knocks down trees for Wood.', bad: 'Slowest vehicle, and costs the most Metal.' },
};
const INFO = {
  wood: { name: 'Wood Block', icon: 'wood', desc: 'A timber block you snap onto the ground or on top of other blocks.', good: 'Put it next to a Gear to make a Lumber Mill.', bad: 'Costs 1 Wood.' },
  stone: { name: 'Stone Block', icon: 'stone', desc: 'A masonry block used for quarries and furnaces.', good: 'Stone + Gear = Stone Quarry. Two Stone + Gear = Iron Smelter.', bad: 'Costs 1 Stone.' },
  metal: { name: 'Metal Block', icon: 'metal', desc: 'A steel frame block used for power plants and garages.', good: 'Two Metal + Gear = Power Plant. Two Metal + Engine = Vehicle Garage.', bad: 'Costs 1 Metal.' },
  gear: { name: 'Gear Block', icon: 'gear', desc: 'The factory core block that turns plain blocks into working buildings.', good: 'Pairs with Wood, Stone or Metal to make production buildings.', bad: 'Costs 1 Gear.' },
  engine: { name: 'Engine Block', icon: 'engine', desc: 'The vehicle bay core block.', good: 'Two Metal + Engine = Vehicle Garage.', bad: 'Costs 1 Engine.' },
  tree: { name: 'Tree', icon: 'tree', desc: 'Trees grow around the island and give you Wood.', good: 'Harvest a tree to get +2 Wood. It grows back soon.', bad: 'Nothing bad.' },
  rock: { name: 'Boulder', icon: 'rock', desc: 'Gray boulders give you Stone.', good: 'Harvest a boulder to get +2 Stone.', bad: 'Nothing bad.' },
  ore: { name: 'Iron Ore', icon: 'ore', desc: 'Dark rocks with rusty orange veins give you Metal.', good: 'Harvest iron ore to get +2 Metal.', bad: 'Nothing bad.' },
  builder: { name: 'Builder', icon: 'builder', desc: 'This is you: the blue builder who walks, builds and drives.', good: 'Walk with the thumbstick or WASD, and drag to turn the camera.', bad: 'Nothing bad.' },
  place: { name: 'Place', icon: 'place', desc: 'Snaps the chosen block onto the blue ghost tile in front of you.', good: 'You can also tap a ground tile to snap a block there.', bad: 'Costs 1 of that block.' },
  remove: { name: 'Remove', icon: 'remove', desc: 'Takes away the block or building in front of you and gives the blocks back.', good: 'Refunds every block you used.', bad: 'The building stops making things.' },
};

// ---------------- DOM helpers ----------------
const $ = (id) => document.getElementById(id);
const canvas = $('c');
document.querySelectorAll('[data-ic]').forEach((el) => { const k = el.dataset.ic; if (ICON[k]) el.style.backgroundImage = 'url("' + ICON[k] + '")'; });

let toastTimer = 0;
function toast(msg, cls = '') {
  const t = $('toast'); t.textContent = msg; t.className = 'show ' + cls;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = cls; }, 1800);
}

// ---------------- renderer / scene ----------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xbfe3ff, 55, 120);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300);

// sky dome
{
  const g = new THREE.SphereGeometry(200, 24, 12);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(0x4aa3f0) }, bot: { value: new THREE.Color(0xdff1ff) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);} ',
    fragmentShader: 'varying vec3 vP; uniform vec3 top; uniform vec3 bot; void main(){ float h = clamp(normalize(vP).y*1.4, 0.0, 1.0); gl_FragColor = vec4(mix(bot, top, h), 1.0);} ',
  });
  scene.add(new THREE.Mesh(g, m));
}

scene.add(new THREE.HemisphereLight(0xdff0ff, 0x6b8f4a, 0.85));
const sun = new THREE.DirectionalLight(0xfff0d0, 2.3);
sun.position.set(18, 30, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30; sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 90;
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
scene.add(sun); scene.add(sun.target);

// ---------------- textures ----------------
function canvasTex(draw, size = 128) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d'); draw(g, size);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
let seed = 12345;
function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
const TEX = {
  grass: canvasTex((g, s) => {
    g.fillStyle = '#6fbf4a'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) { g.fillStyle = ['#7ccb55', '#63b243', '#86d45f', '#5aa83e'][i % 4]; g.fillRect(rnd() * s, rnd() * s, 2 + rnd() * 3, 2 + rnd() * 3); }
  }, 256),
  wood: canvasTex((g, s) => {
    g.fillStyle = '#c98a4b'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#9a6230'; g.lineWidth = 3;
    for (let y = 16; y < s; y += 32) { g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= s; x += 8) g.lineTo(x, y + Math.sin(x * 0.1 + y) * 2); g.stroke(); }
    g.fillStyle = 'rgba(90,50,20,.35)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(rnd() * s, rnd() * s, 5, 2.5, 0, 0, 7); g.fill(); }
  }),
  planks: canvasTex((g, s) => {
    g.fillStyle = '#b5793f'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#7d4e22'; g.lineWidth = 3;
    for (let y = 0; y <= s; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
    for (let i = 0; i < 4; i++) { const x = rnd() * s; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s); g.stroke(); }
  }),
  stone: canvasTex((g, s) => {
    g.fillStyle = '#7d838c'; g.fillRect(0, 0, s, s);
    const rows = 4, h = s / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * s / 4;
      for (let c = -1; c < 3; c++) {
        const x = c * s / 2 + off, y = r * h;
        g.fillStyle = ['#a9aeb6', '#b6bbc2', '#9ea4ac', '#b0b5bc'][(r + c + 4) % 4];
        g.fillRect(x + 3, y + 3, s / 2 - 6, h - 6);
      }
    }
  }),
  rock: canvasTex((g, s) => {
    g.fillStyle = '#9aa0a8'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 300; i++) { g.fillStyle = ['#8b9098', '#aab0b8', '#7c828b'][i % 3]; g.fillRect(rnd() * s, rnd() * s, 3 + rnd() * 5, 3 + rnd() * 4); }
  }),
  metal: canvasTex((g, s) => {
    const grd = g.createLinearGradient(0, 0, s, s); grd.addColorStop(0, '#6f8fb5'); grd.addColorStop(1, '#4b6588');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#33475f'; g.lineWidth = 4; g.strokeRect(6, 6, s - 12, s - 12);
    g.fillStyle = '#d5e0ec'; for (const [x, y] of [[14, 14], [s - 14, 14], [14, s - 14], [s - 14, s - 14]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(10, 10, s - 20, 14);
  }),
  gear: canvasTex((g, s) => {
    g.fillStyle = '#e0b040'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#9a6f1e'; g.lineWidth = 4; g.strokeRect(6, 6, s - 12, s - 12);
    g.save(); g.translate(s / 2, s / 2); g.fillStyle = '#7a5612';
    for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.fillRect(-6, -36, 12, 14); }
    g.beginPath(); g.arc(0, 0, 26, 0, 7); g.fill(); g.fillStyle = '#f6d678'; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.fill(); g.restore();
  }),
  engine: canvasTex((g, s) => {
    g.fillStyle = '#e0702e'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#3a3f4a'; for (let y = 14; y < s; y += 22) g.fillRect(10, y, s - 20, 10);
    g.strokeStyle = '#8a3a12'; g.lineWidth = 4; g.strokeRect(4, 4, s - 8, s - 8);
  }),
  crate: canvasTex((g, s) => {
    g.fillStyle = '#d8a35a'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#8a5a28'; g.lineWidth = 8; g.strokeRect(4, 4, s - 8, s - 8);
    g.beginPath(); g.moveTo(8, 8); g.lineTo(s - 8, s - 8); g.stroke();
  }),
};
const matOf = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.8, metalness: 0.05, ...extra });
const BLOCK_MAT = {
  wood: matOf(TEX.wood), stone: matOf(TEX.stone), metal: matOf(TEX.metal, { metalness: 0.45, roughness: 0.45 }),
  gear: matOf(TEX.gear, { metalness: 0.3, roughness: 0.5 }), engine: matOf(TEX.engine, { metalness: 0.3, roughness: 0.5 }),
};
const M = {
  trunk: new THREE.MeshStandardMaterial({ color: 0x7a4a22, roughness: 0.9 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x3c9a43, roughness: 0.8, flatShading: true }),
  leaf2: new THREE.MeshStandardMaterial({ color: 0x4fb252, roughness: 0.8, flatShading: true }),
  rock: matOf(TEX.rock, { flatShading: true }),
  ore: new THREE.MeshStandardMaterial({ map: TEX.rock, color: 0x6b7280, roughness: 0.8, flatShading: true }),
  oreVein: new THREE.MeshStandardMaterial({ color: 0xe08a3c, roughness: 0.4, metalness: 0.6, emissive: 0x5a2a08 }),
  dirt: new THREE.MeshStandardMaterial({ color: 0xc9a46a, roughness: 1 }),
  sand: new THREE.MeshStandardMaterial({ color: 0xe8d29a, roughness: 1 }),
  crate: matOf(TEX.crate),
  dark: new THREE.MeshStandardMaterial({ color: 0x2e333c, roughness: 0.6 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xb8c2cc, roughness: 0.35, metalness: 0.7 }),
  saw: new THREE.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.3, metalness: 0.8, side: THREE.DoubleSide }),
  glow: new THREE.MeshStandardMaterial({ color: 0xff7a2a, emissive: 0xff5a10, emissiveIntensity: 1.6 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0xa8741a, emissiveIntensity: 0.5, roughness: 0.4, metalness: 0.4 }),
  roof: new THREE.MeshStandardMaterial({ color: 0xb8402f, roughness: 0.7 }),
  blueRoof: new THREE.MeshStandardMaterial({ color: 0x3d6fb5, roughness: 0.7 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.8 }),
  green: new THREE.MeshStandardMaterial({ color: 0x3fbf62, emissive: 0x1f8a3a, emissiveIntensity: 0.8 }),
};

// ---------------- world ----------------
const world = new THREE.Group(); scene.add(world);
// water
{
  const water = new THREE.Mesh(new THREE.CircleGeometry(180, 48), new THREE.MeshStandardMaterial({ color: 0x2f86c9, roughness: 0.25, metalness: 0.1 }));
  water.rotation.x = -Math.PI / 2; water.position.y = -1.25; scene.add(water);
}
// island
{
  const side = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND_R + 0.6, ISLAND_R - 2.5, 2.4, 64), M.dirt);
  side.position.y = -1.2; side.receiveShadow = true; world.add(side);
  const beach = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND_R + 0.2, ISLAND_R + 0.6, 0.25, 64), M.sand);
  beach.position.y = -0.2; beach.receiveShadow = true; world.add(beach);
  const top = new THREE.Mesh(new THREE.CircleGeometry(ISLAND_R - 0.4, 64), new THREE.MeshStandardMaterial({ map: TEX.grass, roughness: 1 }));
  TEX.grass.repeat.set(10, 10); window.__grass = TEX.grass;
  top.rotation.x = -Math.PI / 2; top.position.y = 0.005; top.receiveShadow = true; world.add(top);
  // building pad in the middle (subtle warm stone tiles)
  const padTex = canvasTex((g, s) => { g.fillStyle = '#d9c59a'; g.fillRect(0, 0, s, s); g.strokeStyle = '#b8a276'; g.lineWidth = 4; g.strokeRect(2, 2, s - 4, s - 4); }, 64);
  padTex.repeat.set(7, 7);
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({ map: padTex, roughness: 1 }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.012, 0); pad.receiveShadow = true; world.add(pad);
}
// hills (outside the island rim, scenic)
function hill(x, z, r, h, color) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }));
  m.scale.y = h / r; m.position.set(x, -1.2, z); world.add(m); return m;
}
hill(-40, -38, 16, 9, 0x5fae4a); hill(-18, -52, 20, 12, 0x4f9a45); hill(20, -50, 18, 10, 0x67b64f);
hill(46, -30, 14, 8, 0x559f48); hill(52, 10, 12, 6, 0x6aae55);
// distant mountains
for (const [x, z, r, h] of [[-70, -80, 26, 30], [-30, -95, 30, 38], [25, -90, 28, 34], [70, -70, 24, 26]]) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), new THREE.MeshStandardMaterial({ color: 0x7d8fa8, roughness: 1, flatShading: true }));
  m.position.set(x, h / 2 - 2, z); world.add(m);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.36, h * 0.36, 7), new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 1, flatShading: true }));
  cap.position.set(x, h - h * 0.18 - 2, z); world.add(cap);
}
// clouds
const clouds = [];
for (let i = 0; i < 7; i++) {
  const c = new THREE.Group();
  for (let k = 0; k < 4; k++) { const p = new THREE.Mesh(new THREE.SphereGeometry(2 + rnd() * 2, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 })); p.position.set(k * 2.6 - 3.5, rnd() * 1.2, rnd() * 2); c.add(p); }
  c.position.set(-80 + i * 25, 26 + rnd() * 8, -40 - rnd() * 40); scene.add(c); clouds.push(c);
}
// flowers / grass tufts decoration
{
  const cols = [0xff6f91, 0xffe066, 0xffffff, 0xc792ff];
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2, r = 9 + rnd() * 12;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), new THREE.MeshStandardMaterial({ color: cols[i % 4] }));
    f.position.set(x, 0.12, z); world.add(f);
  }
}

// ---------------- state ----------------
const state = {
  res: { wood: 12, stone: 10, metal: 8, gear: 4, engine: 2 },
  blocks: [],       // {id, type, gx, gy, gz}
  buildings: [],    // {id, kind, cells:[{gx,gy,gz,type}], timer, group, anim}
  vehicles: [],     // {id, kind, x, z, heading, group}
  nodes: [],        // harvest nodes
  player: { x: 0, z: 7.5, heading: Math.PI },
  camYaw: 0,
  selected: 'wood',
  driving: null,
  freeBuggyUsed: false,
  nextId: 1,
};
const occ = new Map(); // "gx,gy,gz" -> {kind:'block'|'building', ref}
const key = (x, y, z) => x + ',' + y + ',' + z;
const cellToWorld = (gx, gy, gz) => new THREE.Vector3(gx * CELL, gy * CELL, gz * CELL);
const uid = () => state.nextId++;

// ---------------- resource nodes ----------------
function makeTree() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 1.5, 7), M.trunk); trunk.position.y = 0.75; trunk.castShadow = true; g.add(trunk);
  const a = new THREE.Mesh(new THREE.ConeGeometry(1.35, 2.2, 8), M.leaf); a.position.y = 2.3; a.castShadow = true; g.add(a);
  const b = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.7, 8), M.leaf2); b.position.y = 3.4; b.castShadow = true; g.add(b);
  return g;
}
function makeRock(ore) {
  const g = new THREE.Group();
  const r = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 0), ore ? M.ore : M.rock);
  r.scale.set(1.15, 0.85, 1.0); r.position.y = 0.65; r.rotation.set(0.3, 0.7, 0.1); r.castShadow = true; r.receiveShadow = true; g.add(r);
  const r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), ore ? M.ore : M.rock);
  r2.position.set(0.9, 0.35, 0.4); r2.castShadow = true; g.add(r2);
  if (ore) for (let i = 0; i < 4; i++) { const v = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), M.oreVein); v.position.set(Math.sin(i * 1.9) * 0.7, 0.6 + Math.cos(i * 2.3) * 0.35, Math.cos(i * 1.9) * 0.65); g.add(v); }
  return g;
}
function addNode(kind, x, z) {
  const g = kind === 'tree' ? makeTree() : makeRock(kind === 'ore');
  g.position.set(x, 0, z); g.rotation.y = rnd() * 6; world.add(g);
  state.nodes.push({ kind, x, z, group: g, alive: true, regrow: 0, wobble: 0, radius: kind === 'tree' ? 0.55 : 1.0 });
}
// scatter nodes: keep the central pad and start area clear
const nodeSpots = [];
function placeNodes(kind, count, rMin, rMax) {
  let tries = 0;
  while (count > 0 && tries++ < 500) {
    const a = rnd() * Math.PI * 2, r = rMin + rnd() * (rMax - rMin);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 8.5 && Math.abs(z) < 8.5) continue;
    if (z > 6 && Math.abs(x) < 4) continue; // keep spawn lane open
    if (nodeSpots.some((p) => Math.hypot(p[0] - x, p[1] - z) < 3.0)) continue;
    nodeSpots.push([x, z]); addNode(kind, x, z); count--;
  }
}
placeNodes('tree', 26, 10, 20.5);
placeNodes('rock', 12, 10, 20);
placeNodes('ore', 9, 11, 20);
// a couple of starter nodes close to spawn so harvesting is obvious
addNode('tree', -5.5, 9.5); addNode('rock', 5.5, 9.5); addNode('ore', 8.5, 7.5);

// ---------------- block meshes ----------------
const blockGeo = new THREE.BoxGeometry(CELL * 0.96, CELL * 0.96, CELL * 0.96);
function makeBlockMesh(type) {
  const m = new THREE.Mesh(blockGeo, BLOCK_MAT[type]);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function addBlock(type, gx, gy, gz, id) {
  const b = { id: id || uid(), type, gx, gy, gz };
  const mesh = makeBlockMesh(type);
  const p = cellToWorld(gx, gy, gz); mesh.position.set(p.x, p.y + CELL / 2, p.z);
  world.add(mesh); b.mesh = mesh;
  state.blocks.push(b); occ.set(key(gx, gy, gz), { kind: 'block', ref: b });
  return b;
}
function removeBlockObj(b) {
  world.remove(b.mesh); occ.delete(key(b.gx, b.gy, b.gz));
  state.blocks = state.blocks.filter((x) => x !== b);
}

// ghost
const ghost = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.98, CELL * 0.98, CELL * 0.98), new THREE.MeshStandardMaterial({ color: 0x3d8bff, transparent: true, opacity: 0.45, emissive: 0x1d5fd0, emissiveIntensity: 0.4, depthWrite: false }));
scene.add(ghost);
const ghostEdges = new THREE.LineSegments(new THREE.EdgesGeometry(ghost.geometry), new THREE.LineBasicMaterial({ color: 0x1d5fd0 }));
ghost.add(ghostEdges);
const ghostRing = new THREE.Mesh(new THREE.RingGeometry(CELL * 0.62, CELL * 0.78, 32), new THREE.MeshBasicMaterial({ color: 0x2f7dff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
ghostRing.rotation.x = -Math.PI / 2; scene.add(ghostRing);
let ghostCell = { gx: 0, gy: 0, gz: 0, ok: false };
let tapTarget = null; // {gx, gz} chosen by tapping ground

// ---------------- character ----------------
function makeBuilder() {
  const g = new THREE.Group();
  const blue = new THREE.MeshStandardMaterial({ color: 0x2f7dff, roughness: 0.6 });
  const blueD = new THREE.MeshStandardMaterial({ color: 0x1f55b8, roughness: 0.6 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf1c49a, roughness: 0.7 });
  const hat = new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.5 });
  const boot = new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.85, 0.62), blue); body.position.y = 1.05; body.castShadow = true; g.add(body);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.14, 0.66), new THREE.MeshStandardMaterial({ color: 0x5a3a1e })); belt.position.y = 0.7; g.add(belt);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.58), skin); head.position.y = 1.78; head.castShadow = true; g.add(head);
  const eyeM = new THREE.MeshStandardMaterial({ color: 0x1a1a22 });
  for (const sx of [-0.14, 0.14]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.04), eyeM); e.position.set(sx, 1.82, 0.3); g.add(e); }
  const smile = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.03), new THREE.MeshStandardMaterial({ color: 0x8a3a2a })); smile.position.set(0, 1.64, 0.3); g.add(smile);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), hat); cap.position.y = 2.0; cap.scale.z = 1.05; cap.castShadow = true; g.add(cap);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 16), hat); brim.position.set(0, 2.0, 0.1); brim.scale.z = 1.15; g.add(brim);
  const legs = [], arms = [];
  for (const sx of [-0.22, 0.22]) {
    const l = new THREE.Group(); l.position.set(sx, 0.62, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.5, 0.34), blueD); leg.position.y = -0.25; leg.castShadow = true; l.add(leg);
    const bt = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.44), boot); bt.position.set(0, -0.54, 0.05); l.add(bt);
    g.add(l); legs.push(l);
  }
  for (const sx of [-0.58, 0.58]) {
    const a = new THREE.Group(); a.position.set(sx, 1.4, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.62, 0.28), blue); arm.position.y = -0.3; arm.castShadow = true; a.add(arm);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.26), skin); hand.position.y = -0.66; a.add(hand);
    g.add(a); arms.push(a);
  }
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 0.28), new THREE.MeshStandardMaterial({ color: 0x8a5a2b })); pack.position.set(0, 1.1, -0.44); g.add(pack);
  g.userData = { legs, arms };
  return g;
}
const builder = makeBuilder(); scene.add(builder);
const youRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 32), new THREE.MeshBasicMaterial({ color: 0x2f7dff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
youRing.rotation.x = -Math.PI / 2; scene.add(youRing);

// ---------------- particles ----------------
const parts = [];
const partGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
function burst(pos, color, n = 12, speed = 4, up = 4, size = 1) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(partGeo, new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    m.position.copy(pos); m.scale.setScalar(size * (0.6 + Math.random() * 0.8));
    scene.add(m);
    const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
    parts.push({ m, v: new THREE.Vector3(Math.cos(a) * s, up * (0.5 + Math.random() * 0.7), Math.sin(a) * s), life: 0.6 + Math.random() * 0.4, spin: Math.random() * 6 });
  }
}
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt;
    if (p.life <= 0) { scene.remove(p.m); p.m.material.dispose(); parts.splice(i, 1); continue; }
    p.v.y -= (p.grav ?? 12) * dt; p.m.position.addScaledVector(p.v, dt);
    if (p.m.position.y < 0.08 && !p.nofloor) { p.m.position.y = 0.08; p.v.y *= -0.3; p.v.x *= 0.7; p.v.z *= 0.7; }
    p.m.rotation.x += p.spin * dt; p.m.rotation.y += p.spin * dt;
    if (p.grow) p.m.scale.multiplyScalar(1 + p.grow * dt);
    p.m.scale.multiplyScalar(Math.max(0.0, 1 - dt * 0.6));
  }
}
const puffs = [];
function smoke(pos, color = 0xdddddd, size = 0.35) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.75, roughness: 1 }));
  m.position.copy(pos); scene.add(m); puffs.push({ m, life: 1.6 });
}
function updatePuffs(dt) {
  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i]; p.life -= dt;
    if (p.life <= 0) { scene.remove(p.m); p.m.material.dispose(); puffs.splice(i, 1); continue; }
    p.m.position.y += dt * 1.1; p.m.position.x += dt * 0.3; p.m.scale.multiplyScalar(1 + dt * 0.7); p.m.material.opacity = 0.75 * (p.life / 1.6);
  }
}
// floating pickup crates (gold reward pulse)
const pickups = [];
function pickupFx(pos, color) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), new THREE.MeshStandardMaterial({ map: TEX.crate, emissive: color, emissiveIntensity: 0.35 }));
  m.position.copy(pos); scene.add(m); pickups.push({ m, life: 1.1 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.75, 28), new THREE.MeshBasicMaterial({ color: 0xf2c14e, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(pos.x, 0.05, pos.z); scene.add(ring); pickups.push({ m: ring, life: 0.8, ring: true });
}
function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i]; p.life -= dt;
    if (p.life <= 0) { scene.remove(p.m); pickups.splice(i, 1); continue; }
    if (p.ring) { p.m.scale.setScalar(1 + (0.8 - p.life) * 3); p.m.material.opacity = p.life / 0.8; }
    else { p.m.position.y += dt * 1.6; p.m.rotation.y += dt * 3; }
  }
}

// ---------------- buildings ----------------
function roofPrism(w, d, h, mat) {
  const shape = new THREE.Shape(); shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, h); shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}
function box(w, h, d, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m; }
function cyl(rt, rb, h, mat, seg = 12) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.castShadow = true; return m; }

function sawBlade(r) {
  const g = new THREE.Group();
  const d = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.06, 24), M.saw); d.rotation.x = Math.PI / 2; g.add(d);
  for (let i = 0; i < 12; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.06), M.saw); const a = i / 12 * Math.PI * 2; t.position.set(Math.cos(a) * r, Math.sin(a) * r, 0); t.rotation.z = a; g.add(t); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 10), M.dark); hub.rotation.x = Math.PI / 2; g.add(hub);
  return g;
}

function buildLumber(W, D) {
  const g = new THREE.Group(); const anim = {};
  g.add(box(W * 0.92, 0.25, D * 0.92, M.dirt, 0, 0.12, 0));
  g.add(box(W * 0.7, 1.5, D * 0.62, BLOCK_MAT.wood, 0, 1.0, -D * 0.1));
  const roof = roofPrism(W * 0.86, D * 0.8, 0.9, M.roof); roof.position.set(0, 1.75, -D * 0.1); g.add(roof);
  // saw bench at front
  g.add(box(W * 0.5, 0.6, 0.7, M.trunk, W * 0.1, 0.55, D * 0.32));
  const saw = sawBlade(0.55); saw.position.set(W * 0.1, 1.05, D * 0.32 + 0.38); g.add(saw); anim.saw = saw;
  // log pile
  for (let i = 0; i < 3; i++) { const l = cyl(0.18, 0.18, 1.2, M.trunk, 8); l.rotation.z = Math.PI / 2; l.position.set(-W * 0.32, 0.42 + (i === 2 ? 0.32 : 0), D * 0.3 + (i === 2 ? 0 : (i - 0.5) * 0.38)); g.add(l); }
  anim.top = 2.7;
  return { g, anim };
}
function buildQuarry(W, D) {
  const g = new THREE.Group(); const anim = {};
  g.add(box(W * 0.96, 0.22, D * 0.96, M.dirt, 0, 0.11, 0));
  // stone hut with a wooden roof at the back-left
  g.add(box(W * 0.42, 1.3, D * 0.5, BLOCK_MAT.stone, -W * 0.26, 0.87, -D * 0.22));
  const roof = roofPrism(W * 0.5, D * 0.58, 0.6, M.trunk); roof.position.set(-W * 0.26, 1.52, -D * 0.22); g.add(roof);
  // tall crusher tower: timber frame with a steel hammer head
  const tx = W * 0.2, tz = D * 0.08;
  for (const [dx, dz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) g.add(box(0.18, 3.0, 0.18, M.trunk, tx + dx, 1.5, tz + dz));
  g.add(box(1.35, 0.22, 1.35, M.trunk, tx, 3.05, tz));
  g.add(box(1.28, 0.16, 0.16, M.trunk, tx, 2.0, tz - 0.55));
  g.add(box(1.28, 0.16, 0.16, M.trunk, tx, 2.0, tz + 0.55));
  const head = box(0.8, 0.75, 0.8, M.steel, tx, 1.9, tz); g.add(head); anim.crusher = head;
  g.add(box(1.0, 0.3, 1.0, M.dark, tx, 0.36, tz));
  // conveyor belt going to the right
  const belt = box(W * 0.3, 0.12, 0.6, M.dark, W * 0.36, 0.9, tz); belt.rotation.z = -0.35; g.add(belt);
  // stone piles and a gold-ish ore cart
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26 + (i % 2) * 0.08, 0), M.rock); s.position.set(-W * 0.36 + (i % 3) * 0.36, 0.45, D * 0.3 + Math.floor(i / 3) * 0.3); s.castShadow = true; g.add(s); }
  anim.top = 3.2;
  return { g, anim };
}
function buildSmelter(W, D) {
  const g = new THREE.Group(); const anim = {};
  g.add(box(W * 0.9, 1.8, D * 0.8, BLOCK_MAT.stone, 0, 0.9, 0));
  const chim = box(0.7, 2.2, 0.7, BLOCK_MAT.stone, W * 0.25, 2.6, -D * 0.2); g.add(chim);
  const mouth = box(0.8, 0.7, 0.1, M.glow, 0, 0.6, D * 0.4 + 0.02); g.add(mouth); anim.glow = mouth;
  g.add(box(W * 0.95, 0.25, D * 0.9, M.dark, 0, 1.9, 0));
  const light = new THREE.PointLight(0xff6a1a, 6, 8); light.position.set(0, 0.8, D * 0.6); g.add(light);
  anim.smokeAt = new THREE.Vector3(W * 0.25, 3.8, -D * 0.2); anim.smokeT = 0;
  anim.top = 3.8;
  return { g, anim };
}
function buildPower(W, D) {
  const g = new THREE.Group(); const anim = {};
  g.add(box(W * 0.92, 1.4, D * 0.8, BLOCK_MAT.metal, 0, 0.7, -D * 0.05));
  g.add(box(W * 0.96, 0.2, D * 0.86, M.dark, 0, 1.5, -D * 0.05));
  // turbine on a mast
  const mast = cyl(0.12, 0.16, 1.8, M.steel); mast.position.set(0, 2.4, -D * 0.05); g.add(mast);
  const turb = new THREE.Group(); turb.position.set(0, 3.3, D * 0.1);
  turb.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), M.steel));
  for (let i = 0; i < 3; i++) { const bl = box(0.18, 1.1, 0.05, M.white, 0, 0.6, 0); const piv = new THREE.Group(); piv.rotation.z = i * Math.PI * 2 / 3; piv.add(bl); turb.add(piv); }
  g.add(turb); anim.turbine = turb;
  // green energy coil
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.1, 8, 20), M.green); coil.position.set(W * 0.3, 1.75, D * 0.2); coil.rotation.x = Math.PI / 2; g.add(coil); anim.coil = coil;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.05, 40), new THREE.MeshBasicMaterial({ color: 0x3fbf62, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; g.add(ring); anim.pulse = ring;
  anim.top = 4.4;
  return { g, anim };
}
function buildGarage(W, D) {
  const g = new THREE.Group(); const anim = {};
  const wall = BLOCK_MAT.metal;
  g.add(box(W * 0.95, 2.2, 0.25, wall, 0, 1.1, -D * 0.45));
  g.add(box(0.25, 2.2, D * 0.9, wall, -W * 0.46, 1.1, 0));
  g.add(box(0.25, 2.2, D * 0.9, wall, W * 0.46, 1.1, 0));
  g.add(box(W * 1.02, 0.3, D * 0.98, M.blueRoof, 0, 2.35, 0));
  // hazard stripes along the roof edge
  for (let i = 0; i < 6; i++) g.add(box(W * 0.08, 0.32, 0.06, i % 2 ? M.dark : M.gold, -W * 0.42 + i * W * 0.168, 2.35, D * 0.49 + 0.01));
  // rolled-up door at the back wall
  g.add(box(W * 0.6, 1.6, 0.06, M.steel, 0, 0.85, -D * 0.45 + 0.16));
  // tool bench and tire stack
  g.add(box(W * 0.22, 0.7, 0.5, M.trunk, -W * 0.3, 0.35, -D * 0.28));
  for (let i = 0; i < 2; i++) { const t = cyl(0.32, 0.32, 0.22, M.dark, 14); t.position.set(W * 0.32, 0.12 + i * 0.23, -D * 0.28); g.add(t); }
  // gold corner posts at the entrance
  for (const sx of [-1, 1]) g.add(box(0.18, 2.2, 0.18, M.gold, sx * W * 0.46, 1.1, D * 0.44));
  // striped gold header
  g.add(box(W * 0.8, 0.35, 0.12, M.gold, 0, 2.0, D * 0.46));
  // glowing gold launch pad
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(W, D) * 0.36, Math.min(W, D) * 0.36, 0.08, 32), new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0xd9a425, emissiveIntensity: 0.9 }));
  pad.position.set(0, 0.05, D * 0.05); g.add(pad); anim.pad = pad;
  const lamp = box(0.3, 0.3, 0.3, M.green, W * 0.36, 2.65, D * 0.3); g.add(lamp);
  anim.top = 2.8;
  return { g, anim };
}
const BUILD_FN = { lumber: buildLumber, quarry: buildQuarry, smelter: buildSmelter, power: buildPower, garage: buildGarage };

function buildingFootprint(cells) {
  let minx = 99, maxx = -99, minz = 99, maxz = -99, miny = 99;
  for (const c of cells) { minx = Math.min(minx, c.gx); maxx = Math.max(maxx, c.gx); minz = Math.min(minz, c.gz); maxz = Math.max(maxz, c.gz); miny = Math.min(miny, c.gy); }
  return { minx, maxx, minz, maxz, miny, cx: (minx + maxx) / 2, cz: (minz + maxz) / 2, W: (maxx - minx + 1) * CELL, D: (maxz - minz + 1) * CELL };
}

function addBuilding(kind, cells, id, fresh = true) {
  const bld = { id: id || uid(), kind, cells, timer: 0 };
  for (const c of cells) occ.set(key(c.gx, c.gy, c.gz), { kind: 'building', ref: bld });
  const fp = buildingFootprint(cells); bld.fp = fp;
  const { g, anim } = BUILD_FN[kind](fp.W, fp.D);
  g.position.set(fp.cx * CELL, fp.miny * CELL, fp.cz * CELL);
  // orient garage/front toward +z by default; rotate if footprint is deeper in x
  world.add(g); bld.group = g; bld.anim = anim;
  // subtle green ring at base = producing
  if (kind !== 'garage') {
    const r = new THREE.Mesh(new THREE.RingGeometry(Math.max(fp.W, fp.D) * 0.52, Math.max(fp.W, fp.D) * 0.52 + 0.14, 40), new THREE.MeshBasicMaterial({ color: 0x3fbf62, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    r.rotation.x = -Math.PI / 2; r.position.y = 0.03; g.add(r);
  } else {
    const r = new THREE.Mesh(new THREE.RingGeometry(Math.max(fp.W, fp.D) * 0.52, Math.max(fp.W, fp.D) * 0.52 + 0.14, 40), new THREE.MeshBasicMaterial({ color: 0xf2c14e, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
    r.rotation.x = -Math.PI / 2; r.position.y = 0.03; g.add(r);
  }
  state.buildings.push(bld);
  if (fresh) {
    g.scale.setScalar(0.2);
    bld.pop = 0;
    const c = new THREE.Vector3(fp.cx * CELL, fp.miny * CELL + 1.2, fp.cz * CELL);
    burst(c, 0xf2c14e, 26, 5, 6, 1.2);
    sfx.build();
  }
  return bld;
}
function removeBuilding(bld, refund = true) {
  world.remove(bld.group);
  for (const c of bld.cells) occ.delete(key(c.gx, c.gy, c.gz));
  state.buildings = state.buildings.filter((b) => b !== bld);
  if (refund) { for (const t of BUILDINGS[bld.kind].combo) state.res[t]++; }
}

// ---------------- assembly detection ----------------
function neighborsOf(c) {
  const out = [];
  for (const [dx, dy, dz] of DIRS) { const o = occ.get(key(c.gx + dx, c.gy + dy, c.gz + dz)); if (o && o.kind === 'block') out.push(o.ref); }
  return out;
}
function connected(list) {
  if (list.length <= 1) return true;
  const set = new Set(list), seen = new Set([list[0]]), q = [list[0]];
  while (q.length) { const c = q.pop(); for (const n of neighborsOf(c)) if (set.has(n) && !seen.has(n)) { seen.add(n); q.push(n); } }
  return seen.size === list.length;
}
function findRecipe(nb) {
  // component of loose blocks containing nb
  const comp = [nb], seen = new Set([nb]);
  for (let i = 0; i < comp.length; i++) for (const n of neighborsOf(comp[i])) if (!seen.has(n)) { seen.add(n); comp.push(n); }
  const order = [['smelter', 3], ['power', 3], ['garage', 3], ['lumber', 2], ['quarry', 2]];
  for (const [kind, size] of order) {
    const need = {}; for (const t of BUILDINGS[kind].combo) need[t] = (need[t] || 0) + 1;
    if (!BUILDINGS[kind].combo.includes(nb.type)) continue;
    const cands = comp.filter((b) => need[b.type]);
    if (cands.length < size) continue;
    // enumerate combinations containing nb
    const others = cands.filter((b) => b !== nb);
    const pick = size - 1;
    const idx = [...Array(pick).keys()];
    const tryCombo = (arr) => {
      const list = [nb, ...arr];
      const cnt = {}; for (const b of list) cnt[b.type] = (cnt[b.type] || 0) + 1;
      for (const t in need) if (cnt[t] !== need[t]) return false;
      return connected(list);
    };
    if (pick === 1) { for (const a of others) if (tryCombo([a])) return { kind, list: [nb, a] }; }
    else { for (let i = 0; i < others.length; i++) for (let j = i + 1; j < others.length; j++) if (tryCombo([others[i], others[j]])) return { kind, list: [nb, others[i], others[j]] }; }
  }
  return null;
}
function assemble(nb) {
  const r = findRecipe(nb);
  if (!r) return null;
  const cells = r.list.map((b) => ({ gx: b.gx, gy: b.gy, gz: b.gz, type: b.type }));
  for (const b of r.list) removeBlockObj(b);
  const bld = addBuilding(r.kind, cells, null, true);
  toast(BUILDINGS[r.kind].name + ' built!', 'gold');
  if (r.kind === 'garage' && !state.freeBuggyUsed) {
    state.freeBuggyUsed = true;
    setTimeout(() => { spawnVehicle('buggy', bld, true); toast('Your free Scout Buggy is ready! Walk to it and tap Drive.', 'gold'); }, 700);
  }
  saveSoon();
  return bld;
}

// ---------------- vehicles ----------------
function wheel(r, w) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), M.dark); m.rotation.x = Math.PI / 2; m.castShadow = true; const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, w + 0.02, 10), M.steel); m.add(hub); return m; }
function makeVehicle(kind) {
  const g = new THREE.Group(); const wheels = [];
  if (kind === 'buggy') {
    const body = new THREE.MeshStandardMaterial({ color: 0xf2b632, roughness: 0.5 });
    g.add(box(1.3, 0.45, 2.2, body, 0, 0.62, 0));
    g.add(box(1.0, 0.35, 0.8, body, 0, 0.95, -0.6));
    g.add(box(0.9, 0.12, 0.7, M.dark, 0, 0.95, 0.2));
    for (const sx of [-0.45, 0.45]) { const bar = cyl(0.05, 0.05, 1.0, M.steel, 6); bar.position.set(sx, 1.35, -0.35); g.add(bar); }
    g.add(box(1.0, 0.08, 0.08, M.steel, 0, 1.85, -0.35));
    for (const sx of [-0.45, 0.45]) { const b2 = cyl(0.05, 0.05, 0.9, M.steel, 6); b2.rotation.x = 0.5; b2.position.set(sx, 1.45, 0.1); g.add(b2); }
    for (const [sx, sz] of [[-0.78, 0.75], [0.78, 0.75], [-0.78, -0.75], [0.78, -0.75]]) { const w = wheel(0.38, 0.3); w.position.set(sx, 0.38, sz); g.add(w); wheels.push(w); }
    for (const sx of [-0.4, 0.4]) g.add(box(0.22, 0.16, 0.06, M.white, sx, 0.66, 1.11));
  } else if (kind === 'truck') {
    const cab = new THREE.MeshStandardMaterial({ color: 0x3f9f55, roughness: 0.5 });
    g.add(box(1.7, 0.4, 3.6, M.dark, 0, 0.62, 0));
    g.add(box(1.7, 1.3, 1.2, cab, 0, 1.45, 1.15));
    g.add(box(1.5, 0.6, 0.06, new THREE.MeshStandardMaterial({ color: 0xbfe3ff, roughness: 0.2 }), 0, 1.65, 1.77));
    g.add(box(1.8, 0.9, 2.1, BLOCK_MAT.wood, 0, 1.25, -0.7));
    for (const [x, z] of [[-0.4, -0.4], [0.4, -0.9], [0, -1.3]]) { const c = box(0.6, 0.6, 0.6, M.crate, x, 1.95, z); g.add(c); }
    for (const [sx, sz] of [[-0.95, 1.15], [0.95, 1.15], [-0.95, -1.1], [0.95, -1.1]]) { const w = wheel(0.48, 0.36); w.position.set(sx, 0.48, sz); g.add(w); wheels.push(w); }
    for (const sx of [-0.55, 0.55]) g.add(box(0.26, 0.18, 0.06, M.white, sx, 1.0, 1.77));
  } else {
    const arm = new THREE.MeshStandardMaterial({ color: 0x5f7a45, roughness: 0.6 });
    for (const sx of [-0.95, 0.95]) { const t = box(0.55, 0.7, 3.4, M.dark, sx, 0.4, 0); g.add(t); for (let i = 0; i < 4; i++) { const r = cyl(0.26, 0.26, 0.6, M.steel, 10); r.rotation.z = Math.PI / 2; r.position.set(sx, 0.36, -1.2 + i * 0.8); g.add(r); wheels.push(r); } }
    g.add(box(1.6, 0.7, 3.2, arm, 0, 0.85, 0));
    g.add(box(1.9, 0.25, 3.4, arm, 0, 1.2, 0));
    const turret = new THREE.Group(); turret.position.set(0, 1.35, -0.2);
    turret.add(box(1.3, 0.6, 1.5, arm, 0, 0.3, 0));
    const barrel = cyl(0.12, 0.14, 2.0, M.dark, 10); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.35, 1.6); turret.add(barrel);
    g.add(turret); g.userData.turret = turret; g.userData.muzzle = barrel;
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  g.userData.wheels = wheels;
  return g;
}
const driveRing = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.15, 40), new THREE.MeshBasicMaterial({ color: 0x2f7dff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
driveRing.rotation.x = -Math.PI / 2; driveRing.visible = false; scene.add(driveRing);

function freeSpotNear(bld) {
  const fp = bld.fp;
  const cands = [];
  for (let r = 1; r <= 4; r++) {
    for (let gx = fp.minx - r; gx <= fp.maxx + r; gx++) for (let gz = fp.minz - r; gz <= fp.maxz + r; gz++) {
      const inside = gx >= fp.minx && gx <= fp.maxx && gz >= fp.minz && gz <= fp.maxz;
      if (inside) continue;
      cands.push([gx, gz, Math.hypot(gx - fp.cx, gz - fp.cz)]);
    }
  }
  cands.sort((a, b) => a[2] - b[2]);
  for (const [gx, gz] of cands) {
    const x = gx * CELL, z = gz * CELL;
    if (Math.hypot(x, z) > ISLAND_R - 2.5) continue;
    if (cellBlockedWorld(x, z, 1.6)) continue;
    if (state.vehicles.some((v) => Math.hypot(v.x - x, v.z - z) < 3.2)) continue;
    if (Math.hypot(state.player.x - x, state.player.z - z) < 1.6) continue;
    return { x, z };
  }
  return { x: fp.cx * CELL, z: (fp.maxz + 2) * CELL };
}
function addVehicle(kind, x, z, heading, id) {
  const v = { id: id || uid(), kind, x, z, heading: heading || 0, speed: 0 };
  v.group = makeVehicle(kind); v.group.position.set(x, 0, z); v.group.rotation.y = v.heading; scene.add(v.group);
  state.vehicles.push(v); return v;
}
function spawnVehicle(kind, bld, free = false) {
  const p = freeSpotNear(bld);
  const v = addVehicle(kind, p.x, p.z, Math.atan2(p.x - bld.fp.cx * CELL, p.z - bld.fp.cz * CELL));
  v.group.scale.setScalar(0.1); v.pop = 0;
  burst(new THREE.Vector3(p.x, 1, p.z), 0xf2c14e, 20, 4, 5);
  sfx.build(); saveSoon();
  return v;
}

// ---------------- collision ----------------
function cellBlockedWorld(x, z, rad) {
  // blocks / buildings at any height that overlap column near ground; check all occupied cells with gy small
  for (const [, o] of occ) {
    const c = o.ref.kind ? null : o.ref;
    const gx = o.kind === 'block' ? o.ref.gx : null;
    if (o.kind === 'block') { if (o.ref.gy > 0) continue; const bx = o.ref.gx * CELL, bz = o.ref.gz * CELL; if (Math.abs(x - bx) < CELL / 2 + rad && Math.abs(z - bz) < CELL / 2 + rad) return true; }
    else { const b = o.ref; if (b.fp.miny > 0) continue; const bx0 = b.fp.minx * CELL - CELL / 2 - rad, bx1 = b.fp.maxx * CELL + CELL / 2 + rad, bz0 = b.fp.minz * CELL - CELL / 2 - rad, bz1 = b.fp.maxz * CELL + CELL / 2 + rad; if (x > bx0 && x < bx1 && z > bz0 && z < bz1) return true; }
  }
  for (const n of state.nodes) if (n.alive && Math.hypot(n.x - x, n.z - z) < n.radius + rad) return true;
  return false;
}
function vehicleBlocked(x, z, rad, self) {
  if (Math.hypot(x, z) > ISLAND_R - 1.6) return true;
  for (const [, o] of occ) {
    if (o.kind === 'block') { if (o.ref.gy > 0) continue; if (Math.abs(x - o.ref.gx * CELL) < CELL / 2 + rad && Math.abs(z - o.ref.gz * CELL) < CELL / 2 + rad) return true; }
    else { const b = o.ref; if (b.fp.miny > 0) continue; if (x > b.fp.minx * CELL - CELL / 2 - rad && x < b.fp.maxx * CELL + CELL / 2 + rad && z > b.fp.minz * CELL - CELL / 2 - rad && z < b.fp.maxz * CELL + CELL / 2 + rad) return true; }
  }
  for (const v of state.vehicles) if (v !== self && Math.hypot(v.x - x, v.z - z) < rad + 1.3) return true;
  return false;
}

// ---------------- HUD ----------------
function refreshHud() {
  for (const k of RES_KEYS) {
    const chip = document.querySelector('.chip[data-res="' + k + '"] b');
    const nv = String(state.res[k]);
    if (chip.textContent !== nv) { chip.textContent = nv; const c = chip.parentElement; c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
    const bc = document.querySelector('.blk[data-type="' + k + '"]');
    bc.querySelector('.cnt').textContent = nv;
    bc.classList.toggle('empty', state.res[k] <= 0);
  }
  document.querySelectorAll('.blk').forEach((b) => b.classList.toggle('sel', b.dataset.type === state.selected));
}
let saveT = 0;
function saveSoon() { saveT = 0.8; }
function save() {
  try {
    const data = {
      res: state.res, blocks: state.blocks.map((b) => [b.id, b.type, b.gx, b.gy, b.gz]),
      buildings: state.buildings.map((b) => [b.id, b.kind, b.cells]),
      vehicles: state.vehicles.map((v) => [v.id, v.kind, +v.x.toFixed(2), +v.z.toFixed(2), +v.heading.toFixed(2)]),
      nodes: state.nodes.map((n) => (n.alive ? 0 : Math.ceil(n.regrow))),
      player: [+state.player.x.toFixed(2), +state.player.z.toFixed(2), +state.player.heading.toFixed(2)],
      camYaw: +state.camYaw.toFixed(2), selected: state.selected, freeBuggyUsed: state.freeBuggyUsed, nextId: state.nextId,
      driving: state.driving ? state.driving.id : null,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch (e) { /* storage may be unavailable */ }
}
function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY); if (!raw) return false;
    const d = JSON.parse(raw);
    Object.assign(state.res, d.res || {});
    state.nextId = d.nextId || 1;
    for (const [id, type, gx, gy, gz] of d.blocks || []) addBlock(type, gx, gy, gz, id);
    for (const [id, kind, cells] of d.buildings || []) addBuilding(kind, cells, id, false);
    let drivingId = d.driving;
    for (const [id, kind, x, z, h] of d.vehicles || []) addVehicle(kind, x, z, h, id);
    (d.nodes || []).forEach((v, i) => { if (v && state.nodes[i]) { state.nodes[i].alive = false; state.nodes[i].regrow = v; state.nodes[i].group.visible = false; } });
    if (d.player) { state.player.x = d.player[0]; state.player.z = d.player[1]; state.player.heading = d.player[2]; }
    state.camYaw = d.camYaw || 0; state.selected = d.selected || 'wood'; state.freeBuggyUsed = !!d.freeBuggyUsed;
    if (drivingId) { const v = state.vehicles.find((x) => x.id === drivingId); if (v) enterVehicle(v, true); }
    return true;
  } catch (e) { return false; }
}

// ---------------- placement ----------------
function supportAt(gx, gz) {
  // returns gy where a new block would rest in column gx,gz (stack on top)
  let gy = 0;
  while (occ.has(key(gx, gy, gz))) gy++;
  return gy;
}
function inGrid(gx, gz) { return Math.abs(gx * CELL) <= HALF * CELL && Math.abs(gz * CELL) <= HALF * CELL && Math.hypot(gx * CELL, gz * CELL) < ISLAND_R - 1.5; }
function nodeInColumn(gx, gz) { return state.nodes.some((n) => n.alive && Math.hypot(n.x - gx * CELL, n.z - gz * CELL) < n.radius + CELL * 0.5); }
function computeGhost() {
  let gx, gz;
  const p = state.player;
  if (tapTarget && Math.hypot(tapTarget.px - p.x, tapTarget.pz - p.z) < 0.01) { gx = tapTarget.gx; gz = tapTarget.gz; }
  else {
    tapTarget = null;
    const fx = p.x + Math.sin(p.heading) * CELL * 1.15, fz = p.z + Math.cos(p.heading) * CELL * 1.15;
    gx = Math.round(fx / CELL); gz = Math.round(fz / CELL);
  }
  const gy = supportAt(gx, gz);
  let ok = inGrid(gx, gz) && gy <= 3;
  if (gy === 0 && nodeInColumn(gx, gz)) ok = false;
  const o = occ.get(key(gx, gy - 1, gz)); if (gy > 0 && o && o.kind === 'building') ok = false;
  // don't place inside the player
  if (gy === 0 && Math.abs(p.x - gx * CELL) < CELL / 2 + 0.3 && Math.abs(p.z - gz * CELL) < CELL / 2 + 0.3) ok = false;
  if (gy === 0 && state.vehicles.some((v) => Math.abs(v.x - gx * CELL) < CELL / 2 + 1.0 && Math.abs(v.z - gz * CELL) < CELL / 2 + 1.0)) ok = false;
  ghostCell = { gx, gy, gz, ok };
  const wp = cellToWorld(gx, gy, gz);
  ghost.position.set(wp.x, wp.y + CELL / 2, wp.z);
  ghostRing.position.set(wp.x, 0.03, wp.z);
  const col = ok ? 0x3d8bff : 0xe0483c;
  ghost.material.color.setHex(col); ghost.material.emissive.setHex(ok ? 0x1d5fd0 : 0xa02020);
  ghostEdges.material.color.setHex(ok ? 0x1d5fd0 : 0x8e1b1b);
  ghostRing.material.color.setHex(ok ? 0x2f7dff : 0xe0483c);
}
function placeBlock(gx, gy, gz) {
  const type = state.selected;
  if (state.res[type] <= 0) { toast('No ' + RES_NAME[type] + ' blocks left. Harvest or wait for your factories!', 'bad'); sfx.deny(); return false; }
  state.res[type]--;
  const b = addBlock(type, gx, gy, gz);
  b.pop = 0;
  const wp = cellToWorld(gx, gy, gz);
  burst(new THREE.Vector3(wp.x, wp.y + 0.3, wp.z), 0xd8c49a, 10, 3, 3);
  sfx.place();
  tapTarget = null;
  assemble(b);
  refreshHud(); saveSoon();
  return true;
}
function doPlace() { computeGhost(); if (!ghostCell.ok) { toast('That spot is blocked.', 'bad'); sfx.deny(); return; } placeBlock(ghostCell.gx, ghostCell.gy, ghostCell.gz); }

function targetInFront() {
  // find block or building in front column(s) or adjacent to player
  computeGhost();
  const p = state.player;
  const tryCols = [[ghostCell.gx, ghostCell.gz]];
  // also check the player's own cell and neighbours
  const pgx = Math.round(p.x / CELL), pgz = Math.round(p.z / CELL);
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) tryCols.push([pgx + dx, pgz + dz]);
  for (const [gx, gz] of tryCols) {
    let top = null, topB = null;
    for (let gy = 0; gy <= 4; gy++) { const o = occ.get(key(gx, gy, gz)); if (!o) continue; if (o.kind === 'block') { if (!top || gy > top.gy) top = o.ref; } else topB = o.ref; }
    if (top) return { kind: 'block', ref: top };
    if (topB) { const fp = topB.fp; if (Math.hypot(p.x - fp.cx * CELL, p.z - fp.cz * CELL) < Math.max(fp.W, fp.D) / 2 + 2.6) return { kind: 'building', ref: topB }; }
  }
  return null;
}
function doRemove() {
  const t = targetInFront();
  if (!t) { toast('Stand in front of a block or building to remove it.', 'bad'); sfx.deny(); return; }
  if (t.kind === 'block') {
    const b = t.ref; state.res[b.type]++;
    const wp = b.mesh.position.clone(); burst(wp, 0xe07070, 10, 3, 3);
    removeBlockObj(b); sfx.remove(); toast(RES_NAME[b.type] + ' block removed, +1 ' + RES_NAME[b.type]);
  } else {
    const bld = t.ref; const c = bld.group.position.clone(); c.y += 1;
    burst(c, 0xe07070, 16, 4, 4);
    removeBuilding(bld, true); sfx.remove(); toast(BUILDINGS[bld.kind].name + ' removed, blocks refunded');
  }
  refreshHud(); saveSoon();
}

// ---------------- harvesting ----------------
function nearestNode(x, z, range) {
  let best = null, bd = range;
  for (const n of state.nodes) { if (!n.alive) continue; const d = Math.hypot(n.x - x, n.z - z) - n.radius; if (d < bd) { bd = d; best = n; } }
  return best;
}
const NODE_RES = { tree: 'wood', rock: 'stone', ore: 'metal' };
function hitNode(n, amount, byVehicle = false) {
  const res = NODE_RES[n.kind];
  state.res[res] += amount;
  n.wobble = 0.45;
  const pos = new THREE.Vector3(n.x, n.kind === 'tree' ? 1.4 : 0.8, n.z);
  burst(pos, n.kind === 'tree' ? 0xc98a4b : n.kind === 'rock' ? 0xa9aeb6 : 0xe08a3c, byVehicle ? 14 : 9, 3.5, 4);
  if (n.kind === 'tree') sfx.chop(); else if (n.kind === 'ore') sfx.clink(); else sfx.thud();
  n.hits = (n.hits || 0) + 1;
  const maxHits = byVehicle ? 1 : 3;
  if (n.hits >= maxHits) {
    n.alive = false; n.hits = 0; n.regrow = 25;
    burst(pos, n.kind === 'tree' ? 0x4fb252 : 0xa9aeb6, 14, 4, 4);
    state.res[res] += amount; // bonus for finishing
    pickupFx(new THREE.Vector3(n.x, 1.2, n.z), 0xf2c14e);
  }
  refreshHud(); saveSoon();
}
let harvestCd = 0;
function doHarvest() {
  const p = state.player;
  const n = nearestNode(p.x, p.z, 2.4);
  if (!n) { toast('Walk closer to a tree, boulder or iron ore.'); sfx.deny(); return; }
  if (harvestCd > 0) return;
  harvestCd = 0.32;
  p.heading = Math.atan2(n.x - p.x, n.z - p.z);
  swing = 0.3;
  hitNode(n, 1);
}

// ---------------- driving ----------------
function nearestVehicle(range) {
  let best = null, bd = range; const p = state.player;
  for (const v of state.vehicles) { const d = Math.hypot(v.x - p.x, v.z - p.z); if (d < bd) { bd = d; best = v; } }
  return best;
}
function nearestGarage(range) {
  let best = null, bd = range; const p = state.player;
  for (const b of state.buildings) { if (b.kind !== 'garage') continue; const fp = b.fp; const d = Math.hypot(p.x - fp.cx * CELL, p.z - fp.cz * CELL) - Math.max(fp.W, fp.D) / 2; if (d < bd) { bd = d; best = b; } }
  return best;
}
function enterVehicle(v, silent = false) {
  state.driving = v; builder.visible = false;
  $('actions').classList.add('hidden'); $('drivebar').classList.remove('hidden'); $('blocks').classList.add('hidden');
  const da = $('dAction');
  if (v.kind === 'tank') { da.querySelector('em').textContent = 'Blast'; da.querySelector('.ic').style.backgroundImage = 'url("' + ICON.blast + '")'; da.className = 'ab red'; }
  else { da.querySelector('em').textContent = 'Honk'; da.querySelector('.ic').style.backgroundImage = 'url("' + ICON.honk + '")'; da.className = 'ab green'; }
  ghost.visible = false; ghostRing.visible = false;
  if (!silent) { sfx.hop(); toast('Driving the ' + VEHICLES[v.kind].name + '!'); }
  engineStart(v.kind);
  saveSoon();
}
function exitVehicle() {
  const v = state.driving; if (!v) return;
  // find side spot
  let spot = null;
  for (const a of [Math.PI / 2, -Math.PI / 2, Math.PI, 0, 2.3, -2.3]) {
    const ang = v.heading + a; const x = v.x + Math.sin(ang) * 2.3, z = v.z + Math.cos(ang) * 2.3;
    if (Math.hypot(x, z) < ISLAND_R - 1 && !cellBlockedWorld(x, z, 0.45)) { spot = { x, z }; break; }
  }
  if (spot) { state.player.x = spot.x; state.player.z = spot.z; }
  state.driving = null; builder.visible = true; v.speed = 0;
  $('drivebar').classList.add('hidden'); $('blocks').classList.remove('hidden');
  engineStop(); sfx.hop(); saveSoon();
}
function canAfford(cost) { return Object.entries(cost).every(([k, n]) => state.res[k] >= n); }
function buildVehicle(kind, bld) {
  const cost = VEHICLES[kind].cost;
  if (!canAfford(cost)) { toast('Not enough parts for the ' + VEHICLES[kind].name + '.', 'bad'); sfx.deny(); return; }
  for (const [k, n] of Object.entries(cost)) state.res[k] -= n;
  spawnVehicle(kind, bld); toast(VEHICLES[kind].name + ' built!', 'gold');
  refreshHud(); closeModal();
}
let boostT = 0, boostCd = 0;
function doBoost() { if (boostCd > 0) return; boostT = 1.4; boostCd = 3; sfx.hop(); }
let blastCd = 0;
function doDriveAction() {
  const v = state.driving; if (!v) return;
  if (v.kind !== 'tank') { sfx.honk(); return; }
  if (blastCd > 0) return; blastCd = 0.9;
  sfx.blast();
  const turret = v.group.userData.turret;
  // aim at nearest boulder/ore/tree in front range, else straight ahead
  let tgt = null, bd = 11;
  for (const n of state.nodes) { if (!n.alive) continue; const d = Math.hypot(n.x - v.x, n.z - v.z); if (d < bd) { bd = d; tgt = n; } }
  const ang = tgt ? Math.atan2(tgt.x - v.x, tgt.z - v.z) : v.heading;
  if (turret) turret.rotation.y = ang - v.heading;
  const muzzle = new THREE.Vector3(v.x + Math.sin(ang) * 3.2, 1.7, v.z + Math.cos(ang) * 3.2);
  smoke(muzzle, 0x666666, 0.5); burst(muzzle, 0xffa030, 8, 3, 2);
  // shell
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), M.dark); shell.position.copy(muzzle); scene.add(shell);
  const end = tgt ? new THREE.Vector3(tgt.x, 0.9, tgt.z) : new THREE.Vector3(v.x + Math.sin(ang) * 10, 0.5, v.z + Math.cos(ang) * 10);
  shells.push({ m: shell, from: muzzle.clone(), to: end, t: 0, tgt });
  camShake = 0.25;
}
const shells = [];
function updateShells(dt) {
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i]; s.t += dt * 3.2;
    const t = Math.min(1, s.t);
    s.m.position.lerpVectors(s.from, s.to, t); s.m.position.y += Math.sin(t * Math.PI) * 1.2;
    if (t >= 1) {
      scene.remove(s.m);
      burst(s.to, 0xffa030, 18, 5, 5, 1.3); smoke(s.to, 0x555555, 0.7); sfx.thud();
      if (s.tgt && s.tgt.alive) {
        if (s.tgt.kind === 'tree') hitNode(s.tgt, 3, true); else hitNode(s.tgt, 4, true);
        pickupFx(new THREE.Vector3(s.tgt.x, 1.4, s.tgt.z), 0xf2c14e);
      }
      shells.splice(i, 1);
    }
  }
}

// ---------------- input ----------------
const keys = {};
const joy = { active: false, id: null, dx: 0, dy: 0, cx: 0, cy: 0 };
const joyEl = $('joy'), knob = $('knob');
joyEl.addEventListener('pointerdown', (e) => {
  e.preventDefault(); initAudio();
  const r = joyEl.getBoundingClientRect(); joy.cx = r.left + r.width / 2; joy.cy = r.top + r.height / 2; joy.active = true; joy.id = e.pointerId;
  joyEl.setPointerCapture(e.pointerId); moveKnob(e);
});
function moveKnob(e) {
  let dx = e.clientX - joy.cx, dy = e.clientY - joy.cy; const max = 40; const l = Math.hypot(dx, dy);
  if (l > max) { dx *= max / l; dy *= max / l; }
  joy.dx = dx / max; joy.dy = dy / max; knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
}
joyEl.addEventListener('pointermove', (e) => { if (joy.active && e.pointerId === joy.id) moveKnob(e); });
function endJoy(e) { if (e.pointerId !== joy.id) return; joy.active = false; joy.dx = joy.dy = 0; knob.style.transform = ''; }
joyEl.addEventListener('pointerup', endJoy); joyEl.addEventListener('pointercancel', endJoy);

// camera drag + tap
const pointers = new Map();
let pinchD = 0, camDist = 1;
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false });
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); }
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 9) p.moved = true;
  if (pointers.size === 2) {
    p.x = e.clientX; p.y = e.clientY;
    const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchD > 0) camDist = THREE.MathUtils.clamp(camDist * pinchD / d, 0.6, 1.8);
    pinchD = d; return;
  }
  if (p.moved) { state.camYaw -= dx * 0.006; camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.004, 0.35, 1.15); }
  p.x = e.clientX; p.y = e.clientY;
});
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function tapAt(cx, cy) {
  if (state.driving) return;
  const ndc = new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  // vehicles: tapping one opens its info card
  const vhits = raycaster.intersectObjects(state.vehicles.map((v) => v.group), true);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, hit)) {
    if (vhits.length) { const v = vehicleOf(vhits[0].object); if (v) openInfo('vehicle:' + v.kind); }
    return;
  }
  if (vhits.length && vhits[0].distance < raycaster.ray.origin.distanceTo(hit) + 0.5) { const v = vehicleOf(vhits[0].object); if (v) { openInfo('vehicle:' + v.kind); return; } }
  // use the ground tile under the finger, so tiles tucked behind tall blocks are still easy to tap
  const gx = Math.round(hit.x / CELL), gz = Math.round(hit.z / CELL);
  let top = null;
  for (let gy = 4; gy >= 0; gy--) { const o = occ.get(key(gx, gy, gz)); if (o) { top = o; break; } }
  if (top && top.kind === 'building') {
    if (top.ref.kind === 'garage' && Math.hypot(state.player.x - top.ref.fp.cx * CELL, state.player.z - top.ref.fp.cz * CELL) < 9) openGarage(top.ref);
    else openInfo('building:' + top.ref.kind);
    return;
  }
  const p = state.player;
  if (Math.hypot(gx * CELL - p.x, gz * CELL - p.z) > 7.5) { toast('Too far. Walk closer to build there.'); return; }
  tapTarget = { gx, gz, px: p.x, pz: p.z };
  computeGhost();
  if (!ghostCell.ok) { toast('That spot is blocked.', 'bad'); sfx.deny(); tapTarget = null; return; }
  placeBlock(gx, ghostCell.gy, gz);
}
function vehicleOf(obj) { let n = obj; while (n) { const v = state.vehicles.find((x) => x.group === n); if (v) return v; n = n.parent; } return null; }
function endPointer(e) {
  const p = pointers.get(e.pointerId); if (!p) return;
  pointers.delete(e.pointerId);
  if (!p.moved && performance.now() - p.t < 450 && e.type === 'pointerup') tapAt(e.clientX, e.clientY);
}
canvas.addEventListener('pointerup', endPointer); canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); camDist = THREE.MathUtils.clamp(camDist * (e.deltaY > 0 ? 1.08 : 0.92), 0.6, 1.8); }, { passive: false });

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'Enter') { if (state.driving) doDriveAction(); else doPlace(); }
  if (e.code === 'KeyF') { if (!state.driving) doHarvest(); }
  if (e.code === 'KeyR') { if (!state.driving) doRemove(); }
  if (e.code === 'KeyE') { if (state.driving) exitVehicle(); else { const v = nearestVehicle(3.6); if (v) enterVehicle(v); } }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { if (state.driving) doBoost(); }
  const num = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code); if (num >= 0) { state.selected = RES_KEYS[num]; refreshHud(); }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// buttons
$('aPlace').addEventListener('click', () => { initAudio(); doPlace(); });
$('aRemove').addEventListener('click', () => { initAudio(); doRemove(); });
$('aHarvest').addEventListener('click', () => { initAudio(); doHarvest(); });
$('aDrive').addEventListener('click', () => { initAudio(); const v = nearestVehicle(3.8); if (v) enterVehicle(v); });
$('aBuild').addEventListener('click', () => { initAudio(); const b = nearestGarage(4.5); if (b) openGarage(b); });
$('dExit').addEventListener('click', () => exitVehicle());
$('dBoost').addEventListener('click', () => doBoost());
$('dAction').addEventListener('click', () => doDriveAction());
document.querySelectorAll('.blk').forEach((b) => b.addEventListener('click', () => {
  initAudio(); sfx.tap();
  const t = b.dataset.type;
  if (state.selected === t) { openInfo(t); return; }
  state.selected = t; refreshHud();
}));
$('bRecipes').addEventListener('click', () => { initAudio(); openRecipes(); });
$('bInfo').addEventListener('click', () => { initAudio(); openInfo('help'); });
$('bSound').addEventListener('click', () => { initAudio(); setMuted(!isMuted()); $('bSound').querySelector('.ic').style.backgroundImage = 'url("' + (isMuted() ? ICON.muted : ICON.sound) + '")'; try { localStorage.setItem(SAVE_KEY + '.muted', isMuted() ? '1' : '0'); } catch (e) {} });
$('sheetClose').addEventListener('click', () => closeModal());
$('modal').addEventListener('pointerdown', (e) => { if (e.target === $('modal')) closeModal(); });
$('bPlay').addEventListener('click', () => { initAudio(); $('title').classList.add('hidden'); $('hud').classList.remove('hidden'); started = true; sfx.tap(); });

// ---------------- modal: recipes, info, garage ----------------
let previewCache = {};
function preview(kind) {
  if (previewCache[kind]) return previewCache[kind];
  // render a small preview with a separate tiny renderer
  const pr = previewRenderer || (previewRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
  pr.setSize(192, 160); pr.setPixelRatio(1); pr.outputColorSpace = THREE.SRGBColorSpace; pr.toneMapping = THREE.ACESFilmicToneMapping;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0x889966, 1.2));
  const dl = new THREE.DirectionalLight(0xfff0d0, 2.2); dl.position.set(3, 6, 4); sc.add(dl);
  let obj;
  if (BUILD_FN[kind]) obj = BUILD_FN[kind](kind === 'lumber' || kind === 'quarry' ? 4 : 4.4, 4).g;
  else if (VEHICLES[kind]) obj = makeVehicle(kind);
  else if (BLOCK_MAT[kind]) { obj = makeBlockMesh(kind); obj.position.y = 1; }
  else if (kind === 'tree') obj = makeTree();
  else if (kind === 'rock' || kind === 'ore') obj = makeRock(kind === 'ore');
  else obj = makeBuilder();
  sc.add(obj);
  const bb = new THREE.Box3().setFromObject(obj); const size = bb.getSize(new THREE.Vector3()); const ctr = bb.getCenter(new THREE.Vector3());
  const r = Math.max(size.x, size.y, size.z);
  const cam = new THREE.PerspectiveCamera(35, 192 / 160, 0.1, 100);
  cam.position.set(ctr.x + r * 1.25, ctr.y + r * 0.95, ctr.z + r * 1.55); cam.lookAt(ctr);
  pr.setClearColor(0xdfeaf5, 1);
  pr.render(sc, cam);
  const url = pr.domElement.toDataURL('image/png');
  previewCache[kind] = url;
  return url;
}
let previewRenderer = null;
function comboHtml(list, result) {
  return '<div class="combo">' + list.map((t) => '<i class="sw ' + t + '"></i>' + RES_NAME[t]).reduce((a, b, i) => i ? a + '<span class="pl">+</span>' + b : b, '') + '<span class="eq">=</span><b>' + result + '</b></div>';
}
function costText(cost) { return Object.entries(cost).map(([k, n]) => n + ' ' + RES_NAME[k]).join(' + '); }
function openModal(title) { $('sheetTitle').textContent = title; $('modal').classList.remove('hidden'); $('sheetBody').scrollTop = 0; stopSpeak(); }
function closeModal() { $('modal').classList.add('hidden'); stopSpeak(); }
function openRecipes() {
  openModal('Recipes');
  let h = '<div class="sec">Buildings: snap these blocks together</div>';
  for (const [k, b] of Object.entries(BUILDINGS)) {
    h += '<button class="rc" data-info="building:' + k + '"><span class="pic" style="background-image:url(\'' + preview(k) + '\')"></span><span class="txt"><span class="nm">' + b.name + '</span>' + comboHtml(b.combo, b.name) + '<span class="ds">' + b.good + '</span></span></button>';
  }
  h += '<div class="sec">Vehicles: built at the Vehicle Garage</div>';
  for (const [k, v] of Object.entries(VEHICLES)) {
    h += '<button class="rc" data-info="vehicle:' + k + '"><span class="pic" style="background-image:url(\'' + preview(k) + '\')"></span><span class="txt"><span class="nm">' + v.name + '</span><div class="combo"><b>Needs:</b> ' + costText(v.cost) + '</div><span class="ds">' + v.good + '</span></span></button>';
  }
  h += '<div class="row"><button class="big gray" id="bReset"><span class="ic" style="background-image:url(\'' + ICON.reset + '\')"></span><em>Reset</em></button></div>';
  $('sheetBody').innerHTML = h;
  $('sheetBody').querySelectorAll('[data-info]').forEach((el) => el.addEventListener('click', () => openInfo(el.dataset.info, true)));
  $('bReset').addEventListener('click', () => openReset());
}
function openReset() {
  openModal('Reset');
  $('sheetBody').innerHTML = '<div class="card"><p>Start the island over? This clears all your blocks, buildings and vehicles.</p><div class="row"><button class="big red" id="bResetYes"><span class="ic" style="background-image:url(\'' + ICON.reset + '\')"></span><em>Yes, Reset</em></button><button class="big gray" id="bResetNo"><em>Keep Playing</em></button></div></div>';
  $('bResetYes').addEventListener('click', () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} location.reload(); });
  $('bResetNo').addEventListener('click', () => closeModal());
}
function speak(text) {
  if (!('speechSynthesis' in window)) { toast('Read aloud is not available on this device.'); return; }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; window.speechSynthesis.speak(u);
}
function stopSpeak() { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }
function openInfo(id, fromRecipes = false) {
  let name, pic, desc, good, bad, extra = '';
  if (id.startsWith('building:')) { const k = id.slice(9), b = BUILDINGS[k]; name = b.name; pic = preview(k); desc = b.desc; good = b.good; bad = b.bad; extra = comboHtml(b.combo, b.name); }
  else if (id.startsWith('vehicle:')) { const k = id.slice(8), v = VEHICLES[k]; name = v.name; pic = preview(k); desc = v.desc; good = v.good; bad = v.bad; extra = '<div class="cost">Needs: ' + costText(v.cost) + '</div>'; }
  else if (id === 'help') {
    name = 'How to Play'; pic = preview('builder');
    desc = 'Walk around the island, harvest trees and rocks, and snap blocks together to make factories and vehicles.';
    good = 'Matching blocks next to each other join into a building. Open Recipes to see every combo.';
    bad = 'Drag the right side of the screen to turn the camera.';
  } else { const i = INFO[id]; name = i.name; pic = preview(INFO[id].icon && BLOCK_MAT[id] ? id : i.icon) ; desc = i.desc; good = i.good; bad = i.bad; }
  openModal(name);
  $('sheetBody').innerHTML = '<div class="card"><div class="hero" style="background-image:url(\'' + pic + '\')"></div>' + extra + '<p>' + desc + '</p><div class="fa"><b>For you:</b> ' + good + '</div><div class="ag"><b>Watch out:</b> ' + bad + '</div><div class="row"><button class="big blue" id="bSpeak"><span class="ic" style="background-image:url(\'' + ICON.speak + '\')"></span><em>Read Aloud</em></button>' + (fromRecipes ? '<button class="big gray" id="bBack"><em>Recipes</em></button>' : '') + '</div></div>';
  $('bSpeak').addEventListener('click', () => speak(name + '. ' + desc + ' For you: ' + good + ' Watch out: ' + bad));
  if (fromRecipes) $('bBack').addEventListener('click', () => openRecipes());
}
function openGarage(b) {
  openModal('Vehicle Garage');
  let h = '<p style="margin:4px 2px 10px">Pick a vehicle to build on the launch pad.</p>';
  for (const [k, v] of Object.entries(VEHICLES)) {
    const ok = canAfford(v.cost);
    h += '<div class="vrow"><span class="pic" style="background-image:url(\'' + preview(k) + '\')"></span><span class="txt"><div class="nm">' + v.name + '</div><div class="ds">' + v.good + '</div><div class="cost" style="font-size:12px;color:#6b5a33;font-weight:700">Needs: ' + costText(v.cost) + '</div></span><button class="big goldb" data-build="' + k + '"' + (ok ? '' : ' disabled') + '><em>Build</em></button><button class="tb small" data-info="vehicle:' + k + '"><span class="ic" style="background-image:url(\'' + ICON.info + '\')"></span><em>Info</em></button></div>';
  }
  $('sheetBody').innerHTML = h;
  $('sheetBody').querySelectorAll('[data-build]').forEach((el) => el.addEventListener('click', () => buildVehicle(el.dataset.build, b)));
  $('sheetBody').querySelectorAll('[data-info]').forEach((el) => el.addEventListener('click', () => openInfo(el.dataset.info)));
}

// ---------------- update ----------------
let started = false, camPitch = 0.72, swing = 0, camShake = 0, walkPhase = 0;
let camPos = new THREE.Vector3(0, 12, 20), camLook = new THREE.Vector3();
const clock = new THREE.Clock();

function moveInput() {
  let ix = 0, iz = 0;
  if (keys.KeyW || keys.ArrowUp) iz -= 1;
  if (keys.KeyS || keys.ArrowDown) iz += 1;
  if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1;
  if (joy.active) { ix += joy.dx; iz += joy.dy; }
  const l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; }
  return [ix, iz];
}
function angLerp(a, b, t) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * t; }

function updatePlayer(dt) {
  const p = state.player;
  const [ix, iz] = moveInput();
  const mag = Math.hypot(ix, iz);
  if (mag > 0.08) {
    // camera-relative: screen up = away from camera
    const fwd = new THREE.Vector3(-Math.sin(state.camYaw), 0, -Math.cos(state.camYaw));
    const right = new THREE.Vector3(Math.cos(state.camYaw), 0, -Math.sin(state.camYaw));
    const dx = right.x * ix + fwd.x * -iz, dz = right.z * ix + fwd.z * -iz;
    const sp = 6.2 * Math.min(1, mag);
    const nx = p.x + dx * sp * dt, nz = p.z + dz * sp * dt;
    if (Math.hypot(nx, p.z) < ISLAND_R - 1.0 && !cellBlockedWorld(nx, p.z, 0.42)) p.x = nx;
    if (Math.hypot(p.x, nz) < ISLAND_R - 1.0 && !cellBlockedWorld(p.x, nz, 0.42)) p.z = nz;
    p.heading = angLerp(p.heading, Math.atan2(dx, dz), Math.min(1, dt * 14));
    walkPhase += dt * 11 * Math.min(1, mag);
    tapTarget = null;
  }
  const moving = mag > 0.08;
  const { legs, arms } = builder.userData;
  const sw = moving ? Math.sin(walkPhase) * 0.7 : 0;
  legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
  arms[0].rotation.x = -sw * 0.8; arms[1].rotation.x = sw * 0.8;
  if (swing > 0) { swing -= dt; arms[1].rotation.x = -2.0 * Math.sin((0.3 - swing) / 0.3 * Math.PI); }
  builder.position.set(p.x, moving ? Math.abs(Math.sin(walkPhase)) * 0.08 : 0, p.z);
  builder.rotation.y = p.heading;
  youRing.position.set(p.x, 0.03, p.z);
}
function updateDrive(dt) {
  const v = state.driving;
  let [ix, iz] = moveInput();
  // driving: up = forward, left/right = steer (relative), also allow camera-relative? use tank controls
  const throttle = -iz, steer = ix;
  const boost = boostT > 0 ? 1.6 : 1;
  const maxS = VEHICLES[v.kind].speed * boost;
  const target = throttle * maxS * (throttle < 0 ? 0.6 : 1);
  v.speed += (target - v.speed) * Math.min(1, dt * (Math.abs(target) > Math.abs(v.speed) ? 2.2 : 3.5));
  if (Math.abs(throttle) < 0.05) v.speed *= Math.max(0, 1 - dt * 2.5);
  const turnRate = v.kind === 'tank' ? 1.8 : 2.3;
  v.heading -= steer * turnRate * dt * (0.35 + 0.65 * Math.min(1, Math.abs(v.speed) / 4)) * (v.speed < -0.2 ? -1 : 1);
  const nx = v.x + Math.sin(v.heading) * v.speed * dt, nz = v.z + Math.cos(v.heading) * v.speed * dt;
  const rad = v.kind === 'buggy' ? 1.0 : 1.3;
  let hit = false;
  if (!vehicleBlocked(nx, v.z, rad, v)) v.x = nx; else hit = true;
  if (!vehicleBlocked(v.x, nz, rad, v)) v.z = nz; else hit = true;
  if (hit) v.speed *= 0.3;
  v.group.position.set(v.x, 0, v.z); v.group.rotation.y = v.heading;
  for (const w of v.group.userData.wheels) { if (v.kind === 'tank') w.rotation.y += v.speed * dt * 2; else w.rotation.y += v.speed * dt * 2.2; }
  driveRing.visible = true; driveRing.position.set(v.x, 0.04, v.z);
  // dust
  if (Math.abs(v.speed) > 2 && Math.random() < dt * 14) { const d = new THREE.Vector3(v.x - Math.sin(v.heading) * 1.6, 0.3, v.z - Math.cos(v.heading) * 1.6); smoke(d, 0xd8c49a, 0.28); }
  engineSet(v.speed, boostT > 0);
  // harvest by driving
  if (v.kind !== 'buggy' && Math.abs(v.speed) > 0.8) {
    for (const n of state.nodes) {
      if (!n.alive) continue;
      const d = Math.hypot(n.x - v.x, n.z - v.z);
      if (v.kind === 'truck' && d < n.radius + 2.4) { n.truckCd = (n.truckCd || 0) - dt; if (n.truckCd <= 0) { n.truckCd = 0.45; hitNode(n, 1, false); } }
      if (v.kind === 'tank' && d < n.radius + 2.0) { hitNode(n, n.kind === 'tree' ? 3 : 4, true); }
    }
  } else if (v.kind === 'tank') {
    // tank bumping nodes
  }
  state.player.x = v.x; state.player.z = v.z;
}
function updateCamera(dt) {
  if (keys.KeyQ) state.camYaw += dt * 1.8;
  if (keys.KeyE && !state.driving) state.camYaw -= dt * 1.8;
  const focus = state.driving ? state.driving : state.player;
  const portrait = window.innerHeight > window.innerWidth;
  let dist = (state.driving ? 15 : 12.5) * camDist * (portrait ? 1.12 : 1);
  const h = Math.sin(camPitch) * dist, back = Math.cos(camPitch) * dist;
  const want = new THREE.Vector3(focus.x + Math.sin(state.camYaw) * back, h, focus.z + Math.cos(state.camYaw) * back);
  camPos.lerp(want, Math.min(1, dt * 5));
  if (camShake > 0) { camShake -= dt; camPos.x += (Math.random() - 0.5) * 0.3; camPos.y += (Math.random() - 0.5) * 0.3; }
  camera.position.copy(camPos);
  camLook.lerp(new THREE.Vector3(focus.x, 1.2, focus.z), Math.min(1, dt * 7));
  camera.lookAt(camLook);
  sun.position.set(focus.x + 18, 30, focus.z + 12); sun.target.position.set(focus.x, 0, focus.z);
}
function updateContextButtons() {
  if (state.driving) return;
  $('actions').classList.remove('hidden');
  const v = nearestVehicle(3.8);
  $('aDrive').classList.toggle('hidden', !v);
  const g = nearestGarage(4.5);
  $('aBuild').classList.toggle('hidden', !g);
  const n = nearestNode(state.player.x, state.player.z, 2.4);
  const hb = $('aHarvest');
  hb.classList.toggle('hidden', !!v && !n);
  if (n) { hb.querySelector('em').textContent = n.kind === 'tree' ? 'Harvest' : 'Mine'; hb.querySelector('.ic').style.backgroundImage = 'url("' + (n.kind === 'tree' ? ICON.harvest : ICON.mine) + '")'; }
}
function updateWorld(dt, t) {
  // nodes wobble / regrow
  for (const n of state.nodes) {
    if (n.wobble > 0) { n.wobble -= dt; n.group.rotation.z = Math.sin(n.wobble * 40) * 0.12 * (n.wobble / 0.45); if (n.wobble <= 0) n.group.rotation.z = 0; }
    if (!n.alive) { n.regrow -= dt; if (n.regrow <= 0) { n.alive = true; n.group.visible = true; n.group.scale.setScalar(0.1); n.grow = 0; } }
    else if (n.grow !== undefined && n.grow < 1) { n.grow += dt * 1.5; n.group.scale.setScalar(Math.min(1, 0.1 + n.grow)); }
  }
  // block pop
  for (const b of state.blocks) if (b.pop !== undefined && b.pop < 1) { b.pop += dt * 5; const s = Math.min(1, b.pop); b.mesh.scale.setScalar(0.6 + 0.4 * s + Math.sin(s * Math.PI) * 0.12); if (b.pop >= 1) { b.mesh.scale.setScalar(1); b.pop = undefined; } }
  for (const v of state.vehicles) if (v.pop !== undefined && v.pop < 1) { v.pop += dt * 3; const s = Math.min(1, v.pop); v.group.scale.setScalar(0.1 + 0.9 * s + Math.sin(s * Math.PI) * 0.1); if (v.pop >= 1) { v.group.scale.setScalar(1); v.pop = undefined; } }
  // buildings
  for (const b of state.buildings) {
    const a = b.anim;
    if (b.pop !== undefined && b.pop < 1) { b.pop += dt * 3; const s = Math.min(1, b.pop); b.group.scale.setScalar(0.2 + 0.8 * s + Math.sin(s * Math.PI) * 0.12); if (b.pop >= 1) { b.group.scale.setScalar(1); b.pop = undefined; } }
    if (a.saw) a.saw.rotation.z += dt * 9;
    if (a.crusher) a.crusher.position.y = 1.3 + Math.abs(Math.sin(t * 3)) * 1.1;
    if (a.turbine) a.turbine.rotation.z += dt * 3;
    if (a.coil) a.coil.rotation.z += dt * 2;
    if (a.pulse) { const s = 1 + ((t * 0.8) % 1) * 6; a.pulse.scale.setScalar(s); a.pulse.material.opacity = 0.55 * (1 - ((t * 0.8) % 1)); }
    if (a.glow) a.glow.material.emissiveIntensity = 1.3 + Math.sin(t * 6) * 0.4;
    if (a.smokeAt) { a.smokeT -= dt; if (a.smokeT <= 0) { a.smokeT = 0.55; const p = b.group.position.clone().add(a.smokeAt); smoke(p, 0xcfcfcf, 0.32); } }
    if (a.pad) a.pad.material.emissiveIntensity = 0.7 + Math.sin(t * 3) * 0.3;
    const def = BUILDINGS[b.kind];
    if (def.every > 0) {
      let boost = 1;
      if (b.kind !== 'power') for (const p of state.buildings) if (p.kind === 'power' && Math.hypot(p.fp.cx - b.fp.cx, p.fp.cz - b.fp.cz) * CELL < 13) { boost = 2; break; }
      b.timer += dt * boost;
      if (b.timer >= def.every) {
        b.timer -= def.every;
        for (const [k, n] of Object.entries(def.out)) state.res[k] += n;
        const pos = b.group.position.clone(); pos.y += (a.top || 2.5) * 0.6;
        pickupFx(pos, 0xf2c14e); burst(pos, 0xf2c14e, 6, 2, 3, 0.8);
        sfx.pickup(); refreshHud(); saveSoon();
      }
    }
  }
  for (const c of clouds) { c.position.x += dt * 0.6; if (c.position.x > 100) c.position.x = -100; }
  ghost.rotation.y = 0;
  ghost.position.y = ghostCell.gy * CELL + CELL / 2 + Math.sin(t * 3) * 0.06;
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = h > w ? 62 : 50;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// init
try { if (localStorage.getItem(SAVE_KEY + '.muted') === '1') { setMuted(true); $('bSound').querySelector('.ic').style.backgroundImage = 'url("' + ICON.muted + '")'; } } catch (e) {}
const loaded = load();
refreshHud();
builder.position.set(state.player.x, 0, state.player.z);
camPos.set(state.player.x, 12, state.player.z + 14);
window.addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

let saveAccum = 0, ctxAccum = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, clock.getDelta());
  const t = clock.elapsedTime;
  const modalOpen = !$('modal').classList.contains('hidden');
  if (started && !modalOpen) {
    if (state.driving) updateDrive(dt); else updatePlayer(dt);
  } else if (!started) {
    // title: slow orbit
    state.camYaw += dt * 0.08;
  }
  if (!state.driving) { driveRing.visible = false; computeGhost(); ghost.visible = started; ghostRing.visible = started && ghostCell.gy === 0; }
  updateWorld(dt, t); updateParts(dt); updatePuffs(dt); updatePickups(dt); updateShells(dt);
  if (harvestCd > 0) harvestCd -= dt;
  if (boostT > 0) boostT -= dt;
  if (boostCd > 0) boostCd -= dt;
  if (blastCd > 0) blastCd -= dt;
  ctxAccum += dt; if (ctxAccum > 0.15) { ctxAccum = 0; updateContextButtons(); }
  if (saveT > 0) { saveT -= dt; if (saveT <= 0) save(); }
  saveAccum += dt; if (saveAccum > 5 && started) { saveAccum = 0; save(); }
  updateCamera(dt);
  renderer.render(scene, camera);
}
frame();

// debug/testing hook (read-only state access)
window.BF = { state, ghost: () => ghostCell, place: doPlace, project: (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return [(v.x + 1) / 2 * window.innerWidth, (1 - v.y) / 2 * window.innerHeight]; } };
