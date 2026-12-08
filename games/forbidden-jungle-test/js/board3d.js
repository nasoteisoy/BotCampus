// Forbidden Jungle (fan version) — three.js board. Chunky tiles, props and creatures built from simple parts.
// sync(state) puts everything where the state says; play(events) adds the juice on top.
import * as THREE from '../shared/three.module.min.js';
import { Particles } from '../shared/particles.js';
import { icon } from '../shared/icons.js';
import * as E from './engine.js';

const S = 1.12;                 // grid pitch (tile 1.0 + gap)
const SC = { adults: 2.15, hatch: 2.7, eggs: 3.1 }, PAWN = 1.7; // creature / pawn scale: adults a bit bigger so they read on the dark jungle
let ANISO = 4;
const TH = 0.22;                // tile thickness
export const SYM_COLORS = ['#eef3f6', '#ff9a2e', '#c77dff', '#2fd2c2']; // white square, orange circle, violet star, teal triangle (never red/green/gold/blue: those colours have fixed meanings)
export const COL = { me: 0x4aa3ff, meCss: '#4aa3ff', other: 0xb48cff, otherCss: '#b48cff', gold: 0xffd23f, goldCss: '#ffd23f', danger: 0xff4a4a };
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
// Tile colours follow the colour rules: gold = gems + skygate (the goal), red-brown = den (danger), no green/blue (good / you).
const TYPE_BG = { config: ['#3d6f74', '#16333a'], compel: ['#5b2f86', '#25123b'], destruct: ['#5d6169', '#22262b'], portal: ['#d1a233', '#503a0e'],
  workshop: ['#2c6a6a', '#103030'], electrifier: ['#1f6c7a', '#0b2a33'], nest: ['#8a3a34', '#33100e'], tunnel: ['#7a5a3a', '#2e2012'], crystal: ['#c8922a', '#46300a'],
  broken: ['#5a5148', '#231e19'], landing: ['#7a7866', '#2b2a22'] };
export function tileKind(d) { return d.landing ? 'landing' : d.crystal === 'lit' ? 'crystal' : d.crystal === 'broken' ? 'broken' : d.machine || (d.workshop ? 'workshop' : d.electrifier ? 'electrifier' : d.nest ? 'nest' : 'tunnel'); }
export const KIND_ICON = { config: 'slide', compel: 'magnet', destruct: 'bomb', portal: 'portal', workshop: 'wrench', electrifier: 'zap', nest: 'nest', tunnel: 'tunnel', crystal: 'crystal', broken: 'crystalx', landing: 'rocket' };
export const KIND_SHORT = { config: 'SLIDER', compel: 'HERDER', destruct: 'BLASTER', portal: 'SKYGATE', workshop: 'GEAR SHED', electrifier: 'ZAPPER', nest: 'DEN', tunnel: 'BURROW', crystal: 'GLOW GEM', broken: 'DEAD GEM', landing: 'CRASH SITE' };

function tileTexture(n, exp) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.scale(2, 2); // drawn at 256 units, stored at 512 so it stays sharp
  const d = E.DEF[n]; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = ANISO;
  const R = srand(n * 7 + (exp ? 3 : 0));
  if (!exp) {
    const gr = g.createRadialGradient(128, 128, 20, 128, 128, 180); gr.addColorStop(0, '#2c5a3c'); gr.addColorStop(1, '#0d2418'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 34; i++) { // leaves
      const x = R() * 256, y = R() * 256, a = R() * Math.PI * 2, L = 30 + R() * 40;
      g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `hsl(${100 + R() * 45},${40 + R() * 25}%,${22 + R() * 20}%)`;
      g.beginPath(); g.ellipse(0, 0, L, L * 0.28, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(220,255,180,.18)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); g.restore();
    }
    if (d.crystal) { const gl = g.createRadialGradient(128, 128, 4, 128, 128, 90); gl.addColorStop(0, 'rgba(255,214,90,.95)'); gl.addColorStop(0.5, 'rgba(240,170,40,.45)'); gl.addColorStop(1, 'rgba(240,170,40,0)'); g.fillStyle = gl; g.fillRect(0, 0, 256, 256); }
    if (d.landing) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 228, 256, 24); g.fillStyle = '#ffe9a8'; g.font = '800 16px system-ui'; g.textAlign = 'center'; g.fillText('CRASH SITE', 128, 245); }
  } else {
    const kind = tileKind(d); const [c1, c2] = TYPE_BG[kind];
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 26; i++) { const x = R() * 256, y = R() * 256; g.fillStyle = `rgba(255,255,255,${0.03 + R() * 0.05})`; g.beginPath(); g.ellipse(x, y, 18 + R() * 30, 6 + R() * 8, R() * 3, 0, Math.PI * 2); g.fill(); }
    if (kind === 'landing') { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 228, 256, 24); g.fillStyle = '#ffe9a8'; g.font = '800 16px system-ui'; g.textAlign = 'center'; g.fillText(KIND_SHORT[kind], 128, 245); }
    else { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 8, 256, 40); g.fillStyle = '#fff3c4'; g.font = '800 22px system-ui'; g.textAlign = 'center'; g.fillText(KIND_SHORT[kind], 128, 36); }
    g.font = '900 26px system-ui'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText(String(n), 14, 186);
    const badges = []; if (d.nest && kind !== 'nest') badges.push('nest'); if (d.tunnel && kind !== 'tunnel') badges.push('tunnel');
    Promise.all([iconImg(KIND_ICON[kind], '#fff6d0'), ...badges.map((b) => iconImg(b, '#f1f6f0')), iconImg('gear', '#ffffff')]).then(([big, ...rest]) => {
      const gearImg = rest.pop();
      if (big) { g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.arc(128, 104, 74, 0, 7); g.fill(); g.globalAlpha = 0.95; g.drawImage(big, 66, 42, 124, 124); g.globalAlpha = 1; }
      rest.forEach((im, i) => { if (!im) return; g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(40 + i * 52, 40, 24, 0, 7); g.fill(); g.drawImage(im, 22 + i * 52, 22, 36, 36); });
      for (let i = 0; i < d.gear; i++) if (gearImg) g.drawImage(gearImg, 210 - i * 38, 156, 34, 34);
      drawEdges(); tex.needsUpdate = true;
    });
  }
  function drawEdges() {
    const face = E.FACES[n][exp ? 1 : 0];
    const pos = [[128, 14], [242, 128], [128, 242], [14, 128]];
    for (let s = 0; s < 4; s++) { const [x, y] = pos[s]; const ox = s % 2 === 0 ? 14 : 0, oy = s % 2 === 1 ? 14 : 0; drawSymbol(g, face[s], x - ox, y - oy, 8); drawSymbol(g, face[s], x + ox, y + oy, 8); }
    g.strokeStyle = 'rgba(255,240,200,.55)'; g.lineWidth = 5; g.strokeRect(2.5, 2.5, 251, 251); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2; g.strokeRect(6.5, 6.5, 243, 243);
  }
  drawEdges(); tex.needsUpdate = true;
  return tex;
}

function webTexture() { // bright silver strands over a dark outline, so the web reads on any leaf
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round';
  const C = 128, R = 118;
  const strands = () => {
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; g.beginPath(); g.moveTo(C, C); g.lineTo(C + Math.cos(a) * R, C + Math.sin(a) * R); g.stroke(); }
    for (let r = 24; r <= R; r += 24) { g.beginPath(); for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; const mid = (i + 0.5) / 8 * Math.PI * 2 + 0.2; if (i) { g.quadraticCurveTo(C + Math.cos(mid) * r * 0.86, C + Math.sin(mid) * r * 0.86, C + Math.cos(a) * r, C + Math.sin(a) * r); } else g.moveTo(C + Math.cos(a) * r, C + Math.sin(a) * r); } g.stroke(); }
  };
  g.strokeStyle = 'rgba(8,10,28,.95)'; g.lineWidth = 13; strands();            // dark outline
  g.shadowColor = 'rgba(255,255,255,.9)'; g.shadowBlur = 8;
  g.strokeStyle = '#f4f8ff'; g.lineWidth = 6; strands();                        // bright silver strand
  g.shadowBlur = 0; g.fillStyle = '#ffffff'; for (let r = 24; r <= R; r += 24) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; g.beginPath(); g.arc(C + Math.cos(a) * r, C + Math.sin(a) * r, 5, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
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

export function pillSprite(text, color = '#ffffff', size = 0.5) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = 'rgba(10,8,4,.85)'; g.beginPath(); g.roundRect(8, 16, 240, 96, 48); g.fill(); g.strokeStyle = color; g.lineWidth = 6; g.stroke();
  let f = 72; g.font = `900 ${f}px system-ui, sans-serif`; while (g.measureText(text).width > 206 && f > 30) { f -= 4; g.font = `900 ${f}px system-ui, sans-serif`; }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, 128, 68);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })); sp.scale.set(size, size / 2, 1); sp.renderOrder = 10; return sp;
}

// ---------- parts ----------
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...o });
const mats = {
  egg: M(0xff7a2a, { roughness: 0.35, emissive: 0x6a2208, emissiveIntensity: 0.45 }), eggBand: M(0x7a2a10),
  hatch: M(0x3eefd0, { roughness: 0.4, emissive: 0x0a6a5a, emissiveIntensity: 0.5 }), hatchDark: M(0x167a6e),
  adult: M(0xb08cff, { roughness: 0.32, emissive: 0x4a28a8, emissiveIntensity: 0.7 }), adultLeg: M(0x6a4ad0, { roughness: 0.4, emissive: 0x2a1860, emissiveIntensity: 0.35 }),
  eye: M(0xff5040, { emissive: 0xff2010, emissiveIntensity: 1.6 }),
  bugDisc: new THREE.MeshBasicMaterial({ color: 0x140404, transparent: true, opacity: 0.72, depthWrite: false }),
  bugRing: new THREE.MeshBasicMaterial({ color: COL.danger, transparent: true, opacity: 0.95, depthWrite: false }),
  bugShell: new THREE.MeshBasicMaterial({ color: 0xff4a4a, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.BackSide }),
  gold: M(0xd9a441, { metalness: 0.7, roughness: 0.35 }), steel: M(0x8a96a3, { metalness: 0.6, roughness: 0.4 }), dark: M(0x262a30),
  red: M(0xff3030, { emissive: 0x801010, emissiveIntensity: 0.8 }), cyan: M(0x40e8ff, { emissive: 0x20a0c0, emissiveIntensity: 1.2 }),
  lit: M(0xffc93a, { emissive: 0xc27a00, emissiveIntensity: 1.1, roughness: 0.2, transparent: true, opacity: 0.92 }),
  hidden: M(0xe6cf8f, { emissive: 0x8a6a1a, emissiveIntensity: 0.6, roughness: 0.3, transparent: true, opacity: 0.85 }),
  broken: M(0x9aa0a8, { roughness: 0.5 }), side: M(0x3a2a1a, { roughness: 0.9 }), sideDark: M(0x23180e, { roughness: 0.95 }),
  portalCore: new THREE.MeshBasicMaterial({ color: 0xffcf40, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
};
const G = { sphere: new THREE.SphereGeometry(1, 16, 12), cyl: new THREE.CylinderGeometry(1, 1, 1, 12), box: new THREE.BoxGeometry(1, 1, 1), oct: new THREE.OctahedronGeometry(1, 0), cone: new THREE.ConeGeometry(1, 1, 12) };
function part(geo, mat, sx, sy, sz, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); return m; }

function bugMark(r) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 22), mats.bugDisc); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.018; g.add(disc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.9, Math.max(0.012, r * 0.1), 8, 28), mats.bugRing); ring.rotation.x = Math.PI / 2; ring.position.y = 0.03; g.add(ring);
  g.userData.ring = ring; return g;
}
function bugHit(g, kind, r, y) {
  const h = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ visible: false }));
  h.scale.setScalar(r); h.position.y = y; h.userData.kind = 'bug'; h.userData.bug = kind; g.add(h); g.userData.hit = h; if (g.children[0]?.userData?.ring) g.userData.ring = g.children[0].userData.ring; return g;
}
export function makeEgg() {
  const g = new THREE.Group(); g.add(bugMark(0.085));
  g.add(part(G.sphere, mats.egg, 0.055, 0.075, 0.055, 0, 0.075, 0));
  const b = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 6, 16), mats.eggBand); b.rotation.x = Math.PI / 2; b.position.y = 0.085; g.add(b);
  return bugHit(g, 'eggs', 0.11, 0.08);
}
export function makeHatch() {
  const g = new THREE.Group(); g.add(bugMark(0.11));
  g.add(part(G.sphere, mats.hatch, 0.08, 0.05, 0.065, 0, 0.06, 0)); g.add(part(G.sphere, mats.hatchDark, 0.04, 0.035, 0.04, 0, 0.07, 0.06));
  for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1, k = i % 3; const l = part(G.cyl, mats.hatchDark, 0.01, 0.07, 0.01, s * 0.07, 0.03, -0.03 + k * 0.035); l.rotation.z = s * 1.0; g.add(l); }
  g.add(part(G.sphere, mats.eye, 0.012, 0.012, 0.012, -0.015, 0.085, 0.09)); g.add(part(G.sphere, mats.eye, 0.012, 0.012, 0.012, 0.015, 0.085, 0.09));
  return bugHit(g, 'hatch', 0.14, 0.08);
}
export function makeAdult() {
  const g = new THREE.Group(); g.add(bugMark(0.17)); const body = new THREE.Group(); g.add(body);
  body.add(part(G.sphere, mats.adult, 0.06, 0.07, 0.06, 0, 0.27, 0)); body.add(part(G.sphere, mats.adult, 0.075, 0.06, 0.09, 0, 0.2, -0.02));
  // a faint red shell so the body pops against dark leaves (red = danger)
  body.add(part(G.sphere, mats.bugShell, 0.078, 0.088, 0.078, 0, 0.27, 0)); body.add(part(G.sphere, mats.bugShell, 0.095, 0.078, 0.112, 0, 0.2, -0.02));
  body.add(part(G.sphere, mats.eye, 0.014, 0.014, 0.014, -0.022, 0.29, 0.052)); body.add(part(G.sphere, mats.eye, 0.014, 0.014, 0.014, 0.022, 0.29, 0.052));
  for (let i = 0; i < 6; i++) { // long dangling legs
    const a = (i / 6) * Math.PI * 2 + 0.3; const leg = new THREE.Group(); leg.position.set(Math.cos(a) * 0.05, 0.19, Math.sin(a) * 0.05); leg.rotation.y = -a;
    const up = part(G.cyl, mats.adultLeg, 0.011, 0.12, 0.011, 0.05, 0.02, 0); up.rotation.z = -1.0; leg.add(up);
    const dn = part(G.cyl, mats.adultLeg, 0.009, 0.16, 0.009, 0.11, -0.08, 0); dn.rotation.z = 0.25; leg.add(dn); body.add(leg);
  }
  g.userData.body = body; return bugHit(g, 'adults', 0.22, 0.18);
}
function makePawn(color) {
  const g = new THREE.Group(); const m = M(new THREE.Color(color), { roughness: 0.35, metalness: 0.1 });
  const prof = [[0, 0], [0.11, 0], [0.12, 0.03], [0.07, 0.06], [0.05, 0.18], [0.07, 0.21], [0.04, 0.23], [0, 0.23]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 20), m)); g.add(part(G.sphere, m, 0.075, 0.075, 0.075, 0, 0.29, 0));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.012, 6, 24), new THREE.MeshBasicMaterial({ color: COL.me })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; ring.visible = false; g.add(ring); g.userData.ring = ring; g.userData.mat = m;
  const hit = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ visible: false })); hit.scale.set(0.2, 0.28, 0.2); hit.position.y = 0.2; hit.userData.kind = 'hero'; g.add(hit); g.userData.hit = hit;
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
export function createBoard(canvas, { onTap, onHold }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2.5)); ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy()); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b1a12); scene.fog = new THREE.Fog(0x0b1a12, 14, 30);
  scene.add(new THREE.HemisphereLight(0xcfffe0, 0x1a2a10, 1.3));
  const sun = new THREE.DirectionalLight(0xfff2d0, 2.2); sun.position.set(4, 10, 6); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x9a7bff, 0.8); rim.position.set(-6, 4, -8); scene.add(rim);
  // jungle floor + a ring of chunky plants around the station
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), M(0x0f2a18, { roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.3; scene.add(floor);
  const plants = []; const R = srand(5); const leafM = [M(0x1f5a2a), M(0x2d7a32), M(0x3f8a2a), M(0x174a26)];
  for (let i = 0; i < 70; i++) { const a = R() * Math.PI * 2, r = 6.2 + R() * 6; const p = new THREE.Group(); p.position.set(Math.cos(a) * r, -0.3, Math.sin(a) * r);
    for (let k = 0; k < 5; k++) { const lf = part(G.sphere, leafM[(i + k) % 4], 0.12 + R() * 0.2, 0.03, 0.5 + R() * 0.5, 0, 0.2 + R() * 0.6, 0); lf.rotation.set(0.6 + R() * 0.6, k * 1.3 + R(), 0); lf.position.x = Math.sin(k * 1.3) * 0.3; lf.position.z = Math.cos(k * 1.3) * 0.3; p.add(lf); }
    scene.add(p); plants.push(p); }
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  const fx = new Particles(scene, 1600, true, 1.4), dust = new Particles(scene, 800, false, 1.2);
  const flashEl = document.createElement('div'); flashEl.className = 'flash'; document.body.appendChild(flashEl);
  const tweens = []; const frames = []; let trauma = 0, stopT = 0;
  const hitStop = (s) => { stopT = Math.max(stopT, s); }; // a few frames of near-freeze on a big hit: makes it land
  const rig = { pos: new THREE.Vector3(0, 12, 8), look: new THREE.Vector3(), toPos: new THREE.Vector3(0, 12, 8), toLook: new THREE.Vector3() };
  let insets = { top: 120, bottom: 240, right: 0 };
  function tween(dur, fn, o = {}) { return new Promise((res) => tweens.push({ t: 0, dur, fn, delay: o.delay || 0, ease: o.ease === undefined ? ease.out : o.ease, done: res })); }
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; fit(true); }
  addEventListener('resize', resize);
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const real = Math.min(clock.getDelta(), 0.1), now = clock.elapsedTime; let dt = real;
    if (stopT > 0) { stopT -= real; dt = real * 0.06; }
    for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; tw.t += dt; if (tw.t < tw.delay) continue; const k = Math.min(1, (tw.t - tw.delay) / tw.dur); tw.fn(tw.ease ? tw.ease(k) : k, k); if (k >= 1) { tweens.splice(i, 1); tw.done(); } }
    frames.forEach((f) => f(dt, now));
    const a = 1 - Math.exp(-4 * dt); rig.pos.lerp(rig.toPos, a); rig.look.lerp(rig.toLook, a);
    camera.position.copy(rig.pos); trauma = Math.max(0, trauma - real * 1.6);
    if (trauma > 0) { const s = trauma * trauma * 0.25; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; }
    for (const pl of plants) pl.visible = pl.position.distanceToSquared(camera.position) > 81; // never let a leaf fill the lens when zoomed in
    camera.lookAt(rig.look); camera.updateMatrixWorld(); applyFit(); declutter();
    fx.update(dt); dust.update(dt); renderer.render(scene, camera);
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
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.06), new THREE.MeshBasicMaterial({ map: ringTex, color: COL.me, transparent: true, opacity: 0, depthWrite: false })); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.01; g.add(glow);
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
    if (d.landing) { if (o.siteTag) o.content.remove(o.siteTag); const tag = pillSprite('Crash Site', '#ffe9a8', 0.42); tag.position.set(0, 0.10, 0.78); tag.userData.base = tag.position.clone(); tag.userData.kind = 'site'; o.content.add(tag); o.siteTag = tag; }
  }
  // creature/pawn layout inside a tile: one big figure per kind (+ up to 2 behind it) and a number badge when there are more
  const SLOTS = { adults: [[0.2, -0.2], [0.35, -0.04], [0.02, -0.32]], hatch: [[0.27, 0.2], [0.1, 0.3], [0.4, 0.36]], eggs: [[-0.02, 0.3], [-0.16, 0.39], [0.12, 0.4]] };
  const BADGE_Y = { adults: 0.7, hatch: 0.5, eggs: 0.46 }, BADGE_COL = { adults: '#ffd0d0', hatch: '#b8fff2', eggs: '#ffd9b8' };
  const PAWN_SLOTS = [[-0.26, 0.3], [0.26, 0.3]]; // two heroes on one tile stand side by side
  const makers = { adults: makeAdult, hatch: makeHatch, eggs: makeEgg };
  function layoutPieces(o, t) {
    for (const k of ['adults', 'hatch', 'eggs']) {
      const P = o.piece[k] || (o.piece[k] = { meshes: [], label: null, n: 0 });
      const want = Math.min(t[k], 3);
      while (P.meshes.length < want) { const i = P.meshes.length; const m = makers[k](); const [x, z] = SLOTS[k][i]; m.position.set(x, 0, z); m.rotation.y = Math.random() * 6; m.scale.setScalar(0.01); m.userData.slot = [x, z]; m.userData.bugKind = k; if (m.userData.hit) { m.userData.hit.userData.n = t.n; m.userData.hit.userData.bug = k; } o.content.add(m); P.meshes.push(m); const sc = SC[k] * (i ? 0.82 : 1); tween(0.4, (e) => m.scale.setScalar(Math.max(0.01, e * sc)), { ease: ease.back, delay: i * 0.05 }); }
      while (P.meshes.length > want) o.content.remove(P.meshes.pop());
      if (t[k] !== P.n) { // count changed: tiny pop on the lead figure
        if (P.meshes[0] && P.n) { const m = P.meshes[0], b = SC[k]; tween(0.3, (e, raw) => m.scale.setScalar(b * (1 + 0.25 * Math.sin(raw * Math.PI)))); }
        P.n = t[k];
      }
      if (P.label) { o.content.remove(P.label); P.label = null; }
      if (t[k] > 1) { const [x, z] = SLOTS[k][0]; P.label = labelSprite(String(t[k]), BADGE_COL[k], 0.2); P.label.position.set(x, 0.16, z); P.label.userData.base = P.label.position.clone(); P.label.userData.kind = 'bug'; o.content.add(P.label); }
    }
  }
  // a web is a round sheet that always faces the player (a flat wall between side-by-side tiles would be seen edge-on), with a red danger ring and a "Web" tag
  function webMesh(k) {
    const g = new THREE.Group(); const face = new THREE.Group(); face.position.y = 0.32; g.add(face);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.60, 0.60), new THREE.MeshBasicMaterial({ map: webTex, transparent: true, side: THREE.DoubleSide, depthWrite: false })); m.renderOrder = 4; face.add(m);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.016, 8, 40), new THREE.MeshBasicMaterial({ color: COL.danger, transparent: true, opacity: 0.95, depthWrite: false })); ring.renderOrder = 5; face.add(ring);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.32, 32), new THREE.MeshBasicMaterial({ color: COL.danger, transparent: true, opacity: 0.16, depthWrite: false })); glow.position.z = -0.01; glow.renderOrder = 3; face.add(glow);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.userData.web = k; face.add(hit);
    const tag = pillSprite('Web', '#ff7a7a', 0.20); tag.position.set(0, 0.40, 0); tag.userData.base = tag.position.clone(); tag.userData.kind = 'web'; face.add(tag); // tucked on the top edge of the ring
    scene.add(g); return { g, face, m, ring, glow, hit, tag, label: null, k: 0, key: k, ph: Math.random() * 6 };
  }
  const webImage = () => { try { return webTex.image.toDataURL('image/png'); } catch (e) { return null; } };
  frames.push((dt, now) => { // face the camera, pulse the ring and shimmer the strands
    for (const w of Object.values(webs)) {
      w.face.quaternion.copy(camera.quaternion);
      const t = Math.sin(now * 3.1 + w.ph); w.ring.material.opacity = 0.72 + 0.28 * t; w.ring.scale.setScalar(1 + 0.035 * t); w.glow.material.opacity = 0.14 + 0.08 * t; w.m.material.opacity = 0.9 + 0.1 * Math.sin(now * 5.3 + w.ph);
    }
  });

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
      if (o.prop && o.propKind === 'portal') {
        const k = E.litAround(st, t.n); o.prop.userData.core.material.opacity = 0.25 + k * 0.17; const was = o.prop.userData.lit; o.prop.userData.lit = k;
        if (!o.pip || o.pip.k !== k) { if (o.pip) o.content.remove(o.pip.s); const s = pillSprite(k + '/4', k === 4 ? '#fff0a0' : '#ffd23f', 0.5); s.position.set(-0.24, 0.62, -0.22); o.content.add(s); o.pip = { s, k }; if (was !== undefined && k > was) gemToPortal(t.n, k); }
      }
    }
    for (const n of Object.keys(tiles)) if (!seen.has(n)) dropTile(n, opts.why && opts.why[n]);
    // pawns
    Object.entries(st.heroes).forEach(([p, h], i) => {
      let pw = pawns[p]; const role = E.ROLES[h.role];
      if (!pw || pw.userData.role !== h.role) { if (pw) scene.remove(pw); pw = pawns[p] = makePawn(heroCol[p] || COL.meCss); pw.scale.setScalar(PAWN); pw.userData.role = h.role; pw.userData.hero = p; if (pw.userData.hit) pw.userData.hit.userData.hero = p; scene.add(pw); pw.userData.placed = false; pw.userData.tagText = null; }
      const together = Object.values(st.heroes).filter((x) => x.at === h.at).length > 1;
      paintPawn(p, role.label, together);
      const t = st.tiles[h.at]; if (!t) return;
      const [sx, sz] = together ? PAWN_SLOTS[i] : [-0.2, 0.12];
      const target = new THREE.Vector3(wx(t.x) + sx, 0, wz(t.y) + sz);
      if (!pw.userData.placed) { pw.position.copy(target); pw.userData.placed = true; pw.userData.turnSeen = st.turn; if (opts.intro) dropIn(pw, i); }
      else if (!pw.userData.dropping && pw.position.distanceTo(target) > 0.01) {
        const from = pw.position.clone(); const far = from.distanceTo(target);
        tween(0.38 + Math.min(0.5, far * 0.12), (e, raw) => {
          pw.position.lerpVectors(from, target, e); pw.position.y = Math.sin(e * Math.PI) * (0.3 + far * 0.15);
          let sy = 1 + 0.22 * Math.sin(raw * Math.PI); if (raw > 0.86) sy = 1 - 0.32 * Math.sin((raw - 0.86) / 0.14 * Math.PI); // stretch in the air, squash on landing
          const sxz = 1 / Math.sqrt(sy); pw.scale.set(PAWN * sxz, PAWN * sy, PAWN * sxz);
        }, { ease: null, delay: opts.slideDelay || 0 }).then(() => { pw.scale.setScalar(PAWN); puffAt(pw.position, [0.8, 0.9, 0.6], 8); });
      }
      pw.userData.ring.visible = st.turn === p && !st.over;
    });
    fanBugs(st);
    // webs
    const live = new Set();
    for (const [k, v] of Object.entries(st.webs)) {
      const [a, b] = k.split('~').map(Number); const ta = st.tiles[a], tb = st.tiles[b]; if (!ta || !tb) continue; live.add(k);
      let w = webs[k]; const isNew = !w; if (!w) w = webs[k] = webMesh(k);
      w.g.position.set((wx(ta.x) + wx(tb.x)) / 2, 0, (wz(ta.y) + wz(tb.y)) / 2);
      const s = 1; if (isNew) { w.g.scale.setScalar(0.01); tween(0.5, (e) => w.g.scale.setScalar(Math.max(0.01, e * s)), { ease: ease.back }); } else w.g.scale.setScalar(s);
      if (w.k !== v) { // one badge per web: the count goes inside the "Web" pill
        if (w.label) { w.face.remove(w.label); w.label = null; }
        if (w.tag) { w.face.remove(w.tag); w.tag.material.map.dispose(); w.tag.material.dispose(); }
        w.tag = pillSprite(v > 1 ? 'Web ' + v : 'Web', '#ff7a7a', 0.20); w.tag.position.set(0, 0.40, 0); w.tag.userData.base = w.tag.position.clone(); w.tag.userData.kind = 'web'; w.face.add(w.tag);
        w.k = v; }
    }
    for (const k of Object.keys(webs)) if (!live.has(k)) { const w = webs[k]; delete webs[k]; tween(0.3, (e) => w.g.scale.setScalar(Math.max(0.01, (1 - e) * w.g.scale.x))).then(() => scene.remove(w.g)); puffAt(w.g.position, [0.9, 0.95, 1], 10); }
    fit();
  }
  const RING_R = { adults: 0.17, hatch: 0.11, eggs: 0.085 };
  // fixed slots for objects sharing a tile: pawns front-left/front-right, bugs along the back and sides, kept off any web edge
  const BUG_SPOTS = [[-0.34, -0.24], [0.34, -0.24], [-0.42, 0.34], [0.42, 0.34], [-0.12, -0.26], [0.12, -0.26], [0, -0.26]];
  function webSides(st, n) {
    const t = st.tiles[n]; const out = [];
    for (const k of Object.keys(st.webs || {})) {
      const [a, b] = k.split('~').map(Number); if (a !== n && b !== n) continue;
      const o = st.tiles[a === n ? b : a]; if (!o) continue;
      out.push([Math.sign(o.x - t.x), Math.sign(o.y - t.y)]);
    }
    return out;
  }
  function fanBugs(st) {
    for (const pw of Object.values(pawns)) pw.userData.fit = 1;
    for (const t of Object.values(st.tiles)) {
      const o = tiles[t.n]; if (!o) continue;
      const bugs = [];
      for (const k of ['adults', 'hatch', 'eggs']) for (const [i, m] of (o.piece[k]?.meshes || []).entries()) bugs.push({ m, k, i, base: SC[k] * (i ? 0.82 : 1) });
      if (!bugs.length) continue;
      const pawnsHere = Object.values(st.heroes).filter((h) => h.at === t.n).length;
      const crowd = bugs.length + pawnsHere;
      const fit = crowd > 3 ? (crowd >= 6 ? 0.55 : 0.65) : 1;
      const pfit = crowd > 3 ? (crowd >= 6 ? 0.72 : 0.82) : 1;
      for (const [p, pw] of Object.entries(pawns)) if (cur?.heroes[p]?.at === t.n) pw.userData.fit = pfit;
      for (const b of bugs) b.m.userData.fit = fit;
      if (crowd < 2) { for (const b of bugs) { const [x, z] = b.m.userData.slot; b.m.position.x = x; b.m.position.z = z; } continue; }
      const sides = webSides(st, t.n);
      const pawnSpots = (pawnsHere > 1 ? PAWN_SLOTS : [[-0.2, 0.12]]).map(([x, z]) => [x, z - 0.3]); // pawn heads lean back on screen, so compare against the head, not the feet
      // stable slot order (back-left, back-right, left, right, ...); only skip a slot that sits on a web edge of this tile
      const onWeb = (s) => sides.some(([dx, dz]) => Math.hypot(s[0] - dx * 0.56, s[1] - dz * 0.56) < 0.36);
      const spots = BUG_SPOTS.filter((s) => !onWeb(s)).concat(BUG_SPOTS.filter(onWeb));
      bugs.forEach((b, n) => { const [x, z] = spots[n % spots.length]; b.m.position.x = x; b.m.position.z = z; });
      for (const k of ['adults', 'hatch', 'eggs']) { const P = o.piece[k]; if (P?.label && P.meshes[0]) { P.label.position.x = P.meshes[0].position.x; P.label.position.z = P.meshes[0].position.z; P.label.userData.base = P.label.position.clone(); } }
    }
  }
  function applyFit() {
    for (const pw of Object.values(pawns)) {
      const want = PAWN * (pw.userData.fit || 1);
      if (!pw.userData.dropping && pw.scale.x > PAWN * 0.5 && Math.abs(pw.scale.x - want) > 0.005) pw.scale.setScalar(want);
      // the name tag is a child of the pawn: undo the pawn's crowd shrink so the tag keeps its size and its spot beside the pawn
      const tg = pw.userData.tag;
      if (tg && tg.userData.base) { const f = pw.scale.x / PAWN || 1; const nat = tg.userData.natTag || (tg.userData.natTag = tg.scale.clone()); tg.scale.set(nat.x / f, nat.y / f, 1); tg.userData.base.copy(tg.userData.base0 || (tg.userData.base0 = tg.userData.base.clone())).multiplyScalar(1 / f); }
    }
    for (const o of Object.values(tiles)) for (const k of ['adults', 'hatch', 'eggs']) for (const [i, m] of (o.piece[k]?.meshes || []).entries()) {
      if (m.userData.fit === undefined || m.scale.x < 0.05) continue;
      const want = SC[k] * (i ? 0.82 : 1) * m.userData.fit;
      if (Math.abs(m.scale.x - want) > 0.005 && m.scale.x > SC[k] * 0.5) m.scale.setScalar(want);
    }
  }

  function dropTile(n, why) {
    const o = tiles[n]; delete tiles[n]; if (!o) return;
    const p = o.g.position.clone();
    if (why === 'destruct' || why === 'boom') {
      explode(p); const rz = (Math.random() - 0.5) * 0.8;
      tween(1.2, (e) => { o.g.position.y = -e * e * 6; o.g.rotation.z = rz * e; o.g.rotation.x = rz * 0.7 * e; }, { ease: null }).then(() => scene.remove(o.g));
      return;
    }
    // sinkhole: the tile shakes, jungle leaves grow over it, then it sinks into the ground
    const leaves = [];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28 + Math.random(), r = 0.12 + Math.random() * 0.3; const lf = part(G.sphere, leafM[i % 4], 0.3, 0.03, 0.12, Math.cos(a) * r, 0.1 + i * 0.012, Math.sin(a) * r); lf.rotation.y = -a; lf.scale.multiplyScalar(0.01); o.g.add(lf); leaves.push([lf, 0.3 + Math.random() * 0.12]); }
    shake(0.25);
    tween(0.75, (e, raw) => { o.g.position.x = p.x + Math.sin(raw * 60) * 0.03 * raw; o.g.position.z = p.z + Math.cos(raw * 50) * 0.03 * raw; leaves.forEach(([lf, L], i) => { const k = Math.min(1, Math.max(0, e * 1.5 - i * 0.06)); lf.scale.set(L * k + 0.001, 0.03 * k + 0.001, L * 0.4 * k + 0.001); }); }, { ease: null })
      .then(() => {
        for (let i = 0; i < 46; i++) dust.spawn(p.x + (Math.random() - 0.5), 0.05, p.z + (Math.random() - 0.5), (Math.random() - 0.5) * 0.7, 0.6 + Math.random(), (Math.random() - 0.5) * 0.7, 1.4, 0.28, 0.75, 0.35, 0.28, 0.2, 0.8, 1.2, 0.4); shake(0.55);
        return tween(1.0, (e) => { o.g.position.set(p.x, -e * e * 1.5, p.z); o.g.rotation.z = e * 0.25; }, { ease: null });
      }).then(() => scene.remove(o.g));
  }

  // heroes are coloured by who they are to YOU (blue = you / the hero acting, violet = the other one), never by role
  const heroCol = {};
  function paintPawn(p, label, together) {
    const pw = pawns[p]; if (!pw) return; const col = heroCol[p] || COL.meCss;
    pw.userData.mat.color.set(col); pw.userData.ring.material.color.set(col);
    if (together === undefined && cur) together = Object.values(cur.heroes).filter((x) => x.at === cur.heroes[p].at).length > 1;
    const key = label + col + (together ? 'T' : '');
    if (pw.userData.tagText !== key) {
      if (pw.userData.tag) { pw.remove(pw.userData.tag); pw.userData.tag.material.map.dispose(); pw.userData.tag.material.dispose(); }
      const tg = pillSprite(label, col, together ? 0.26 : 0.3);
      // keep tags low and a little toward the camera so a shallow landscape view doesn't throw them onto the back of the map
      tg.position.set(together ? (p === 'p1' ? -0.22 : 0.22) : 0, 0.34, 0.18);
      tg.userData.base = tg.position.clone(); tg.userData.kind = 'hero'; pw.add(tg); pw.userData.tag = tg; pw.userData.tagText = key;
    }
  }
  function setHeroColors(map) { Object.assign(heroCol, map); if (cur) for (const [p, h] of Object.entries(cur.heroes)) paintPawn(p, E.ROLES[h.role].label); }
  // opening move: the two heroes drop out of the sky onto the crash site with a thud
  function dropIn(pw, i) {
    const base = pw.position.clone(); pw.position.y = 7; pw.visible = false; pw.userData.dropping = true;
    tween(0.5, (e, raw) => { pw.visible = true; pw.position.y = 7 * (1 - raw * raw); }, { ease: null, delay: 0.35 + i * 0.22 }).then(() => {
      pw.position.copy(base); puffAt(base, [0.85, 0.95, 0.7], 14); shake(0.3); hitStop(0.05); audioHook('land');
      return tween(0.3, (e, raw) => { const sy = 1 - 0.38 * Math.sin(raw * Math.PI); const sxz = 1 / Math.sqrt(sy); pw.scale.set(PAWN * sxz, PAWN * sy, PAWN * sxz); }, { ease: null });
    }).then(() => { pw.scale.setScalar(PAWN); pw.userData.dropping = false; });
  }
  let audioHook = () => {};
  // every tap on a tile answers right away: the tile dips and a blue ring ripples out
  function tapRipple(n) {
    const o = tiles[n]; if (!o) return; const p = o.g.position; ringBurst({ x: p.x, z: p.z }, COL.me, 0.5);
    tween(0.24, (e, raw) => { o.top.position.y = -0.07 * Math.sin(raw * Math.PI); }, { ease: null }).then(() => { o.top.position.y = 0; });
  }
  function tileImage(n) { try { return tiles[n]?.face.material.map?.image?.toDataURL('image/png') || null; } catch (e) { return null; } }

  // ---------- camera fit ----------
  const tmpCam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  const ZMIN = 1, ZMAX = 3.2, ZCLOSE = 2.05; // 1 = the whole map; ZCLOSE = the Zoom chip; ZMAX = a close-up
  let zoomK = 1, focusN = null, followFocus = false, onZoomCb = () => {};
  const pan = { x: 0, z: 0 }; const bounds = { x0: -3, x1: 3, z0: -3, z1: 3, cx: 0, cz: 0 };
  const recFocus = () => { const f = tiles[focusN]?.g.position; if (f) { pan.x = f.x - bounds.cx; pan.z = f.z - bounds.cz; } };
  const tellZoom = () => onZoomCb(zoomK);
  function fit(instant) {
    if (!cur) return;
    const ts = Object.values(cur.tiles); if (!ts.length) return;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const pts = [];
    for (const t of ts) { const x = wx(t.x), z = wz(t.y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      for (const [dx, dz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) { pts.push(new THREE.Vector3(x + dx, 0, z + dz), new THREE.Vector3(x + dx * 0.6, 0.75, z + dz * 0.6)); } }
    bounds.x0 = x0; bounds.x1 = x1; bounds.z0 = z0; bounds.z1 = z1; bounds.cx = (x0 + x1) / 2; bounds.cz = (z0 + z1) / 2;
    if (followFocus && zoomK > 1.04) recFocus();
    const W = innerWidth, H = innerHeight; const tilt = W > H ? (W / H > 1.9 ? 1.02 : 0.84) : 0.7; // landscape is wide and short: lean the camera over so tiles can be bigger
    const ux = (W - insets.right) / 2, uy = (insets.top + H - insets.bottom) / 2; // centre of the free area
    const uw = Math.max(160, W - insets.right - 8), uh = Math.max(160, H - insets.top - insets.bottom - 6);
    tmpCam.fov = camera.fov; tmpCam.aspect = W / H; tmpCam.clearViewOffset(); tmpCam.updateProjectionMatrix();
    const place = (look, d) => { tmpCam.position.set(look.x, Math.cos(tilt) * d, look.z + Math.sin(tilt) * dist); tmpCam.lookAt(look); tmpCam.updateMatrixWorld(); };
    const bbox = () => { let a = 1e9, b = -1e9, c = 1e9, e = -1e9; const v = new THREE.Vector3(); for (const p of pts) { v.copy(p).project(tmpCam); const px = (v.x + 1) / 2 * W, py = (1 - v.y) / 2 * H; a = Math.min(a, px); b = Math.max(b, px); c = Math.min(c, py); e = Math.max(e, py); } return { w: b - a, h: e - c, cx: (a + b) / 2, cy: (c + e) / 2 }; };
    const center = new THREE.Vector3(bounds.cx, 0, bounds.cz); let dist = 14, bb;
    for (let i = 0; i < 7; i++) { place(center, dist); bb = bbox(); dist *= Math.max(bb.w / uw, bb.h / uh); }
    place(center, dist); bb = bbox();
    let look = center, sx = ux - bb.cx, sy = uy - bb.cy;
    if (zoomK > 1.001) {
      pan.x = Math.max(x0 - 0.8 - bounds.cx, Math.min(x1 + 0.8 - bounds.cx, pan.x));
      pan.z = Math.max(z0 - 0.8 - bounds.cz, Math.min(z1 + 0.8 - bounds.cz, pan.z));
      look = new THREE.Vector3(bounds.cx + pan.x, 0, bounds.cz + pan.z); dist /= zoomK; sx = ux - W / 2; sy = uy - H / 2;
    }
    scene.fog.near = dist + 5; scene.fog.far = dist + 26; // the fog follows the camera so a far-away board is never murky
    rig.toLook.copy(look); rig.toPos.set(look.x, Math.cos(tilt) * dist, look.z + Math.sin(tilt) * dist);
    camera.setViewOffset(W, H, -sx, -sy, W, H); camera.updateProjectionMatrix();
    if (instant) { rig.pos.copy(rig.toPos); rig.look.copy(rig.toLook); }
  }
  function setZoomK(k, around, instant) {
    const prev = zoomK;
    zoomK = Math.max(ZMIN, Math.min(ZMAX, k));
    followFocus = false;
    if (around && prev > 0) {
      const lx = bounds.cx + pan.x, lz = bounds.cz + pan.z, t = prev / Math.max(zoomK, 0.001);
      pan.x = around.x + (lx - around.x) * t - bounds.cx;
      pan.z = around.z + (lz - around.z) * t - bounds.cz;
    }
    if (zoomK <= 1.02) { zoomK = 1; if (!around) { pan.x = pan.z = 0; } }
    fit(instant !== false); tellZoom();
  }
  function bumpZoom(dir) { if (dir > 0 && zoomK < 1.02) recFocus(); followFocus = false; setZoomK(zoomK * (dir > 0 ? 1.28 : 1 / 1.28)); } // In from the whole map zooms toward the active hero, not the board centre
  function setZoom(on) {
    if (on) { zoomK = ZCLOSE; followFocus = true; recFocus(); }
    else { zoomK = 1; pan.x = pan.z = 0; followFocus = false; }
    fit(); tellZoom();
  }
  function setFocus(n) { focusN = n; if (followFocus && zoomK > 1.04) { recFocus(); fit(); } }

  // ---------- picking + free zoom gestures ----------
  canvas.style.touchAction = 'none';
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
  let down = null, holdT = 0, pinch = null; const ptrs = new Map();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); const gA = new THREE.Vector3(), gB = new THREE.Vector3();
  const ground = (x, y, out) => { v2.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(v2, camera); return ray.ray.intersectPlane(plane, out); };
  const midDist = () => { const a = [...ptrs.values()]; if (a.length < 2) return null; return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y) }; };
  canvas.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* some browsers refuse capture on a secondary touch */ }
    if (ptrs.size >= 2) {
      clearTimeout(holdT);
      const m = midDist(); pinch = m ? { lastD: m.d, lastX: m.x, lastY: m.y } : pinch;
      if (down) { down.moved = true; down.pinch = true; } else down = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: true, held: false, pinch: true };
      return;
    }
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, held: false, pinch: false };
    const d = down; clearTimeout(holdT);
    holdT = setTimeout(() => { // long-press = tell me about this (never moves)
      if (down !== d || d.moved || d.pinch || !onHold) return;
      const hit = pickAt(d.x, d.y); if (hit && (hit.n !== undefined || hit.hero || hit.bug || hit.web)) { d.held = true; if (hit.n !== undefined && !hit.web) tapRipple(hit.n); onHold(hit); }
    }, 480);
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointermove', (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size >= 2) {
      const m = midDist(); if (!m) return;
      if (m.d > 8 && pinch.lastD > 8) {
        const around = ground(m.x, m.y, gA) ? gA.clone() : null;
        setZoomK(zoomK * (m.d / pinch.lastD), around || undefined, true);
        if (around && ground(pinch.lastX, pinch.lastY, gB)) { pan.x -= gA.x - gB.x; pan.z -= gA.z - gB.z; fit(true); }
      }
      pinch.lastD = m.d; pinch.lastX = m.x; pinch.lastY = m.y; if (down) { down.moved = true; down.pinch = true; }
      return;
    }
    if (!down || down.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) clearTimeout(holdT);
    if (zoomK <= 1.04) return; // drag-to-pan only when zoomed in
    if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) return; down.moved = true; clearTimeout(holdT);
    if (ground(down.lx, down.ly, gA) && ground(e.clientX, e.clientY, gB)) { followFocus = false; pan.x -= gB.x - gA.x; pan.z -= gB.z - gA.z; }
    down.lx = e.clientX; down.ly = e.clientY; fit(true);
  });
  const endPtr = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; };
  canvas.addEventListener('pointercancel', (e) => { clearTimeout(holdT); endPtr(e); if (!ptrs.size) down = null; });
  canvas.addEventListener('pointerup', (e) => {
    const d = down, wasPinch = !!(d && (d.pinch || pinch));
    endPtr(e);
    if (ptrs.size > 0) { if (down) down.moved = true; return; }
    clearTimeout(holdT); down = null;
    if (!d || wasPinch || d.moved || d.held || d.pinch || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14) return;
    const hit = pickAt(e.clientX, e.clientY); if (hit) { if (hit.n !== undefined && !hit.hero && !hit.bug && !hit.web) tapRipple(hit.n); onTap(hit); }
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const around = ground(e.clientX, e.clientY, gA) ? gA.clone() : null;
    setZoomK(zoomK * Math.exp(-e.deltaY * 0.0016), around || undefined, true);
  }, { passive: false });
  function screenXY(obj, y = 0.3) {
    const v = obj.position.clone(); v.y += y; v.project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
  }
  function pickAt(x, y) {
    v2.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(v2, camera);
    const scr = (obj, lift = 0) => { const v = new THREE.Vector3(); obj.getWorldPosition(v); v.y += lift; v.project(camera); return Math.hypot((v.x + 1) / 2 * innerWidth - x, (1 - v.y) / 2 * innerHeight - y); };
    let best = null; const consider = (hit, d, max) => { if (d < max && (!best || d < best.d)) best = { ...hit, d }; };
    for (const [p, pw] of Object.entries(pawns)) { const s = screenXY(pw, 0.35); if (s) consider({ hero: p, n: cur?.heroes[p]?.at }, Math.hypot(s.x - x, s.y - y), 30); }
    for (const [n, o] of Object.entries(tiles)) for (const k of ['adults', 'hatch', 'eggs']) {
      const m = o.piece[k]?.meshes?.[0]; if (m) consider({ bug: k, n: +n }, scr(m, 0.18), 36);
    }
    for (const [k, w] of Object.entries(webs)) consider({ web: k }, scr(w.face, 0), 28);
    if (best) { const { d, ...hit } = best; return hit; }
    const objs = [...ghosts, ...Object.values(tiles).flatMap((o) => [o.face, o.box])];
    const h = ray.intersectObjects(objs, false)[0];
    if (h && h.object.userData.ghost) return { ghost: h.object.userData.ghost };
    return h ? { n: h.object.userData.n } : null;
  }
  function screenOf(n) { const o = tiles[n]; if (!o) return null; const v = o.g.position.clone(); v.y += 0.2; v.project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }
  function screenOfHero(p) { const pw = pawns[p]; return pw ? screenXY(pw, 0.3) : null; }

  // ---------- highlights / ghosts / ping ----------
  function setHighlights(list, color = COL.me) {
    for (const o of Object.values(tiles)) o.glow.material.opacity = 0;
    highlight.length = 0;
    for (const n of list) { const o = tiles[n]; if (!o) continue; o.glow.material.color.set(color); highlight.push(o); }
  }
  frames.push((dt, now) => { const a = 0.55 + 0.4 * Math.sin(now * 6); for (const o of highlight) o.glow.material.opacity = a; });
  function setGhosts(list) {
    for (const g of ghosts) scene.remove(g); ghosts.length = 0;
    for (const gh of list) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.96), new THREE.MeshBasicMaterial({ color: COL.me, transparent: true, opacity: 0.35 })); m.position.set(wx(gh.x), -0.05, wz(gh.y)); m.userData.ghost = gh; scene.add(m); ghosts.push(m); }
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
      if (o.prop && (o.propKind === 'crystal' || o.propKind === 'hidden')) { let k = 1 + 0.045 * Math.sin(now * 2.6 + o.g.position.x * 3); if (o.popT > 0) { o.popT -= dt; k *= Math.max(0.01, ease.back(1 - Math.max(0, o.popT) / 0.7)); } o.prop.scale.setScalar(k); o.prop.rotation.y += dt * 0.5; }
      for (const m of (o.piece.eggs?.meshes || [])) m.rotation.z = Math.sin(now * 2 + m.position.x * 9) * 0.05;
      for (const m of (o.piece.hatch?.meshes || [])) m.position.y = Math.max(0, Math.sin(now * 5 + m.position.z * 13)) * 0.012;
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
    shake(0.55); hitStop(0.08); for (let i = 0; i < 36; i++) fx.spawn(pos.x, 0.3, pos.z, (Math.random() - 0.5) * 2.2, Math.random() * 2.2, (Math.random() - 0.5) * 2.2, 0.55, 0.16, 0.02, 1, 0.15, 0.2, 1, 2.5, 2);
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
    const list = [...Array(Math.min(a, 2))].map(makeAdult).concat([...Array(Math.min(h, 2))].map(makeHatch)); list.forEach((m, i) => m.scale.setScalar(i < Math.min(a, 2) ? SC.adults : SC.hatch));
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
      const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: COL.gold })); scene.add(l); beams.push(l); }
    const o = tiles[n]; const core = o?.prop?.userData.core;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 8, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); pillar.position.set(p.x, 4, p.z); scene.add(pillar);
    return tween(2.4, (e) => { if (core) core.material.opacity = 0.4 + e * 0.6; pillar.material.opacity = e * 0.55; if (o?.prop) o.prop.userData.ring.rotation.z += e * 0.5; for (let i = 0; i < 4; i++) fx.spawn(p.x + (Math.random() - 0.5) * 0.8, Math.random() * 0.4, p.z + (Math.random() - 0.5) * 0.8, 0, 2 + Math.random() * 3, 0, 1.2, 0.12, 0.02, 0.9, 0.7, 1, 1, 0, -1); }, { ease: null })
      .then(() => { flash('#ffffff', 0.85); shake(0.6); beams.forEach((l) => scene.remove(l)); return Promise.all(Object.values(pawns).map((pw) => { const b = pw.position.clone(); return tween(1.3, (e) => { pw.position.y = b.y + e * 3; pw.rotation.y = e * 9; pw.scale.setScalar(Math.max(0.01, PAWN * (1 - e))); }); })); });
  }
  function flip(n) { const o = tiles[n]; if (!o) return; tween(0.5, (e, raw) => { o.top.scale.y = 1; o.top.rotation.x = Math.sin(raw * Math.PI) * 0.6; o.g.position.y = Math.sin(raw * Math.PI) * 0.35; }, { ease: null }); puffAt(o.g.position, [1, 0.9, 0.5], 18); }

  function ringBurst(p, color, r1 = 0.7) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.12, p.z); scene.add(m);
    tween(0.6, (e) => { m.scale.setScalar(1 + e * r1 * 8); m.material.opacity = 0.9 * (1 - e); }).then(() => scene.remove(m));
  }
  function sparkle(p, rgb, n = 26, up = 2.2) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, sp = 0.4 + Math.random() * 1.3; fx.spawn(p.x, 0.25, p.z, Math.cos(a) * sp, 1 + Math.random() * up, Math.sin(a) * sp, 0.9, 0.14, 0.02, rgb[0], rgb[1], rgb[2], 1, 1.2, 2.2); } }
  // a gem was revealed: pop it up with a sparkle ring
  function crystalPop(n) {
    const o = tiles[n]; if (!o) return; const p = o.g.position; o.popT = 0.7;
    sparkle({ x: p.x - 0.24, z: p.z - 0.22 }, [1, 0.82, 0.3]); ringBurst({ x: p.x - 0.24, z: p.z - 0.22 }, COL.gold); flash('#ffd23f', 0.22); shake(0.12); hitStop(0.07);
  }
  // a lit gem now touches a skygate: sparkle from the gate and bump its counter
  function gemToPortal(n, k) {
    const o = tiles[n]; if (!o) return; const p = o.g.position; const s = o.pip?.s;
    sparkle({ x: p.x - 0.24, z: p.z - 0.22 }, k === 4 ? [1, 0.95, 0.5] : [1, 0.8, 0.3], 30); ringBurst({ x: p.x - 0.24, z: p.z - 0.22 }, k === 4 ? 0xfff0a0 : COL.gold, 0.9);
    if (s) { const b = s.scale.clone(); tween(0.5, (e, raw) => { const f = 1 + 0.5 * Math.sin(raw * Math.PI); s.scale.set(b.x * f, b.y * f, 1); }, { ease: null }); }
  }
  // soft fireflies drifting over the jungle
  frames.push((dt, now) => { const p = 0.85 + 0.15 * Math.sin(now * 4.2); for (const o of Object.values(tiles)) for (const k of ['adults', 'hatch', 'eggs']) for (const m of (o.piece[k]?.meshes || [])) if (m.userData.ring) m.userData.ring.scale.setScalar(p); });
  let fly = 0; frames.push((dt) => { fly -= dt; if (fly > 0 || !cur) return; fly = 0.18; const a = Math.random() * 6.28, r = 1 + Math.random() * 5; fx.spawn(Math.cos(a) * r, 0.3 + Math.random() * 1.2, Math.sin(a) * r, (Math.random() - 0.5) * 0.25, 0.1 + Math.random() * 0.2, (Math.random() - 0.5) * 0.25, 3.2, 0.07, 0.03, 0.8, 1, 0.45, 0.75, 0.3, 0); });

  // ---------- declutter: screen-space pass that nudges labels apart ----------
  // Movable labels: hero name tags, the Web pill, the web count badge, the Crash Site tag, bug count badges.
  // Fixed obstacles: pawn bodies, web discs, bug bodies. If a label is pushed far from its home, a thin leader line shows where it belongs.
  const leaders = new Map(); // sprite → THREE.Line
  const _v = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
  function camAxes() { camera.updateMatrixWorld(); _r.setFromMatrixColumn(camera.matrixWorld, 0).normalize(); _u.setFromMatrixColumn(camera.matrixWorld, 1).normalize(); }
  function toScreen(world) { _v.copy(world).project(camera); return { x: (_v.x + 1) / 2 * innerWidth, y: (1 - _v.y) / 2 * innerHeight }; }
  function pxPerWorld(world) {
    const a = toScreen(world); const b = toScreen(world.clone().add(_r)); return Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
  }
  function spriteRect(sp) {
    const w = new THREE.Vector3(); sp.getWorldPosition(w);
    const c = toScreen(w); const k = pxPerWorld(w);
    const hw = Math.abs(sp.scale.x) * k / 2, hh = Math.abs(sp.scale.y) * k / 2;
    return { l: c.x - hw, r: c.x + hw, t: c.y - hh, b: c.y + hh, cx: c.x, cy: c.y };
  }
  function bodyRect(obj, lift, radius) {
    const w = new THREE.Vector3(); obj.getWorldPosition(w); w.y += lift;
    const c = toScreen(w); const k = pxPerWorld(w); const rr = radius * k;
    return { l: c.x - rr, r: c.x + rr, t: c.y - rr * 1.15, b: c.y + rr * 0.9, cx: c.x, cy: c.y };
  }
  function overlap(a, b, pad = 3) {
    const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l) + pad;
    const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t) + pad;
    return ox > 0 && oy > 0 ? { ox, oy } : null;
  }
  function leaderFor(sp) {
    let ln = leaders.get(sp);
    if (!ln) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      ln = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.75, depthTest: false }));
      ln.renderOrder = 8; ln.frustumCulled = false; scene.add(ln); leaders.set(sp, ln);
    }
    return ln;
  }
  function declutter() {
    if (!cur) return;
    camAxes();
    const mov = [];
    const addMov = (sp, anchor, minPx) => { if (!sp || !sp.userData.base) return; sp.position.copy(sp.userData.base); mov.push({ sp, anchor, minPx: minPx || 0, dx: 0, dy: 0 }); };
    const tileOf = new Map();
    for (const [p, pw] of Object.entries(pawns)) { addMov(pw.userData.tag, pw, 0); const o = cur && tiles[cur.heroes[p]?.at]; if (o) tileOf.set(pw.userData.tag, [o]); }
    for (const [k, w] of Object.entries(webs)) { addMov(w.tag, w.face, 24); if (w.label) addMov(w.label, w.face, 20); const own = k.split('~').map(Number).map((n) => tiles[n]).filter(Boolean); tileOf.set(w.tag, own); }
    for (const o of Object.values(tiles)) {
      if (o.siteTag) { addMov(o.siteTag, o.g, 0); tileOf.set(o.siteTag, [o]); }
      for (const k of ['adults', 'hatch', 'eggs']) if (o.piece[k]?.label) { addMov(o.piece[k].label, o.piece[k].meshes[0] || o.g, 0); tileOf.set(o.piece[k].label, [o]); }
    }
    scene.updateMatrixWorld(true);
    // readable Web text at whole-map zoom: grow the pill until it is at least minPx tall on screen (never shrink below its natural size)
    for (const it of mov) {
      if (!it.minPx) continue;
      const nat = it.sp.userData.nat || (it.sp.userData.nat = it.sp.scale.clone());
      it.sp.scale.copy(nat);
      const w = new THREE.Vector3(); it.sp.getWorldPosition(w);
      const hpx = Math.abs(nat.y) * pxPerWorld(w);
      if (hpx > 0.1 && hpx < it.minPx) it.sp.scale.multiplyScalar(Math.min(it.minPx / hpx, 4));
    }
    const fixed = [];
    for (const pw of Object.values(pawns)) fixed.push(bodyRect(pw, 0.28, 0.2));
    for (const w of Object.values(webs)) fixed.push(bodyRect(w.face, 0, 0.32));
    for (const o of Object.values(tiles)) for (const k of ['adults', 'hatch', 'eggs']) for (const m of (o.piece[k]?.meshes || [])) fixed.push({ ...bodyRect(m, 0.12, RING_R[k] * Math.max(m.scale.x, 0.4)), obj: m });

    const rects = mov.map((it) => spriteRect(it.sp));
    // Place each label at the nearest spot (spiral of candidate offsets) that touches no pawn, web, bug or already-placed label.
    const placed = [];
    // a label may only sit over its own tile (plus the gap), never over a neighbouring tile; a web tag may sit over its edge and its two tiles
    // screen-space tiles: a label's centre may only land inside its own tile's outline (grown a little into the gap),
    // or, for a web tag, inside the outline of its edge band and its two tiles. Screen space is what the player sees.
    const tileQuad = (o, grow) => { const c = o.g.position, h = 0.5 + grow; return [[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, z]) => toScreen(new THREE.Vector3(c.x + x, 0.02, c.z + z))); };
    const edgeQuad = (A, B) => { // band around the shared edge of two tiles
      const a = A.g.position, b = B.g.position; const dx = Math.sign(b.x - a.x), dz = Math.sign(b.z - a.z);
      const ex = (a.x + b.x) / 2, ez = (a.z + b.z) / 2; const px = dz ? 0.56 : 0.1, pz = dx ? 0.56 : 0.1;
      return [[-px, -pz], [px, -pz], [px, pz], [-px, pz]].map(([x, z]) => toScreen(new THREE.Vector3(ex + x, 0.02, ez + z)));
    };
    const inPoly = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
    const inHome = (it, dx, dy) => {
      const own = tileOf.get(it.sp); if (!own || !own.length) return true;
      const r0 = it.r0; const pt = { x: r0.cx + dx, y: r0.cy + dy };
      if (own.some((o) => inPoly(pt, tileQuad(o, 0.06)))) return true;
      if (own.length === 2 && inPoly(pt, edgeQuad(own[0], own[1]))) return true;
      // the label's own base spot is always allowed (a hero tag beside its pawn sits in the gap); and a spot outside every tile (the gap) is allowed
      if (dx === 0 && dy === 0) return true;
      const all = Object.values(tiles);
      if (!all.some((o) => inPoly(pt, tileQuad(o, -0.02)))) return true;
      return false;
    };
    const hits = (r, it) => {
      for (const f of fixed) { if (it && f.obj && f.obj === it.anchor) continue; if (overlap(r, f)) return true; } // a count badge may sit on its own bug
      for (const q of placed) if (overlap(r, q)) return true;
      return false;
    };
    const cands = [[0, 0]];
    for (let rad = 6; rad <= 150; rad += 6) {
      const n = Math.max(8, Math.round(rad * 0.5));
      for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + (k / n) * Math.PI * 2; cands.push([Math.cos(a) * rad, Math.sin(a) * rad]); }
    }
    const W = innerWidth, H = innerHeight;
    for (let i = 0; i < mov.length; i++) {
      const r0 = rects[i]; mov[i].r0 = r0; let best = null;
      for (const [dx, dy] of cands) {
        const r = { l: r0.l + dx, r: r0.r + dx, t: r0.t + dy, b: r0.b + dy, cx: r0.cx + dx, cy: r0.cy + dy };
        if (r.l < 2 || r.r > W - 2) continue;
        if (!inHome(mov[i], dx, dy)) continue;
        if (!hits(r, mov[i])) { best = { dx, dy, r }; break; }
        if (!best) best = { dx: 0, dy: 0, r: r0 };
      }
      if (!best) best = { dx: 0, dy: 0, r: mov[i].r0 };
      mov[i].dx = best.dx; mov[i].dy = best.dy; placed.push(best.r);
    }
    // apply screen nudges as world offsets along the camera plane
    for (let i = 0; i < mov.length; i++) {
      const it = mov[i];
      const home = new THREE.Vector3(); // base world position: temporarily restore already done
      it.sp.getWorldPosition(home);
      const k = pxPerWorld(home);
      const world = home.clone().addScaledVector(_r, it.dx / k).addScaledVector(_u, -it.dy / k);
      it.sp.parent.worldToLocal(world);
      it.sp.position.copy(world);
      const far = Math.hypot(it.dx, it.dy) > 22;
      const ln = leaderFor(it.sp);
      ln.visible = far;
      if (far) {
        const a = new THREE.Vector3(); it.anchor.getWorldPosition(a); a.y += 0.25;
        const b = new THREE.Vector3(); it.sp.getWorldPosition(b);
        const pos = ln.geometry.attributes.position; pos.setXYZ(0, a.x, a.y, a.z); pos.setXYZ(1, b.x, b.y, b.z); pos.needsUpdate = true;
      }
    }
    for (const [sp, ln] of leaders) if (!sp.parent) { ln.visible = false; }
  }

  return {
    webImage, setZoom, setZoomK, bumpZoom, get zoomed() { return zoomK > 1.04; }, get zoomK() { return zoomK; }, onZoomChange(fn) { onZoomCb = fn || (() => {}); }, setFocus, setHeroColors, tileImage, setAudioHook(f) { audioHook = f; },
    sync, setHighlights, setGhosts, setPing, screenOf, screenOfHero, tilePos, fit, setInsets(t, b, r = 0) { insets = { top: t, bottom: b, right: r }; fit(); },
    fx: { sting, webSpin, crawl, zap, portalWin, flip, explode, puffAt, floatText, shake, flash, crystalPop, gemToPortal, hitStop }, wait, resize,
    get pawns() { return pawns; },
  };
}
