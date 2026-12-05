// Forbidden Jungle (fan version) — three.js board. Chunky tiles, props and creatures built from simple parts.
// sync(state) puts everything where the state says; play(events) adds the juice on top.
import * as THREE from '../shared/three.module.min.js';
import { Particles } from '../shared/particles.js';
import { icon } from '../shared/icons.js';
import * as E from './engine.js';

const S = 1.12;                 // grid pitch (tile 1.0 + gap)
const PIECE = 1.45, PAWN = 1.35; // creature / pawn scale on the tile
const TH = 0.22;                // tile thickness
export const SYM_COLORS = ['#3b8cff', '#ff4a4a', '#ffd23f', '#b9c0cc'];
const ease = { out: (t) => 1 - (1 - t) ** 3, inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2 };
const wx = (x) => (x - 3) * S, wz = (y) => (y - 3) * S;

// ---------- icon → image (for drawing on canvas textures) ----------
const imgCache = {};
function iconImg(name, color) {
  const k = name + color; if (imgCache[k]) return imgCache[k];
  const svg = icon(name, 96).replace('stroke="currentColor"', `stroke="${color}"`).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  imgCache[k] = new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  return imgCache[k];
}
function srand(seed) { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }

function drawSymbol(g, kind, x, y, r) {
  g.fillStyle = SYM_COLORS[kind]; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; g.beginPath();
  if (kind === 0) g.rect(x - r, y - r, r * 2, r * 2);
  else if (kind === 1) g.arc(x, y, r, 0, Math.PI * 2);
  else if (kind === 2) { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r * 1.15; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); }
  else { g.moveTo(x, y - r * 1.1); g.lineTo(x + r * 1.1, y + r * 0.9); g.lineTo(x - r * 1.1, y + r * 0.9); g.closePath(); }
  g.fill(); g.stroke();
}
const TYPE_BG = { config: ['#2f6b33', '#173a1c'], compel: ['#5b2f86', '#25123b'], destruct: ['#3f4a1e', '#1b220c'], portal: ['#3a3f9a', '#151747'],
  workshop: ['#2c6a6a', '#103030'], electrifier: ['#1f6c7a', '#0b2a33'], nest: ['#2d4f8f', '#111f3d'], tunnel: ['#7a3f1d', '#2e160a'], crystal: ['#55307a', '#1d0f2c'],
  broken: ['#6a4a2a', '#2a1a0c'], landing: ['#4b7a3a', '#1e3417'] };
export function tileKind(d) { return d.landing ? 'landing' : d.crystal === 'lit' ? 'crystal' : d.crystal === 'broken' ? 'broken' : d.machine || (d.workshop ? 'workshop' : d.electrifier ? 'electrifier' : d.nest ? 'nest' : 'tunnel'); }
export const KIND_ICON = { config: 'slide', compel: 'magnet', destruct: 'bomb', portal: 'portal', workshop: 'wrench', electrifier: 'zap', nest: 'nest', tunnel: 'tunnel', crystal: 'crystal', broken: 'crystalx', landing: 'rocket' };
export const KIND_SHORT = { config: 'CONFIGURATOR', compel: 'COMPELLER', destruct: 'DESTRUCT', portal: 'PORTAL', workshop: 'WORKSHOP', electrifier: 'ELECTRIFIER', nest: 'NEST', tunnel: 'TUNNEL', crystal: 'CRYSTAL', broken: 'BROKEN', landing: "FOOLS' LANDING" };

function tileTexture(n, exp) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const d = E.DEF[n]; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const R = srand(n * 7 + (exp ? 3 : 0));
  if (!exp) {
    const gr = g.createRadialGradient(128, 128, 20, 128, 128, 180); gr.addColorStop(0, '#2c5a3c'); gr.addColorStop(1, '#0d2418'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 34; i++) { // leaves
      const x = R() * 256, y = R() * 256, a = R() * Math.PI * 2, L = 30 + R() * 40;
      g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `hsl(${100 + R() * 45},${40 + R() * 25}%,${22 + R() * 20}%)`;
      g.beginPath(); g.ellipse(0, 0, L, L * 0.28, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(220,255,180,.18)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); g.restore();
    }
    if (d.crystal) { const gl = g.createRadialGradient(128, 128, 4, 128, 128, 90); gl.addColorStop(0, 'rgba(255,120,230,.95)'); gl.addColorStop(0.5, 'rgba(220,60,200,.45)'); gl.addColorStop(1, 'rgba(220,60,200,0)'); g.fillStyle = gl; g.fillRect(0, 0, 256, 256); }
    if (d.landing) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 200, 256, 44); g.fillStyle = '#ffe9a8'; g.font = '800 24px system-ui'; g.textAlign = 'center'; g.fillText("FOOLS' LANDING", 128, 230); }
  } else {
    const kind = tileKind(d); const [c1, c2] = TYPE_BG[kind];
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 26; i++) { const x = R() * 256, y = R() * 256; g.fillStyle = `rgba(255,255,255,${0.03 + R() * 0.05})`; g.beginPath(); g.ellipse(x, y, 18 + R() * 30, 6 + R() * 8, R() * 3, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 196, 256, 48);
    g.fillStyle = '#fff3c4'; g.font = '800 23px system-ui'; g.textAlign = 'center'; g.fillText(KIND_SHORT[kind], 128, 228);
    g.font = '900 26px system-ui'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText(String(n), 14, 186);
    const badges = []; if (d.nest && kind !== 'nest') badges.push('nest'); if (d.tunnel && kind !== 'tunnel') badges.push('tunnel');
    Promise.all([iconImg(KIND_ICON[kind], '#fff6d0'), ...badges.map((b) => iconImg(b, '#ffd23f')), iconImg('gear', '#ffffff')]).then(([big, ...rest]) => {
      const gearImg = rest.pop();
      g.globalAlpha = 0.28; if (big) g.drawImage(big, 58, 34, 140, 140); g.globalAlpha = 1;
      rest.forEach((im, i) => { if (!im) return; g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(40 + i * 52, 40, 24, 0, 7); g.fill(); g.drawImage(im, 22 + i * 52, 22, 36, 36); });
      for (let i = 0; i < d.gear; i++) if (gearImg) g.drawImage(gearImg, 210 - i * 38, 156, 34, 34);
      drawEdges(); tex.needsUpdate = true;
    });
  }
  function drawEdges() {
    const face = E.FACES[n][exp ? 1 : 0];
    const pos = [[128, 14], [242, 128], [128, 242], [14, 128]];
    for (let s = 0; s < 4; s++) { const [x, y] = pos[s]; const ox = s % 2 === 0 ? 14 : 0, oy = s % 2 === 1 ? 14 : 0; drawSymbol(g, face[s], x - ox, y - oy, 8); drawSymbol(g, face[s], x + ox, y + oy, 8); }
    g.strokeStyle = 'rgba(255,240,200,.35)'; g.lineWidth = 4; g.strokeRect(2, 2, 252, 252);
  }
  drawEdges(); tex.needsUpdate = true;
  return tex;
}

function webTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(240,245,255,.95)'; g.lineWidth = 2.2;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); g.stroke(); }
  for (let r = 12; r < 62; r += 11) { g.beginPath(); for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI * 2; const rr = r + (i % 2 ? -2 : 2); i ? g.lineTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr) : g.moveTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function ringTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 10; g.beginPath(); g.roundRect(8, 8, 112, 112, 14); g.stroke();
  return new THREE.CanvasTexture(c);
}
export function labelSprite(text, color = '#ffd23f', size = 0.36) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d');
  g.font = '900 80px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(10,8,4,.82)'; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.fill();
  g.fillStyle = color; g.fillText(text, 64, 68);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(size, size, 1); sp.renderOrder = 10; return sp;
}

// ---------- parts ----------
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...o });
const mats = {
  egg: M(0xe8642c, { roughness: 0.4 }), eggBand: M(0x7a2a10), hatch: M(0x2fc4b0, { roughness: 0.45 }), hatchDark: M(0x167a6e),
  adult: M(0x2a2d6e, { roughness: 0.5 }), adultLeg: M(0x1c1d4a), eye: M(0xff5040, { emissive: 0xff2010, emissiveIntensity: 1.4 }),
  gold: M(0xd9a441, { metalness: 0.7, roughness: 0.35 }), steel: M(0x8a96a3, { metalness: 0.6, roughness: 0.4 }), dark: M(0x262a30),
  red: M(0xff3030, { emissive: 0x801010, emissiveIntensity: 0.8 }), cyan: M(0x40e8ff, { emissive: 0x20a0c0, emissiveIntensity: 1.2 }),
  lit: M(0xff6ad5, { emissive: 0xd0309a, emissiveIntensity: 1.1, roughness: 0.2, transparent: true, opacity: 0.92 }),
  hidden: M(0xc99be6, { emissive: 0x6a3a8a, emissiveIntensity: 0.6, roughness: 0.3, transparent: true, opacity: 0.85 }),
  broken: M(0x9aa0a8, { roughness: 0.5 }), side: M(0x3a2a1a, { roughness: 0.9 }), sideDark: M(0x23180e, { roughness: 0.95 }),
  portalCore: new THREE.MeshBasicMaterial({ color: 0x8a6bff, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
};
const G = { sphere: new THREE.SphereGeometry(1, 16, 12), cyl: new THREE.CylinderGeometry(1, 1, 1, 12), box: new THREE.BoxGeometry(1, 1, 1), oct: new THREE.OctahedronGeometry(1, 0), cone: new THREE.ConeGeometry(1, 1, 12) };
function part(geo, mat, sx, sy, sz, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); return m; }

export function makeEgg() { const g = new THREE.Group(); g.add(part(G.sphere, mats.egg, 0.055, 0.075, 0.055, 0, 0.075, 0)); const b = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 6, 16), mats.eggBand); b.rotation.x = Math.PI / 2; b.position.y = 0.085; g.add(b); return g; }
export function makeHatch() {
  const g = new THREE.Group(); g.add(part(G.sphere, mats.hatch, 0.08, 0.05, 0.065, 0, 0.06, 0)); g.add(part(G.sphere, mats.hatchDark, 0.04, 0.035, 0.04, 0, 0.07, 0.06));
  for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1, k = i % 3; const l = part(G.cyl, mats.hatchDark, 0.01, 0.07, 0.01, s * 0.07, 0.03, -0.03 + k * 0.035); l.rotation.z = s * 1.0; g.add(l); }
  g.add(part(G.sphere, mats.eye, 0.01, 0.01, 0.01, -0.015, 0.085, 0.09)); g.add(part(G.sphere, mats.eye, 0.01, 0.01, 0.01, 0.015, 0.085, 0.09));
  return g;
}
export function makeAdult() {
  const g = new THREE.Group(); const body = new THREE.Group(); g.add(body);
  body.add(part(G.sphere, mats.adult, 0.06, 0.07, 0.06, 0, 0.27, 0)); body.add(part(G.sphere, mats.adult, 0.075, 0.06, 0.09, 0, 0.2, -0.02));
  body.add(part(G.sphere, mats.eye, 0.012, 0.012, 0.012, -0.022, 0.29, 0.052)); body.add(part(G.sphere, mats.eye, 0.012, 0.012, 0.012, 0.022, 0.29, 0.052));
  for (let i = 0; i < 6; i++) { // long dangling legs
    const a = (i / 6) * Math.PI * 2 + 0.3; const leg = new THREE.Group(); leg.position.set(Math.cos(a) * 0.05, 0.19, Math.sin(a) * 0.05); leg.rotation.y = -a;
    const up = part(G.cyl, mats.adultLeg, 0.011, 0.12, 0.011, 0.05, 0.02, 0); up.rotation.z = -1.0; leg.add(up);
    const dn = part(G.cyl, mats.adultLeg, 0.009, 0.16, 0.009, 0.11, -0.08, 0); dn.rotation.z = 0.25; leg.add(dn); body.add(leg);
  }
  g.userData.body = body; return g;
}
function makePawn(color) {
  const g = new THREE.Group(); const m = M(new THREE.Color(color), { roughness: 0.35, metalness: 0.1 });
  const prof = [[0, 0], [0.11, 0], [0.12, 0.03], [0.07, 0.06], [0.05, 0.18], [0.07, 0.21], [0.04, 0.23], [0, 0.23]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 20), m)); g.add(part(G.sphere, m, 0.075, 0.075, 0.075, 0, 0.29, 0));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.012, 6, 24), new THREE.MeshBasicMaterial({ color: 0xffd23f })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; ring.visible = false; g.add(ring); g.userData.ring = ring;
  return g;
}
function makeCrystal(mat) { const g = new THREE.Group(); [[0, 0.17, 0, 0.07, 0.17], [0.07, 0.11, 0.03, 0.045, 0.11], [-0.06, 0.1, -0.02, 0.04, 0.1], [0.01, 0.08, -0.07, 0.035, 0.08]].forEach(([x, y, z, r, h]) => { const c = part(G.oct, mat, r, h, r, x, y, z); c.rotation.y = x * 9; g.add(c); }); return g; }
function makeBroken() { const g = new THREE.Group(); [[0, 0.04, 0, 0.6], [0.06, 0.03, 0.04, -0.9], [-0.05, 0.03, -0.03, 1.2], [0.02, 0.02, -0.07, 0.3]].forEach(([x, y, z, r]) => { const c = part(G.oct, mats.broken, 0.035, 0.09, 0.035, x, y, z); c.rotation.z = r; g.add(c); }); return g; }
function makeProp(kind) {
  const g = new THREE.Group();
  if (kind === 'config') { g.add(part(G.box, mats.dark, 0.2, 0.1, 0.13, 0, 0.05, 0)); g.add(part(G.box, mats.cyan, 0.15, 0.01, 0.08, 0, 0.105, 0)); const l = part(G.cyl, mats.steel, 0.012, 0.12, 0.012, 0.08, 0.15, 0.03); l.rotation.z = 0.5; g.add(l); g.add(part(G.sphere, mats.red, 0.025, 0.025, 0.025, 0.11, 0.2, 0.03)); }
  if (kind === 'compel') { g.add(part(G.cyl, mats.steel, 0.02, 0.28, 0.02, 0, 0.14, 0)); g.add(part(G.cyl, mats.dark, 0.07, 0.03, 0.07, 0, 0.015, 0)); const dish = part(G.sphere, M(0xb26bff, { emissive: 0x6a2aaa, emissiveIntensity: 1 }), 0.09, 0.03, 0.09, 0, 0.3, 0); g.add(dish); g.userData.spin = dish; }
  if (kind === 'destruct') { g.add(part(G.cyl, mats.dark, 0.09, 0.08, 0.09, 0, 0.04, 0)); g.add(part(G.sphere, mats.red, 0.06, 0.04, 0.06, 0, 0.085, 0)); }
  if (kind === 'electrifier') { g.add(part(G.cyl, mats.steel, 0.03, 0.3, 0.03, 0, 0.15, 0)); for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.07 - i * 0.015, 0.012, 6, 18), mats.cyan); r.rotation.x = Math.PI / 2; r.position.y = 0.1 + i * 0.08; g.add(r); } g.add(part(G.sphere, mats.cyan, 0.035, 0.035, 0.035, 0, 0.33, 0)); }
  if (kind === 'workshop') { g.add(part(G.box, M(0x5d7a7a), 0.2, 0.12, 0.16, 0, 0.06, 0)); const roof = part(G.cone, M(0x8a4a2a), 0.16, 0.09, 0.16, 0, 0.165, 0); roof.rotation.y = Math.PI / 4; g.add(roof); }
  if (kind === 'landing') { g.add(part(G.cyl, mats.steel, 0.05, 0.22, 0.05, 0, 0.14, 0)); g.add(part(G.cone, mats.red, 0.05, 0.09, 0.05, 0, 0.295, 0)); for (let i = 0; i < 3; i++) { const f = part(G.box, mats.red, 0.012, 0.07, 0.05, Math.cos(i * 2.1) * 0.05, 0.05, Math.sin(i * 2.1) * 0.05); f.rotation.y = -i * 2.1; g.add(f); } const l = g.children[0]; l.rotation.z = 0.25; }
  if (kind === 'portal') { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.028, 10, 32), mats.gold); ring.position.y = 0.22; g.add(ring); const core = new THREE.Mesh(new THREE.CircleGeometry(0.15, 28), mats.portalCore.clone()); core.position.y = 0.22; g.add(core); g.add(part(G.box, mats.dark, 0.26, 0.04, 0.08, 0, 0.02, 0)); g.userData.core = core; g.userData.ring = ring; }
  return g;
}

// ---------- stage ----------
export function createBoard(canvas, { onTap }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b1a12); scene.fog = new THREE.Fog(0x0b1a12, 14, 30);
  scene.add(new THREE.HemisphereLight(0xcfffe0, 0x1a2a10, 1.3));
  const sun = new THREE.DirectionalLight(0xfff2d0, 2.2); sun.position.set(4, 10, 6); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x9a7bff, 0.8); rim.position.set(-6, 4, -8); scene.add(rim);
  // jungle floor + a ring of chunky plants around the station
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), M(0x0f2a18, { roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.3; scene.add(floor);
  const R = srand(5); const leafM = [M(0x1f5a2a), M(0x2d7a32), M(0x3f8a2a), M(0x174a26)];
  for (let i = 0; i < 70; i++) { const a = R() * Math.PI * 2, r = 6.2 + R() * 6; const p = new THREE.Group(); p.position.set(Math.cos(a) * r, -0.3, Math.sin(a) * r);
    for (let k = 0; k < 5; k++) { const lf = part(G.sphere, leafM[(i + k) % 4], 0.12 + R() * 0.2, 0.03, 0.5 + R() * 0.5, 0, 0.2 + R() * 0.6, 0); lf.rotation.set(0.6 + R() * 0.6, k * 1.3 + R(), 0); lf.position.x = Math.sin(k * 1.3) * 0.3; lf.position.z = Math.cos(k * 1.3) * 0.3; p.add(lf); }
    scene.add(p); }
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  const fx = new Particles(scene, 1600, true, 1.4), dust = new Particles(scene, 800, false, 1.2);
  const flashEl = document.createElement('div'); flashEl.className = 'flash'; document.body.appendChild(flashEl);
  const tweens = []; const frames = []; let trauma = 0;
  const rig = { pos: new THREE.Vector3(0, 12, 8), look: new THREE.Vector3(), toPos: new THREE.Vector3(0, 12, 8), toLook: new THREE.Vector3() };
  let insets = { top: 120, bottom: 240, right: 0 };
  function tween(dur, fn, o = {}) { return new Promise((res) => tweens.push({ t: 0, dur, fn, delay: o.delay || 0, ease: o.ease === undefined ? ease.out : o.ease, done: res })); }
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; fit(true); }
  addEventListener('resize', resize);
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1), now = clock.elapsedTime;
    for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; tw.t += dt; if (tw.t < tw.delay) continue; const k = Math.min(1, (tw.t - tw.delay) / tw.dur); tw.fn(tw.ease ? tw.ease(k) : k, k); if (k >= 1) { tweens.splice(i, 1); tw.done(); } }
    frames.forEach((f) => f(dt, now));
    const a = 1 - Math.exp(-4 * dt); rig.pos.lerp(rig.toPos, a); rig.look.lerp(rig.toLook, a);
    camera.position.copy(rig.pos); trauma = Math.max(0, trauma - dt * 1.6);
    if (trauma > 0) { const s = trauma * trauma * 0.25; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; }
    camera.lookAt(rig.look); fx.update(dt); dust.update(dt); renderer.render(scene, camera);
  });

  // ---------- board objects ----------
  const tiles = {};    // n → {g, top, content, prop, crystal, exp}
  const pawns = {};    // p → mesh
  const webs = {};     // edge → {g, label}
  const highlight = []; const ghosts = [];
  const ringTex = ringTexture(), webTex = webTexture();
  let cur = null; let ping = null;

  function ensureTile(t) {
    let o = tiles[t.n]; if (o) return o;
    const g = new THREE.Group(); const top = new THREE.Group(); const content = new THREE.Group(); g.add(top, content);
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, TH, 1), [mats.side, mats.side, mats.side, mats.sideDark, mats.side, mats.side]); box.position.y = -TH / 2; top.add(box);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), new THREE.MeshStandardMaterial({ roughness: 0.75 })); face.rotation.x = -Math.PI / 2; face.position.y = 0.002; top.add(face);
    face.userData.n = t.n; box.userData.n = t.n;
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.06), new THREE.MeshBasicMaterial({ map: ringTex, color: 0xffd23f, transparent: true, opacity: 0, depthWrite: false })); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.01; g.add(glow);
    o = tiles[t.n] = { g, top, content, face, box, glow, exp: null, propKind: null, piece: {} };
    g.position.set(wx(t.x), 0, wz(t.y)); scene.add(g); return o;
  }
  function setFace(o, t) {
    if (o.exp === t.exp) return;
    o.exp = t.exp; o.face.material.map = tileTexture(t.n, t.exp); o.face.material.needsUpdate = true;
    o.top.rotation.y = t.exp ? 0 : -t.rot * Math.PI / 2;
    if (o.prop) { o.content.remove(o.prop); o.prop = null; }
    const d = E.DEF[t.n]; const kind = tileKind(d);
    let prop = null;
    if (d.crystal) prop = t.exp ? (d.crystal === 'lit' ? makeCrystal(mats.lit) : makeBroken()) : makeCrystal(mats.hidden);
    else if (t.exp || d.landing) prop = makeProp(kind);
    if (prop) { prop.position.set(-0.24, 0, -0.22); o.content.add(prop); o.prop = prop; o.propKind = t.exp ? kind : 'hidden'; }
  }
  // creature/pawn layout inside a tile
  const SLOTS = { adults: [[0.24, -0.24], [0.06, -0.3], [0.33, -0.06], [0.14, -0.12]], hatch: [[0.3, 0.16], [0.12, 0.12], [0.34, 0.33], [0.16, 0.3]], eggs: [[-0.04, 0.34], [-0.18, 0.37], [0.08, 0.4], [-0.32, 0.38]] };
  const PAWN_SLOTS = [[-0.28, 0.08], [-0.12, 0.18]];
  const makers = { adults: makeAdult, hatch: makeHatch, eggs: makeEgg };
  function layoutPieces(o, t) {
    for (const k of ['adults', 'hatch', 'eggs']) {
      const P = o.piece[k] || (o.piece[k] = { meshes: [], label: null });
      const want = Math.min(t[k], 4);
      while (P.meshes.length < want) { const m = makers[k](); const [x, z] = SLOTS[k][P.meshes.length]; m.position.set(x, 0, z); m.rotation.y = Math.random() * 6; m.scale.setScalar(0.01); o.content.add(m); P.meshes.push(m); const mm = m; tween(0.35, (e) => mm.scale.setScalar(Math.max(0.01, e * PIECE)), { ease: ease.back }); }
      while (P.meshes.length > want) o.content.remove(P.meshes.pop());
      if (P.label) { o.content.remove(P.label); P.label = null; }
      if (t[k] > 1) { const [x, z] = SLOTS[k][0]; P.label = labelSprite(String(t[k]), k === 'adults' ? '#ff8a8a' : k === 'hatch' ? '#7ff5e0' : '#ffb27a', 0.24); P.label.position.set(x, k === 'adults' ? 0.46 : 0.26, z); o.content.add(P.label); }
    }
  }
  function webMesh(k) {
    const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshBasicMaterial({ map: webTex, transparent: true, side: THREE.DoubleSide, depthWrite: false })); m.position.y = 0.2; g.add(m); g.userData.m = m; scene.add(g); return { g, label: null, k: 0 };
  }

  function sync(st, opts = {}) {
    cur = st;
    const seen = new Set();
    for (const t of Object.values(st.tiles)) {
      const fresh = !tiles[t.n]; const o = ensureTile(t); seen.add(String(t.n));
      setFace(o, t);
      const tx = wx(t.x), tz = wz(t.y);
      if (!fresh && (Math.abs(o.g.position.x - tx) > 1e-3 || Math.abs(o.g.position.z - tz) > 1e-3)) {
        const from = o.g.position.clone(); tween(0.6, (e) => { o.g.position.x = from.x + (tx - from.x) * e; o.g.position.z = from.z + (tz - from.z) * e; o.g.position.y = Math.sin(e * Math.PI) * 0.25; }, { ease: ease.inOut });
      } else if (fresh) o.g.position.set(tx, 0, tz);
      layoutPieces(o, t);
      // portal power pips
      if (o.prop && o.propKind === 'portal') { const k = E.litAround(st, t.n); o.prop.userData.core.material.opacity = 0.25 + k * 0.17; o.prop.userData.lit = k; }
    }
    for (const n of Object.keys(tiles)) if (!seen.has(n)) dropTile(n, opts.why && opts.why[n]);
    // pawns
    Object.entries(st.heroes).forEach(([p, h], i) => {
      let pw = pawns[p]; const role = E.ROLES[h.role];
      if (!pw || pw.userData.role !== h.role) { if (pw) scene.remove(pw); pw = pawns[p] = makePawn(role.color); pw.scale.setScalar(PAWN); pw.userData.role = h.role; scene.add(pw); pw.userData.placed = false; }
      const t = st.tiles[h.at]; if (!t) return;
      const together = Object.values(st.heroes).filter((x) => x.at === h.at).length > 1;
      const [sx, sz] = together ? PAWN_SLOTS[i] : [-0.2, 0.12];
      const target = new THREE.Vector3(wx(t.x) + sx, 0, wz(t.y) + sz);
      if (!pw.userData.placed) { pw.position.copy(target); pw.userData.placed = true; }
      else if (pw.position.distanceTo(target) > 0.01) { const from = pw.position.clone(); const far = from.distanceTo(target); tween(0.35 + Math.min(0.5, far * 0.12), (e) => { pw.position.lerpVectors(from, target, e); pw.position.y = Math.sin(e * Math.PI) * (0.25 + far * 0.15); }, { ease: ease.inOut, delay: opts.slideDelay || 0 }); }
      pw.userData.ring.visible = st.turn === p && !st.over;
    });
    // webs
    const live = new Set();
    for (const [k, v] of Object.entries(st.webs)) {
      const [a, b] = k.split('~').map(Number); const ta = st.tiles[a], tb = st.tiles[b]; if (!ta || !tb) continue; live.add(k);
      let w = webs[k]; const isNew = !w; if (!w) w = webs[k] = webMesh(k);
      w.g.position.set((wx(ta.x) + wx(tb.x)) / 2, 0, (wz(ta.y) + wz(tb.y)) / 2); w.g.rotation.y = ta.y === tb.y ? Math.PI / 2 : 0;
      const s = 0.7 + Math.min(v, 6) * 0.12; if (isNew) { w.g.scale.setScalar(0.01); tween(0.5, (e) => w.g.scale.setScalar(Math.max(0.01, e * s)), { ease: ease.back }); } else w.g.scale.setScalar(s);
      if (w.k !== v) { if (w.label) w.g.remove(w.label); w.label = null; if (v > 1) { w.label = labelSprite(String(v), '#ffffff', 0.26 / s); w.label.position.y = 0.48; w.g.add(w.label); } w.k = v; }
    }
    for (const k of Object.keys(webs)) if (!live.has(k)) { const w = webs[k]; delete webs[k]; tween(0.3, (e) => w.g.scale.setScalar(Math.max(0.01, (1 - e) * w.g.scale.x))).then(() => scene.remove(w.g)); puffAt(w.g.position, [0.9, 0.95, 1], 10); }
    fit();
  }
  function dropTile(n, why) {
    const o = tiles[n]; delete tiles[n]; if (!o) return;
    const p = o.g.position.clone();
    if (why === 'destruct' || why === 'boom') { explode(p); }
    else { for (let i = 0; i < 40; i++) dust.spawn(p.x + (Math.random() - 0.5), 0.05, p.z + (Math.random() - 0.5), (Math.random() - 0.5) * 0.6, 0.6 + Math.random(), (Math.random() - 0.5) * 0.6, 1.4, 0.25, 0.7, 0.35, 0.28, 0.2, 0.8, 1.2, 0.4); shake(0.5); }
    const rz = (Math.random() - 0.5) * 0.8;
    tween(1.2, (e) => { o.g.position.y = -e * e * 6; o.g.rotation.z = rz * e; o.g.rotation.x = rz * 0.7 * e; }, { ease: null }).then(() => scene.remove(o.g));
  }

  // ---------- camera fit ----------
  function fit(instant) {
    if (!cur) return;
    const ts = Object.values(cur.tiles); if (!ts.length) return;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const t of ts) { x0 = Math.min(x0, wx(t.x)); x1 = Math.max(x1, wx(t.x)); z0 = Math.min(z0, wz(t.y)); z1 = Math.max(z1, wz(t.y)); }
    const tilt = 0.58; // radians from straight down
    const w = x1 - x0 + 1.15, d = z1 - z0 + 1.15, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const H = innerHeight, W = innerWidth; const usable = Math.max(200, H - insets.top - insets.bottom); const usableW = Math.max(200, W - insets.right);
    const vf = THREE.MathUtils.degToRad(camera.fov) * (usable / H); const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * usableW / H);
    const dist = Math.max((d * Math.cos(tilt) + 0.6) / 2 / Math.tan(vf / 2), w / 2 / Math.tan(hf / 2)) + 0.6;
    rig.toLook.set(cx, 0, cz); rig.toPos.set(cx, Math.cos(tilt) * dist, cz + Math.sin(tilt) * dist);
    camera.setViewOffset(W, H, insets.right / 2, (insets.bottom - insets.top) / 2, W, H); camera.updateProjectionMatrix();
    if (instant) { rig.pos.copy(rig.toPos); rig.look.copy(rig.toLook); }
  }

  // ---------- picking ----------
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 14) { down = null; return; } down = null;
    const hit = pickAt(e.clientX, e.clientY); if (hit) onTap(hit);
  });
  function pickAt(x, y) {
    v2.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(v2, camera);
    const objs = [...ghosts.map((g) => g), ...Object.values(tiles).flatMap((o) => [o.face, o.box])];
    const h = ray.intersectObjects(objs, false)[0]; if (!h) return null;
    if (h.object.userData.ghost) return { ghost: h.object.userData.ghost };
    return { n: h.object.userData.n };
  }
  function screenOf(n) { const o = tiles[n]; if (!o) return null; const v = o.g.position.clone(); v.y += 0.2; v.project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }

  // ---------- highlights / ghosts / ping ----------
  function setHighlights(list, color = 0xffd23f) {
    for (const o of Object.values(tiles)) o.glow.material.opacity = 0;
    highlight.length = 0;
    for (const n of list) { const o = tiles[n]; if (!o) continue; o.glow.material.color.set(color); highlight.push(o); }
  }
  frames.push((dt, now) => { const a = 0.55 + 0.4 * Math.sin(now * 6); for (const o of highlight) o.glow.material.opacity = a; });
  function setGhosts(list) {
    for (const g of ghosts) scene.remove(g); ghosts.length = 0;
    for (const gh of list) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.96), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.35 })); m.position.set(wx(gh.x), -0.05, wz(gh.y)); m.userData.ghost = gh; scene.add(m); ghosts.push(m); }
  }
  frames.push((dt, now) => { for (const g of ghosts) g.material.opacity = 0.25 + 0.2 * Math.sin(now * 5); });
  function setPing(n, color) {
    if (ping) { scene.remove(ping); ping = null; } if (n == null || !tiles[n]) return;
    ping = new THREE.Group(); const c = part(G.cone, new THREE.MeshBasicMaterial({ color }), 0.1, 0.22, 0.1, 0, 0, 0); c.rotation.x = Math.PI; ping.add(c);
    ping.userData.n = n; scene.add(ping);
  }
  frames.push((dt, now) => {
    if (ping && tiles[ping.userData.n]) { const p = tiles[ping.userData.n].g.position; ping.position.set(p.x, 0.75 + Math.sin(now * 4) * 0.08, p.z); }
    for (const [p, pw] of Object.entries(pawns)) if (pw.userData.ring.visible) pw.userData.ring.material.opacity = 1, pw.userData.ring.scale.setScalar(1 + 0.12 * Math.sin(now * 5));
    for (const o of Object.values(tiles)) {
      if (o.prop && o.prop.userData.spin) o.prop.userData.spin.rotation.y += dt * 2;
      if (o.prop && o.propKind === 'portal') { o.prop.userData.ring.rotation.z += dt * (0.3 + (o.prop.userData.lit || 0) * 0.6); }
      for (const m of (o.piece.adults?.meshes || [])) { const b = m.userData.body; if (b) b.position.y = Math.sin(now * 3 + m.position.x * 20) * 0.015; }
    }
  });

  // ---------- juice ----------
  function shake(a) { trauma = Math.min(1, trauma + a); }
  function flash(color = '#ff2030', a = 0.45) { flashEl.style.background = color; flashEl.style.transition = 'none'; flashEl.style.opacity = a; requestAnimationFrame(() => { flashEl.style.transition = 'opacity .45s'; flashEl.style.opacity = 0; }); }
  function puffAt(p, rgb, n = 16) { for (let i = 0; i < n; i++) fx.spawn(p.x, 0.15, p.z, (Math.random() - 0.5) * 1.6, Math.random() * 1.6, (Math.random() - 0.5) * 1.6, 0.6, 0.12, 0.02, rgb[0], rgb[1], rgb[2], 1, 2, 1.5); }
  function explode(p) { flash('#ffb040', 0.5); shake(0.8); for (let i = 0; i < 70; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 3; fx.spawn(p.x, 0.2, p.z, Math.cos(a) * s, 1 + Math.random() * 3, Math.sin(a) * s, 0.8, 0.3, 0.05, 1, 0.5 + Math.random() * 0.4, 0.1, 1, 2, 3); } for (let i = 0; i < 30; i++) dust.spawn(p.x, 0.2, p.z, (Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2, 1.5, 0.3, 0.9, 0.2, 0.18, 0.15, 0.8, 1.5, -0.2); }
  function tilePos(n) { const o = tiles[n]; return o ? o.g.position.clone() : null; }
  function floatText(n, text, color) { const p = tilePos(n); if (!p) return; const s = labelSprite(text, color, 0.38); s.position.set(p.x - 0.2, 0.5, p.z + 0.1); scene.add(s); tween(1.1, (e) => { s.position.y = 0.5 + e * 0.7; s.material.opacity = 1 - e * e; }).then(() => scene.remove(s)); }
  function sting(p, n, k) {
    const pw = pawns[p]; const pos = pw ? pw.position.clone() : tilePos(n); if (!pos) return;
    shake(0.55); for (let i = 0; i < 36; i++) fx.spawn(pos.x, 0.3, pos.z, (Math.random() - 0.5) * 2.2, Math.random() * 2.2, (Math.random() - 0.5) * 2.2, 0.55, 0.16, 0.02, 1, 0.15, 0.2, 1, 2.5, 2);
    if (pw) { const base = pw.position.clone(); tween(0.4, (e, raw) => { pw.position.x = base.x + Math.sin(raw * 40) * 0.05 * (1 - raw); pw.scale.set(PAWN * (1 + 0.25 * (1 - raw)), PAWN * (1 - 0.2 * (1 - raw)), PAWN * (1 + 0.25 * (1 - raw))); }, { ease: null }); }
    // adults lunge at the pawn
    const o = tiles[n]; for (const m of (o?.piece.adults?.meshes || [])) { const b = m.position.clone(); tween(0.3, (e, raw) => { const s = Math.sin(raw * Math.PI); m.position.set(b.x + (-0.2 - b.x) * s * 0.4, b.y + s * 0.08, b.z + (0.12 - b.z) * s * 0.4); }, { ease: null }); }
    floatText(n, '-' + k, '#ff5a5a');
  }
  function webSpin(a, b) {
    const pa = tilePos(a), pb = tilePos(b); if (!pa || !pb) return; const m = pa.clone().add(pb).multiplyScalar(0.5);
    for (let i = 0; i < 24; i++) { const t = Math.random(); fx.spawn(pa.x + (m.x - pa.x) * t, 0.25 + Math.random() * 0.2, pa.z + (m.z - pa.z) * t, (Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4, 0.8, 0.06, 0.02, 0.95, 0.97, 1, 0.9, 1, 0); }
  }
  function crawl(from, to, a, h) {
    const pa = tilePos(from), pb = tilePos(to); if (!pa || !pb) return;
    const list = [...Array(Math.min(a, 2))].map(makeAdult).concat([...Array(Math.min(h, 2))].map(makeHatch)); list.forEach((m) => m.scale.setScalar(PIECE));
    list.forEach((m, i) => { scene.add(m); const off = (i - list.length / 2) * 0.12; tween(0.55, (e) => { m.position.set(pa.x + (pb.x - pa.x) * e + off, Math.sin(e * Math.PI) * 0.12, pa.z + (pb.z - pa.z) * e + off * 0.5); m.lookAt(pb.x, 0, pb.z); }, { ease: ease.inOut }).then(() => scene.remove(m)); });
  }
  function zap(n) {
    const p = tilePos(n); if (!p) return; flash('#40e8ff', 0.35); shake(0.3);
    const pts = []; for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector3(p.x - 0.24 + (Math.random() - 0.5) * 0.25, 0.33 + i * 0.12, p.z - 0.22 + (Math.random() - 0.5) * 0.25));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xaaf6ff })); scene.add(line);
    puffAt(p, [0.4, 0.9, 1], 30); setTimeout(() => scene.remove(line), 350);
  }
  function portalWin(n) {
    const p = tilePos(n); if (!p) return;
    const beams = [];
    for (let s = 0; s < 4; s++) { const nb = E.neighbor(cur, n, s); const q = nb && tilePos(nb.n); if (!q) continue;
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(q.x - 0.24, 0.25, q.z - 0.22), new THREE.Vector3(p.x - 0.24, 0.25, p.z - 0.22)]);
      const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xff8ae0 })); scene.add(l); beams.push(l); }
    const o = tiles[n]; const core = o?.prop?.userData.core;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 8, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xc9a8ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); pillar.position.set(p.x, 4, p.z); scene.add(pillar);
    tween(2.4, (e) => { if (core) core.material.opacity = 0.4 + e * 0.6; pillar.material.opacity = e * 0.55; if (o?.prop) o.prop.userData.ring.rotation.z += e * 0.5; for (let i = 0; i < 4; i++) fx.spawn(p.x + (Math.random() - 0.5) * 0.8, Math.random() * 0.4, p.z + (Math.random() - 0.5) * 0.8, 0, 2 + Math.random() * 3, 0, 1.2, 0.12, 0.02, 0.9, 0.7, 1, 1, 0, -1); }, { ease: null })
      .then(() => { flash('#ffffff', 0.85); shake(0.6); for (const pw of Object.values(pawns)) { const b = pw.position.clone(); tween(1.2, (e) => { pw.position.y = b.y + e * 3; pw.scale.setScalar(Math.max(0.01, PAWN * (1 - e))); }); } beams.forEach((l) => scene.remove(l)); });
  }
  function flip(n) { const o = tiles[n]; if (!o) return; tween(0.5, (e, raw) => { o.top.scale.y = 1; o.top.rotation.x = Math.sin(raw * Math.PI) * 0.6; o.g.position.y = Math.sin(raw * Math.PI) * 0.35; }, { ease: null }); puffAt(o.g.position, [1, 0.9, 0.5], 18); }

  return {
    sync, setHighlights, setGhosts, setPing, screenOf, tilePos, fit, setInsets(t, b, r = 0) { insets = { top: t, bottom: b, right: r }; fit(); },
    fx: { sting, webSpin, crawl, zap, portalWin, flip, explode, puffAt, floatText, shake, flash }, wait, resize,
    get pawns() { return pawns; },
  };
}
